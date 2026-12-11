"""Tests for optional Prompt Assist LLM prompt enhancement."""

import pytest

from forgehub_backend.chat_proxy import CHAT_PROXY, ChatProxy
from forgehub_backend.config import SETTINGS
from forgehub_backend.main import _submit_single_job
from forgehub_backend.models import ExecuteRequest, WorkflowMeta
from forgehub_backend.prompt_enhancer import (
    EnhanceResult,
    build_enhancer_system_prompt,
    clean_enhanced_prompt,
    enhance_prompt,
)


class _DummyStore:
    def create_job(self, rec):
        self.last_rec = rec


class _DummyBackend:
    def __init__(self):
        self.store = _DummyStore()
        self.queued = []

    async def queue(self, workflow, parameters, job_input, *, client_id=None, job_meta=None, public_endpoint=False, provider="runpod"):
        self.queued.append(
            {
                "workflow": workflow,
                "parameters": parameters,
                "job_input": job_input,
                "job_meta": job_meta,
                "public_endpoint": public_endpoint,
            }
        )
        return "job-123"


def _mmh3_meta() -> WorkflowMeta:
    return WorkflowMeta(
        id="mmh3-i2va",
        name="MiniMax H3 I2VA",
        outputs=["video", "audio"],
        parameters=[
            {"key": "prompt", "type": "text", "target": "job"},
            {"key": "images", "type": "images", "target": "job", "max": 1},
            {"key": "seconds", "type": "select", "target": "job", "default": "5"},
            {"key": "enhance", "type": "bool", "target": "job", "default": True},
            {"key": "vl_preset", "type": "select", "target": "job", "default": "MiniMax › SFW I2VA"},
        ],
    )


def test_clean_enhanced_prompt_strips_think_fences_and_quotes():
    raw = '<think>planning...</think>\n```text\n**Prompt:** "A woman smiles softly in golden hour light."\n```'
    assert clean_enhanced_prompt(raw) == "A woman smiles softly in golden hour light."


def test_build_system_prompt_covers_workflow_families():
    mmh3 = build_enhancer_system_prompt(_mmh3_meta(), vl_preset="MiniMax › SFW I2VA", seconds="10", has_images=True)
    assert "subject_definitions:" in mmh3
    assert "10s" in mmh3

    ltx = build_enhancer_system_prompt(
        WorkflowMeta(id="ltx-i2va-t2va", name="LTX", outputs=["video", "audio"]),
        vl_preset="LTX › SFW T2V",
        seconds="5",
    )
    assert "LTX 2.5" in ltx
    assert "5s" in ltx

    director = build_enhancer_system_prompt(
        WorkflowMeta(id="mmh3-director-native", name="Director", outputs=["video", "audio"]),
    )
    assert "exact same number of lines" in director


def test_attach_images_openai_formats_data_urls():
    msgs = [
        {"role": "system", "content": "sys"},
        {"role": "user", "content": "hello"},
    ]
    out = ChatProxy._attach_images_openai(msgs, ["iVBORw0KGgoAAAANS"])
    assert isinstance(out[1]["content"], list)
    assert out[1]["content"][0] == {"type": "text", "text": "hello"}
    assert out[1]["content"][1]["type"] == "image_url"
    assert out[1]["content"][1]["image_url"]["url"].startswith("data:image/png;base64,")


@pytest.mark.asyncio
async def test_submit_single_job_prompt_assist_rewrites_and_disables_worker_qwenvl(monkeypatch):
    monkeypatch.setattr(SETTINGS, "chat_llm_url", "http://127.0.0.1:11434/v1")
    monkeypatch.setattr(SETTINGS, "enhancer_send_images", False)

    captured = {}

    async def fake_enhance(prompt, meta, **kwargs):
        captured["prompt"] = prompt
        captured["kwargs"] = kwargs
        return EnhanceResult(prompt="ENHANCED PROMPT TEXT", used_vision=False, warning=None)

    monkeypatch.setattr("forgehub_backend.main.enhance_prompt", fake_enhance)

    backend = _DummyBackend()
    req = ExecuteRequest(
        workflow_id="mmh3-i2va",
        parameters={
            "prompt": "a surfer riding a wave",
            "enhance": True,
            "enhance_engine": "prompt_assist",
            "vl_preset": "MiniMax › SFW I2VA",
            "seconds": "5",
        },
    )
    job_id = await _submit_single_job(backend, {}, _mmh3_meta(), req, "ep-1")
    assert job_id == "job-123"
    assert len(backend.queued) == 1
    queued = backend.queued[0]
    # Prompt was replaced and worker-side QwenVL enhancer was disabled.
    assert queued["job_input"]["prompt"] == "ENHANCED PROMPT TEXT"
    assert queued["job_input"]["enhance"] is False
    assert "enhance_engine" not in queued["job_input"]
    # Trace recorded for Prompt Trace UI and output metadata.
    assert queued["job_meta"]["texts"]["Prompt Assist (LLM)"] == "ENHANCED PROMPT TEXT"
    # Raw parameters preserve user's engine selection for history re-import.
    assert queued["job_meta"]["parameters"]["enhance_engine"] == "prompt_assist"


@pytest.mark.asyncio
async def test_submit_single_job_qwenvl_leaves_worker_enhancer_untouched(monkeypatch):
    called = False

    async def fake_enhance(*args, **kwargs):
        nonlocal called
        called = True
        return EnhanceResult(prompt="SHOULD NOT RUN")

    monkeypatch.setattr("forgehub_backend.main.enhance_prompt", fake_enhance)

    backend = _DummyBackend()
    req = ExecuteRequest(
        workflow_id="mmh3-i2va",
        parameters={
            "prompt": "a cat on a rooftop",
            "enhance": True,
            "enhance_engine": "qwenvl",
            "vl_preset": "MiniMax › SFW I2VA",
        },
    )
    await _submit_single_job(backend, {}, _mmh3_meta(), req, "ep-1")
    assert called is False
    assert backend.queued[0]["job_input"]["prompt"] == "a cat on a rooftop"
    assert backend.queued[0]["job_input"]["enhance"] is True
    assert "enhance_engine" not in backend.queued[0]["job_input"]


@pytest.mark.asyncio
async def test_submit_single_job_enhance_false_skips_prompt_assist(monkeypatch):
    called = False

    async def fake_enhance(*args, **kwargs):
        nonlocal called
        called = True
        return EnhanceResult(prompt="SHOULD NOT RUN")

    monkeypatch.setattr("forgehub_backend.main.enhance_prompt", fake_enhance)

    backend = _DummyBackend()
    req = ExecuteRequest(
        workflow_id="mmh3-i2va",
        parameters={
            "prompt": "raw prompt",
            "enhance": False,
            "enhance_engine": "prompt_assist",
        },
    )
    await _submit_single_job(backend, {}, _mmh3_meta(), req, "ep-1")
    assert called is False
    assert backend.queued[0]["job_input"]["prompt"] == "raw prompt"
    assert backend.queued[0]["job_input"]["enhance"] is False


@pytest.mark.asyncio
async def test_enhance_prompt_respects_use_vision_flag(monkeypatch):
    seen = {}

    async def fake_complete(messages, *, images=None, model="", temperature=0.7, max_tokens=None):
        seen["images"] = images
        return "Polished prompt", bool(images), None

    monkeypatch.setattr(CHAT_PROXY, "complete_llm", fake_complete)

    res = await enhance_prompt(
        "sunset beach",
        _mmh3_meta(),
        images=["abc123"],
        use_vision=False,
    )
    assert res.prompt == "Polished prompt"
    assert seen["images"] == []
    assert res.used_vision is False


def test_settings_json_persists_favorites_including_empty_and_false(tmp_path, monkeypatch):
    from forgehub_backend import config as cfg

    settings_path = tmp_path / "settings.json"
    monkeypatch.setattr(cfg, "SETTINGS_FILE", settings_path)
    monkeypatch.setattr(cfg.SETTINGS, "favorite_workflows", [])
    monkeypatch.setattr(cfg.SETTINGS, "favorites_only_default", False)

    cfg.save_overrides({"favorite_workflows": ["mmh3-i2va", "ltx-i2va-t2va", "mmh3-i2va"], "favorites_only_default": True})
    assert cfg.SETTINGS.favorite_workflows == ["mmh3-i2va", "ltx-i2va-t2va"]
    assert cfg.SETTINGS.favorites_only_default is True

    # Emptying the list and disabling the boolean must persist cleanly (not be ignored as falsy).
    cfg.save_overrides({"favorite_workflows": [], "favorites_only_default": False})
    assert cfg.SETTINGS.favorite_workflows == []
    assert cfg.SETTINGS.favorites_only_default is False

    # Reload from disk to confirm persistence.
    cfg.SETTINGS.favorite_workflows = ["stale"]
    cfg.SETTINGS.favorites_only_default = True
    cfg.load_overrides()
    assert cfg.SETTINGS.favorite_workflows == []
    assert cfg.SETTINGS.favorites_only_default is False


def test_settings_json_persists_ui_preferences_including_zero_and_empty(tmp_path, monkeypatch):
    from forgehub_backend import config as cfg

    settings_path = tmp_path / "settings.json"
    monkeypatch.setattr(cfg, "SETTINGS_FILE", settings_path)
    monkeypatch.setattr(cfg.SETTINGS, "lang", "en")
    monkeypatch.setattr(cfg.SETTINGS, "outputs_pagination_mode", "continuous")
    monkeypatch.setattr(cfg.SETTINGS, "outputs_page_size", 100)
    monkeypatch.setattr(cfg.SETTINGS, "batch_confirm_threshold", 20)
    monkeypatch.setattr(cfg.SETTINGS, "outputs_hidden", False)
    monkeypatch.setattr(cfg.SETTINGS, "collapsed_groups", [])

    cfg.save_overrides(
        {
            "lang": "es",
            "outputs_pagination_mode": "paged",
            "outputs_page_size": 200,
            "batch_confirm_threshold": 0,
            "outputs_hidden": True,
            "collapsed_groups": ["LTX 2.5", "RunPod Cloud"],
        }
    )
    assert cfg.SETTINGS.lang == "es"
    assert cfg.SETTINGS.outputs_pagination_mode == "paged"
    assert cfg.SETTINGS.outputs_page_size == 200
    assert cfg.SETTINGS.batch_confirm_threshold == 0
    assert cfg.SETTINGS.outputs_hidden is True
    assert cfg.SETTINGS.collapsed_groups == ["LTX 2.5", "RunPod Cloud"]

    # Reset back to falsy values (0, False, []) and reload from disk.
    cfg.save_overrides({"outputs_hidden": False, "collapsed_groups": []})
    cfg.SETTINGS.outputs_hidden = True
    cfg.SETTINGS.collapsed_groups = ["stale"]
    cfg.SETTINGS.batch_confirm_threshold = 99
    cfg.load_overrides()
    assert cfg.SETTINGS.batch_confirm_threshold == 0
    assert cfg.SETTINGS.outputs_hidden is False
    assert cfg.SETTINGS.collapsed_groups == []


def test_settings_json_persists_last_workflow_id(tmp_path, monkeypatch):
    from forgehub_backend import config as cfg

    settings_path = tmp_path / "settings.json"
    monkeypatch.setattr(cfg, "SETTINGS_FILE", settings_path)
    monkeypatch.setattr(cfg.SETTINGS, "last_workflow_id", "")

    cfg.save_overrides({"last_workflow_id": "  mmh3-i2va  "})
    assert cfg.SETTINGS.last_workflow_id == "mmh3-i2va"

    # Saving another setting preserves last_workflow_id on disk.
    cfg.save_overrides({"outputs_hidden": True})
    cfg.SETTINGS.last_workflow_id = ""
    cfg.load_overrides()
    assert cfg.SETTINGS.last_workflow_id == "mmh3-i2va"

    # Clearing with empty string removes it from settings.json and resets SETTINGS.
    cfg.save_overrides({"last_workflow_id": ""})
    assert cfg.SETTINGS.last_workflow_id == ""
    assert "last_workflow_id" not in cfg._read_json_file(settings_path)
    cfg.SETTINGS.last_workflow_id = "stale"
    cfg.SETTINGS.reset_runtime_overrides()
    cfg.load_overrides()
    assert cfg.SETTINGS.last_workflow_id == ""
