import base64

import pytest

from forgehub_backend.config import SETTINGS, apply_overrides
from forgehub_backend.executor import RunPodServerlessBackend, _as_b64
from forgehub_backend.files import save_output_b64, read_output_file
from forgehub_backend.main import _resolve_endpoint_id, _split_parameters
from forgehub_backend.models import ExecuteRequest, WorkflowMeta
from forgehub_backend.runpod_client import RunPodClient


class FakeRunPodClient:
    def __init__(self):
        self.payloads = []

    async def run(self, payload):
        self.payloads.append(payload)
        return "job-123"

    async def status(self, job_id):
        return {"id": job_id, "status": "COMPLETED",
                "output": {"outputs": [{"filename": "out.mp4", "b64": base64.b64encode(b"fakevideo").decode()}]}}


def test_split_parameters_job_and_node():
    meta = WorkflowMeta(
        id="mmh3-fl2va", name="x",
        parameters=[
            {"key": "prompt", "target": "job"},
            {"key": "seed", "target": "node:37:seed"},
        ],
    )
    req = ExecuteRequest(
        workflow_id="mmh3-fl2va",
        parameters={"prompt": "hi", "seed": 42, "9:cfg": 3.0, "other": "x"},
    )
    job, node = _split_parameters(req, meta)
    assert job == {"prompt": "hi", "other": "x"}
    assert node == {"37:seed": 42, "9:cfg": 3.0}


@pytest.mark.asyncio
async def test_serverless_queue_builds_payload(tmp_path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    backend = RunPodServerlessBackend(client=FakeRunPodClient(), auto_monitor=False)
    job_id = await backend.queue(
        workflow={"37": {"class_type": "KSampler", "inputs": {"seed": 0}}},
        parameters={"prompt": "a cat", "37:seed": 42},
        job_input={"workflow": "wf.json", "params": {"1:steps": 8}},
    )
    assert job_id == "job-123"
    payload = backend.client.payloads[0]
    assert payload["workflow"] == "wf.json"
    assert payload["prompt"] == "a cat"
    # Graph params are baked into prompt_graph; job-level params pass through.
    assert payload["prompt_graph"]["37"]["inputs"]["seed"] == 42
    assert payload["params"] == {"1:steps": 8}


@pytest.mark.asyncio
async def test_serverless_status_saves_outputs(tmp_path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    backend = RunPodServerlessBackend(client=FakeRunPodClient())
    st = await backend.status("job-123")
    assert st.status == "success"
    assert st.outputs[0].filename == "out.mp4"
    assert st.outputs[0].thumb == "/outputs/out.mp4/thumb"
    assert st.outputs[0].size == len(b"fakevideo")
    assert st.outputs[0].mtime is not None
    assert read_output_file("out.mp4") == b"fakevideo"


def test_as_b64_passthrough_and_filename(tmp_path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    raw = base64.b64encode(b"x" * 1000).decode()
    assert _as_b64(raw) == raw
    up = tmp_path / "uploads"
    up.mkdir(parents=True)
    (up / "img.jpg").write_bytes(b"jpegbytes")
    assert _as_b64("img.jpg") == base64.b64encode(b"jpegbytes").decode()


def test_runpod_client_accepts_pod_url_and_serverless_id():
    pod_client = RunPodClient(endpoint_id="https://abc123-8000.proxy.runpod.net/")
    assert pod_client.base_url == "https://abc123-8000.proxy.runpod.net"

    http_client = RunPodClient(endpoint_id="http://localhost:8000/")
    assert http_client.base_url == "http://localhost:8000"

    serverless_client = RunPodClient(endpoint_id="2zehy6ujr6peku")
    assert serverless_client.base_url == "https://api.runpod.ai/v2/2zehy6ujr6peku"


def test_apply_overrides_sets_runpod_base_url_for_pod_and_serverless(monkeypatch):
    monkeypatch.setattr(SETTINGS, "runpod_endpoint_id", "")
    monkeypatch.setattr(SETTINGS, "runpod_base_url", "")
    apply_overrides({"runpod_endpoint_id": "https://abc123-8000.proxy.runpod.net/"})
    assert SETTINGS.runpod_base_url == "https://abc123-8000.proxy.runpod.net"

    apply_overrides({"runpod_endpoint_id": "2zehy6ujr6peku"})
    assert SETTINGS.runpod_base_url == "https://api.runpod.ai/v2/2zehy6ujr6peku"


@pytest.mark.asyncio
async def test_resolve_endpoint_id_uses_pod_url_override(monkeypatch):
    monkeypatch.setattr(SETTINGS, "runpod_endpoint_id", "https://abc123-8000.proxy.runpod.net/")

    async def fail_list(*args, **kwargs):
        raise AssertionError("list_endpoints should not be called when Pod URL is configured")

    monkeypatch.setattr("forgehub_backend.runpod_client.list_endpoints", fail_list)

    meta = WorkflowMeta(id="mmh3-t2va", name="MiniMax H3", endpoint_name="MiniMax H3")
    resolved = await _resolve_endpoint_id(meta)
    assert resolved == "https://abc123-8000.proxy.runpod.net"

    pinned = WorkflowMeta(id="pe", name="PE", endpoint_id="pinned-ep", endpoint_name="MiniMax H3")
    assert await _resolve_endpoint_id(pinned) == "pinned-ep"


@pytest.mark.asyncio
async def test_resolve_endpoint_id_matches_pod_from_list_endpoints(monkeypatch):
    monkeypatch.setattr(SETTINGS, "runpod_endpoint_id", "")

    async def fake_list(*args, **kwargs):
        return [
            {
                "id": "https://pod999-8000.proxy.runpod.net",
                "name": "MiniMax H3 Pod",
                "gpus": "NVIDIA RTX PRO 6000",
                "workers": 1,
                "createdAt": "2026-11-30T10:00:00Z",
                "kind": "pod",
            }
        ]

    monkeypatch.setattr("forgehub_backend.runpod_client.list_endpoints", fake_list)

    meta = WorkflowMeta(id="mmh3-t2va", name="MiniMax H3", endpoint_name="MiniMax H3")
    assert await _resolve_endpoint_id(meta) == "https://pod999-8000.proxy.runpod.net"


@pytest.mark.asyncio
async def test_single_flight_prevents_duplicate_downloads(tmp_path, monkeypatch):
    import asyncio
    import time
    from forgehub_backend import executor

    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)

    download_calls = []

    def slow_save_url(filename, url, **kwargs):
        download_calls.append((filename, url))
        time.sleep(0.15)
        from forgehub_backend.files import _store_output
        return _store_output(filename, b"video-bytes", meta=kwargs.get("meta"))

    monkeypatch.setattr(executor, "save_output_url", slow_save_url)

    class SlowUrlClient:
        async def run(self, payload):
            return "job-single"

        async def status(self, job_id):
            return {
                "id": job_id,
                "status": "COMPLETED",
                "executionTime": 1200,
                "output": {"outputs": [{"filename": "movie.mp4", "url": "https://cdn.example/movie.mp4"}]},
            }

        async def cancel(self, job_id):
            return {}

    backend = RunPodServerlessBackend(client=SlowUrlClient(), auto_monitor=False)
    await backend.queue(
        workflow={},
        parameters={"prompt": "ocean waves"},
        job_input={"workflow": "wf.json"},
        job_meta={"workflow": "wf", "workflow_name": "WF", "parameters": {"prompt": "ocean waves"}},
    )

    s1, s2, s3 = await asyncio.gather(
        backend.status("job-single"),
        backend.status("job-single"),
        backend.status("job-single"),
    )
    assert len(download_calls) == 1
    assert s1.status == s2.status == s3.status == "success"
    assert s1.outputs[0].filename == "movie.mp4"

    # Subsequent status call serves directly from JobStore without re-downloading.
    s4 = await backend.status("job-single")
    assert s4.status == "success"
    assert len(download_calls) == 1

    rec = backend.store.get_job("job-single")
    assert rec is not None
    assert rec.total_download_bytes == len(b"video-bytes")
    assert rec.parameters["prompt"] == "ocean waves"


@pytest.mark.asyncio
async def test_download_semaphore_caps_concurrency(tmp_path, monkeypatch):
    import asyncio
    import threading
    import time
    from forgehub_backend import executor

    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    lock = threading.Lock()
    active = [0]
    peak = [0]

    def tracked_download(filename, url, **kwargs):
        with lock:
            active[0] += 1
            peak[0] = max(peak[0], active[0])
        try:
            time.sleep(0.12)
            from forgehub_backend.files import _store_output
            return _store_output(filename, b"payload", meta=kwargs.get("meta"))
        finally:
            with lock:
                active[0] -= 1

    monkeypatch.setattr(executor, "save_output_url", tracked_download)

    class MultiClient:
        def __init__(self):
            self.n = 0

        async def run(self, payload):
            self.n += 1
            return f"job-sem-{self.n}"

        async def status(self, job_id):
            return {
                "id": job_id,
                "status": "COMPLETED",
                "output": {"outputs": [{"filename": "same.mp4", "url": f"https://cdn/{job_id}.mp4"}]},
            }

    backend = RunPodServerlessBackend(
        client=MultiClient(),
        max_concurrent_downloads=2,
        auto_monitor=False,
    )
    ids = [await backend.queue({}, {}, {"workflow": "wf.json"}) for _ in range(4)]
    statuses = await asyncio.gather(*(backend.status(jid) for jid in ids))
    assert all(s.status == "success" for s in statuses)
    assert peak[0] <= 2
    assert len({s.outputs[0].filename for s in statuses}) == 4


@pytest.mark.asyncio
async def test_cancel_single_job_during_download_leaves_other_intact(tmp_path, monkeypatch):
    import asyncio
    import time
    from forgehub_backend import executor
    from forgehub_backend.files import DownloadCancelledError

    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    started_a = asyncio.Event()
    loop = asyncio.get_running_loop()

    def fake_download(filename, url, *, cancel_event=None, **kwargs):
        if "job-a" in url:
            loop.call_soon_threadsafe(started_a.set)
            for _ in range(50):
                if cancel_event is not None and cancel_event.is_set():
                    raise DownloadCancelledError("cancelled")
                time.sleep(0.02)
        else:
            time.sleep(0.1)
        from forgehub_backend.files import _store_output
        return _store_output(filename, b"ok-data", meta=kwargs.get("meta"))

    monkeypatch.setattr(executor, "save_output_url", fake_download)

    class TwoJobClient:
        def __init__(self):
            self.ids = iter(["job-a", "job-b"])
            self.cancelled = []

        async def run(self, payload):
            return next(self.ids)

        async def status(self, job_id):
            return {
                "id": job_id,
                "status": "COMPLETED",
                "output": {"outputs": [{"filename": f"{job_id}.mp4", "url": f"https://cdn/{job_id}.mp4"}]},
            }

        async def cancel(self, job_id):
            self.cancelled.append(job_id)
            return {}

    backend = RunPodServerlessBackend(client=TwoJobClient(), max_concurrent_downloads=2, auto_monitor=False)
    await backend.queue({}, {}, {"workflow": "wf.json"})
    await backend.queue({}, {}, {"workflow": "wf.json"})

    ta = asyncio.create_task(backend.status("job-a"))
    tb = asyncio.create_task(backend.status("job-b"))
    await asyncio.wait_for(started_a.wait(), timeout=2.0)
    await backend.cancel("job-a")

    sa, sb = await asyncio.gather(ta, tb)
    assert sa.status == "cancelled"
    assert sb.status == "success"
    assert backend.store.get_job("job-a").status == "cancelled"
    assert backend.store.get_job("job-b").status == "success"
    assert not (tmp_path / "outputs" / "job-a.mp4").exists()
    assert (tmp_path / "outputs" / "job-b.mp4").exists()


@pytest.mark.asyncio
async def test_resume_active_jobs_and_reload_clients(tmp_path, monkeypatch):
    import asyncio
    from forgehub_backend.job_store import JobStore

    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "runpod_poll_interval", 0.05)

    class ResumableClient:
        async def run(self, payload):
            return "job-resumed"

        async def status(self, job_id):
            return {
                "id": job_id,
                "status": "COMPLETED",
                "executionTime": 300,
                "output": {"outputs": [{"filename": "resumed.png", "b64": base64.b64encode(b"imgdata").decode()}]},
            }

        async def close(self):
            pass

    # First backend queues a job then "restarts" before completion.
    store = JobStore(tmp_path / "jobs.db")
    b1 = RunPodServerlessBackend(client=ResumableClient(), store=store, auto_monitor=False)
    await b1.queue(
        {},
        {"prompt": "survive restart"},
        {"workflow": "wf.json"},
        job_meta={"workflow": "wf", "workflow_name": "WF", "parameters": {"prompt": "survive restart"}},
    )
    await b1.reload_clients()
    assert b1._job_endpoints["job-resumed"] == ""
    assert b1._job_meta["job-resumed"]["parameters"]["prompt"] == "survive restart"
    await b1.close()

    # Second backend simulates fresh startup and resumes active jobs from SQLite.
    b2 = RunPodServerlessBackend(client=ResumableClient(), store=store, auto_monitor=True)
    resumed = await b2.resume_active_jobs()
    assert resumed == 1

    for _ in range(40):
        rec = store.get_job("job-resumed")
        if rec and rec.status == "success":
            break
        await asyncio.sleep(0.05)
    await b2.close()

    final_rec = store.get_job("job-resumed")
    assert final_rec is not None
    assert final_rec.status == "success"
    assert final_rec.outputs[0].filename == "resumed.png"
    assert read_output_file("resumed.png") == b"imgdata"


def test_jobs_api_endpoints_and_inputs_exists(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from forgehub_backend.main import app
    from forgehub_backend.models import JobRecord
    import time

    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    (tmp_path / "uploads").mkdir(parents=True)
    (tmp_path / "uploads" / "ref1.jpg").write_bytes(b"jpg")

    with TestClient(app) as client:
        store = app.state.backend.store
        store.create_job(JobRecord(
            job_id="api-job-1",
            workflow_id="qwen21-t2i",
            workflow_name="Qwen T2I",
            status="error",
            created_at=time.time(),
            error="validation error",
            parameters={"prompt": "test prompt"},
            inputs={"images": ["ref1.jpg", "missing.jpg"]},
        ))

        r_list = client.get("/jobs")
        assert r_list.status_code == 200
        assert r_list.json()["total"] == 1
        assert r_list.json()["jobs"][0]["job_id"] == "api-job-1"

        r_get = client.get("/jobs/api-job-1")
        assert r_get.status_code == 200
        assert r_get.json()["error"] == "validation error"

        r_exists = client.get("/inputs/exists?names=ref1.jpg&names=missing.jpg&names=https://example.com/a.png")
        assert r_exists.status_code == 200
        assert r_exists.json()["exists"] == {
            "ref1.jpg": True,
            "missing.jpg": False,
            "https://example.com/a.png": True,
        }

        r_del = client.delete("/jobs/api-job-1")
        assert r_del.status_code == 200
        assert client.get("/jobs/api-job-1").status_code == 404


@pytest.mark.asyncio
async def test_list_endpoints_with_warnings_partial_failure(monkeypatch):
    from forgehub_backend import runpod_client

    async def fail_serverless(session):
        raise RuntimeError("Serverless HTTP 403: forbidden")

    async def ok_pods(session):
        return [{
            "id": "https://pod1-8000.proxy.runpod.net",
            "name": "My Pod",
            "gpus": "RTX 4090",
            "workers": 1,
            "createdAt": "",
            "kind": "pod",
            "status": "RUNNING",
            "port8000": True,
        }]

    async def ok_vols(session):
        return {}

    monkeypatch.setattr(runpod_client, "_fetch_serverless", fail_serverless)
    monkeypatch.setattr(runpod_client, "_fetch_pods", ok_pods)
    monkeypatch.setattr(runpod_client, "_fetch_network_volumes", ok_vols)

    endpoints, warnings = await runpod_client.list_endpoints_with_warnings("rpa_test")
    assert len(endpoints) == 1
    assert endpoints[0]["kind"] == "pod"
    assert warnings == ["Serverless HTTP 403: forbidden"]


@pytest.mark.asyncio
async def test_list_endpoints_with_warnings_both_fail(monkeypatch):
    from forgehub_backend import runpod_client

    async def fail_serverless(session):
        raise RuntimeError("Serverless HTTP 401")

    async def fail_pods(session):
        raise RuntimeError("Pods HTTP 401")

    async def ok_vols(session):
        return {}

    monkeypatch.setattr(runpod_client, "_fetch_serverless", fail_serverless)
    monkeypatch.setattr(runpod_client, "_fetch_pods", fail_pods)
    monkeypatch.setattr(runpod_client, "_fetch_network_volumes", ok_vols)

    with pytest.raises(RuntimeError, match="RunPod lookup failed"):
        await runpod_client.list_endpoints_with_warnings("rpa_test")


@pytest.mark.asyncio
async def test_fetch_pods_parses_v2_pods_schema():
    from forgehub_backend import runpod_client

    sample_v2 = {
        "pagination": {"hasNextPage": False},
        "pods": [
            {
                "id": "scmm08mwlkrq5k",
                "name": "remote_bronze_viper",
                "status": "RUNNING",
                "dataCenterId": "EU-RO-1",
                "ports": ["8188/http", "8000/http", "22/tcp"],
                "gpu": {"count": 1, "id": "NVIDIA GeForce RTX 5090"},
                "mounts": {"network": [{"path": "/workspace", "volumeId": "2o6am3asrt"}]},
                "createdAt": "2026-12-05T21:51:58.546Z",
            },
            {
                "id": "stopped123",
                "name": "stopped_pod",
                "status": "EXITED",
                "ports": ["8000/http"],
            },
        ],
    }

    class FakeResp:
        ok = True
        status = 200
        async def text(self):
            import json
            return json.dumps(sample_v2)
        async def __aenter__(self): return self
        async def __aexit__(self, *a): return False

    class FakeSession:
        def get(self, url):
            assert url == "https://api.runpod.io/v2/pods"
            return FakeResp()

    pods = await runpod_client._fetch_pods(FakeSession())
    assert len(pods) == 1
    assert pods[0]["id"] == "https://scmm08mwlkrq5k-8000.proxy.runpod.net"
    assert pods[0]["name"] == "remote_bronze_viper"
    assert pods[0]["gpus"] == "NVIDIA GeForce RTX 5090"
    assert pods[0]["kind"] == "pod"
    assert pods[0]["port8000"] is True
    assert pods[0]["networkVolumeId"] == "2o6am3asrt"
    assert pods[0]["datacenter"] == "eu-ro-1"


@pytest.mark.asyncio
async def test_fetch_serverless_extracts_storage_metadata():
    from forgehub_backend import runpod_client

    sample_sv = {
        "endpoints": [
            {
                "id": "wr4jxv5sl73i31",
                "name": "Minimax H3 Serverless",
                "dataCenterIds": ["EUR-IS-1"],
                "networkVolumes": ["qz5atm8f7d"],
                "gpu": {"pools": ["BLACKWELL_96"]},
                "workers": {"max": 1},
                "createdAt": "2026-12-06T01:31:16.192Z",
            }
        ]
    }

    class FakeResp:
        ok = True
        status = 200
        async def text(self):
            import json
            return json.dumps(sample_sv)
        async def __aenter__(self): return self
        async def __aexit__(self, *a): return False

    class FakeSession:
        def get(self, url):
            assert url == "https://api.runpod.io/v2/serverless"
            return FakeResp()

    eps = await runpod_client._fetch_serverless(FakeSession())
    assert len(eps) == 1
    assert eps[0]["networkVolumeId"] == "qz5atm8f7d"
    assert eps[0]["datacenter"] == "eur-is-1"
    assert eps[0]["workers"] == 1
    assert eps[0]["workersMin"] is None


@pytest.mark.asyncio
async def test_list_endpoints_with_warnings_enriches_from_network_volumes(monkeypatch):
    from forgehub_backend import runpod_client

    async def ok_serverless(session):
        return [{
            "id": "ep_multi_dc",
            "name": "Multi DC Endpoint",
            "gpus": "ADA_48_PRO",
            "workers": 1,
            "createdAt": "",
            "kind": "serverless",
            "networkVolumeId": "vol123",
            "datacenter": "us-ca-1",
        }]

    async def ok_pods(session):
        return []

    async def ok_vols(session):
        return {
            "vol123": {
                "id": "vol123",
                "name": "Exact EU Volume",
                "datacenter": "eu-ro-1",
            }
        }

    monkeypatch.setattr(runpod_client, "_fetch_serverless", ok_serverless)
    monkeypatch.setattr(runpod_client, "_fetch_pods", ok_pods)
    monkeypatch.setattr(runpod_client, "_fetch_network_volumes", ok_vols)

    endpoints, warnings = await runpod_client.list_endpoints_with_warnings("rpa_test")
    assert warnings == []
    assert endpoints[0]["datacenter"] == "eu-ro-1"
    assert endpoints[0]["networkVolumeName"] == "Exact EU Volume"


@pytest.mark.asyncio
async def test_detect_endpoint_storage_matches_serverless_and_pod(monkeypatch):
    from forgehub_backend import runpod_client

    async def fake_list(api_key=None):
        return (
            [
                {
                    "id": "wr4jxv5sl73i31",
                    "name": "Minimax H3 Serverless",
                    "kind": "serverless",
                    "networkVolumeId": "qz5atm8f7d",
                    "networkVolumeName": "Minimax H3 - eur-is-1",
                    "datacenter": "eur-is-1",
                    "workers": 4,
                    "workersMin": 0,
                },
                {
                    "id": "https://scmm08mwlkrq5k-8000.proxy.runpod.net",
                    "name": "remote_bronze_viper",
                    "kind": "pod",
                    "networkVolumeId": "2o6am3asrt",
                    "networkVolumeName": "Minimax H3 models",
                    "datacenter": "eu-ro-1",
                },
            ],
            [],
        )

    monkeypatch.setattr(runpod_client, "list_endpoints_with_warnings", fake_list)

    sv = await runpod_client.detect_endpoint_storage("wr4jxv5sl73i31", "rpa_test")
    assert sv["found"] is True
    assert sv["networkVolumeId"] == "qz5atm8f7d"
    assert sv["datacenter"] == "eur-is-1"
    assert sv["workers"] == 4
    assert sv["workersMin"] == 0

    pod = await runpod_client.detect_endpoint_storage("https://scmm08mwlkrq5k-8000.proxy.runpod.net/", "rpa_test")
    assert pod["found"] is True
    assert pod["networkVolumeId"] == "2o6am3asrt"
    assert pod["datacenter"] == "eu-ro-1"

    missing = await runpod_client.detect_endpoint_storage("doesnotexist", "rpa_test")
    assert missing["found"] is False
    assert missing["networkVolumeId"] == ""
    assert missing["datacenter"] == ""
    assert missing["workers"] is None


@pytest.mark.asyncio
async def test_update_serverless_workers_patch_and_validation(monkeypatch):
    import json
    from forgehub_backend import runpod_client

    captured = {}

    class FakeResp:
        ok = True
        status = 200
        async def text(self):
            return json.dumps({"id": "ep123", "workers": {"min": 0, "max": 6}})
        async def __aenter__(self): return self
        async def __aexit__(self, *a): return False

    class FakeSession:
        def __init__(self, **kwargs):
            captured["headers"] = kwargs.get("headers")
        async def __aenter__(self): return self
        async def __aexit__(self, *a): return False
        def patch(self, url, **kwargs):
            captured["url"] = url
            captured["json"] = kwargs.get("json")
            return FakeResp()

    monkeypatch.setattr(runpod_client.aiohttp, "ClientSession", FakeSession)

    res = await runpod_client.update_serverless_workers("ep123", 6, api_key="rpa_secret")
    assert captured["url"] == "https://api.runpod.io/v2/serverless/ep123"
    assert captured["json"] == {"workers": {"max": 6}}
    assert captured["headers"]["Authorization"] == "Bearer rpa_secret"
    assert res == {"endpointId": "ep123", "workersMax": 6, "workersMin": 0}

    with pytest.raises(ValueError, match="Serverless"):
        await runpod_client.update_serverless_workers("https://abc-8000.proxy.runpod.net", 2, api_key="rpa_secret")

    with pytest.raises(ValueError, match="between 1 and 50"):
        await runpod_client.update_serverless_workers("ep123", 0, api_key="rpa_secret")

    with pytest.raises(ValueError, match="between 1 and 50"):
        await runpod_client.update_serverless_workers("ep123", 51, api_key="rpa_secret")


def test_patch_endpoint_workers_route_and_high_batch_concurrency(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from forgehub_backend import config as cfg
    from forgehub_backend import runpod_client
    from forgehub_backend.main import app

    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "batch_concurrency", 1)
    monkeypatch.setattr(SETTINGS, "runpod_endpoint_id", "ep_default")
    monkeypatch.setattr(cfg, "SETTINGS_FILE", tmp_path / "settings.json")

    async def fake_update(endpoint_id, workers_max, api_key=None):
        if endpoint_id == "fail_ep":
            raise RuntimeError("RunPod workers update HTTP 403: forbidden")
        return {"endpointId": endpoint_id, "workersMax": workers_max, "workersMin": 0}

    monkeypatch.setattr(runpod_client, "update_serverless_workers", fake_update)

    with TestClient(app) as client:
        r_ok = client.patch("/runpod/endpoint-workers", json={"endpoint_id": "ep_sv", "workers_max": 12})
        assert r_ok.status_code == 200
        assert r_ok.json() == {"endpointId": "ep_sv", "workersMax": 12, "workersMin": 0}

        r_pod = client.patch(
            "/runpod/endpoint-workers",
            json={"endpoint_id": "https://pod1-8000.proxy.runpod.net", "workers_max": 3},
        )
        assert r_pod.status_code == 400

        r_zero = client.patch("/runpod/endpoint-workers", json={"endpoint_id": "ep_sv", "workers_max": 0})
        assert r_zero.status_code == 422

        r_err = client.patch("/runpod/endpoint-workers", json={"endpoint_id": "fail_ep", "workers_max": 4})
        assert r_err.status_code == 502

        r_set = client.put("/settings", json={"batch_concurrency": 20})
        assert r_set.status_code == 200
        assert r_set.json()["batch_concurrency"] == 20
        assert SETTINGS.batch_concurrency == 20
