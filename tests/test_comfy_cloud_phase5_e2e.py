import json
from pathlib import Path
from unittest.mock import AsyncMock

from fastapi.testclient import TestClient

from forgehub_backend import workflow_sync
from forgehub_backend.comfy_cloud_client import ComfyCloudClient
from forgehub_backend.config import SETTINGS
from forgehub_backend.main import app


def _setup_isolated_env(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("FORGEHUB_NO_WORKFLOW_SYNC", "1")
    monkeypatch.setattr("forgehub_backend.main.start_wildcard_sync", lambda: None)
    monkeypatch.setattr("forgehub_backend.main.start_workflow_sync", lambda: None)
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "data_dir", tmp_path)
    official_dir = tmp_path / "workflows"
    official_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(SETTINGS, "workflow_dir", official_dir)
    return official_dir


def test_e2e_custom_runpod_subgraph_and_sync_isolation(tmp_path: Path, monkeypatch):
    official_dir = _setup_isolated_env(tmp_path, monkeypatch)

    subgraph_wf = {
        "97": {"class_type": "LoadImage", "inputs": {"image": "in.jpg"}, "_meta": {"title": "Load Image"}},
        "129:93": {"class_type": "CLIPTextEncode", "inputs": {"text": "hero", "clip": ["129:84", 0]}, "_meta": {"title": "Positive"}},
        "129:161": {"class_type": "PrimitiveFloat", "inputs": {"value": 5.0}, "_meta": {"title": "Duration"}},
        "108": {"class_type": "SaveVideo", "inputs": {"filename_prefix": "vid", "video": ["129:94", 0]}},
    }

    with TestClient(app) as client:
        r_insp = client.post(
            "/workflows/inspect",
            json={"workflow": subgraph_wf, "provider": "runpod", "name": "Wan22 Custom"},
        )
        assert r_insp.status_code == 200
        insp = r_insp.json()
        assert insp["format"] == "api"

        r_save = client.post(
            "/workflows/custom",
            json={"workflow": insp["api_graph"], "meta": insp["draft_meta"]},
        )
        assert r_save.status_code == 200
        saved = r_save.json()
        assert saved["is_custom"] is True
        assert saved["provider"] == "runpod"

        custom_json = tmp_path / "custom_workflows" / "runpod" / f"{saved['id']}.json"
        custom_meta = tmp_path / "custom_workflows" / "runpod" / f"{saved['id']}.meta.json"
        assert custom_json.is_file()
        assert custom_meta.is_file()

        r_list = client.get("/workflows")
        assert r_list.status_code == 200
        ids = {w["id"]: w for w in r_list.json()["workflows"]}
        assert saved["id"] in ids
        assert ids[saved["id"]]["is_custom"] is True

    # Simulate GitHub workflow_sync running on storage_dir/workflows: custom_workflows must stay intact
    class _FakeResp:
        def __init__(self, payload: bytes):
            self._payload = payload

        def read(self) -> bytes:
            return self._payload

    monkeypatch.setattr(
        workflow_sync.urllib.request,
        "urlopen",
        lambda url, timeout=30: _FakeResp(b'{"1":{"class_type":"KSampler","inputs":{}}}'),
    )
    workflow_sync.sync_forgehub_workflows(official_dir, ["workflows/Official.json"])
    assert custom_json.is_file()
    assert custom_meta.is_file()


def test_e2e_clone_official_runpod_preserves_original(tmp_path: Path, monkeypatch):
    official_dir = _setup_isolated_env(tmp_path, monkeypatch)
    (official_dir / "official-rp.json").write_text(
        json.dumps({"1": {"class_type": "CLIPTextEncode", "inputs": {"text": "official"}}}),
        encoding="utf-8",
    )
    (official_dir / "official-rp.meta.json").write_text(
        json.dumps({
            "id": "official-rp",
            "name": "Official RP",
            "provider": "runpod",
            "parameters": [{"key": "prompt", "label": "Prompt", "type": "text", "target": "node:1:text"}],
        }),
        encoding="utf-8",
    )

    with TestClient(app) as client:
        r_clone = client.post("/workflows/official-rp/clone", json={"name": "My RP Variant"})
        assert r_clone.status_code == 200
        cloned_meta = r_clone.json()["meta"]
        cloned_id = cloned_meta["id"]
        assert cloned_meta["is_custom"] is True
        assert cloned_meta["base_workflow_id"] == "official-rp"

        cloned_meta["parameters"][0]["label"] = "Custom Prompt Label"
        r_upd = client.put(f"/workflows/custom/{cloned_id}", json={"meta": cloned_meta})
        assert r_upd.status_code == 200
        assert r_upd.json()["parameters"][0]["label"] == "Custom Prompt Label"

        # Original remains untouched and read-only
        r_orig = client.get("/workflows/official-rp")
        assert r_orig.status_code == 200
        assert r_orig.json()["parameters"][0]["label"] == "Prompt"
        assert r_orig.json()["is_custom"] is False

        assert client.put("/workflows/custom/official-rp", json={"meta": cloned_meta}).status_code == 403
        assert client.delete("/workflows/custom/official-rp").status_code == 403


def test_e2e_comfy_org_full_lifecycle(tmp_path: Path, monkeypatch):
    _setup_isolated_env(tmp_path, monkeypatch)
    monkeypatch.setattr(SETTINGS, "comfy_cloud_api_key", "comfyui_e2e_key")
    monkeypatch.setattr(SETTINGS, "comfy_cloud_base_url", "https://cloud.comfy.org")

    uploads_dir = tmp_path / "uploads"
    uploads_dir.mkdir(parents=True, exist_ok=True)
    (uploads_dir / "ref.png").write_bytes(b"PNGDATA")

    wf_v1 = {
        "1": {"class_type": "LoadImage", "inputs": {"image": "old.png"}},
        "2": {"class_type": "CLIPTextEncode", "inputs": {"text": "v1"}},
    }
    wf_v2 = {
        "1": {"class_type": "LoadImage", "inputs": {"image": "old.png"}},
        "2": {"class_type": "CLIPTextEncode", "inputs": {"text": "v2"}},
        "3": {"class_type": "KSampler", "inputs": {"steps": 30}},
    }

    submitted_graphs: list[dict] = []

    async def _fake_submit(self, prompt_graph, idempotency_key=None):
        submitted_graphs.append(prompt_graph)
        return {"id": "cc-e2e-job-1", "status": "pending"}

    monkeypatch.setattr(
        ComfyCloudClient,
        "list_workflows",
        AsyncMock(return_value=[{"path": "workflows/e2e_flow.json", "size": 200}]),
    )
    monkeypatch.setattr(ComfyCloudClient, "download_workflow", AsyncMock(return_value=wf_v1))
    monkeypatch.setattr(ComfyCloudClient, "get_object_info", AsyncMock(return_value={}))
    monkeypatch.setattr(
        ComfyCloudClient,
        "upload_asset",
        AsyncMock(return_value={"id": "asset-e2e-in", "name": "ref.png"}),
    )
    monkeypatch.setattr(ComfyCloudClient, "submit_job", _fake_submit)
    mock_del_remote = AsyncMock(return_value=None)
    monkeypatch.setattr(ComfyCloudClient, "delete_workflow", mock_del_remote)

    with TestClient(app) as client:
        # 1. List remote
        r_list = client.get("/comfy-cloud/workflows")
        assert r_list.status_code == 200
        assert r_list.json()["workflows"][0]["path"] == "workflows/e2e_flow.json"

        # 2. Download & inspect
        r_dl = client.post("/comfy-cloud/workflows/download", json={"path": "workflows/e2e_flow.json"})
        assert r_dl.status_code == 200
        dl = r_dl.json()

        # 3. Save custom Comfy Cloud workflow
        r_save = client.post(
            "/workflows/custom",
            json={"workflow": dl["api_graph"], "meta": dl["draft_meta"]},
        )
        assert r_save.status_code == 200
        wf_id = r_save.json()["id"]

        # 4. Execute against Comfy Cloud
        r_exec = client.post(
            "/execute",
            json={
                "workflow_id": wf_id,
                "parameters": {"prompt": "neon skyline"},
                "images": ["ref.png"],
            },
        )
        assert r_exec.status_code == 200
        assert r_exec.json()["prompt_id"] == "cc-e2e-job-1"
        assert submitted_graphs[0]["1"]["inputs"]["image"] == {
            "__type": "core/ASSET",
            "info": {"id": "asset-e2e-in", "file_path": "ref.png"},
        }
        assert submitted_graphs[0]["2"]["inputs"]["text"] == "neon skyline"

        # 5. Sync updated remote graph
        monkeypatch.setattr(ComfyCloudClient, "download_workflow", AsyncMock(return_value=wf_v2))
        r_sync = client.post(f"/comfy-cloud/workflows/{wf_id}/sync", json={"apply": True})
        assert r_sync.status_code == 200
        assert r_sync.json()["saved"] is True
        assert any(p["key"] == "3:steps" for p in r_sync.json()["new_recommended_parameters"])

        # 6. Delete locally AND remotely
        r_del = client.delete(f"/workflows/custom/{wf_id}?delete_remote=true")
        assert r_del.status_code == 200
        assert r_del.json()["remote_deleted"] is True
        mock_del_remote.assert_awaited_once_with("workflows/e2e_flow.json")
