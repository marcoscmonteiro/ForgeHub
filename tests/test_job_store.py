import json
import sqlite3
import time
from pathlib import Path

from fastapi.testclient import TestClient

from forgehub_backend.config import SETTINGS
from forgehub_backend.files import write_output_meta
from forgehub_backend.job_store import JobStore
from forgehub_backend.main import app
from forgehub_backend.models import JobOutput, JobRecord


def test_job_store_crud_and_filters(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    (tmp_path / "outputs").mkdir(parents=True)
    (tmp_path / "outputs" / "img_ok.png").write_bytes(b"12345")

    store = JobStore()
    now = time.time()
    store.create_job(JobRecord(
        job_id="job-active",
        workflow_id="qwen21-t2i",
        workflow_name="Qwen Image 2.1 T2I",
        status="downloading",
        created_at=now + 2,
        started_at=now + 2,
        parameters={"prompt": "cyberpunk fox", "image_size": "1024x1024"},
        bytes_downloaded=512,
        bytes_total=1024,
    ))
    store.create_job(JobRecord(
        job_id="job-ok",
        workflow_id="qwen21-t2i",
        workflow_name="Qwen Image 2.1 T2I",
        status="success",
        created_at=now + 1,
        started_at=now,
        finished_at=now + 5,
        elapsed_ms=5000,
        total_download_bytes=5,
        parameters={"prompt": "lakeside dusk"},
        outputs=[JobOutput(filename="img_ok.png", url="/outputs/img_ok.png", size=5, media_type="image")],
    ))
    store.create_job(JobRecord(
        job_id="job-err",
        workflow_id="mmh3-t2va",
        workflow_name="MiniMax H3 T2VA",
        status="error",
        created_at=now,
        error="ComfyUI /prompt HTTP 400: value_not_in_list",
        parameters={"prompt": "dancing robot"},
    ))

    active, total_active = store.list_jobs(status="active")
    assert total_active == 1
    assert active[0].job_id == "job-active"

    hist, total_hist = store.list_jobs(status="history")
    assert total_hist == 2
    assert [j.job_id for j in hist] == ["job-ok", "job-err"]
    assert hist[0].outputs[0].exists is True

    # Delete the file on disk and verify exists reflects reality while history stays intact.
    (tmp_path / "outputs" / "img_ok.png").unlink()
    reloaded = store.get_job("job-ok", check_files=True)
    assert reloaded is not None
    assert reloaded.outputs[0].exists is False
    assert reloaded.total_download_bytes == 5

    # Search by error text & workflow filter
    found, count = store.list_jobs(q="value_not_in_list")
    assert count == 1 and found[0].job_id == "job-err"

    by_wf, wf_count = store.list_jobs(workflow_id="qwen21-t2i")
    assert wf_count == 2

    assert store.delete_job("job-err") is True
    assert store.get_job("job-err") is None


def test_job_store_migrates_legacy_outputs(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    out_dir = tmp_path / "outputs"
    out_dir.mkdir(parents=True)
    jpg = out_dir / "legacy_shot.jpg"
    jpg.write_bytes(b"fakejpegbytes123456")
    write_output_meta(jpg, {
        "app": "forgehub",
        "workflow": "qwen21-t2i",
        "parameters": {"prompt": "old sunset prompt", "image_size": "1344x768"},
        "prompt_expanded": "expanded old sunset prompt",
        "texts": {"Final prompt": "final text"},
    })

    store = JobStore()
    migrated = store.migrate_legacy_outputs({"qwen21-t2i": "Qwen Image 2.1 Text to Image"})
    assert migrated == 1
    # Second call is a no-op (idempotent).
    assert store.migrate_legacy_outputs({"qwen21-t2i": "Qwen Image 2.1 Text to Image"}) == 0

    jobs, total = store.list_jobs(status="history")
    assert total == 1
    rec = jobs[0]
    assert rec.status == "success"
    assert rec.workflow_id == "qwen21-t2i"
    assert rec.workflow_name == "Qwen Image 2.1 Text to Image"
    assert rec.total_download_bytes == len(b"fakejpegbytes123456")
    assert rec.parameters["prompt"] == "old sunset prompt"
    assert rec.parameters_expanded["prompt"] == "expanded old sunset prompt"
    assert rec.outputs[0].filename == "legacy_shot.jpg"
    assert rec.outputs[0].exists is True


def test_find_job_by_output_and_backfill(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    out_dir = tmp_path / "outputs"
    (out_dir / "sub").mkdir(parents=True)
    (out_dir / "img_1.png").write_bytes(b"a")
    (out_dir / "img_10.png").write_bytes(b"b")
    (out_dir / "a.png").write_bytes(b"c")
    (out_dir / "sub" / "a.png").write_bytes(b"d")

    store = JobStore()
    now = time.time()
    store.create_job(JobRecord(
        job_id="job-1",
        workflow_id="wf1",
        status="success",
        created_at=now,
        outputs=[JobOutput(filename="img_1.png", url="/outputs/img_1.png")],
    ))
    store.create_job(JobRecord(
        job_id="job-10",
        workflow_id="wf1",
        status="success",
        created_at=now + 1,
        outputs=[JobOutput(filename="img_10.png", url="/outputs/img_10.png")],
    ))
    store.create_job(JobRecord(
        job_id="job-root-a",
        workflow_id="wf1",
        status="success",
        created_at=now + 2,
        outputs=[JobOutput(filename="a.png", subfolder="", url="/outputs/a.png")],
    ))
    store.create_job(JobRecord(
        job_id="job-sub-a",
        workflow_id="wf1",
        status="success",
        created_at=now + 3,
        outputs=[JobOutput(filename="a.png", subfolder="sub", url="/outputs/a.png?subfolder=sub")],
    ))

    # Exact lookup by (subfolder, filename)
    assert store.find_job_by_output("img_1.png").job_id == "job-1"
    assert store.find_job_by_output("img_10.png").job_id == "job-10"
    assert store.find_job_by_output("a.png", "").job_id == "job-root-a"
    assert store.find_job_by_output("a.png", "sub").job_id == "job-sub-a"
    assert store.find_job_by_output("a.png", "other") is None

    # Search by job_id in list_jobs
    found_by_id, count_by_id = store.list_jobs(q="job-sub-a")
    assert count_by_id == 1 and found_by_id[0].job_id == "job-sub-a"

    # Update outputs keeps index in sync
    store.update_job("job-1", outputs=[JobOutput(filename="img_1_renamed.png", url="/outputs/img_1_renamed.png")])
    assert store.find_job_by_output("img_1.png") is None
    assert store.find_job_by_output("img_1_renamed.png").job_id == "job-1"

    # Delete job removes index entry
    assert store.delete_job("job-10") is True
    assert store.find_job_by_output("img_10.png") is None

    # Simulate legacy DB lacking job_outputs rows and job_outputs_indexed marker
    conn = sqlite3.connect(str(store.db_path))
    try:
        conn.execute("DELETE FROM job_outputs")
        conn.execute("DELETE FROM store_meta WHERE key = 'job_outputs_indexed'")
        conn.commit()
    finally:
        conn.close()

    reopened = JobStore()
    assert reopened.find_job_by_output("a.png", "sub").job_id == "job-sub-a"
    assert reopened.find_job_by_output("img_1_renamed.png").job_id == "job-1"

    # Reset clears index cleanly
    reopened.reset()
    assert reopened.find_job_by_output("a.png", "sub") is None


def test_output_job_endpoint_sources(tmp_path: Path, monkeypatch):
    monkeypatch.delenv("FORGEHUB_CLI_DATA_DIR", raising=False)
    monkeypatch.delenv("FORGEHUB_DATA_DIR", raising=False)
    monkeypatch.setenv("FORGEHUB_NO_WORKFLOW_SYNC", "1")
    monkeypatch.setenv("FORGEHUB_WILDCARD_DIRS", "")
    monkeypatch.setattr("forgehub_backend.main.start_wildcard_sync", lambda: None)
    monkeypatch.setattr("forgehub_backend.main.start_workflow_sync", lambda: None)
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "data_dir", tmp_path)

    out_dir = tmp_path / "outputs"
    (out_dir / "nested").mkdir(parents=True)
    (out_dir / "nested" / "db_shot.png").write_bytes(b"dbpng")

    with TestClient(app) as client:
        # Write post-startup files so migrate_legacy_outputs does not import them on boot.
        meta_file = out_dir / "meta_only.jpg"
        meta_file.write_bytes(b"metajpg")
        write_output_meta(meta_file, {
            "app": "forgehub",
            "workflow": "qwen21-t2i",
            "parameters": {"prompt": "aurora sky", "steps": 20},
            "prompt_expanded": "expanded aurora sky",
            "texts": {"Final prompt": "final aurora sky"},
            "created": "2026-12-06T12:00:00Z",
        })
        (out_dir / "plain.jpg").write_bytes(b"plainjpg")

        app.state.backend.store.create_job(JobRecord(
            job_id="job-db-nested",
            workflow_id="qwen21-t2i",
            workflow_name="Qwen Image 2.1",
            status="success",
            created_at=time.time(),
            parameters={"prompt": "stored prompt"},
            outputs=[JobOutput(
                filename="db_shot.png",
                subfolder="nested",
                url="/outputs/db_shot.png?subfolder=nested",
            )],
        ))

        r1 = client.get("/outputs/db_shot.png/job?subfolder=nested")
        assert r1.status_code == 200
        d1 = r1.json()
        assert d1["source"] == "job_store"
        assert d1["job"]["job_id"] == "job-db-nested"
        assert d1["job"]["parameters"]["prompt"] == "stored prompt"

        r2 = client.get("/outputs/meta_only.jpg/job")
        assert r2.status_code == 200
        d2 = r2.json()
        assert d2["source"] == "embedded_meta"
        assert d2["job"]["parameters"]["prompt"] == "aurora sky"
        assert d2["job"]["parameters_expanded"]["prompt"] == "expanded aurora sky"
        assert d2["job"]["texts"]["Final prompt"] == "final aurora sky"

        r3 = client.get("/outputs/plain.jpg/job")
        assert r3.status_code == 200
        d3 = r3.json()
        assert (d3["source"], d3["job"]) == ("none", None)

        r4 = client.get("/outputs/does_not_exist.png/job")
        assert r4.status_code == 200
        d4 = r4.json()
        assert (d4["source"], d4["job"]) == ("none", None)
