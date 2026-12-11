import json
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

from forgehub_backend.comfy_cloud_client import ComfyCloudClient
from forgehub_backend.config import SETTINGS
from forgehub_backend.main import app
from forgehub_backend.models import WorkflowMeta
from forgehub_backend.workflow_catalog import WorkflowCatalog
from forgehub_backend.workflow_inspector import inspect_workflow, merge_meta_on_update, ui_to_api


def test_inspect_api_workflow_with_subgraphs_and_object_info():
    api_graph = {
        "97": {"class_type": "LoadImage", "inputs": {"image": "sample.jpg"}, "_meta": {"title": "Load Image"}},
        "129:93": {
            "class_type": "CLIPTextEncode",
            "inputs": {"text": "a dragon warrior", "clip": ["129:84", 0]},
            "_meta": {"title": "Positive Prompt"},
        },
        "129:86": {
            "class_type": "KSamplerAdvanced",
            "inputs": {"noise_seed": 42, "sampler_name": "euler"},
            "_meta": {"title": "Sampler"},
        },
        "129:161": {
            "class_type": "PrimitiveFloat",
            "inputs": {"value": 5.0},
            "_meta": {"title": "Duration"},
        },
        "108": {
            "class_type": "SaveVideo",
            "inputs": {"filename_prefix": "video/out", "video": ["129:94", 0]},
            "_meta": {"title": "Save Video"},
        },
    }
    object_info = {
        "KSamplerAdvanced": {
            "input": {
                "required": {
                    "noise_seed": ["INT", {"default": 0}],
                    "sampler_name": [["euler", "dpmpp_2m", "uni_pc"]],
                }
            }
        }
    }

    res = inspect_workflow(api_graph, object_info=object_info, provider="comfy_cloud", name="Wan2.2 I2V")
    assert res["format"] == "api"
    assert res["was_converted"] is False
    assert res["warnings"] == []

    draft = res["draft_meta"]
    assert draft["provider"] == "comfy_cloud"
    assert draft["is_custom"] is True
    assert "video" in draft["outputs"]

    params = {p["key"]: p for p in draft["parameters"]}
    assert params["images"]["target"] == "node:97:image"
    assert params["prompt"]["target"] == "node:129:93:text"
    assert params["129:86:sampler_name"]["type"] == "select"
    assert params["129:86:sampler_name"]["options"] == ["euler", "dpmpp_2m", "uni_pc"]
    assert params["129:161:value"]["type"] == "float"


def test_ui_to_api_conversion_and_unknown_uuid_warning():
    ui_graph = {
        "nodes": [
            {"id": 1, "type": "CLIPTextEncode", "title": "Prompt", "inputs": [], "widgets_values": ["hello world"]},
            {
                "id": 2,
                "type": "KSampler",
                "inputs": [{"name": "positive", "link": 10}],
                "widgets_values": [12345, "randomize", 20, 7.5, "euler"],
            },
            {"id": 3, "type": "Note", "widgets_values": ["ignored"]},
            {"id": 4, "type": "SaveImage", "mode": 2, "widgets_values": ["muted"]},
            {"id": 5, "type": "11111111-2222-3333-4444-555555555555"},
        ],
        "links": [[10, 1, 0, 2, 0, "CONDITIONING"]],
    }
    object_info = {
        "CLIPTextEncode": {"input": {"required": {"text": ["STRING", {"multiline": True}]}}},
        "KSampler": {
            "input": {
                "required": {
                    "positive": ["CONDITIONING"],
                    "seed": ["INT", {"default": 0}],
                    "steps": ["INT", {"default": 20}],
                    "cfg": ["FLOAT", {"default": 7.0}],
                    "sampler_name": [["euler", "heun"]],
                }
            }
        },
    }

    api_graph, warnings = ui_to_api(ui_graph, object_info=object_info)
    assert any("unknown subgraph UUID" in w for w in warnings)
    assert "3" not in api_graph
    assert "4" not in api_graph
    assert "5" not in api_graph
    assert api_graph["1"]["inputs"]["text"] == "hello world"
    assert api_graph["2"]["inputs"]["positive"] == ["1", 0]
    assert api_graph["2"]["inputs"]["seed"] == 12345
    assert api_graph["2"]["inputs"]["steps"] == 20
    assert api_graph["2"]["inputs"]["cfg"] == 7.5
    assert api_graph["2"]["inputs"]["sampler_name"] == "euler"


def test_ui_to_api_flattens_comfyui_subgraphs():
    sg_id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
    ui_graph = {
        "nodes": [
            {"id": 97, "type": "LoadImage", "title": "Load Image", "inputs": [], "widgets_values": ["input.jpg"]},
            {
                "id": 129,
                "type": sg_id,
                "inputs": [{"name": "start_image", "link": 1}],
                "properties": {"proxyWidgets": [["93", "text"]]},
                "widgets_values": ["promoted prompt"],
            },
            {
                "id": 108,
                "type": "SaveVideo",
                "inputs": [{"name": "video", "link": 2}],
                "widgets_values": ["video/out"],
            },
        ],
        "links": [
            [1, 97, 0, 129, 0, "IMAGE"],
            [2, 129, 0, 108, 0, "VIDEO"],
        ],
        "definitions": {
            "subgraphs": [
                {
                    "id": sg_id,
                    "name": "Wan22",
                    "inputNode": {"id": -10},
                    "outputNode": {"id": -20},
                    "nodes": [
                        {"id": 93, "type": "CLIPTextEncode", "title": "Positive", "inputs": [], "widgets_values": ["base prompt"]},
                        {
                            "id": 98,
                            "type": "WanImageToVideo",
                            "inputs": [
                                {"name": "start_image", "link": 101},
                                {"name": "positive", "link": 102},
                            ],
                            "widgets_values": [640, 640],
                        },
                        {
                            "id": 94,
                            "type": "CreateVideo",
                            "inputs": [{"name": "images", "link": 103}],
                            "widgets_values": [16],
                        },
                    ],
                    "links": [
                        {"id": 101, "origin_id": -10, "origin_slot": 0, "target_id": 98, "target_slot": 0, "type": "IMAGE"},
                        {"id": 102, "origin_id": 93, "origin_slot": 0, "target_id": 98, "target_slot": 1, "type": "CONDITIONING"},
                        {"id": 103, "origin_id": 98, "origin_slot": 0, "target_id": 94, "target_slot": 0, "type": "IMAGE"},
                        {"id": 104, "origin_id": 94, "origin_slot": 0, "target_id": -20, "target_slot": 0, "type": "VIDEO"},
                    ],
                }
            ]
        },
    }
    object_info = {
        "LoadImage": {"input": {"required": {"image": [["input.jpg"]]}}},
        "CLIPTextEncode": {"input": {"required": {"text": ["STRING", {"multiline": True}]}}},
        "WanImageToVideo": {
            "input": {"required": {"width": ["INT", {"default": 640}], "height": ["INT", {"default": 640}]}}
        },
        "CreateVideo": {"input": {"required": {"fps": ["FLOAT", {"default": 16}]}}},
        "SaveVideo": {"input": {"required": {"filename_prefix": ["STRING", {"default": "video/out"}]}}},
    }

    api_graph, warnings = ui_to_api(ui_graph, object_info=object_info)
    assert warnings == []
    assert "129" not in api_graph
    assert set(api_graph.keys()) == {"97", "129:93", "129:98", "129:94", "108"}
    assert api_graph["129:93"]["inputs"]["text"] == "promoted prompt"
    assert api_graph["129:98"]["inputs"]["start_image"] == ["97", 0]
    assert api_graph["129:98"]["inputs"]["positive"] == ["129:93", 0]
    assert api_graph["129:94"]["inputs"]["images"] == ["129:98", 0]
    assert api_graph["108"]["inputs"]["video"] == ["129:94", 0]


def test_ui_to_api_nested_subgraphs_and_reroute():
    sg_outer = "11111111-1111-1111-1111-111111111111"
    sg_inner = "22222222-2222-2222-2222-222222222222"
    ui_graph = {
        "nodes": [
            {"id": 1, "type": "LoadImage", "inputs": [], "widgets_values": ["a.png"]},
            {"id": 2, "type": "Reroute", "inputs": [{"name": "", "link": 1}]},
            {"id": 10, "type": sg_outer, "inputs": [{"name": "img", "link": 2}]},
            {"id": 20, "type": "SaveImage", "inputs": [{"name": "images", "link": 3}], "widgets_values": ["out"]},
        ],
        "links": [
            [1, 1, 0, 2, 0, "IMAGE"],
            [2, 2, 0, 10, 0, "IMAGE"],
            [3, 10, 0, 20, 0, "IMAGE"],
        ],
        "definitions": {
            "subgraphs": [
                {
                    "id": sg_outer,
                    "inputNode": {"id": -10},
                    "outputNode": {"id": -20},
                    "nodes": [
                        {"id": 50, "type": sg_inner, "inputs": [{"name": "x", "link": 10}]},
                    ],
                    "links": [
                        {"id": 10, "origin_id": -10, "origin_slot": 0, "target_id": 50, "target_slot": 0},
                        {"id": 11, "origin_id": 50, "origin_slot": 0, "target_id": -20, "target_slot": 0},
                    ],
                },
                {
                    "id": sg_inner,
                    "inputNode": {"id": -10},
                    "outputNode": {"id": -20},
                    "nodes": [
                        {"id": 5, "type": "ImageInvert", "inputs": [{"name": "image", "link": 20}]},
                    ],
                    "links": [
                        {"id": 20, "origin_id": -10, "origin_slot": 0, "target_id": 5, "target_slot": 0},
                        {"id": 21, "origin_id": 5, "origin_slot": 0, "target_id": -20, "target_slot": 0},
                    ],
                },
            ]
        },
    }
    object_info = {
        "LoadImage": {"input": {"required": {"image": [["a.png"]]}}},
        "SaveImage": {"input": {"required": {"filename_prefix": ["STRING", {"default": "out"}]}}},
    }

    api_graph, warnings = ui_to_api(ui_graph, object_info=object_info)
    assert warnings == []
    assert set(api_graph.keys()) == {"1", "10:50:5", "20"}
    assert api_graph["10:50:5"]["inputs"]["image"] == ["1", 0]
    assert api_graph["20"]["inputs"]["images"] == ["10:50:5", 0]


def test_ui_to_api_preserves_linked_widget_slots_and_unconnected_subgraph_widgets():
    sg_id = "33333333-3333-3333-3333-333333333333"
    ui_graph = {
        "nodes": [
            {"id": 79, "type": "ResolutionSelector", "inputs": [], "widgets_values": ["1:1 (Square)", 2, 8]},
            {"id": 58, "type": sg_id, "inputs": [{"name": "width", "link": 1}, {"name": "height", "link": 2}]},
            {"id": 48, "type": "SaveImage", "inputs": [{"name": "images", "link": 3}], "widgets_values": ["out"]},
        ],
        "links": [
            [1, 79, 0, 58, 0, "INT"],
            [2, 79, 1, 58, 1, "INT"],
            [3, 58, 0, 48, 0, "IMAGE"],
        ],
        "definitions": {
            "subgraphs": [
                {
                    "id": sg_id,
                    "inputNode": {"id": -10},
                    "outputNode": {"id": -20},
                    "nodes": [
                        {
                            "id": 6,
                            "type": "UNETLoader",
                            "inputs": [{"name": "unet_name", "link": 101}],
                            "widgets_values": ["minimax.safetensors", "default"],
                        },
                        {
                            "id": 12,
                            "type": "CLIPTextEncode",
                            "title": "Codificação de Texto CLIP (Prompt)",
                            "inputs": [{"name": "text", "link": 102}],
                            "widgets_values": [""],
                        },
                        {
                            "id": 15,
                            "type": "RandomNoise",
                            "inputs": [{"name": "noise_seed", "link": 103}],
                            "widgets_values": [576104257570295, "randomize"],
                        },
                        {
                            "id": 9,
                            "type": "BasicScheduler",
                            "inputs": [
                                {"name": "scheduler", "link": 104},
                                {"name": "steps", "link": 105},
                            ],
                            "widgets_values": ["simple", 20, 1],
                        },
                        {
                            "id": 46,
                            "type": "EmptyLatentImage",
                            "inputs": [
                                {"name": "width", "link": 106},
                                {"name": "height", "link": 107},
                            ],
                            "widgets_values": [1024, 1024, 1],
                        },
                        {
                            "id": 10,
                            "type": "VAEDecode",
                            "inputs": [{"name": "samples", "link": 108}],
                        },
                    ],
                    "links": [
                        # Slots 2..6 on -10 have NO outer link on node 58 -> must fall back to widget values
                        {"id": 101, "origin_id": -10, "origin_slot": 2, "target_id": 6, "target_slot": 0},
                        {"id": 102, "origin_id": -10, "origin_slot": 3, "target_id": 12, "target_slot": 0},
                        {"id": 103, "origin_id": -10, "origin_slot": 4, "target_id": 15, "target_slot": 0},
                        {"id": 104, "origin_id": -10, "origin_slot": 5, "target_id": 9, "target_slot": 0},
                        {"id": 105, "origin_id": -10, "origin_slot": 6, "target_id": 9, "target_slot": 1},
                        # Slots 0..1 on -10 ARE linked from ResolutionSelector (79)
                        {"id": 106, "origin_id": -10, "origin_slot": 0, "target_id": 46, "target_slot": 0},
                        {"id": 107, "origin_id": -10, "origin_slot": 1, "target_id": 46, "target_slot": 1},
                        {"id": 108, "origin_id": 46, "origin_slot": 0, "target_id": 10, "target_slot": 0},
                        {"id": 109, "origin_id": 10, "origin_slot": 0, "target_id": -20, "target_slot": 0},
                    ],
                }
            ]
        },
    }
    object_info = {
        "ResolutionSelector": {
            "input": {"required": {"aspect_ratio": [["1:1 (Square)"]], "megapixels": ["FLOAT", {}], "multiple": ["INT", {}]}},
            "input_order": {"required": ["aspect_ratio", "megapixels", "multiple"]},
        },
        "UNETLoader": {
            "input": {"required": {"unet_name": [["minimax.safetensors"]], "weight_dtype": [["default"]]}},
            "input_order": {"required": ["unet_name", "weight_dtype"]},
        },
        "CLIPTextEncode": {
            "input": {"required": {"text": ["STRING", {"multiline": True}], "clip": ["CLIP"]}},
        },
        "RandomNoise": {
            "input": {"required": {"noise_seed": ["INT", {"default": 0, "control_after_generate": True}]}},
        },
        "BasicScheduler": {
            "input": {"required": {"model": ["MODEL"], "scheduler": ["COMBO", {"options": ["simple", "euler"]}], "steps": ["INT", {}], "denoise": ["FLOAT", {}]}},
            "input_order": {"required": ["model", "scheduler", "steps", "denoise"]},
        },
        "EmptyLatentImage": {
            "input": {"required": {"width": ["INT", {}], "height": ["INT", {}], "batch_size": ["INT", {}]}},
            "input_order": {"required": ["width", "height", "batch_size"]},
        },
        "SaveImage": {
            "input": {"required": {"filename_prefix": ["STRING", {}]}},
        },
    }

    inspected = inspect_workflow(ui_graph, object_info=object_info, provider="comfy_cloud", name="Minimax T2I")
    assert inspected["warnings"] == []
    api = inspected["api_graph"]

    assert api["58:46"]["inputs"] == {"width": ["79", 0], "height": ["79", 1], "batch_size": 1}
    assert api["58:9"]["inputs"] == {"scheduler": "simple", "steps": 20, "denoise": 1}
    assert api["58:6"]["inputs"] == {"unet_name": "minimax.safetensors", "weight_dtype": "default"}
    assert api["58:12"]["inputs"] == {"text": ""}
    assert api["58:15"]["inputs"] == {"noise_seed": 576104257570295}

    params = {p["key"]: p for p in inspected["draft_meta"]["parameters"]}
    assert "prompt" in params
    assert params["prompt"]["target"] == "node:58:12:text"
    assert params["58:9:steps"]["default"] == 20
    assert params["58:9:denoise"]["default"] == 1
    assert params["58:15:noise_seed"]["default"] == -1


def test_inspect_infers_aspect_ratio_searchable_select_and_preserves_on_merge():
    unet_list = [f"model_{i}.safetensors" for i in range(65)]
    api_graph = {
        "79": {
            "class_type": "ResolutionSelector",
            "inputs": {"aspect_ratio": "1:1 (Square)", "megapixels": 2.0, "multiple": 8},
            "_meta": {"title": "Resolution Selector"},
        },
        "58:6": {
            "class_type": "UNETLoader",
            "inputs": {"unet_name": "model_1.safetensors", "weight_dtype": "default"},
        },
        "58:12": {
            "class_type": "CLIPTextEncode",
            "inputs": {"text": "a red panda"},
            "_meta": {"title": "Prompt"},
        },
    }
    object_info = {
        "ResolutionSelector": {
            "input": {
                "required": {
                    "aspect_ratio": [
                        "COMBO",
                        {
                            "options": [
                                "1:1 (Square)",
                                "2:3 (Portrait Photo)",
                                "3:2 (Photo)",
                                "16:9 (Widescreen)",
                            ]
                        },
                    ],
                    "megapixels": ["FLOAT", {"default": 1.0}],
                    "multiple": ["INT", {"default": 8}],
                }
            }
        },
        "UNETLoader": {
            "input": {
                "required": {
                    "unet_name": [unet_list],
                    "weight_dtype": [["default", "fp8_e4m3fn"]],
                }
            }
        },
    }

    inspected = inspect_workflow(api_graph, object_info=object_info, provider="comfy_cloud", name="Res Test")
    params = {p["key"]: p for p in inspected["draft_meta"]["parameters"]}

    assert params["79:aspect_ratio"]["widget"] == "aspect_ratio"
    assert params["79:aspect_ratio"]["section"] == "Generation"
    assert params["79:megapixels"]["section"] == "Generation"
    assert params["58:6:unet_name"]["widget"] == "searchable_select"
    assert params["58:6:unet_name"]["section"] == "Generation"
    assert params["prompt"]["widget"] == "wildcard_textarea"
    assert params["prompt"]["section"] == "Prompt"

    # Custom user-overridden widget/section survive merge_meta_on_update
    old_meta = WorkflowMeta(
        id="res-test",
        name="Res Test",
        provider="comfy_cloud",
        is_custom=True,
        parameters=[
            {
                "key": "79:aspect_ratio",
                "label": "Aspect",
                "type": "select",
                "target": "node",
                "widget": "chips",
                "section": "Prompt",
                "options": ["1:1 (Square)"],
            }
        ],
    )
    merged = merge_meta_on_update(old_meta, api_graph, object_info=object_info)
    kept = merged["merged_meta"]["parameters"][0]
    assert kept["widget"] == "chips"
    assert kept["section"] == "Prompt"
    assert len(kept["options"]) == 4


def test_split_parameters_prompt_prepend_splits_cast_and_bypass_on_comfy_cloud(tmp_path: Path, monkeypatch):
    from forgehub_backend.main import _split_parameters
    from forgehub_backend.models import ExecuteRequest

    meta = WorkflowMeta(
        id="cc-modifiers",
        name="CC Modifiers",
        provider="comfy_cloud",
        is_custom=True,
        bypass_groups={"lora": ["41"]},
        parameters=[
            {"key": "prompt", "label": "Prompt", "type": "text", "target": "node:58:12:text", "wildcard_prefix": "mmh3/"},
            {"key": "style_mod", "label": "Style", "type": "select", "target": "prompt", "prepend": True},
            {"key": "camera_mod", "label": "Camera", "type": "select", "target": "prompt"},
            {"key": "image_size", "label": "Res", "type": "select", "target": "job", "splits": ["129:98:width", "129:98:height"]},
            {"key": "58:9:steps", "label": "Steps", "type": "select", "target": "node", "cast": "int"},
            {"key": "58:9:denoise", "label": "Denoise", "type": "select", "target": "node", "cast": "float"},
            {"key": "enable_lora", "label": "Enable LoRA", "type": "select", "target": "job", "options": ["on", "off"]},
        ],
    )
    req = ExecuteRequest(
        workflow_id="cc-modifiers",
        parameters={
            "prompt": "a red panda",
            "style_mod": "[CINEMA] - cinematic lighting",
            "camera_mod": "[ORBIT] - slow orbit",
            "image_size": "1344x768 (16:9)",
            "58:9:steps": "8",
            "58:9:denoise": "0.85",
            "enable_lora": "off",
        },
    )
    job_params, node_params = _split_parameters(req, meta)
    assert node_params["58:12:text"] == "cinematic lighting\n\na red panda\n\nslow orbit"
    assert "prompt" not in job_params

    # Also test end-to-end /execute with splits, cast, and bypass_groups
    monkeypatch.setenv("FORGEHUB_NO_WORKFLOW_SYNC", "1")
    monkeypatch.setattr("forgehub_backend.main.start_wildcard_sync", lambda: None)
    monkeypatch.setattr("forgehub_backend.main.start_workflow_sync", lambda: None)
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "data_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "comfy_cloud_api_key", "comfyui_key")
    monkeypatch.setattr(SETTINGS, "comfy_cloud_base_url", "https://cloud.comfy.org")

    cc_dir = tmp_path / "custom_workflows" / "comfy-cloud"
    cc_dir.mkdir(parents=True)
    graph = {
        "6": {"class_type": "UNETLoader", "inputs": {"unet_name": "m.safetensors"}},
        "41": {"class_type": "LoraLoaderModelOnly", "inputs": {"model": ["6", 0]}},
        "58:12": {"class_type": "CLIPTextEncode", "inputs": {"text": ""}},
        "58:9": {"class_type": "BasicScheduler", "inputs": {"steps": 20, "denoise": 1.0, "model": ["41", 0]}},
        "129:98": {"class_type": "WanImageToVideo", "inputs": {"width": 640, "height": 640}},
    }
    (cc_dir / "cc-modifiers.json").write_text(json.dumps(graph), encoding="utf-8")
    (cc_dir / "cc-modifiers.meta.json").write_text(meta.model_dump_json(), encoding="utf-8")

    submitted: list[dict] = []

    async def _fake_submit(self, prompt_graph, idempotency_key=None):
        submitted.append(prompt_graph)
        return {"id": "cc-mod-job-1", "status": "pending"}

    monkeypatch.setattr(ComfyCloudClient, "submit_job", _fake_submit)

    with TestClient(app) as client:
        r = client.post("/execute", json=req.model_dump())
        assert r.status_code == 200
        sent = submitted[0]
        assert sent["58:12"]["inputs"]["text"] == "cinematic lighting\n\na red panda\n\nslow orbit"
        assert sent["129:98"]["inputs"]["width"] == 1344
        assert sent["129:98"]["inputs"]["height"] == 768
        assert sent["58:9"]["inputs"]["steps"] == 8 and isinstance(sent["58:9"]["inputs"]["steps"], int)
        assert sent["58:9"]["inputs"]["denoise"] == 0.85 and isinstance(sent["58:9"]["inputs"]["denoise"], float)
        assert "41" not in sent
        assert sent["58:9"]["inputs"]["model"] == ["6", 0]

    # Verify merge_meta_on_update preserves all modifiers
    merged = merge_meta_on_update(meta, graph)
    assert merged["merged_meta"]["bypass_groups"] == {"lora": ["41"]}
    p_map = {p["key"]: p for p in merged["merged_meta"]["parameters"]}
    assert p_map["prompt"]["wildcard_prefix"] == "mmh3/"
    assert p_map["style_mod"]["prepend"] is True
    assert p_map["image_size"]["splits"] == ["129:98:width", "129:98:height"]
    assert p_map["58:9:steps"]["cast"] == "int"


def test_merge_meta_on_update_preserves_and_flags_orphans():
    old_meta = WorkflowMeta(
        id="cc-wf",
        name="My CC WF",
        provider="comfy_cloud",
        is_custom=True,
        remote_source_path="workflows/my.json",
        parameters=[
            {"key": "prompt", "label": "Custom Prompt", "type": "text", "target": "node:1:text"},
            {"key": "99:steps", "label": "Old Steps", "type": "int", "target": "node"},
        ],
    )
    new_graph = {
        "1": {"class_type": "CLIPTextEncode", "inputs": {"text": "new default"}},
        "2": {"class_type": "KSampler", "inputs": {"steps": 30}},
    }
    merged = merge_meta_on_update(old_meta, new_graph)
    kept_keys = [p["key"] for p in merged["merged_meta"]["parameters"]]
    assert kept_keys == ["prompt"]
    assert merged["merged_meta"]["parameters"][0]["label"] == "Custom Prompt"
    assert [p["key"] for p in merged["orphaned_parameters"]] == ["99:steps"]
    assert any(p["key"] == "2:steps" for p in merged["new_recommended_parameters"])


def test_catalog_official_readonly_clone_and_custom_crud(tmp_path: Path):
    official_dir = tmp_path / "workflows"
    custom_dir = tmp_path / "custom_workflows"
    official_dir.mkdir()
    custom_dir.mkdir()

    official_wf = {"1": {"class_type": "CLIPTextEncode", "inputs": {"text": "hi"}}}
    official_meta = WorkflowMeta(id="off-rp", name="Official RP", provider="runpod")
    (official_dir / "off-rp.json").write_text(json.dumps(official_wf), encoding="utf-8")
    (official_dir / "off-rp.meta.json").write_text(
        json.dumps({"id": "off-rp", "name": "Official RP", "provider": "runpod"}),
        encoding="utf-8",
    )

    # Comfy cloud workflow with empty endpoint_id should NOT be hidden
    cc_dir = custom_dir / "comfy-cloud"
    cc_dir.mkdir(parents=True)
    cc_wf = {"1": {"class_type": "LoadImage", "inputs": {"image": "a.png"}}}
    (cc_dir / "cc-test.json").write_text(json.dumps(cc_wf), encoding="utf-8")
    (cc_dir / "cc-test.meta.json").write_text(
        json.dumps({"id": "cc-test", "name": "CC Test", "provider": "comfy_cloud", "endpoint_id": ""}),
        encoding="utf-8",
    )

    catalog = WorkflowCatalog(directory=official_dir, custom_directory=custom_dir)
    items = {m.id: m for m in catalog.list_workflows()}
    assert "off-rp" in items and items["off-rp"].is_custom is False
    assert "cc-test" in items and items["cc-test"].is_custom is True

    # Official workflow cannot be updated or deleted
    with pytest.raises(PermissionError):
        catalog.update_custom_workflow("off-rp", official_meta)
    with pytest.raises(PermissionError):
        catalog.delete_custom_workflow("off-rp")

    # Clone official RunPod workflow into custom_workflows/runpod/
    _, cloned_meta = catalog.clone_workflow("off-rp", new_name="My Cloned RP")
    assert cloned_meta.id == "off-rp-custom"
    assert cloned_meta.is_custom is True
    assert cloned_meta.base_workflow_id == "off-rp"
    assert (custom_dir / "runpod" / "off-rp-custom.json").is_file()
    assert (custom_dir / "runpod" / "off-rp-custom.meta.json").is_file()

    # Update and delete cloned custom workflow
    _, updated = catalog.update_custom_workflow(
        "off-rp-custom",
        cloned_meta.model_copy(update={"description": "Edited"}),
    )
    assert updated.description == "Edited"
    deleted = catalog.delete_custom_workflow("off-rp-custom")
    assert deleted.id == "off-rp-custom"
    assert not (custom_dir / "runpod" / "off-rp-custom.json").exists()


def test_phase3_studio_and_comfy_cloud_routes(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("FORGEHUB_NO_WORKFLOW_SYNC", "1")
    monkeypatch.setattr("forgehub_backend.main.start_wildcard_sync", lambda: None)
    monkeypatch.setattr("forgehub_backend.main.start_workflow_sync", lambda: None)
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "data_dir", tmp_path)

    official_dir = tmp_path / "official_wf"
    official_dir.mkdir()
    monkeypatch.setattr(SETTINGS, "workflow_dir", official_dir)
    (official_dir / "rp-base.json").write_text(
        json.dumps({"1": {"class_type": "CLIPTextEncode", "inputs": {"text": "base"}}}),
        encoding="utf-8",
    )
    (official_dir / "rp-base.meta.json").write_text(
        WorkflowMeta(id="rp-base", name="RP Base", provider="runpod").model_dump_json(),
        encoding="utf-8",
    )

    monkeypatch.setattr(SETTINGS, "comfy_cloud_api_key", "comfyui_key")
    monkeypatch.setattr(SETTINGS, "comfy_cloud_base_url", "https://cloud.comfy.org")

    remote_wf_v1 = {"1": {"class_type": "CLIPTextEncode", "inputs": {"text": "cloud prompt"}}}
    remote_wf_v2 = {
        "1": {"class_type": "CLIPTextEncode", "inputs": {"text": "cloud prompt v2"}},
        "2": {"class_type": "KSampler", "inputs": {"steps": 25}},
    }

    monkeypatch.setattr(
        ComfyCloudClient,
        "list_workflows",
        AsyncMock(return_value=[{"path": "workflows/cloud_demo.json", "size": 120}]),
    )
    monkeypatch.setattr(ComfyCloudClient, "download_workflow", AsyncMock(return_value=remote_wf_v1))
    monkeypatch.setattr(ComfyCloudClient, "get_object_info", AsyncMock(return_value={}))
    mock_remote_delete = AsyncMock(return_value=None)
    monkeypatch.setattr(ComfyCloudClient, "delete_workflow", mock_remote_delete)

    with TestClient(app) as client:
        # List remote workflows
        r_list = client.get("/comfy-cloud/workflows")
        assert r_list.status_code == 200
        assert r_list.json()["workflows"][0]["imported"] is False

        # Download & inspect remote workflow
        r_dl = client.post("/comfy-cloud/workflows/download", json={"path": "workflows/cloud_demo.json"})
        assert r_dl.status_code == 200
        dl_data = r_dl.json()
        assert dl_data["draft_meta"]["remote_source_path"] == "workflows/cloud_demo.json"

        # Save as custom Comfy Cloud workflow
        r_create = client.post(
            "/workflows/custom",
            json={"workflow": dl_data["api_graph"], "meta": dl_data["draft_meta"]},
        )
        assert r_create.status_code == 200
        wf_id = r_create.json()["id"]

        # List remote again -> now imported=True
        r_list2 = client.get("/comfy-cloud/workflows")
        assert r_list2.json()["workflows"][0]["imported"] is True
        assert r_list2.json()["workflows"][0]["local_workflow_id"] == wf_id

        # Sync updated remote workflow and apply
        monkeypatch.setattr(ComfyCloudClient, "download_workflow", AsyncMock(return_value=remote_wf_v2))
        r_sync = client.post(f"/comfy-cloud/workflows/{wf_id}/sync", json={"apply": True})
        assert r_sync.status_code == 200
        assert r_sync.json()["saved"] is True
        assert any(p["key"] == "2:steps" for p in r_sync.json()["new_recommended_parameters"])

        # Clone official RunPod workflow
        r_clone = client.post("/workflows/rp-base/clone", json={"name": "RP Cloned"})
        assert r_clone.status_code == 200
        cloned_id = r_clone.json()["meta"]["id"]
        assert r_clone.json()["meta"]["is_custom"] is True

        # Official RunPod cannot be edited/deleted via custom routes
        assert client.put(
            "/workflows/custom/rp-base",
            json={"meta": WorkflowMeta(id="rp-base", name="Hack").model_dump()},
        ).status_code == 403
        assert client.delete("/workflows/custom/rp-base").status_code == 403

        # Inspect existing cloned workflow & update it
        r_insp = client.get(f"/workflows/{cloned_id}/inspect")
        assert r_insp.status_code == 200
        assert r_insp.json()["existing_meta"]["id"] == cloned_id

        # Delete Comfy Cloud custom workflow locally AND remotely
        r_del = client.delete(f"/workflows/custom/{wf_id}?delete_remote=true")
        assert r_del.status_code == 200
        assert r_del.json()["remote_deleted"] is True
        mock_remote_delete.assert_awaited_once_with("workflows/cloud_demo.json")


def test_inspect_emits_explicit_node_targets_and_rename_key_preserves_patch():
    from forgehub_backend.executor import _apply_parameters
    from forgehub_backend.main import _split_parameters
    from forgehub_backend.models import ExecuteRequest

    api_graph = {
        "58:12": {"class_type": "CLIPTextEncode", "inputs": {"text": "hello"}},
        "58:15": {"class_type": "RandomNoise", "inputs": {"noise_seed": 42}},
    }
    res = inspect_workflow(api_graph, provider="comfy_cloud", name="Target Test")
    params = {p["key"]: p for p in res["draft_meta"]["parameters"]}
    assert params["58:15:noise_seed"]["target"] == "node:58:15:noise_seed"
    assert params["prompt"]["target"] == "node:58:12:text"

    # Renaming key from 58:15:noise_seed -> seed still patches node 58:15 noise_seed
    renamed_meta = WorkflowMeta(**{
        **res["draft_meta"],
        "parameters": [
            {**params["prompt"]},
            {**params["58:15:noise_seed"], "key": "seed"},
        ],
    })
    req = ExecuteRequest(
        workflow_id="target-test",
        parameters={"prompt": "new prompt", "seed": 999},
    )
    job_params, node_params = _split_parameters(req, renamed_meta)
    assert "seed" not in job_params
    assert node_params["58:15:noise_seed"] == 999
    patched = _apply_parameters(api_graph, node_params)
    assert patched["58:15"]["inputs"]["noise_seed"] == 999
    assert patched["58:12"]["inputs"]["text"] == "new prompt"


def test_merge_meta_on_update_promotes_legacy_node_target():
    api_graph = {
        "58:15": {"class_type": "RandomNoise", "inputs": {"noise_seed": 42}},
    }
    old_meta = WorkflowMeta(
        id="legacy-sync",
        name="Legacy Sync",
        provider="comfy_cloud",
        is_custom=True,
        parameters=[
            {
                "key": "58:15:noise_seed",
                "label": "Noise Seed",
                "type": "int",
                "target": "node",
                "default": 42,
            }
        ],
    )
    merged = merge_meta_on_update(old_meta, api_graph)
    assert merged["merged_meta"]["parameters"][0]["target"] == "node:58:15:noise_seed"


def test_prompt_assist_updates_node_targeted_prompt_on_comfy_cloud(tmp_path: Path, monkeypatch):
    from fastapi.testclient import TestClient

    from forgehub_backend import main as main_mod
    from forgehub_backend.comfy_cloud_client import ComfyCloudClient
    from forgehub_backend.config import SETTINGS
    from forgehub_backend.prompt_enhancer import EnhanceResult

    monkeypatch.setenv("FORGEHUB_NO_WORKFLOW_SYNC", "1")
    wf_dir = tmp_path / "workflows"
    wf_dir.mkdir(parents=True, exist_ok=True)
    storage_dir = tmp_path / "storage"
    storage_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(SETTINGS, "workflow_dir", wf_dir)
    monkeypatch.setattr(SETTINGS, "storage_dir", storage_dir)
    monkeypatch.setattr(SETTINGS, "comfy_cloud_api_key", "cc-key")
    monkeypatch.setattr(main_mod, "_chat_unavailable", lambda: False)

    wf_graph = {
        "58:12": {"class_type": "CLIPTextEncode", "inputs": {"text": "old"}},
        "9": {"class_type": "SaveImage", "inputs": {"images": ["58:12", 0]}},
    }
    meta = WorkflowMeta(
        id="cc-assist",
        name="CC Assist",
        provider="comfy_cloud",
        is_custom=True,
        parameters=[
            {"key": "prompt", "label": "Prompt", "type": "text", "target": "node:58:12:text"},
            {"key": "enhance", "label": "Enhance", "type": "bool", "target": "job", "default": True},
        ],
    )
    SETTINGS.custom_comfy_cloud_workflows_dir.mkdir(parents=True, exist_ok=True)
    (SETTINGS.custom_comfy_cloud_workflows_dir / "cc-assist.json").write_text(
        json.dumps(wf_graph), encoding="utf-8"
    )
    (SETTINGS.custom_comfy_cloud_workflows_dir / "cc-assist.meta.json").write_text(
        meta.model_dump_json(indent=2), encoding="utf-8"
    )

    captured: dict[str, Any] = {}

    async def fake_enhance(prompt: str, *_args, **_kwargs):
        captured["input_prompt"] = prompt
        return EnhanceResult(prompt=f"ENHANCED: {prompt}")

    async def fake_submit(_self, graph: dict[str, Any], **_kwargs):
        captured["submitted_graph"] = graph
        return {"id": "cc-job-assist"}

    monkeypatch.setattr(main_mod, "enhance_prompt", fake_enhance)
    monkeypatch.setattr(ComfyCloudClient, "submit_job", fake_submit)

    with TestClient(main_mod.app) as client:
        resp = client.post(
            "/execute",
            json={
                "workflow_id": "cc-assist",
                "parameters": {
                    "prompt": "a cat in rain",
                    "enhance": True,
                    "enhance_engine": "prompt_assist",
                },
            },
        )
        assert resp.status_code == 200
        assert captured["input_prompt"] == "a cat in rain"
        assert captured["submitted_graph"]["58:12"]["inputs"]["text"] == "ENHANCED: a cat in rain"


def test_validate_workflow_meta_catches_all_issue_classes():
    from forgehub_backend.workflow_inspector import validate_workflow_meta

    graph = {
        "1": {"class_type": "CLIPTextEncode", "inputs": {"text": "hi"}},
        "2": {"class_type": "KSampler", "inputs": {"steps": 20, "model": ["3", 0]}},
        "3": {"class_type": "EmptyLatentImage", "inputs": {"width": 1024, "height": 1024}},
        "4": {"class_type": "SaveImage", "inputs": {"images": ["2", 0]}},
    }

    # Valid case
    valid_meta = {
        "id": "ok",
        "schema_version": 2,
        "name": "OK",
        "provider": "comfy_cloud",
        "outputs": ["image"],
        "bypass_groups": {"refiner": ["2"]},
        "parameters": [
            {"key": "prompt", "type": "text", "target": "node:1:text"},
            {"key": "steps", "type": "int", "target": "node:2:steps"},
            {
                "key": "image_size",
                "type": "select",
                "target": "job",
                "splits": ["3:width", "3:height"],
                "default": "1024x1024 (1:1)",
                "options": ["1024x1024 (1:1)", "1344x768 (16:9)"],
            },
            {"key": "enable_refiner", "type": "select", "target": "job", "options": ["on", "off"]},
        ],
    }
    ok_res = validate_workflow_meta(graph, valid_meta)
    assert ok_res["valid"] is True
    assert ok_res["issues"] == []

    # Broken cases
    bad_meta = {
        "id": "bad",
        "name": "Bad",
        "provider": "comfy_cloud",
        "outputs": [],
        "bypass_groups": {"empty_g": [], "stale_g": ["999"]},
        "parameters": [
            {"key": "", "type": "text", "target": "job"},
            {"key": "dup", "type": "text", "target": "node:99:text"},
            {"key": "dup", "type": "text", "target": "node:2:missing_widget"},
            {"key": "linked", "type": "text", "target": "node:2:model"},
            {"key": "2:steps", "type": "int", "target": "node"},
            {"key": "seed_lost", "type": "int", "target": "node"},
            {"key": "orphan_job", "type": "text", "target": "job"},
            {"key": "style_mod", "type": "select", "target": "prompt", "options": [], "default": "X"},
            {"key": "bad_split", "type": "select", "target": "job", "splits": ["99:width"], "options": ["bad_opt"]},
            {"key": "enable_missing", "type": "select", "target": "job", "options": ["on", "off"]},
            {"key": "enhance", "type": "bool", "target": "job"},
            {"key": "images", "type": "images", "target": "job"},
        ],
    }
    bad_res = validate_workflow_meta(graph, bad_meta)
    assert bad_res["valid"] is False
    assert bad_res["has_errors"] is True
    assert bad_res["has_warnings"] is True
    codes = {i["code"] for i in bad_res["issues"]}
    assert {
        "empty_key",
        "duplicate_key",
        "missing_node",
        "missing_widget",
        "connected_input_link",
        "legacy_node_target",
        "broken_node_target",
        "ignored_job_param",
        "missing_primary_prompt",
        "empty_select_options",
        "invalid_split_target",
        "invalid_split_option",
        "orphan_bypass_toggle",
        "empty_bypass_group",
        "missing_bypass_node",
        "enhance_without_prompt",
        "missing_media_loader",
        "empty_outputs",
    }.issubset(codes)
    legacy_issue = next(i for i in bad_res["issues"] if i["code"] == "legacy_node_target")
    assert legacy_issue["fixable"] is True
    assert legacy_issue["fix"]["target"] == "node:2:steps"


def test_validate_workflow_endpoint():
    from fastapi.testclient import TestClient

    from forgehub_backend.main import app

    graph = {"1": {"class_type": "CLIPTextEncode", "inputs": {"text": "hi"}}}
    meta = {
        "id": "api-val",
        "name": "API Val",
        "provider": "comfy_cloud",
        "outputs": ["image"],
        "parameters": [{"key": "prompt", "type": "text", "target": "node:1:text"}],
    }
    with TestClient(app) as client:
        r_ok = client.post("/workflows/validate", json={"workflow": graph, "meta": meta})
        assert r_ok.status_code == 200
        assert r_ok.json()["valid"] is True

        r_bad = client.post("/workflows/validate", json={"workflow": "not-a-dict"})
        assert r_bad.status_code == 400


def test_ui_to_api_dynamic_combo_v3_alignment():
    from forgehub_backend.workflow_inspector import ui_to_api

    object_info = {
        "TextGenerateV2": {
            "input": {
                "required": {
                    "clip": ["CLIP", {}],
                    "prompt": ["STRING", {"default": "", "multiline": True}],
                    "max_length": ["INT", {"default": 512}],
                    "sampling_mode": [
                        "COMFY_DYNAMICCOMBO_V3",
                        {
                            "options": [
                                {
                                    "key": "on",
                                    "inputs": {
                                        "required": {
                                            "temperature": ["FLOAT", {"default": 0.7}],
                                            "top_k": ["INT", {"default": 64}],
                                            "top_p": ["FLOAT", {"default": 0.95}],
                                            "min_p": ["FLOAT", {"default": 0.05}],
                                            "repetition_penalty": ["FLOAT", {"default": 1.05}],
                                            "presence_penalty": ["FLOAT", {"default": 0.0}],
                                            "seed": ["INT", {"default": 0}],
                                        }
                                    },
                                },
                                {"key": "off", "inputs": {"required": {}}},
                            ]
                        },
                    ],
                },
                "optional": {
                    "images": ["COMFY_AUTOGROW_V3", {}],
                    "thinking": ["BOOLEAN", {"default": False}],
                    "use_default_template": ["BOOLEAN", {"default": True}],
                    "mtp": ["COMBO", {"default": "auto", "options": ["auto", "off", "2"]}],
                },
            },
            "input_order": {
                "required": ["clip", "prompt", "max_length", "sampling_mode"],
                "optional": ["images", "thinking", "use_default_template", "mtp"],
            },
        }
    }

    ui_on = {
        "nodes": [
            {
                "id": 471,
                "type": "TextGenerateV2",
                "widgets_values": [
                    "a cat",
                    4096,
                    "on",
                    1,
                    20,
                    0.95,
                    0.05,
                    1.05,
                    0.0,
                    42,
                    "randomize",
                    False,
                    True,
                    "auto",
                ],
            }
        ],
        "links": [],
    }
    api_on, warnings_on = ui_to_api(ui_on, object_info=object_info)
    assert warnings_on == []
    inp = api_on["471"]["inputs"]
    assert inp["prompt"] == "a cat"
    assert inp["max_length"] == 4096
    assert inp["sampling_mode"] == "on"
    assert inp["sampling_mode.temperature"] == 1
    assert inp["sampling_mode.top_k"] == 20
    assert inp["sampling_mode.top_p"] == 0.95
    assert inp["sampling_mode.min_p"] == 0.05
    assert inp["sampling_mode.repetition_penalty"] == 1.05
    assert inp["sampling_mode.presence_penalty"] == 0.0
    assert inp["sampling_mode.seed"] == 42
    assert inp["thinking"] is False
    assert inp["use_default_template"] is True
    assert inp["mtp"] == "auto"

    ui_off = {
        "nodes": [
            {
                "id": 471,
                "type": "TextGenerateV2",
                "widgets_values": ["a cat", 512, "off", False, True, "auto"],
            }
        ],
        "links": [],
    }
    api_off, warnings_off = ui_to_api(ui_off, object_info=object_info)
    assert warnings_off == []
    inp_off = api_off["471"]["inputs"]
    assert inp_off["sampling_mode"] == "off"
    assert inp_off["thinking"] is False
    assert inp_off["use_default_template"] is True
    assert inp_off["mtp"] == "auto"


def test_ui_to_api_unlinked_subgraph_input_and_primitive_node_fanout():
    from forgehub_backend.workflow_inspector import ui_to_api

    sg_id = "11111111-1111-1111-1111-111111111111"
    object_info = {
        "TextGenerateV2": {
            "input": {
                "required": {
                    "prompt": ["STRING", {"default": ""}],
                }
            },
            "input_order": {"required": ["prompt"]},
        },
        "ComfySwitchNode": {
            "input": {
                "required": {
                    "switch": ["BOOLEAN", {"default": False}],
                },
                "optional": {
                    "on_true": ["STRING", {"forceInput": True}],
                    "on_false": ["STRING", {"forceInput": True}],
                },
            },
            "input_order": {"required": ["switch"], "optional": ["on_true", "on_false"]},
        },
        "CLIPTextEncode": {
            "input": {"required": {"text": ["STRING", {"default": ""}]}}
        },
    }

    ui_graph = {
        "nodes": [
            {
                "id": 459,
                "type": sg_id,
                "inputs": [{"name": "prompt", "type": "STRING", "link": None}],
                "properties": {"proxyWidgets": [["-10", "prompt"]]},
                "widgets_values": ["red panda"],
            }
        ],
        "links": [],
        "definitions": {
            "subgraphs": [
                {
                    "id": sg_id,
                    "inputNode": {"id": -10},
                    "outputNode": {"id": -20},
                    "inputs": [{"name": "prompt", "type": "STRING"}],
                    "nodes": [
                        {
                            "id": 471,
                            "type": "TextGenerateV2",
                            "inputs": [{"name": "prompt", "type": "STRING", "link": 1}],
                            "widgets_values": [""],
                        },
                        {
                            "id": 474,
                            "type": "ComfySwitchNode",
                            "inputs": [
                                {"name": "on_true", "type": "STRING", "link": 2},
                                {"name": "on_false", "type": "STRING", "link": 3},
                            ],
                            "widgets_values": [False],
                        },
                    ],
                    "links": [
                        {"id": 1, "origin_id": -10, "origin_slot": 0, "target_id": 471, "target_slot": 0},
                        {"id": 2, "origin_id": 471, "origin_slot": 0, "target_id": 474, "target_slot": 0},
                        {"id": 3, "origin_id": -10, "origin_slot": 0, "target_id": 474, "target_slot": 1},
                    ],
                }
            ]
        },
    }

    api_graph, warnings = ui_to_api(ui_graph, object_info=object_info)
    assert warnings == []
    assert api_graph["459:in_0"]["class_type"] == "PrimitiveStringMultiline"
    assert api_graph["459:in_0"]["inputs"] == {"value": "red panda"}
    assert api_graph["459:471"]["inputs"]["prompt"] == ["459:in_0", 0]
    assert api_graph["459:474"]["inputs"]["on_false"] == ["459:in_0", 0]
    assert api_graph["459:474"]["inputs"]["on_true"] == ["459:471", 0]

    inspected = inspect_workflow(ui_graph, object_info=object_info, provider="comfy_cloud", name="Qwen SG")
    prompt_param = next(p for p in inspected["draft_meta"]["parameters"] if p["key"] == "prompt")
    assert prompt_param["target"] == "node:459:in_0:value"
    assert prompt_param["widget"] == "wildcard_textarea"

    # Also verify PrimitiveNode fan-out
    prim_ui = {
        "nodes": [
            {
                "id": 5,
                "type": "PrimitiveNode",
                "title": "Prompt",
                "outputs": [{"name": "STRING", "type": "STRING"}],
                "widgets_values": ["hello world"],
            },
            {
                "id": 6,
                "type": "CLIPTextEncode",
                "inputs": [{"name": "text", "type": "STRING", "link": 10}],
                "widgets_values": [""],
            },
            {
                "id": 7,
                "type": "TextGenerateV2",
                "inputs": [{"name": "prompt", "type": "STRING", "link": 11}],
                "widgets_values": [""],
            },
        ],
        "links": [
            [10, 5, 0, 6, 0, "STRING"],
            [11, 5, 0, 7, 0, "STRING"],
        ],
    }
    prim_api, prim_warnings = ui_to_api(prim_ui, object_info=object_info)
    assert prim_warnings == []
    assert prim_api["5"]["class_type"] == "PrimitiveStringMultiline"
    assert prim_api["5"]["inputs"] == {"value": "hello world"}
    assert prim_api["6"]["inputs"]["text"] == ["5", 0]
    assert prim_api["7"]["inputs"]["prompt"] == ["5", 0]


def test_subgraph_linked_widget_and_combo_alignment():
    from forgehub_backend.workflow_inspector import ui_to_api

    sg_id = "22222222-2222-2222-2222-222222222222"
    object_info = {
        "ResolutionSelector": {
            "input": {"required": {}},
        },
        "EmptyLatentImage": {
            "input": {
                "required": {
                    "width": ["INT", {"default": 512}],
                    "height": ["INT", {"default": 512}],
                    "batch_size": ["INT", {"default": 1}],
                }
            },
            "input_order": {"required": ["width", "height", "batch_size"]},
        },
        "KSampler": {
            "input": {
                "required": {
                    "seed": ["INT", {"default": 0}],
                    "steps": ["INT", {"default": 20}],
                    "cfg": ["FLOAT", {"default": 7.0}],
                    "scheduler": [["simple", "karras"], {}],
                }
            },
            "input_order": {"required": ["seed", "steps", "cfg", "scheduler"]},
        },
        "TextGenerateV2": {
            "input": {"required": {"prompt": ["STRING", {"default": ""}]}},
            "input_order": {"required": ["prompt"]},
        },
        "ComfySwitchNode": {
            "input": {
                "required": {"switch": ["BOOLEAN", {"default": False}]},
                "optional": {
                    "on_true": ["STRING", {"forceInput": True}],
                    "on_false": ["STRING", {"forceInput": True}],
                },
            },
            "input_order": {"required": ["switch"], "optional": ["on_true", "on_false"]},
        },
    }

    ui_graph = {
        "nodes": [
            {"id": 13, "type": "ResolutionSelector", "widgets_values": []},
            {
                "id": 459,
                "type": sg_id,
                "inputs": [
                    {"name": "prompt", "type": "STRING", "widget": {"name": "prompt"}, "link": None},
                    {"name": "width", "type": "INT", "widget": {"name": "width"}, "link": 100},
                    {"name": "height", "type": "INT", "widget": {"name": "height"}, "link": 101},
                    {"name": "seed", "type": "INT", "widget": {"name": "seed"}, "link": None},
                    {"name": "steps", "type": "INT", "widget": {"name": "steps"}, "link": None},
                    {"name": "cfg", "type": "FLOAT", "widget": {"name": "cfg"}, "link": None},
                    {"name": "scheduler", "type": "COMBO", "widget": {"name": "scheduler"}, "link": None},
                ],
                "widgets_values": [
                    "a red panda",
                    1024,
                    1024,
                    42,
                    "randomize",
                    25,
                    1.0,
                    "simple",
                ],
            },
        ],
        "links": [
            [100, 13, 0, 459, 1, "INT"],
            [101, 13, 1, 459, 2, "INT"],
        ],
        "definitions": {
            "subgraphs": [
                {
                    "id": sg_id,
                    "inputNode": {"id": -10},
                    "outputNode": {"id": -20},
                    "inputs": [
                        {"name": "prompt", "type": "STRING"},
                        {"name": "width", "type": "INT"},
                        {"name": "height", "type": "INT"},
                        {"name": "seed", "type": "INT"},
                        {"name": "steps", "type": "INT"},
                        {"name": "cfg", "type": "FLOAT"},
                        {"name": "scheduler", "type": "COMBO"},
                    ],
                    "nodes": [
                        {
                            "id": 456,
                            "type": "EmptyLatentImage",
                            "inputs": [
                                {"name": "width", "type": "INT", "link": 1},
                                {"name": "height", "type": "INT", "link": 2},
                            ],
                            "widgets_values": [512, 512, 1],
                        },
                        {
                            "id": 458,
                            "type": "KSampler",
                            "inputs": [
                                {"name": "seed", "type": "INT", "link": 3},
                                {"name": "steps", "type": "INT", "link": 4},
                                {"name": "cfg", "type": "FLOAT", "link": 5},
                                {"name": "scheduler", "type": "COMBO", "link": 6},
                            ],
                            "widgets_values": [0, "fixed", 20, 7.0, "karras"],
                        },
                        {
                            "id": 471,
                            "type": "TextGenerateV2",
                            "inputs": [{"name": "prompt", "type": "STRING", "link": 7}],
                            "widgets_values": [""],
                        },
                        {
                            "id": 474,
                            "type": "ComfySwitchNode",
                            "inputs": [
                                {"name": "on_true", "type": "STRING", "link": 8},
                                {"name": "on_false", "type": "STRING", "link": 9},
                            ],
                            "widgets_values": [False],
                        },
                    ],
                    "links": [
                        {"id": 1, "origin_id": -10, "origin_slot": 1, "target_id": 456, "target_slot": 0},
                        {"id": 2, "origin_id": -10, "origin_slot": 2, "target_id": 456, "target_slot": 1},
                        {"id": 3, "origin_id": -10, "origin_slot": 3, "target_id": 458, "target_slot": 0},
                        {"id": 4, "origin_id": -10, "origin_slot": 4, "target_id": 458, "target_slot": 1},
                        {"id": 5, "origin_id": -10, "origin_slot": 5, "target_id": 458, "target_slot": 2},
                        {"id": 6, "origin_id": -10, "origin_slot": 6, "target_id": 458, "target_slot": 3},
                        {"id": 7, "origin_id": -10, "origin_slot": 0, "target_id": 471, "target_slot": 0},
                        {"id": 8, "origin_id": 471, "origin_slot": 0, "target_id": 474, "target_slot": 0},
                        {"id": 9, "origin_id": -10, "origin_slot": 0, "target_id": 474, "target_slot": 1},
                    ],
                }
            ]
        },
    }

    api_graph, warnings = ui_to_api(ui_graph, object_info=object_info)
    assert warnings == []
    # Fan-out prompt still uses synthesized PrimitiveStringMultiline
    assert api_graph["459:in_0"]["class_type"] == "PrimitiveStringMultiline"
    assert api_graph["459:in_0"]["inputs"] == {"value": "a red panda"}
    assert api_graph["459:471"]["inputs"]["prompt"] == ["459:in_0", 0]
    assert api_graph["459:474"]["inputs"]["on_false"] == ["459:in_0", 0]
    # Linked width/height stay linked to 13
    assert api_graph["459:456"]["inputs"]["width"] == ["13", 0]
    assert api_graph["459:456"]["inputs"]["height"] == ["13", 1]
    # Single-consumer & COMBO inputs are injected directly with exact alignment (no Primitive* nodes)
    assert "459:in_3" not in api_graph
    assert "459:in_4" not in api_graph
    assert "459:in_5" not in api_graph
    assert "459:in_6" not in api_graph
    assert api_graph["459:458"]["inputs"]["seed"] == 42
    assert api_graph["459:458"]["inputs"]["steps"] == 25
    assert api_graph["459:458"]["inputs"]["cfg"] == 1.0
    assert api_graph["459:458"]["inputs"]["scheduler"] == "simple"


def test_seed_negative_one_randomizes_on_comfy_cloud_submission(tmp_path: Path, monkeypatch):
    from fastapi.testclient import TestClient

    from forgehub_backend import main as main_mod
    from forgehub_backend.comfy_cloud_client import ComfyCloudClient
    from forgehub_backend.config import SETTINGS

    api_graph = {
        "58:15": {"class_type": "RandomNoise", "inputs": {"noise_seed": 123}},
        "9": {"class_type": "SaveImage", "inputs": {"images": ["58:15", 0]}},
    }
    inspected = inspect_workflow(api_graph, provider="comfy_cloud", name="Seed Default Test")
    seed_param = next(p for p in inspected["draft_meta"]["parameters"] if p["key"] == "58:15:noise_seed")
    assert seed_param["default"] == -1
    assert "-1 = random" in seed_param["label"]

    monkeypatch.setenv("FORGEHUB_NO_WORKFLOW_SYNC", "1")
    wf_dir = tmp_path / "workflows"
    wf_dir.mkdir(parents=True, exist_ok=True)
    storage_dir = tmp_path / "storage"
    storage_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(SETTINGS, "workflow_dir", wf_dir)
    monkeypatch.setattr(SETTINGS, "storage_dir", storage_dir)
    monkeypatch.setattr(SETTINGS, "comfy_cloud_api_key", "cc-key")

    meta = WorkflowMeta(
        id="cc-seed",
        name="CC Seed",
        provider="comfy_cloud",
        is_custom=True,
        parameters=[
            {
                "key": "seed",
                "label": "Seed (-1 = random)",
                "type": "int",
                "target": "node:58:15:noise_seed",
                "default": -1,
            }
        ],
    )
    SETTINGS.custom_comfy_cloud_workflows_dir.mkdir(parents=True, exist_ok=True)
    (SETTINGS.custom_comfy_cloud_workflows_dir / "cc-seed.json").write_text(
        json.dumps(api_graph), encoding="utf-8"
    )
    (SETTINGS.custom_comfy_cloud_workflows_dir / "cc-seed.meta.json").write_text(
        meta.model_dump_json(indent=2), encoding="utf-8"
    )

    submitted_seeds: list[int] = []

    async def fake_submit(_self, graph: dict[str, Any], **_kwargs):
        submitted_seeds.append(graph["58:15"]["inputs"]["noise_seed"])
        return {"id": f"cc-job-{len(submitted_seeds)}"}

    monkeypatch.setattr(ComfyCloudClient, "submit_job", fake_submit)

    with TestClient(main_mod.app) as client:
        r1 = client.post("/execute", json={"workflow_id": "cc-seed", "parameters": {"seed": -1}})
        r2 = client.post("/execute", json={"workflow_id": "cc-seed", "parameters": {"seed": -1}})
        r3 = client.post("/execute", json={"workflow_id": "cc-seed", "parameters": {"seed": 12345}})
        assert r1.status_code == 200
        assert r2.status_code == 200
        assert r3.status_code == 200

    assert isinstance(submitted_seeds[0], int) and 0 <= submitted_seeds[0] < 2**53
    assert isinstance(submitted_seeds[1], int) and 0 <= submitted_seeds[1] < 2**53
    assert submitted_seeds[0] != submitted_seeds[1]
    assert submitted_seeds[2] == 12345
