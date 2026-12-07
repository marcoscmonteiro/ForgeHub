from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from forgehub_backend import wildcard_store
from forgehub_backend.config import SETTINGS
from forgehub_backend.main import app
from forgehub_backend.wildcards import WildcardLoader


@pytest.fixture
def isolated_wildcard_env(tmp_path: Path, monkeypatch):
    storage_dir = tmp_path / "storage"
    garage_dir = storage_dir / "wildcards"
    (garage_dir / "mmh3").mkdir(parents=True, exist_ok=True)
    (garage_dir / ".garage-manifest").write_text("mmh3/style.yaml\n", encoding="utf-8")
    (garage_dir / "mmh3" / "style.yaml").write_text(
        "mmh3:\n"
        "  style:\n"
        "    cinematic:\n"
        "      - 'garage cinematic 1'\n"
        "      - 'garage cinematic 2'\n"
        "    vintage:\n"
        "      - 'garage vintage 1'\n",
        encoding="utf-8",
    )

    wf_dir = tmp_path / "workflows"
    wf_dir.mkdir(parents=True, exist_ok=True)
    (wf_dir / "demo.json").write_text("{}", encoding="utf-8")
    (wf_dir / "demo.meta.json").write_text(
        '{"id": "demo", "name": "Demo WF", "parameters": ['
        '{"key": "prompt", "type": "text", "wildcard_prefix": "mmh3/"},'
        '{"key": "style", "type": "select", "options": ["[CINEMATIC] - __mmh3/style/cinematic__"]}'
        ']}',
        encoding="utf-8",
    )

    monkeypatch.delenv("FORGEHUB_WILDCARD_DIRS", raising=False)
    monkeypatch.setattr(SETTINGS, "storage_dir", storage_dir)
    monkeypatch.setattr(SETTINGS, "workflow_dir", wf_dir)
    monkeypatch.setattr(SETTINGS, "wildcard_dirs", getattr(SETTINGS, "_bundled_wildcard_dirs", ""))
    monkeypatch.setattr("forgehub_backend.main.start_wildcard_sync", lambda: None)
    monkeypatch.setattr("forgehub_backend.main.start_workflow_sync", lambda: None)

    WildcardLoader.unload()
    yield storage_dir
    WildcardLoader.unload()


def test_three_layer_precedence_override_and_restore(isolated_wildcard_env: Path):
    tree = wildcard_store.get_tree()
    assert tree["counts"]["garage"] == 2
    assert tree["counts"]["user"] == 0

    # Fork garage key as override
    overridden = wildcard_store.fork_entry("mmh3/style/cinematic")
    assert overridden["source"] == "user"
    assert overridden["overridden"] is True
    assert overridden["readonly"] is False
    assert len(overridden["base_items"]) == 2

    # Edit overridden value — process() must use user value
    saved = wildcard_store.save_entry(
        "mmh3/style/cinematic",
        [{"text": "custom cinematic override", "weight": 3.0}, {"text": "paused opt", "weight": 0.0}],
    )
    assert [it["text"] for it in saved["items"]] == ["custom cinematic override", "paused opt"]
    assert saved["items"][0]["weight"] == 3.0
    assert saved["items"][1]["weight"] == 0.0
    assert WildcardLoader.process("__mmh3/style/cinematic__", seed=42) == "custom cinematic override"

    # Garage file itself remained untouched
    garage_raw = (isolated_wildcard_env / "wildcards" / "mmh3" / "style.yaml").read_text(encoding="utf-8")
    assert "garage cinematic 1" in garage_raw

    # Deleting user override restores Garage default
    res = wildcard_store.delete_entry("mmh3/style/cinematic")
    assert res["restored_base"] is True
    assert WildcardLoader.process("__mmh3/style/cinematic__", seed=1) in {
        "garage cinematic 1",
        "garage cinematic 2",
    }


def test_crud_multiline_rename_and_path_traversal_guard(isolated_wildcard_env: Path):
    created = wildcard_store.save_entry(
        "custom/lighting/moods",
        [{"text": "line one\nline two", "weight": 1.0}, {"text": "neon rim", "weight": 2.5}],
    )
    assert created["source"] == "user"
    assert created["format"] == "yaml"
    yaml_text = Path(created["file"]).read_text(encoding="utf-8")
    assert "|-" in yaml_text or "|" in yaml_text
    assert "2.5::neon rim" in yaml_text

    # Rename key
    renamed = wildcard_store.rename_entry("custom/lighting/moods", "custom/lighting/vibes")
    assert renamed["entry"]["key"] == "custom/lighting/vibes"
    with pytest.raises(KeyError):
        wildcard_store.get_entry("custom/lighting/moods")

    # Cannot delete garage entry
    with pytest.raises(PermissionError):
        wildcard_store.delete_entry("mmh3/style/vintage")

    # Path traversal blocked
    with pytest.raises(ValueError):
        wildcard_store.write_raw_file("../../evil.yaml", "a: [b]\n")


def test_validate_preview_import_export_and_references(isolated_wildcard_env: Path):
    # References check against workflow meta and other wildcards
    wildcard_store.save_entry("custom/combo", [{"text": "__mmh3/style/cinematic__", "weight": 1.0}])
    entry = wildcard_store.get_entry("mmh3/style/cinematic")
    assert "custom/combo" in entry["used_by"]["wildcards"]
    assert any(w["id"] == "demo" for w in entry["used_by"]["workflows"])

    # Validation checks
    bad_yaml = wildcard_store.validate_content("yaml", content="bad: [unclosed")
    assert bad_yaml["valid"] is False

    warnings_res = wildcard_store.validate_content(
        "items",
        items=[{"text": "{unclosed brace __does/not/exist__", "weight": 1.0}],
        key="custom/test",
    )
    assert warnings_res["valid"] is True
    assert len(warnings_res["warnings"]) >= 2

    # Cycle detection
    wildcard_store.save_entry("custom/a", [{"text": "__custom/b__", "weight": 1.0}])
    cyc = wildcard_store.validate_content(
        "items",
        items=[{"text": "__custom/a__", "weight": 1.0}],
        key="custom/b",
    )
    assert any("cycle" in w.lower() for w in cyc["warnings"])

    # Preview expansion
    prev = wildcard_store.preview_expansion("__mmh3/style__ __missing/tok__", count=3, seed=10)
    assert len(prev["samples"]) == 3
    assert prev["has_unresolved"] is True
    assert "missing/tok" in prev["samples"][0]["unresolved"]

    # Import TXT + conflict rename + Export YAML/TXT
    imp1 = wildcard_store.import_wildcards(
        "colors.txt",
        "# comment\nred\nblue\n",
        target_namespace="palette",
        conflict="rename",
    )
    assert imp1["imported"] == ["palette/colors"]

    imp2 = wildcard_store.import_wildcards(
        "colors.txt",
        "green\n",
        target_namespace="palette",
        conflict="rename",
    )
    assert imp2["imported"] == ["palette/colors_2"]
    assert imp2["renamed"] == {"palette/colors": "palette/colors_2"}

    exp_yaml = wildcard_store.export_wildcards(scope="user_all", fmt="yaml")
    assert "palette:" in exp_yaml["content"]
    exp_txt = wildcard_store.export_wildcards(scope="key", key="palette/colors", fmt="txt")
    assert exp_txt["content"].splitlines() == ["red", "blue"]


def test_api_routes_and_ai_generate(isolated_wildcard_env: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "chat_llm_url", "http://127.0.0.1:11434/v1")

    async def fake_complete_llm(messages, *, images=None, model="", temperature=0.7, max_tokens=None):
        return '["soft candlelight", "harsh neon cyan", "existing one"]', False, None

    monkeypatch.setattr("forgehub_backend.main.CHAT_PROXY.complete_llm", fake_complete_llm)

    with TestClient(app) as client:
        r_tree = client.get("/wildcards/tree")
        assert r_tree.status_code == 200
        assert r_tree.json()["counts"]["garage"] == 2

        r_save = client.put(
            "/wildcards/entry",
            json={"key": "custom/lights", "items": [{"text": "existing one", "weight": 1.0}]},
        )
        assert r_save.status_code == 200

        r_raw = client.get("/wildcards/file", params={"key": "custom/lights"})
        assert r_raw.status_code == 200
        assert "existing one" in r_raw.json()["content"]

        r_prev = client.post("/wildcards/preview", json={"template": "__custom/lights__", "count": 2, "seed": 5})
        assert r_prev.status_code == 200
        assert r_prev.json()["samples"][0]["text"] == "existing one"

        r_ai = client.post(
            "/wildcards/ai-generate",
            json={
                "instruction": "dramatic lights",
                "key": "custom/lights",
                "existing_items": ["existing one"],
                "count": 5,
            },
        )
        assert r_ai.status_code == 200
        texts = [it["text"] for it in r_ai.json()["items"]]
        assert texts == ["soft candlelight", "harsh neon cyan"]

        r_del = client.delete("/wildcards/entry", params={"key": "custom/lights"})
        assert r_del.status_code == 200
        assert r_del.json()["deleted"] == "custom/lights"
