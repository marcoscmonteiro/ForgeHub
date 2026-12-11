import http.server
import json
import threading
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

from forgehub_backend.comfy_cloud_client import ComfyCloudClient
from forgehub_backend.config import SETTINGS
from forgehub_backend.executor import RunPodServerlessBackend
from forgehub_backend.files import read_uploaded_bytes, save_output_url
from forgehub_backend.job_store import JobStore
from forgehub_backend.main import app
from forgehub_backend.models import WorkflowMeta


def test_save_output_url_sends_custom_headers_and_read_uploaded_bytes(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    uploads = tmp_path / "uploads"
    uploads.mkdir(parents=True)
    (uploads / "ref.png").write_bytes(b"PNG_BYTES")

    raw, safe = read_uploaded_bytes("ref.png")
    assert raw == b"PNG_BYTES"
    assert safe == "ref.png"

    captured_headers: dict[str, str] = {}

    class _Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            captured_headers.update({k.lower(): v for k, v in self.headers.items()})
            self.send_response(200)
            self.send_header("Content-Type", "image/png")
            self.send_header("Content-Length", "7")
            self.end_headers()
            self.wfile.write(b"OUT_PNG")

        def log_message(self, fmt, *args):
            pass

    server = http.server.HTTPServer(("127.0.0.1", 0), _Handler)
    port = server.server_address[1]
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    try:
        saved = save_output_url(
            "result.png",
            f"http://127.0.0.1:{port}/api/v2/assets/a1/content",
            headers={"X-API-Key": "comfyui_secret"},
        )
        assert saved.is_file()
        assert saved.read_bytes() == b"OUT_PNG"
        assert captured_headers.get("x-api-key") == "comfyui_secret"
    finally:
        server.shutdown()
        server.server_close()


@pytest.mark.asyncio
async def test_comfy_cloud_backend_queue_poll_download_cancel_and_resume(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "comfy_cloud_api_key", "comfyui_key_99")
    monkeypatch.setattr(SETTINGS, "comfy_cloud_base_url", "https://cloud.comfy.org")

    uploads = tmp_path / "uploads"
    uploads.mkdir(parents=True)
    (uploads / "in.png").write_bytes(b"INPUT_PNG")

    class _FakeRunPodClient:
        api_key = "rp"
        base_url = "https://api.runpod.ai/v2/ep"

        async def run(self, *args, **kwargs):
            raise AssertionError("RunPod client should not be called for comfy_cloud")

        async def cancel(self, *args, **kwargs):
            raise AssertionError("RunPod cancel should not be called for comfy_cloud")

    store = JobStore(db_path=tmp_path / "jobs.db")
    backend = RunPodServerlessBackend(client=_FakeRunPodClient(), store=store, auto_monitor=False)

    submitted_graphs: list[dict] = []
    cancelled_ids: list[str] = []
    status_sequence = [
        {"id": "cc-job-101", "status": "pending"},
        {"id": "cc-job-101", "status": "in_progress"},
        {
            "id": "cc-job-101",
            "status": "completed",
            "outputs": [
                {"asset_id": "asset-out-1", "filename": "rendered.png", "kind": "image"}
            ],
        },
    ]

    class _FakeComfyClient(ComfyCloudClient):
        async def upload_asset(self, data: bytes, filename: str, content_type: str = "application/octet-stream"):
            assert data == b"INPUT_PNG"
            assert filename == "in.png"
            return {"id": "asset-in-1", "name": "uploaded_in.png"}

        async def submit_job(self, prompt_graph: dict, idempotency_key: str | None = None):
            submitted_graphs.append(prompt_graph)
            return {"id": "cc-job-101", "status": "pending"}

        async def get_job_status(self, job_id: str):
            assert job_id == "cc-job-101"
            return status_sequence.pop(0)

        async def cancel_job(self, job_id: str):
            cancelled_ids.append(job_id)
            return {"id": job_id, "status": "cancelled"}

    fake_cc = _FakeComfyClient(api_key="comfyui_key_99", base_url="https://cloud.comfy.org")
    backend._comfy_clients["https://cloud.comfy.org"] = fake_cc

    workflow = {
        "1": {"class_type": "LoadImage", "inputs": {"image": "placeholder.png"}},
        "2": {"class_type": "CLIPTextEncode", "inputs": {"text": "old"}},
    }
    job_id = await backend.queue(
        workflow,
        {"2:text": "hello comfy cloud"},
        {"images": ["in.png"]},
        job_meta={"workflow": "cc-wf", "workflow_name": "CC WF", "parameters": {"2:text": "hello comfy cloud"}},
        provider="comfy_cloud",
    )
    assert job_id == "cc-job-101"
    assert submitted_graphs[0]["1"]["inputs"]["image"] == {
        "__type": "core/ASSET",
        "info": {"id": "asset-in-1", "file_path": "uploaded_in.png"},
    }
    assert submitted_graphs[0]["2"]["inputs"]["text"] == "hello comfy cloud"

    rec = store.get_job(job_id, check_files=False)
    assert rec is not None
    assert rec.provider == "comfy_cloud"
    assert rec.endpoint_id == "https://cloud.comfy.org"

    # Simulate restart recovery: fresh backend instance reads provider from SQLite
    backend2 = RunPodServerlessBackend(client=_FakeRunPodClient(), store=store, auto_monitor=False)
    resumed = await backend2.resume_active_jobs()
    assert resumed == 1
    assert backend2._provider_for_job(job_id) == "comfy_cloud"
    backend2._comfy_clients["https://cloud.comfy.org"] = fake_cc

    # Intercept save_output_url to verify headers & write file
    seen_dl: list[dict] = []

    def _fake_save_output_url(filename, url, *, subfolder="", cancel_event=None, on_progress=None, meta=None, headers=None):
        seen_dl.append({"filename": filename, "url": url, "headers": headers})
        out = tmp_path / "outputs" / filename
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(b"FINAL_PNG")
        return out

    monkeypatch.setattr("forgehub_backend.executor.save_output_url", _fake_save_output_url)

    st1 = await backend2._poll_once(job_id)
    assert st1.status == "running"
    assert st1.remote_status == "IN_QUEUE"
    assert st1.cost_usd is None

    st2 = await backend2._poll_once(job_id)
    assert st2.status == "running"
    assert st2.remote_status == "IN_PROGRESS"

    st3 = await backend2._poll_once(job_id)
    assert st3.status == "success"
    assert st3.cost_usd is None
    assert len(st3.outputs) == 1
    assert st3.outputs[0].filename == "rendered.png"
    assert seen_dl[0]["url"] == "https://cloud.comfy.org/api/v2/assets/asset-out-1/content"
    assert seen_dl[0]["headers"] == {
        "X-API-Key": "comfyui_key_99",
        "Authorization": "Bearer comfyui_key_99",
    }

    # Verify cancel dispatches to ComfyCloudClient.cancel_job
    store.create_job(rec.model_copy(update={"job_id": "cc-job-cancel", "status": "queued"}))
    await backend2.cancel("cc-job-cancel")
    assert cancelled_ids == ["cc-job-cancel"]


def test_normalize_comfy_cloud_v2_status_and_error():
    from forgehub_backend.executor import _normalize_comfy_cloud_status

    client = ComfyCloudClient(api_key="comfyui_key_99", base_url="https://cloud.comfy.org")
    ok = _normalize_comfy_cloud_status(
        {
            "id": "job-v2-1",
            "status": "succeeded",
            "outputs": [{"id": "asset-1", "name": "out.png", "url": "/api/v2/assets/asset-1/content"}],
        },
        client,
    )
    assert ok["status"] == "COMPLETED"
    assert ok["output"]["outputs"][0]["url"] == "https://cloud.comfy.org/api/v2/assets/asset-1/content"

    err = _normalize_comfy_cloud_status(
        {
            "id": "job-v2-2",
            "status": "failed",
            "error": {"code": "execution_error", "message": "boom"},
        },
        client,
    )
    assert err["status"] == "FAILED"
    assert err["error"] == "boom"


def test_execute_route_comfy_cloud_validation_and_dispatch(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("FORGEHUB_NO_WORKFLOW_SYNC", "1")
    monkeypatch.setattr("forgehub_backend.main.start_wildcard_sync", lambda: None)
    monkeypatch.setattr("forgehub_backend.main.start_workflow_sync", lambda: None)
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "data_dir", tmp_path)

    wf_dir = tmp_path / "wf_dir"
    wf_dir.mkdir(parents=True)
    monkeypatch.setattr(SETTINGS, "workflow_dir", wf_dir)

    wf_graph = {"1": {"class_type": "CLIPTextEncode", "inputs": {"text": "hi"}}}
    wf_meta = WorkflowMeta(
        id="cc-demo",
        name="CC Demo",
        provider="comfy_cloud",
        parameters=[{"key": "prompt", "label": "Prompt", "type": "text", "target": "node:1:text"}],
        outputs=["image"],
    )
    (wf_dir / "cc-demo.json").write_text(json.dumps(wf_graph), encoding="utf-8")
    (wf_dir / "cc-demo.meta.json").write_text(wf_meta.model_dump_json(), encoding="utf-8")

    with TestClient(app) as client:
        monkeypatch.setattr(SETTINGS, "comfy_cloud_api_key", "")
        res_no_key = client.post("/execute", json={"workflow_id": "cc-demo", "parameters": {"prompt": "sky"}})
        assert res_no_key.status_code == 400

        monkeypatch.setattr(SETTINGS, "comfy_cloud_api_key", "comfyui_live_key")
        monkeypatch.setattr(SETTINGS, "comfy_cloud_base_url", "https://cloud.comfy.org")
        mock_submit = AsyncMock(return_value={"id": "cc-exec-777", "status": "pending"})
        monkeypatch.setattr(ComfyCloudClient, "submit_job", mock_submit)

        res_ok = client.post("/execute", json={"workflow_id": "cc-demo", "parameters": {"prompt": "sky"}})
        assert res_ok.status_code == 200
        assert res_ok.json()["prompt_id"] == "cc-exec-777"
        assert mock_submit.await_count == 1
