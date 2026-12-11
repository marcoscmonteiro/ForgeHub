import json
import sqlite3
import time
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

from forgehub_backend import config as cfg
from forgehub_backend.comfy_cloud_client import ComfyCloudClient
from forgehub_backend.config import SETTINGS
from forgehub_backend.job_store import JobStore
from forgehub_backend.main import app
from forgehub_backend.models import BatchRecord, JobRecord, WorkflowMeta


def test_config_comfy_cloud_and_custom_dirs(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    assert SETTINGS.custom_workflows_dir == tmp_path / "custom_workflows"
    assert SETTINGS.custom_runpod_workflows_dir == tmp_path / "custom_workflows" / "runpod"
    assert SETTINGS.custom_comfy_cloud_workflows_dir == tmp_path / "custom_workflows" / "comfy-cloud"

    settings_file = tmp_path / "settings.json"
    monkeypatch.setattr(cfg, "SETTINGS_FILE", settings_file)
    monkeypatch.setattr(SETTINGS, "comfy_cloud_api_key", "")
    monkeypatch.setattr(SETTINGS, "comfy_cloud_base_url", "https://cloud.comfy.org")

    cfg.save_overrides({
        "comfy_cloud_api_key": "  comfyui_secret_123  ",
        "comfy_cloud_base_url": "https://my-dep.run.comfy.app/",
    })
    assert SETTINGS.comfy_cloud_api_key == "comfyui_secret_123"
    assert SETTINGS.comfy_cloud_base_url == "https://my-dep.run.comfy.app"

    saved = json.loads(settings_file.read_text(encoding="utf-8"))
    assert saved["comfy_cloud_base_url"] == "https://my-dep.run.comfy.app"

    # Empty comfy_cloud_base_url resets to default
    cfg.save_overrides({"comfy_cloud_base_url": ""})
    assert SETTINGS.comfy_cloud_base_url == "https://cloud.comfy.org"

    SETTINGS.reset_runtime_overrides()


def test_models_defaults():
    meta = WorkflowMeta(id="wf-1", name="Test WF")
    assert meta.provider == "runpod"
    assert meta.comfy_cloud_url == ""
    assert meta.remote_source_path == ""
    assert meta.base_workflow_id == ""
    assert meta.is_custom is False

    job = JobRecord(job_id="j1", workflow_id="wf-1", status="queued", created_at=1.0)
    assert job.provider == "runpod"

    batch = BatchRecord(batch_id="b1", workflow_id="wf-1", status="running", total_count=1, created_at=1.0)
    assert batch.provider == "runpod"


def test_job_store_provider_migration_and_crud(tmp_path: Path):
    db_path = tmp_path / "jobs.db"
    # Create a legacy DB without the 'provider' column on jobs and batches
    conn = sqlite3.connect(str(db_path))
    conn.executescript(
        """
        CREATE TABLE jobs (
            job_id TEXT PRIMARY KEY,
            workflow_id TEXT NOT NULL,
            workflow_name TEXT NOT NULL DEFAULT '',
            endpoint_id TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL,
            remote_status TEXT,
            created_at REAL NOT NULL,
            started_at REAL,
            finished_at REAL,
            elapsed_ms INTEGER,
            delay_ms INTEGER,
            execution_ms INTEGER,
            download_ms INTEGER,
            cost_usd REAL,
            error TEXT,
            parameters_json TEXT NOT NULL DEFAULT '{}',
            parameters_expanded_json TEXT NOT NULL DEFAULT '{}',
            inputs_json TEXT NOT NULL DEFAULT '{}',
            texts_json TEXT NOT NULL DEFAULT '{}',
            total_download_bytes INTEGER NOT NULL DEFAULT 0,
            bytes_downloaded INTEGER NOT NULL DEFAULT 0,
            bytes_total INTEGER,
            files_done INTEGER NOT NULL DEFAULT 0,
            files_total INTEGER NOT NULL DEFAULT 0,
            outputs_json TEXT NOT NULL DEFAULT '[]'
        );
        CREATE TABLE batches (
            batch_id TEXT PRIMARY KEY,
            workflow_id TEXT NOT NULL,
            workflow_name TEXT NOT NULL DEFAULT '',
            endpoint_id TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL,
            total_count INTEGER NOT NULL,
            submitted_count INTEGER NOT NULL DEFAULT 0,
            completed_count INTEGER NOT NULL DEFAULT 0,
            failed_count INTEGER NOT NULL DEFAULT 0,
            cancelled_count INTEGER NOT NULL DEFAULT 0,
            active_count INTEGER NOT NULL DEFAULT 0,
            max_in_flight INTEGER NOT NULL DEFAULT 1,
            created_at REAL NOT NULL,
            finished_at REAL,
            error TEXT,
            request_json TEXT NOT NULL DEFAULT '{}'
        );
        INSERT INTO jobs (job_id, workflow_id, status, created_at) VALUES ('legacy-1', 'wf-old', 'success', 100.0);
        INSERT INTO batches (batch_id, workflow_id, status, total_count, created_at) VALUES ('legacy-b', 'wf-old', 'completed', 1, 100.0);
        """
    )
    conn.commit()
    conn.close()

    store = JobStore(db_path=db_path)
    legacy_job = store.get_job("legacy-1", check_files=False)
    assert legacy_job is not None
    assert legacy_job.provider == "runpod"

    legacy_batch = store.get_batch("legacy-b")
    assert legacy_batch is not None
    assert legacy_batch.provider == "runpod"

    now = time.time()
    store.create_job(JobRecord(
        job_id="cc-job-1",
        workflow_id="cc-wf",
        provider="comfy_cloud",
        status="queued",
        created_at=now,
    ))
    store.create_batch(BatchRecord(
        batch_id="cc-batch-1",
        workflow_id="cc-wf",
        provider="comfy_cloud",
        status="running",
        total_count=2,
        created_at=now,
    ))

    loaded_job = store.get_job("cc-job-1", check_files=False)
    assert loaded_job is not None
    assert loaded_job.provider == "comfy_cloud"

    loaded_batch = store.get_batch("cc-batch-1")
    assert loaded_batch is not None
    assert loaded_batch.provider == "comfy_cloud"


@pytest.mark.asyncio
async def test_comfy_cloud_client_requests(monkeypatch, tmp_path: Path):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    client = ComfyCloudClient(api_key="comfyui_test_key", base_url="https://cloud.comfy.org/")
    assert client.base_url == "https://cloud.comfy.org"
    assert client.auth_headers() == {
        "X-API-Key": "comfyui_test_key",
        "Authorization": "Bearer comfyui_test_key",
    }
    assert client.asset_content_url("abc/123") == "https://cloud.comfy.org/api/v2/assets/abc%2F123/content"

    calls: list[tuple[str, str, dict]] = []

    class _FakeResp:
        def __init__(self, status: int, payload: object):
            self.status = status
            self.ok = 200 <= status < 300
            self._payload = payload

        async def text(self) -> str:
            return json.dumps(self._payload) if self._payload is not None else ""

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

    class _FakeSession:
        def __init__(self):
            self.closed = False

        def request(self, method: str, url: str, **kwargs):
            calls.append((method, url, kwargs))
            if url.endswith("/api/user"):
                return _FakeResp(200, {"email": "dev@example.com"})
            if "/api/userdata?" in url:
                return _FakeResp(200, [{"path": "workflows/demo.json"}])
            if "/api/userdata/workflows%2Fdemo.json" in url and method == "GET":
                return _FakeResp(200, {"1": {"class_type": "LoadImage", "inputs": {}}})
            if url.endswith("/api/v2/assets"):
                return _FakeResp(201, {"id": "asset_1", "name": "input.png"})
            if url.endswith("/api/v2/jobs") and method == "POST":
                return _FakeResp(201, {"id": "job_42", "status": "pending"})
            return _FakeResp(200, {})

        async def close(self):
            self.closed = True

    client._session = _FakeSession()  # type: ignore[assignment]

    user = await client.get_user()
    assert user["email"] == "dev@example.com"

    wfs = await client.list_workflows()
    assert len(wfs) == 1
    assert "dir=workflows%2F" in calls[-1][1]

    dl = await client.download_workflow("workflows/demo.json")
    assert "1" in dl
    assert calls[-1][1] == "https://cloud.comfy.org/api/userdata/workflows%2Fdemo.json"

    asset = await client.upload_asset(b"pngbytes", "input.png", "image/png")
    assert asset["id"] == "asset_1"
    form_data = calls[-1][2]["data"]
    field_names = [f[0]["name"] for f in form_data._fields]
    assert field_names == ["content_type", "file_path", "file"]
    assert form_data._fields[0][2] == "image/png"
    assert form_data._fields[1][2] == "input.png"

    job = await client.submit_job({"1": {"class_type": "KSampler", "inputs": {}}}, idempotency_key="idem-1")
    assert job["id"] == "job_42"
    assert calls[-1][2]["headers"] == {"Idempotency-Key": "idem-1"}
    assert calls[-1][2]["json"] == {"workflow": {"1": {"class_type": "KSampler", "inputs": {}}}}

    await client.close()


def test_settings_and_comfy_cloud_test_route(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(cfg, "SETTINGS_FILE", tmp_path / "settings.json")
    monkeypatch.setattr(SETTINGS, "comfy_cloud_api_key", "")
    monkeypatch.setattr(SETTINGS, "comfy_cloud_base_url", "https://cloud.comfy.org")

    client = TestClient(app)

    res_get = client.get("/settings")
    assert res_get.status_code == 200
    data = res_get.json()
    assert data["comfy_cloud_api_key_set"] is False
    assert data["comfy_cloud_base_url"] == "https://cloud.comfy.org"

    res_put = client.put("/settings", json={
        "comfy_cloud_api_key": "comfyui_abc",
        "comfy_cloud_base_url": "https://cloud.comfy.org/",
    })
    assert res_put.status_code == 200
    assert res_put.json()["comfy_cloud_api_key_set"] is True
    assert res_put.json()["comfy_cloud_base_url"] == "https://cloud.comfy.org"

    # Missing key returns 400 when cleared
    monkeypatch.setattr(SETTINGS, "comfy_cloud_api_key", "")
    res_missing = client.post("/comfy-cloud/test", json={})
    assert res_missing.status_code == 400

    # Mocked success returns 200
    monkeypatch.setattr(ComfyCloudClient, "get_user", AsyncMock(return_value={"email": "user@comfy.org"}))
    res_ok = client.post("/comfy-cloud/test", json={"api_key": "comfyui_abc"})
    assert res_ok.status_code == 200
    body = res_ok.json()
    assert body["ok"] is True
    assert body["user"]["email"] == "user@comfy.org"
