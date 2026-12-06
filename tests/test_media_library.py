import os
import time
from pathlib import Path

from fastapi.testclient import TestClient

from forgehub_backend.config import SETTINGS
from forgehub_backend.files import write_output_meta
from forgehub_backend.job_store import JobStore
from forgehub_backend.main import app
from forgehub_backend.models import JobOutput, JobRecord


def test_sync_media_index_incremental_update_and_prune(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    out = tmp_path / "outputs"
    (out / "clips").mkdir(parents=True)

    img = out / "shot.jpg"
    img.write_bytes(b"img-v1")
    write_output_meta(img, {
        "app": "forgehub",
        "workflow": "qwen21-t2i",
        "parameters": {"prompt": "neon alleyway rain", "image_size": "1024x1024"},
        "prompt_expanded": "masterwork, neon alleyway rain",
        "texts": {"Final prompt": "neon rain scene"},
    })
    vid = out / "clips" / "demo.mp4"
    vid.write_bytes(b"vid-v1")

    store = JobStore()
    wf_names = {"qwen21-t2i": "Qwen Image 2.1 T2I"}

    s1 = store.sync_media_index(wf_names)
    assert s1 == {"scanned": 2, "indexed": 2, "updated": 0, "removed": 0, "total": 2}

    # Incremental second pass does zero re-indexing for unchanged files.
    s2 = store.sync_media_index(wf_names)
    assert s2 == {"scanned": 2, "indexed": 0, "updated": 0, "removed": 0, "total": 2}

    # Modify file content & mtime -> updates only that record.
    img.write_bytes(b"img-v2-longer")
    os.utime(img, (time.time() + 10, time.time() + 10))
    write_output_meta(img, {
        "app": "forgehub",
        "workflow": "qwen21-t2i",
        "parameters": {"prompt": "golden desert dunes", "image_size": "1344x768"},
    })
    s3 = store.sync_media_index(wf_names)
    assert s3 == {"scanned": 2, "indexed": 0, "updated": 1, "removed": 0, "total": 2}

    items, total = store.list_media_items(q="desert")
    assert total == 1
    assert items[0]["filename"] == "shot.jpg"

    # Delete video on disk -> pruned on next sync.
    vid.unlink()
    s4 = store.sync_media_index(wf_names)
    assert s4 == {"scanned": 1, "indexed": 0, "updated": 0, "removed": 1, "total": 1}


def test_fts5_search_across_metadata_and_special_chars(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    out = tmp_path / "outputs"
    out.mkdir(parents=True)

    f1 = out / "cyber_fox.jpg"
    f1.write_bytes(b"f1")
    write_output_meta(f1, {
        "app": "forgehub",
        "workflow": "qwen21-t2i",
        "parameters": {
            "prompt": "cyberpunk fox __pmp/act__ foo-bar",
            "image_size": "1024x1024",
            "seed": 424242,
        },
        "prompt_expanded": "score_9, cyberpunk fox standing",
        "texts": {"Prompt Assist (LLM)": "cinematic rim lighting"},
    })

    f2 = out / "ocean_wave.mp4"
    f2.write_bytes(b"f2")
    write_output_meta(f2, {
        "app": "forgehub",
        "workflow": "mmh3-t2va",
        "parameters": {"prompt": "calm ocean wave at sunrise"},
    })

    store = JobStore()
    store.sync_media_index({"qwen21-t2i": "Qwen Image 2.1", "mmh3-t2va": "MiniMax H3 T2VA"})

    # Prompt, expanded prompt, text traces, parameters, workflow name, filename
    assert store.list_media_items(q="cyberpunk")[1] == 1
    assert store.list_media_items(q="score_9")[1] == 1
    assert store.list_media_items(q="cinematic rim")[1] == 1
    assert store.list_media_items(q="424242")[1] == 1
    assert store.list_media_items(q="MiniMax")[1] == 1
    assert store.list_media_items(q="ocean_wave")[1] == 1

    # Special characters that can break naive FTS5 MATCH queries
    for special_q in ("1024x1024", "__pmp/act__", "foo-bar", '"unclosed', '"cyberpunk fox"', "---"):
        res, _ = store.list_media_items(q=special_q)
        assert isinstance(res, list)
    assert store.list_media_items(q="1024x1024")[1] == 1
    assert store.list_media_items(q="__pmp/act__")[1] == 1
    assert store.list_media_items(q="foo-bar")[1] == 1


def test_favorites_persistence_lazy_index_and_force_reindex(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    out = tmp_path / "outputs"
    (out / "batch").mkdir(parents=True)
    p1 = out / "one.png"
    p2 = out / "batch" / "two.mp4"
    p1.write_bytes(b"p1")
    p2.write_bytes(b"p2")

    store = JobStore()

    # Lazy indexing when favoriting a file before sync_media_index has run
    fav1 = store.set_media_favorite("one.png", "", True)
    assert fav1 is not None
    assert fav1["is_favorite"] is True
    assert fav1["favorited_at"] is not None

    # Non-existent file returns None
    assert store.set_media_favorite("missing.png", "", True) is None

    # Batch favorite
    updated = store.batch_set_media_favorite([("two.mp4", "batch"), ("missing.mp4", "")], True)
    assert updated == 1
    assert store.get_favorite_keys() == {("", "one.png"), ("batch", "two.mp4")}

    # Force reindex MUST preserve is_favorite and favorited_at (never INSERT OR REPLACE)
    store.sync_media_index(force=True)
    assert store.get_favorite_keys() == {("", "one.png"), ("batch", "two.mp4")}
    fav_items, fav_total = store.list_media_items(favorite_only=True)
    assert fav_total == 2
    assert {it["filename"] for it in fav_items} == {"one.png", "two.mp4"}

    # Batch unfavorite
    assert store.batch_set_media_favorite([("one.png", "")], False) == 1
    assert store.get_favorite_keys() == {("batch", "two.mp4")}


def test_index_job_outputs_syncs_completed_job(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    out = tmp_path / "outputs"
    out.mkdir(parents=True)
    (out / "render_01.png").write_bytes(b"pngdata")

    store = JobStore()
    store.create_job(JobRecord(
        job_id="job-fin-1",
        workflow_id="flux-dev",
        workflow_name="Flux Dev T2I",
        status="success",
        created_at=time.time(),
        parameters={"prompt": "alpine cabin under aurora", "steps": 28},
        parameters_expanded={"prompt": "detailed alpine cabin under aurora"},
        texts={"Notes": "seed locked"},
        outputs=[JobOutput(filename="render_01.png", url="/outputs/render_01.png", size=7)],
    ))

    indexed = store.index_job_outputs("job-fin-1")
    assert indexed == 1
    items, total = store.list_media_items(q="alpine aurora")
    assert total == 1
    assert items[0]["job_id"] == "job-fin-1"
    assert items[0]["workflow_name"] == "Flux Dev T2I"
    assert items[0]["meta_source"] == "job_store"


def test_library_endpoints_and_outputs_integration(tmp_path: Path, monkeypatch):
    monkeypatch.delenv("FORGEHUB_CLI_DATA_DIR", raising=False)
    monkeypatch.delenv("FORGEHUB_DATA_DIR", raising=False)
    monkeypatch.setenv("FORGEHUB_NO_WORKFLOW_SYNC", "1")
    monkeypatch.setenv("FORGEHUB_WILDCARD_DIRS", "")
    monkeypatch.setattr("forgehub_backend.main.start_wildcard_sync", lambda: None)
    monkeypatch.setattr("forgehub_backend.main.start_workflow_sync", lambda: None)
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "data_dir", tmp_path)

    out = tmp_path / "outputs"
    (out / "clips").mkdir(parents=True)
    now = time.time()

    img1 = out / "alpha.jpg"
    img1.write_bytes(b"a" * 100)
    os.utime(img1, (now - 100, now - 100))
    write_output_meta(img1, {
        "app": "forgehub",
        "workflow": "wf-a",
        "parameters": {"prompt": "crimson samurai"},
    })

    vid1 = out / "clips" / "beta.mp4"
    vid1.write_bytes(b"b" * 500)
    os.utime(vid1, (now - 50, now - 50))
    write_output_meta(vid1, {
        "app": "forgehub",
        "workflow": "wf-b",
        "parameters": {"prompt": "silver spaceship"},
    })

    plain = out / "gamma.png"
    plain.write_bytes(b"c" * 50)
    os.utime(plain, (now - 10, now - 10))

    with TestClient(app) as client:
        # Startup sync indexed all 3 files
        facets = client.get("/library/facets").json()
        assert facets["total"] == 3
        assert facets["total_bytes"] == 650
        assert facets["favorites"] == 0
        assert facets["by_kind"]["image"] == 2
        assert facets["by_kind"]["video"] == 1
        assert facets["unlinked_count"] == 1
        assert {s["subfolder"] for s in facets["subfolders"]} == {"clips"}

        # Toggle favorite via PATCH endpoint
        r_fav = client.patch("/outputs/beta.mp4/favorite?subfolder=clips", json={"favorite": True})
        assert r_fav.status_code == 200
        assert r_fav.json()["is_favorite"] is True

        # Missing file returns 404
        r_404 = client.patch("/outputs/nope.png/favorite", json={"favorite": True})
        assert r_404.status_code == 404

        # GET /outputs preserves is_favorite
        r_outs = client.get("/outputs").json()
        fav_map = {(o["subfolder"], o["filename"]): o["is_favorite"] for o in r_outs["outputs"]}
        assert fav_map[("clips", "beta.mp4")] is True
        assert fav_map[("", "alpha.jpg")] is False

        # Search + filters + sort orders
        r_q = client.get("/library/items?q=samurai").json()
        assert r_q["total"] == 1
        assert r_q["items"][0]["filename"] == "alpha.jpg"

        r_fav_list = client.get("/library/items?favorite_only=true").json()
        assert r_fav_list["total"] == 1
        assert r_fav_list["items"][0]["filename"] == "beta.mp4"

        r_size = client.get("/library/items?sort=size_desc&limit=2&offset=0").json()
        assert r_size["total"] == 3
        assert r_size["has_more"] is True
        assert [i["filename"] for i in r_size["items"]] == ["beta.mp4", "alpha.jpg"]

        r_unlinked = client.get("/library/items?workflow_id=__none__").json()
        assert r_unlinked["total"] == 1
        assert r_unlinked["items"][0]["filename"] == "gamma.png"

        r_root = client.get("/library/items?subfolder=__root__").json()
        assert r_root["total"] == 2

        # Batch favorite endpoint
        r_bf = client.post(
            "/library/batch-favorite",
            json={"items": [{"filename": "alpha.jpg", "subfolder": ""}], "favorite": True},
        )
        assert r_bf.status_code == 200
        assert r_bf.json() == {"updated": 1, "favorite": True}

        # Delete output prunes media_items
        r_del = client.delete("/outputs/gamma.png")
        assert r_del.status_code == 200
        facets_after = client.get("/library/facets").json()
        assert facets_after["total"] == 2
        assert facets_after["favorites"] == 2

        # Explicit reindex endpoint
        r_re = client.post("/library/reindex?force=true")
        assert r_re.status_code == 200
        assert r_re.json()["total"] == 2
