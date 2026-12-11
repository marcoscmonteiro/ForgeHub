"""ForgeHub runtime configuration."""

import json
import os
import threading
import uuid
from pathlib import Path
from typing import Any

try:
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parent.parent / ".env")
except ImportError:
    pass


def is_direct_url(value: str | None) -> bool:
    """Return True when value is an explicit http(s):// URL (e.g. a RunPod Pod proxy URL)."""
    return isinstance(value, str) and value.startswith(("http://", "https://"))


def runpod_base_url_for(endpoint_id: str | None) -> str:
    """Resolve an endpoint id or direct Pod URL into a RunPod API base URL."""
    if is_direct_url(endpoint_id):
        return endpoint_id.rstrip("/")
    return f"https://api.runpod.ai/v2/{endpoint_id or ''}"


def _expand_user_path(raw: str) -> Path:
    cleaned = raw.strip().strip('"').strip("'")
    expanded = os.path.expanduser(os.path.expandvars(cleaned))
    return Path(expanded)


def _paths_equal(a: Path, b: Path) -> bool:
    try:
        na = os.path.normcase(os.path.normpath(os.path.abspath(str(a))))
        nb = os.path.normcase(os.path.normpath(os.path.abspath(str(b))))
        return na == nb
    except OSError:
        return str(a) == str(b)


def _read_json_file(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        return raw if isinstance(raw, dict) else {}
    except Exception:
        return {}


def _write_json_atomic(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{uuid.uuid4().hex[:8]}.tmp")
    try:
        tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def check_data_dir_available(
    target: Path,
    *,
    allow_create: bool = False,
    timeout_s: float = 4.0,
) -> tuple[bool, str | None]:
    """Verify that target is a readable and writable directory.

    Runs inside a daemon thread with a timeout so unreachable SMB/UNC network
    paths on Windows do not block startup or HTTP requests indefinitely.
    """
    if not str(target).strip():
        return False, "Path is empty"

    result: list[tuple[bool, str | None]] = []

    def _probe() -> None:
        probe_file: Path | None = None
        try:
            if target.exists():
                if not target.is_dir():
                    result.append((False, "Path exists and is not a directory"))
                    return
            else:
                if not allow_create:
                    result.append((False, "Folder does not exist"))
                    return
                anchor = target.anchor
                if anchor and not Path(anchor).exists():
                    result.append((False, f"Drive or network share is not available: {anchor}"))
                    return
                target.mkdir(parents=True, exist_ok=True)

            with os.scandir(target) as it:
                next(it, None)

            probe_file = target / f".forgehub_write_probe_{uuid.uuid4().hex[:8]}"
            probe_file.write_text("ok", encoding="utf-8")
            result.append((True, None))
        except OSError as exc:
            result.append((False, str(exc)))
        except Exception as exc:
            result.append((False, str(exc)))
        finally:
            if probe_file is not None:
                try:
                    probe_file.unlink(missing_ok=True)
                except OSError:
                    pass

    thread = threading.Thread(target=_probe, daemon=True, name="forgehub-dir-probe")
    thread.start()
    thread.join(timeout_s)
    if thread.is_alive():
        return False, f"Folder access timed out ({timeout_s:.0f}s): {target}"
    return result[0] if result else (False, "Unknown folder validation error")


_SETTINGS_KEYS = (
    "runpod_api_key",
    "runpod_endpoint_id",
    "comfy_cloud_api_key",
    "comfy_cloud_base_url",
    "chat_base_url",
    "chat_llm_url",
    "chat_llm_model",
    "chat_llm_key",
    "enhancer_default_engine",
    "enhancer_send_images",
    "favorite_workflows",
    "favorites_only_default",
    "lang",
    "outputs_pagination_mode",
    "outputs_page_size",
    "batch_confirm_threshold",
    "outputs_hidden",
    "collapsed_groups",
    "last_workflow_id",
    "runpod_s3_access_id",
    "runpod_s3_access_secret",
    "runpod_s3_bucket",
    "runpod_s3_datacenter",
    "batch_concurrency",
)


class Settings:
    def __init__(self):
        self.app_host = os.getenv("FORGEHUB_HOST", "0.0.0.0")
        self.app_port = int(os.getenv("FORGEHUB_PORT", "8484"))
        self.workflow_dir = Path(os.getenv("FORGEHUB_WORKFLOW_DIR", "/workspace/workflows"))
        self.base_workflow_dir = self.workflow_dir
        self.max_upload_mb = int(os.getenv("FORGEHUB_MAX_UPLOAD_MB", "256"))
        self.max_chat_images = int(os.getenv("FORGEHUB_MAX_CHAT_IMAGES", "3"))
        self.max_image_pixels = int(os.getenv("FORGEHUB_MAX_IMAGE_PIXELS", "1024"))
        self.cors_origins = [origin.strip() for origin in os.getenv("FORGEHUB_CORS_ORIGINS", "*").split(",") if origin.strip()]
        self.log_level = os.getenv("FORGEHUB_LOG_LEVEL", "INFO").upper()
        # Jobs run on a RunPod serverless endpoint or a Pod exposing the same /run + /status API.
        self.runpod_api_key = os.getenv("RUNPOD_API_KEY", "")
        self.runpod_endpoint_id = os.getenv("RUNPOD_ENDPOINT_ID", "")
        self.runpod_base_url = runpod_base_url_for(self.runpod_endpoint_id)
        self.comfy_cloud_api_key = os.getenv("COMFY_CLOUD_API_KEY", "").strip()
        self.comfy_cloud_base_url = (
            os.getenv("COMFY_CLOUD_BASE_URL", "https://cloud.comfy.org").strip()
            or "https://cloud.comfy.org"
        ).rstrip("/")
        self.runpod_poll_interval = float(os.getenv("RUNPOD_POLL_INTERVAL", "5"))
        self.runpod_job_timeout = int(os.getenv("RUNPOD_JOB_TIMEOUT", "1800"))
        self.max_concurrent_downloads = max(1, int(os.getenv("FORGEHUB_MAX_CONCURRENT_DOWNLOADS", "3")))
        self.max_outputs_limit = max(50, int(os.getenv("FORGEHUB_MAX_OUTPUTS_LIMIT", "500")))
        self.batch_concurrency = max(1, min(50, int(os.getenv("FORGEHUB_BATCH_CONCURRENCY", "1"))))
        # Optional S3-compatible offload for large outputs (job outputs over
        # ~10MB come back as presigned URLs instead of base64 — RunPod drops
        # results over ~20MB). Points at the endpoint's network volume S3 API.
        self.runpod_s3_endpoint = os.getenv("RUNPOD_S3_ENDPOINT_URL", "")
        self.runpod_s3_bucket = os.getenv("RUNPOD_S3_BUCKET", "")
        self.runpod_s3_access_id = os.getenv("RUNPOD_S3_ACCESS_ID", "")
        self.runpod_s3_access_secret = os.getenv("RUNPOD_S3_ACCESS_SECRET", "")
        self.runpod_s3_region = os.getenv("RUNPOD_S3_REGION", "")
        self.runpod_s3_datacenter = os.getenv("RUNPOD_S3_DATACENTER", "")
        if not self.runpod_s3_endpoint and self.runpod_s3_datacenter:
            self.runpod_s3_endpoint = f"https://s3api-{self.runpod_s3_datacenter.lower()}.runpod.io/"

        # Default/bootstrap data folder (%APPDATA%\ForgeHub under Electron, or data/ standalone).
        default_dir_env = (os.getenv("FORGEHUB_DEFAULT_DATA_DIR") or "").strip()
        if default_dir_env:
            self.default_data_dir = _expand_user_path(default_dir_env).resolve()
            self.bootstrap_settings_file = self.default_data_dir / "settings.json"
            self.default_storage_dir = self.default_data_dir / "storage"
        else:
            env_settings = os.getenv("FORGEHUB_SETTINGS_FILE", "data/settings.json")
            self.bootstrap_settings_file = _expand_user_path(env_settings).resolve()
            self.default_data_dir = self.bootstrap_settings_file.parent.resolve()
            env_storage = (os.getenv("FORGEHUB_STORAGE_DIR") or "").strip()
            self.default_storage_dir = (
                _expand_user_path(env_storage).resolve()
                if env_storage
                else (self.default_data_dir / "storage")
            )

        # Local storage for serverless outputs and uploads (base64 payloads
        # have no ComfyUI filesystem behind them).
        self.data_dir = self.default_data_dir
        self.storage_dir = self.default_storage_dir
        self.settings_file = self.bootstrap_settings_file
        self.cli_data_dir = (os.getenv("FORGEHUB_CLI_DATA_DIR") or "").strip()
        self.env_data_dir = (os.getenv("FORGEHUB_DATA_DIR") or "").strip()
        self.configured_data_dir = ""
        self.data_dir_source = "default"
        self.data_dir_fallback = False
        self.data_dir_requested = ""
        self.data_dir_fallback_reason = ""
        self.data_dir_generation = 1

        # Optional chat/prompt-assist endpoint. In serverless mode there is no
        # persistent ComfyUI, so chat is disabled unless this points somewhere
        # (e.g. a running pod exposing /qwenvl/chat).
        self.chat_base_url = os.getenv("FORGEHUB_CHAT_BASE_URL", "")
        # Alternative: any OpenAI-compatible /v1 endpoint (Ollama :11434/v1,
        # llama.cpp server :8080/v1, OpenRouter...). Takes precedence over
        # chat_base_url when set — no ComfyUI/QwenVL-Mod needed.
        self.chat_llm_url = os.getenv("FORGEHUB_CHAT_LLM_URL", "").rstrip("/")
        self.chat_llm_model = os.getenv("FORGEHUB_CHAT_LLM_MODEL", "openrouter/free")
        self.chat_llm_key = os.getenv("FORGEHUB_CHAT_LLM_KEY", "")
        raw_default_engine = os.getenv("FORGEHUB_ENHANCER_DEFAULT_ENGINE", "qwenvl").strip().lower()
        self.enhancer_default_engine = raw_default_engine if raw_default_engine in ("qwenvl", "prompt_assist") else "qwenvl"
        self.enhancer_send_images = os.getenv("FORGEHUB_ENHANCER_SEND_IMAGES", "true").strip().lower() not in ("0", "false", "no", "off")
        self.favorite_workflows: list[str] = []
        self.favorites_only_default: bool = False
        self.lang: str = "en"
        self.outputs_pagination_mode: str = "continuous"
        self.outputs_page_size: int = 100
        self.batch_confirm_threshold: int = 20
        self.outputs_hidden: bool = False
        self.collapsed_groups: list[str] = []
        self.last_workflow_id: str = ""
        # TagForge wildcard directories for prompt expansion
        # done server-side before the job reaches ComfyUI/RunPod.
        self._bundled_wildcard_dirs = os.getenv("FORGEHUB_BUNDLED_WILDCARDS") or (
            "wildcards" if Path("wildcards").is_dir() else ""
        )
        self.wildcard_dirs = os.getenv("FORGEHUB_WILDCARD_DIRS") or self._bundled_wildcard_dirs
        # Directory with the built frontend (index.html + assets). When set and
        # valid, the backend serves the ForgeHub GUI at "/".
        self.frontend_dir = os.getenv(
            "FORGEHUB_FRONTEND_DIR",
            str(Path(__file__).resolve().parent.parent / "forgehub-app" / "dist"),
        )

        self._env_defaults: dict[str, Any] = {k: getattr(self, k) for k in _SETTINGS_KEYS}
        self._env_defaults["runpod_base_url"] = self.runpod_base_url
        self._env_defaults["runpod_s3_endpoint"] = self.runpod_s3_endpoint

    @property
    def user_wildcards_dir(self) -> Path:
        return self.storage_dir / "wildcards-user"

    @property
    def synced_wildcards_dir(self) -> Path:
        return self.storage_dir / "wildcards"

    @property
    def custom_workflows_dir(self) -> Path:
        return self.storage_dir / "custom_workflows"

    @property
    def custom_runpod_workflows_dir(self) -> Path:
        return self.custom_workflows_dir / "runpod"

    @property
    def custom_comfy_cloud_workflows_dir(self) -> Path:
        return self.custom_workflows_dir / "comfy-cloud"

    def reset_runtime_overrides(self) -> None:
        for key, value in self._env_defaults.items():
            setattr(self, key, list(value) if isinstance(value, list) else value)


SETTINGS = Settings()

# Runtime-editable settings (settable from the GUI, no restart needed).
# Persisted as JSON; applied on top of env vars at startup.
SETTINGS_FILE = SETTINGS.settings_file


def read_bootstrap_data_dir() -> str:
    data = _read_json_file(SETTINGS.bootstrap_settings_file)
    val = data.get("data_dir")
    return val.strip() if isinstance(val, str) else ""


def save_bootstrap_data_dir(new_dir: str) -> None:
    current = _read_json_file(SETTINGS.bootstrap_settings_file)
    cleaned = new_dir.strip()
    if not cleaned or _paths_equal(_expand_user_path(cleaned), SETTINGS.default_data_dir):
        current.pop("data_dir", None)
    else:
        current["data_dir"] = cleaned
    _write_json_atomic(SETTINGS.bootstrap_settings_file, current)


def apply_overrides(data: dict):
    for key in _SETTINGS_KEYS:
        value = data.get(key)
        if value is None or value == "":
            continue
        if key == "batch_concurrency":
            try:
                setattr(SETTINGS, key, max(1, min(50, int(value))))
            except (TypeError, ValueError):
                pass
        elif key == "enhancer_default_engine":
            val = str(value).strip().lower()
            if val in ("qwenvl", "prompt_assist"):
                setattr(SETTINGS, key, val)
        elif key in ("enhancer_send_images", "favorites_only_default", "outputs_hidden"):
            if isinstance(value, bool):
                setattr(SETTINGS, key, value)
            else:
                setattr(SETTINGS, key, str(value).strip().lower() not in ("0", "false", "no", "off"))
        elif key in ("favorite_workflows", "collapsed_groups"):
            if isinstance(value, list):
                cleaned = list(dict.fromkeys(str(x).strip() for x in value if isinstance(x, str) and x.strip()))
                setattr(SETTINGS, key, cleaned)
        elif key == "lang":
            val = str(value).strip().lower()
            if val in ("en", "it", "es", "pt"):
                setattr(SETTINGS, key, val)
        elif key == "outputs_pagination_mode":
            val = str(value).strip().lower()
            if val in ("continuous", "paged"):
                setattr(SETTINGS, key, val)
        elif key == "outputs_page_size":
            try:
                setattr(SETTINGS, key, max(1, min(500, int(value))))
            except (TypeError, ValueError):
                pass
        elif key == "batch_confirm_threshold":
            try:
                setattr(SETTINGS, key, max(0, min(500, int(value))))
            except (TypeError, ValueError):
                pass
        elif key == "last_workflow_id":
            val = str(value).strip()
            if val:
                setattr(SETTINGS, key, val)
        elif key == "comfy_cloud_api_key":
            setattr(SETTINGS, key, str(value).strip())
        elif key == "comfy_cloud_base_url":
            cleaned_url = str(value).strip().rstrip("/")
            setattr(SETTINGS, key, cleaned_url or "https://cloud.comfy.org")
        else:
            setattr(SETTINGS, key, value)
    SETTINGS.runpod_base_url = runpod_base_url_for(SETTINGS.runpod_endpoint_id)
    if SETTINGS.runpod_s3_datacenter:
        SETTINGS.runpod_s3_endpoint = f"https://s3api-{SETTINGS.runpod_s3_datacenter.lower()}.runpod.io/"


def load_overrides():
    try:
        if SETTINGS_FILE.exists():
            apply_overrides(_read_json_file(SETTINGS_FILE))
    except Exception:
        pass


def save_overrides(data: dict):
    current = _read_json_file(SETTINGS_FILE)
    for k, v in data.items():
        if k not in _SETTINGS_KEYS:
            continue
        if isinstance(v, (bool, int, list)):
            current[k] = v
        elif k == "last_workflow_id" and isinstance(v, str):
            cleaned = v.strip()
            if cleaned:
                current[k] = cleaned
            else:
                current.pop(k, None)
                SETTINGS.last_workflow_id = ""
        elif k == "comfy_cloud_base_url" and isinstance(v, str):
            cleaned = v.strip().rstrip("/")
            if cleaned:
                current[k] = cleaned
            else:
                current.pop(k, None)
                SETTINGS.comfy_cloud_base_url = "https://cloud.comfy.org"
        elif v:
            current[k] = v
    _write_json_atomic(SETTINGS_FILE, current)
    apply_overrides(current)


def clear_runtime_settings() -> dict[str, int]:
    """Clear runtime overrides in SETTINGS_FILE (preserving 'data_dir' pointer if present)."""
    files = 0
    total_bytes = 0
    if SETTINGS_FILE.is_file():
        files = 1
        try:
            total_bytes = SETTINGS_FILE.stat().st_size
        except OSError:
            total_bytes = 0
        current = _read_json_file(SETTINGS_FILE)
        for key in _SETTINGS_KEYS:
            current.pop(key, None)
        if current:
            _write_json_atomic(SETTINGS_FILE, current)
        else:
            SETTINGS_FILE.unlink(missing_ok=True)
    SETTINGS.reset_runtime_overrides()
    load_overrides()
    return {"files": files, "bytes": total_bytes}


def resolve_and_load_data_dir(cli_data_dir: str | None = None) -> dict[str, Any]:
    """Resolve the active data directory (CLI > env > bootstrap config > default).

    At startup, external folders are NEVER created automatically: if the
    configured or CLI folder does not already exist or is unreadable/unwritable,
    ForgeHub falls back to default_data_dir and records the warning details.
    """
    global SETTINGS_FILE

    if cli_data_dir is not None:
        SETTINGS.cli_data_dir = cli_data_dir.strip()
    else:
        SETTINGS.cli_data_dir = (os.getenv("FORGEHUB_CLI_DATA_DIR") or "").strip()
    SETTINGS.env_data_dir = (os.getenv("FORGEHUB_DATA_DIR") or "").strip()
    SETTINGS.configured_data_dir = read_bootstrap_data_dir()

    raw_candidate = ""
    source = "default"
    if SETTINGS.cli_data_dir:
        raw_candidate = SETTINGS.cli_data_dir
        source = "cli"
    elif SETTINGS.env_data_dir:
        raw_candidate = SETTINGS.env_data_dir
        source = "env"
    elif SETTINGS.configured_data_dir:
        raw_candidate = SETTINGS.configured_data_dir
        source = "config"

    if raw_candidate:
        candidate_path = _expand_user_path(raw_candidate)
        if _paths_equal(candidate_path, SETTINGS.default_data_dir):
            SETTINGS.data_dir = SETTINGS.default_data_dir
            SETTINGS.storage_dir = SETTINGS.default_storage_dir
            SETTINGS.settings_file = SETTINGS.bootstrap_settings_file
            SETTINGS.data_dir_source = "default" if source == "config" else source
            SETTINGS.data_dir_fallback = False
            SETTINGS.data_dir_requested = ""
            SETTINGS.data_dir_fallback_reason = ""
        else:
            ok, reason = check_data_dir_available(candidate_path, allow_create=False)
            if ok:
                resolved = candidate_path.resolve()
                SETTINGS.data_dir = resolved
                SETTINGS.storage_dir = resolved / "storage"
                SETTINGS.settings_file = resolved / "settings.json"
                SETTINGS.data_dir_source = source
                SETTINGS.data_dir_fallback = False
                SETTINGS.data_dir_requested = ""
                SETTINGS.data_dir_fallback_reason = ""
            else:
                SETTINGS.data_dir = SETTINGS.default_data_dir
                SETTINGS.storage_dir = SETTINGS.default_storage_dir
                SETTINGS.settings_file = SETTINGS.bootstrap_settings_file
                SETTINGS.data_dir_source = "fallback"
                SETTINGS.data_dir_fallback = True
                SETTINGS.data_dir_requested = raw_candidate
                SETTINGS.data_dir_fallback_reason = reason or "Folder unavailable"
                print(
                    f"[ForgeHub] WARNING: data_dir '{raw_candidate}' ({source}) unavailable "
                    f"({SETTINGS.data_dir_fallback_reason}); falling back to '{SETTINGS.default_data_dir}'",
                    flush=True,
                )
    else:
        SETTINGS.data_dir = SETTINGS.default_data_dir
        SETTINGS.storage_dir = SETTINGS.default_storage_dir
        SETTINGS.settings_file = SETTINGS.bootstrap_settings_file
        SETTINGS.data_dir_source = "default"
        SETTINGS.data_dir_fallback = False
        SETTINGS.data_dir_requested = ""
        SETTINGS.data_dir_fallback_reason = ""

    SETTINGS_FILE = SETTINGS.settings_file
    SETTINGS.reset_runtime_overrides()
    load_overrides()
    return get_data_dir_info()


def switch_data_dir(raw_path: str, *, copy_settings: bool = True) -> dict[str, Any]:
    """Switch active data directory from the UI, creating and preparing it if needed."""
    global SETTINGS_FILE

    cleaned = raw_path.strip()
    prev_saved = _read_json_file(SETTINGS_FILE)
    copied_payload = {
        k: v for k, v in prev_saved.items() if k in _SETTINGS_KEYS and v not in (None, "")
    }

    is_default = (not cleaned) or _paths_equal(_expand_user_path(cleaned), SETTINGS.default_data_dir)
    if is_default:
        SETTINGS.default_data_dir.mkdir(parents=True, exist_ok=True)
        SETTINGS.default_storage_dir.mkdir(parents=True, exist_ok=True)
        save_bootstrap_data_dir("")
        SETTINGS.data_dir = SETTINGS.default_data_dir
        SETTINGS.storage_dir = SETTINGS.default_storage_dir
        SETTINGS.settings_file = SETTINGS.bootstrap_settings_file
        SETTINGS.configured_data_dir = ""
        SETTINGS.data_dir_source = "default"
        SETTINGS.data_dir_fallback = False
        SETTINGS.data_dir_requested = ""
        SETTINGS.data_dir_fallback_reason = ""
    else:
        target = _expand_user_path(cleaned)
        ok, reason = check_data_dir_available(target, allow_create=True)
        if not ok:
            raise ValueError(reason or f"Folder unavailable: {cleaned}")
        resolved = target.resolve()
        (resolved / "storage").mkdir(parents=True, exist_ok=True)
        save_bootstrap_data_dir(str(resolved))
        target_settings = resolved / "settings.json"
        if copy_settings and not target_settings.exists() and copied_payload:
            _write_json_atomic(target_settings, copied_payload)

        SETTINGS.data_dir = resolved
        SETTINGS.storage_dir = resolved / "storage"
        SETTINGS.settings_file = target_settings
        SETTINGS.configured_data_dir = str(resolved)
        SETTINGS.data_dir_source = "config"
        SETTINGS.data_dir_fallback = False
        SETTINGS.data_dir_requested = ""
        SETTINGS.data_dir_fallback_reason = ""

    SETTINGS_FILE = SETTINGS.settings_file
    SETTINGS.data_dir_generation += 1
    SETTINGS.reset_runtime_overrides()
    load_overrides()
    return get_data_dir_info()


def get_data_dir_info() -> dict[str, Any]:
    return {
        "data_dir": str(SETTINGS.data_dir),
        "default_data_dir": str(SETTINGS.default_data_dir),
        "configured_data_dir": SETTINGS.configured_data_dir,
        "cli_data_dir": SETTINGS.cli_data_dir,
        "data_dir_source": SETTINGS.data_dir_source,
        "data_dir_fallback": SETTINGS.data_dir_fallback,
        "data_dir_requested": SETTINGS.data_dir_requested,
        "data_dir_fallback_reason": SETTINGS.data_dir_fallback_reason,
        "data_dir_generation": SETTINGS.data_dir_generation,
    }


resolve_and_load_data_dir()
