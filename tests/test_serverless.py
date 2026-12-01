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
async def test_serverless_queue_builds_payload():
    backend = RunPodServerlessBackend(client=FakeRunPodClient())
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
