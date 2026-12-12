"""Workflow execution against a RunPod serverless endpoint (/run + /status)
with autonomous background monitoring, concurrent download control and SQLite persistence."""

# Serverless $/hr by GPU display name (Runpod catalog, Oct 2026).
# Only pools we actually deploy on — extend as needed.
GPU_HOURLY_USD = {
    "NVIDIA RTX PRO 6000 Blackwell Server Edition": 3.49,
    "NVIDIA RTX PRO 6000 Blackwell Workstation Edition": 3.49,
    "NVIDIA RTX PRO 6000 Blackwell Max-Q Workstation Edition": 3.49,
    "NVIDIA RTX 6000 Ada Generation": 1.14,
    "NVIDIA L40": 1.14,
}

import asyncio
import base64
import copy
import mimetypes
import threading
import time
import urllib.parse
import uuid
from collections.abc import Awaitable, Callable
from typing import Any

from forgehub_backend.comfy_cloud_client import COMFY_CLOUD_DEFAULT_URL, ComfyCloudClient
from forgehub_backend.config import SETTINGS, is_direct_url, runpod_base_url_for
from forgehub_backend.files import (
    DownloadCancelledError,
    cleanup_stale_temps,
    read_output_meta,
    read_uploaded_b64,
    read_uploaded_bytes,
    save_output_b64,
    save_output_url,
    thumb_url,
)
from forgehub_backend.job_store import TERMINAL_STATUSES, JobStore, media_type_for
from forgehub_backend.models import BatchRecord, ExecutionStatus, JobOutput, JobRecord, OutputFile
from forgehub_backend.runpod_client import RunPodClient


def _apply_parameters(workflow: dict[str, Any], parameters: dict[str, Any]) -> dict[str, Any]:
    workflow = copy.deepcopy(workflow)
    for key, value in parameters.items():
        if ":" in key:
            node_id, widget = key.rsplit(":", 1)
        else:
            parts = key.split(".", 1)
            if len(parts) != 2:
                continue
            node_id, widget = parts
        node = workflow.get(node_id)
        if not isinstance(node, dict):
            continue
        inputs = node.setdefault("inputs", {})
        inputs[widget] = value
    return workflow


def _bypass_nodes(prompt: dict[str, Any], node_ids: list[str]) -> dict[str, Any]:
    """Physically remove bypassed-group nodes and rewire consumers.

    ComfyUI ignores "mode" in API format — the UI strips bypassed nodes
    itself before submitting. We do the same: each removed node forwards its
    `pipe` input (or first link input) so surviving downstream links keep a
    live source. Chains of adjacent dead nodes resolve transitively."""
    prompt = copy.deepcopy(prompt)
    dead = {str(n) for n in node_ids}
    through: dict[str, Any] = {}
    for nid in dead:
        inputs = (prompt.get(nid) or {}).get("inputs") or {}
        src = inputs.get("pipe")
        if not isinstance(src, list):
            src = next((v for v in inputs.values() if isinstance(v, list)), None)
        through[nid] = src
    for nid in dead:
        prompt.pop(nid, None)
    for node in prompt.values():
        inputs = node.get("inputs")
        if not isinstance(inputs, dict):
            continue
        for key, val in list(inputs.items()):
            if not (isinstance(val, list) and val and str(val[0]) in dead):
                continue
            out_idx = val[1] if len(val) > 1 else 0
            seen = set()
            while isinstance(val, list) and val and str(val[0]) in dead and str(val[0]) not in seen:
                seen.add(str(val[0]))
                val = through.get(str(val[0]))
            if val is None:
                del inputs[key]
            else:
                inputs[key] = [val[0], out_idx]
    return prompt


def _as_b64(value: str) -> str:
    """Pass through data:/base64 payloads; resolve stored upload filenames."""
    if value.startswith("data:"):
        return value.split(",", 1)[1]
    try:
        base64.b64decode(value, validate=True)
        if len(value) > 256:
            return value
    except Exception:
        pass
    try:
        return read_uploaded_b64(value)
    except FileNotFoundError:
        return value


def _resolve_media_bytes(value: str, default_name: str) -> tuple[bytes, str, str]:
    """Resolve a data URI, stored upload filename, or raw base64 string into (bytes, filename, mime)."""
    if value.startswith("data:"):
        header, b64_data = value.split(",", 1)
        mime = header[5:].split(";", 1)[0].strip() or "application/octet-stream"
        ext = mimetypes.guess_extension(mime) or ""
        fname = default_name if "." in default_name else f"{default_name}{ext}"
        return base64.b64decode(b64_data), fname, mime
    try:
        data, fname = read_uploaded_bytes(value)
        mime = mimetypes.guess_type(fname)[0] or "application/octet-stream"
        return data, fname, mime
    except FileNotFoundError:
        pass
    try:
        raw = base64.b64decode(value, validate=True)
        if len(value) > 256:
            mime = mimetypes.guess_type(default_name)[0] or "application/octet-stream"
            return raw, default_name, mime
    except Exception:
        pass
    raise FileNotFoundError(f"Upload not found or invalid media payload: {value[:64]}")


def _build_comfy_asset_ref(resp: dict[str, Any], fallback_name: str) -> Any:
    """Build a Comfy API v2 `core/ASSET` reference object from an upload response."""
    aid = str(resp.get("id") or "").strip()
    if not aid:
        return str(resp.get("name") or resp.get("filename") or fallback_name)
    info: dict[str, Any] = {"id": aid}
    if resp.get("hash"):
        info["hash"] = str(resp["hash"])
    fpath = str(resp.get("file_path") or resp.get("name") or resp.get("filename") or fallback_name).strip()
    if fpath:
        info["file_path"] = fpath
    return {"__type": "core/ASSET", "info": info}


async def _upload_and_patch_comfy_cloud_media(
    client: ComfyCloudClient,
    prompt: dict[str, Any],
    payload: dict[str, Any],
) -> dict[str, Any]:
    """Upload input media via Comfy Cloud /api/v2/assets and patch loader nodes in the graph."""
    patched = copy.deepcopy(prompt)

    images = payload.get("images")
    if isinstance(images, list) and images:
        uploaded_refs: list[Any] = []
        for idx, item in enumerate(images):
            if not isinstance(item, str) or not item:
                continue
            data, fname, mime = _resolve_media_bytes(item, f"image_{idx}.png")
            resp = await client.upload_asset(data, fname, mime)
            uploaded_refs.append(_build_comfy_asset_ref(resp, fname))
        img_idx = 0
        for node in patched.values():
            if not isinstance(node, dict):
                continue
            ct = str(node.get("class_type") or "")
            if "LoadImage" in ct and img_idx < len(uploaded_refs):
                node.setdefault("inputs", {})["image"] = uploaded_refs[img_idx]
                img_idx += 1

    video = payload.get("video")
    if isinstance(video, str) and video:
        data, fname, mime = _resolve_media_bytes(video, "video.mp4")
        resp = await client.upload_asset(data, fname, mime)
        ref = _build_comfy_asset_ref(resp, fname)
        for node in patched.values():
            if not isinstance(node, dict):
                continue
            ct = str(node.get("class_type") or "")
            if "LoadVideo" in ct:
                widget = "file" if ct == "LoadVideo" else "video"
                node.setdefault("inputs", {})[widget] = ref

    audio = payload.get("audio")
    if isinstance(audio, str) and audio:
        data, fname, mime = _resolve_media_bytes(audio, "audio.wav")
        resp = await client.upload_asset(data, fname, mime)
        ref = _build_comfy_asset_ref(resp, fname)
        for node in patched.values():
            if not isinstance(node, dict):
                continue
            ct = str(node.get("class_type") or "")
            if "LoadAudio" in ct:
                node.setdefault("inputs", {})["audio"] = ref

    return patched


def _normalize_comfy_cloud_status(raw: dict[str, Any], client: ComfyCloudClient) -> dict[str, Any]:
    """Normalize Comfy API v2 job status payload to RunPod-compatible structure."""
    status_raw = str(raw.get("status") or "").strip().lower()
    if status_raw in ("waiting_to_dispatch", "pending", "queued"):
        mapped = "IN_QUEUE"
    elif status_raw in ("in_progress", "running", "canceling"):
        mapped = "IN_PROGRESS"
    elif status_raw in ("completed", "success", "succeeded"):
        mapped = "COMPLETED"
    elif status_raw in ("cancelled", "canceled"):
        mapped = "CANCELLED"
    else:
        mapped = "FAILED"

    raw_err = raw.get("error_message") or raw.get("error")
    if isinstance(raw_err, dict):
        err_msg = raw_err.get("message") or json.dumps(raw_err)
    else:
        err_msg = raw_err
    out_list: list[dict[str, Any]] = []
    texts: dict[str, str] = {}

    if mapped == "COMPLETED":
        raw_outputs = raw.get("outputs")
        auth_headers = client.auth_headers() if client.api_key else None

        def _append_file_entry(entry: dict[str, Any], idx: int) -> None:
            aid = str(entry.get("asset_id") or entry.get("id") or "").strip()
            direct_url = entry.get("download_url") or entry.get("url")
            if isinstance(direct_url, str) and direct_url.startswith("/"):
                url = f"{client.base_url}{direct_url}"
            else:
                url = str(direct_url) if direct_url else (client.asset_content_url(aid) if aid else "")
            if not url:
                return
            kind = str(entry.get("kind") or entry.get("type") or "").lower()
            default_ext = ".mp4" if kind == "video" else (".mp3" if kind == "audio" else ".png")
            fname = str(entry.get("filename") or entry.get("name") or f"{aid or f'output_{idx}'}{default_ext}")
            out_item: dict[str, Any] = {"filename": fname, "url": url}
            if auth_headers and url.startswith(client.base_url):
                out_item["headers"] = auth_headers
            out_list.append(out_item)

        if isinstance(raw_outputs, list):
            for idx, item in enumerate(raw_outputs):
                if not isinstance(item, dict):
                    continue
                kind = str(item.get("kind") or "").lower()
                if kind == "text" or ("text" in item and not item.get("url") and not item.get("download_url") and not item.get("asset_id") and not item.get("id")):
                    label = str(item.get("label") or item.get("name") or f"Text {idx + 1}")
                    texts[label] = str(item.get("text") or item.get("value") or "")
                else:
                    _append_file_entry(item, idx)
        elif isinstance(raw_outputs, dict):
            idx = 0
            for node_out in raw_outputs.values():
                if not isinstance(node_out, dict):
                    continue
                for media_key in ("images", "videos", "gifs", "audio"):
                    for entry in node_out.get(media_key) or []:
                        if isinstance(entry, dict):
                            _append_file_entry(entry, idx)
                            idx += 1

    return {
        "id": raw.get("id") or raw.get("job_id"),
        "status": mapped,
        "error": err_msg,
        "output": {"outputs": out_list, "texts": texts},
    }


def _record_to_status(rec: JobRecord) -> ExecutionStatus:
    status_str = "running" if rec.status in ("queued", "in_progress", "downloading") else rec.status
    outputs = [
        OutputFile(
            filename=o.filename,
            subfolder=o.subfolder,
            type=o.type,
            url=o.url,
            remote_url=o.remote_url,
            thumb=o.thumb,
            size=o.size,
            mtime=o.mtime,
        )
        for o in rec.outputs
    ]
    return ExecutionStatus(
        prompt_id=rec.job_id,
        status=status_str,
        outputs=outputs,
        texts=rec.texts,
        error=rec.error,
        remote_status=rec.remote_status or ("DOWNLOADING" if rec.status == "downloading" else None),
        elapsed_ms=rec.elapsed_ms,
        cost_usd=rec.cost_usd,
        bytes_downloaded=rec.bytes_downloaded if rec.status == "downloading" else None,
        bytes_total=rec.bytes_total if rec.status == "downloading" else None,
        files_done=rec.files_done if rec.status == "downloading" else None,
        files_total=rec.files_total if rec.status == "downloading" else None,
    )


class RunPodServerlessBackend:
    """Executes against a RunPod serverless endpoint (/run + /status) and
    autonomously monitors & downloads outputs in the background.

    Workflows may pin a RunPod endpoint via their meta ("endpoint_id") — each
    endpoint gets a cached client, and jobs remember which endpoint they were
    queued on so /status polls hit the right one even across browser refreshes."""

    def __init__(
        self,
        client: RunPodClient | None = None,
        store: JobStore | None = None,
        max_concurrent_downloads: int | None = None,
        auto_monitor: bool = True,
    ):
        self._custom_client = client is not None
        self.client = client or RunPodClient()
        self.store = store or JobStore()
        self._max_concurrent_downloads = max(1, int(max_concurrent_downloads or SETTINGS.max_concurrent_downloads))
        self._auto_monitor = auto_monitor
        self._clients: dict[str, RunPodClient] = {}
        self._comfy_clients: dict[str, ComfyCloudClient] = {}
        self._job_endpoints: dict[str, str] = {}
        self._job_providers: dict[str, str] = {}
        self._job_gpu_rate: dict[str, float] = {}
        self._endpoint_rates: dict[str, float] = {}
        self._job_meta: dict[str, dict[str, Any]] = {}
        self._tasks: dict[str, asyncio.Task[None]] = {}
        self._finalize_tasks: dict[str, asyncio.Task[ExecutionStatus]] = {}
        self._cancel_events: dict[str, threading.Event] = {}
        self._cancelled_jobs: set[str] = set()
        self._job_batches: dict[str, str] = {}
        self._batch_tasks: dict[str, asyncio.Task[None]] = {}
        self._batch_events: dict[str, asyncio.Event] = {}
        self._cancelled_batches: set[str] = set()
        self._batch_circuit_breaker = 5
        self._download_sem: asyncio.Semaphore | None = None
        self._download_sem_loop: asyncio.AbstractEventLoop | None = None

    def _get_download_sem(self) -> asyncio.Semaphore:
        loop = asyncio.get_running_loop()
        if self._download_sem is None or self._download_sem_loop is not loop:
            self._download_sem = asyncio.Semaphore(self._max_concurrent_downloads)
            self._download_sem_loop = loop
        return self._download_sem

    def _client_for(self, endpoint_id: str | None) -> RunPodClient:
        default_url = runpod_base_url_for(SETTINGS.runpod_endpoint_id)
        is_default = (
            not endpoint_id
            or endpoint_id == SETTINGS.runpod_endpoint_id
            or (is_direct_url(endpoint_id) and endpoint_id.rstrip("/") == default_url)
        )
        if is_default:
            if not self._custom_client and (
                self.client.base_url != default_url
                or self.client.api_key != SETTINGS.runpod_api_key
            ):
                self.client = RunPodClient()
            return self.client
        client = self._clients.get(endpoint_id)
        if client is None or client.api_key != SETTINGS.runpod_api_key:
            client = self._clients[endpoint_id] = RunPodClient(endpoint_id=endpoint_id)
        return client

    def _comfy_client_for(self, base_url: str | None) -> ComfyCloudClient:
        resolved = (base_url or SETTINGS.comfy_cloud_base_url or COMFY_CLOUD_DEFAULT_URL).strip().rstrip("/")
        client = self._comfy_clients.get(resolved)
        if client is None or client.api_key != SETTINGS.comfy_cloud_api_key:
            client = self._comfy_clients[resolved] = ComfyCloudClient(
                api_key=SETTINGS.comfy_cloud_api_key,
                base_url=resolved,
            )
        return client

    def _provider_for_job(self, job_id: str) -> str:
        if job_id in self._job_providers:
            return self._job_providers[job_id]
        rec = self.store.get_job(job_id, check_files=False)
        if rec and rec.provider:
            self._job_providers[job_id] = rec.provider
            return rec.provider
        return "runpod"

    def has_active_work(self) -> bool:
        """Return True if any job or batch is currently queued, running, or downloading."""
        if any(not t.done() for t in self._tasks.values()):
            return True
        if any(not t.done() for t in self._finalize_tasks.values()):
            return True
        if any(not t.done() for t in self._batch_tasks.values()):
            return True
        try:
            if self.store.list_active_jobs():
                return True
            if self.store.list_active_batches(include_request=False):
                return True
        except Exception:
            pass
        return False

    async def reset_for_data_dir_change(self) -> None:
        """Clear per-folder in-memory runtime maps and rebuild RunPod HTTP clients."""
        self._job_endpoints.clear()
        self._job_providers.clear()
        self._job_gpu_rate.clear()
        self._job_meta.clear()
        self._cancel_events.clear()
        self._cancelled_jobs.clear()
        self._job_batches.clear()
        self._batch_events.clear()
        self._cancelled_batches.clear()
        await self.reload_clients()

    async def reload_clients(self) -> None:
        """Rebuild RunPod & Comfy Cloud HTTP clients after settings change without losing active jobs."""
        old_clients: list[Any] = list(self._clients.values()) + list(self._comfy_clients.values())
        self._clients.clear()
        self._comfy_clients.clear()
        self._endpoint_rates.clear()
        if not self._custom_client:
            old_clients.append(self.client)
            self.client = RunPodClient()
        for c in old_clients:
            if hasattr(c, "close"):
                try:
                    await c.close()
                except Exception:
                    pass

    async def close(self) -> None:
        """Stop background monitoring/batch tasks (preserving active DB state for resume) and close HTTP clients."""
        tasks = list(self._tasks.values()) + list(self._batch_tasks.values())
        self._tasks.clear()
        self._batch_tasks.clear()
        for task in tasks:
            task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        clients: list[Any] = list(self._clients.values()) + list(self._comfy_clients.values())
        if not self._custom_client:
            clients.append(self.client)
        self._clients.clear()
        self._comfy_clients.clear()
        for c in clients:
            if hasattr(c, "close"):
                try:
                    await c.close()
                except Exception:
                    pass

    def _notify_batch(self, batch_id: str | None) -> None:
        if not batch_id:
            return
        try:
            self.store.sync_batch_stats(batch_id)
        except Exception:
            pass
        ev = self._batch_events.get(batch_id)
        if ev is not None:
            ev.set()

    def _cleanup_job_runtime(self, job_id: str) -> None:
        self._job_endpoints.pop(job_id, None)
        self._job_providers.pop(job_id, None)
        self._job_gpu_rate.pop(job_id, None)
        self._job_meta.pop(job_id, None)
        self._cancel_events.pop(job_id, None)
        self._tasks.pop(job_id, None)
        batch_id = self._job_batches.pop(job_id, None)
        if batch_id:
            self._notify_batch(batch_id)

    def _start_monitor(self, job_id: str, initial_delay: float | None = None) -> None:
        if not self._auto_monitor:
            return
        existing = self._tasks.get(job_id)
        if existing is not None and not existing.done():
            return
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            return
        delay = initial_delay if initial_delay is not None else min(max(SETTINGS.runpod_poll_interval, 0.5), 2.5)
        self._tasks[job_id] = asyncio.create_task(self._monitor_job(job_id, initial_delay=delay))

    async def resume_active_jobs(self) -> int:
        """Resume monitoring/downloading any non-terminal jobs persisted before restart."""
        cleanup_stale_temps()
        active = self.store.list_active_jobs()
        for job in active:
            self._job_endpoints[job.job_id] = job.endpoint_id
            self._job_providers[job.job_id] = job.provider or "runpod"
            if job.batch_id:
                self._job_batches[job.job_id] = job.batch_id
            self._job_meta[job.job_id] = {
                "workflow": job.workflow_id,
                "workflow_name": job.workflow_name,
                "parameters": job.parameters,
                "parameters_expanded": job.parameters_expanded,
                "inputs": job.inputs,
                "texts": dict(job.texts or {}),
            }
            if job.status == "downloading":
                # Previous download was interrupted mid-flight; reset to in_progress so
                # the monitor re-fetches /status and cleanly re-downloads.
                self.store.update_job(
                    job.job_id,
                    status="in_progress",
                    remote_status="IN_PROGRESS",
                    bytes_downloaded=0,
                    bytes_total=None,
                    files_done=0,
                    files_total=0,
                )
            self._start_monitor(job.job_id, initial_delay=0.2)
        return len(active)

    async def queue(self, workflow: dict[str, Any], parameters: dict[str, Any],
                    job_input: dict[str, Any] | None = None, client_id: str | None = None,
                    job_meta: dict[str, Any] | None = None,
                    public_endpoint: bool = False,
                    provider: str = "runpod") -> str:
        payload = dict(job_input or {})
        endpoint_id = payload.pop("endpoint_id", "")
        graph_params = {k: v for k, v in parameters.items() if ":" in k}
        for key, value in parameters.items():
            if ":" not in key:
                payload[key] = value
        if provider == "comfy_cloud":
            patched = _apply_parameters(workflow, graph_params)
            bypass_ids = payload.pop("bypass_nodes", None)
            if bypass_ids:
                patched = _bypass_nodes(patched, bypass_ids)
            base_url = (endpoint_id or SETTINGS.comfy_cloud_base_url or COMFY_CLOUD_DEFAULT_URL).strip().rstrip("/")
            cc_client = self._comfy_client_for(base_url)
            patched = await _upload_and_patch_comfy_cloud_media(cc_client, patched, payload)
            resp = await cc_client.submit_job(patched, idempotency_key=f"fh-{uuid.uuid4().hex}")
            job_id = str(resp.get("id") or resp.get("job_id") or "")
            if not job_id:
                raise RuntimeError(f"Comfy Cloud /api/v2/jobs did not return a job id: {resp}")
            endpoint_id = base_url
        else:
            if public_endpoint:
                # Public Endpoints take the declared input fields only — no graph,
                # no bypass groups, no empty optional fields.
                payload.pop("bypass_nodes", None)
                for internal_key in ("workflow", "job_name"):
                    payload.pop(internal_key, None)
                payload = {k: v for k, v in payload.items() if v is not None and v != ""}
            else:
                # Ship the full API-format graph inside the job — the handler runs its
                # standard patch pass (media upload, unet/lora needles, config presets)
                # on it, so the worker needs no baked workflow templates. Custom v2
                # graphs carry patch_mode="media_only" (set in main) so the worker
                # only injects media (optionally pinned by media_targets).
                patched = _apply_parameters(workflow, graph_params)
                bypass_ids = payload.pop("bypass_nodes", None)
                if bypass_ids:
                    patched = _bypass_nodes(patched, bypass_ids)
                if patched:
                    payload["prompt_graph"] = patched
            for media_key in ("images", "image", "video", "audio"):
                if payload.get(media_key):
                    v = payload[media_key]
                    payload[media_key] = [_as_b64(x) for x in v] if isinstance(v, list) else _as_b64(v)
            job_id = await self._client_for(endpoint_id).run(payload)
        self._job_endpoints[job_id] = endpoint_id
        self._job_providers[job_id] = provider or "runpod"
        self._cancelled_jobs.discard(job_id)
        meta_dict = dict(job_meta or {})
        if meta_dict:
            self._job_meta[job_id] = meta_dict

        now = time.time()
        wf_id = str(meta_dict.get("workflow") or payload.get("workflow") or "")
        wf_name = str(meta_dict.get("workflow_name") or wf_id)
        batch_id = meta_dict.get("batch_id")
        batch_index = meta_dict.get("batch_index")
        batch_total = meta_dict.get("batch_total")
        if batch_id:
            self._job_batches[job_id] = str(batch_id)
        try:
            self.store.create_job(JobRecord(
                job_id=job_id,
                workflow_id=wf_id,
                workflow_name=wf_name,
                endpoint_id=endpoint_id,
                provider=provider or "runpod",
                status="queued",
                remote_status="IN_QUEUE",
                created_at=now,
                started_at=now,
                parameters=dict(meta_dict.get("parameters") or {}),
                parameters_expanded=dict(meta_dict.get("parameters_expanded") or {}),
                inputs=dict(meta_dict.get("inputs") or {}),
                texts=dict(meta_dict.get("texts") or {}),
                batch_id=str(batch_id) if batch_id else None,
                batch_index=int(batch_index) if batch_index is not None else None,
                batch_total=int(batch_total) if batch_total is not None else None,
            ))
        except Exception as exc:
            print(f"[executor] failed to persist queued job {job_id}: {exc}", flush=True)

        self._start_monitor(job_id)
        return job_id

    async def _rate_for(self, endpoint_id: str | None) -> float | None:
        """Serverless $/hr for the endpoint's GPU — cached per endpoint."""
        if not endpoint_id or is_direct_url(endpoint_id):
            return None
        if endpoint_id in self._endpoint_rates:
            return self._endpoint_rates[endpoint_id]
        try:
            from forgehub_backend.runpod_client import list_endpoints
            for ep in await list_endpoints():
                gpus = ep.get("gpus") or []
                if isinstance(gpus, str):
                    gpus = [g.strip() for g in gpus.split(",") if g.strip()]
                self._endpoint_rates[ep["id"]] = next(
                    (GPU_HOURLY_USD[g] for g in gpus if g in GPU_HOURLY_USD), 0.0) or None
        except Exception:
            self._endpoint_rates[endpoint_id] = None
        return self._endpoint_rates.get(endpoint_id)

    def _cost(self, job_id: str, elapsed_ms: int) -> float | None:
        rate = self._job_gpu_rate.get(job_id)
        return round(elapsed_ms / 3_600_000 * rate, 4) if rate else None

    def _endpoint_for_job(self, job_id: str) -> str:
        if job_id in self._job_endpoints:
            return self._job_endpoints[job_id]
        rec = self.store.get_job(job_id, check_files=False)
        if rec and rec.endpoint_id:
            self._job_endpoints[job_id] = rec.endpoint_id
            return rec.endpoint_id
        return ""

    async def _poll_once(self, job_id: str) -> ExecutionStatus:
        if job_id in self._cancelled_jobs:
            return ExecutionStatus(prompt_id=job_id, status="cancelled")

        endpoint_id = self._endpoint_for_job(job_id)
        provider = self._provider_for_job(job_id)
        if provider == "comfy_cloud":
            cc_client = self._comfy_client_for(endpoint_id)
            raw = await cc_client.get_job_status(job_id)
            result = _normalize_comfy_cloud_status(raw, cc_client)
        else:
            if job_id not in self._job_gpu_rate:
                rate = await self._rate_for(endpoint_id)
                if rate:
                    self._job_gpu_rate[job_id] = rate

            result = await self._client_for(endpoint_id).status(job_id)
        if job_id in self._cancelled_jobs:
            return ExecutionStatus(prompt_id=job_id, status="cancelled")

        state = result.get("status", "")
        delay_ms = int(result.get("delayTime") or 0)
        exec_ms = int(result.get("executionTime") or 0)
        elapsed_ms = delay_ms + exec_ms

        if state in ("IN_QUEUE", "IN_PROGRESS"):
            phase = "in_progress" if state == "IN_PROGRESS" else "queued"
            cost = self._cost(job_id, elapsed_ms)
            self.store.update_job(
                job_id,
                status=phase,
                remote_status=state,
                delay_ms=delay_ms or None,
                execution_ms=exec_ms or None,
                elapsed_ms=elapsed_ms or None,
                cost_usd=cost,
            )
            return ExecutionStatus(
                prompt_id=job_id,
                status="running",
                remote_status=state,
                elapsed_ms=elapsed_ms,
                cost_usd=cost,
            )

        if state == "CANCELLED":
            self.store.update_job(
                job_id,
                status="cancelled",
                remote_status="CANCELLED",
                finished_at=time.time(),
                delay_ms=delay_ms or None,
                execution_ms=exec_ms or None,
                elapsed_ms=elapsed_ms or None,
            )
            self._cleanup_job_runtime(job_id)
            return ExecutionStatus(prompt_id=job_id, status="cancelled")

        if state != "COMPLETED":
            err_msg = str(result.get("error") or f"RunPod job {state.lower() or 'failed'}")
            self.store.update_job(
                job_id,
                status="error",
                remote_status=state or "FAILED",
                finished_at=time.time(),
                delay_ms=delay_ms or None,
                execution_ms=exec_ms or None,
                elapsed_ms=elapsed_ms or None,
                cost_usd=self._cost(job_id, elapsed_ms),
                error=err_msg,
            )
            self._cleanup_job_runtime(job_id)
            return ExecutionStatus(prompt_id=job_id, status="error", error=err_msg)

        return await self._ensure_finalize(job_id, result)

    async def _ensure_finalize(self, job_id: str, result: dict[str, Any]) -> ExecutionStatus:
        """Single-flight wrapper so concurrent polls for the same COMPLETED job only download once."""
        existing = self._finalize_tasks.get(job_id)
        if existing is not None:
            return await existing
        task = asyncio.create_task(self._finalize_job(job_id, result))
        self._finalize_tasks[job_id] = task
        try:
            return await task
        finally:
            if self._finalize_tasks.get(job_id) is task:
                self._finalize_tasks.pop(job_id, None)

    async def _finalize_job(self, job_id: str, result: dict[str, Any]) -> ExecutionStatus:
        job_out = result.get("output") or {}
        if not job_out.get("outputs"):
            # Public Endpoint output shapes: output.result is an image/video URL
            # (or base64 when enable_base64_output), TTS models return
            # output.audio_url. output.cost is USD when present.
            results = job_out.get("result")
            if results is None:
                results = [v for k, v in job_out.items()
                           if k.endswith("_url") and isinstance(v, str)]
            if isinstance(results, str):
                results = [results]
            if not isinstance(results, (list, tuple)):
                results = []
            job_out = dict(job_out)
            job_out["outputs"] = [
                {"filename": urllib.parse.urlparse(v).path.rsplit("/", 1)[-1] or "output.png", "url": v}
                if isinstance(v, str) and v.startswith("http")
                else {"filename": "output.png", "b64": v}
                for v in results
            ]

        rec = self.store.get_job(job_id, check_files=False)
        job_meta = self._job_meta.get(job_id) or (
            {
                "workflow": rec.workflow_id,
                "workflow_name": rec.workflow_name,
                "parameters": rec.parameters,
                "parameters_expanded": rec.parameters_expanded,
                "inputs": rec.inputs,
                "texts": dict(rec.texts or {}),
            }
            if rec else {}
        )
        texts: dict[str, str] = {}
        if rec and rec.texts:
            texts.update({k: str(v) for k, v in rec.texts.items()})
        if job_meta.get("texts"):
            texts.update({k: str(v) for k, v in (job_meta.get("texts") or {}).items()})
        texts.update({k: str(v) for k, v in (job_out.get("texts") or {}).items()})
        meta = {
            "app": "forgehub",
            "workflow": job_meta.get("workflow", ""),
            "created": result.get("completedTime") or "",
            "parameters": job_meta.get("parameters", {}),
            "texts": texts,
        }
        expanded_job = (job_meta.get("parameters_expanded") or {}).get("prompt")
        if isinstance(expanded_job, str) and expanded_job.strip():
            meta["prompt_expanded"] = expanded_job

        items = list(job_out.get("outputs") or [])
        delay_ms = int(result.get("delayTime") or 0)
        exec_ms = int(result.get("executionTime") or 0)
        elapsed_ms = delay_ms + exec_ms
        if elapsed_ms <= 0 and rec and rec.started_at:
            elapsed_ms = int((time.time() - rec.started_at) * 1000)

        cancel_event = self._cancel_events.setdefault(job_id, threading.Event())
        if job_id in self._cancelled_jobs or cancel_event.is_set():
            self.store.update_job(job_id, status="cancelled", remote_status="CANCELLED", finished_at=time.time())
            self._cleanup_job_runtime(job_id)
            return ExecutionStatus(prompt_id=job_id, status="cancelled")

        self.store.update_job(
            job_id,
            status="downloading",
            remote_status="DOWNLOADING",
            files_total=len(items),
            files_done=0,
            bytes_downloaded=0,
            bytes_total=None,
            delay_ms=delay_ms or None,
            execution_ms=exec_ms or None,
            elapsed_ms=elapsed_ms or None,
        )

        outputs: list[OutputFile] = []
        job_outputs: list[JobOutput] = []
        saved_paths = []
        download_errors: list[str] = []
        total_download_bytes = 0
        dl_started = time.monotonic()

        async with self._get_download_sem():
            if job_id in self._cancelled_jobs or cancel_event.is_set():
                self.store.update_job(job_id, status="cancelled", remote_status="CANCELLED", finished_at=time.time())
                self._cleanup_job_runtime(job_id)
                return ExecutionStatus(prompt_id=job_id, status="cancelled")

            completed_bytes_before = 0
            for idx, item in enumerate(items):
                if job_id in self._cancelled_jobs or cancel_event.is_set():
                    self.store.update_job(job_id, status="cancelled", remote_status="CANCELLED", finished_at=time.time())
                    self._cleanup_job_runtime(job_id)
                    return ExecutionStatus(prompt_id=job_id, status="cancelled")

                filename = item.get("filename", "output.bin")
                last_progress_ts = [0.0]

                def _on_progress(downloaded: int, total: int | None) -> None:
                    now_m = time.monotonic()
                    if downloaded > 0 and (total is None or downloaded < total) and (now_m - last_progress_ts[0] < 0.25):
                        return
                    last_progress_ts[0] = now_m
                    self.store.update_job(
                        job_id,
                        bytes_downloaded=completed_bytes_before + downloaded,
                        bytes_total=(completed_bytes_before + total) if total is not None else None,
                    )

                try:
                    if item.get("url"):
                        saved = await asyncio.to_thread(
                            save_output_url,
                            filename,
                            item["url"],
                            cancel_event=cancel_event,
                            on_progress=_on_progress,
                            meta=meta,
                            headers=item.get("headers"),
                        )
                    else:
                        saved = await asyncio.to_thread(
                            save_output_b64,
                            filename,
                            item.get("b64", ""),
                            meta=meta,
                        )
                except DownloadCancelledError:
                    self.store.update_job(
                        job_id,
                        status="cancelled",
                        remote_status="CANCELLED",
                        finished_at=time.time(),
                    )
                    self._cleanup_job_runtime(job_id)
                    return ExecutionStatus(prompt_id=job_id, status="cancelled")
                except Exception as exc:
                    print(f"[executor] output download failed for {filename}: {exc}", flush=True)
                    download_errors.append(f"{filename}: {exc}")
                    continue

                saved_paths.append(saved)
                stat = saved.stat()
                total_download_bytes += stat.st_size
                completed_bytes_before = total_download_bytes
                t_url = thumb_url(saved.name)
                out_url = f"/outputs/{urllib.parse.quote(saved.name)}"
                outputs.append(OutputFile(
                    filename=saved.name,
                    subfolder="",
                    type="output",
                    url=out_url,
                    remote_url=item.get("url"),
                    thumb=t_url,
                    size=stat.st_size,
                    mtime=stat.st_mtime,
                ))
                job_outputs.append(JobOutput(
                    filename=saved.name,
                    subfolder="",
                    type="output",
                    url=out_url,
                    remote_url=item.get("url"),
                    thumb=t_url,
                    size=stat.st_size,
                    mtime=stat.st_mtime,
                    media_type=media_type_for(saved.name),
                    exists=True,
                ))
                self.store.update_job(
                    job_id,
                    files_done=idx + 1,
                    bytes_downloaded=total_download_bytes,
                )

        download_ms = int((time.monotonic() - dl_started) * 1000)
        provider = self._provider_for_job(job_id)
        cost_usd = (
            float(job_out["cost"])
            if isinstance(job_out.get("cost"), (int, float))
            else (None if provider == "comfy_cloud" else self._cost(job_id, elapsed_ms))
        )

        if download_errors and not outputs:
            err_msg = "Job completed but output download failed — " + "; ".join(download_errors)
            self.store.update_job(
                job_id,
                status="error",
                remote_status="DOWNLOAD_FAILED",
                finished_at=time.time(),
                download_ms=download_ms,
                cost_usd=cost_usd,
                error=err_msg,
            )
            self._cleanup_job_runtime(job_id)
            return ExecutionStatus(prompt_id=job_id, status="error", error=err_msg)

        for saved in saved_paths:
            expanded = (read_output_meta(saved) or {}).get("prompt_expanded")
            if isinstance(expanded, str) and expanded.strip():
                texts.setdefault("Expanded prompt", expanded)
                break

        self.store.update_job(
            job_id,
            status="success",
            remote_status="COMPLETED",
            finished_at=time.time(),
            delay_ms=delay_ms or None,
            execution_ms=exec_ms or None,
            elapsed_ms=elapsed_ms or None,
            download_ms=download_ms,
            cost_usd=cost_usd,
            texts=texts,
            total_download_bytes=total_download_bytes,
            bytes_downloaded=total_download_bytes,
            bytes_total=total_download_bytes,
            files_done=len(outputs),
            files_total=len(items),
            outputs=job_outputs,
            error=None,
        )
        try:
            self.store.index_job_outputs(job_id)
        except Exception as exc:
            print(f"[executor] failed to index job outputs for {job_id}: {exc}", flush=True)
        self._cleanup_job_runtime(job_id)
        return ExecutionStatus(
            prompt_id=job_id,
            status="success",
            outputs=outputs,
            texts=texts,
            elapsed_ms=elapsed_ms,
            cost_usd=cost_usd,
        )

    async def _monitor_job(self, job_id: str, initial_delay: float = 1.5) -> None:
        consecutive_errors = 0
        try:
            if initial_delay > 0:
                await asyncio.sleep(initial_delay)
            while True:
                if job_id in self._cancelled_jobs:
                    return
                try:
                    st = await self._poll_once(job_id)
                    consecutive_errors = 0
                except asyncio.CancelledError:
                    raise
                except Exception as exc:
                    consecutive_errors += 1
                    print(f"[executor] monitor poll error for {job_id} ({consecutive_errors}): {exc}", flush=True)
                    if consecutive_errors >= 10:
                        self.store.update_job(
                            job_id,
                            status="error",
                            remote_status="POLL_ERROR",
                            finished_at=time.time(),
                            error=f"Lost contact with RunPod: {exc}",
                        )
                        self._cleanup_job_runtime(job_id)
                        return
                    await asyncio.sleep(min(SETTINGS.runpod_poll_interval * consecutive_errors, 30.0))
                    continue

                if st.status in TERMINAL_STATUSES:
                    return
                await asyncio.sleep(SETTINGS.runpod_poll_interval)
        except asyncio.CancelledError:
            return
        finally:
            cur = asyncio.current_task()
            if self._tasks.get(job_id) is cur:
                self._tasks.pop(job_id, None)

    async def status(self, job_id: str) -> ExecutionStatus:
        finalize_task = self._finalize_tasks.get(job_id)
        if finalize_task is not None:
            return await finalize_task

        rec = self.store.get_job(job_id, check_files=False)
        if rec is not None:
            if rec.status in TERMINAL_STATUSES:
                return _record_to_status(rec)
            # If the background monitor is actively polling this job, return persisted state
            # immediately instead of doubling RunPod API calls.
            monitor = self._tasks.get(job_id)
            if monitor is not None and not monitor.done():
                return _record_to_status(rec)

        return await self._poll_once(job_id)

    async def cancel(self, job_id: str) -> None:
        self._cancelled_jobs.add(job_id)
        ev = self._cancel_events.setdefault(job_id, threading.Event())
        ev.set()

        monitor = self._tasks.pop(job_id, None)
        if monitor is not None and not monitor.done():
            monitor.cancel()

        rec = self.store.get_job(job_id, check_files=False)
        should_cancel_remote = rec is None or rec.status in ("queued", "in_progress")
        endpoint_id = self._endpoint_for_job(job_id)
        provider = self._provider_for_job(job_id)
        if should_cancel_remote:
            try:
                if provider == "comfy_cloud":
                    await self._comfy_client_for(endpoint_id).cancel_job(job_id)
                else:
                    await self._client_for(endpoint_id).cancel(job_id)
            except Exception as exc:
                # If the job already finished remotely just before cancel arrived, don't fail local cancellation.
                if rec is None:
                    raise
                print(f"[executor] remote cancel ignored for {job_id}: {exc}", flush=True)

        finalize_task = self._finalize_tasks.get(job_id)
        if finalize_task is not None and not finalize_task.done():
            try:
                await asyncio.wait_for(asyncio.shield(finalize_task), timeout=5.0)
            except Exception:
                pass

        self.store.update_job(
            job_id,
            status="cancelled",
            remote_status="CANCELLED",
            finished_at=time.time(),
        )
        self._cleanup_job_runtime(job_id)

    # --- Batch execution manager ---------------------------------------------

    def start_batch(
        self,
        batch: BatchRecord,
        submit_iteration: Callable[[int], Awaitable[str | None]],
    ) -> BatchRecord:
        """Persist a batch and start its controlled-concurrency background runner."""
        self.store.create_batch(batch)
        self._cancelled_batches.discard(batch.batch_id)
        self._batch_events[batch.batch_id] = asyncio.Event()
        self._batch_tasks[batch.batch_id] = asyncio.create_task(
            self._run_batch(batch.batch_id, submit_iteration)
        )
        return batch

    async def resume_active_batches(
        self,
        make_submit_fn: Callable[[BatchRecord], Callable[[int], Awaitable[str | None]] | None],
    ) -> int:
        """Resume any running batches persisted before a backend restart."""
        active = self.store.list_active_batches(include_request=True)
        resumed = 0
        for batch in active:
            submit_fn = make_submit_fn(batch)
            if submit_fn is None:
                self.store.update_batch(
                    batch.batch_id,
                    status="error",
                    finished_at=time.time(),
                    error=f"Workflow '{batch.workflow_id}' not found on restart",
                )
                continue
            self._cancelled_batches.discard(batch.batch_id)
            self._batch_events[batch.batch_id] = asyncio.Event()
            self._batch_tasks[batch.batch_id] = asyncio.create_task(
                self._run_batch(batch.batch_id, submit_fn)
            )
            resumed += 1
        return resumed

    async def _run_batch(
        self,
        batch_id: str,
        submit_iteration: Callable[[int], Awaitable[str | None]],
    ) -> None:
        ev = self._batch_events.setdefault(batch_id, asyncio.Event())
        try:
            while True:
                if batch_id in self._cancelled_batches:
                    return
                batch = self.store.get_batch(batch_id)
                if batch is None or batch.status != "running":
                    return

                stats = self.store.sync_batch_stats(batch_id)
                if stats["consecutive_failures"] >= self._batch_circuit_breaker:
                    self.store.update_batch(
                        batch_id,
                        status="error",
                        finished_at=time.time(),
                        error=f"Batch stopped after {stats['consecutive_failures']} consecutive job failures",
                    )
                    return

                if batch.submitted_count >= batch.total_count:
                    if stats["active"] == 0:
                        self.store.update_batch(
                            batch_id,
                            status="completed",
                            finished_at=time.time(),
                        )
                        return
                    ev.clear()
                    try:
                        await asyncio.wait_for(ev.wait(), timeout=0.5)
                    except asyncio.TimeoutError:
                        pass
                    continue

                if stats["active"] < max(1, batch.max_in_flight):
                    next_index = batch.submitted_count + 1
                    try:
                        await submit_iteration(next_index)
                    except Exception as exc:
                        print(f"[executor] batch {batch_id} iteration {next_index} submit failed: {exc}", flush=True)
                    self.store.update_batch(batch_id, submitted_count=next_index)
                    self.store.sync_batch_stats(batch_id)
                    # Yield once so newly queued jobs register and cancel signals can be observed.
                    await asyncio.sleep(0)
                    continue

                ev.clear()
                try:
                    await asyncio.wait_for(ev.wait(), timeout=0.5)
                except asyncio.TimeoutError:
                    pass
        except asyncio.CancelledError:
            return
        finally:
            cur = asyncio.current_task()
            if self._batch_tasks.get(batch_id) is cur:
                self._batch_tasks.pop(batch_id, None)
            self._batch_events.pop(batch_id, None)

    async def cancel_batch(self, batch_id: str, cancel_active: bool = False) -> BatchRecord | None:
        """Stop submitting remaining iterations of a batch.

        By default (cancel_active=False), jobs already running continue to finish
        and can still be cancelled individually via cancel(job_id)."""
        rec = self.store.get_batch(batch_id)
        if rec is None:
            return None
        self._cancelled_batches.add(batch_id)
        ev = self._batch_events.get(batch_id)
        if ev is not None:
            ev.set()
        task = self._batch_tasks.pop(batch_id, None)
        if task is not None and not task.done():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

        self.store.update_batch(
            batch_id,
            status="cancelled",
            finished_at=time.time(),
        )

        if cancel_active:
            active_ids = self.store.list_batch_active_job_ids(batch_id)
            for jid in active_ids:
                try:
                    await self.cancel(jid)
                except Exception:
                    pass

        self.store.sync_batch_stats(batch_id)
        return self.store.get_batch(batch_id)


def get_backend():
    return RunPodServerlessBackend()
