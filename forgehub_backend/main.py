"""FastAPI entry point for ForgeHub backend."""

import argparse
import asyncio
import base64
from datetime import datetime
import json
import os
import re
import secrets
import time
import uuid
from contextlib import asynccontextmanager
from urllib.parse import quote
from pathlib import Path
from typing import Any

import copy

from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles

from forgehub_backend import config as cfg
from forgehub_backend.chat_proxy import CHAT_PROXY
from forgehub_backend.param_roles import (
    BYPASS_TARGET_PREFIX,
    ROLE_ENHANCER_TOGGLE,
    ROLE_MEDIA_IMAGE,
    ROLE_PRIMARY_PROMPT,
    ROLE_RANDOM_SEED,
    effective_role,
    first_with_role,
    is_seed_name,
    runpod_media_only_plan,
)
from forgehub_backend.config import (
    SETTINGS,
    clear_runtime_settings,
    get_data_dir_info,
    is_direct_url,
    resolve_and_load_data_dir,
    switch_data_dir,
)
from forgehub_backend.executor import get_backend
from forgehub_backend.files import (
    cleanup_storage_files,
    delete_output_file,
    export_output_files,
    find_project_path_for,
    get_storage_cleanup_summary,
    is_sidecar_filename,
    output_path,
    read_output_file,
    rename_output_file,
    reveal_path_on_host,
    save_uploaded_b64,
    save_uploaded_image,
    thumb_url,
    thumbnail_path,
)
from forgehub_backend.models import (
    BatchAnnotationsRequest,
    BatchFavoriteRequest,
    BatchListResponse,
    BatchRecord,
    BatchTagsRequest,
    ChatRequest,
    ChatResponse,
    CollectionCreateRequest,
    CollectionItemsRequest,
    CollectionUpdateRequest,
    EditorCapabilitiesResponse,
    EditorProjectImportRequest,
    EditorProjectListResponse,
    EditorProjectLoadResponse,
    EditorProjectPayload,
    EditorProjectSaveRequest,
    EditorProjectSummary,
    EnhancePromptRequest,
    EnhancePromptResponse,
    ExecuteRequest,
    ExecuteResponse,
    ExecutionStatus,
    FavoriteToggleRequest,
    JobListResponse,
    JobOutput,
    JobRecord,
    LibraryCollectionFacet,
    LibraryExportRequest,
    LibraryExportResponse,
    LibraryFacetsResponse,
    LibraryItem,
    LibraryListResponse,
    LibraryTimelineResponse,
    MediaAnnotationsRequest,
    OutputJobResponse,
    ReindexResponse,
    RenameOutputRequest,
    RevealOutputRequest,
    RevealOutputResponse,
    UpdateEndpointWorkersRequest,
    VideoExtractFrameRequest,
    VideoExtractFrameResponse,
    VideoProbeItem,
    VideoProbeRequest,
    VideoProbeResponse,
    VideoRenderRequest,
    VideoRenderStatus,
    WildcardAiGenerateRequest,
    WildcardEntrySaveRequest,
    WildcardFileSaveRequest,
    WildcardForkRequest,
    WildcardImportRequest,
    WildcardPreviewRequest,
    WildcardRenameRequest,
    WildcardValidateRequest,
    WorkflowListResponse,
    WorkflowMeta,
)
from forgehub_backend.prompt_enhancer import enhance_prompt
from forgehub_backend.video_editor import (
    VIDEO_RENDER_MANAGER,
    detect_hw_encoders,
    extract_project_stats,
    extract_video_frame,
    generate_filmstrip_sprite,
    list_output_file_projects,
    load_project_from_output,
    probe_video,
    resolve_editor_project,
)
from forgehub_backend.workflow_catalog import WorkflowCatalog
from forgehub_backend.wildcard_sync import start_wildcard_sync
from forgehub_backend.workflow_sync import start_workflow_sync


def _workflow_names_map(catalog: WorkflowCatalog | None) -> dict[str, str]:
    if catalog is None:
        return {}
    try:
        return {w.id: w.name for w in catalog.list_workflows()}
    except Exception:
        return {}


def _get_store():
    from forgehub_backend.job_store import JobStore

    backend = getattr(app.state, "backend", None)
    if backend is not None and hasattr(backend, "store"):
        return backend.store
    return JobStore()


async def _initialize_storage_runtime(catalog: WorkflowCatalog, backend) -> None:
    if backend is None:
        return
    wf_names = _workflow_names_map(catalog)
    try:
        await asyncio.to_thread(backend.store.migrate_legacy_outputs, wf_names)
    except Exception as exc:
        print(f"[ForgeHub] legacy job history migration skipped: {exc}", flush=True)
    try:
        await asyncio.to_thread(backend.store.sync_media_index, wf_names)
    except Exception as exc:
        print(f"[ForgeHub] media library sync skipped: {exc}", flush=True)
    else:
        async def _backfill_probes_bg() -> None:
            try:
                await asyncio.to_thread(backend.store.backfill_media_probes)
            except Exception:
                pass

        asyncio.create_task(_backfill_probes_bg())
    try:
        resumed = await backend.resume_active_jobs()
        if resumed:
            print(f"[ForgeHub] resumed {resumed} active job(s)", flush=True)
    except Exception as exc:
        print(f"[ForgeHub] failed to resume active jobs: {exc}", flush=True)
    try:
        resumed_batches = await backend.resume_active_batches(
            lambda b: _make_batch_submitter(catalog, backend, b)
        )
        if resumed_batches:
            print(f"[ForgeHub] resumed {resumed_batches} active batch(es)", flush=True)
    except Exception as exc:
        print(f"[ForgeHub] failed to resume active batches: {exc}", flush=True)


@asynccontextmanager
async def lifespan(app: FastAPI):
    start_wildcard_sync()
    start_workflow_sync()
    catalog = WorkflowCatalog()
    app.state.catalog = catalog
    backend = get_backend()
    app.state.backend = backend
    await _initialize_storage_runtime(catalog, backend)
    await asyncio.to_thread(VIDEO_RENDER_MANAGER.cleanup_expired_renders)
    try:
        yield
    finally:
        VIDEO_RENDER_MANAGER.close()
        await CHAT_PROXY.close()
        backend = getattr(app.state, "backend", None)
        if backend is not None and hasattr(backend, "close"):
            await backend.close()
        else:
            client = getattr(backend, "client", None)
            if client is not None and hasattr(client, "close"):
                await client.close()


app = FastAPI(
    title="ForgeHub",
    description="Frontend hub for ComfyUI workflows.",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=SETTINGS.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _get_catalog() -> WorkflowCatalog:
    return app.state.catalog


def _looks_like_base64(value: str) -> bool:
    try:
        base64.b64decode(value, validate=True)
        return True
    except Exception:
        return False


def _resolve_chat_images(images: list[str]) -> list[str]:
    """Replace upload filenames with base64 payloads; data:/base64 pass through."""
    resolved = []
    for item in images:
        if item.startswith("data:") or _looks_like_base64(item):
            resolved.append(item)
            continue
        try:
            data = read_output_file(item, "", "input")
        except FileNotFoundError:
            raise HTTPException(status_code=400, detail=f"Image not found: {item}")
        resolved.append(base64.b64encode(data).decode("ascii"))
    return resolved


# Node types that carry no user-editable widgets — skip from the chat graph.
_CHAT_SKIP_TYPES = {"Note", "MarkdownNote", "Reroute", "PrimitiveNode"}

# LiteGraph modes: 0=normal, 2=bypassed, 4=muted.
_CHAT_MODES = {0: None, 2: "bypassed", 4: "muted"}


def _widget_options_from_object_info(
    class_type: str, widget_name: str, object_info: dict[str, Any]
) -> list[str] | None:
    """Return the allowed values for a combo widget, or None."""
    info = object_info.get(class_type)
    if not isinstance(info, dict):
        return None
    input_spec = info.get("input") or {}
    for section in ("required", "optional"):
        entries = input_spec.get(section) or {}
        spec = entries.get(widget_name)
        if spec is None:
            continue
        # spec is [type_or_choices, config?]. Combo specs have a list as first element.
        if isinstance(spec, (list, tuple)) and spec:
            head = spec[0]
            if isinstance(head, (list, tuple)):
                return [str(v) for v in head]
    return None


def _build_chat_graph(
    workflow: dict[str, Any], object_info: dict[str, Any] | None = None
) -> dict[str, Any]:
    """Build a node snapshot for the chat model.

    Handles both UI format (nodes list with widgets_values_named) and API
    format (node_id -> class_type/inputs). Includes combo options from
    object_info when available so the model knows valid widget values.
    """
    object_info = object_info or {}
    graph: dict[str, Any] = {"nodes": []}

    if isinstance(workflow.get("nodes"), list):
        # UI format — each entry has id, type, title, mode, widgets_values_named.
        for node in workflow["nodes"]:
            if not isinstance(node, dict):
                continue
            ntype = str(node.get("type") or "")
            if ntype in _CHAT_SKIP_TYPES:
                continue
            mode = _CHAT_MODES.get(node.get("mode", 0))
            entry: dict[str, Any] = {
                "id": node.get("id"),
                "type": ntype,
            }
            if node.get("title"):
                entry["title"] = node["title"]
            if mode:
                entry["mode"] = mode
            widgets = []
            wvn = node.get("widgets_values_named")
            if isinstance(wvn, dict):
                for k, v in wvn.items():
                    if isinstance(v, (str, int, float, bool)):
                        w: dict[str, Any] = {"name": k, "value": v}
                        options = _widget_options_from_object_info(ntype, k, object_info)
                        if options:
                            w["options"] = {"values": options}
                        widgets.append(w)
            entry["widgets"] = widgets
            graph["nodes"].append(entry)
        return graph

    # API format — keys are node IDs, values have class_type/inputs.
    for node_id, node in workflow.items():
        if not isinstance(node, dict):
            continue
        graph["nodes"].append({
            "id": node_id,
            "type": node.get("class_type", ""),
            "widgets": [
                {"name": k, "value": v}
                for k, v in node.get("inputs", {}).items()
                if isinstance(v, (str, int, float, bool))
            ],
        })
    return graph


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/config")
async def config():
    return {
        "workflow_dir": str(SETTINGS.workflow_dir),
        "max_upload_mb": SETTINGS.max_upload_mb,
        "max_chat_images": SETTINGS.max_chat_images,
        "max_image_pixels": SETTINGS.max_image_pixels,
        "chat_enabled": bool(SETTINGS.chat_llm_url or SETTINGS.chat_base_url),
        "enhancer_default_engine": SETTINGS.enhancer_default_engine,
        "enhancer_send_images": SETTINGS.enhancer_send_images,
        "favorite_workflows": list(SETTINGS.favorite_workflows),
        "favorites_only_default": SETTINGS.favorites_only_default,
        **get_data_dir_info(),
    }


@app.get("/settings")
async def get_settings():
    return {
        "runpod_endpoint_id": SETTINGS.runpod_endpoint_id,
        "runpod_api_key_set": bool(SETTINGS.runpod_api_key),
        "comfy_cloud_api_key_set": bool(SETTINGS.comfy_cloud_api_key),
        "comfy_cloud_base_url": SETTINGS.comfy_cloud_base_url,
        "chat_base_url": SETTINGS.chat_base_url,
        "chat_llm_url": SETTINGS.chat_llm_url,
        "chat_llm_model": SETTINGS.chat_llm_model,
        "chat_llm_key_set": bool(SETTINGS.chat_llm_key),
        "enhancer_default_engine": SETTINGS.enhancer_default_engine,
        "enhancer_send_images": SETTINGS.enhancer_send_images,
        "favorite_workflows": list(SETTINGS.favorite_workflows),
        "favorites_only_default": SETTINGS.favorites_only_default,
        "lang": SETTINGS.lang,
        "outputs_pagination_mode": SETTINGS.outputs_pagination_mode,
        "outputs_page_size": SETTINGS.outputs_page_size,
        "batch_confirm_threshold": SETTINGS.batch_confirm_threshold,
        "outputs_hidden": SETTINGS.outputs_hidden,
        "collapsed_groups": list(SETTINGS.collapsed_groups),
        "last_workflow_id": SETTINGS.last_workflow_id,
        "runpod_s3_access_id_set": bool(SETTINGS.runpod_s3_access_id),
        "runpod_s3_access_secret_set": bool(SETTINGS.runpod_s3_access_secret),
        "runpod_s3_bucket": SETTINGS.runpod_s3_bucket,
        "runpod_s3_datacenter": SETTINGS.runpod_s3_datacenter,
        "batch_concurrency": SETTINGS.batch_concurrency,
        **get_data_dir_info(),
    }


@app.put("/settings")
async def put_settings(body: dict):
    from forgehub_backend.config import save_overrides
    save_overrides(body)
    # Refresh HTTP clients in place so active background jobs and downloads are preserved.
    backend = getattr(app.state, "backend", None)
    if backend is not None and hasattr(backend, "reload_clients"):
        await backend.reload_clients()
    else:
        app.state.backend = get_backend()
    return await get_settings()


@app.post("/comfy-cloud/test")
async def test_comfy_cloud(body: dict[str, Any] | None = None):
    from forgehub_backend.comfy_cloud_client import ComfyCloudClient

    payload = body or {}
    api_key = str(payload.get("api_key") or SETTINGS.comfy_cloud_api_key or "").strip()
    base_url = str(payload.get("base_url") or SETTINGS.comfy_cloud_base_url or "").strip()
    if not api_key:
        raise HTTPException(status_code=400, detail="Comfy Cloud API key is not set")

    client = ComfyCloudClient(api_key=api_key, base_url=base_url or None, timeout_s=20.0)
    try:
        user_info = await client.get_user()
        return {"ok": True, "base_url": client.base_url, "user": user_info}
    except Exception as exc:
        msg = str(exc)
        status = 401 if " 401:" in msg or " 403:" in msg else 502
        raise HTTPException(status_code=status, detail=msg)
    finally:
        await client.close()


@app.get("/settings/storage/cleanup-summary")
async def get_storage_cleanup_summary_route():
    from forgehub_backend.job_store import JobStore

    backend = getattr(app.state, "backend", None)
    store = backend.store if backend is not None and hasattr(backend, "store") else JobStore()
    summary = await asyncio.to_thread(get_storage_cleanup_summary, store, cfg.SETTINGS_FILE)
    return {
        "data_dir": str(SETTINGS.data_dir),
        "storage_dir": str(SETTINGS.storage_dir),
        "has_active_work": bool(
            backend is not None and hasattr(backend, "has_active_work") and backend.has_active_work()
        ),
        **summary,
    }


@app.post("/settings/storage/cleanup")
async def post_storage_cleanup(body: dict):
    from forgehub_backend.job_store import JobStore

    if body.get("confirm") != "YES":
        raise HTTPException(
            status_code=400,
            detail="Explicit confirmation 'YES' (uppercase) is required.",
        )

    backend = getattr(app.state, "backend", None)
    if backend is not None and hasattr(backend, "has_active_work") and backend.has_active_work():
        raise HTTPException(
            status_code=409,
            detail="Cannot clear storage while jobs or batches are active. Wait for them to finish or cancel them first.",
        )

    keep_settings = bool(body.get("keep_settings", True))
    preserve_favorites = bool(body.get("preserve_favorites", False))
    store = backend.store if backend is not None and hasattr(backend, "store") else JobStore()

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

    preserved_favorites = 0
    if preserve_favorites:
        fav_keys = await asyncio.to_thread(store.get_favorite_keys)
        file_res = await asyncio.to_thread(cleanup_storage_files, fav_keys)
        prune_stats = await asyncio.to_thread(store.prune_non_favorites)
        preserved_favorites = int(prune_stats["preserved_favorites"])
        deleted_files = int(file_res["deleted_files"])
        deleted_bytes = int(file_res["deleted_bytes"])
    else:
        file_res = await asyncio.to_thread(cleanup_storage_files)
        await asyncio.to_thread(store.reset)
        deleted_files = int(file_res["deleted_files"]) + db_files
        deleted_bytes = int(file_res["deleted_bytes"]) + db_bytes

    if not keep_settings:
        cleared_cfg = clear_runtime_settings()
        deleted_files += int(cleared_cfg["files"])
        deleted_bytes += int(cleared_cfg["bytes"])

    SETTINGS.data_dir_generation += 1

    if backend is not None:
        if preserve_favorites:
            if hasattr(backend, "reload_clients"):
                await backend.reload_clients()
        elif hasattr(backend, "reset_for_data_dir_change"):
            await backend.reset_for_data_dir_change()
        elif hasattr(backend, "reload_clients"):
            await backend.reload_clients()

    return {
        "deleted_files": deleted_files,
        "deleted_bytes": deleted_bytes,
        "skipped_errors": file_res["skipped_errors"],
        "keep_settings": keep_settings,
        "preserve_favorites": preserve_favorites,
        "preserved_favorites": preserved_favorites,
        "settings": await get_settings(),
    }


@app.put("/settings/data-dir")
async def put_settings_data_dir(body: dict):
    backend = getattr(app.state, "backend", None)
    if backend is not None and hasattr(backend, "has_active_work") and backend.has_active_work():
        raise HTTPException(
            status_code=409,
            detail="Cannot change data folder while jobs or batches are active. Wait for them to finish or cancel them first.",
        )

    raw_dir = str(body.get("data_dir") or "")
    copy_settings = bool(body.get("copy_settings", True))
    try:
        switch_data_dir(raw_dir, copy_settings=copy_settings)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    start_workflow_sync()
    if SETTINGS.wildcard_dirs:
        from forgehub_backend.wildcards import WildcardLoader
        WildcardLoader.refresh()
    start_wildcard_sync()

    if backend is not None:
        if hasattr(backend, "reset_for_data_dir_change"):
            await backend.reset_for_data_dir_change()
        elif hasattr(backend, "reload_clients"):
            await backend.reload_clients()
        catalog = getattr(app.state, "catalog", None) or WorkflowCatalog()
        await _initialize_storage_runtime(catalog, backend)

    return await get_settings()


async def _resolve_endpoint_id(meta) -> str:
    if getattr(meta, "provider", "runpod") == "comfy_cloud":
        return (getattr(meta, "comfy_cloud_url", "") or SETTINGS.comfy_cloud_base_url or "https://cloud.comfy.org").strip().rstrip("/")
    if meta.endpoint_id:
        return meta.endpoint_id
    if is_direct_url(SETTINGS.runpod_endpoint_id):
        return SETTINGS.runpod_endpoint_id.rstrip("/")
    if not meta.endpoint_name:
        return ""
    from forgehub_backend.runpod_client import list_endpoints
    try:
        eps = await list_endpoints()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Cannot resolve endpoint '{meta.endpoint_name}': {exc}")
    matches = [e for e in eps if meta.endpoint_name.lower() in e.get("name", "").lower()]
    if not matches:
        raise HTTPException(status_code=400, detail=f"No RunPod endpoint matching '{meta.endpoint_name}' — deploy the worker from the Hub or set endpoint_id in meta.json")
    matches.sort(key=lambda e: e.get("createdAt", ""), reverse=True)
    return matches[0]["id"]


@app.get("/runpod/endpoints")
async def runpod_endpoints(api_key: str = ""):
    from forgehub_backend.runpod_client import list_endpoints_with_warnings
    try:
        endpoints, warnings = await list_endpoints_with_warnings(api_key or None)
        payload: dict[str, Any] = {"endpoints": endpoints}
        if warnings:
            payload["warnings"] = warnings
        return payload
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc))


@app.get("/runpod/endpoint-storage")
async def runpod_endpoint_storage(endpoint_id: str = "", api_key: str = ""):
    from forgehub_backend.runpod_client import detect_endpoint_storage
    target = (endpoint_id or SETTINGS.runpod_endpoint_id or "").strip()
    if not target:
        raise HTTPException(status_code=400, detail="Endpoint ID or Pod URL not set")
    try:
        return await detect_endpoint_storage(target, api_key or None)
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc))


@app.patch("/runpod/endpoint-workers")
async def runpod_endpoint_workers(body: UpdateEndpointWorkersRequest):
    from forgehub_backend.runpod_client import update_serverless_workers
    target = (body.endpoint_id or SETTINGS.runpod_endpoint_id or "").strip()
    if not target:
        raise HTTPException(status_code=400, detail="Endpoint ID not set")
    if is_direct_url(target):
        raise HTTPException(
            status_code=400,
            detail="Remote worker scaling is only supported for RunPod Serverless endpoints, not Pod URLs.",
        )
    try:
        return await update_serverless_workers(target, body.workers_max, body.api_key or None)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc))


def _require_comfy_cloud_client(base_url: str | None = None):
    from forgehub_backend.comfy_cloud_client import ComfyCloudClient

    api_key = (SETTINGS.comfy_cloud_api_key or "").strip()
    if not api_key:
        raise HTTPException(
            status_code=400,
            detail="Comfy Cloud API key is not set — configure it in Settings → Comfy Cloud",
        )
    return ComfyCloudClient(api_key=api_key, base_url=base_url or None)


@app.get("/comfy-cloud/workflows")
async def list_comfy_cloud_workflows(directory: str = "workflows/"):
    client = _require_comfy_cloud_client()
    try:
        remote_items = await client.list_workflows(directory=directory, recurse=True, full_info=True)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Comfy Cloud error: {exc}")
    finally:
        await client.close()

    catalog = _get_catalog()
    local_by_remote: dict[str, str] = {}
    for m in catalog.list_workflows():
        if m.remote_source_path:
            local_by_remote[m.remote_source_path] = m.id

    normalized: list[dict[str, Any]] = []
    for item in remote_items:
        if isinstance(item, str):
            path = item if item.startswith(directory) else f"{directory.rstrip('/')}/{item}"
            entry: dict[str, Any] = {"path": path, "name": Path(path).name}
        elif isinstance(item, dict):
            raw_path = str(item.get("path") or item.get("name") or "")
            path = raw_path if "/" in raw_path else f"{directory.rstrip('/')}/{raw_path}"
            entry = {**item, "path": path, "name": str(item.get("name") or Path(path).name)}
        else:
            continue
        local_id = local_by_remote.get(entry["path"])
        entry["imported"] = local_id is not None
        entry["local_workflow_id"] = local_id
        normalized.append(entry)
    return {"workflows": normalized}


@app.post("/comfy-cloud/workflows/download")
async def download_comfy_cloud_workflow(body: dict[str, Any]):
    from forgehub_backend.workflow_inspector import inspect_workflow

    remote_path = str(body.get("path") or "").strip()
    if not remote_path:
        raise HTTPException(status_code=400, detail="path is required")
    fetch_object_info = body.get("fetch_object_info", True)

    client = _require_comfy_cloud_client()
    try:
        graph = await client.download_workflow(remote_path)
        object_info = None
        if fetch_object_info:
            try:
                object_info = await client.get_object_info()
            except Exception:
                object_info = None
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Comfy Cloud error: {exc}")
    finally:
        await client.close()

    stem = Path(remote_path).stem.replace("_", " ").replace("-", " ").strip()
    return inspect_workflow(
        graph,
        object_info=object_info,
        provider="comfy_cloud",
        name=stem or "Comfy Cloud Workflow",
        remote_source_path=remote_path,
    )


@app.post("/comfy-cloud/workflows/{workflow_id}/sync")
async def sync_comfy_cloud_workflow(workflow_id: str, body: dict[str, Any] | None = None):
    from forgehub_backend.workflow_inspector import merge_meta_on_update

    catalog = _get_catalog()
    found = catalog.find_workflow_path(workflow_id)
    if found is None:
        raise HTTPException(status_code=404, detail="Workflow not found")
    _, _, meta, is_custom = found
    if not is_custom:
        raise HTTPException(status_code=403, detail="Official RunPod workflows cannot be synced from Comfy Cloud")
    if not meta.remote_source_path:
        raise HTTPException(status_code=400, detail="Workflow is not linked to a remote Comfy.org path")

    payload = body or {}
    client = _require_comfy_cloud_client(meta.comfy_cloud_url or None)
    try:
        new_graph = await client.download_workflow(meta.remote_source_path)
        object_info = None
        try:
            object_info = await client.get_object_info()
        except Exception:
            object_info = None
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Comfy Cloud error: {exc}")
    finally:
        await client.close()

    merged = merge_meta_on_update(meta, new_graph, object_info=object_info)
    if payload.get("apply"):
        updated_meta = WorkflowMeta(**merged["merged_meta"])
        _, saved_meta = catalog.update_custom_workflow(workflow_id, updated_meta, workflow=merged["api_graph"])
        merged["saved"] = True
        merged["merged_meta"] = saved_meta.model_dump()
    else:
        merged["saved"] = False
    return merged


@app.delete("/comfy-cloud/workflows/remote")
async def delete_comfy_cloud_remote_workflow(body: dict[str, Any]):
    remote_path = str(body.get("path") or "").strip()
    if not remote_path:
        raise HTTPException(status_code=400, detail="path is required")
    client = _require_comfy_cloud_client()
    try:
        await client.delete_workflow(remote_path)
        return {"deleted": True, "path": remote_path}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Comfy Cloud error: {exc}")
    finally:
        await client.close()


@app.get("/workflows")
async def list_workflows() -> WorkflowListResponse:
    catalog = _get_catalog()
    return WorkflowListResponse(workflows=catalog.list_workflows())


@app.post("/workflows/inspect")
async def inspect_workflow_route(body: dict[str, Any]):
    from forgehub_backend.workflow_inspector import inspect_workflow

    graph = body.get("workflow")
    if not isinstance(graph, dict):
        raise HTTPException(status_code=400, detail="workflow object is required")
    provider = body.get("provider") or "runpod"
    if provider not in ("runpod", "comfy_cloud"):
        raise HTTPException(status_code=400, detail="provider must be 'runpod' or 'comfy_cloud'")
    name = str(body.get("name") or "")
    remote_source_path = str(body.get("remote_source_path") or "")

    object_info = None
    if body.get("use_comfy_object_info") and SETTINGS.comfy_cloud_api_key:
        client = _require_comfy_cloud_client()
        try:
            object_info = await client.get_object_info()
        except Exception:
            object_info = None
        finally:
            await client.close()

    return inspect_workflow(
        graph,
        object_info=object_info,
        provider=provider,
        name=name,
        remote_source_path=remote_source_path,
    )


@app.post("/workflows/validate")
async def validate_workflow_route(body: dict[str, Any]) -> dict[str, Any]:
    from forgehub_backend.workflow_inspector import validate_workflow_meta

    workflow = body.get("workflow")
    raw_meta = body.get("meta")
    if not isinstance(workflow, dict) or not isinstance(raw_meta, dict):
        raise HTTPException(status_code=400, detail="workflow and meta objects are required")
    return validate_workflow_meta(workflow, raw_meta)


@app.post("/workflows/custom")
async def create_custom_workflow(body: dict[str, Any]) -> WorkflowMeta:
    workflow = body.get("workflow")
    raw_meta = body.get("meta")
    if not isinstance(workflow, dict) or not isinstance(raw_meta, dict):
        raise HTTPException(status_code=400, detail="workflow and meta objects are required")
    try:
        meta = WorkflowMeta(**raw_meta)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Invalid workflow meta: {exc}")

    catalog = _get_catalog()
    try:
        _, saved_meta = catalog.save_custom_workflow(workflow, meta, overwrite=bool(body.get("overwrite", False)))
        return saved_meta
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.put("/workflows/custom/{workflow_id}")
async def update_custom_workflow_route(workflow_id: str, body: dict[str, Any]) -> WorkflowMeta:
    raw_meta = body.get("meta")
    if not isinstance(raw_meta, dict):
        raise HTTPException(status_code=400, detail="meta object is required")
    workflow = body.get("workflow")
    if workflow is not None and not isinstance(workflow, dict):
        raise HTTPException(status_code=400, detail="workflow must be an object when provided")
    try:
        meta = WorkflowMeta(**raw_meta)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Invalid workflow meta: {exc}")

    catalog = _get_catalog()
    try:
        _, updated_meta = catalog.update_custom_workflow(workflow_id, meta, workflow=workflow)
        return updated_meta
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.delete("/workflows/custom/{workflow_id}")
async def delete_custom_workflow_route(workflow_id: str, delete_remote: bool = False):
    catalog = _get_catalog()
    try:
        deleted_meta = catalog.delete_custom_workflow(workflow_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc))

    remote_deleted = False
    if delete_remote and deleted_meta.remote_source_path:
        client = _require_comfy_cloud_client(deleted_meta.comfy_cloud_url or None)
        try:
            await client.delete_workflow(deleted_meta.remote_source_path)
            remote_deleted = True
        except Exception as exc:
            raise HTTPException(
                status_code=502,
                detail=f"Deleted locally, but failed to delete remote workflow on Comfy Cloud: {exc}",
            )
        finally:
            await client.close()

    return {"deleted": True, "workflow_id": workflow_id, "remote_deleted": remote_deleted}


@app.get("/workflows/{workflow_id}/inspect")
async def inspect_existing_workflow_route(workflow_id: str):
    from forgehub_backend.workflow_inspector import inspect_workflow

    catalog = _get_catalog()
    result = catalog.get_workflow(workflow_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Workflow not found")
    workflow, meta = result
    inspected = inspect_workflow(
        workflow,
        provider=meta.provider,
        name=meta.name,
        remote_source_path=meta.remote_source_path,
    )
    inspected["existing_meta"] = meta.model_dump()
    return inspected


@app.post("/workflows/{workflow_id}/clone")
async def clone_workflow_route(workflow_id: str, body: dict[str, Any] | None = None):
    payload = body or {}
    catalog = _get_catalog()
    try:
        workflow, cloned_meta = catalog.clone_workflow(
            workflow_id,
            new_name=str(payload.get("name") or ""),
            new_id=str(payload.get("id") or ""),
        )
        return {"workflow": workflow, "meta": cloned_meta.model_dump()}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/workflows/{workflow_id}")
async def get_workflow(workflow_id: str) -> WorkflowMeta:
    catalog = _get_catalog()
    result = catalog.get_workflow(workflow_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Workflow not found")
    return result[1]


@app.get("/workflows/{workflow_id}/raw")
async def get_workflow_raw(workflow_id: str):
    catalog = _get_catalog()
    result = catalog.get_workflow(workflow_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Workflow not found")
    return result[0]


def _chat_unavailable() -> bool:
    return not (SETTINGS.chat_base_url or SETTINGS.chat_llm_url)


@app.get("/chat/models")
async def chat_models():
    if _chat_unavailable():
        raise HTTPException(status_code=503, detail="Chat is disabled (set FORGEHUB_CHAT_LLM_URL or FORGEHUB_CHAT_BASE_URL)")
    try:
        return await CHAT_PROXY.models()
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Chat backend unavailable: {exc}")


@app.get("/chat/provider-models")
async def provider_models(url: str):
    """List model ids from an OpenAI-compatible provider (GET {url}/models)."""
    import aiohttp
    base = url.rstrip("/")
    headers = {}
    key = (SETTINGS.runpod_api_key if "api.runpod.ai" in url else "") or SETTINGS.chat_llm_key
    if key:
        headers["Authorization"] = f"Bearer {key}"
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15)) as s:
            async with s.get(f"{base}/models", headers=headers) as resp:
                if resp.status != 200:
                    raise HTTPException(status_code=resp.status, detail=f"Provider returned {resp.status}: {await resp.text()}")
                data = await resp.json()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Provider unreachable: {exc}")
    ids = [m.get("id") for m in data.get("data", []) if isinstance(m, dict) and m.get("id")]
    return {"models": sorted(ids)}


@app.post("/chat")
async def chat(request: ChatRequest) -> ChatResponse:
    if _chat_unavailable():
        raise HTTPException(status_code=503, detail="Chat is disabled (set FORGEHUB_CHAT_LLM_URL or FORGEHUB_CHAT_BASE_URL)")
    catalog = _get_catalog()
    graph = None
    if request.workflow_id:
        result = catalog.get_workflow(request.workflow_id)
        if result is None:
            raise HTTPException(status_code=404, detail="Workflow not found")
        workflow, meta = result
        graph = _build_chat_graph(workflow)
    if request.images:
        request = request.model_copy(update={"images": _resolve_chat_images(request.images)})
    try:
        return await CHAT_PROXY.chat(request, graph)
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Chat request failed: {exc}")


@app.post("/prompt/enhance")
async def prompt_enhance(request: EnhancePromptRequest) -> EnhancePromptResponse:
    if _chat_unavailable():
        raise HTTPException(
            status_code=503,
            detail="Prompt Assist is disabled (configure an LLM in Settings → Prompt Assist)",
        )
    catalog = _get_catalog()
    result = catalog.get_workflow(request.workflow_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Workflow not found")
    _, meta = result
    expanded_prompt = str(_expand_wildcards({"prompt": request.prompt}).get("prompt") or "")
    resolved_images = _resolve_chat_images(request.images) if request.images else []
    try:
        res = await enhance_prompt(
            expanded_prompt,
            meta,
            vl_preset=request.vl_preset,
            seconds=request.seconds,
            camera_tag=request.camera_tag,
            style_tag=request.style_tag,
            style=request.style,
            images=resolved_images,
            use_vision=request.use_vision,
            model=request.model,
        )
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Prompt enhancement failed: {exc}")
    return EnhancePromptResponse(
        prompt=expanded_prompt,
        enhanced_prompt=res.prompt,
        used_vision=res.used_vision,
        warning=res.warning,
    )


@app.post("/upload")
async def upload_image(file: UploadFile = File(...)):
    ct = file.content_type or ""
    if not (ct.startswith("image/") or ct.startswith("video/") or ct.startswith("audio/")):
        raise HTTPException(status_code=400, detail="Only image/video/audio uploads are supported")
    data = await file.read()
    if len(data) > SETTINGS.max_upload_mb * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File too large")
    if ct.startswith("video/") or ct.startswith("audio/"):
        filename = save_uploaded_b64(base64.b64encode(data).decode("ascii"), file.filename or "upload.mp4")
    else:
        b64 = base64.b64encode(data).decode("ascii")
        filename = save_uploaded_image(b64, file.filename or "upload.png")
    return {"filename": filename, "url": f"/outputs/{filename}?type=input"}


def _split_parameters(request: ExecuteRequest, meta: WorkflowMeta) -> tuple[dict[str, Any], dict[str, Any]]:
    """Split declared form params: target "job" → job input fields, "node:.."
    or undeclared colon keys → graph patches."""
    job_params: dict[str, Any] = {}
    node_params: dict[str, Any] = {}
    prompt_parts: list[str] = []
    prepend_parts: list[str] = []
    targets = {p.get("key"): p.get("target", "job") for p in meta.parameters if isinstance(p, dict)}
    prepends = {p.get("key") for p in meta.parameters if isinstance(p, dict) and p.get("prepend")}
    for key, value in request.parameters.items():
        target = targets.get(key)
        if target == "job":
            job_params[key] = value
        elif target == "prompt":
            if str(value) not in ("", "None"):
                (prepend_parts if key in prepends else prompt_parts).append(
                    re.sub(r"^\[[^\]]*\]\s*-\s*", "", str(value))
                )
        elif target and target.startswith("node:"):
            node_params[target[5:]] = value
        elif target and target.startswith(BYPASS_TARGET_PREFIX):
            job_params[f"enable_{target[len(BYPASS_TARGET_PREFIX):]}"] = value
        elif ":" in key and meta.schema_version < 2:
            # Legacy v1 fallback only; v2 metas must declare an explicit target.
            node_params[key] = value
        else:
            job_params[key] = value
    if prepend_parts or prompt_parts:
        primary = first_with_role(meta.parameters, ROLE_PRIMARY_PROMPT, meta.bypass_groups.keys())
        prompt_key = str((primary or {}).get("key") or "prompt")
        prompt_target = str(targets.get(prompt_key) or "")
        prompt_node_key = prompt_target[5:] if prompt_target.startswith("node:") else None
        base_prompt = (
            node_params.get(prompt_node_key, "")
            if prompt_node_key
            else job_params.get(prompt_key, "")
        )
        parts = [*prepend_parts]
        if base_prompt:
            parts.append(str(base_prompt).strip())
        if prompt_parts:
            parts.append("\n".join(prompt_parts))
        merged_prompt = "\n\n".join(parts)
        if prompt_node_key:
            node_params[prompt_node_key] = merged_prompt
        else:
            job_params[prompt_key] = merged_prompt
    return job_params, node_params


def _expand_wildcards(parameters: dict[str, Any]) -> dict[str, Any]:
    """Expand TagForge-style __wildcards__ and {a|b} groups in string params
    before the job leaves ForgeHub — works identically for direct and
    serverless backends."""
    from forgehub_backend.wildcards import WildcardLoader, get_wildcard_sources

    if not get_wildcard_sources():
        return parameters

    def _expand(value: Any) -> Any:
        if isinstance(value, str) and ("__" in value or ("{" in value and "|" in value)):
            return WildcardLoader.process(value, seed=secrets.randbits(62))
        return value

    expanded = {key: _expand(value) for key, value in parameters.items()}
    # LTX style select rides as its own param but the worker's handler predates
    # _job_style_text — fold it into the prompt here. Scoped by the __ltx/
    # marker so mmh3's handler-side style path is untouched.
    if "__ltx/" in str(parameters.get("style") or ""):
        stxt = re.sub(r"^\[[^\]]*\]\s*-\s*", "", str(expanded.get("style") or "")).strip()
        expanded.pop("style", None)
        if stxt:
            expanded["prompt"] = (stxt + "\n" + str(expanded.get("prompt") or "")).strip()
    return expanded


def _wildcard_op(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    except (FileNotFoundError, KeyError) as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/wildcards")
async def list_wildcards():
    from forgehub_backend.wildcards import WildcardLoader, get_wildcard_sources
    if not get_wildcard_sources():
        return {"wildcards": []}
    return {"wildcards": WildcardLoader.get_wildcards_list()}


@app.get("/wildcards/values")
async def wildcard_values(key: str = ""):
    from forgehub_backend.wildcards import WildcardLoader, get_wildcard_sources
    if not get_wildcard_sources():
        return {"values": []}
    key = key.strip().strip("_")
    if not key:
        return {"values": []}
    return {"values": WildcardLoader.get_wildcard_value(key) or []}


@app.get("/wildcards/tree")
async def wildcard_tree(
    q: str = "",
    search_content: bool = False,
    source: str = "all",
    prefix: str = "",
):
    from forgehub_backend import wildcard_store
    return _wildcard_op(
        wildcard_store.get_tree,
        query=q,
        search_content=search_content,
        source=source,
        prefix=prefix,
    )


@app.get("/wildcards/entry")
async def wildcard_entry(key: str = ""):
    from forgehub_backend import wildcard_store
    return _wildcard_op(wildcard_store.get_entry, key)


@app.put("/wildcards/entry")
async def save_wildcard_entry(request: WildcardEntrySaveRequest):
    from forgehub_backend import wildcard_store
    items = [it.model_dump() for it in request.items]
    return _wildcard_op(
        wildcard_store.save_entry,
        request.key,
        items,
        target_file=request.target_file,
    )


@app.delete("/wildcards/entry")
async def delete_wildcard_entry(key: str = ""):
    from forgehub_backend import wildcard_store
    return _wildcard_op(wildcard_store.delete_entry, key)


@app.post("/wildcards/entry/fork")
async def fork_wildcard_entry(request: WildcardForkRequest):
    from forgehub_backend import wildcard_store
    return _wildcard_op(
        wildcard_store.fork_entry,
        request.source_key,
        target_key=request.target_key,
    )


@app.post("/wildcards/entry/rename")
async def rename_wildcard_entry(request: WildcardRenameRequest):
    from forgehub_backend import wildcard_store
    return _wildcard_op(
        wildcard_store.rename_entry,
        request.old_key,
        request.new_key,
    )


@app.get("/wildcards/file")
async def read_wildcard_file(key: str = "", rel_path: str = ""):
    from forgehub_backend import wildcard_store
    return _wildcard_op(wildcard_store.read_raw_file, key=key, rel_path=rel_path)


@app.put("/wildcards/file")
async def write_wildcard_file(request: WildcardFileSaveRequest):
    from forgehub_backend import wildcard_store
    return _wildcard_op(wildcard_store.write_raw_file, request.rel_path, request.content)


@app.post("/wildcards/validate")
async def validate_wildcards(request: WildcardValidateRequest):
    from forgehub_backend import wildcard_store
    items = [it.model_dump() for it in request.items] if request.items is not None else None
    return _wildcard_op(
        wildcard_store.validate_content,
        request.mode,
        content=request.content,
        items=items,
        key=request.key,
    )


@app.post("/wildcards/preview")
async def preview_wildcards(request: WildcardPreviewRequest):
    from forgehub_backend import wildcard_store
    return _wildcard_op(
        wildcard_store.preview_expansion,
        request.template,
        count=request.count,
        seed=request.seed,
    )


@app.post("/wildcards/import")
async def import_wildcards_route(request: WildcardImportRequest):
    from forgehub_backend import wildcard_store
    return _wildcard_op(
        wildcard_store.import_wildcards,
        request.filename,
        request.content,
        target_namespace=request.target_namespace,
        conflict=request.conflict,
        apply_namespace_to_yaml=request.apply_namespace_to_yaml,
    )


@app.get("/wildcards/export")
async def export_wildcards_route(
    scope: str = "user_all",
    key: str = "",
    fmt: str = "yaml",
):
    from forgehub_backend import wildcard_store
    if scope not in ("key", "namespace", "user_all"):
        raise HTTPException(status_code=400, detail="Invalid export scope")
    if fmt not in ("yaml", "txt"):
        raise HTTPException(status_code=400, detail="Invalid export format")
    return _wildcard_op(
        wildcard_store.export_wildcards,
        scope=scope,
        key=key,
        fmt=fmt,
    )


@app.post("/wildcards/ai-generate")
async def ai_generate_wildcards_route(request: WildcardAiGenerateRequest):
    from forgehub_backend import wildcard_store
    if _chat_unavailable():
        raise HTTPException(
            status_code=503,
            detail="Prompt Assist is disabled (configure an LLM in Settings → Prompt Assist)",
        )
    try:
        return await wildcard_store.ai_generate_items(
            CHAT_PROXY,
            request.instruction,
            key=request.key,
            existing_items=request.existing_items,
            count=request.count,
            use_syntax=request.use_syntax,
            model=request.model,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"AI generation failed: {exc}")


def _is_seed_param(pkey: str | None, node_key: str | None) -> bool:
    return is_seed_name(pkey, node_key)


def _param_node_key(p: dict[str, Any], meta: WorkflowMeta) -> str | None:
    """Graph address (``<node_id>:<widget>``) of a param.

    v2 metas only trust ``target``; the colon-in-key fallback is legacy (v1).
    """
    ptarget = str(p.get("target") or "job")
    if ptarget.startswith("node:"):
        return ptarget[5:] or None
    pkey = p.get("key")
    if meta.schema_version < 2 and ":" in str(pkey or ""):
        return str(pkey)
    return None


async def _submit_single_job(
    backend,
    workflow: dict[str, Any],
    meta: WorkflowMeta,
    request: ExecuteRequest,
    endpoint_id: str,
    *,
    batch_id: str | None = None,
    batch_index: int | None = None,
    batch_total: int | None = None,
) -> str:
    raw_parameters = dict(request.parameters or {})
    expanded_req = request.model_copy(update={"parameters": _expand_wildcards(raw_parameters)})

    job_params, node_params = _split_parameters(expanded_req, meta)
    enhance_engine = str(job_params.pop("enhance_engine", "") or "").strip().lower()
    bypass_group_names = list(meta.bypass_groups.keys())
    enhancer_param = first_with_role(meta.parameters, ROLE_ENHANCER_TOGGLE, bypass_group_names)
    has_enhance_param = enhancer_param is not None
    enhance_key = str((enhancer_param or {}).get("key") or "enhance")
    pre_texts: dict[str, str] = {}

    enhance_disabled = has_enhance_param and (
        job_params.get(enhance_key) is False
        or str(job_params.get(enhance_key, "")).strip().lower() in ("false", "off", "0")
    )
    if enhance_engine == "prompt_assist" and not enhance_disabled:
        prompt_param = first_with_role(meta.parameters, ROLE_PRIMARY_PROMPT, bypass_group_names)
        prompt_target = str((prompt_param or {}).get("target") or "")
        prompt_node_key = prompt_target[5:] if prompt_target.startswith("node:") else None
        prompt_job_key = str((prompt_param or {}).get("key") or "prompt")
        prompt_text = str(
            (node_params.get(prompt_node_key) if prompt_node_key else job_params.get(prompt_job_key)) or ""
        ).strip()
        if prompt_text:
            if _chat_unavailable():
                raise HTTPException(
                    status_code=400,
                    detail="Prompt Assist is not configured — set an LLM in Settings → Prompt Assist or switch Enhancer to QwenVL.",
                )
            resolved_images = _resolve_chat_images(request.images) if (request.images and SETTINGS.enhancer_send_images) else []
            style_tag = next(
                (str(v) for k, v in node_params.items() if k.endswith(":style_tag") and v),
                "",
            )
            res = await enhance_prompt(
                prompt_text,
                meta,
                vl_preset=str(job_params.get("vl_preset") or ""),
                seconds=job_params.get("seconds"),
                camera_tag=str(job_params.get("camera_tag") or ""),
                style_tag=style_tag,
                style=str(job_params.get("style") or ""),
                images=resolved_images,
            )
            pre_texts["Prompt Assist (LLM)"] = res.prompt
            if res.warning:
                pre_texts["Prompt Assist (note)"] = res.warning
            if prompt_node_key:
                node_params[prompt_node_key] = res.prompt
            else:
                job_params[prompt_job_key] = res.prompt
        if has_enhance_param:
            # Skip remote QwenVL-Mod on the RunPod worker (passthrough=True).
            job_params[enhance_key] = False

    for p in meta.parameters:
        if not isinstance(p, dict):
            continue
        pkey = p.get("key")
        node_key = _param_node_key(p, meta)

        if p.get("splits"):
            raw_split_val = None
            if pkey and pkey in job_params:
                raw_split_val = job_params.pop(pkey)
            elif node_key and node_key in node_params:
                raw_split_val = node_params.pop(node_key)
            if raw_split_val is not None:
                m = re.match(r"^(\d+)[xX*](\d+)", str(raw_split_val))
                if m:
                    for split_dest, num_val in zip(p["splits"], (int(g) for g in m.groups())):
                        dest = str(split_dest).strip()
                        if not dest:
                            continue
                        if dest.startswith("node:"):
                            node_params[dest[5:]] = num_val
                        elif ":" in dest:
                            node_params[dest] = num_val
                        else:
                            job_params[dest] = num_val

        cast_mode = p.get("cast")
        if cast_mode in ("int", "float"):
            cast_fn = (lambda v: int(float(v))) if cast_mode == "int" else float
            if pkey and job_params.get(pkey) is not None:
                try:
                    job_params[pkey] = cast_fn(job_params[pkey])
                except (TypeError, ValueError):
                    pass
            if node_key and node_params.get(node_key) is not None:
                try:
                    node_params[node_key] = cast_fn(node_params[node_key])
                except (TypeError, ValueError):
                    pass

    resolved_seeds: dict[str, int] = {}
    for p in meta.parameters:
        if not isinstance(p, dict):
            continue
        pkey = p.get("key")
        if effective_role(p, bypass_group_names) != ROLE_RANDOM_SEED:
            continue
        node_key = _param_node_key(p, meta)
        if not node_key or node_key not in node_params:
            continue
        try:
            seed_val = int(float(node_params[node_key]))
        except (TypeError, ValueError):
            continue
        if seed_val < 0:
            rand_seed = secrets.randbelow(2**53)
            node_params[node_key] = rand_seed
            if pkey:
                resolved_seeds[str(pkey)] = rand_seed
    bypass = [
        nid for group, ids in meta.bypass_groups.items()
        if str(job_params.pop(f"enable_{group}", "on")).lower() in ("off", "false", "0")
        for nid in ids
    ]
    job_input: dict[str, Any] = {**request.extra_data, **job_params}
    if bypass:
        job_input["bypass_nodes"] = bypass
    job_input["workflow"] = meta.remote_file or f"{meta.id}.json"
    media_only, media_targets = runpod_media_only_plan(meta)
    if media_only:
        # Custom v2 graph fully resolved here: the worker must only inject media
        # (runpod-minimax-h3 handler skips its MMH3 heuristics in this mode).
        job_input["patch_mode"] = "media_only"
        if media_targets:
            job_input["media_targets"] = media_targets
    idx_tag = f"-b{batch_index}" if batch_index is not None else ""
    job_input["job_name"] = f"{meta.id}-{time.strftime('%m%d-%H%M%S')}{idx_tag}-{uuid.uuid4().hex[:6]}"
    if endpoint_id:
        job_input["endpoint_id"] = endpoint_id
    inputs_record: dict[str, Any] = {}
    if request.images:
        images_key = str(
            (first_with_role(meta.parameters, ROLE_MEDIA_IMAGE, bypass_group_names) or {}).get("key")
            or "images"
        )
        inputs_record["images"] = list(request.images)
        inputs_record["images_key"] = images_key
        if meta.public_endpoint and images_key != "images":
            job_input[images_key] = (
                request.images[0]
                if next((p.get("max") for p in meta.parameters
                         if isinstance(p, dict) and p.get("key") == images_key), 1) == 1
                else request.images
            )
        else:
            job_input["images"] = request.images
    if request.video:
        job_input["video"] = request.video
        inputs_record["video"] = request.video

    try:
        return await backend.queue(
            workflow, node_params, job_input, client_id=request.client_id,
            job_meta={
                "workflow": meta.id,
                "workflow_name": meta.name,
                "parameters": raw_parameters,
                "parameters_expanded": {**job_params, **resolved_seeds},
                "inputs": inputs_record,
                "texts": pre_texts,
                "batch_id": batch_id,
                "batch_index": batch_index,
                "batch_total": batch_total,
            },
            public_endpoint=meta.public_endpoint,
            provider=getattr(meta, "provider", "runpod"),
        )
    except Exception as exc:
        # Persist immediate submission errors so users can inspect and re-import them from history.
        try:
            now = time.time()
            backend.store.create_job(JobRecord(
                job_id=f"submit_err_{uuid.uuid4().hex[:10]}",
                workflow_id=meta.id,
                workflow_name=meta.name,
                endpoint_id=endpoint_id or "",
                provider=getattr(meta, "provider", "runpod"),
                status="error",
                remote_status="SUBMIT_FAILED",
                created_at=now,
                started_at=now,
                finished_at=now,
                elapsed_ms=0,
                error=str(exc),
                parameters=raw_parameters,
                parameters_expanded=job_params,
                inputs=inputs_record,
                batch_id=batch_id,
                batch_index=batch_index,
                batch_total=batch_total,
            ))
        except Exception:
            pass
        raise


def _make_batch_submitter(catalog: WorkflowCatalog, backend, batch: BatchRecord):
    result = catalog.get_workflow(batch.workflow_id)
    if result is None:
        return None
    workflow, meta = result
    req_data = dict(batch.request or {})
    base_req = ExecuteRequest(
        workflow_id=batch.workflow_id,
        parameters=dict(req_data.get("parameters") or {}),
        images=list(req_data.get("images") or []),
        video=req_data.get("video"),
        extra_data=dict(req_data.get("extra_data") or {}),
        client_id=req_data.get("client_id"),
    )

    async def _submit_iter(idx: int) -> str:
        return await _submit_single_job(
            backend,
            workflow,
            meta,
            base_req,
            batch.endpoint_id,
            batch_id=batch.batch_id,
            batch_index=idx,
            batch_total=batch.total_count,
        )

    return _submit_iter


@app.post("/execute")
async def execute(request: ExecuteRequest) -> ExecuteResponse:
    catalog = _get_catalog()
    result = catalog.get_workflow(request.workflow_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Workflow not found")
    workflow, meta = result
    if meta.format == "ui":
        raise HTTPException(status_code=422, detail="UI-format workflows are not supported; re-export the workflow in ComfyUI API format.")
    provider = getattr(meta, "provider", "runpod")
    if provider == "comfy_cloud":
        if not SETTINGS.comfy_cloud_api_key:
            raise HTTPException(
                status_code=400,
                detail="Comfy Cloud API key is not set — configure it in Settings → Comfy Cloud",
            )
    elif meta.requires_endpoint and not meta.endpoint_id and not meta.endpoint_name:
        raise HTTPException(status_code=400, detail=f"Workflow '{meta.id}' requires a dedicated RunPod endpoint — set endpoint_id in its meta.json")
    backend = app.state.backend
    endpoint_id = await _resolve_endpoint_id(meta)

    if request.repeat_count <= 1:
        try:
            job_id = await _submit_single_job(backend, workflow, meta, request, endpoint_id)
            return ExecuteResponse(prompt_id=job_id, status="queued", total_count=1)
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Execution failed: {exc}")

    # Multi-run batch (2..500): managed autonomously in the backend with controlled concurrency.
    batch_id = f"batch_{time.strftime('%m%d-%H%M%S')}_{uuid.uuid4().hex[:8]}"
    max_in_flight = request.max_in_flight or SETTINGS.batch_concurrency
    batch = BatchRecord(
        batch_id=batch_id,
        workflow_id=meta.id,
        workflow_name=meta.name,
        endpoint_id=endpoint_id or "",
        provider=provider,
        status="running",
        total_count=request.repeat_count,
        submitted_count=0,
        max_in_flight=max(1, min(50, int(max_in_flight))),
        created_at=time.time(),
        request={
            "parameters": dict(request.parameters or {}),
            "images": list(request.images or []),
            "video": request.video,
            "extra_data": dict(request.extra_data or {}),
            "client_id": request.client_id,
        },
    )
    submit_fn = _make_batch_submitter(catalog, backend, batch)
    backend.start_batch(batch, submit_fn)
    return ExecuteResponse(
        prompt_id=batch_id,
        status="queued",
        batch_id=batch_id,
        total_count=request.repeat_count,
    )


@app.get("/batches")
async def list_batches(status: str | None = None, limit: int = 50) -> BatchListResponse:
    batches, total = app.state.backend.store.list_batches(status=status, limit=limit)
    return BatchListResponse(batches=batches, total=total)


@app.post("/batches/{batch_id}/cancel")
async def cancel_batch(batch_id: str, cancel_active: bool = False) -> BatchRecord:
    rec = await app.state.backend.cancel_batch(batch_id, cancel_active=cancel_active)
    if rec is None:
        raise HTTPException(status_code=404, detail="Batch not found")
    return rec


@app.get("/jobs")
async def list_jobs(
    status: str | None = None,
    workflow_id: str | None = None,
    q: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> JobListResponse:
    jobs, total = app.state.backend.store.list_jobs(
        status=status,
        workflow_id=workflow_id,
        q=q,
        limit=limit,
        offset=offset,
        check_files=True,
    )
    return JobListResponse(jobs=jobs, total=total)


@app.get("/jobs/{job_id}")
async def get_job(job_id: str) -> JobRecord:
    rec = app.state.backend.store.get_job(job_id, check_files=True)
    if rec is None:
        raise HTTPException(status_code=404, detail="Job not found")
    return rec


@app.delete("/jobs/{job_id}")
async def delete_job(job_id: str, delete_files: bool = False):
    store = app.state.backend.store
    rec = store.get_job(job_id, check_files=False)
    if rec is None:
        raise HTTPException(status_code=404, detail="Job not found")
    if rec.status in ("queued", "in_progress", "downloading"):
        raise HTTPException(status_code=409, detail="Cancel the active job before deleting it from history")
    if delete_files:
        for o in rec.outputs:
            try:
                delete_output_file(o.filename, o.subfolder)
            except FileNotFoundError:
                pass
            store.delete_media_item(o.filename, o.subfolder)
    store.delete_job(job_id)
    return {"ok": True}


@app.get("/inputs/exists")
async def check_inputs_exist(names: list[str] = Query(default_factory=list)):
    """Check whether previously uploaded input files still exist in local storage."""
    result: dict[str, bool] = {}
    for name in names:
        if not name:
            continue
        if name.startswith(("http://", "https://", "data:")):
            result[name] = True
            continue
        try:
            result[name] = output_path(name, "", "input").is_file()
        except Exception:
            result[name] = False
    return {"exists": result}


@app.get("/execute/{prompt_id}/status")
async def execution_status(prompt_id: str, client_id: str | None = None) -> ExecutionStatus:
    try:
        return await app.state.backend.status(prompt_id)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Status check failed: {exc}")


@app.post("/execute/{prompt_id}/cancel")
async def cancel_execution(prompt_id: str):
    backend = app.state.backend
    if not hasattr(backend, "cancel"):
        raise HTTPException(status_code=501, detail="Backend does not support cancellation")
    try:
        await backend.cancel(prompt_id)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Cancel failed: {exc}")
    return {"ok": True}


_VIDEO_EXTS = (".mp4", ".webm", ".mov")
_AUDIO_EXTS = (".mp3", ".wav", ".m4a", ".ogg", ".flac", ".aac")


def _output_kind(name: str) -> str:
    lower = name.lower()
    if lower.endswith(_VIDEO_EXTS):
        return "video"
    if lower.endswith(_AUDIO_EXTS):
        return "audio"
    return "image"


@app.get("/outputs")
async def list_outputs(
    limit: int = 200,
    offset: int = 0,
    kind: str | None = None,
):
    limit = max(1, min(int(limit), SETTINGS.max_outputs_limit))
    offset = max(0, int(offset))
    kind_norm = (kind or "").strip().lower()
    if kind_norm in ("", "all"):
        kind_norm = ""

    base = SETTINGS.storage_dir / "outputs"
    if not base.is_dir():
        return {"outputs": [], "total": 0, "limit": limit, "offset": offset, "has_more": False}

    candidates: list[tuple[Path, Any]] = []
    for p in base.rglob("*"):
        if not p.is_file() or p.name.startswith(".") or is_sidecar_filename(p.name):
            continue
        if kind_norm and _output_kind(p.name) != kind_norm:
            continue
        try:
            candidates.append((p, p.stat()))
        except OSError:
            continue

    candidates.sort(key=lambda pair: pair[1].st_mtime, reverse=True)
    total = len(candidates)
    page = candidates[offset : offset + limit]

    try:
        enrich_map = _get_store().get_outputs_enrichment_map()
    except Exception:
        enrich_map = {}

    items = []
    for p, stat in page:
        rel = p.relative_to(base)
        sub = rel.parent.as_posix() if str(rel.parent) != "." else ""
        qs = f"?subfolder={quote(sub)}" if sub else ""
        enr = enrich_map.get((sub, p.name))
        is_vid = _output_kind(p.name) == "video"
        item = {
            "filename": p.name,
            "subfolder": sub,
            "type": "output",
            "url": f"/outputs/{quote(p.name)}{qs}",
            "size": stat.st_size,
            "mtime": stat.st_mtime,
            "is_favorite": bool(enr["is_favorite"]) if enr else False,
            "duration_s": enr["duration_s"] if enr else None,
            "width": enr["width"] if enr else None,
            "height": enr["height"] if enr else None,
            "has_audio": enr["has_audio"] if enr else None,
            "has_editor_project": (
                bool(enr["has_editor_project"])
                if enr
                else (is_vid and find_project_path_for(p) is not None)
            ),
            "job_id": enr["job_id"] if enr else None,
            "workflow_id": enr["workflow_id"] if enr else None,
            "workflow_name": enr["workflow_name"] if enr else None,
        }
        t_url = thumb_url(p.name, sub)
        if t_url:
            item["thumb"] = t_url
        items.append(item)
    return {
        "outputs": items,
        "total": total,
        "limit": limit,
        "offset": offset,
        "has_more": (offset + len(items)) < total,
    }


@app.get("/outputs/meta")
async def outputs_meta(limit: int = 30):
    """Prompt history — served from the unified JobStore (with legacy fallback)."""
    backend = getattr(app.state, "backend", None)
    if backend is not None and hasattr(backend, "store"):
        jobs, _ = backend.store.list_jobs(status="history", limit=limit, check_files=False)
        if jobs:
            entries = []
            for j in jobs:
                first_out = j.outputs[0] if j.outputs else None
                entries.append({
                    "job_id": j.job_id,
                    "filename": first_out.filename if first_out else "",
                    "subfolder": first_out.subfolder if first_out else "",
                    "workflow": j.workflow_id,
                    "workflow_name": j.workflow_name,
                    "status": j.status,
                    "prompt": str((j.parameters or {}).get("prompt") or ""),
                    "prompt_expanded": str((j.parameters_expanded or {}).get("prompt") or ""),
                    "parameters": j.parameters or {},
                    "texts": j.texts or {},
                    "created": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(j.created_at)),
                })
            return {"entries": entries}

    from forgehub_backend.files import read_output_meta
    base = SETTINGS.storage_dir / "outputs"
    if not base.is_dir():
        return {"entries": []}
    entries = []
    for p in sorted(base.rglob("*"), key=lambda x: x.stat().st_mtime, reverse=True):
        if not p.is_file() or p.name.startswith(".") or is_sidecar_filename(p.name):
            continue
        meta = read_output_meta(p)
        if not meta:
            continue
        rel = p.relative_to(base)
        params = meta.get("parameters") or {}
        entries.append({
            "filename": p.name,
            "subfolder": str(rel.parent) if str(rel.parent) != "." else "",
            "workflow": meta.get("workflow") or "",
            "prompt": str(params.get("prompt") or ""),
            "prompt_expanded": str(meta.get("prompt_expanded") or ""),
            "parameters": params,
            "texts": meta.get("texts") or {},
            "created": meta.get("created") or "",
        })
        if len(entries) >= limit:
            break
    return {"entries": entries}


@app.get("/outputs/{filename}/meta")
async def output_meta(filename: str, subfolder: str = ""):
    from forgehub_backend.files import output_path, read_output_meta
    try:
        path = output_path(filename, subfolder, "output")
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Output not found")
    meta = read_output_meta(path)
    if meta is None:
        raise HTTPException(status_code=404, detail="No embedded metadata")
    return meta


@app.get("/outputs/{filename}/job")
async def output_job(filename: str, subfolder: str = "") -> OutputJobResponse:
    from forgehub_backend.files import read_output_meta
    from forgehub_backend.job_store import JobStore, media_type_for

    sub = subfolder.replace("\\", "/").strip("/") if subfolder else ""
    backend = getattr(app.state, "backend", None)
    store = backend.store if backend is not None and hasattr(backend, "store") else JobStore()

    proj_filename: str | None = None
    try:
        file_path = output_path(filename, sub, "output")
    except (FileNotFoundError, ValueError):
        file_path = None
    if file_path is not None and file_path.is_file():
        proj_path = find_project_path_for(file_path)
        if proj_path is not None:
            proj_filename = proj_path.name

    rec = await asyncio.to_thread(store.find_job_by_output, filename, sub, True)
    if rec is not None:
        return OutputJobResponse(
            source="job_store",
            job=rec,
            has_editor_project=proj_filename is not None,
            project_filename=proj_filename,
        )

    if file_path is None or not file_path.is_file():
        return OutputJobResponse(source="none", job=None)
    path = file_path

    meta = await asyncio.to_thread(read_output_meta, path)
    if meta is None:
        return OutputJobResponse(
            source="none",
            job=None,
            has_editor_project=proj_filename is not None,
            project_filename=proj_filename,
        )

    wf_id = str(meta.get("workflow") or "unknown")
    wf_name = str(meta.get("workflow_name") or wf_id)
    catalog = getattr(app.state, "catalog", None)
    if catalog is not None:
        wf_res = catalog.get_workflow(wf_id)
        if wf_res is not None:
            wf_name = wf_res[1].name or wf_id

    stat = path.stat()
    params = meta.get("parameters") if isinstance(meta.get("parameters"), dict) else {}
    exp_prompt = meta.get("prompt_expanded")
    params_expanded = (
        {"prompt": exp_prompt}
        if isinstance(exp_prompt, str) and exp_prompt.strip()
        else {}
    )
    texts = {str(k): str(v) for k, v in (meta.get("texts") or {}).items()}
    created_ts = stat.st_mtime
    raw_created = meta.get("created")
    if isinstance(raw_created, str) and raw_created.strip():
        try:
            created_ts = datetime.fromisoformat(raw_created.strip().replace("Z", "+00:00")).timestamp()
        except ValueError:
            created_ts = stat.st_mtime

    qs = f"?subfolder={quote(sub)}" if sub else ""
    out = JobOutput(
        filename=filename,
        subfolder=sub,
        type="output",
        url=f"/outputs/{quote(filename)}{qs}",
        thumb=thumb_url(filename, sub),
        size=stat.st_size,
        mtime=stat.st_mtime,
        media_type=media_type_for(filename),
        exists=True,
    )
    synthetic = JobRecord(
        job_id=f"meta_{filename}",
        workflow_id=wf_id,
        workflow_name=wf_name,
        status="success",
        created_at=created_ts,
        finished_at=created_ts,
        parameters=params,
        parameters_expanded=params_expanded,
        inputs={},
        texts=texts,
        total_download_bytes=stat.st_size,
        bytes_downloaded=stat.st_size,
        files_done=1,
        files_total=1,
        outputs=[out],
    )
    return OutputJobResponse(
        source="embedded_meta",
        job=synthetic,
        has_editor_project=proj_filename is not None,
        project_filename=proj_filename,
    )


def _media_mime_type(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    mime_map = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".gif": "image/gif",
        ".mp4": "video/mp4",
        ".webm": "video/webm",
        ".mov": "video/quicktime",
        ".mkv": "video/x-matroska",
        ".mp3": "audio/mpeg",
        ".wav": "audio/wav",
        ".ogg": "audio/ogg",
        ".flac": "audio/flac",
        ".m4a": "audio/mp4",
    }
    return mime_map.get(ext, "application/octet-stream")


@app.get("/outputs/{filename}")
async def output_proxy(
    filename: str,
    subfolder: str = "",
    type: str = "output",
    download: bool = False,
):
    try:
        path = output_path(filename, subfolder, type)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Output not found")
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Output not found")
    return FileResponse(
        path=path,
        media_type=_media_mime_type(path.name),
        filename=path.name if download else None,
        content_disposition_type="attachment" if download else "inline",
    )


@app.get("/outputs/{filename}/thumb")
async def output_thumb(filename: str, subfolder: str = ""):
    try:
        thumb = await asyncio.to_thread(thumbnail_path, filename, subfolder)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Output not found")
    if thumb is None:
        raise HTTPException(status_code=404, detail="No thumbnail for this file type")
    return Response(content=thumb.read_bytes(), media_type="image/jpeg",
                    headers={"Cache-Control": "private, max-age=3600"})


@app.get("/library/items")
async def library_items(
    q: str | None = None,
    kind: str | None = None,
    favorite_only: bool = False,
    exclude_favorites: bool = False,
    workflow_id: str | None = None,
    subfolder: str | None = None,
    tag: str | None = None,
    collection_id: str | None = None,
    date_from: float | None = None,
    date_to: float | None = None,
    sort: str = "mtime_desc",
    limit: int = 100,
    offset: int = 0,
) -> LibraryListResponse:
    store = _get_store()
    max_lim = max(500, SETTINGS.max_outputs_limit)
    clamped_limit = max(1, min(int(limit), max_lim))
    clamped_offset = max(0, int(offset))
    items, total = await asyncio.to_thread(
        store.list_media_items,
        q=q,
        kind=kind,
        favorite_only=favorite_only,
        exclude_favorites=exclude_favorites,
        workflow_id=workflow_id,
        subfolder=subfolder,
        tag=tag,
        collection_id=collection_id,
        date_from=date_from,
        date_to=date_to,
        sort=sort,
        limit=clamped_limit,
        offset=clamped_offset,
    )
    return LibraryListResponse(
        items=[LibraryItem(**it) for it in items],
        total=total,
        limit=clamped_limit,
        offset=clamped_offset,
        has_more=(clamped_offset + len(items)) < total,
    )


@app.get("/library/facets")
async def library_facets() -> LibraryFacetsResponse:
    store = _get_store()
    data = await asyncio.to_thread(store.get_media_facets)
    return LibraryFacetsResponse(**data)


@app.get("/library/timeline")
async def library_timeline(
    q: str | None = None,
    kind: str | None = None,
    favorite_only: bool = False,
    exclude_favorites: bool = False,
    workflow_id: str | None = None,
    subfolder: str | None = None,
    tag: str | None = None,
    collection_id: str | None = None,
    tz_offset_minutes: int = 0,
) -> LibraryTimelineResponse:
    store = _get_store()
    data = await asyncio.to_thread(
        store.get_media_timeline,
        q=q,
        kind=kind,
        favorite_only=favorite_only,
        exclude_favorites=exclude_favorites,
        workflow_id=workflow_id,
        subfolder=subfolder,
        tag=tag,
        collection_id=collection_id,
        tz_offset_minutes=tz_offset_minutes,
    )
    return LibraryTimelineResponse(**data)


@app.post("/outputs/{filename}/reveal")
async def reveal_output_route(
    filename: str,
    subfolder: str = "",
    body: RevealOutputRequest | None = None,
) -> RevealOutputResponse:
    try:
        path = output_path(filename, subfolder, "output")
    except (FileNotFoundError, ValueError):
        raise HTTPException(status_code=404, detail="Output not found")
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Output not found")
    revealed = False
    if body and body.open_on_host:
        revealed = await asyncio.to_thread(reveal_path_on_host, path, is_dir=False)
    return RevealOutputResponse(path=str(path.resolve()), revealed=revealed)


@app.post("/library/open-outputs-dir")
async def open_outputs_dir_route(
    body: RevealOutputRequest | None = None,
) -> RevealOutputResponse:
    outputs_dir = (SETTINGS.storage_dir / "outputs").resolve()
    outputs_dir.mkdir(parents=True, exist_ok=True)
    revealed = False
    if body and body.open_on_host:
        revealed = await asyncio.to_thread(reveal_path_on_host, outputs_dir, is_dir=True)
    return RevealOutputResponse(path=str(outputs_dir), revealed=revealed)


@app.post("/outputs/{filename}/rename")
async def rename_output_route(
    filename: str,
    body: RenameOutputRequest,
    subfolder: str = "",
) -> LibraryItem:
    store = _get_store()
    wf_names = _workflow_names_map(getattr(app.state, "catalog", None))
    try:
        _, final_name = await asyncio.to_thread(rename_output_file, filename, body.new_name, subfolder)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Output not found")
    except FileExistsError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    updated = await asyncio.to_thread(
        store.rename_media_item,
        filename,
        final_name,
        subfolder,
        wf_names,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="Output not found")
    return LibraryItem(**updated)


@app.post("/library/export")
async def export_library_route(body: LibraryExportRequest) -> LibraryExportResponse:
    store = _get_store()
    pairs: list[tuple[str, str]]
    if body.scope == "favorites":
        favs = await asyncio.to_thread(store.get_favorite_keys)
        pairs = sorted(favs)
    elif body.scope == "collection":
        if not body.collection_id or not body.collection_id.strip():
            raise HTTPException(status_code=400, detail="collection_id is required for collection export")
        pairs = await asyncio.to_thread(store.get_collection_item_keys, body.collection_id.strip())
    else:
        pairs = [(it.subfolder, it.filename) for it in body.items]

    if not pairs:
        raise HTTPException(status_code=400, detail="No media items selected to export")

    try:
        res = await asyncio.to_thread(
            export_output_files,
            pairs,
            body.destination_dir,
            include_meta=body.include_meta,
            conflict=body.conflict,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    return LibraryExportResponse(**res)


@app.post("/library/reindex")
async def library_reindex(force: bool = False) -> ReindexResponse:
    store = _get_store()
    wf_names = _workflow_names_map(getattr(app.state, "catalog", None))
    stats = await asyncio.to_thread(store.sync_media_index, wf_names, force=force)
    return ReindexResponse(**stats)


@app.patch("/outputs/{filename}/favorite")
async def toggle_output_favorite(
    filename: str,
    body: FavoriteToggleRequest,
    subfolder: str = "",
) -> LibraryItem:
    store = _get_store()
    wf_names = _workflow_names_map(getattr(app.state, "catalog", None))
    updated = await asyncio.to_thread(
        store.set_media_favorite,
        filename,
        subfolder,
        body.favorite,
        wf_names,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="Output not found")
    return LibraryItem(**updated)


@app.post("/library/batch-favorite")
async def library_batch_favorite(body: BatchFavoriteRequest):
    store = _get_store()
    wf_names = _workflow_names_map(getattr(app.state, "catalog", None))
    pairs = [(it.filename, it.subfolder) for it in body.items]
    updated = await asyncio.to_thread(
        store.batch_set_media_favorite,
        pairs,
        body.favorite,
        wf_names,
    )
    return {"updated": updated, "favorite": body.favorite}


@app.patch("/outputs/{filename}/annotations")
async def update_output_annotations(
    filename: str,
    body: MediaAnnotationsRequest,
    subfolder: str = "",
) -> LibraryItem:
    store = _get_store()
    wf_names = _workflow_names_map(getattr(app.state, "catalog", None))
    updated = await asyncio.to_thread(
        store.update_media_annotations,
        filename,
        subfolder,
        notes=body.notes,
        tags=body.tags,
        workflow_names=wf_names,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="Output not found")
    return LibraryItem(**updated)


@app.post("/library/batch-tags")
async def library_batch_tags(body: BatchTagsRequest):
    store = _get_store()
    wf_names = _workflow_names_map(getattr(app.state, "catalog", None))
    pairs = [(it.filename, it.subfolder) for it in body.items]
    updated = await asyncio.to_thread(
        store.batch_update_media_tags,
        pairs,
        add_tags=body.add_tags,
        remove_tags=body.remove_tags,
        workflow_names=wf_names,
    )
    return {"updated": updated}


@app.post("/library/batch-annotations")
async def library_batch_annotations(body: BatchAnnotationsRequest):
    store = _get_store()
    wf_names = _workflow_names_map(getattr(app.state, "catalog", None))
    pairs = [(it.filename, it.subfolder) for it in body.items]
    updated = await asyncio.to_thread(
        store.batch_update_media_annotations,
        pairs,
        add_tags=body.add_tags,
        remove_tags=body.remove_tags,
        add_collection_ids=body.add_collection_ids,
        remove_collection_ids=body.remove_collection_ids,
        notes_mode=body.notes_mode,
        notes=body.notes,
        workflow_names=wf_names,
    )
    return {"updated": updated}


@app.get("/library/collections")
async def library_list_collections():
    store = _get_store()
    cols = await asyncio.to_thread(store.list_collections)
    return {"collections": [LibraryCollectionFacet(**c) for c in cols]}


@app.post("/library/collections")
async def library_create_collection(body: CollectionCreateRequest) -> LibraryCollectionFacet:
    store = _get_store()
    try:
        col = await asyncio.to_thread(store.create_collection, body.name, body.description)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return LibraryCollectionFacet(**col)


@app.patch("/library/collections/{collection_id}")
async def library_update_collection(
    collection_id: str,
    body: CollectionUpdateRequest,
) -> LibraryCollectionFacet:
    store = _get_store()
    try:
        col = await asyncio.to_thread(
            store.rename_collection,
            collection_id,
            body.name,
            body.description,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if col is None:
        raise HTTPException(status_code=404, detail="Collection not found")
    return LibraryCollectionFacet(**col)


@app.delete("/library/collections/{collection_id}")
async def library_delete_collection(collection_id: str):
    store = _get_store()
    deleted = await asyncio.to_thread(store.delete_collection, collection_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Collection not found")
    return {"ok": True}


@app.post("/library/collections/{collection_id}/items")
async def library_add_collection_items(
    collection_id: str,
    body: CollectionItemsRequest,
):
    store = _get_store()
    wf_names = _workflow_names_map(getattr(app.state, "catalog", None))
    pairs = [(it.filename, it.subfolder) for it in body.items]
    updated = await asyncio.to_thread(
        store.add_items_to_collection,
        collection_id,
        pairs,
        wf_names,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="Collection not found")
    return {"updated": updated}


@app.post("/library/collections/{collection_id}/items/remove")
async def library_remove_collection_items(
    collection_id: str,
    body: CollectionItemsRequest,
):
    store = _get_store()
    pairs = [(it.filename, it.subfolder) for it in body.items]
    removed = await asyncio.to_thread(
        store.remove_items_from_collection,
        collection_id,
        pairs,
    )
    if removed is None:
        raise HTTPException(status_code=404, detail="Collection not found")
    return {"removed": removed}


@app.delete("/outputs/{filename}")
async def delete_output(filename: str, subfolder: str = ""):
    try:
        delete_output_file(filename, subfolder)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Output not found")
    _get_store().delete_media_item(filename, subfolder)
    return {"ok": True}


@app.get("/video-editor/capabilities")
async def video_editor_capabilities() -> EditorCapabilitiesResponse:
    hw = await asyncio.to_thread(detect_hw_encoders)
    return EditorCapabilitiesResponse(
        hw_encoders=hw,
        default_hw=hw[0] if hw else "cpu",
        formats=["mp4", "webm", "gif", "webp"],
    )


@app.post("/video-editor/probe")
async def video_editor_probe(body: VideoProbeRequest) -> VideoProbeResponse:
    def _probe_all() -> list[VideoProbeItem]:
        results: list[VideoProbeItem] = []
        for item in body.items:
            sub = (item.subfolder or "").replace("\\", "/").strip("/")
            ftype = item.file_type or "output"
            try:
                path = output_path(item.filename, sub, ftype)
            except (FileNotFoundError, ValueError) as exc:
                results.append(
                    VideoProbeItem(
                        filename=item.filename,
                        subfolder=sub,
                        file_type=ftype,
                        error=str(exc),
                    )
                )
                continue
            info = probe_video(path, filename=item.filename, subfolder=sub, file_type=ftype)
            results.append(VideoProbeItem(**info))
        return results

    probed = await asyncio.to_thread(_probe_all)
    return VideoProbeResponse(items=probed)


@app.post("/video-editor/render")
async def video_editor_render(body: VideoRenderRequest) -> VideoRenderStatus:
    store = _get_store()
    wf_names = _workflow_names_map(getattr(app.state, "catalog", None))
    try:
        return await asyncio.to_thread(
            VIDEO_RENDER_MANAGER.start_render,
            body,
            store=store,
            workflow_names=wf_names,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/video-editor/jobs/{render_id}")
async def video_editor_status(render_id: str) -> VideoRenderStatus:
    status = VIDEO_RENDER_MANAGER.get_status(render_id)
    if status is None:
        raise HTTPException(status_code=404, detail="Render job not found")
    return status


@app.post("/video-editor/jobs/{render_id}/cancel")
async def video_editor_cancel(render_id: str) -> VideoRenderStatus:
    status = VIDEO_RENDER_MANAGER.cancel(render_id)
    if status is None:
        raise HTTPException(status_code=404, detail="Render job not found")
    return status


@app.get("/video-editor/jobs/{render_id}/download")
async def video_editor_download(render_id: str):
    res = VIDEO_RENDER_MANAGER.get_download_path(render_id)
    if res is None:
        raise HTTPException(status_code=404, detail="Rendered file not available")
    path, fname = res
    return FileResponse(
        path=path,
        media_type=_media_mime_type(fname),
        filename=fname,
        content_disposition_type="attachment",
    )


@app.get("/video-editor/jobs/{render_id}/project")
async def video_editor_job_project_download(render_id: str):
    res = VIDEO_RENDER_MANAGER.get_project_download_path(render_id)
    if res is None:
        raise HTTPException(status_code=404, detail="Project file not available")
    path, fname = res
    return FileResponse(
        path=path,
        media_type="application/json",
        filename=fname,
        content_disposition_type="attachment",
    )


@app.get("/video-editor/filmstrip")
async def video_editor_filmstrip(
    filename: str,
    subfolder: str = "",
    frames: int = Query(10, ge=4, le=20),
):
    try:
        sprite = await asyncio.to_thread(
            generate_filmstrip_sprite,
            filename,
            subfolder,
            frames,
        )
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Output not found")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    return FileResponse(
        path=sprite,
        media_type="image/jpeg",
        headers={"Cache-Control": "public, max-age=86400"},
    )


@app.post("/video-editor/extract-frame")
async def video_editor_extract_frame(body: VideoExtractFrameRequest) -> VideoExtractFrameResponse:
    store = _get_store()
    wf_names = _workflow_names_map(getattr(app.state, "catalog", None))
    try:
        return await asyncio.to_thread(
            extract_video_frame,
            body,
            store=store,
            workflow_names=wf_names,
            manager=VIDEO_RENDER_MANAGER,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.get("/video-editor/frames/{frame_id}")
async def video_editor_get_temp_frame(frame_id: str, download: bool = False):
    res = VIDEO_RENDER_MANAGER.get_temp_frame(frame_id)
    if res is None:
        raise HTTPException(status_code=404, detail="Frame not available")
    path, fname = res
    return FileResponse(
        path=path,
        media_type="image/png",
        filename=fname,
        content_disposition_type="attachment" if download else "inline",
    )


@app.get("/video-editor/projects")
async def video_editor_list_projects() -> EditorProjectListResponse:
    store = _get_store()
    autosave_raw, drafts_raw = await asyncio.to_thread(store.list_editor_projects)
    output_projects = await asyncio.to_thread(list_output_file_projects)
    return EditorProjectListResponse(
        autosave=EditorProjectSummary(**autosave_raw) if autosave_raw else None,
        drafts=[EditorProjectSummary(**d) for d in drafts_raw],
        output_projects=output_projects,
    )


@app.post("/video-editor/projects")
async def video_editor_save_project(body: EditorProjectSaveRequest) -> EditorProjectSummary:
    store = _get_store()
    seg_count, total_dur, thumb_fn, thumb_sub = extract_project_stats(body.project)
    payload = body.project.model_dump()
    payload["project_name"] = body.name.strip()
    payload["saved_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    try:
        saved = await asyncio.to_thread(
            store.save_editor_project,
            name=body.name,
            project=payload,
            project_id=body.project_id,
            is_autosave=False,
            thumbnail_filename=thumb_fn,
            thumbnail_subfolder=thumb_sub,
            segment_count=seg_count,
            total_duration_s=total_dur,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return EditorProjectSummary(**saved)


@app.put("/video-editor/autosave")
async def video_editor_save_autosave(body: EditorProjectPayload) -> EditorProjectSummary:
    store = _get_store()
    seg_count, total_dur, thumb_fn, thumb_sub = extract_project_stats(body)
    payload = body.model_dump()
    payload["saved_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    saved = await asyncio.to_thread(
        store.save_editor_project,
        name=body.project_name or "Autosave",
        project=payload,
        is_autosave=True,
        thumbnail_filename=thumb_fn,
        thumbnail_subfolder=thumb_sub,
        segment_count=seg_count,
        total_duration_s=total_dur,
    )
    return EditorProjectSummary(**saved)


@app.delete("/video-editor/autosave")
async def video_editor_clear_autosave():
    store = _get_store()
    await asyncio.to_thread(store.delete_editor_project, store.AUTOSAVE_PROJECT_ID)
    return {"ok": True}


@app.get("/video-editor/projects/from-output")
async def video_editor_load_from_output(
    filename: str,
    subfolder: str = "",
) -> EditorProjectLoadResponse:
    try:
        return await asyncio.to_thread(load_project_from_output, filename, subfolder)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/video-editor/projects/from-output/download")
async def video_editor_download_from_output(filename: str, subfolder: str = ""):
    sub = (subfolder or "").replace("\\", "/").strip("/")
    try:
        video_path = output_path(filename, sub, "output")
    except (FileNotFoundError, ValueError):
        raise HTTPException(status_code=404, detail="Output not found")
    if not video_path.is_file():
        raise HTTPException(status_code=404, detail="Output not found")
    proj_path = find_project_path_for(video_path)
    if proj_path is None or not proj_path.is_file():
        raise HTTPException(status_code=404, detail="No project file found for this video")
    return FileResponse(
        path=proj_path,
        media_type="application/json",
        filename=proj_path.name,
        content_disposition_type="attachment",
    )


@app.post("/video-editor/projects/import")
async def video_editor_import_project(
    body: EditorProjectImportRequest,
) -> EditorProjectLoadResponse:
    try:
        return await asyncio.to_thread(
            resolve_editor_project,
            body.project,
            source_kind="imported",
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/video-editor/projects/{project_id}")
async def video_editor_get_project(project_id: str) -> EditorProjectLoadResponse:
    store = _get_store()
    rec = await asyncio.to_thread(store.get_editor_project, project_id)
    if rec is None:
        raise HTTPException(status_code=404, detail="Project not found")
    kind = "autosave" if rec.get("source_kind") == "autosave" else "draft"
    try:
        return await asyncio.to_thread(
            resolve_editor_project,
            rec.get("project") or {},
            project_id=str(rec["project_id"]),
            name=str(rec["name"]),
            source_kind=kind,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.delete("/video-editor/projects/{project_id}")
async def video_editor_delete_project(project_id: str):
    store = _get_store()
    deleted = await asyncio.to_thread(store.delete_editor_project, project_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Project not found")
    return {"ok": True}


@app.post("/chat/actions")
async def apply_chat_actions(payload: dict[str, Any]):
    """Apply validated actions from chat response to a workflow and optionally execute."""
    workflow_id = payload.get("workflow_id")
    actions = payload.get("actions", [])
    if not workflow_id or not actions:
        raise HTTPException(status_code=400, detail="workflow_id and actions are required")

    catalog = _get_catalog()
    result = catalog.get_workflow(workflow_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Workflow not found")
    workflow, meta = result
    workflow = await _resolve_prompt(workflow, meta)
    workflow = copy.deepcopy(workflow)

    parameters = {}
    should_queue = False
    for action in actions:
        action_type = action.get("type")
        if action_type == "set_widget_value":
            node_id = action.get("node_id")
            widget = action.get("widget")
            value = action.get("value")
            if node_id is not None and widget:
                parameters[f"{node_id}:{widget}"] = value
        elif action_type == "set_node_mode":
            pass
        elif action_type == "queue_workflow":
            should_queue = True

    if not should_queue:
        return {"status": "patched", "parameters": parameters}

    backend = app.state.backend
    job_input = {}
    if SETTINGS.execution_mode == "serverless":
        job_input = {
            "workflow": meta.remote_file or f"{meta.id}.json",
            "job_name": f"{meta.id}-{time.strftime('%m%d-%H%M%S')}",
        }
        ep_id = await _resolve_endpoint_id(meta)
        if ep_id:
            job_input["endpoint_id"] = ep_id
    job_id = await backend.queue(workflow, parameters, job_input)
    return {
        "status": "queued",
        "prompt_id": job_id,
        "parameters": parameters,
    }


# Serve the built ForgeHub frontend last, so API routes keep precedence.
_frontend_dir = Path(SETTINGS.frontend_dir) if SETTINGS.frontend_dir else None
if _frontend_dir and _frontend_dir.is_dir() and (_frontend_dir / "index.html").exists():
    app.mount("/", StaticFiles(directory=str(_frontend_dir), html=True), name="frontend")


def parse_cli_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--data-dir", dest="data_dir", default=None)
    args, _ = parser.parse_known_args(argv)
    return args


if __name__ == "__main__":
    _args = parse_cli_args()
    if _args.data_dir is not None:
        os.environ["FORGEHUB_CLI_DATA_DIR"] = _args.data_dir
        resolve_and_load_data_dir(_args.data_dir)
    import uvicorn
    uvicorn.run(app, host=SETTINGS.app_host, port=SETTINGS.app_port, log_level=SETTINGS.log_level.lower())
