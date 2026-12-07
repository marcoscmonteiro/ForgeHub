import json
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from forgehub_backend import config as cfg
from forgehub_backend.config import SETTINGS, resolve_and_load_data_dir
from forgehub_backend.main import app
from forgehub_backend.models import BatchRecord, JobOutput, JobRecord
from forgehub_backend.wildcards import WildcardLoader


@pytest.fixture
def clean_storage_env(tmp_path: Path, monkeypatch):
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
        "_env_defaults": dict(SETTINGS._env_defaults),
        "SETTINGS_FILE": cfg.SETTINGS_FILE,
    }

    monkeypatch.delenv("FORGEHUB_CLI_DATA_DIR", raising=False)
    monkeypatch.delenv("FORGEHUB_DATA_DIR", raising=False)
    monkeypatch.setenv("FORGEHUB_NO_WORKFLOW_SYNC", "1")
    monkeypatch.setenv("FORGEHUB_WILDCARD_DIRS", "")
    monkeypatch.setattr("forgehub_backend.main.start_wildcard_sync", lambda: None)

    SETTINGS._env_defaults["runpod_api_key"] = ""
    SETTINGS._env_defaults["runpod_endpoint_id"] = ""
    SETTINGS._env_defaults["runpod_base_url"] = "https://api.runpod.ai/v2/"
    SETTINGS._env_defaults["batch_concurrency"] = 1
    SETTINGS.default_data_dir = default_dir.resolve()
    SETTINGS.bootstrap_settings_file = default_dir.resolve() / "settings.json"
    SETTINGS.default_storage_dir = default_dir.resolve() / "storage"
    SETTINGS.wildcard_dirs = ""
    WildcardLoader.unload()
    resolve_and_load_data_dir()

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


def _populate_storage(base: Path) -> None:
    (base / "outputs" / "sub").mkdir(parents=True, exist_ok=True)
    (base / "outputs" / "img1.png").write_bytes(b"1234567890")  # 10 bytes
    (base / "outputs" / "sub" / "vid1.mp4").write_bytes(b"12345")  # 5 bytes
    (base / "uploads").mkdir(parents=True, exist_ok=True)
    (base / "uploads" / "ref.jpg").write_bytes(b"abcd")  # 4 bytes
    (base / "thumbs").mkdir(parents=True, exist_ok=True)
    (base / "thumbs" / "t1.jpg").write_bytes(b"xyz")  # 3 bytes
    (base / "workflows").mkdir(parents=True, exist_ok=True)
    (base / "workflows" / "sample.json").write_text("{}", encoding="utf-8")
    (base / "wildcards").mkdir(parents=True, exist_ok=True)
    (base / "wildcards" / "tags.txt").write_text("tag1\n", encoding="utf-8")


def test_cleanup_summary_counts_categories_and_totals(clean_storage_env: Path):
    storage = clean_storage_env / "storage"
    _populate_storage(storage)
    settings_path = clean_storage_env / "settings.json"
    settings_path.write_text(json.dumps({"runpod_api_key": "rpa_secret"}), encoding="utf-8")
    resolve_and_load_data_dir()

    with TestClient(app) as client:
        app.state.backend.store.create_job(JobRecord(
            job_id="j1",
            workflow_id="wf1",
            status="success",
            created_at=time.time(),
            outputs=[JobOutput(filename="img1.png", url="/outputs/img1.png")],
        ))
        app.state.backend.store.create_batch(BatchRecord(
            batch_id="b1",
            workflow_id="wf1",
            status="completed",
            total_count=1,
            created_at=time.time(),
        ))

        res = client.get("/settings/storage/cleanup-summary")
        assert res.status_code == 200
        data = res.json()
        assert data["data_dir"] == str(clean_storage_env.resolve())
        assert data["has_active_work"] is False
        cats = data["categories"]
        assert cats["outputs"] == {"files": 2, "bytes": 15}
        assert cats["uploads"] == {"files": 1, "bytes": 4}
        assert cats["thumbs"] == {"files": 1, "bytes": 3}
        assert cats["database"]["jobs"] == 1
        assert cats["database"]["batches"] == 1
        assert cats["database"]["files"] >= 1
        assert cats["database"]["bytes"] > 0
        assert cats["settings"]["exists"] is True
        assert cats["settings"]["files"] == 1
        assert cats["settings"]["bytes"] == settings_path.stat().st_size

        assert data["totals_keep_settings"]["files"] == 4 + cats["database"]["files"]
        assert data["totals_keep_settings"]["bytes"] == 22 + cats["database"]["bytes"]
        assert data["totals_reset_all"]["files"] == data["totals_keep_settings"]["files"] + 1
        assert data["totals_reset_all"]["bytes"] == data["totals_keep_settings"]["bytes"] + cats["settings"]["bytes"]


def test_cleanup_requires_exact_uppercase_yes(clean_storage_env: Path):
    storage = clean_storage_env / "storage"
    _populate_storage(storage)

    with TestClient(app) as client:
        for bad_confirm in ("", "yes", "Yes", "NO", "SIM", None):
            r = client.post("/settings/storage/cleanup", json={"confirm": bad_confirm, "keep_settings": True})
            assert r.status_code == 400
    assert (storage / "outputs" / "img1.png").is_file()


def test_cleanup_blocked_when_active_job_or_batch(clean_storage_env: Path):
    storage = clean_storage_env / "storage"
    _populate_storage(storage)

    with TestClient(app) as client:
        app.state.backend.store.create_job(JobRecord(
            job_id="active-job",
            workflow_id="wf1",
            status="in_progress",
            created_at=time.time(),
        ))
        summary = client.get("/settings/storage/cleanup-summary").json()
        assert summary["has_active_work"] is True

        r1 = client.post("/settings/storage/cleanup", json={"confirm": "YES", "keep_settings": True})
        assert r1.status_code == 409

        app.state.backend.store.update_job("active-job", status="success")
        app.state.backend.store.create_batch(BatchRecord(
            batch_id="active-batch",
            workflow_id="wf1",
            status="running",
            total_count=3,
            created_at=time.time(),
        ))
        r2 = client.post("/settings/storage/cleanup", json={"confirm": "YES", "keep_settings": True})
        assert r2.status_code == 409
    assert (storage / "outputs" / "img1.png").is_file()


def test_cleanup_keep_settings_true_wipes_generation_data_and_preserves_settings_and_catalog(
    clean_storage_env: Path,
):
    storage = clean_storage_env / "storage"
    _populate_storage(storage)
    settings_path = clean_storage_env / "settings.json"
    settings_path.write_text(
        json.dumps({"runpod_api_key": "rpa_keep", "runpod_endpoint_id": "ep-keep"}),
        encoding="utf-8",
    )
    resolve_and_load_data_dir()

    with TestClient(app) as client:
        app.state.backend.store.create_job(JobRecord(
            job_id="old-job",
            workflow_id="wf1",
            status="success",
            created_at=time.time(),
            parameters={"prompt": "old prompt"},
        ))

        res = client.post("/settings/storage/cleanup", json={"confirm": "YES", "keep_settings": True})
        assert res.status_code == 200
        body = res.json()
        assert body["keep_settings"] is True
        assert body["deleted_files"] >= 5
        assert body["skipped_errors"] == []
        assert body["settings"]["runpod_api_key_set"] is True
        assert body["settings"]["runpod_endpoint_id"] == "ep-keep"

        # Generation dirs cleaned, catalog preserved
        assert list((storage / "outputs").rglob("*")) == []
        assert list((storage / "uploads").rglob("*")) == []
        assert list((storage / "thumbs").rglob("*")) == []
        assert (storage / "workflows" / "sample.json").is_file()
        assert (storage / "wildcards" / "tags.txt").is_file()
        assert settings_path.is_file()

        # History is empty and new jobs can still be recorded cleanly
        assert client.get("/outputs").json()["outputs"] == []
        assert client.get("/jobs").json()["jobs"] == []
        app.state.backend.store.create_job(JobRecord(
            job_id="fresh-job",
            workflow_id="wf1",
            status="success",
            created_at=time.time(),
        ))
        assert [j["job_id"] for j in client.get("/jobs").json()["jobs"]] == ["fresh-job"]


def test_cleanup_keep_settings_false_clears_settings_and_preserves_bootstrap_data_dir(
    clean_storage_env: Path, tmp_path: Path
):
    custom_dir = tmp_path / "custom_target"
    _populate_storage(custom_dir / "storage")
    # Also simulate bootstrap settings.json having a data_dir pointer alongside credentials
    (clean_storage_env / "settings.json").write_text(
        json.dumps({"data_dir": str(custom_dir), "runpod_api_key": "rpa_boot", "runpod_endpoint_id": "ep-boot"}),
        encoding="utf-8",
    )

    # First test clearing custom_dir's own settings.json
    (custom_dir / "settings.json").write_text(
        json.dumps({"runpod_api_key": "rpa_custom", "runpod_endpoint_id": "ep-custom", "batch_concurrency": 4}),
        encoding="utf-8",
    )
    resolve_and_load_data_dir()
    assert SETTINGS.runpod_endpoint_id == "ep-custom"

    with TestClient(app) as client:
        res1 = client.post("/settings/storage/cleanup", json={"confirm": "YES", "keep_settings": False})
        assert res1.status_code == 200
        s1 = res1.json()["settings"]
        assert s1["runpod_api_key_set"] is False
        assert s1["runpod_endpoint_id"] == ""
        assert s1["batch_concurrency"] == 1
        assert not (custom_dir / "settings.json").exists()

    # Now switch to default (bootstrap) with credentials + a stale data_dir pointer and clear with keep_settings=False
    (clean_storage_env / "settings.json").write_text(
        json.dumps({"data_dir": str(tmp_path / "missing_fallback"), "runpod_api_key": "rpa_boot", "runpod_endpoint_id": "ep-boot"}),
        encoding="utf-8",
    )
    _populate_storage(clean_storage_env / "storage")
    resolve_and_load_data_dir()
    assert SETTINGS.data_dir_fallback is True
    assert SETTINGS.runpod_endpoint_id == "ep-boot"

    with TestClient(app) as client:
        res2 = client.post("/settings/storage/cleanup", json={"confirm": "YES", "keep_settings": False})
        assert res2.status_code == 200
        s2 = res2.json()["settings"]
        assert s2["runpod_api_key_set"] is False
        assert s2["runpod_endpoint_id"] == ""

    boot_saved = json.loads((clean_storage_env / "settings.json").read_text(encoding="utf-8"))
    assert boot_saved == {"data_dir": str(tmp_path / "missing_fallback")}


def test_cleanup_preserve_favorites_keeps_favorite_files_tags_collections_and_jobs(
    clean_storage_env: Path,
):
    storage = clean_storage_env / "storage"
    _populate_storage(storage)
    (storage / "outputs" / "img1.png.meta.json").write_text(
        json.dumps({"app": "forgehub", "parameters": {"prompt": "keep me"}}),
        encoding="utf-8",
    )

    with TestClient(app) as client:
        store = app.state.backend.store
        store.create_job(JobRecord(
            job_id="fav-job",
            workflow_id="wf1",
            status="success",
            created_at=time.time(),
            outputs=[JobOutput(filename="img1.png", url="/outputs/img1.png")],
        ))
        store.create_job(JobRecord(
            job_id="disp-job",
            workflow_id="wf1",
            status="success",
            created_at=time.time(),
            outputs=[JobOutput(filename="vid1.mp4", subfolder="sub", url="/outputs/vid1.mp4?subfolder=sub")],
        ))
        client.patch("/outputs/img1.png/favorite", json={"favorite": True})
        client.patch("/outputs/img1.png/annotations", json={"tags": ["keep"], "notes": "Favorite note"})
        col_id = client.post("/library/collections", json={"name": "Kept"}).json()["collection_id"]
        client.post(f"/library/collections/{col_id}/items", json={"items": [{"filename": "img1.png", "subfolder": ""}]})

        summary = client.get("/settings/storage/cleanup-summary").json()
        assert summary["favorites"]["items"] == 1
        assert summary["favorites"]["files"] == 2  # img1.png + img1.png.meta.json

        res = client.post(
            "/settings/storage/cleanup",
            json={"confirm": "YES", "keep_settings": True, "preserve_favorites": True},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["preserve_favorites"] is True
        assert body["preserved_favorites"] == 1

        # Favorite file & sidecar remain; non-favorite, uploads, and thumbs are deleted
        assert (storage / "outputs" / "img1.png").is_file()
        assert (storage / "outputs" / "img1.png.meta.json").is_file()
        assert not (storage / "outputs" / "sub" / "vid1.mp4").exists()
        assert not (storage / "uploads" / "ref.jpg").exists()
        assert not (storage / "thumbs" / "t1.jpg").exists()

        # Favorite metadata, collection, and linked job survived while disposable job was pruned
        lib = client.get("/library/items").json()
        assert lib["total"] == 1
        assert lib["items"][0]["filename"] == "img1.png"
        assert lib["items"][0]["tags"] == ["keep"]
        assert lib["items"][0]["notes"] == "Favorite note"
        assert col_id in lib["items"][0]["collection_ids"]
        surviving_jobs = {j["job_id"] for j in client.get("/jobs").json()["jobs"]}
        assert "fav-job" in surviving_jobs
        assert "disp-job" not in surviving_jobs

        # Portuguese lang setting persists cleanly
        r_lang = client.put("/settings", json={"lang": "pt"})
        assert r_lang.status_code == 200
        assert r_lang.json()["lang"] == "pt"
