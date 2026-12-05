import json
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from forgehub_backend import config as cfg
from forgehub_backend.config import SETTINGS, resolve_and_load_data_dir
from forgehub_backend.job_store import JobStore
from forgehub_backend.main import app, parse_cli_args
from forgehub_backend.models import BatchRecord, JobOutput, JobRecord
from forgehub_backend.wildcards import WildcardLoader


@pytest.fixture
def isolated_data_env(tmp_path: Path, monkeypatch):
    default_dir = tmp_path / "appdata_forgehub"
    default_dir.mkdir(parents=True, exist_ok=True)

    snapshot = {
        "default_data_dir": SETTINGS.default_data_dir,
        "bootstrap_settings_file": SETTINGS.bootstrap_settings_file,
        "default_storage_dir": SETTINGS.default_storage_dir,
        "data_dir": SETTINGS.data_dir,
        "storage_dir": SETTINGS.storage_dir,
        "settings_file": SETTINGS.settings_file,
        "cli_data_dir": SETTINGS.cli_data_dir,
        "env_data_dir": SETTINGS.env_data_dir,
        "configured_data_dir": SETTINGS.configured_data_dir,
        "data_dir_source": SETTINGS.data_dir_source,
        "data_dir_fallback": SETTINGS.data_dir_fallback,
        "data_dir_requested": SETTINGS.data_dir_requested,
        "data_dir_fallback_reason": SETTINGS.data_dir_fallback_reason,
        "data_dir_generation": SETTINGS.data_dir_generation,
        "workflow_dir": SETTINGS.workflow_dir,
        "wildcard_dirs": SETTINGS.wildcard_dirs,
        "SETTINGS_FILE": cfg.SETTINGS_FILE,
    }

    monkeypatch.delenv("FORGEHUB_CLI_DATA_DIR", raising=False)
    monkeypatch.delenv("FORGEHUB_DATA_DIR", raising=False)
    monkeypatch.setenv("FORGEHUB_NO_WORKFLOW_SYNC", "1")
    monkeypatch.setenv("FORGEHUB_WILDCARD_DIRS", "")
    monkeypatch.setattr("forgehub_backend.main.start_wildcard_sync", lambda: None)

    SETTINGS.default_data_dir = default_dir.resolve()
    SETTINGS.bootstrap_settings_file = default_dir.resolve() / "settings.json"
    SETTINGS.default_storage_dir = default_dir.resolve() / "storage"
    SETTINGS.wildcard_dirs = ""
    WildcardLoader.unload()

    try:
        yield default_dir
    finally:
        for attr, val in snapshot.items():
            if attr == "SETTINGS_FILE":
                cfg.SETTINGS_FILE = val
            else:
                setattr(SETTINGS, attr, val)
        SETTINGS.reset_runtime_overrides()
        cfg.load_overrides()
        WildcardLoader.unload()


def test_default_data_dir_resolution(isolated_data_env: Path):
    info = resolve_and_load_data_dir()
    assert info["data_dir"] == str(isolated_data_env.resolve())
    assert info["default_data_dir"] == str(isolated_data_env.resolve())
    assert info["data_dir_source"] == "default"
    assert info["data_dir_fallback"] is False
    assert SETTINGS.storage_dir == isolated_data_env.resolve() / "storage"
    assert cfg.SETTINGS_FILE == isolated_data_env.resolve() / "settings.json"


def test_config_data_dir_resolution_reads_target_settings(isolated_data_env: Path, tmp_path: Path):
    custom_dir = tmp_path / "custom_data"
    custom_dir.mkdir(parents=True)
    (custom_dir / "settings.json").write_text(
        json.dumps({"runpod_endpoint_id": "ep-custom", "batch_concurrency": 6}),
        encoding="utf-8",
    )
    (isolated_data_env / "settings.json").write_text(
        json.dumps({"data_dir": str(custom_dir), "runpod_endpoint_id": "ep-default"}),
        encoding="utf-8",
    )

    info = resolve_and_load_data_dir()
    assert info["data_dir"] == str(custom_dir.resolve())
    assert info["configured_data_dir"] == str(custom_dir)
    assert info["data_dir_source"] == "config"
    assert info["data_dir_fallback"] is False
    assert SETTINGS.storage_dir == custom_dir.resolve() / "storage"
    assert SETTINGS.runpod_endpoint_id == "ep-custom"
    assert SETTINGS.batch_concurrency == 6


def test_cli_overrides_config_and_env_without_mutating_bootstrap(
    isolated_data_env: Path, tmp_path: Path, monkeypatch
):
    cfg_dir = tmp_path / "cfg_data"
    cli_dir = tmp_path / "cli_data"
    env_dir = tmp_path / "env_data"
    for d in (cfg_dir, cli_dir, env_dir):
        d.mkdir(parents=True)

    (cfg_dir / "settings.json").write_text(json.dumps({"runpod_endpoint_id": "ep-cfg"}), encoding="utf-8")
    (cli_dir / "settings.json").write_text(json.dumps({"runpod_endpoint_id": "ep-cli"}), encoding="utf-8")
    bootstrap_payload = {"data_dir": str(cfg_dir)}
    (isolated_data_env / "settings.json").write_text(json.dumps(bootstrap_payload), encoding="utf-8")
    monkeypatch.setenv("FORGEHUB_DATA_DIR", str(env_dir))

    parsed = parse_cli_args(["prog", "--data-dir", str(cli_dir), "--other", "1"])
    assert parsed.data_dir == str(cli_dir)

    info = resolve_and_load_data_dir(parsed.data_dir)
    assert info["data_dir"] == str(cli_dir.resolve())
    assert info["data_dir_source"] == "cli"
    assert info["data_dir_fallback"] is False
    assert SETTINGS.runpod_endpoint_id == "ep-cli"
    # Bootstrap settings.json must keep the user's configured data_dir untouched.
    assert json.loads((isolated_data_env / "settings.json").read_text(encoding="utf-8")) == bootstrap_payload


def test_nonexistent_configured_or_cli_data_dir_triggers_fallback_without_creating(
    isolated_data_env: Path, tmp_path: Path
):
    missing_cfg = tmp_path / "does_not_exist_cfg"
    (isolated_data_env / "settings.json").write_text(
        json.dumps({"data_dir": str(missing_cfg), "runpod_endpoint_id": "ep-fallback"}),
        encoding="utf-8",
    )

    info = resolve_and_load_data_dir()
    assert not missing_cfg.exists()
    assert info["data_dir"] == str(isolated_data_env.resolve())
    assert info["data_dir_source"] == "fallback"
    assert info["data_dir_fallback"] is True
    assert info["data_dir_requested"] == str(missing_cfg)
    assert "does not exist" in info["data_dir_fallback_reason"].lower()
    assert SETTINGS.runpod_endpoint_id == "ep-fallback"

    # CLI --data-dir to a non-existent folder must also NOT create it and must fall back.
    missing_cli = tmp_path / "does_not_exist_cli"
    cli_info = resolve_and_load_data_dir(str(missing_cli))
    assert not missing_cli.exists()
    assert cli_info["data_dir"] == str(isolated_data_env.resolve())
    assert cli_info["data_dir_source"] == "fallback"
    assert cli_info["data_dir_fallback"] is True
    assert cli_info["data_dir_requested"] == str(missing_cli)


def test_file_path_and_fallback_preserve_bootstrap_data_dir(isolated_data_env: Path, tmp_path: Path):
    not_a_dir = tmp_path / "regular_file.txt"
    not_a_dir.write_text("hi", encoding="utf-8")
    (isolated_data_env / "settings.json").write_text(
        json.dumps({"data_dir": str(not_a_dir)}),
        encoding="utf-8",
    )

    info = resolve_and_load_data_dir()
    assert info["data_dir_fallback"] is True
    assert "not a directory" in info["data_dir_fallback_reason"].lower()

    # Saving settings while in fallback must preserve the configured "data_dir" pointer.
    with TestClient(app) as client:
        res = client.put("/settings", json={"batch_concurrency": 3})
        assert res.status_code == 200
        assert res.json()["batch_concurrency"] == 3

    saved = json.loads((isolated_data_env / "settings.json").read_text(encoding="utf-8"))
    assert saved["data_dir"] == str(not_a_dir)
    assert saved["batch_concurrency"] == 3


def test_ui_switch_creates_copies_and_reflects_immediately_without_leaks(
    isolated_data_env: Path, tmp_path: Path
):
    # Prepare default dir with settings + output + job
    (isolated_data_env / "settings.json").write_text(
        json.dumps({"runpod_endpoint_id": "ep-default", "chat_llm_model": "model-a", "batch_concurrency": 5}),
        encoding="utf-8",
    )
    resolve_and_load_data_dir()

    folder_b = tmp_path / "folder_b_new"  # Does not exist yet; UI selection should create & prepare it.
    folder_c = tmp_path / "folder_c_existing"
    (folder_c / "storage" / "outputs").mkdir(parents=True)
    (folder_c / "storage" / "outputs" / "from_c.png").write_bytes(b"png-c")
    # Note: folder_c intentionally omits batch_concurrency & chat_llm_model to verify no leak from A/B.
    (folder_c / "settings.json").write_text(
        json.dumps({"runpod_endpoint_id": "ep-c"}),
        encoding="utf-8",
    )
    store_c = JobStore(db_path=folder_c / "storage" / "jobs.db")
    store_c.create_job(JobRecord(
        job_id="job-c",
        workflow_id="wf-c",
        workflow_name="Workflow C",
        status="success",
        created_at=time.time(),
        outputs=[JobOutput(filename="from_c.png", url="/outputs/from_c.png", media_type="image")],
    ))

    # Add a wildcard inside folder_c/storage/wildcards with .garage-manifest
    wc_dir = folder_c / "storage" / "wildcards" / "test"
    wc_dir.mkdir(parents=True)
    (folder_c / "storage" / "wildcards" / ".garage-manifest").write_text("test/colors.txt", encoding="utf-8")
    (wc_dir / "colors.txt").write_text("crimson\ncobalt\n", encoding="utf-8")
    SETTINGS.wildcard_dirs = str(folder_c / "storage" / "wildcards")

    with TestClient(app) as client:
        # 1. Switch to non-existent folder_b with copy_settings=True -> creates & copies settings
        r1 = client.put("/settings/data-dir", json={"data_dir": str(folder_b), "copy_settings": True})
        assert r1.status_code == 200
        j1 = r1.json()
        assert j1["data_dir"] == str(folder_b.resolve())
        assert j1["data_dir_source"] == "config"
        assert j1["data_dir_fallback"] is False
        assert j1["runpod_endpoint_id"] == "ep-default"
        assert j1["batch_concurrency"] == 5
        assert (folder_b / "storage").is_dir()
        assert (folder_b / "settings.json").is_file()
        assert json.loads((isolated_data_env / "settings.json").read_text(encoding="utf-8"))["data_dir"] == str(folder_b.resolve())

        # 2. Switch to folder_c which ALREADY has settings.json -> NEVER overwrite, no leaks from folder_b
        r2 = client.put("/settings/data-dir", json={"data_dir": str(folder_c), "copy_settings": True})
        assert r2.status_code == 200
        j2 = r2.json()
        assert j2["data_dir"] == str(folder_c.resolve())
        assert j2["runpod_endpoint_id"] == "ep-c"
        assert j2["batch_concurrency"] == 1  # reset to env default, not leaked 5!
        assert json.loads((folder_c / "settings.json").read_text(encoding="utf-8")) == {"runpod_endpoint_id": "ep-c"}

        # Immediately reflects outputs, jobs, and wildcards from folder_c
        outs = client.get("/outputs").json()["outputs"]
        assert [o["filename"] for o in outs] == ["from_c.png"]
        jobs = client.get("/jobs").json()["jobs"]
        assert [j["job_id"] for j in jobs] == ["job-c"]
        wcs = client.get("/wildcards").json()["wildcards"]
        assert "__test/colors__" in wcs

        # 3. Reset to default
        r3 = client.put("/settings/data-dir", json={"data_dir": ""})
        assert r3.status_code == 200
        j3 = r3.json()
        assert j3["data_dir"] == str(isolated_data_env.resolve())
        assert j3["data_dir_source"] == "default"
        assert j3["configured_data_dir"] == ""
        assert "data_dir" not in json.loads((isolated_data_env / "settings.json").read_text(encoding="utf-8"))
        assert client.get("/outputs").json()["outputs"] == []


def test_ui_switch_blocked_while_active_job_or_batch_and_invalid_path(
    isolated_data_env: Path, tmp_path: Path
):
    resolve_and_load_data_dir()
    bad_file = tmp_path / "file_target.txt"
    bad_file.write_text("x", encoding="utf-8")

    with TestClient(app) as client:
        bad = client.put("/settings/data-dir", json={"data_dir": str(bad_file)})
        assert bad.status_code == 400

        # Create an active job in current store
        app.state.backend.store.create_job(JobRecord(
            job_id="active-1",
            workflow_id="wf",
            status="in_progress",
            created_at=time.time(),
        ))
        conflict = client.put("/settings/data-dir", json={"data_dir": str(tmp_path / "next_dir")})
        assert conflict.status_code == 409

        # Finish the job, then create an active batch
        app.state.backend.store.update_job("active-1", status="success")
        app.state.backend.store.create_batch(BatchRecord(
            batch_id="batch-1",
            workflow_id="wf",
            status="running",
            total_count=2,
            created_at=time.time(),
        ))
        conflict2 = client.put("/settings/data-dir", json={"data_dir": str(tmp_path / "next_dir")})
        assert conflict2.status_code == 409
