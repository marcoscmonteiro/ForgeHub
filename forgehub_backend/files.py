"""File handling for uploads and output retrieval."""

import base64
import hashlib
import hmac
import io
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import threading
import urllib.parse
import urllib.request
import uuid
import zlib
from collections.abc import Callable
from pathlib import Path

from PIL import Image

from forgehub_backend.config import SETTINGS

_STORE_LOCK = threading.Lock()
_STREAM_CHUNK_BYTES = 256 * 1024  # 256 KB chunks keep RAM low and cancellation responsive


class DownloadCancelledError(Exception):
    """Raised when an in-flight output download is cancelled by the user."""


def _safe_filename(name: str) -> str:
    base = re.sub(r"[^a-zA-Z0-9_\.\-]", "_", name)
    return base.strip("_") or "file"


def save_uploaded_image(data: str, original_name: str = "upload.png") -> str:
    """Save a base64-encoded image to ComfyUI input folder and return filename."""
    if data.startswith("data:"):
        data = data.split(",", 1)[1]
    image_bytes = base64.b64decode(data)
    image = Image.open(io.BytesIO(image_bytes))
    if image.mode in ("RGBA", "P"):
        image = image.convert("RGB")
    elif image.mode != "RGB":
        image = image.convert("RGB")

    max_size = SETTINGS.max_image_pixels
    if max(image.width, image.height) > max_size:
        ratio = max_size / max(image.width, image.height)
        new_size = (int(image.width * ratio), int(image.height * ratio))
        image = image.resize(new_size, Image.Resampling.LANCZOS)

    filename = f"forgehub_{uuid.uuid4().hex[:12]}_{_safe_filename(original_name)}"
    if not filename.lower().endswith((".jpg", ".jpeg")):
        filename = f"{filename.rsplit('.', 1)[0]}.jpg"

    target_dir = _output_base("input")
    target_dir.mkdir(parents=True, exist_ok=True)
    image.save(target_dir / filename, "JPEG", quality=85)
    return filename


def _output_base(type_: str) -> Path:
    return (SETTINGS.storage_dir / ("uploads" if type_ == "input" else "outputs")).resolve()


def _output_dir(subfolder: str = "") -> Path:
    base = (SETTINGS.storage_dir / "outputs").resolve()
    target_dir = (base / subfolder).resolve() if subfolder else base
    if target_dir != base and base not in target_dir.parents:
        raise ValueError(f"Subfolder escapes storage directory: {subfolder}")
    target_dir.mkdir(parents=True, exist_ok=True)
    return target_dir


def _new_temp_output(target_dir: Path, filename: str) -> Path:
    safe = _safe_filename(filename)
    return target_dir / f".tmp_{uuid.uuid4().hex[:12]}_{safe}"


def _commit_temp_file(tmp_path: Path, target_dir: Path, filename: str) -> Path:
    """Atomically promote a completed temp file to a unique destination name."""
    base = _safe_filename(filename)
    resolved_dir = target_dir.resolve()
    stem = Path(base).stem
    suffix = Path(base).suffix
    with _STORE_LOCK:
        counter = 0
        while True:
            name = base if counter == 0 else f"{stem}_{counter}{suffix}"
            candidate = (resolved_dir / name).resolve()
            if resolved_dir not in candidate.parents and candidate != resolved_dir:
                raise ValueError(f"Path escapes storage directory: {filename}")
            if not candidate.exists():
                try:
                    os.link(tmp_path, candidate)
                    tmp_path.unlink(missing_ok=True)
                    return candidate
                except FileExistsError:
                    counter += 1
                    continue
                except OSError:
                    os.replace(tmp_path, candidate)
                    return candidate
            counter += 1


def _finalize_temp_output(tmp_path: Path, target_dir: Path, filename: str, meta: dict | None = None) -> Path:
    """Optionally embed metadata while hidden, commit atomically, and write sidecar if needed."""
    payload: str | None = None
    embedded = False
    ext = Path(_safe_filename(filename)).suffix.lower()
    if meta is not None:
        payload = json.dumps(meta, ensure_ascii=False)
        try:
            if ext == ".png":
                embedded = _embed_png(tmp_path, payload)
            elif ext in _EMBEDDABLE_CONTAINER:
                embedded = _embed_container(tmp_path, payload)
        except Exception:
            embedded = False
    final_path = _commit_temp_file(tmp_path, target_dir, filename)
    if payload is not None and (not embedded or ext in _EMBEDDABLE_CONTAINER):
        try:
            (final_path.parent / f"{final_path.name}{_META_SUFFIX}").write_text(payload, encoding="utf-8")
        except Exception:
            pass
    return final_path


def cleanup_stale_temps() -> int:
    """Remove orphaned hidden temp files left behind by an interrupted download or remux."""
    base = SETTINGS.storage_dir / "outputs"
    if not base.is_dir():
        return 0
    removed = 0
    for p in base.rglob("*"):
        if not p.is_file():
            continue
        if p.name.startswith(".tmp_") or ".embed_tmp" in p.name:
            try:
                p.unlink()
                removed += 1
            except OSError:
                pass
    return removed


def prepare_temp_output(filename: str, subfolder: str = "") -> tuple[Path, Path]:
    """Create the output subfolder if needed and return (target_dir, hidden_tmp_path)."""
    target_dir = _output_dir(subfolder)
    return target_dir, _new_temp_output(target_dir, filename)


def finalize_output_file(
    tmp_path: Path,
    filename: str,
    subfolder: str = "",
    meta: dict | None = None,
) -> Path:
    """Embed metadata while hidden, commit atomically, and write sidecar if needed."""
    target_dir = _output_dir(subfolder)
    return _finalize_temp_output(tmp_path, target_dir, filename, meta=meta)


def _store_output(filename: str, data: bytes, subfolder: str = "", meta: dict | None = None) -> Path:
    target_dir = _output_dir(subfolder)
    tmp_path = _new_temp_output(target_dir, filename)
    try:
        tmp_path.write_bytes(data)
        return _finalize_temp_output(tmp_path, target_dir, filename, meta=meta)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise


def save_output_b64(filename: str, b64: str, subfolder: str = "", meta: dict | None = None) -> Path:
    """Decode a base64 payload from a serverless job and store it locally."""
    return _store_output(filename, base64.b64decode(b64), subfolder, meta=meta)


def _sigv4_request(url: str, access_id: str, secret: str, region: str) -> urllib.request.Request:
    """Build a SigV4-signed S3 GET request — RunPod's S3 API does not support presigned URLs."""
    import datetime
    u = urllib.parse.urlparse(url)
    host, path = u.netloc, u.path
    now = datetime.datetime.now(datetime.timezone.utc)
    amz_date, datestamp = now.strftime("%Y%m%dT%H%M%SZ"), now.strftime("%Y%m%d")
    payload_hash = hashlib.sha256(b"").hexdigest()
    headers = {"host": host, "x-amz-date": amz_date, "x-amz-content-sha256": payload_hash}
    signed = ";".join(sorted(headers))
    canon = f"GET\n{path}\n\n{''.join(f'{k}:{headers[k]}\n' for k in sorted(headers))}\n{signed}\n{payload_hash}"
    scope = f"{datestamp}/{region}/s3/aws4_request"
    sts = f"AWS4-HMAC-SHA256\n{amz_date}\n{scope}\n{hashlib.sha256(canon.encode()).hexdigest()}"
    def _hmac(k, m):
        return hmac.new(k, m.encode(), hashlib.sha256).digest()
    sk = _hmac(_hmac(_hmac(_hmac(("AWS4" + secret).encode(), datestamp), region), "s3"), "aws4_request")
    sig = hmac.new(sk, sts.encode(), hashlib.sha256).hexdigest()
    auth = f"AWS4-HMAC-SHA256 Credential={access_id}/{scope}, SignedHeaders={signed}, Signature={sig}"
    return urllib.request.Request(url.split("?")[0], headers={
        "Authorization": auth, "x-amz-date": amz_date,
        "x-amz-content-sha256": payload_hash, "User-Agent": "forgehub"})


def _sigv4_get(url: str, access_id: str, secret: str, region: str) -> bytes:
    """Signed S3 GET returning full bytes (kept for compatibility)."""
    req = _sigv4_request(url, access_id, secret, region)
    with urllib.request.urlopen(req, timeout=600) as resp:
        return resp.read()


def _stream_request_to_file(
    req: urllib.request.Request,
    dest_path: Path,
    *,
    cancel_event: threading.Event | None = None,
    on_progress: Callable[[int, int | None], None] | None = None,
) -> int:
    if cancel_event is not None and cancel_event.is_set():
        raise DownloadCancelledError("Download cancelled")
    downloaded = 0
    with urllib.request.urlopen(req, timeout=600) as resp:
        raw_len = resp.headers.get("Content-Length") if hasattr(resp, "headers") and resp.headers else None
        try:
            total = int(raw_len) if raw_len is not None else None
        except (TypeError, ValueError):
            total = None
        if on_progress is not None:
            on_progress(0, total)
        with open(dest_path, "wb") as f:
            while True:
                if cancel_event is not None and cancel_event.is_set():
                    raise DownloadCancelledError("Download cancelled")
                chunk = resp.read(_STREAM_CHUNK_BYTES)
                if not chunk:
                    break
                f.write(chunk)
                downloaded += len(chunk)
                if on_progress is not None:
                    on_progress(downloaded, total)
    return downloaded


def save_output_url(
    filename: str,
    url: str,
    *,
    subfolder: str = "",
    cancel_event: threading.Event | None = None,
    on_progress: Callable[[int, int | None], None] | None = None,
    meta: dict | None = None,
    headers: dict[str, str] | None = None,
) -> Path:
    """Stream an output URL (S3 offload or HTTP) to a hidden temp file, then commit atomically."""
    host = urllib.parse.urlparse(url).netloc
    s3_host = urllib.parse.urlparse(SETTINGS.runpod_s3_endpoint or "https://x").netloc
    if s3_host and host == s3_host and SETTINGS.runpod_s3_access_id:
        region = SETTINGS.runpod_s3_region or SETTINGS.runpod_s3_datacenter.lower() or "us-east-1"
        req = _sigv4_request(url, SETTINGS.runpod_s3_access_id, SETTINGS.runpod_s3_access_secret, region)
    else:
        req_headers = {"User-Agent": "forgehub", **(headers or {})}
        req = urllib.request.Request(url, headers=req_headers)

    target_dir = _output_dir(subfolder)
    tmp_path = _new_temp_output(target_dir, filename)
    try:
        _stream_request_to_file(req, tmp_path, cancel_event=cancel_event, on_progress=on_progress)
        if cancel_event is not None and cancel_event.is_set():
            raise DownloadCancelledError("Download cancelled")
        return _finalize_temp_output(tmp_path, target_dir, filename, meta=meta)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise


# --- Generation metadata embedded in output files -----------------------------
# The raw request parameters (prompt still containing __wildcards__), workflow
# id and the ShowText trace (expanded prompt, final QwenVL prompt) are embedded
# so the files themselves are the prompt history.

META_KEYWORD = "forgehub"
_EMBEDDABLE_CONTAINER = (".mp4", ".mov", ".webm", ".mkv", ".mp3", ".wav", ".flac", ".ogg", ".m4a")
_META_SUFFIX = ".meta.json"
PROJECT_SUFFIX = ".fhproj.json"


def is_sidecar_filename(name: str) -> bool:
    return name.endswith((_META_SUFFIX, PROJECT_SUFFIX))


def project_path_for(video_path: Path) -> Path:
    return video_path.parent / f"{video_path.stem}{PROJECT_SUFFIX}"


def find_project_path_for(video_path: Path) -> Path | None:
    stem_cand = project_path_for(video_path)
    if stem_cand.is_file():
        return stem_cand
    full_cand = video_path.parent / f"{video_path.name}{PROJECT_SUFFIX}"
    if full_cand.is_file():
        return full_cand
    return None


def _png_text_chunk(keyword: str, text: str) -> bytes:
    data = keyword.encode("latin-1") + b"\x00" + text.encode("utf-8")
    return struct.pack(">I", len(data)) + b"tEXt" + data + struct.pack(">I", zlib.crc32(b"tEXt" + data))


def _embed_png(path: Path, payload: str) -> bool:
    raw = path.read_bytes()
    if not raw.startswith(b"\x89PNG\r\n\x1a\n") or len(raw) < 12:
        return False
    # Insert the new tEXt chunk just before the trailing IEND (12 bytes).
    path.write_bytes(raw[:-12] + _png_text_chunk(META_KEYWORD, payload) + raw[-12:])
    return True


def _ffmpeg_bin() -> str:
    """Locate ffmpeg: PATH first (dev), then common install paths (Electron apps
    get a minimal PATH), then the imageio-ffmpeg bundled binary."""
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    for cand in ("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/usr/bin/ffmpeg"):
        if Path(cand).is_file():
            return cand
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return "ffmpeg"


def _embed_container(path: Path, payload: str) -> bool:
    stem = path.stem.lstrip(".") or "out"
    tmp = path.with_name(f".{stem}.{uuid.uuid4().hex[:8]}.embed_tmp{path.suffix}")
    # mp4/mov drop unknown metadata keys unless they go into the udta atom.
    mov_tags = ["-movflags", "use_metadata_tags"] if path.suffix.lower() in (".mp4", ".mov", ".m4a") else []
    try:
        r = subprocess.run(
            [_ffmpeg_bin(), "-y", "-i", str(path), "-map", "0", "-c", "copy",
             *mov_tags, "-metadata", f"{META_KEYWORD}={payload}", str(tmp)],
            capture_output=True, timeout=180,
        )
        if r.returncode != 0:
            tmp.unlink(missing_ok=True)
            return False
        tmp.replace(path)
        return True
    except Exception:
        tmp.unlink(missing_ok=True)
        return False


def _read_png_meta(path: Path) -> dict | None:
    try:
        data = path.read_bytes()
        if not data.startswith(b"\x89PNG\r\n\x1a\n"):
            return None
        off = 8
        while off + 8 <= len(data):
            length = struct.unpack(">I", data[off:off + 4])[0]
            ctype = data[off + 4:off + 8]
            if ctype == b"tEXt":
                body = data[off + 8:off + 8 + length]
                kw, _, val = body.partition(b"\x00")
                if kw.decode("latin-1", errors="replace") == META_KEYWORD:
                    return json.loads(val.decode("utf-8"))
            off += 12 + length
            if ctype == b"IEND":
                break
    except Exception:
        return None
    return None


def _ffprobe_bin() -> str:
    exe = shutil.which("ffprobe")
    if exe:
        return exe
    for cand in ("/opt/homebrew/bin/ffprobe", "/usr/local/bin/ffprobe", "/usr/bin/ffprobe"):
        if Path(cand).is_file():
            return cand
    ff = _ffmpeg_bin()
    sib = str(Path(ff).with_name("ffprobe"))
    return sib if Path(sib).is_file() else "ffprobe"


def probe_media_tech_info(path: Path, media_type: str) -> dict[str, Any]:
    """Extract duration_s, width, height, has_audio quickly from header / ffprobe / ffmpeg."""
    empty: dict[str, Any] = {"duration_s": None, "width": None, "height": None, "has_audio": None}
    try:
        if not path.is_file():
            return empty
    except OSError:
        return empty

    if media_type == "image":
        try:
            with Image.open(path) as img:
                w, h = img.size
            return {"duration_s": None, "width": int(w), "height": int(h), "has_audio": None}
        except Exception:
            return empty

    if media_type not in ("video", "audio"):
        return empty

    try:
        if path.stat().st_size < 32:
            return empty
    except OSError:
        return empty

    ffprobe_exe = _ffprobe_bin()
    if Path(ffprobe_exe).is_file() or shutil.which(ffprobe_exe):
        try:
            proc = subprocess.run(
                [
                    ffprobe_exe,
                    "-v",
                    "quiet",
                    "-print_format",
                    "json",
                    "-show_entries",
                    "format=duration:stream=codec_type,width,height,duration",
                    str(path),
                ],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=8,
            )
            if proc.returncode == 0 and proc.stdout:
                data = json.loads(proc.stdout)
                streams = data.get("streams") or []
                fmt = data.get("format") or {}
                v_stream = next(
                    (s for s in streams if isinstance(s, dict) and s.get("codec_type") == "video"),
                    None,
                )
                a_stream = next(
                    (s for s in streams if isinstance(s, dict) and s.get("codec_type") == "audio"),
                    None,
                )
                dur: float | None = None
                for cand in (
                    fmt.get("duration"),
                    v_stream.get("duration") if v_stream else None,
                    a_stream.get("duration") if a_stream else None,
                ):
                    if cand is not None:
                        try:
                            val = float(cand)
                            if val > 0:
                                dur = round(val, 3)
                                break
                        except (TypeError, ValueError):
                            pass
                w = int(v_stream["width"]) if (media_type == "video" and v_stream and v_stream.get("width")) else None
                h = int(v_stream["height"]) if (media_type == "video" and v_stream and v_stream.get("height")) else None
                return {
                    "duration_s": dur,
                    "width": w,
                    "height": h,
                    "has_audio": a_stream is not None,
                }
        except Exception:
            pass

    # Fallback via ffmpeg -i stderr (for portable builds without ffprobe)
    try:
        ff_exe = _ffmpeg_bin()
        proc = subprocess.run(
            [ff_exe, "-hide_banner", "-i", str(path)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=8,
        )
        text = (proc.stderr or "") + "\n" + (proc.stdout or "")
        if not text.strip():
            return empty
        dur: float | None = None
        dm = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", text)
        if dm:
            val = int(dm.group(1)) * 3600 + int(dm.group(2)) * 60 + float(dm.group(3))
            if val > 0:
                dur = round(val, 3)
        w: int | None = None
        h: int | None = None
        if media_type == "video":
            vm = re.search(r"Stream\s+#\d+:\d+.*?Video:\s*(.+)", text)
            if vm:
                dim_m = re.search(r"(?:^|,\s*)(\d{2,5})x(\d{2,5})(?:\s|,|$|\[)", vm.group(1))
                if dim_m:
                    w = int(dim_m.group(1))
                    h = int(dim_m.group(2))
        has_aud = bool(re.search(r"Stream\s+#\d+:\d+.*?Audio:", text))
        if dur is not None or w is not None or has_aud:
            return {"duration_s": dur, "width": w, "height": h, "has_audio": has_aud}
    except Exception:
        pass
    return empty


def _read_container_meta(path: Path) -> dict | None:
    try:
        r = subprocess.run(
            [_ffprobe_bin(), "-v", "quiet", "-show_entries", "format_tags",
             "-of", "json", str(path)],
            capture_output=True, timeout=15,
        )
        tags = json.loads(r.stdout).get("format", {}).get("tags", {})
        for key, val in tags.items():
            if key.lower() == META_KEYWORD:
                return json.loads(val)
    except Exception:
        return None
    return None


def write_output_meta(path: Path, meta: dict) -> None:
    """Embed generation metadata in the output file; sidecar as fallback."""
    payload = json.dumps(meta, ensure_ascii=False)
    ext = path.suffix.lower()
    ok = False
    try:
        if ext == ".png":
            ok = _embed_png(path, payload)
        elif ext in _EMBEDDABLE_CONTAINER:
            ok = _embed_container(path, payload)
    except Exception:
        ok = False
    if not ok or ext in _EMBEDDABLE_CONTAINER:
        (path.parent / f"{path.name}{_META_SUFFIX}").write_text(payload, encoding="utf-8")


def _read_comfy_prompt(path: Path) -> dict | None:
    """Extract the ComfyUI API-prompt JSON embedded by the save node."""
    try:
        data = path.read_bytes()
    except Exception:
        return None
    ext = path.suffix.lower()
    decoder = json.JSONDecoder()
    if ext in (".jpg", ".jpeg"):
        i = data.find(b"Prompt:{")
        if i < 0:
            return None
        try:
            obj, _ = decoder.raw_decode(data[i + 7:].decode("utf-8", "replace"))
            return obj
        except Exception:
            return None
    if ext == ".png":
        if not data.startswith(b"\x89PNG\r\n\x1a\n"):
            return None
        off = 8
        try:
            while off + 8 <= len(data):
                length = struct.unpack(">I", data[off:off + 4])[0]
                ctype = data[off + 4:off + 8]
                if ctype == b"tEXt":
                    body = data[off + 8:off + 8 + length]
                    kw, _, val = body.partition(b"\x00")
                    if kw.decode("latin-1", errors="replace") == "prompt":
                        obj, _ = decoder.raw_decode(val.decode("utf-8"))
                        return obj
                off += 12 + length
                if ctype == b"IEND":
                    break
        except Exception:
            return None
    return None


_PRESET_POSITIVE = {
    "Pony": "score_9, score_8_up, score_7_up",
    "Illustrious": "masterwork, masterpiece, best quality, detailed, high detail, very aesthetic",
}


def _expanded_prompt(prompt_json: dict) -> str:
    """The resolved text the sampler actually consumed (wildcards expanded
    plus the model-preset prefix WildcardProcessor adds at run time —
    populated_text stores only the expansion)."""
    texts = []
    for node in prompt_json.values():
        if not isinstance(node, dict):
            continue
        inputs = node.get("inputs") or {}
        val = inputs.get("populated_text")
        if not (isinstance(val, str) and val.strip()):
            continue
        prefix = _PRESET_POSITIVE.get(inputs.get("base_model") or "", "")
        val = val.lstrip()
        if prefix and not val.startswith(prefix):
            val = f"{prefix}, {val}"
        texts.append(val)
    return "\n\n".join(texts)


def read_output_meta(path: Path) -> dict | None:
    """Read embedded/sidecar metadata for an output file."""
    ext = path.suffix.lower()
    meta = None
    if ext == ".png":
        meta = _read_png_meta(path)
    elif ext in _EMBEDDABLE_CONTAINER:
        meta = _read_container_meta(path)
    if meta is None:
        sidecar = path.parent / f"{path.name}{_META_SUFFIX}"
        if sidecar.is_file():
            try:
                meta = json.loads(sidecar.read_text(encoding="utf-8"))
            except Exception:
                meta = None
    if ext in (".jpg", ".jpeg", ".png"):
        pj = _read_comfy_prompt(path)
        expanded = _expanded_prompt(pj) if pj else ""
        if expanded:
            meta = meta or {"app": "forgehub", "parameters": {}, "texts": {}}
            meta["prompt_expanded"] = expanded
    return meta


def save_uploaded_b64(data: str, original_name: str = "upload.png") -> str:
    """Store an upload under storage/uploads and return the filename."""
    if data.startswith("data:"):
        data = data.split(",", 1)[1]
    raw = base64.b64decode(data)
    filename = f"forgehub_{uuid.uuid4().hex[:12]}_{_safe_filename(original_name)}"
    target_dir = SETTINGS.storage_dir / "uploads"
    target_dir.mkdir(parents=True, exist_ok=True)
    (target_dir / filename).write_bytes(raw)
    return filename


def read_uploaded_b64(filename: str) -> str:
    """Return an upload from storage as base64 (to embed in a serverless job)."""
    path = (SETTINGS.storage_dir / "uploads" / _safe_filename(filename)).resolve()
    if not path.is_file():
        raise FileNotFoundError(f"Upload not found: {filename}")
    return base64.b64encode(path.read_bytes()).decode("ascii")


def read_uploaded_bytes(filename: str) -> tuple[bytes, str]:
    """Return raw bytes and safe filename for a stored upload."""
    safe = _safe_filename(filename)
    path = (SETTINGS.storage_dir / "uploads" / safe).resolve()
    if not path.is_file():
        raise FileNotFoundError(f"Upload not found: {filename}")
    return path.read_bytes(), safe


def output_path(filename: str, subfolder: str = "", type_: str = "output") -> Path:
    base = _output_base(type_)
    path = base
    if subfolder:
        path = path / subfolder
    path = (path / filename).resolve()
    if path != base and base not in path.parents:
        raise FileNotFoundError(f"Path escapes base directory: {filename}")
    return path


def read_output_file(filename: str, subfolder: str = "", type_: str = "output") -> bytes:
    path = output_path(filename, subfolder, type_)
    if not path.is_file():
        raise FileNotFoundError(f"Output not found: {filename}")
    return path.read_bytes()


def delete_output_file(filename: str, subfolder: str = "") -> None:
    path = output_path(filename, subfolder, "output")
    if not path.is_file():
        raise FileNotFoundError(f"Output not found: {filename}")
    path.unlink()
    (path.parent / f"{path.name}{_META_SUFFIX}").unlink(missing_ok=True)
    proj_path = find_project_path_for(path)
    if proj_path is not None:
        proj_path.unlink(missing_ok=True)
    thumb_dir = SETTINGS.storage_dir / "thumbs"
    if thumb_dir.is_dir():
        for t in thumb_dir.glob(f"{_thumb_name(path)}_*.jpg"):
            t.unlink(missing_ok=True)


def reveal_path_on_host(path: Path, *, is_dir: bool = False) -> bool:
    """Open Explorer/Finder/file manager at path (selecting file if is_dir is False)."""
    try:
        target = path.resolve()
    except OSError:
        return False
    if is_dir:
        if not target.is_dir():
            return False
    elif not target.exists():
        return False
    try:
        if os.name == "nt":
            if is_dir:
                os.startfile(str(target))  # type: ignore[attr-defined]
            else:
                subprocess.Popen(["explorer", "/select,", str(target)])
        elif sys.platform == "darwin":
            cmd = ["open", str(target)] if is_dir else ["open", "-R", str(target)]
            subprocess.Popen(cmd)
        else:
            subprocess.Popen(["xdg-open", str(target if is_dir else target.parent)])
        return True
    except Exception:
        return False


def rename_output_file(
    filename: str,
    new_name: str,
    subfolder: str = "",
) -> tuple[Path, str]:
    """Safely rename an output file (preserving extension) plus its sidecar and clearing thumbs."""
    old_path = output_path(filename, subfolder, "output")
    if not old_path.is_file():
        raise FileNotFoundError(f"Output not found: {filename}")

    raw = (new_name or "").strip()
    if not raw or "/" in raw or "\\" in raw or ".." in raw:
        raise ValueError("Invalid filename")

    orig_ext = old_path.suffix
    stem_raw = raw[: -len(orig_ext)] if orig_ext and raw.lower().endswith(orig_ext.lower()) else raw
    clean_stem = _safe_filename(stem_raw).strip(".")
    if not clean_stem:
        raise ValueError("Invalid filename")

    final_name = f"{clean_stem}{orig_ext}"
    if final_name == old_path.name:
        return old_path, old_path.name

    parent_dir = old_path.parent.resolve()
    new_path = (parent_dir / final_name).resolve()
    if new_path.parent != parent_dir:
        raise ValueError("Invalid destination path")

    same_ci = old_path.name.lower() == final_name.lower()
    if new_path.exists() and not same_ci:
        raise FileExistsError(f"File '{final_name}' already exists")

    with _STORE_LOCK:
        old_meta = parent_dir / f"{old_path.name}{_META_SUFFIX}"
        new_meta = parent_dir / f"{final_name}{_META_SUFFIX}"
        old_proj = find_project_path_for(old_path)
        new_proj = project_path_for(new_path)
        if same_ci:
            tmp_main = parent_dir / f".ren_{uuid.uuid4().hex[:8]}_{final_name}"
            old_path.rename(tmp_main)
            tmp_main.rename(new_path)
            if old_meta.is_file():
                tmp_meta = parent_dir / f".ren_{uuid.uuid4().hex[:8]}_{final_name}{_META_SUFFIX}"
                old_meta.rename(tmp_meta)
                tmp_meta.rename(new_meta)
            if old_proj is not None and old_proj.is_file():
                tmp_proj = parent_dir / f".ren_{uuid.uuid4().hex[:8]}_{new_proj.name}"
                old_proj.rename(tmp_proj)
                tmp_proj.rename(new_proj)
        else:
            old_path.rename(new_path)
            if old_meta.is_file():
                if new_meta.exists():
                    new_meta.unlink(missing_ok=True)
                old_meta.rename(new_meta)
            if old_proj is not None and old_proj.is_file():
                if new_proj.exists():
                    new_proj.unlink(missing_ok=True)
                old_proj.rename(new_proj)

        thumb_dir = SETTINGS.storage_dir / "thumbs"
        if thumb_dir.is_dir():
            for t in thumb_dir.glob(f"{_thumb_name(old_path)}_*.jpg"):
                t.unlink(missing_ok=True)

    return new_path, final_name


def export_output_files(
    pairs: list[tuple[str, str]],
    destination_dir: str,
    *,
    include_meta: bool = False,
    conflict: str = "skip",
) -> dict:
    """Copy selected output files directly into destination_dir."""
    raw_dest = (destination_dir or "").strip()
    if not raw_dest:
        raise ValueError("Destination folder is required")
    dest = Path(raw_dest).expanduser().resolve()
    if dest.exists() and not dest.is_dir():
        raise ValueError("Destination path is not a directory")

    outputs_base = _output_base("output")
    if dest == outputs_base or outputs_base in dest.parents:
        raise ValueError("Destination cannot be inside ForgeHub outputs directory")

    dest.mkdir(parents=True, exist_ok=True)

    seen: set[tuple[str, str]] = set()
    copied = 0
    skipped = 0
    total_bytes = 0
    errors: list[str] = []

    for subfolder, filename in pairs:
        sub = (subfolder or "").replace("\\", "/").strip("/")
        key = (sub, filename)
        if not filename or key in seen:
            continue
        seen.add(key)

        try:
            src = output_path(filename, sub, "output")
        except (FileNotFoundError, ValueError) as exc:
            errors.append(f"{filename}: {exc}")
            continue
        if not src.is_file():
            errors.append(f"{filename}: file not found")
            continue

        target = dest / src.name
        if target.exists():
            if conflict == "skip":
                skipped += 1
                continue
            idx = 1
            while True:
                candidate = dest / f"{src.stem}_{idx}{src.suffix}"
                if not candidate.exists():
                    target = candidate
                    break
                idx += 1

        try:
            shutil.copy2(src, target)
            copied += 1
            total_bytes += int(target.stat().st_size)
            if include_meta:
                meta_src = src.parent / f"{src.name}{_META_SUFFIX}"
                if meta_src.is_file():
                    meta_target = dest / f"{target.name}{_META_SUFFIX}"
                    if not meta_target.exists() or conflict == "rename":
                        shutil.copy2(meta_src, meta_target)
                        total_bytes += int(meta_target.stat().st_size)
                proj_src = find_project_path_for(src)
                if proj_src is not None and proj_src.is_file():
                    proj_target = dest / f"{target.stem}{PROJECT_SUFFIX}"
                    if not proj_target.exists() or conflict == "rename":
                        shutil.copy2(proj_src, proj_target)
                        total_bytes += int(proj_target.stat().st_size)
        except OSError as exc:
            errors.append(f"{filename}: {exc}")

    return {
        "destination_dir": str(dest),
        "copied": copied,
        "skipped": skipped,
        "errors": errors,
        "total_bytes": total_bytes,
    }


VIDEO_THUMB_EXTS = (".mp4", ".webm", ".mov")
IMAGE_THUMB_EXTS = (".png", ".jpg", ".jpeg", ".webp", ".gif")
THUMB_EXTS = VIDEO_THUMB_EXTS + IMAGE_THUMB_EXTS


def supports_thumbnail(filename: str) -> bool:
    return Path(filename).suffix.lower() in THUMB_EXTS


def thumb_url(filename: str, subfolder: str = "") -> str | None:
    if not supports_thumbnail(filename):
        return None
    qs = f"?subfolder={urllib.parse.quote(subfolder)}" if subfolder else ""
    return f"/outputs/{urllib.parse.quote(filename)}/thumb{qs}"


def _thumb_name(path: Path) -> str:
    return hashlib.sha1(str(path).encode()).hexdigest()[:10]


def _thumb_key(path: Path, mtime: int | None = None) -> str:
    mt = path.stat().st_mtime_ns if mtime is None else mtime
    return hashlib.sha1(f"{path}:{mt}".encode()).hexdigest()[:16]


def _extract_video_frame(path: Path, target: Path) -> bool:
    """Extract a single scaled JPEG frame via ffmpeg; retries at 0s for short videos."""
    ff = _ffmpeg_bin()
    for seek in ("0.5", "0"):
        target.unlink(missing_ok=True)
        cmd = [ff, "-y", "-ss", seek, "-i", str(path),
               "-frames:v", "1", "-vf", "scale=480:-2", "-q:v", "5", str(target)]
        r = subprocess.run(cmd, capture_output=True, timeout=30)
        if r.returncode == 0 and target.is_file() and target.stat().st_size > 0:
            return True
    return False


def thumbnail_path(filename: str, subfolder: str = "") -> Path | None:
    """Return (and lazily generate) a cached JPEG thumbnail for an output."""
    path = output_path(filename, subfolder, "output")
    if not path.is_file():
        raise FileNotFoundError(f"Output not found: {filename}")
    ext = path.suffix.lower()
    is_video = ext in VIDEO_THUMB_EXTS
    is_image = ext in IMAGE_THUMB_EXTS
    if not (is_video or is_image):
        return None
    thumb_dir = SETTINGS.storage_dir / "thumbs"
    thumb_dir.mkdir(parents=True, exist_ok=True)
    thumb = thumb_dir / f"{_thumb_name(path)}_{_thumb_key(path)}.jpg"
    if thumb.is_file() and thumb.stat().st_size > 0:
        return thumb
    # Unique temp file per call avoids collisions when left + right panels
    # request the same uncached thumbnail concurrently.
    tmp = thumb.with_name(f"{thumb.stem}.{uuid.uuid4().hex[:8]}.tmp.jpg")
    try:
        if is_video:
            if not _extract_video_frame(path, tmp):
                tmp.unlink(missing_ok=True)
                return None
        else:
            with Image.open(path) as img:
                img.thumbnail((480, 480))
                img.convert("RGB").save(tmp, "JPEG", quality=80)
        if not tmp.is_file() or tmp.stat().st_size == 0:
            tmp.unlink(missing_ok=True)
            return None
        try:
            tmp.replace(thumb)
        except OSError:
            # Another concurrent request may have written & locked thumb on Windows.
            tmp.unlink(missing_ok=True)
            if thumb.is_file() and thumb.stat().st_size > 0:
                return thumb
            return None
        return thumb
    except Exception:
        tmp.unlink(missing_ok=True)
        return None


def _scan_dir_stats(directory: Path) -> tuple[int, int]:
    """Count regular files and total bytes inside directory without following symlinks."""
    if not directory.is_dir() or directory.is_symlink():
        return 0, 0
    files = 0
    total_bytes = 0
    for root, _, filenames in os.walk(directory, followlinks=False):
        root_path = Path(root)
        for name in filenames:
            p = root_path / name
            try:
                total_bytes += os.lstat(p).st_size
                files += 1
            except OSError:
                pass
    return files, total_bytes


def get_storage_cleanup_summary(store, settings_file: Path) -> dict:
    """Return per-category file counts and byte sizes for the active storage_dir."""
    out_files, out_bytes = _scan_dir_stats(SETTINGS.storage_dir / "outputs")
    up_files, up_bytes = _scan_dir_stats(SETTINGS.storage_dir / "uploads")
    th_files, th_bytes = _scan_dir_stats(SETTINGS.storage_dir / "thumbs")

    db_path = store.db_path
    db_files = 0
    db_bytes = 0
    for p in (db_path, Path(f"{db_path}-wal"), Path(f"{db_path}-shm")):
        if p.is_file() and not p.is_symlink():
            db_files += 1
            try:
                db_bytes += os.lstat(p).st_size
            except OSError:
                pass
    counts = store.count_records()

    cfg_exists = settings_file.is_file() and not settings_file.is_symlink()
    cfg_files = 1 if cfg_exists else 0
    cfg_bytes = 0
    if cfg_exists:
        try:
            cfg_bytes = os.lstat(settings_file).st_size
        except OSError:
            cfg_bytes = 0

    keep_files = out_files + up_files + th_files + db_files
    keep_bytes = out_bytes + up_bytes + th_bytes + db_bytes

    fav_stats = store.get_favorite_storage_stats()
    non_fav_out_files = max(0, out_files - fav_stats["files"])
    non_fav_out_bytes = max(0, out_bytes - fav_stats["bytes"])
    pf_keep_files = non_fav_out_files + up_files + th_files
    pf_keep_bytes = non_fav_out_bytes + up_bytes + th_bytes

    return {
        "categories": {
            "outputs": {"files": out_files, "bytes": out_bytes},
            "uploads": {"files": up_files, "bytes": up_bytes},
            "thumbs": {"files": th_files, "bytes": th_bytes},
            "database": {
                "files": db_files,
                "bytes": db_bytes,
                "jobs": counts["jobs"],
                "batches": counts["batches"],
            },
            "settings": {"files": cfg_files, "bytes": cfg_bytes, "exists": cfg_exists},
        },
        "favorites": fav_stats,
        "totals_keep_settings": {"files": keep_files, "bytes": keep_bytes},
        "totals_reset_all": {"files": keep_files + cfg_files, "bytes": keep_bytes + cfg_bytes},
        "totals_preserve_favorites_keep_settings": {"files": pf_keep_files, "bytes": pf_keep_bytes},
        "totals_preserve_favorites_reset_all": {
            "files": pf_keep_files + cfg_files,
            "bytes": pf_keep_bytes + cfg_bytes,
        },
    }


def cleanup_storage_files(preserve_keys: set[tuple[str, str]] | None = None) -> dict:
    """Delete outputs, uploads, and thumbnails inside SETTINGS.storage_dir (optionally keeping favorites)."""
    deleted_files = 0
    deleted_bytes = 0
    skipped_errors: list[str] = []

    protected_paths: set[Path] = set()
    if preserve_keys:
        for sub, fname in preserve_keys:
            if not fname:
                continue
            try:
                p = output_path(fname, sub, "output").resolve()
                protected_paths.add(p)
                protected_paths.add((p.parent / f"{p.name}{_META_SUFFIX}").resolve())
                proj = find_project_path_for(p)
                if proj is not None:
                    protected_paths.add(proj.resolve())
            except (FileNotFoundError, ValueError):
                continue

    for sub in ("outputs", "uploads", "thumbs"):
        base = SETTINGS.storage_dir / sub
        if not base.is_dir() or base.is_symlink():
            continue
        for root, dirnames, filenames in os.walk(base, topdown=False, followlinks=False):
            root_path = Path(root)
            for name in filenames:
                p = root_path / name
                if sub == "outputs" and protected_paths:
                    try:
                        if p.resolve() in protected_paths:
                            continue
                    except OSError:
                        pass
                try:
                    size = os.lstat(p).st_size
                except OSError:
                    size = 0
                try:
                    p.unlink()
                    deleted_files += 1
                    deleted_bytes += size
                except OSError as exc:
                    try:
                        rel = p.relative_to(base).as_posix()
                    except ValueError:
                        rel = name
                    skipped_errors.append(f"{sub}/{rel}: {exc}")
            for dname in dirnames:
                dp = root_path / dname
                if dp.is_symlink():
                    continue
                try:
                    dp.rmdir()
                except OSError:
                    pass

    return {
        "deleted_files": deleted_files,
        "deleted_bytes": deleted_bytes,
        "skipped_errors": skipped_errors,
    }
