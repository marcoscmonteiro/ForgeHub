import asyncio
import base64
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from forgehub_backend.config import SETTINGS
from forgehub_backend.executor import RunPodServerlessBackend
from forgehub_backend.job_store import JobStore
from forgehub_backend.main import app
from forgehub_backend.models import BatchRecord, ExecuteRequest, JobRecord


@pytest.mark.asyncio
async def test_batch_respects_max_in_flight_and_completes(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "runpod_poll_interval", 0.02)

    active_now = [0]
    peak_active = [0]

    class ControlledClient:
        def __init__(self):
            self.seq = 0
            self.started_at: dict[str, float] = {}

        async def run(self, payload):
            self.seq += 1
            jid = f"bjob-{self.seq}"
            self.started_at[jid] = time.monotonic()
            active_now[0] += 1
            peak_active[0] = max(peak_active[0], active_now[0])
            return jid

        async def status(self, job_id):
            if time.monotonic() - self.started_at[job_id] < 0.06:
                return {"id": job_id, "status": "IN_PROGRESS", "executionTime": 30}
            active_now[0] = max(0, active_now[0] - 1)
            return {
                "id": job_id,
                "status": "COMPLETED",
                "executionTime": 60,
                "output": {
                    "outputs": [{"filename": f"{job_id}.png", "b64": base64.b64encode(b"img").decode()}]
                },
            }

        async def cancel(self, job_id):
            return {}

        async def close(self):
            pass

    store = JobStore(tmp_path / "jobs.db")
    backend = RunPodServerlessBackend(client=ControlledClient(), store=store, auto_monitor=True)
    batch = BatchRecord(
        batch_id="batch-cap",
        workflow_id="wf",
        workflow_name="WF",
        status="running",
        total_count=5,
        max_in_flight=2,
        created_at=time.time(),
    )

    async def submit_iter(idx: int):
        return await backend.queue(
            {},
            {"prompt": f"item {idx}"},
            {"workflow": "wf.json"},
            job_meta={
                "workflow": "wf",
                "workflow_name": "WF",
                "parameters": {"prompt": f"item {idx}"},
                "batch_id": batch.batch_id,
                "batch_index": idx,
                "batch_total": batch.total_count,
            },
        )

    backend.start_batch(batch, submit_iter)
    for _ in range(120):
        cur = store.get_batch("batch-cap")
        if cur and cur.status == "completed":
            break
        await asyncio.sleep(0.05)
    await backend.close()

    final_batch = store.get_batch("batch-cap")
    assert final_batch is not None
    assert final_batch.status == "completed"
    assert final_batch.submitted_count == 5
    assert final_batch.completed_count == 5
    assert final_batch.failed_count == 0
    assert peak_active[0] <= 2


@pytest.mark.asyncio
async def test_cancel_batch_stops_pending_and_lets_running_finish_or_cancel_individually(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "runpod_poll_interval", 0.02)

    release_job1 = asyncio.Event()
    submitted_ids: list[str] = []

    class SlowRunningClient:
        def __init__(self):
            self.seq = 0
            self.cancelled: list[str] = []

        async def run(self, payload):
            self.seq += 1
            jid = f"run-{self.seq}"
            submitted_ids.append(jid)
            return jid

        async def status(self, job_id):
            if not release_job1.is_set():
                return {"id": job_id, "status": "IN_PROGRESS", "executionTime": 100}
            return {
                "id": job_id,
                "status": "COMPLETED",
                "executionTime": 200,
                "output": {
                    "outputs": [{"filename": f"{job_id}.png", "b64": base64.b64encode(b"ok").decode()}]
                },
            }

        async def cancel(self, job_id):
            self.cancelled.append(job_id)
            return {}

        async def close(self):
            pass

    client = SlowRunningClient()
    store = JobStore(tmp_path / "jobs.db")
    backend = RunPodServerlessBackend(client=client, store=store, auto_monitor=True)
    batch = BatchRecord(
        batch_id="batch-cancel",
        workflow_id="wf",
        workflow_name="WF",
        status="running",
        total_count=10,
        max_in_flight=1,
        created_at=time.time(),
    )

    async def submit_iter(idx: int):
        return await backend.queue(
            {},
            {"prompt": f"p{idx}"},
            {"workflow": "wf.json"},
            job_meta={
                "workflow": "wf",
                "workflow_name": "WF",
                "parameters": {"prompt": f"p{idx}"},
                "batch_id": batch.batch_id,
                "batch_index": idx,
                "batch_total": batch.total_count,
            },
        )

    backend.start_batch(batch, submit_iter)
    # Wait for first job to be submitted
    for _ in range(40):
        if len(submitted_ids) >= 1:
            break
        await asyncio.sleep(0.02)
    assert submitted_ids == ["run-1"]

    # Cancel batch with default cancel_active=False: stops remaining 9, keeps run-1 alive.
    res = await backend.cancel_batch("batch-cancel", cancel_active=False)
    assert res is not None
    assert res.status == "cancelled"
    assert res.submitted_count == 1
    assert client.cancelled == []

    # Verify run-1 is still active and finishes normally when released.
    job1 = store.get_job("run-1")
    assert job1 is not None and job1.status in ("queued", "in_progress")
    release_job1.set()
    for _ in range(60):
        job1 = store.get_job("run-1")
        if job1 and job1.status == "success":
            break
        await asyncio.sleep(0.03)
    assert job1 is not None and job1.status == "success"
    # No extra jobs beyond run-1 were ever submitted.
    assert submitted_ids == ["run-1"]

    # Also verify a running job from a cancelled batch can still be cancelled individually.
    release_job1.clear()
    batch2 = BatchRecord(
        batch_id="batch-cancel-ind",
        workflow_id="wf",
        workflow_name="WF",
        status="running",
        total_count=5,
        max_in_flight=1,
        created_at=time.time(),
    )

    async def submit_iter2(idx: int):
        return await backend.queue(
            {},
            {"prompt": f"q{idx}"},
            {"workflow": "wf.json"},
            job_meta={"workflow": "wf", "workflow_name": "WF", "batch_id": batch2.batch_id, "batch_index": idx, "batch_total": 5},
        )

    backend.start_batch(batch2, submit_iter2)
    for _ in range(40):
        if len(submitted_ids) >= 2:
            break
        await asyncio.sleep(0.02)
    await backend.cancel_batch("batch-cancel-ind", cancel_active=False)
    await backend.cancel("run-2")
    assert "run-2" in client.cancelled
    assert store.get_job("run-2").status == "cancelled"
    await backend.close()


@pytest.mark.asyncio
async def test_batch_circuit_breaker_stops_after_consecutive_failures(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "runpod_poll_interval", 0.02)

    store = JobStore(tmp_path / "jobs.db")
    backend = RunPodServerlessBackend(store=store, auto_monitor=False)
    batch = BatchRecord(
        batch_id="batch-fail",
        workflow_id="wf",
        workflow_name="WF",
        status="running",
        total_count=20,
        max_in_flight=1,
        created_at=time.time(),
    )
    attempts = [0]

    async def failing_submit(idx: int):
        attempts[0] += 1
        store.create_job(JobRecord(
            job_id=f"err-{idx}",
            workflow_id="wf",
            workflow_name="WF",
            status="error",
            created_at=time.time(),
            error="HTTP 400 validation failed",
            batch_id="batch-fail",
            batch_index=idx,
            batch_total=20,
        ))
        return None

    backend.start_batch(batch, failing_submit)
    for _ in range(60):
        cur = store.get_batch("batch-fail")
        if cur and cur.status == "error":
            break
        await asyncio.sleep(0.03)
    await backend.close()

    final = store.get_batch("batch-fail")
    assert final is not None
    assert final.status == "error"
    assert attempts[0] == 5  # stopped after 5 consecutive failures, not 20


def test_execute_repeat_count_validation_and_settings_batch_concurrency(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "batch_concurrency", 1)
    from forgehub_backend import config as cfg
    monkeypatch.setattr(cfg, "SETTINGS_FILE", tmp_path / "settings.json")

    with TestClient(app) as client:
        # repeat_count bounds (1..500)
        assert client.post("/execute", json={"workflow_id": "x", "repeat_count": 0}).status_code == 422
        assert client.post("/execute", json={"workflow_id": "x", "repeat_count": 501}).status_code == 422

        # Default batch_concurrency = 1 and updatable via PUT /settings
        s0 = client.get("/settings").json()
        assert s0["batch_concurrency"] == 1

        s1 = client.put("/settings", json={"batch_concurrency": 4}).json()
        assert s1["batch_concurrency"] == 4
        assert SETTINGS.batch_concurrency == 4

        # GET /batches works even when empty
        b = client.get("/batches?status=active").json()
        assert b == {"batches": [], "total": 0}
