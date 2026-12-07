import subprocess
import time
from pathlib import Path

from fastapi.testclient import TestClient

from forgehub_backend.config import SETTINGS
from forgehub_backend.files import _ffmpeg_bin
from forgehub_backend.main import app
from forgehub_backend.video_editor import probe_video


def _make_sample_video(
    path: Path,
    *,
    width: int = 320,
    height: int = 240,
    fps: int = 24,
    duration_s: float = 2.0,
    with_audio: bool = True,
) -> None:
    ff = _ffmpeg_bin()
    cmd = [
        ff,
        "-y",
        "-f",
        "lavfi",
        "-i",
        f"testsrc2=size={width}x{height}:rate={fps}:duration={duration_s}",
    ]
    if with_audio:
        cmd.extend(["-f", "lavfi", "-i", f"sine=frequency=440:sample_rate=44100:duration={duration_s}"])
    cmd.extend(["-c:v", "libx264", "-pix_fmt", "yuv420p"])
    if with_audio:
        cmd.extend(["-c:a", "aac", "-shortest"])
    else:
        cmd.append("-an")
    cmd.append(str(path))
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    assert proc.returncode == 0, f"ffmpeg sample generation failed: {proc.stderr}"


def _wait_render(client: TestClient, render_id: str, timeout_s: float = 60.0) -> dict:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        resp = client.get(f"/video-editor/jobs/{render_id}")
        assert resp.status_code == 200
        data = resp.json()
        if data["status"] in ("success", "error", "cancelled"):
            return data
        time.sleep(0.1)
    raise AssertionError(f"Render {render_id} timed out")


def test_probe_video_and_ffmpeg_fallback(tmp_path: Path, monkeypatch):
    sample = tmp_path / "clip.mp4"
    _make_sample_video(sample, width=320, height=240, fps=24, duration_s=1.5, with_audio=True)

    info_default = probe_video(sample, filename="clip.mp4", subfolder="")
    assert info_default["error"] is None
    assert info_default["width"] == 320
    assert info_default["height"] == 240
    assert 1.3 <= info_default["duration_s"] <= 1.7
    assert info_default["has_audio"] is True

    # Force ffmpeg -i fallback (as happens in portable builds without ffprobe)
    monkeypatch.setattr("forgehub_backend.video_editor._ffprobe_bin", lambda: "__nonexistent_ffprobe__")
    info_fallback = probe_video(sample, filename="clip.mp4", subfolder="")
    assert info_fallback["error"] is None
    assert info_fallback["width"] == 320
    assert info_fallback["height"] == 240
    assert 1.3 <= info_fallback["duration_s"] <= 1.7
    assert info_fallback["has_audio"] is True


def test_outputs_streaming_range_and_download(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    sub_dir = tmp_path / "outputs" / "edited"
    sub_dir.mkdir(parents=True)
    clip = sub_dir / "range_test.mp4"
    _make_sample_video(clip, duration_s=1.0, with_audio=False)
    size = clip.stat().st_size

    with TestClient(app) as client:
        full_resp = client.get("/outputs/range_test.mp4?subfolder=edited")
        assert full_resp.status_code == 200
        assert len(full_resp.content) == size

        range_resp = client.get(
            "/outputs/range_test.mp4?subfolder=edited",
            headers={"Range": "bytes=0-127"},
        )
        assert range_resp.status_code == 206
        assert len(range_resp.content) == 128
        assert range_resp.headers["content-range"].startswith("bytes 0-127/")

        dl_resp = client.get("/outputs/range_test.mp4?subfolder=edited&download=true")
        assert dl_resp.status_code == 200
        assert "attachment" in dl_resp.headers.get("content-disposition", "")


def test_video_editor_trim_save_subfolder_library_and_export(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    outputs = tmp_path / "outputs"
    outputs.mkdir()
    src = outputs / "source_a.mp4"
    _make_sample_video(src, width=320, height=240, fps=24, duration_s=3.0, with_audio=True)

    export_dest = tmp_path / "external_export"

    with TestClient(app) as client:
        probe_resp = client.post(
            "/video-editor/probe",
            json={"items": [{"filename": "source_a.mp4", "subfolder": ""}]},
        )
        assert probe_resp.status_code == 200
        probed = probe_resp.json()["items"][0]
        assert probed["width"] == 320
        assert probed["error"] is None

        render_resp = client.post(
            "/video-editor/render",
            json={
                "segments": [
                    {"filename": "source_a.mp4", "subfolder": "", "start_s": 0.5, "end_s": 1.8}
                ],
                "output_filename": "trimmed_clip",
                "save_to_outputs": True,
                "subfolder": "edited",
                "mode": "reencode",
                "format": "mp4",
                "quality": "balanced",
                "resolution": "auto",
                "include_audio": True,
            },
        )
        assert render_resp.status_code == 200
        render_id = render_resp.json()["render_id"]
        done = _wait_render(client, render_id)
        assert done["status"] == "success", f"Render error: {done.get('error')}"
        assert done["subfolder"] == "edited"
        assert done["output_filename"] == "trimmed_clip.mp4"
        assert done["output"] is not None

        saved_path = outputs / "edited" / "trimmed_clip.mp4"
        proj_path = outputs / "edited" / "trimmed_clip.fhproj.json"
        assert saved_path.is_file()
        assert proj_path.is_file()
        assert done["project_filename"] == "trimmed_clip.fhproj.json"
        out_info = probe_video(saved_path)
        assert 1.1 <= out_info["duration_s"] <= 1.5

        # Verify .fhproj.json is excluded from gallery/library listings
        raw_out_resp = client.get("/outputs")
        assert raw_out_resp.status_code == 200
        assert all(not o["filename"].endswith(".fhproj.json") for o in raw_out_resp.json()["outputs"])

        # Verify viewable via Outputs library, facets, job lookup, and Export tool
        lib_resp = client.get("/library/items?kind=video")
        assert lib_resp.status_code == 200
        lib_items = lib_resp.json()["items"]
        assert all(not it["filename"].endswith(".fhproj.json") for it in lib_items)
        edited_entry = next(
            (it for it in lib_items if it["filename"] == "trimmed_clip.mp4" and it["subfolder"] == "edited"),
            None,
        )
        assert edited_entry is not None
        assert edited_entry["workflow_id"] == "video-editor"
        assert edited_entry["workflow_name"] == "Video Editor"

        facets_resp = client.get("/library/facets")
        assert facets_resp.status_code == 200
        facets = facets_resp.json()
        assert any(sf["subfolder"] == "edited" for sf in facets["subfolders"])
        assert any(wf["workflow_name"] == "Video Editor" for wf in facets["workflows"])

        job_resp = client.get("/outputs/trimmed_clip.mp4/job?subfolder=edited")
        assert job_resp.status_code == 200
        assert job_resp.json()["job"]["workflow_name"] == "Video Editor"
        assert job_resp.json()["has_editor_project"] is True
        assert job_resp.json()["project_filename"] == "trimmed_clip.fhproj.json"

        export_resp = client.post(
            "/library/export",
            json={
                "destination_dir": str(export_dest),
                "scope": "items",
                "items": [{"filename": "trimmed_clip.mp4", "subfolder": "edited"}],
                "include_meta": True,
                "conflict": "skip",
            },
        )
        assert export_resp.status_code == 200
        assert export_resp.json()["copied"] == 1
        assert (export_dest / "trimmed_clip.mp4").is_file()
        assert (export_dest / "trimmed_clip.mp4.meta.json").is_file()
        assert (export_dest / "trimmed_clip.fhproj.json").is_file()


def test_video_editor_heterogeneous_join_and_download_only(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    outputs = tmp_path / "outputs"
    outputs.mkdir()
    clip1 = outputs / "clip1.mp4"
    clip2 = outputs / "clip2.mp4"
    _make_sample_video(clip1, width=320, height=240, fps=24, duration_s=1.5, with_audio=True)
    _make_sample_video(clip2, width=480, height=270, fps=30, duration_s=1.5, with_audio=False)

    with TestClient(app) as client:
        # Request copy mode on incompatible clips + download-only (not saved to outputs)
        render_resp = client.post(
            "/video-editor/render",
            json={
                "segments": [
                    {"filename": "clip1.mp4", "subfolder": "", "start_s": 0.2, "end_s": 1.2},
                    {"filename": "clip2.mp4", "subfolder": "", "start_s": 0.0, "end_s": 1.0},
                ],
                "output_filename": "joined_dl_only",
                "save_to_outputs": False,
                "mode": "copy",
                "format": "mp4",
                "resolution": "auto",
                "fit_mode": "contain",
                "include_audio": True,
            },
        )
        assert render_resp.status_code == 200
        done = _wait_render(client, render_resp.json()["render_id"])
        assert done["status"] == "success", f"Render error: {done.get('error')}"
        assert done["notice"] is not None  # fell back to normalized reencode
        assert done["output"] is None
        assert done["download_url"] == f"/video-editor/jobs/{done['render_id']}/download"
        assert done["project_download_url"] == f"/video-editor/jobs/{done['render_id']}/project"
        assert not (outputs / "joined_dl_only.mp4").exists()

        proj_dl_resp = client.get(done["project_download_url"])
        assert proj_dl_resp.status_code == 200
        proj_json = proj_dl_resp.json()
        assert proj_json["schema_version"] == 1
        assert len(proj_json["segments"]) == 2

        dl_resp = client.get(done["download_url"])
        assert dl_resp.status_code == 200
        assert len(dl_resp.content) > 0

        downloaded_path = tmp_path / "dl_check.mp4"
        downloaded_path.write_bytes(dl_resp.content)
        joined_info = probe_video(downloaded_path)
        assert joined_info["width"] == 480
        assert joined_info["height"] == 270
        assert joined_info["has_audio"] is True
        assert 1.7 <= joined_info["duration_s"] <= 2.3


def test_video_editor_rejects_traversal(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    (tmp_path / "outputs").mkdir()
    secret = tmp_path / "secret.mp4"
    secret.write_bytes(b"notavideo")

    with TestClient(app) as client:
        probe_resp = client.post(
            "/video-editor/probe",
            json={"items": [{"filename": "../secret.mp4", "subfolder": ""}]},
        )
        assert probe_resp.status_code == 200
        assert probe_resp.json()["items"][0]["error"] is not None

        render_resp = client.post(
            "/video-editor/render",
            json={
                "segments": [{"filename": "../secret.mp4", "subfolder": "", "start_s": 0, "end_s": 1}],
                "subfolder": "../escape",
            },
        )
        assert render_resp.status_code in (400, 404)


def test_video_editor_project_sidecar_lifecycle_and_restore(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    outputs = tmp_path / "outputs"
    outputs.mkdir()
    src = outputs / "src_life.mp4"
    _make_sample_video(src, width=320, height=240, fps=24, duration_s=2.5, with_audio=True)

    with TestClient(app) as client:
        render_resp = client.post(
            "/video-editor/render",
            json={
                "segments": [{"filename": "src_life.mp4", "subfolder": "", "start_s": 0.2, "end_s": 1.6}],
                "output_filename": "proj_video",
                "save_to_outputs": True,
                "subfolder": "edited",
                "project": {
                    "project_name": "My Cut Project",
                    "sources": [{"filename": "src_life.mp4", "subfolder": ""}],
                    "trim_drafts": {"/src_life.mp4": {"in_s": 0.2, "out_s": 1.6, "mute": False}},
                    "segments": [{"filename": "src_life.mp4", "subfolder": "", "start_s": 0.2, "end_s": 1.6}],
                },
            },
        )
        assert render_resp.status_code == 200
        done = _wait_render(client, render_resp.json()["render_id"])
        assert done["status"] == "success"

        # List projects & load from output
        list_resp = client.get("/video-editor/projects")
        assert list_resp.status_code == 200
        out_projs = list_resp.json()["output_projects"]
        assert len(out_projs) == 1
        assert out_projs[0]["name"] == "My Cut Project"
        assert out_projs[0]["project_filename"] == "proj_video.fhproj.json"

        load_resp = client.get("/video-editor/projects/from-output?filename=proj_video.mp4&subfolder=edited")
        assert load_resp.status_code == 200
        loaded = load_resp.json()
        assert loaded["source_kind"] == "output_file"
        assert loaded["missing_files"] == []
        assert len(loaded["resolved_sources"]) == 1
        assert loaded["project"]["segments"][0]["start_s"] == 0.2

        dl_proj_resp = client.get(
            "/video-editor/projects/from-output/download?filename=proj_video.mp4&subfolder=edited"
        )
        assert dl_proj_resp.status_code == 200
        assert dl_proj_resp.json()["project_name"] == "My Cut Project"

        # Rename output renames .fhproj.json sidecar too
        ren_resp = client.post(
            "/outputs/proj_video.mp4/rename?subfolder=edited",
            json={"new_name": "renamed_proj"},
        )
        assert ren_resp.status_code == 200
        assert not (outputs / "edited" / "proj_video.fhproj.json").exists()
        assert (outputs / "edited" / "renamed_proj.fhproj.json").is_file()

        # Delete output deletes .fhproj.json sidecar too
        del_resp = client.delete("/outputs/renamed_proj.mp4?subfolder=edited")
        assert del_resp.status_code == 200
        assert not (outputs / "edited" / "renamed_proj.fhproj.json").exists()


def test_video_editor_sqlite_drafts_autosave_and_import_missing(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    outputs = tmp_path / "outputs"
    outputs.mkdir()
    c1 = outputs / "c1.mp4"
    c2 = outputs / "c2.mp4"
    _make_sample_video(c1, duration_s=2.0, with_audio=True)
    _make_sample_video(c2, duration_s=2.0, with_audio=True)

    proj_payload = {
        "project_name": "Draft One",
        "sources": [
            {"filename": "c1.mp4", "subfolder": ""},
            {"filename": "c2.mp4", "subfolder": ""},
        ],
        "trim_drafts": {"/c1.mp4": {"in_s": 0.1, "out_s": 1.2, "mute": False}},
        "segments": [
            {"filename": "c1.mp4", "subfolder": "", "start_s": 0.1, "end_s": 1.2, "mute": False},
            {"filename": "c2.mp4", "subfolder": "", "start_s": 0.0, "end_s": 1.5, "mute": True},
        ],
    }

    with TestClient(app) as client:
        # Autosave put / list / clear
        auto_resp = client.put("/video-editor/autosave", json=proj_payload)
        assert auto_resp.status_code == 200
        assert auto_resp.json()["source_kind"] == "autosave"

        save_resp = client.post(
            "/video-editor/projects",
            json={"name": "Draft One", "project": proj_payload},
        )
        assert save_resp.status_code == 200
        draft_id = save_resp.json()["project_id"]

        listed = client.get("/video-editor/projects").json()
        assert listed["autosave"] is not None
        assert len(listed["drafts"]) == 1
        assert listed["drafts"][0]["name"] == "Draft One"

        # Delete one source clip and verify missing_files detection on load & manual import
        c2.unlink()

        load_draft = client.get(f"/video-editor/projects/{draft_id}")
        assert load_draft.status_code == 200
        ld = load_draft.json()
        assert len(ld["resolved_sources"]) == 1
        assert ld["resolved_sources"][0]["filename"] == "c1.mp4"
        assert len(ld["missing_files"]) == 1
        assert ld["missing_files"][0]["filename"] == "c2.mp4"
        assert len(ld["project"]["segments"]) == 1

        imp_resp = client.post("/video-editor/projects/import", json={"project": proj_payload})
        assert imp_resp.status_code == 200
        assert imp_resp.json()["source_kind"] == "imported"
        assert len(imp_resp.json()["missing_files"]) == 1

        # Clear autosave & delete draft
        assert client.delete("/video-editor/autosave").status_code == 200
        assert client.delete(f"/video-editor/projects/{draft_id}").status_code == 200
        listed_after = client.get("/video-editor/projects").json()
        assert listed_after["autosave"] is None
        assert listed_after["drafts"] == []


def test_video_editor_speed_and_atempo_chaining(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    outputs = tmp_path / "outputs"
    outputs.mkdir()
    src = outputs / "spd_src.mp4"
    _make_sample_video(src, width=320, height=240, fps=24, duration_s=2.0, with_audio=True)

    with TestClient(app) as client:
        # 1.0s raw @ 2.0x -> ~0.5s; 1.0s raw @ 0.25x (2x chained atempo=0.5) -> ~4.0s => total ~4.5s
        r = client.post(
            "/video-editor/render",
            json={
                "segments": [
                    {"filename": "spd_src.mp4", "subfolder": "", "start_s": 0.2, "end_s": 1.2, "speed": 2.0},
                    {"filename": "spd_src.mp4", "subfolder": "", "start_s": 0.5, "end_s": 1.5, "speed": 0.25},
                ],
                "output_filename": "speed_out",
                "save_to_outputs": True,
                "subfolder": "edited",
                "include_audio": True,
            },
        )
        assert r.status_code == 200
        done = _wait_render(client, r.json()["render_id"])
        assert done["status"] == "success", f"Speed render error: {done.get('error')}"
        assert 4.2 <= done["total_duration_s"] <= 4.8
        out_info = probe_video(outputs / "edited" / done["output_filename"])
        assert out_info["error"] is None
        assert out_info["has_audio"] is True
        assert 4.1 <= out_info["duration_s"] <= 4.9


def test_video_editor_reverse_boomerang_and_guard(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    outputs = tmp_path / "outputs"
    outputs.mkdir()
    src = outputs / "rev_src.mp4"
    _make_sample_video(src, width=320, height=240, fps=24, duration_s=2.0, with_audio=True)

    with TestClient(app) as client:
        # Segment 1: reverse (1.0s -> 1.0s), Segment 2: boomerang (0.8s -> 1.6s) => total ~2.6s
        r = client.post(
            "/video-editor/render",
            json={
                "segments": [
                    {
                        "filename": "rev_src.mp4",
                        "subfolder": "",
                        "start_s": 0.3,
                        "end_s": 1.3,
                        "direction": "reverse",
                    },
                    {
                        "filename": "rev_src.mp4",
                        "subfolder": "",
                        "start_s": 0.2,
                        "end_s": 1.0,
                        "direction": "boomerang",
                    },
                ],
                "output_filename": "rev_boom_out",
                "save_to_outputs": True,
                "subfolder": "edited",
                "include_audio": True,
            },
        )
        assert r.status_code == 200
        done = _wait_render(client, r.json()["render_id"])
        assert done["status"] == "success", f"Reverse/boomerang render error: {done.get('error')}"
        assert 2.4 <= done["total_duration_s"] <= 2.8
        out_info = probe_video(outputs / "edited" / done["output_filename"])
        assert out_info["error"] is None
        assert out_info["has_audio"] is True
        assert 2.2 <= out_info["duration_s"] <= 3.0

        # Guard rejects reverse/boomerang over limit
        monkeypatch.setattr("forgehub_backend.video_editor._MAX_REVERSE_RAW_DURATION_S", 1.2)
        bad = client.post(
            "/video-editor/render",
            json={
                "segments": [
                    {
                        "filename": "rev_src.mp4",
                        "subfolder": "",
                        "start_s": 0.0,
                        "end_s": 1.8,
                        "direction": "boomerang",
                    }
                ],
                "output_filename": "too_long_rev",
                "save_to_outputs": False,
            },
        )
        assert bad.status_code == 400


def test_video_editor_volume_fades_and_copy_fallback(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    outputs = tmp_path / "outputs"
    outputs.mkdir()
    src = outputs / "fade_src.mp4"
    _make_sample_video(src, width=320, height=240, fps=24, duration_s=2.0, with_audio=True)

    with TestClient(app) as client:
        r = client.post(
            "/video-editor/render",
            json={
                "segments": [
                    {
                        "filename": "fade_src.mp4",
                        "subfolder": "",
                        "start_s": 0.0,
                        "end_s": 1.8,
                        "volume": 1.5,
                        "fade_in_s": 0.3,
                        "fade_out_s": 0.4,
                    }
                ],
                "output_filename": "fade_out",
                "save_to_outputs": True,
                "subfolder": "edited",
                "mode": "copy",
                "include_audio": True,
            },
        )
        assert r.status_code == 200
        done = _wait_render(client, r.json()["render_id"])
        assert done["status"] == "success", f"Fade render error: {done.get('error')}"
        assert done["notice"] is not None  # forced normalized reencode
        out_info = probe_video(outputs / "edited" / done["output_filename"])
        assert out_info["error"] is None
        assert out_info["has_audio"] is True
        assert 1.55 <= out_info["duration_s"] <= 2.05


def test_video_editor_transitions_mixed_with_hard_cut(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    outputs = tmp_path / "outputs"
    outputs.mkdir()
    c1 = outputs / "tr_1.mp4"
    c2 = outputs / "tr_2.mp4"
    c3 = outputs / "tr_3.mp4"
    _make_sample_video(c1, width=320, height=240, fps=24, duration_s=1.8, with_audio=True)
    _make_sample_video(c2, width=480, height=270, fps=30, duration_s=1.8, with_audio=False)
    _make_sample_video(c3, width=320, height=240, fps=24, duration_s=1.8, with_audio=True)

    with TestClient(app) as client:
        # Case 1: fade (0.4s) + hard cut ("none")
        # 1.5 + 1.5 + 1.5 - 0.4 = 4.1s
        r1 = client.post(
            "/video-editor/render",
            json={
                "segments": [
                    {
                        "filename": "tr_1.mp4",
                        "subfolder": "",
                        "start_s": 0.0,
                        "end_s": 1.5,
                        "transition_out": {"type": "fade", "duration_s": 0.4},
                    },
                    {
                        "filename": "tr_2.mp4",
                        "subfolder": "",
                        "start_s": 0.0,
                        "end_s": 1.5,
                        "transition_out": {"type": "none", "duration_s": 0.5},
                    },
                    {
                        "filename": "tr_3.mp4",
                        "subfolder": "",
                        "start_s": 0.0,
                        "end_s": 1.5,
                    },
                ],
                "output_filename": "tr_mixed",
                "save_to_outputs": True,
                "subfolder": "edited",
                "include_audio": True,
            },
        )
        assert r1.status_code == 200
        d1 = _wait_render(client, r1.json()["render_id"])
        assert d1["status"] == "success", f"Mixed transition error: {d1.get('error')}"
        assert 4.0 <= d1["total_duration_s"] <= 4.2
        info1 = probe_video(outputs / "edited" / d1["output_filename"])
        assert info1["error"] is None
        assert info1["has_audio"] is True
        assert 3.85 <= info1["duration_s"] <= 4.35

        # Case 2: fade (0.4s) + wipeleft (0.4s) -> 1.5 * 3 - 0.8 = 3.7s
        r2 = client.post(
            "/video-editor/render",
            json={
                "segments": [
                    {
                        "filename": "tr_1.mp4",
                        "subfolder": "",
                        "start_s": 0.0,
                        "end_s": 1.5,
                        "transition_out": {"type": "fade", "duration_s": 0.4},
                    },
                    {
                        "filename": "tr_2.mp4",
                        "subfolder": "",
                        "start_s": 0.0,
                        "end_s": 1.5,
                        "transition_out": {"type": "wipeleft", "duration_s": 0.4},
                    },
                    {
                        "filename": "tr_3.mp4",
                        "subfolder": "",
                        "start_s": 0.0,
                        "end_s": 1.5,
                    },
                ],
                "output_filename": "tr_double",
                "save_to_outputs": True,
                "subfolder": "edited",
                "include_audio": True,
            },
        )
        assert r2.status_code == 200
        d2 = _wait_render(client, r2.json()["render_id"])
        assert d2["status"] == "success", f"Double transition error: {d2.get('error')}"
        assert 3.6 <= d2["total_duration_s"] <= 3.8
        info2 = probe_video(outputs / "edited" / d2["output_filename"])
        assert info2["error"] is None
        assert info2["has_audio"] is True
        assert 3.45 <= info2["duration_s"] <= 3.95


def test_video_editor_phase2a_project_roundtrip_and_phase1_compat(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    outputs = tmp_path / "outputs"
    outputs.mkdir()
    src = outputs / "rt_clip.mp4"
    _make_sample_video(src, width=320, height=240, fps=24, duration_s=2.0, with_audio=True)

    with TestClient(app) as client:
        # Phase 2A render -> sidecar .fhproj.json roundtrip
        r = client.post(
            "/video-editor/render",
            json={
                "segments": [
                    {
                        "filename": "rt_clip.mp4",
                        "subfolder": "",
                        "start_s": 0.2,
                        "end_s": 1.4,
                        "speed": 1.5,
                        "direction": "boomerang",
                        "volume": 1.25,
                        "fade_in_s": 0.2,
                        "fade_out_s": 0.3,
                        "transition_out": {"type": "fadeblack", "duration_s": 0.5},
                    },
                    {
                        "filename": "rt_clip.mp4",
                        "subfolder": "",
                        "start_s": 0.0,
                        "end_s": 1.0,
                        "speed": 0.75,
                        "direction": "reverse",
                        "volume": 0.5,
                    },
                ],
                "output_filename": "phase2a_proj",
                "save_to_outputs": True,
                "subfolder": "edited",
            },
        )
        assert r.status_code == 200
        done = _wait_render(client, r.json()["render_id"])
        assert done["status"] == "success", f"Roundtrip render error: {done.get('error')}"

        loaded = client.get(
            f"/video-editor/projects/from-output?filename={done['output_filename']}&subfolder=edited"
        )
        assert loaded.status_code == 200
        segs = loaded.json()["project"]["segments"]
        assert len(segs) == 2
        assert segs[0]["speed"] == 1.5
        assert segs[0]["direction"] == "boomerang"
        assert segs[0]["volume"] == 1.25
        assert segs[0]["fade_in_s"] == 0.2
        assert segs[0]["fade_out_s"] == 0.3
        assert segs[0]["transition_out"]["type"] == "fadeblack"
        assert segs[0]["transition_out"]["duration_s"] == 0.5
        assert segs[1]["speed"] == 0.75
        assert segs[1]["direction"] == "reverse"

        # Legacy Phase 1 JSON without Phase 2A keys still imports cleanly with neutral defaults
        legacy_proj = {
            "app": "forgehub",
            "type": "video_editor_project",
            "schema_version": 1,
            "project_name": "Legacy Phase 1",
            "sources": [{"filename": "rt_clip.mp4", "subfolder": ""}],
            "trim_drafts": {"/rt_clip.mp4": {"in_s": 0.0, "out_s": 1.0, "mute": False}},
            "segments": [{"filename": "rt_clip.mp4", "subfolder": "", "start_s": 0.0, "end_s": 1.0, "mute": False}],
        }
        imp = client.post("/video-editor/projects/import", json={"project": legacy_proj})
        assert imp.status_code == 200
        imp_seg = imp.json()["project"]["segments"][0]
        assert imp_seg["speed"] == 1.0
        assert imp_seg["direction"] == "normal"
        assert imp_seg["volume"] == 1.0
        assert imp_seg["fade_in_s"] == 0.0
        assert imp_seg["fade_out_s"] == 0.0
        assert imp_seg["transition_out"] is None


def test_video_editor_filmstrip_generation_cache_and_traversal(tmp_path: Path, monkeypatch):
    import io
    from PIL import Image

    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    outputs = tmp_path / "outputs"
    outputs.mkdir()
    src = outputs / "strip_clip.mp4"
    _make_sample_video(src, width=320, height=240, fps=24, duration_s=2.0, with_audio=False)

    with TestClient(app) as client:
        r1 = client.get("/video-editor/filmstrip?filename=strip_clip.mp4&frames=6")
        assert r1.status_code == 200
        assert r1.headers["content-type"].startswith("image/jpeg")
        with Image.open(io.BytesIO(r1.content)) as im:
            assert im.size == (6 * 160, 90)

        cache_files = list((tmp_path / "thumbs" / "filmstrips").glob("fs_*.jpg"))
        assert len(cache_files) == 1
        first_mtime_ns = cache_files[0].stat().st_mtime_ns

        # Second call hits cached sprite without regenerating
        r2 = client.get("/video-editor/filmstrip?filename=strip_clip.mp4&frames=6")
        assert r2.status_code == 200
        assert cache_files[0].stat().st_mtime_ns == first_mtime_ns

        # Path traversal blocked
        bad = client.get("/video-editor/filmstrip?filename=../secret.mp4&frames=6")
        assert bad.status_code in (400, 404)


def test_video_editor_extract_frame_save_to_frames_and_curation_library(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    outputs = tmp_path / "outputs"
    outputs.mkdir()
    src = outputs / "cap_clip.mp4"
    _make_sample_video(src, width=480, height=270, fps=24, duration_s=2.0, with_audio=False)

    with TestClient(app) as client:
        resp = client.post(
            "/video-editor/extract-frame",
            json={
                "filename": "cap_clip.mp4",
                "subfolder": "",
                "time_s": 1.15,
                "save_to_outputs": True,
                "output_subfolder": "frames",
            },
        )
        assert resp.status_code == 200, f"Extract frame error: {resp.text}"
        data = resp.json()
        assert data["save_to_outputs"] is True
        assert data["subfolder"] == "frames"
        assert data["filename"].endswith(".png")
        assert data["width"] == 480
        assert data["height"] == 270
        assert data["output"] is not None
        assert data["output"]["media_type"] == "image"

        saved_png = outputs / "frames" / data["filename"]
        assert saved_png.is_file()
        assert saved_png.read_bytes().startswith(b"\x89PNG\r\n\x1a\n")

        # Verify embedded forgehub metadata
        from forgehub_backend.files import read_output_meta

        meta = read_output_meta(saved_png)
        assert meta is not None
        assert meta["workflow"] == "video-editor-frame"
        assert meta["parameters"]["source_filename"] == "cap_clip.mp4"

        # Immediately available in Media Curation library + subfolders facet
        lib_resp = client.get("/library/items?kind=image&subfolder=frames")
        assert lib_resp.status_code == 200
        items = lib_resp.json()["items"]
        match = next((it for it in items if it["filename"] == data["filename"]), None)
        assert match is not None
        assert match["subfolder"] == "frames"
        assert match["width"] == 480
        assert match["height"] == 270
        assert match["workflow_name"] == "Video Editor Frame"

        facets_resp = client.get("/library/facets")
        assert facets_resp.status_code == 200
        assert any(sf["subfolder"] == "frames" for sf in facets_resp.json()["subfolders"])


def test_video_editor_extract_frame_last_frame_eof_and_temp_download(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    outputs = tmp_path / "outputs"
    outputs.mkdir()
    src = outputs / "eof_clip.mp4"
    _make_sample_video(src, width=320, height=240, fps=24, duration_s=1.5, with_audio=False)

    with TestClient(app) as client:
        # Exact EOF time_s should trigger EOF seek fallback and still extract a valid PNG
        resp = client.post(
            "/video-editor/extract-frame",
            json={
                "filename": "eof_clip.mp4",
                "subfolder": "",
                "time_s": 1.5,
                "save_to_outputs": False,
            },
        )
        assert resp.status_code == 200, f"Temp frame error: {resp.text}"
        data = resp.json()
        assert data["save_to_outputs"] is False
        assert data["output"] is None
        assert data["width"] == 320
        assert data["height"] == 240
        assert not (outputs / "frames" / data["filename"]).exists()

        img_resp = client.get(data["url"])
        assert img_resp.status_code == 200
        assert img_resp.headers["content-type"].startswith("image/png")
        assert img_resp.content.startswith(b"\x89PNG\r\n\x1a\n")

        dl_resp = client.get(data["download_url"])
        assert dl_resp.status_code == 200
        assert "attachment" in dl_resp.headers.get("content-disposition", "")
        assert dl_resp.content == img_resp.content
