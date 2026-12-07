import os
import time
from datetime import datetime, timezone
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


def test_phase1_to_phase2_schema_migration(tmp_path: Path, monkeypatch):
    import sqlite3

    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    out = tmp_path / "outputs"
    out.mkdir(parents=True)
    (out / "legacy_item.png").write_bytes(b"png")

    db_path = tmp_path / "jobs.db"
    conn = sqlite3.connect(str(db_path))
    try:
        conn.executescript(
            """
            CREATE TABLE store_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
            CREATE TABLE jobs (
                job_id TEXT PRIMARY KEY, workflow_id TEXT NOT NULL, workflow_name TEXT NOT NULL DEFAULT '',
                endpoint_id TEXT NOT NULL DEFAULT '', status TEXT NOT NULL, remote_status TEXT,
                created_at REAL NOT NULL, started_at REAL, finished_at REAL, elapsed_ms INTEGER,
                delay_ms INTEGER, execution_ms INTEGER, download_ms INTEGER, cost_usd REAL, error TEXT,
                parameters_json TEXT NOT NULL DEFAULT '{}', parameters_expanded_json TEXT NOT NULL DEFAULT '{}',
                inputs_json TEXT NOT NULL DEFAULT '{}', texts_json TEXT NOT NULL DEFAULT '{}',
                total_download_bytes INTEGER NOT NULL DEFAULT 0, bytes_downloaded INTEGER NOT NULL DEFAULT 0,
                bytes_total INTEGER, files_done INTEGER NOT NULL DEFAULT 0, files_total INTEGER NOT NULL DEFAULT 0,
                outputs_json TEXT NOT NULL DEFAULT '[]', batch_id TEXT, batch_index INTEGER, batch_total INTEGER
            );
            CREATE TABLE batches (
                batch_id TEXT PRIMARY KEY, workflow_id TEXT NOT NULL, workflow_name TEXT NOT NULL DEFAULT '',
                endpoint_id TEXT NOT NULL DEFAULT '', status TEXT NOT NULL, total_count INTEGER NOT NULL,
                submitted_count INTEGER NOT NULL DEFAULT 0, completed_count INTEGER NOT NULL DEFAULT 0,
                failed_count INTEGER NOT NULL DEFAULT 0, cancelled_count INTEGER NOT NULL DEFAULT 0,
                active_count INTEGER NOT NULL DEFAULT 0, max_in_flight INTEGER NOT NULL DEFAULT 1,
                created_at REAL NOT NULL, finished_at REAL, error TEXT, request_json TEXT NOT NULL DEFAULT '{}'
            );
            CREATE TABLE job_outputs (
                subfolder TEXT NOT NULL DEFAULT '', filename TEXT NOT NULL, job_id TEXT NOT NULL,
                PRIMARY KEY (subfolder, filename, job_id)
            );
            CREATE TABLE media_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                subfolder TEXT NOT NULL DEFAULT '',
                filename TEXT NOT NULL,
                media_type TEXT NOT NULL DEFAULT 'image',
                size INTEGER NOT NULL DEFAULT 0,
                mtime REAL NOT NULL DEFAULT 0,
                indexed_mtime REAL NOT NULL DEFAULT 0,
                is_favorite INTEGER NOT NULL DEFAULT 0,
                favorited_at REAL,
                job_id TEXT,
                workflow_id TEXT NOT NULL DEFAULT '',
                workflow_name TEXT NOT NULL DEFAULT '',
                prompt TEXT NOT NULL DEFAULT '',
                prompt_expanded TEXT NOT NULL DEFAULT '',
                parameters_text TEXT NOT NULL DEFAULT '',
                texts_text TEXT NOT NULL DEFAULT '',
                meta_source TEXT NOT NULL DEFAULT 'none',
                UNIQUE(subfolder, filename)
            );
            CREATE VIRTUAL TABLE media_fts USING fts5(
                filename, subfolder, workflow_id, workflow_name,
                prompt, prompt_expanded, parameters_text, texts_text,
                content='media_items', content_rowid='id', tokenize='unicode61'
            );
            CREATE TRIGGER media_items_ai AFTER INSERT ON media_items BEGIN
                INSERT INTO media_fts(rowid, filename, subfolder, workflow_id, workflow_name, prompt, prompt_expanded, parameters_text, texts_text)
                VALUES (new.id, new.filename, new.subfolder, new.workflow_id, new.workflow_name, new.prompt, new.prompt_expanded, new.parameters_text, new.texts_text);
            END;
            INSERT INTO media_items (subfolder, filename, media_type, size, mtime, indexed_mtime, is_favorite, prompt)
            VALUES ('', 'legacy_item.png', 'image', 3, 100.0, 100.0, 1, 'retro sunset skyline');
            """
        )
        conn.commit()
    finally:
        conn.close()

    store = JobStore()
    items, total = store.list_media_items(q="retro skyline")
    assert total == 1
    assert items[0]["filename"] == "legacy_item.png"
    assert items[0]["is_favorite"] is True

    updated = store.update_media_annotations(
        "legacy_item.png",
        "",
        notes="hero banner candidate",
        tags=["Retro", "#Hero"],
    )
    assert updated is not None
    assert updated["tags"] == ["hero", "retro"]
    assert updated["notes"] == "hero banner candidate"

    # FTS5 v2 matches both migrated prompt and newly added notes/tags
    assert store.list_media_items(q="banner")[1] == 1
    assert store.list_media_items(q="hero")[1] == 1


def test_tags_notes_and_collections_api(tmp_path: Path, monkeypatch):
    monkeypatch.delenv("FORGEHUB_CLI_DATA_DIR", raising=False)
    monkeypatch.delenv("FORGEHUB_DATA_DIR", raising=False)
    monkeypatch.setenv("FORGEHUB_NO_WORKFLOW_SYNC", "1")
    monkeypatch.setenv("FORGEHUB_WILDCARD_DIRS", "")
    monkeypatch.setattr("forgehub_backend.main.start_wildcard_sync", lambda: None)
    monkeypatch.setattr("forgehub_backend.main.start_workflow_sync", lambda: None)
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "data_dir", tmp_path)

    out = tmp_path / "outputs"
    (out / "sub").mkdir(parents=True)
    (out / "p1.png").write_bytes(b"p1")
    (out / "sub" / "v1.mp4").write_bytes(b"v1")

    with TestClient(app) as client:
        # Annotate p1.png with tags and notes
        r_ann = client.patch(
            "/outputs/p1.png/annotations",
            json={"tags": ["#Approved", "Portrait", "portrait"], "notes": "Best lighting pass"},
        )
        assert r_ann.status_code == 200
        d_ann = r_ann.json()
        assert d_ann["tags"] == ["approved", "portrait"]
        assert d_ann["notes"] == "Best lighting pass"

        # 404 on missing file
        assert client.patch("/outputs/missing.png/annotations", json={"notes": "x"}).status_code == 404

        # FTS5 search finds notes and tags
        assert client.get("/library/items?q=lighting").json()["total"] == 1
        assert client.get("/library/items?q=approved").json()["total"] == 1
        assert client.get("/library/items?tag=portrait").json()["total"] == 1

        # Batch tags on sub/v1.mp4
        r_bt = client.post(
            "/library/batch-tags",
            json={
                "items": [{"filename": "v1.mp4", "subfolder": "sub"}],
                "add_tags": ["approved", "motion"],
            },
        )
        assert r_bt.status_code == 200
        assert r_bt.json()["updated"] == 1

        # Create collection, prevent case-insensitive duplicate, rename
        r_col = client.post("/library/collections", json={"name": "Showcase", "description": "Top picks"})
        assert r_col.status_code == 200
        col_id = r_col.json()["collection_id"]

        r_dup = client.post("/library/collections", json={"name": "showcase"})
        assert r_dup.status_code == 400

        r_ren = client.patch(f"/library/collections/{col_id}", json={"name": "Best Picks"})
        assert r_ren.status_code == 200
        assert r_ren.json()["name"] == "Best Picks"

        # Add both items to collection and filter
        r_add = client.post(
            f"/library/collections/{col_id}/items",
            json={"items": [{"filename": "p1.png", "subfolder": ""}, {"filename": "v1.mp4", "subfolder": "sub"}]},
        )
        assert r_add.status_code == 200
        assert r_add.json()["updated"] == 2

        r_col_items = client.get(f"/library/items?collection_id={col_id}").json()
        assert r_col_items["total"] == 2

        # Facets include tags and collections with counts
        facets = client.get("/library/facets").json()
        assert {t["tag"]: t["count"] for t in facets["tags"]} == {"approved": 2, "motion": 1, "portrait": 1}
        assert facets["collections"][0]["collection_id"] == col_id
        assert facets["collections"][0]["count"] == 2

        # Force reindex preserves tags, notes, and collection memberships
        client.post("/library/reindex?force=true")
        after_re = client.get(f"/library/items?collection_id={col_id}").json()
        assert after_re["total"] == 2
        p1_item = next(i for i in after_re["items"] if i["filename"] == "p1.png")
        assert p1_item["tags"] == ["approved", "portrait"]
        assert p1_item["notes"] == "Best lighting pass"
        assert col_id in p1_item["collection_ids"]

        # Remove item from collection
        r_rem = client.post(
            f"/library/collections/{col_id}/items/remove",
            json={"items": [{"filename": "v1.mp4", "subfolder": "sub"}]},
        )
        assert r_rem.status_code == 200
        assert r_rem.json()["removed"] == 1
        assert client.get(f"/library/items?collection_id={col_id}").json()["total"] == 1

        # Deleting collection does not delete underlying file
        assert client.delete(f"/library/collections/{col_id}").status_code == 200
        assert (out / "p1.png").is_file()

        # Deleting file cleans up media_tags as well
        assert client.delete("/outputs/p1.png").status_code == 200
        facets_final = client.get("/library/facets").json()
        assert {t["tag"]: t["count"] for t in facets_final["tags"]} == {"approved": 1, "motion": 1}


def test_batch_annotations_tags_collections_and_notes_modes(tmp_path: Path, monkeypatch):
    monkeypatch.delenv("FORGEHUB_CLI_DATA_DIR", raising=False)
    monkeypatch.delenv("FORGEHUB_DATA_DIR", raising=False)
    monkeypatch.setenv("FORGEHUB_NO_WORKFLOW_SYNC", "1")
    monkeypatch.setenv("FORGEHUB_WILDCARD_DIRS", "")
    monkeypatch.setattr("forgehub_backend.main.start_wildcard_sync", lambda: None)
    monkeypatch.setattr("forgehub_backend.main.start_workflow_sync", lambda: None)
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "data_dir", tmp_path)

    out = tmp_path / "outputs"
    out.mkdir(parents=True)
    (out / "m1.png").write_bytes(b"m1")
    (out / "m2.mp4").write_bytes(b"m2")

    with TestClient(app) as client:
        # Give m1 an initial note and tag
        client.patch(
            "/outputs/m1.png/annotations",
            json={"tags": ["seed_a", "legacy_tag"], "notes": "Existing note"},
        )
        col_a = client.post("/library/collections", json={"name": "Col A"}).json()["collection_id"]
        col_b = client.post("/library/collections", json={"name": "Col B"}).json()["collection_id"]

        items_payload = [
            {"filename": "m1.png", "subfolder": ""},
            {"filename": "m2.mp4", "subfolder": ""},
        ]

        # Batch add/remove tags, add collection, and append notes
        r1 = client.post(
            "/library/batch-annotations",
            json={
                "items": items_payload,
                "add_tags": ["#Hero", "BatchTag"],
                "remove_tags": ["legacy_tag"],
                "add_collection_ids": [col_a, col_b],
                "notes_mode": "append",
                "notes": "Appended line",
            },
        )
        assert r1.status_code == 200
        assert r1.json() == {"updated": 2}

        listed = client.get("/library/items").json()["items"]
        by_name = {it["filename"]: it for it in listed}
        assert by_name["m1.png"]["tags"] == ["batchtag", "hero", "seed_a"]
        assert by_name["m2.mp4"]["tags"] == ["batchtag", "hero"]
        assert set(by_name["m1.png"]["collection_ids"]) == {col_a, col_b}
        assert set(by_name["m2.mp4"]["collection_ids"]) == {col_a, col_b}
        assert by_name["m1.png"]["notes"] == "Existing note\nAppended line"
        assert by_name["m2.mp4"]["notes"] == "Appended line"

        # FTS5 matches newly appended note & added batch tag; removed tag no longer matches
        assert client.get("/library/items?q=Appended").json()["total"] == 2
        assert client.get("/library/items?q=batchtag").json()["total"] == 2
        assert client.get("/library/items?q=legacy_tag").json()["total"] == 0

        # Replace notes + remove col_a
        r2 = client.post(
            "/library/batch-annotations",
            json={
                "items": items_payload,
                "remove_collection_ids": [col_a],
                "notes_mode": "replace",
                "notes": "Uniform replaced note",
            },
        )
        assert r2.status_code == 200
        listed2 = {it["filename"]: it for it in client.get("/library/items").json()["items"]}
        assert listed2["m1.png"]["notes"] == "Uniform replaced note"
        assert listed2["m2.mp4"]["notes"] == "Uniform replaced note"
        assert listed2["m1.png"]["collection_ids"] == [col_b]
        assert client.get("/library/items?q=Existing").json()["total"] == 0
        assert client.get("/library/items?q=Uniform").json()["total"] == 2

        # Force reindex preserves batch annotations
        client.post("/library/reindex?force=true")
        listed_re = {it["filename"]: it for it in client.get("/library/items").json()["items"]}
        assert listed_re["m1.png"]["notes"] == "Uniform replaced note"
        assert listed_re["m2.mp4"]["tags"] == ["batchtag", "hero"]

        # Clear notes
        r3 = client.post(
            "/library/batch-annotations",
            json={"items": items_payload, "notes_mode": "clear"},
        )
        assert r3.status_code == 200
        listed3 = {it["filename"]: it for it in client.get("/library/items").json()["items"]}
        assert listed3["m1.png"]["notes"] == ""
        assert listed3["m2.mp4"]["notes"] == ""
        assert client.get("/library/items?q=Uniform").json()["total"] == 0


def test_library_timeline_sparse_dates_filters_and_timezone(tmp_path: Path, monkeypatch):
    monkeypatch.delenv("FORGEHUB_CLI_DATA_DIR", raising=False)
    monkeypatch.delenv("FORGEHUB_DATA_DIR", raising=False)
    monkeypatch.setenv("FORGEHUB_NO_WORKFLOW_SYNC", "1")
    monkeypatch.setenv("FORGEHUB_WILDCARD_DIRS", "")
    monkeypatch.setattr("forgehub_backend.main.start_wildcard_sync", lambda: None)
    monkeypatch.setattr("forgehub_backend.main.start_workflow_sync", lambda: None)
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "data_dir", tmp_path)

    out = tmp_path / "outputs"
    out.mkdir(parents=True)

    f_2024 = out / "old_clip.mp4"
    f_2024.write_bytes(b"v2024")
    write_output_meta(f_2024, {"app": "forgehub", "parameters": {"prompt": "retro synthwave"}})
    ts_2024 = datetime(2024, 11, 5, 14, 0, 0, tzinfo=timezone.utc).timestamp()
    os.utime(f_2024, (ts_2024, ts_2024))

    f_2025_utc_night = out / "mid_shot.png"
    f_2025_utc_night.write_bytes(b"i2025")
    write_output_meta(f_2025_utc_night, {"app": "forgehub", "parameters": {"prompt": "neon skyline"}})
    ts_2025 = datetime(2025, 3, 15, 1, 30, 0, tzinfo=timezone.utc).timestamp()
    os.utime(f_2025_utc_night, (ts_2025, ts_2025))

    f_2026 = out / "new_clip.mp4"
    f_2026.write_bytes(b"v2026")
    write_output_meta(f_2026, {"app": "forgehub", "parameters": {"prompt": "cyberpunk rain"}})
    ts_2026 = datetime(2026, 6, 20, 12, 0, 0, 500000, tzinfo=timezone.utc).timestamp()
    os.utime(f_2026, (ts_2026, ts_2026))

    with TestClient(app) as client:
        # Mark 2024 item as favorite + tagged, add 2026 item to a collection
        client.patch("/outputs/old_clip.mp4/favorite", json={"favorite": True})
        client.patch("/outputs/old_clip.mp4/annotations", json={"tags": ["archive"]})
        col_id = client.post("/library/collections", json={"name": "Recent Reels"}).json()["collection_id"]
        client.post(
            f"/library/collections/{col_id}/items",
            json={"items": [{"filename": "new_clip.mp4", "subfolder": ""}]},
        )

        # UTC timeline: 3 sparse years with no empty buckets
        tl_utc = client.get("/library/timeline?tz_offset_minutes=0")
        assert tl_utc.status_code == 200
        body = tl_utc.json()
        assert body["total"] == 3
        assert [y["year"] for y in body["years"]] == [2026, 2025, 2024]
        assert body["years"][0] == {
            "year": 2026,
            "count": 1,
            "months": [{"month": "2026-06", "count": 1, "days": [{"day": "2026-06-20", "count": 1}]}],
        }
        assert body["years"][1]["months"][0]["days"] == [{"day": "2025-03-15", "count": 1}]
        assert body["years"][2]["months"][0]["days"] == [{"day": "2024-11-05", "count": 1}]

        # UTC-3 (-180 min) shifts 2025-03-15T01:30:00Z into 2025-03-14
        tl_br = client.get("/library/timeline?tz_offset_minutes=-180").json()
        assert tl_br["years"][1]["months"][0]["days"] == [{"day": "2025-03-14", "count": 1}]

        # Kind filter limits timeline to videos only (2026 + 2024)
        tl_vid = client.get("/library/timeline?kind=video&tz_offset_minutes=0").json()
        assert tl_vid["total"] == 2
        assert [y["year"] for y in tl_vid["years"]] == [2026, 2024]

        # Tag, collection, favorite_only, and FTS5 q filters compose on timeline
        assert [
            y["year"]
            for y in client.get("/library/timeline?tag=archive&tz_offset_minutes=0").json()["years"]
        ] == [2024]
        assert [
            y["year"]
            for y in client.get(f"/library/timeline?collection_id={col_id}&tz_offset_minutes=0").json()["years"]
        ] == [2026]
        assert [
            y["year"]
            for y in client.get("/library/timeline?favorite_only=true&tz_offset_minutes=0").json()["years"]
        ] == [2024]
        assert [
            y["year"]
            for y in client.get("/library/timeline?q=skyline&tz_offset_minutes=0").json()["years"]
        ] == [2025]

        # Date range query on /library/items isolates a single day including sub-second mtime
        day_start = datetime(2026, 6, 20, 0, 0, 0, tzinfo=timezone.utc).timestamp()
        day_end = datetime(2026, 6, 21, 0, 0, 0, tzinfo=timezone.utc).timestamp() - 0.001
        r_items = client.get(f"/library/items?date_from={day_start}&date_to={day_end}").json()
        assert r_items["total"] == 1
        assert r_items["items"][0]["filename"] == "new_clip.mp4"


def test_rename_output_syncs_disk_sidecar_db_tags_collections_and_jobs(tmp_path: Path, monkeypatch):
    monkeypatch.delenv("FORGEHUB_CLI_DATA_DIR", raising=False)
    monkeypatch.delenv("FORGEHUB_DATA_DIR", raising=False)
    monkeypatch.setenv("FORGEHUB_NO_WORKFLOW_SYNC", "1")
    monkeypatch.setenv("FORGEHUB_WILDCARD_DIRS", "")
    monkeypatch.setattr("forgehub_backend.main.start_wildcard_sync", lambda: None)
    monkeypatch.setattr("forgehub_backend.main.start_workflow_sync", lambda: None)
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "data_dir", tmp_path)

    out = tmp_path / "outputs"
    out.mkdir(parents=True)
    orig = out / "take_01.mp4"
    orig.write_bytes(b"video-bytes")
    write_output_meta(orig, {"app": "forgehub", "parameters": {"prompt": "cinematic neon"}})
    other = out / "existing_clip.mp4"
    other.write_bytes(b"other")

    with TestClient(app) as client:
        store = app.state.backend.store
        store.create_job(JobRecord(
            job_id="job-ren-1",
            workflow_id="wf1",
            workflow_name="WF 1",
            status="success",
            created_at=time.time(),
            outputs=[JobOutput(filename="take_01.mp4", url="/outputs/take_01.mp4")],
        ))
        client.post("/library/reindex")
        client.patch("/outputs/take_01.mp4/favorite", json={"favorite": True})
        client.patch("/outputs/take_01.mp4/annotations", json={"tags": ["final"], "notes": "Keep this"})
        col_id = client.post("/library/collections", json={"name": "Reels"}).json()["collection_id"]
        client.post(f"/library/collections/{col_id}/items", json={"items": [{"filename": "take_01.mp4", "subfolder": ""}]})

        # Conflict on existing name
        r_conflict = client.post("/outputs/take_01.mp4/rename", json={"new_name": "existing_clip"})
        assert r_conflict.status_code == 409

        # Invalid traversal rejected
        r_bad = client.post("/outputs/take_01.mp4/rename", json={"new_name": "../hack"})
        assert r_bad.status_code == 400

        # Valid rename preserves extension (.mp4 even when omitted or different suffix passed)
        r_ok = client.post("/outputs/take_01.mp4/rename", json={"new_name": "cena04_master"})
        assert r_ok.status_code == 200
        renamed_item = r_ok.json()
        assert renamed_item["filename"] == "cena04_master.mp4"
        assert renamed_item["is_favorite"] is True
        assert renamed_item["tags"] == ["final"]
        assert renamed_item["notes"] == "Keep this"
        assert col_id in renamed_item["collection_ids"]

        assert not orig.exists()
        assert (out / "cena04_master.mp4").is_file()
        assert not (out / "take_01.mp4.meta.json").exists()
        assert (out / "cena04_master.mp4.meta.json").is_file()

        # FTS5 searches new name and finds 1, old name finds 0
        assert client.get("/library/items?q=cena04_master").json()["total"] == 1
        assert client.get("/library/items?q=take_01").json()["total"] == 0

        # Job outputs_json updated too
        job = client.get("/outputs/cena04_master.mp4/job").json()["job"]
        assert job is not None
        assert job["outputs"][0]["filename"] == "cena04_master.mp4"


def test_export_reveal_and_exclude_favorites(tmp_path: Path, monkeypatch):
    monkeypatch.delenv("FORGEHUB_CLI_DATA_DIR", raising=False)
    monkeypatch.delenv("FORGEHUB_DATA_DIR", raising=False)
    monkeypatch.setenv("FORGEHUB_NO_WORKFLOW_SYNC", "1")
    monkeypatch.setenv("FORGEHUB_WILDCARD_DIRS", "")
    monkeypatch.setattr("forgehub_backend.main.start_wildcard_sync", lambda: None)
    monkeypatch.setattr("forgehub_backend.main.start_workflow_sync", lambda: None)
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "data_dir", tmp_path)

    out = tmp_path / "outputs"
    out.mkdir(parents=True)
    f_fav = out / "hero.png"
    f_fav.write_bytes(b"hero-data")
    write_output_meta(f_fav, {"app": "forgehub", "parameters": {"prompt": "hero"}})
    f_reg = out / "draft.png"
    f_reg.write_bytes(b"draft-data")

    export_dir = tmp_path / "external_export"

    with TestClient(app) as client:
        client.patch("/outputs/hero.png/favorite", json={"favorite": True})
        col_id = client.post("/library/collections", json={"name": "ExportCol"}).json()["collection_id"]
        client.post(f"/library/collections/{col_id}/items", json={"items": [{"filename": "draft.png", "subfolder": ""}]})

        # Reveal & open-outputs-dir validation (open_on_host=False so no GUI pops up in tests)
        r_rev = client.post("/outputs/hero.png/reveal", json={"open_on_host": False})
        assert r_rev.status_code == 200
        assert Path(r_rev.json()["path"]) == f_fav.resolve()
        assert client.post("/outputs/missing.png/reveal", json={"open_on_host": False}).status_code == 404
        r_dir = client.post("/library/open-outputs-dir", json={"open_on_host": False})
        assert r_dir.status_code == 200
        assert Path(r_dir.json()["path"]) == out.resolve()

        # exclude_favorites on items and timeline
        r_ex = client.get("/library/items?exclude_favorites=true").json()
        assert [it["filename"] for it in r_ex["items"]] == ["draft.png"]
        assert client.get("/library/timeline?exclude_favorites=true").json()["total"] == 1

        # Reject export into outputs directory itself
        assert (
            client.post(
                "/library/export",
                json={"destination_dir": str(out), "scope": "favorites"},
            ).status_code
            == 400
        )

        # Export favorites with meta sidecar
        e1 = client.post(
            "/library/export",
            json={
                "destination_dir": str(export_dir),
                "scope": "favorites",
                "include_meta": True,
                "conflict": "skip",
            },
        )
        assert e1.status_code == 200
        assert e1.json()["copied"] == 1
        assert (export_dir / "hero.png").is_file()
        assert (export_dir / "hero.png.meta.json").is_file()

        # Re-exporting same item with skip skips it; with rename creates hero_1.png
        e_skip = client.post(
            "/library/export",
            json={
                "destination_dir": str(export_dir),
                "scope": "items",
                "items": [{"filename": "hero.png", "subfolder": ""}],
                "conflict": "skip",
            },
        )
        assert e_skip.json()["copied"] == 0
        assert e_skip.json()["skipped"] == 1

        e_ren = client.post(
            "/library/export",
            json={
                "destination_dir": str(export_dir),
                "scope": "items",
                "items": [{"filename": "hero.png", "subfolder": ""}],
                "conflict": "rename",
            },
        )
        assert e_ren.json()["copied"] == 1
        assert (export_dir / "hero_1.png").is_file()

        # Collection scope export
        e_col = client.post(
            "/library/export",
            json={
                "destination_dir": str(export_dir),
                "scope": "collection",
                "collection_id": col_id,
            },
        )
        assert e_col.json()["copied"] == 1
        assert (export_dir / "draft.png").is_file()


def test_media_tech_metadata_duration_sort_and_outputs_enrichment(tmp_path: Path, monkeypatch):
    from PIL import Image
    from forgehub_backend.files import project_path_for

    monkeypatch.delenv("FORGEHUB_CLI_DATA_DIR", raising=False)
    monkeypatch.delenv("FORGEHUB_DATA_DIR", raising=False)
    monkeypatch.setenv("FORGEHUB_NO_WORKFLOW_SYNC", "1")
    monkeypatch.setenv("FORGEHUB_WILDCARD_DIRS", "")
    monkeypatch.setattr("forgehub_backend.main.start_wildcard_sync", lambda: None)
    monkeypatch.setattr("forgehub_backend.main.start_workflow_sync", lambda: None)
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "data_dir", tmp_path)

    out = tmp_path / "outputs"
    out.mkdir(parents=True)

    # Real PNG image (320x240)
    img_path = out / "frame.png"
    Image.new("RGB", (320, 240), color=(40, 80, 120)).save(img_path)

    # Two videos (>32 bytes) + .fhproj.json project sidecar for the longer clip
    short_vid = out / "short.mp4"
    long_vid = out / "long.mp4"
    short_vid.write_bytes(b"short-video-payload" * 4)
    long_vid.write_bytes(b"long-video-payload" * 4)
    project_path_for(long_vid).write_text("{}", encoding="utf-8")

    # Deterministic prober so duration_s, resolution, and audio flags are verified cleanly
    def fake_probe(path: Path, media_type: str):
        if media_type == "image":
            return {"duration_s": None, "width": 320, "height": 240, "has_audio": None}
        if path.name == "short.mp4":
            return {"duration_s": 2.4, "width": 720, "height": 1280, "has_audio": False}
        if path.name == "long.mp4":
            return {"duration_s": 9.8, "width": 1280, "height": 720, "has_audio": True}
        return {"duration_s": None, "width": None, "height": None, "has_audio": None}

    monkeypatch.setattr("forgehub_backend.job_store.probe_media_tech_info", fake_probe)

    with TestClient(app) as client:
        client.post("/library/reindex?force=true")

        desc_items = client.get("/library/items?sort=duration_desc").json()["items"]
        assert [it["filename"] for it in desc_items] == ["long.mp4", "short.mp4", "frame.png"]

        asc_items = client.get("/library/items?sort=duration_asc").json()["items"]
        assert [it["filename"] for it in asc_items] == ["short.mp4", "long.mp4", "frame.png"]

        by_name = {it["filename"]: it for it in desc_items}
        assert by_name["long.mp4"]["duration_s"] == 9.8
        assert by_name["long.mp4"]["width"] == 1280
        assert by_name["long.mp4"]["height"] == 720
        assert by_name["long.mp4"]["has_audio"] is True
        assert by_name["long.mp4"]["has_editor_project"] is True

        assert by_name["short.mp4"]["duration_s"] == 2.4
        assert by_name["short.mp4"]["has_audio"] is False
        assert by_name["short.mp4"]["has_editor_project"] is False

        assert by_name["frame.png"]["duration_s"] is None
        assert by_name["frame.png"]["width"] == 320
        assert by_name["frame.png"]["height"] == 240

        # /outputs endpoint also serves enriched duration/resolution/project fields
        outs = {it["filename"]: it for it in client.get("/outputs").json()["outputs"]}
        assert outs["long.mp4"]["duration_s"] == 9.8
        assert outs["long.mp4"]["has_audio"] is True
        assert outs["long.mp4"]["has_editor_project"] is True
        assert outs["short.mp4"]["duration_s"] == 2.4
        assert outs["frame.png"]["width"] == 320

        # Clear probed_mtime on one item and verify backfill_media_probes updates it
        store = app.state.backend.store
        with store._lock:
            conn = store._connect()
            conn.execute("UPDATE media_items SET duration_s = NULL, probed_mtime = NULL WHERE filename = 'short.mp4'")
            conn.commit()
            conn.close()
        updated = store.backfill_media_probes()
        assert updated == 1
        refreshed = {it["filename"]: it for it in client.get("/library/items").json()["items"]}
        assert refreshed["short.mp4"]["duration_s"] == 2.4
