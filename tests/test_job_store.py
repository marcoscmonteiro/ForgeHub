import json
import time
from pathlib import Path

from forgehub_backend.config import SETTINGS
from forgehub_backend.files import write_output_meta
from forgehub_backend.job_store import JobStore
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
