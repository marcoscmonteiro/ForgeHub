"""SQLite-backed job persistence and unified submission history."""

import concurrent.futures
import hashlib
import json
import os
import re
import sqlite3
import threading
import time
import urllib.parse
import uuid
from pathlib import Path
from typing import Any

from forgehub_backend.config import SETTINGS
from forgehub_backend.files import (
    IMAGE_THUMB_EXTS,
    VIDEO_THUMB_EXTS,
    find_project_path_for,
    is_sidecar_filename,
    output_path,
    probe_media_tech_info,
    read_output_meta,
    thumb_url,
)
from forgehub_backend.models import BatchRecord, JobOutput, JobRecord

ACTIVE_STATUSES = ("queued", "in_progress", "downloading")
TERMINAL_STATUSES = ("success", "error", "cancelled")
AUDIO_EXTS = (".mp3", ".wav", ".flac", ".ogg", ".m4a", ".aac")

_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS store_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS jobs (
    job_id TEXT PRIMARY KEY,
    workflow_id TEXT NOT NULL,
    workflow_name TEXT NOT NULL DEFAULT '',
    endpoint_id TEXT NOT NULL DEFAULT '',
    provider TEXT NOT NULL DEFAULT 'runpod',
    status TEXT NOT NULL,
    remote_status TEXT,
    created_at REAL NOT NULL,
    started_at REAL,
    finished_at REAL,
    elapsed_ms INTEGER,
    delay_ms INTEGER,
    execution_ms INTEGER,
    download_ms INTEGER,
    cost_usd REAL,
    error TEXT,
    parameters_json TEXT NOT NULL DEFAULT '{}',
    parameters_expanded_json TEXT NOT NULL DEFAULT '{}',
    inputs_json TEXT NOT NULL DEFAULT '{}',
    texts_json TEXT NOT NULL DEFAULT '{}',
    total_download_bytes INTEGER NOT NULL DEFAULT 0,
    bytes_downloaded INTEGER NOT NULL DEFAULT 0,
    bytes_total INTEGER,
    files_done INTEGER NOT NULL DEFAULT 0,
    files_total INTEGER NOT NULL DEFAULT 0,
    outputs_json TEXT NOT NULL DEFAULT '[]',
    batch_id TEXT,
    batch_index INTEGER,
    batch_total INTEGER
);

CREATE INDEX IF NOT EXISTS idx_jobs_created_at ON jobs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
CREATE INDEX IF NOT EXISTS idx_jobs_workflow_id ON jobs(workflow_id);

CREATE TABLE IF NOT EXISTS batches (
    batch_id TEXT PRIMARY KEY,
    workflow_id TEXT NOT NULL,
    workflow_name TEXT NOT NULL DEFAULT '',
    endpoint_id TEXT NOT NULL DEFAULT '',
    provider TEXT NOT NULL DEFAULT 'runpod',
    status TEXT NOT NULL,
    total_count INTEGER NOT NULL,
    submitted_count INTEGER NOT NULL DEFAULT 0,
    completed_count INTEGER NOT NULL DEFAULT 0,
    failed_count INTEGER NOT NULL DEFAULT 0,
    cancelled_count INTEGER NOT NULL DEFAULT 0,
    active_count INTEGER NOT NULL DEFAULT 0,
    max_in_flight INTEGER NOT NULL DEFAULT 1,
    created_at REAL NOT NULL,
    finished_at REAL,
    error TEXT,
    request_json TEXT NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_batches_created_at ON batches(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_batches_status ON batches(status);

CREATE TABLE IF NOT EXISTS job_outputs (
    subfolder TEXT NOT NULL DEFAULT '',
    filename TEXT NOT NULL,
    job_id TEXT NOT NULL,
    PRIMARY KEY (subfolder, filename, job_id)
);

CREATE INDEX IF NOT EXISTS idx_job_outputs_lookup ON job_outputs(subfolder, filename);

CREATE TABLE IF NOT EXISTS media_items (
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
    tags_text TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    meta_source TEXT NOT NULL DEFAULT 'none',
    duration_s REAL,
    width INTEGER,
    height INTEGER,
    has_audio INTEGER,
    has_editor_project INTEGER NOT NULL DEFAULT 0,
    probed_mtime REAL,
    UNIQUE(subfolder, filename)
);

CREATE INDEX IF NOT EXISTS idx_media_items_mtime ON media_items(mtime DESC);
CREATE INDEX IF NOT EXISTS idx_media_items_fav ON media_items(is_favorite, mtime DESC);
CREATE INDEX IF NOT EXISTS idx_media_items_type ON media_items(media_type, mtime DESC);
CREATE INDEX IF NOT EXISTS idx_media_items_wf ON media_items(workflow_id, mtime DESC);
CREATE INDEX IF NOT EXISTS idx_media_items_sub ON media_items(subfolder, mtime DESC);

CREATE TABLE IF NOT EXISTS media_tags (
    subfolder TEXT NOT NULL DEFAULT '',
    filename TEXT NOT NULL,
    tag TEXT NOT NULL,
    created_at REAL NOT NULL,
    PRIMARY KEY (subfolder, filename, tag)
);

CREATE INDEX IF NOT EXISTS idx_media_tags_tag ON media_tags(tag);

CREATE TABLE IF NOT EXISTS collections (
    collection_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_at REAL NOT NULL,
    updated_at REAL NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_collections_name_ci ON collections(LOWER(name));

CREATE TABLE IF NOT EXISTS collection_items (
    collection_id TEXT NOT NULL,
    subfolder TEXT NOT NULL DEFAULT '',
    filename TEXT NOT NULL,
    added_at REAL NOT NULL,
    PRIMARY KEY (collection_id, subfolder, filename)
);

CREATE INDEX IF NOT EXISTS idx_collection_items_file ON collection_items(subfolder, filename);

CREATE TABLE IF NOT EXISTS editor_projects (
    project_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    is_autosave INTEGER NOT NULL DEFAULT 0,
    project_json TEXT NOT NULL,
    thumbnail_filename TEXT NOT NULL DEFAULT '',
    thumbnail_subfolder TEXT NOT NULL DEFAULT '',
    segment_count INTEGER NOT NULL DEFAULT 0,
    total_duration_s REAL NOT NULL DEFAULT 0,
    created_at REAL NOT NULL,
    updated_at REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_editor_projects_updated ON editor_projects(is_autosave, updated_at DESC);

CREATE VIRTUAL TABLE IF NOT EXISTS media_fts USING fts5(
    filename,
    subfolder,
    workflow_id,
    workflow_name,
    prompt,
    prompt_expanded,
    parameters_text,
    texts_text,
    tags_text,
    notes,
    content='media_items',
    content_rowid='id',
    tokenize='unicode61'
);

CREATE TRIGGER IF NOT EXISTS media_items_ai AFTER INSERT ON media_items BEGIN
    INSERT INTO media_fts(
        rowid, filename, subfolder, workflow_id, workflow_name,
        prompt, prompt_expanded, parameters_text, texts_text, tags_text, notes
    ) VALUES (
        new.id, new.filename, new.subfolder, new.workflow_id, new.workflow_name,
        new.prompt, new.prompt_expanded, new.parameters_text, new.texts_text, new.tags_text, new.notes
    );
END;

CREATE TRIGGER IF NOT EXISTS media_items_ad AFTER DELETE ON media_items BEGIN
    INSERT INTO media_fts(
        media_fts, rowid, filename, subfolder, workflow_id, workflow_name,
        prompt, prompt_expanded, parameters_text, texts_text, tags_text, notes
    ) VALUES (
        'delete', old.id, old.filename, old.subfolder, old.workflow_id, old.workflow_name,
        old.prompt, old.prompt_expanded, old.parameters_text, old.texts_text, old.tags_text, old.notes
    );
END;

CREATE TRIGGER IF NOT EXISTS media_items_au AFTER UPDATE ON media_items BEGIN
    INSERT INTO media_fts(
        media_fts, rowid, filename, subfolder, workflow_id, workflow_name,
        prompt, prompt_expanded, parameters_text, texts_text, tags_text, notes
    ) VALUES (
        'delete', old.id, old.filename, old.subfolder, old.workflow_id, old.workflow_name,
        old.prompt, old.prompt_expanded, old.parameters_text, old.texts_text, old.tags_text, old.notes
    );
    INSERT INTO media_fts(
        rowid, filename, subfolder, workflow_id, workflow_name,
        prompt, prompt_expanded, parameters_text, texts_text, tags_text, notes
    ) VALUES (
        new.id, new.filename, new.subfolder, new.workflow_id, new.workflow_name,
        new.prompt, new.prompt_expanded, new.parameters_text, new.texts_text, new.tags_text, new.notes
    );
END;
"""

_BATCH_SCALAR_FIELDS = {
    "workflow_id",
    "workflow_name",
    "endpoint_id",
    "provider",
    "status",
    "total_count",
    "submitted_count",
    "completed_count",
    "failed_count",
    "cancelled_count",
    "active_count",
    "max_in_flight",
    "created_at",
    "finished_at",
    "error",
}

_JSON_FIELDS = {
    "parameters": "parameters_json",
    "parameters_expanded": "parameters_expanded_json",
    "inputs": "inputs_json",
    "texts": "texts_json",
    "outputs": "outputs_json",
}

_SCALAR_FIELDS = {
    "workflow_id",
    "workflow_name",
    "endpoint_id",
    "provider",
    "status",
    "remote_status",
    "created_at",
    "started_at",
    "finished_at",
    "elapsed_ms",
    "delay_ms",
    "execution_ms",
    "download_ms",
    "cost_usd",
    "error",
    "total_download_bytes",
    "bytes_downloaded",
    "bytes_total",
    "files_done",
    "files_total",
    "batch_id",
    "batch_index",
    "batch_total",
}


def media_type_for(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    if ext in VIDEO_THUMB_EXTS:
        return "video"
    if ext in AUDIO_EXTS:
        return "audio"
    if ext in IMAGE_THUMB_EXTS:
        return "image"
    return "file"


def _serialize_outputs(outputs: list[Any]) -> str:
    items = []
    for item in outputs:
        if isinstance(item, JobOutput):
            items.append(item.model_dump())
        elif hasattr(item, "model_dump"):
            d = item.model_dump()
            d.setdefault("media_type", media_type_for(d.get("filename", "")))
            d.setdefault("exists", True)
            items.append(d)
        elif isinstance(item, dict):
            d = dict(item)
            d.setdefault("media_type", media_type_for(d.get("filename", "")))
            d.setdefault("exists", True)
            items.append(d)
    return json.dumps(items, ensure_ascii=False)


def _normalize_subfolder(subfolder: str | None) -> str:
    if not subfolder:
        return ""
    return subfolder.replace("\\", "/").strip("/")


def _sync_job_outputs(conn: sqlite3.Connection, job_id: str, outputs: list[Any]) -> None:
    conn.execute("DELETE FROM job_outputs WHERE job_id = ?", (job_id,))
    rows: list[tuple[str, str, str]] = []
    for item in outputs or []:
        if isinstance(item, JobOutput) or hasattr(item, "filename"):
            fname = str(getattr(item, "filename", "") or "")
            sub = _normalize_subfolder(getattr(item, "subfolder", "") or "")
        elif isinstance(item, dict):
            fname = str(item.get("filename") or "")
            sub = _normalize_subfolder(str(item.get("subfolder") or ""))
        else:
            continue
        if fname:
            rows.append((sub, fname, job_id))
    if rows:
        conn.executemany(
            "INSERT OR IGNORE INTO job_outputs (subfolder, filename, job_id) VALUES (?, ?, ?)",
            rows,
        )


def _check_output_exists(filename: str, subfolder: str = "") -> bool:
    if not filename:
        return False
    try:
        return output_path(filename, subfolder, "output").is_file()
    except Exception:
        return False


def _flatten_searchable_dict(
    data: dict[str, Any] | None,
    *,
    exclude_keys: set[str] | None = None,
) -> str:
    if not isinstance(data, dict):
        return ""
    parts: list[str] = []
    excluded = exclude_keys or set()
    for k, v in data.items():
        ks = str(k)
        if ks in excluded or v is None or v == "":
            continue
        if isinstance(v, (dict, list)):
            vs = json.dumps(v, ensure_ascii=False)
        else:
            vs = str(v)
        if vs.startswith("data:") or (len(vs) > 2000 and " " not in vs):
            continue
        parts.append(f"{ks}: {vs}")
    return "\n".join(parts)


def _build_fts_query(raw: str) -> str:
    tokens: list[str] = []
    for phrase, bare in re.findall(r'"([^"]*)"|(\S+)', raw):
        if phrase:
            cleaned = phrase.replace('"', "").strip()
            if cleaned and any(ch.isalnum() for ch in cleaned):
                tokens.append(f'"{cleaned}"')
        elif bare:
            cleaned = bare.replace('"', "").strip()
            if cleaned and any(ch.isalnum() for ch in cleaned):
                tokens.append(f'"{cleaned}"*')
    return " AND ".join(tokens)


def _prompt_snippet(prompt: str, expanded: str, max_len: int = 160) -> str:
    text = (prompt or expanded or "").strip()
    if not text:
        return ""
    collapsed = " ".join(text.split())
    if len(collapsed) <= max_len:
        return collapsed
    return collapsed[: max_len - 1].rstrip() + "…"


def _normalize_tag(raw: str) -> str:
    cleaned = " ".join(str(raw or "").strip().lstrip("#").split()).lower()
    return cleaned[:64]


def _sync_media_tags_text(conn: sqlite3.Connection, sub: str, filename: str) -> None:
    rows = conn.execute(
        "SELECT tag FROM media_tags WHERE subfolder = ? AND filename = ? ORDER BY tag ASC",
        (sub, filename),
    ).fetchall()
    tags_text = " ".join(str(r["tag"]) for r in rows)
    conn.execute(
        "UPDATE media_items SET tags_text = ? WHERE subfolder = ? AND filename = ?",
        (tags_text, sub, filename),
    )


def _enrich_media_dicts(conn: sqlite3.Connection, items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not items:
        return items
    key_set = {(it["subfolder"], it["filename"]) for it in items}
    unique_names = list({it["filename"] for it in items})
    tags_map: dict[tuple[str, str], list[str]] = {}
    cols_map: dict[tuple[str, str], list[str]] = {}

    for i in range(0, len(unique_names), 400):
        chunk = unique_names[i : i + 400]
        placeholders = ",".join("?" for _ in chunk)
        for r in conn.execute(
            f"SELECT subfolder, filename, tag FROM media_tags WHERE filename IN ({placeholders}) ORDER BY tag ASC",
            chunk,
        ).fetchall():
            k = (str(r["subfolder"] or ""), str(r["filename"]))
            if k in key_set:
                tags_map.setdefault(k, []).append(str(r["tag"]))

        for r in conn.execute(
            f"SELECT subfolder, filename, collection_id FROM collection_items WHERE filename IN ({placeholders}) ORDER BY added_at ASC",
            chunk,
        ).fetchall():
            k = (str(r["subfolder"] or ""), str(r["filename"]))
            if k in key_set:
                cols_map.setdefault(k, []).append(str(r["collection_id"]))

    for it in items:
        k = (it["subfolder"], it["filename"])
        it["tags"] = tags_map.get(k, [])
        it["collection_ids"] = cols_map.get(k, [])
    return items


def _media_row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    fname = str(row["filename"])
    sub = str(row["subfolder"] or "")
    qs = f"?subfolder={urllib.parse.quote(sub)}" if sub else ""
    url = f"/outputs/{urllib.parse.quote(fname)}{qs}"
    t_url = thumb_url(fname, sub)
    keys = row.keys()
    return {
        "filename": fname,
        "subfolder": sub,
        "type": "output",
        "url": url,
        "remote_url": None,
        "thumb": t_url,
        "size": int(row["size"] or 0),
        "mtime": float(row["mtime"] or 0),
        "media_type": str(row["media_type"] or media_type_for(fname)),
        "is_favorite": bool(row["is_favorite"]),
        "favorited_at": row["favorited_at"],
        "job_id": row["job_id"],
        "workflow_id": str(row["workflow_id"] or ""),
        "workflow_name": str(row["workflow_name"] or ""),
        "prompt_snippet": _prompt_snippet(
            str(row["prompt"] or ""),
            str(row["prompt_expanded"] or ""),
        ),
        "meta_source": str(row["meta_source"] or "none"),
        "notes": str(row["notes"] or "") if "notes" in keys else "",
        "tags": [],
        "collection_ids": [],
        "duration_s": float(row["duration_s"]) if "duration_s" in keys and row["duration_s"] is not None else None,
        "width": int(row["width"]) if "width" in keys and row["width"] is not None else None,
        "height": int(row["height"]) if "height" in keys and row["height"] is not None else None,
        "has_audio": (bool(row["has_audio"]) if "has_audio" in keys and row["has_audio"] is not None else None),
        "has_editor_project": bool(row["has_editor_project"]) if "has_editor_project" in keys else False,
    }


def _extract_media_metadata(
    conn: sqlite3.Connection,
    path: Path,
    sub: str,
    filename: str,
    workflow_names: dict[str, str],
    job_row: sqlite3.Row | None = None,
) -> dict[str, Any]:
    if job_row is None:
        job_row = conn.execute(
            """
            SELECT j.*
            FROM jobs j
            JOIN job_outputs jo ON j.job_id = jo.job_id
            WHERE jo.subfolder = ? AND jo.filename = ?
            ORDER BY j.created_at DESC
            LIMIT 1
            """,
            (sub, filename),
        ).fetchone()

    if job_row is not None:
        try:
            params = json.loads(job_row["parameters_json"] or "{}")
        except Exception:
            params = {}
        try:
            params_exp = json.loads(job_row["parameters_expanded_json"] or "{}")
        except Exception:
            params_exp = {}
        try:
            texts = json.loads(job_row["texts_json"] or "{}")
        except Exception:
            texts = {}
        if not isinstance(params, dict):
            params = {}
        if not isinstance(params_exp, dict):
            params_exp = {}
        if not isinstance(texts, dict):
            texts = {}
        wf_id = str(job_row["workflow_id"] or "")
        wf_name = str(job_row["workflow_name"] or workflow_names.get(wf_id) or wf_id)
        return {
            "job_id": str(job_row["job_id"]),
            "workflow_id": wf_id,
            "workflow_name": wf_name,
            "prompt": str(params.get("prompt") or ""),
            "prompt_expanded": str(params_exp.get("prompt") or ""),
            "parameters_text": _flatten_searchable_dict(params, exclude_keys={"prompt"}),
            "texts_text": _flatten_searchable_dict(texts),
            "meta_source": "job_store",
        }

    meta = read_output_meta(path)
    if meta:
        sidecar = path.parent / f"{path.name}.meta.json"
        meta_source = "sidecar" if sidecar.is_file() else "embedded"
        params = meta.get("parameters") if isinstance(meta.get("parameters"), dict) else {}
        texts = meta.get("texts") if isinstance(meta.get("texts"), dict) else {}
        wf_id = str(meta.get("workflow") or "")
        wf_name = str(workflow_names.get(wf_id) or meta.get("workflow_name") or wf_id)
        return {
            "job_id": None,
            "workflow_id": wf_id,
            "workflow_name": wf_name,
            "prompt": str(params.get("prompt") or ""),
            "prompt_expanded": str(meta.get("prompt_expanded") or ""),
            "parameters_text": _flatten_searchable_dict(params, exclude_keys={"prompt"}),
            "texts_text": _flatten_searchable_dict(texts),
            "meta_source": meta_source,
        }

    return {
        "job_id": None,
        "workflow_id": "",
        "workflow_name": "",
        "prompt": "",
        "prompt_expanded": "",
        "parameters_text": "",
        "texts_text": "",
        "meta_source": "none",
    }


def _upsert_media_file_in_conn(
    conn: sqlite3.Connection,
    path: Path,
    sub: str,
    filename: str,
    workflow_names: dict[str, str],
    *,
    job_row: sqlite3.Row | None = None,
    stat: Any = None,
    probe_tech: bool = True,
) -> None:
    st = stat if stat is not None else path.stat()
    info = _extract_media_metadata(conn, path, sub, filename, workflow_names, job_row=job_row)
    mtype = media_type_for(filename)
    has_proj = 1 if find_project_path_for(path) is not None else 0
    if mtype == "image" or (probe_tech and mtype in ("video", "audio")):
        tech = probe_media_tech_info(path, mtype)
        probed_mt: float | None = float(st.st_mtime)
    else:
        tech = {"duration_s": None, "width": None, "height": None, "has_audio": None}
        probed_mt = None

    has_audio_int = None if tech["has_audio"] is None else (1 if tech["has_audio"] else 0)
    conn.execute(
        """
        INSERT INTO media_items (
            subfolder, filename, media_type, size, mtime, indexed_mtime,
            job_id, workflow_id, workflow_name,
            prompt, prompt_expanded, parameters_text, texts_text, meta_source,
            duration_s, width, height, has_audio, has_editor_project, probed_mtime
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(subfolder, filename) DO UPDATE SET
            media_type = excluded.media_type,
            size = excluded.size,
            mtime = excluded.mtime,
            indexed_mtime = excluded.indexed_mtime,
            job_id = excluded.job_id,
            workflow_id = excluded.workflow_id,
            workflow_name = excluded.workflow_name,
            prompt = excluded.prompt,
            prompt_expanded = excluded.prompt_expanded,
            parameters_text = excluded.parameters_text,
            texts_text = excluded.texts_text,
            meta_source = excluded.meta_source,
            duration_s = CASE
                WHEN excluded.probed_mtime IS NOT NULL THEN excluded.duration_s
                WHEN COALESCE(media_items.probed_mtime, -1) = excluded.mtime THEN media_items.duration_s
                ELSE NULL
            END,
            width = CASE
                WHEN excluded.probed_mtime IS NOT NULL THEN excluded.width
                WHEN COALESCE(media_items.probed_mtime, -1) = excluded.mtime THEN media_items.width
                ELSE NULL
            END,
            height = CASE
                WHEN excluded.probed_mtime IS NOT NULL THEN excluded.height
                WHEN COALESCE(media_items.probed_mtime, -1) = excluded.mtime THEN media_items.height
                ELSE NULL
            END,
            has_audio = CASE
                WHEN excluded.probed_mtime IS NOT NULL THEN excluded.has_audio
                WHEN COALESCE(media_items.probed_mtime, -1) = excluded.mtime THEN media_items.has_audio
                ELSE NULL
            END,
            has_editor_project = excluded.has_editor_project,
            probed_mtime = CASE
                WHEN excluded.probed_mtime IS NOT NULL THEN excluded.probed_mtime
                WHEN COALESCE(media_items.probed_mtime, -1) = excluded.mtime THEN media_items.probed_mtime
                ELSE NULL
            END
        """,
        (
            sub,
            filename,
            mtype,
            int(st.st_size),
            float(st.st_mtime),
            float(st.st_mtime),
            info["job_id"],
            info["workflow_id"],
            info["workflow_name"],
            info["prompt"],
            info["prompt_expanded"],
            info["parameters_text"],
            info["texts_text"],
            info["meta_source"],
            tech["duration_s"],
            tech["width"],
            tech["height"],
            has_audio_int,
            has_proj,
            probed_mt,
        ),
    )


_MEDIA_SORT_MAP = {
    "mtime_desc": "m.mtime DESC, m.id DESC",
    "mtime_asc": "m.mtime ASC, m.id ASC",
    "size_desc": "m.size DESC, m.mtime DESC",
    "duration_desc": "CASE WHEN m.duration_s IS NULL THEN 1 ELSE 0 END ASC, m.duration_s DESC, m.mtime DESC",
    "duration_asc": "CASE WHEN m.duration_s IS NULL THEN 1 ELSE 0 END ASC, m.duration_s ASC, m.mtime DESC",
    "name_asc": "LOWER(m.filename) ASC, m.mtime DESC",
    "favorited_desc": "m.is_favorite DESC, COALESCE(m.favorited_at, 0) DESC, m.mtime DESC",
}


def _row_to_record(row: sqlite3.Row, check_files: bool = True) -> JobRecord:
    raw_outputs = json.loads(row["outputs_json"] or "[]")
    outputs: list[JobOutput] = []
    for item in raw_outputs:
        if not isinstance(item, dict):
            continue
        fname = str(item.get("filename") or "")
        sub = str(item.get("subfolder") or "")
        exists = _check_output_exists(fname, sub) if check_files else bool(item.get("exists", True))
        qs = f"?subfolder={urllib.parse.quote(sub)}" if sub else ""
        url = item.get("url") or f"/outputs/{urllib.parse.quote(fname)}{qs}"
        t_url = item.get("thumb") if "thumb" in item else thumb_url(fname, sub)
        outputs.append(JobOutput(
            filename=fname,
            subfolder=sub,
            type=str(item.get("type") or "output"),
            url=url,
            remote_url=item.get("remote_url"),
            thumb=t_url,
            size=item.get("size"),
            mtime=item.get("mtime"),
            media_type=str(item.get("media_type") or media_type_for(fname)),
            exists=exists,
        ))
    return JobRecord(
        job_id=row["job_id"],
        workflow_id=row["workflow_id"],
        workflow_name=row["workflow_name"] or row["workflow_id"],
        endpoint_id=row["endpoint_id"] or "",
        provider=(row["provider"] if "provider" in row.keys() else None) or "runpod",
        status=row["status"],
        remote_status=row["remote_status"],
        created_at=float(row["created_at"]),
        started_at=row["started_at"],
        finished_at=row["finished_at"],
        elapsed_ms=row["elapsed_ms"],
        delay_ms=row["delay_ms"],
        execution_ms=row["execution_ms"],
        download_ms=row["download_ms"],
        cost_usd=row["cost_usd"],
        error=row["error"],
        parameters=json.loads(row["parameters_json"] or "{}"),
        parameters_expanded=json.loads(row["parameters_expanded_json"] or "{}"),
        inputs=json.loads(row["inputs_json"] or "{}"),
        texts=json.loads(row["texts_json"] or "{}"),
        total_download_bytes=int(row["total_download_bytes"] or 0),
        bytes_downloaded=int(row["bytes_downloaded"] or 0),
        bytes_total=row["bytes_total"],
        files_done=int(row["files_done"] or 0),
        files_total=int(row["files_total"] or 0),
        outputs=outputs,
        batch_id=row["batch_id"] if "batch_id" in row.keys() else None,
        batch_index=row["batch_index"] if "batch_index" in row.keys() else None,
        batch_total=row["batch_total"] if "batch_total" in row.keys() else None,
    )


def _row_to_batch(row: sqlite3.Row, include_request: bool = False) -> BatchRecord:
    return BatchRecord(
        batch_id=row["batch_id"],
        workflow_id=row["workflow_id"],
        workflow_name=row["workflow_name"] or row["workflow_id"],
        endpoint_id=row["endpoint_id"] or "",
        provider=(row["provider"] if "provider" in row.keys() else None) or "runpod",
        status=row["status"],
        total_count=int(row["total_count"]),
        submitted_count=int(row["submitted_count"] or 0),
        completed_count=int(row["completed_count"] or 0),
        failed_count=int(row["failed_count"] or 0),
        cancelled_count=int(row["cancelled_count"] or 0),
        active_count=int(row["active_count"] or 0),
        max_in_flight=int(row["max_in_flight"] or 1),
        created_at=float(row["created_at"]),
        finished_at=row["finished_at"],
        error=row["error"],
        request=json.loads(row["request_json"] or "{}") if include_request else {},
    )


class JobStore:
    """Thread-safe SQLite store for active jobs and historical submissions."""

    def __init__(self, db_path: Path | None = None):
        self._explicit_path = db_path
        self._lock = threading.RLock()
        self._initialized_paths: set[Path] = set()

    @property
    def db_path(self) -> Path:
        if self._explicit_path is not None:
            return self._explicit_path
        return (SETTINGS.storage_dir / "jobs.db").resolve()

    def _connect(self) -> sqlite3.Connection:
        path = self.db_path
        path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(path), timeout=10.0, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA synchronous=NORMAL")
        conn.execute("PRAGMA busy_timeout=5000")
        if path not in self._initialized_paths:
            conn.executescript(_SCHEMA_SQL)
            # Safe migration for pre-existing jobs.db files created before batch support.
            cols = {r["name"] for r in conn.execute("PRAGMA table_info(jobs)").fetchall()}
            for col_name, col_type in (
                ("batch_id", "TEXT"),
                ("batch_index", "INTEGER"),
                ("batch_total", "INTEGER"),
                ("provider", "TEXT NOT NULL DEFAULT 'runpod'"),
            ):
                if col_name not in cols:
                    conn.execute(f"ALTER TABLE jobs ADD COLUMN {col_name} {col_type}")
            batch_cols = {r["name"] for r in conn.execute("PRAGMA table_info(batches)").fetchall()}
            if "provider" not in batch_cols:
                conn.execute("ALTER TABLE batches ADD COLUMN provider TEXT NOT NULL DEFAULT 'runpod'")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_jobs_batch_id ON jobs(batch_id)")
            indexed = conn.execute(
                "SELECT value FROM store_meta WHERE key = 'job_outputs_indexed'"
            ).fetchone()
            if indexed is None:
                existing_rows = conn.execute("SELECT job_id, outputs_json FROM jobs").fetchall()
                for erow in existing_rows:
                    try:
                        parsed_outputs = json.loads(erow["outputs_json"] or "[]")
                    except Exception:
                        parsed_outputs = []
                    if isinstance(parsed_outputs, list):
                        _sync_job_outputs(conn, erow["job_id"], parsed_outputs)
                conn.execute(
                    "INSERT OR REPLACE INTO store_meta (key, value) VALUES ('job_outputs_indexed', ?)",
                    (str(int(time.time())),),
                )
            # Safe Phase 1 -> Phase 2 -> Phase 4 migration for media_items and media_fts.
            media_cols = {r["name"] for r in conn.execute("PRAGMA table_info(media_items)").fetchall()}
            for col_name, col_def in (
                ("tags_text", "TEXT NOT NULL DEFAULT ''"),
                ("notes", "TEXT NOT NULL DEFAULT ''"),
                ("duration_s", "REAL"),
                ("width", "INTEGER"),
                ("height", "INTEGER"),
                ("has_audio", "INTEGER"),
                ("has_editor_project", "INTEGER NOT NULL DEFAULT 0"),
                ("probed_mtime", "REAL"),
            ):
                if col_name not in media_cols:
                    conn.execute(f"ALTER TABLE media_items ADD COLUMN {col_name} {col_def}")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_media_items_duration ON media_items(duration_s DESC)")
            fts_cols = {r["name"] for r in conn.execute("PRAGMA table_info(media_fts)").fetchall()}
            if "notes" not in fts_cols or "tags_text" not in fts_cols:
                conn.executescript(
                    """
                    DROP TRIGGER IF EXISTS media_items_ai;
                    DROP TRIGGER IF EXISTS media_items_ad;
                    DROP TRIGGER IF EXISTS media_items_au;
                    DROP TABLE IF EXISTS media_fts;

                    CREATE VIRTUAL TABLE media_fts USING fts5(
                        filename,
                        subfolder,
                        workflow_id,
                        workflow_name,
                        prompt,
                        prompt_expanded,
                        parameters_text,
                        texts_text,
                        tags_text,
                        notes,
                        content='media_items',
                        content_rowid='id',
                        tokenize='unicode61'
                    );

                    CREATE TRIGGER media_items_ai AFTER INSERT ON media_items BEGIN
                        INSERT INTO media_fts(
                            rowid, filename, subfolder, workflow_id, workflow_name,
                            prompt, prompt_expanded, parameters_text, texts_text, tags_text, notes
                        ) VALUES (
                            new.id, new.filename, new.subfolder, new.workflow_id, new.workflow_name,
                            new.prompt, new.prompt_expanded, new.parameters_text, new.texts_text, new.tags_text, new.notes
                        );
                    END;

                    CREATE TRIGGER media_items_ad AFTER DELETE ON media_items BEGIN
                        INSERT INTO media_fts(
                            media_fts, rowid, filename, subfolder, workflow_id, workflow_name,
                            prompt, prompt_expanded, parameters_text, texts_text, tags_text, notes
                        ) VALUES (
                            'delete', old.id, old.filename, old.subfolder, old.workflow_id, old.workflow_name,
                            old.prompt, old.prompt_expanded, old.parameters_text, old.texts_text, old.tags_text, old.notes
                        );
                    END;

                    CREATE TRIGGER media_items_au AFTER UPDATE ON media_items BEGIN
                        INSERT INTO media_fts(
                            media_fts, rowid, filename, subfolder, workflow_id, workflow_name,
                            prompt, prompt_expanded, parameters_text, texts_text, tags_text, notes
                        ) VALUES (
                            'delete', old.id, old.filename, old.subfolder, old.workflow_id, old.workflow_name,
                            old.prompt, old.prompt_expanded, old.parameters_text, old.texts_text, old.tags_text, old.notes
                        );
                        INSERT INTO media_fts(
                            rowid, filename, subfolder, workflow_id, workflow_name,
                            prompt, prompt_expanded, parameters_text, texts_text, tags_text, notes
                        ) VALUES (
                            new.id, new.filename, new.subfolder, new.workflow_id, new.workflow_name,
                            new.prompt, new.prompt_expanded, new.parameters_text, new.texts_text, new.tags_text, new.notes
                        );
                    END;

                    INSERT INTO media_fts(media_fts) VALUES('rebuild');
                    """
                )
            conn.commit()
            self._initialized_paths.add(path)
        return conn

    def create_job(self, record: JobRecord) -> JobRecord:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    INSERT OR REPLACE INTO jobs (
                        job_id, workflow_id, workflow_name, endpoint_id, provider,
                        status, remote_status, created_at, started_at, finished_at,
                        elapsed_ms, delay_ms, execution_ms, download_ms, cost_usd, error,
                        parameters_json, parameters_expanded_json, inputs_json, texts_json,
                        total_download_bytes, bytes_downloaded, bytes_total,
                        files_done, files_total, outputs_json,
                        batch_id, batch_index, batch_total
                    ) VALUES (
                        ?, ?, ?, ?, ?,
                        ?, ?, ?, ?, ?,
                        ?, ?, ?, ?, ?, ?,
                        ?, ?, ?, ?,
                        ?, ?, ?,
                        ?, ?, ?,
                        ?, ?, ?
                    )
                    """,
                    (
                        record.job_id,
                        record.workflow_id,
                        record.workflow_name or record.workflow_id,
                        record.endpoint_id,
                        record.provider or "runpod",
                        record.status,
                        record.remote_status,
                        record.created_at,
                        record.started_at,
                        record.finished_at,
                        record.elapsed_ms,
                        record.delay_ms,
                        record.execution_ms,
                        record.download_ms,
                        record.cost_usd,
                        record.error,
                        json.dumps(record.parameters, ensure_ascii=False),
                        json.dumps(record.parameters_expanded, ensure_ascii=False),
                        json.dumps(record.inputs, ensure_ascii=False),
                        json.dumps(record.texts, ensure_ascii=False),
                        record.total_download_bytes,
                        record.bytes_downloaded,
                        record.bytes_total,
                        record.files_done,
                        record.files_total,
                        _serialize_outputs(record.outputs),
                        record.batch_id,
                        record.batch_index,
                        record.batch_total,
                    ),
                )
                _sync_job_outputs(conn, record.job_id, record.outputs)
                conn.commit()
            finally:
                conn.close()
        return record

    def update_job(self, job_id: str, **fields: Any) -> JobRecord | None:
        if not fields:
            return self.get_job(job_id)
        sets: list[str] = []
        values: list[Any] = []
        for key, val in fields.items():
            if key in _JSON_FIELDS:
                col = _JSON_FIELDS[key]
                sets.append(f"{col} = ?")
                if key == "outputs":
                    values.append(_serialize_outputs(val or []))
                else:
                    values.append(json.dumps(val or {}, ensure_ascii=False))
            elif key in _SCALAR_FIELDS:
                sets.append(f"{key} = ?")
                values.append(val)
        if not sets:
            return self.get_job(job_id)
        values.append(job_id)
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute(f"UPDATE jobs SET {', '.join(sets)} WHERE job_id = ?", values)
                if cur.rowcount > 0 and "outputs" in fields:
                    _sync_job_outputs(conn, job_id, fields["outputs"] or [])
                conn.commit()
                if cur.rowcount == 0:
                    return None
                row = conn.execute("SELECT * FROM jobs WHERE job_id = ?", (job_id,)).fetchone()
                return _row_to_record(row, check_files=False) if row else None
            finally:
                conn.close()

    def get_job(self, job_id: str, check_files: bool = True) -> JobRecord | None:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute("SELECT * FROM jobs WHERE job_id = ?", (job_id,)).fetchone()
                return _row_to_record(row, check_files=check_files) if row else None
            finally:
                conn.close()

    def find_job_by_output(
        self,
        filename: str,
        subfolder: str = "",
        check_files: bool = True,
    ) -> JobRecord | None:
        if not filename:
            return None
        sub = _normalize_subfolder(subfolder)
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    """
                    SELECT j.*
                    FROM jobs j
                    JOIN job_outputs jo ON j.job_id = jo.job_id
                    WHERE jo.subfolder = ? AND jo.filename = ?
                    ORDER BY j.created_at DESC
                    LIMIT 1
                    """,
                    (sub, filename),
                ).fetchone()
                return _row_to_record(row, check_files=check_files) if row else None
            finally:
                conn.close()

    def list_active_jobs(self) -> list[JobRecord]:
        with self._lock:
            conn = self._connect()
            try:
                placeholders = ",".join("?" for _ in ACTIVE_STATUSES)
                rows = conn.execute(
                    f"SELECT * FROM jobs WHERE status IN ({placeholders}) ORDER BY created_at DESC",
                    ACTIVE_STATUSES,
                ).fetchall()
                return [_row_to_record(r, check_files=False) for r in rows]
            finally:
                conn.close()

    def list_jobs(
        self,
        *,
        status: str | None = None,
        workflow_id: str | None = None,
        q: str | None = None,
        limit: int = 50,
        offset: int = 0,
        check_files: bool = True,
    ) -> tuple[list[JobRecord], int]:
        where: list[str] = []
        params: list[Any] = []
        if status and status != "all":
            if status == "active":
                placeholders = ",".join("?" for _ in ACTIVE_STATUSES)
                where.append(f"status IN ({placeholders})")
                params.extend(ACTIVE_STATUSES)
            elif status == "history":
                placeholders = ",".join("?" for _ in TERMINAL_STATUSES)
                where.append(f"status IN ({placeholders})")
                params.extend(TERMINAL_STATUSES)
            else:
                where.append("status = ?")
                params.append(status)
        if workflow_id:
            where.append("workflow_id = ?")
            params.append(workflow_id)
        if q and q.strip():
            like = f"%{q.strip().lower()}%"
            where.append(
                "("
                "LOWER(job_id) LIKE ? OR "
                "LOWER(workflow_id) LIKE ? OR "
                "LOWER(workflow_name) LIKE ? OR "
                "LOWER(parameters_json) LIKE ? OR "
                "LOWER(parameters_expanded_json) LIKE ? OR "
                "LOWER(texts_json) LIKE ? OR "
                "LOWER(COALESCE(error, '')) LIKE ? OR "
                "LOWER(outputs_json) LIKE ?"
                ")"
            )
            params.extend([like] * 8)

        clause = f"WHERE {' AND '.join(where)}" if where else ""
        limit = max(1, min(int(limit), 200))
        offset = max(0, int(offset))

        with self._lock:
            conn = self._connect()
            try:
                total = int(conn.execute(f"SELECT COUNT(*) FROM jobs {clause}", params).fetchone()[0])
                rows = conn.execute(
                    f"SELECT * FROM jobs {clause} ORDER BY created_at DESC LIMIT ? OFFSET ?",
                    [*params, limit, offset],
                ).fetchall()
                return [_row_to_record(r, check_files=check_files) for r in rows], total
            finally:
                conn.close()

    def delete_job(self, job_id: str) -> bool:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute("DELETE FROM job_outputs WHERE job_id = ?", (job_id,))
                cur = conn.execute("DELETE FROM jobs WHERE job_id = ?", (job_id,))
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()

    def count_records(self) -> dict[str, int]:
        with self._lock:
            path = self.db_path
            if not path.is_file():
                return {"jobs": 0, "batches": 0}
            conn = self._connect()
            try:
                jobs = int(conn.execute("SELECT COUNT(*) FROM jobs").fetchone()[0])
                batches = int(conn.execute("SELECT COUNT(*) FROM batches").fetchone()[0])
                return {"jobs": jobs, "batches": batches}
            finally:
                conn.close()

    def reset(self) -> None:
        """Delete and reinitialize the SQLite jobs/batches store cleanly."""
        with self._lock:
            path = self.db_path
            self._initialized_paths.discard(path)
            for candidate in (path, Path(f"{path}-wal"), Path(f"{path}-shm")):
                try:
                    candidate.unlink(missing_ok=True)
                except OSError:
                    pass
            if path.exists():
                # Fallback if Windows keeps an external lock on jobs.db
                conn = sqlite3.connect(str(path), timeout=10.0, check_same_thread=False)
                try:
                    conn.executescript(
                        "DELETE FROM editor_projects; DELETE FROM media_tags; DELETE FROM collection_items; DELETE FROM collections; DELETE FROM media_items; DELETE FROM job_outputs; DELETE FROM jobs; DELETE FROM batches; DELETE FROM store_meta;"
                    )
                    conn.commit()
                    conn.execute("VACUUM")
                finally:
                    conn.close()
            conn = self._connect()
            try:
                conn.execute(
                    "INSERT OR REPLACE INTO store_meta (key, value) VALUES ('legacy_migrated', ?)",
                    (str(int(time.time())),),
                )
                conn.commit()
            finally:
                conn.close()

    def migrate_legacy_outputs(self, workflow_names: dict[str, str] | None = None) -> int:
        """One-time import of pre-existing output files with embedded/sidecar metadata."""
        workflow_names = workflow_names or {}
        with self._lock:
            conn = self._connect()
            try:
                flag = conn.execute(
                    "SELECT value FROM store_meta WHERE key = 'legacy_migrated'"
                ).fetchone()
                if flag is not None:
                    return 0

                base = SETTINGS.storage_dir / "outputs"
                imported = 0
                if base.is_dir():
                    files = [
                        p for p in base.rglob("*")
                        if p.is_file() and not p.name.startswith(".") and not is_sidecar_filename(p.name)
                    ]
                    files.sort(key=lambda p: p.stat().st_mtime, reverse=True)
                    for p in files:
                        meta = read_output_meta(p)
                        if not meta:
                            continue
                        rel = p.relative_to(base)
                        sub = rel.parent.as_posix() if str(rel.parent) != "." else ""
                        stat = p.stat()
                        job_id = "legacy_" + hashlib.sha1(rel.as_posix().encode("utf-8")).hexdigest()[:12]
                        wf_id = str(meta.get("workflow") or "unknown")
                        wf_name = workflow_names.get(wf_id) or wf_id
                        params = meta.get("parameters") or {}
                        expanded_prompt = meta.get("prompt_expanded")
                        params_exp = {"prompt": expanded_prompt} if isinstance(expanded_prompt, str) and expanded_prompt.strip() else {}
                        texts = {str(k): str(v) for k, v in (meta.get("texts") or {}).items()}
                        qs = f"?subfolder={urllib.parse.quote(sub)}" if sub else ""
                        out = JobOutput(
                            filename=p.name,
                            subfolder=sub,
                            type="output",
                            url=f"/outputs/{urllib.parse.quote(p.name)}{qs}",
                            thumb=thumb_url(p.name, sub),
                            size=stat.st_size,
                            mtime=stat.st_mtime,
                            media_type=media_type_for(p.name),
                            exists=True,
                        )
                        conn.execute(
                            """
                            INSERT OR IGNORE INTO jobs (
                                job_id, workflow_id, workflow_name, endpoint_id,
                                status, remote_status, created_at, started_at, finished_at,
                                elapsed_ms, cost_usd, error,
                                parameters_json, parameters_expanded_json, inputs_json, texts_json,
                                total_download_bytes, bytes_downloaded, bytes_total,
                                files_done, files_total, outputs_json
                            ) VALUES (?, ?, ?, '', 'success', 'COMPLETED', ?, ?, ?, NULL, NULL, NULL, ?, ?, '{}', ?, ?, ?, ?, 1, 1, ?)
                            """,
                            (
                                job_id,
                                wf_id,
                                wf_name,
                                stat.st_mtime,
                                stat.st_mtime,
                                stat.st_mtime,
                                json.dumps(params, ensure_ascii=False),
                                json.dumps(params_exp, ensure_ascii=False),
                                json.dumps(texts, ensure_ascii=False),
                                stat.st_size,
                                stat.st_size,
                                stat.st_size,
                                _serialize_outputs([out]),
                            ),
                        )
                        _sync_job_outputs(conn, job_id, [out])
                        imported += 1

                conn.execute(
                    "INSERT OR REPLACE INTO store_meta (key, value) VALUES ('legacy_migrated', ?)",
                    (str(int(time.time())),),
                )
                conn.commit()
                return imported
            finally:
                conn.close()

    # --- Batch persistence ----------------------------------------------------

    def create_batch(self, batch: BatchRecord) -> BatchRecord:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    INSERT OR REPLACE INTO batches (
                        batch_id, workflow_id, workflow_name, endpoint_id, provider,
                        status, total_count, submitted_count, completed_count,
                        failed_count, cancelled_count, active_count, max_in_flight,
                        created_at, finished_at, error, request_json
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        batch.batch_id,
                        batch.workflow_id,
                        batch.workflow_name or batch.workflow_id,
                        batch.endpoint_id,
                        batch.provider or "runpod",
                        batch.status,
                        batch.total_count,
                        batch.submitted_count,
                        batch.completed_count,
                        batch.failed_count,
                        batch.cancelled_count,
                        batch.active_count,
                        batch.max_in_flight,
                        batch.created_at,
                        batch.finished_at,
                        batch.error,
                        json.dumps(batch.request, ensure_ascii=False),
                    ),
                )
                conn.commit()
            finally:
                conn.close()
        return batch

    def update_batch(self, batch_id: str, **fields: Any) -> BatchRecord | None:
        if not fields:
            return self.get_batch(batch_id)
        sets: list[str] = []
        values: list[Any] = []
        for key, val in fields.items():
            if key == "request":
                sets.append("request_json = ?")
                values.append(json.dumps(val or {}, ensure_ascii=False))
            elif key in _BATCH_SCALAR_FIELDS:
                sets.append(f"{key} = ?")
                values.append(val)
        if not sets:
            return self.get_batch(batch_id)
        values.append(batch_id)
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute(f"UPDATE batches SET {', '.join(sets)} WHERE batch_id = ?", values)
                conn.commit()
                if cur.rowcount == 0:
                    return None
                row = conn.execute("SELECT * FROM batches WHERE batch_id = ?", (batch_id,)).fetchone()
                return _row_to_batch(row) if row else None
            finally:
                conn.close()

    def get_batch(self, batch_id: str, include_request: bool = False) -> BatchRecord | None:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute("SELECT * FROM batches WHERE batch_id = ?", (batch_id,)).fetchone()
                return _row_to_batch(row, include_request=include_request) if row else None
            finally:
                conn.close()

    def sync_batch_stats(self, batch_id: str) -> dict[str, int]:
        """Recompute batch counters directly from the jobs table for exact consistency."""
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT status FROM jobs WHERE batch_id = ? ORDER BY batch_index ASC, created_at ASC",
                    (batch_id,),
                ).fetchall()
                active = completed = failed = cancelled = 0
                consecutive_failures = 0
                for r in rows:
                    st = r["status"]
                    if st in ACTIVE_STATUSES:
                        active += 1
                    elif st == "success":
                        completed += 1
                        consecutive_failures = 0
                    elif st == "error":
                        failed += 1
                        consecutive_failures += 1
                    elif st == "cancelled":
                        cancelled += 1
                conn.execute(
                    """
                    UPDATE batches
                    SET active_count = ?, completed_count = ?, failed_count = ?, cancelled_count = ?
                    WHERE batch_id = ?
                    """,
                    (active, completed, failed, cancelled, batch_id),
                )
                conn.commit()
                return {
                    "active": active,
                    "completed": completed,
                    "failed": failed,
                    "cancelled": cancelled,
                    "consecutive_failures": consecutive_failures,
                }
            finally:
                conn.close()

    def list_active_batches(self, include_request: bool = True) -> list[BatchRecord]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT * FROM batches WHERE status = 'running' ORDER BY created_at DESC"
                ).fetchall()
                return [_row_to_batch(r, include_request=include_request) for r in rows]
            finally:
                conn.close()

    def list_batches(
        self,
        *,
        status: str | None = None,
        limit: int = 50,
    ) -> tuple[list[BatchRecord], int]:
        where = ""
        params: list[Any] = []
        if status and status != "all":
            if status == "active":
                where = "WHERE status = 'running'"
            elif status == "history":
                where = "WHERE status != 'running'"
            else:
                where = "WHERE status = ?"
                params.append(status)
        limit = max(1, min(int(limit), 200))
        with self._lock:
            conn = self._connect()
            try:
                total = int(conn.execute(f"SELECT COUNT(*) FROM batches {where}", params).fetchone()[0])
                rows = conn.execute(
                    f"SELECT * FROM batches {where} ORDER BY created_at DESC LIMIT ?",
                    [*params, limit],
                ).fetchall()
                batch_ids = [r["batch_id"] for r in rows]
            finally:
                conn.close()
        for bid in batch_ids:
            self.sync_batch_stats(bid)
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    f"SELECT * FROM batches {where} ORDER BY created_at DESC LIMIT ?",
                    [*params, limit],
                ).fetchall()
                return [_row_to_batch(r, include_request=False) for r in rows], total
            finally:
                conn.close()

    def list_batch_active_job_ids(self, batch_id: str) -> list[str]:
        with self._lock:
            conn = self._connect()
            try:
                placeholders = ",".join("?" for _ in ACTIVE_STATUSES)
                rows = conn.execute(
                    f"SELECT job_id FROM jobs WHERE batch_id = ? AND status IN ({placeholders})",
                    [batch_id, *ACTIVE_STATUSES],
                ).fetchall()
                return [r["job_id"] for r in rows]
            finally:
                conn.close()

    # --- Media library index, FTS5 search & favorites -------------------------

    def sync_media_index(
        self,
        workflow_names: dict[str, str] | None = None,
        *,
        force: bool = False,
    ) -> dict[str, int]:
        wf_names = workflow_names or {}
        base = (SETTINGS.storage_dir / "outputs").resolve()
        with self._lock:
            conn = self._connect()
            try:
                existing: dict[tuple[str, str], tuple[int, float, str | None, str, int]] = {}
                for row in conn.execute(
                    "SELECT subfolder, filename, size, indexed_mtime, job_id, meta_source, has_editor_project FROM media_items"
                ).fetchall():
                    existing[(str(row["subfolder"] or ""), str(row["filename"]))] = (
                        int(row["size"] or 0),
                        float(row["indexed_mtime"] or 0.0),
                        row["job_id"],
                        str(row["meta_source"] or "none"),
                        int(row["has_editor_project"] or 0),
                    )

                if not base.is_dir():
                    removed = 0
                    if existing:
                        conn.execute("DELETE FROM media_tags")
                        conn.execute("DELETE FROM collection_items")
                        cur = conn.execute("DELETE FROM media_items")
                        removed = int(cur.rowcount or 0)
                        conn.commit()
                    return {"scanned": 0, "indexed": 0, "updated": 0, "removed": removed, "total": 0}

                latest_jobs: dict[tuple[str, str], str] = {}
                for jrow in conn.execute(
                    """
                    SELECT jo.subfolder, jo.filename, jo.job_id
                    FROM job_outputs jo
                    JOIN jobs j ON j.job_id = jo.job_id
                    ORDER BY j.created_at ASC
                    """
                ).fetchall():
                    latest_jobs[(str(jrow["subfolder"] or ""), str(jrow["filename"]))] = str(jrow["job_id"])

                scanned = 0
                indexed = 0
                updated = 0
                seen: set[tuple[str, str]] = set()
                inline_av_probes_left = 25

                for p in base.rglob("*"):
                    if not p.is_file() or p.name.startswith(".") or is_sidecar_filename(p.name):
                        continue
                    try:
                        st = p.stat()
                    except OSError:
                        continue
                    rel = p.relative_to(base)
                    sub = _normalize_subfolder(rel.parent.as_posix() if str(rel.parent) != "." else "")
                    fname = p.name
                    key = (sub, fname)
                    seen.add(key)
                    scanned += 1
                    mtype = media_type_for(fname)

                    prev = existing.get(key)
                    expected_job_id = latest_jobs.get(key)
                    if not force and prev is not None:
                        prev_size, prev_mtime, prev_job_id, _prev_src, prev_has_proj = prev
                        if (
                            prev_size == int(st.st_size)
                            and abs(prev_mtime - float(st.st_mtime)) < 1e-3
                            and (expected_job_id is None or prev_job_id == expected_job_id)
                        ):
                            curr_has_proj = 1 if (mtype == "video" and find_project_path_for(p) is not None) else 0
                            if curr_has_proj != prev_has_proj:
                                conn.execute(
                                    "UPDATE media_items SET has_editor_project = ? WHERE subfolder = ? AND filename = ?",
                                    (curr_has_proj, sub, fname),
                                )
                            continue

                    probe_inline = True
                    if mtype in ("video", "audio"):
                        if inline_av_probes_left > 0:
                            inline_av_probes_left -= 1
                        else:
                            probe_inline = False

                    _upsert_media_file_in_conn(
                        conn,
                        p,
                        sub,
                        fname,
                        wf_names,
                        stat=st,
                        probe_tech=probe_inline,
                    )
                    if prev is None:
                        indexed += 1
                    else:
                        updated += 1

                removed = 0
                for key in existing:
                    if key not in seen:
                        conn.execute(
                            "DELETE FROM media_tags WHERE subfolder = ? AND filename = ?",
                            key,
                        )
                        conn.execute(
                            "DELETE FROM collection_items WHERE subfolder = ? AND filename = ?",
                            key,
                        )
                        conn.execute(
                            "DELETE FROM media_items WHERE subfolder = ? AND filename = ?",
                            key,
                        )
                        removed += 1

                conn.commit()
                total = int(conn.execute("SELECT COUNT(*) FROM media_items").fetchone()[0])
                return {
                    "scanned": scanned,
                    "indexed": indexed,
                    "updated": updated,
                    "removed": removed,
                    "total": total,
                }
            finally:
                conn.close()

    def backfill_media_probes(self, max_workers: int = 4) -> int:
        """Probe media items missing technical metadata outside DB lock and persist results."""
        with self._lock:
            if not self.db_path.is_file():
                return 0
            conn = self._connect()
            try:
                rows = conn.execute(
                    """
                    SELECT subfolder, filename, media_type, mtime
                    FROM media_items
                    WHERE media_type IN ('video', 'audio', 'image')
                      AND (probed_mtime IS NULL OR ABS(probed_mtime - mtime) >= 1e-3)
                    """
                ).fetchall()
            finally:
                conn.close()

        if not rows:
            return 0

        tasks: list[tuple[str, str, str, float, Path]] = []
        for r in rows:
            sub = str(r["subfolder"] or "")
            fname = str(r["filename"] or "")
            mtype = str(r["media_type"] or "")
            mtime = float(r["mtime"] or 0.0)
            if not fname:
                continue
            try:
                path = output_path(fname, sub, "output")
            except (FileNotFoundError, ValueError):
                continue
            if path.is_file():
                tasks.append((sub, fname, mtype, mtime, path))

        if not tasks:
            return 0

        def _probe_one(item: tuple[str, str, str, float, Path]):
            sub, fname, mtype, mtime, path = item
            tech = probe_media_tech_info(path, mtype)
            has_proj = 1 if (mtype == "video" and find_project_path_for(path) is not None) else 0
            has_aud = None if tech["has_audio"] is None else (1 if tech["has_audio"] else 0)
            return (
                tech["duration_s"],
                tech["width"],
                tech["height"],
                has_aud,
                has_proj,
                mtime,
                sub,
                fname,
            )

        updates: list[tuple[Any, ...]] = []
        with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, min(8, int(max_workers)))) as pool:
            for res in pool.map(_probe_one, tasks):
                updates.append(res)

        if not updates:
            return 0

        with self._lock:
            conn = self._connect()
            try:
                conn.executemany(
                    """
                    UPDATE media_items
                    SET duration_s = ?,
                        width = ?,
                        height = ?,
                        has_audio = ?,
                        has_editor_project = ?,
                        probed_mtime = ?
                    WHERE subfolder = ? AND filename = ?
                    """,
                    updates,
                )
                conn.commit()
                return len(updates)
            finally:
                conn.close()

    def get_outputs_enrichment_map(self) -> dict[tuple[str, str], dict[str, Any]]:
        """Fast lookup of library technical & favorite metadata for /outputs enrichment."""
        with self._lock:
            if not self.db_path.is_file():
                return {}
            conn = self._connect()
            try:
                rows = conn.execute(
                    """
                    SELECT subfolder, filename, is_favorite, duration_s, width, height,
                           has_audio, has_editor_project, job_id, workflow_id, workflow_name
                    FROM media_items
                    """
                ).fetchall()
            finally:
                conn.close()
        out: dict[tuple[str, str], dict[str, Any]] = {}
        for r in rows:
            out[(str(r["subfolder"] or ""), str(r["filename"]))] = {
                "is_favorite": bool(r["is_favorite"]),
                "duration_s": float(r["duration_s"]) if r["duration_s"] is not None else None,
                "width": int(r["width"]) if r["width"] is not None else None,
                "height": int(r["height"]) if r["height"] is not None else None,
                "has_audio": (bool(r["has_audio"]) if r["has_audio"] is not None else None),
                "has_editor_project": bool(r["has_editor_project"]),
                "job_id": r["job_id"],
                "workflow_id": str(r["workflow_id"] or "") or None,
                "workflow_name": str(r["workflow_name"] or "") or None,
            }
        return out

    def upsert_media_file(
        self,
        filename: str,
        subfolder: str = "",
        *,
        workflow_names: dict[str, str] | None = None,
    ) -> bool:
        if not filename:
            return False
        sub = _normalize_subfolder(subfolder)
        try:
            path = output_path(filename, sub, "output")
        except (FileNotFoundError, ValueError):
            return False
        if not path.is_file():
            return False
        wf_names = workflow_names or {}
        with self._lock:
            conn = self._connect()
            try:
                _upsert_media_file_in_conn(conn, path, sub, filename, wf_names)
                conn.commit()
                return True
            finally:
                conn.close()

    def index_job_outputs(
        self,
        job_id: str,
        workflow_names: dict[str, str] | None = None,
    ) -> int:
        wf_names = workflow_names or {}
        with self._lock:
            conn = self._connect()
            try:
                job_row = conn.execute("SELECT * FROM jobs WHERE job_id = ?", (job_id,)).fetchone()
                if job_row is None:
                    return 0
                try:
                    raw_outputs = json.loads(job_row["outputs_json"] or "[]")
                except Exception:
                    raw_outputs = []
                count = 0
                for item in raw_outputs:
                    if not isinstance(item, dict):
                        continue
                    fname = str(item.get("filename") or "")
                    sub = _normalize_subfolder(str(item.get("subfolder") or ""))
                    if not fname:
                        continue
                    try:
                        path = output_path(fname, sub, "output")
                    except (FileNotFoundError, ValueError):
                        continue
                    if not path.is_file():
                        continue
                    _upsert_media_file_in_conn(conn, path, sub, fname, wf_names, job_row=job_row)
                    count += 1
                conn.commit()
                return count
            finally:
                conn.close()

    def delete_media_item(self, filename: str, subfolder: str = "") -> bool:
        sub = _normalize_subfolder(subfolder)
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    "DELETE FROM media_tags WHERE subfolder = ? AND filename = ?",
                    (sub, filename),
                )
                conn.execute(
                    "DELETE FROM collection_items WHERE subfolder = ? AND filename = ?",
                    (sub, filename),
                )
                cur = conn.execute(
                    "DELETE FROM media_items WHERE subfolder = ? AND filename = ?",
                    (sub, filename),
                )
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()

    def get_favorite_keys(self) -> set[tuple[str, str]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT subfolder, filename FROM media_items WHERE is_favorite = 1"
                ).fetchall()
                return {(str(r["subfolder"] or ""), str(r["filename"])) for r in rows}
            finally:
                conn.close()

    def set_media_favorite(
        self,
        filename: str,
        subfolder: str = "",
        favorite: bool = True,
        workflow_names: dict[str, str] | None = None,
    ) -> dict[str, Any] | None:
        if not filename:
            return None
        sub = _normalize_subfolder(subfolder)
        wf_names = workflow_names or {}
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT * FROM media_items WHERE subfolder = ? AND filename = ?",
                    (sub, filename),
                ).fetchone()
                if row is None:
                    try:
                        path = output_path(filename, sub, "output")
                    except (FileNotFoundError, ValueError):
                        return None
                    if not path.is_file():
                        return None
                    _upsert_media_file_in_conn(conn, path, sub, filename, wf_names)

                fav_val = 1 if favorite else 0
                fav_ts = time.time() if favorite else None
                conn.execute(
                    """
                    UPDATE media_items
                    SET is_favorite = ?, favorited_at = ?
                    WHERE subfolder = ? AND filename = ?
                    """,
                    (fav_val, fav_ts, sub, filename),
                )
                conn.commit()
                updated = conn.execute(
                    "SELECT * FROM media_items WHERE subfolder = ? AND filename = ?",
                    (sub, filename),
                ).fetchone()
                if not updated:
                    return None
                return _enrich_media_dicts(conn, [_media_row_to_dict(updated)])[0]
            finally:
                conn.close()

    # --- Video Editor Projects & Autosave ------------------------------------

    AUTOSAVE_PROJECT_ID = "__autosave__"

    @staticmethod
    def _editor_project_row_to_summary(row: sqlite3.Row) -> dict[str, Any]:
        is_auto = bool(row["is_autosave"])
        t_file = str(row["thumbnail_filename"] or "")
        t_sub = _normalize_subfolder(str(row["thumbnail_subfolder"] or ""))
        t_url = thumb_url(t_file, t_sub) if t_file else None
        return {
            "project_id": str(row["project_id"]),
            "name": str(row["name"]),
            "source_kind": "autosave" if is_auto else "draft",
            "thumbnail": t_url,
            "segment_count": int(row["segment_count"] or 0),
            "total_duration_s": float(row["total_duration_s"] or 0.0),
            "updated_at": float(row["updated_at"] or 0.0),
            "created_at": float(row["created_at"] or 0.0),
            "output_filename": None,
            "output_subfolder": "",
            "project_filename": None,
            "missing_count": 0,
        }

    def save_editor_project(
        self,
        *,
        name: str,
        project: dict[str, Any],
        project_id: str | None = None,
        is_autosave: bool = False,
        thumbnail_filename: str = "",
        thumbnail_subfolder: str = "",
        segment_count: int = 0,
        total_duration_s: float = 0.0,
    ) -> dict[str, Any]:
        clean_name = (name or "").strip()
        if is_autosave:
            pid = self.AUTOSAVE_PROJECT_ID
            clean_name = clean_name or "Autosave"
        else:
            if not clean_name:
                raise ValueError("Project name is required")
            pid = (project_id or "").strip() or f"proj_{uuid.uuid4().hex[:12]}"
            if pid == self.AUTOSAVE_PROJECT_ID:
                pid = f"proj_{uuid.uuid4().hex[:12]}"

        now = time.time()
        payload = json.dumps(project, ensure_ascii=False)
        t_sub = _normalize_subfolder(thumbnail_subfolder)

        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    INSERT INTO editor_projects (
                        project_id, name, is_autosave, project_json,
                        thumbnail_filename, thumbnail_subfolder,
                        segment_count, total_duration_s, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(project_id) DO UPDATE SET
                        name = excluded.name,
                        is_autosave = excluded.is_autosave,
                        project_json = excluded.project_json,
                        thumbnail_filename = excluded.thumbnail_filename,
                        thumbnail_subfolder = excluded.thumbnail_subfolder,
                        segment_count = excluded.segment_count,
                        total_duration_s = excluded.total_duration_s,
                        updated_at = excluded.updated_at
                    """,
                    (
                        pid,
                        clean_name[:120],
                        1 if is_autosave else 0,
                        payload,
                        str(thumbnail_filename or ""),
                        t_sub,
                        int(segment_count),
                        float(total_duration_s),
                        now,
                        now,
                    ),
                )
                conn.commit()
                row = conn.execute(
                    "SELECT * FROM editor_projects WHERE project_id = ?",
                    (pid,),
                ).fetchone()
                assert row is not None
                return self._editor_project_row_to_summary(row)
            finally:
                conn.close()

    def list_editor_projects(self) -> tuple[dict[str, Any] | None, list[dict[str, Any]]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT * FROM editor_projects ORDER BY is_autosave DESC, updated_at DESC"
                ).fetchall()
                autosave: dict[str, Any] | None = None
                drafts: list[dict[str, Any]] = []
                for row in rows:
                    summary = self._editor_project_row_to_summary(row)
                    if row["is_autosave"]:
                        autosave = summary
                    else:
                        drafts.append(summary)
                return autosave, drafts
            finally:
                conn.close()

    def get_editor_project(self, project_id: str) -> dict[str, Any] | None:
        pid = (project_id or "").strip()
        if not pid:
            return None
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT * FROM editor_projects WHERE project_id = ?",
                    (pid,),
                ).fetchone()
                if row is None:
                    return None
                try:
                    proj = json.loads(row["project_json"] or "{}")
                except Exception:
                    proj = {}
                summary = self._editor_project_row_to_summary(row)
                summary["project"] = proj
                return summary
            finally:
                conn.close()

    def delete_editor_project(self, project_id: str) -> bool:
        pid = (project_id or "").strip()
        if not pid:
            return False
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute(
                    "DELETE FROM editor_projects WHERE project_id = ?",
                    (pid,),
                )
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()

    def batch_set_media_favorite(
        self,
        items: list[tuple[str, str]],
        favorite: bool,
        workflow_names: dict[str, str] | None = None,
    ) -> int:
        if not items:
            return 0
        wf_names = workflow_names or {}
        fav_val = 1 if favorite else 0
        fav_ts = time.time() if favorite else None
        updated = 0
        with self._lock:
            conn = self._connect()
            try:
                for filename, subfolder in items:
                    if not filename:
                        continue
                    sub = _normalize_subfolder(subfolder)
                    row = conn.execute(
                        "SELECT id FROM media_items WHERE subfolder = ? AND filename = ?",
                        (sub, filename),
                    ).fetchone()
                    if row is None:
                        try:
                            path = output_path(filename, sub, "output")
                        except (FileNotFoundError, ValueError):
                            continue
                        if not path.is_file():
                            continue
                        _upsert_media_file_in_conn(conn, path, sub, filename, wf_names)
                    cur = conn.execute(
                        """
                        UPDATE media_items
                        SET is_favorite = ?, favorited_at = ?
                        WHERE subfolder = ? AND filename = ?
                        """,
                        (fav_val, fav_ts, sub, filename),
                    )
                    updated += int(cur.rowcount or 0)
                conn.commit()
                return updated
            finally:
                conn.close()

    @staticmethod
    def _build_media_where(
        *,
        kind: str | None = None,
        favorite_only: bool = False,
        exclude_favorites: bool = False,
        workflow_id: str | None = None,
        subfolder: str | None = None,
        tag: str | None = None,
        collection_id: str | None = None,
        date_from: float | None = None,
        date_to: float | None = None,
    ) -> tuple[list[str], list[Any]]:
        base_where: list[str] = []
        base_params: list[Any] = []
        kind_norm = (kind or "").strip().lower()
        if kind_norm in ("image", "video", "audio", "file"):
            base_where.append("m.media_type = ?")
            base_params.append(kind_norm)
        if favorite_only:
            base_where.append("m.is_favorite = 1")
        elif exclude_favorites:
            base_where.append("m.is_favorite = 0")
        if workflow_id is not None and workflow_id != "":
            if workflow_id == "__none__":
                base_where.append("m.workflow_id = ''")
            else:
                base_where.append("m.workflow_id = ?")
                base_params.append(workflow_id)
        if subfolder is not None and subfolder != "":
            if subfolder == "__root__":
                base_where.append("m.subfolder = ''")
            else:
                base_where.append("m.subfolder = ?")
                base_params.append(_normalize_subfolder(subfolder))
        if tag is not None and tag.strip():
            norm_tag = _normalize_tag(tag)
            if norm_tag:
                base_where.append(
                    "EXISTS (SELECT 1 FROM media_tags mt WHERE mt.subfolder = m.subfolder AND mt.filename = m.filename AND mt.tag = ?)"
                )
                base_params.append(norm_tag)
        if collection_id is not None and collection_id.strip():
            base_where.append(
                "EXISTS (SELECT 1 FROM collection_items ci WHERE ci.collection_id = ? AND ci.subfolder = m.subfolder AND ci.filename = m.filename)"
            )
            base_params.append(collection_id.strip())
        if date_from is not None:
            base_where.append("m.mtime >= ?")
            base_params.append(float(date_from))
        if date_to is not None:
            base_where.append("m.mtime <= ?")
            base_params.append(float(date_to))
        return base_where, base_params

    @staticmethod
    def _apply_media_search_clause(
        base_where: list[str],
        base_params: list[Any],
        raw_q: str,
        fts_q: str,
        use_fts: bool,
    ) -> tuple[str, list[str], list[Any]]:
        where = list(base_where)
        params = list(base_params)
        join_sql = ""
        if raw_q:
            if use_fts and fts_q:
                join_sql = "JOIN media_fts ON media_fts.rowid = m.id"
                where.append("media_fts MATCH ?")
                params.append(fts_q)
            else:
                like = f"%{raw_q.lower()}%"
                where.append(
                    "("
                    "LOWER(m.filename) LIKE ? OR "
                    "LOWER(m.subfolder) LIKE ? OR "
                    "LOWER(m.workflow_id) LIKE ? OR "
                    "LOWER(m.workflow_name) LIKE ? OR "
                    "LOWER(m.prompt) LIKE ? OR "
                    "LOWER(m.prompt_expanded) LIKE ? OR "
                    "LOWER(m.parameters_text) LIKE ? OR "
                    "LOWER(m.texts_text) LIKE ? OR "
                    "LOWER(m.tags_text) LIKE ? OR "
                    "LOWER(m.notes) LIKE ?"
                    ")"
                )
                params.extend([like] * 10)
        return join_sql, where, params

    def list_media_items(
        self,
        *,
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
    ) -> tuple[list[dict[str, Any]], int]:
        max_lim = max(500, int(SETTINGS.max_outputs_limit))
        limit = max(1, min(int(limit), max_lim))
        offset = max(0, int(offset))
        order_sql = _MEDIA_SORT_MAP.get(sort, _MEDIA_SORT_MAP["mtime_desc"])

        base_where, base_params = self._build_media_where(
            kind=kind,
            favorite_only=favorite_only,
            exclude_favorites=exclude_favorites,
            workflow_id=workflow_id,
            subfolder=subfolder,
            tag=tag,
            collection_id=collection_id,
            date_from=date_from,
            date_to=date_to,
        )

        raw_q = (q or "").strip()
        fts_q = _build_fts_query(raw_q) if raw_q else ""

        def _run_query(use_fts: bool) -> tuple[list[dict[str, Any]], int]:
            join_sql, where, params = self._apply_media_search_clause(
                base_where, base_params, raw_q, fts_q, use_fts
            )

            clause = f"WHERE {' AND '.join(where)}" if where else ""
            with self._lock:
                conn = self._connect()
                try:
                    total = int(
                        conn.execute(
                            f"SELECT COUNT(*) FROM media_items m {join_sql} {clause}",
                            params,
                        ).fetchone()[0]
                    )
                    rows = conn.execute(
                        f"SELECT m.* FROM media_items m {join_sql} {clause} ORDER BY {order_sql} LIMIT ? OFFSET ?",
                        [*params, limit, offset],
                    ).fetchall()
                    dicts = [_media_row_to_dict(r) for r in rows]
                    return _enrich_media_dicts(conn, dicts), total
                finally:
                    conn.close()

        if raw_q and fts_q:
            try:
                return _run_query(use_fts=True)
            except sqlite3.OperationalError:
                return _run_query(use_fts=False)
        return _run_query(use_fts=False)

    def get_media_facets(self) -> dict[str, Any]:
        with self._lock:
            conn = self._connect()
            try:
                agg = conn.execute(
                    """
                    SELECT
                        COUNT(*) AS total,
                        COALESCE(SUM(size), 0) AS total_bytes,
                        COALESCE(SUM(CASE WHEN is_favorite = 1 THEN 1 ELSE 0 END), 0) AS favorites,
                        COALESCE(SUM(CASE WHEN workflow_id = '' THEN 1 ELSE 0 END), 0) AS unlinked_count
                    FROM media_items
                    """
                ).fetchone()

                by_kind: dict[str, int] = {"image": 0, "video": 0, "audio": 0, "file": 0}
                for row in conn.execute(
                    "SELECT media_type, COUNT(*) AS cnt FROM media_items GROUP BY media_type"
                ).fetchall():
                    mt = str(row["media_type"] or "file")
                    by_kind[mt] = int(row["cnt"] or 0)

                workflows = [
                    {
                        "workflow_id": str(r["workflow_id"]),
                        "workflow_name": str(r["workflow_name"] or r["workflow_id"]),
                        "count": int(r["cnt"] or 0),
                    }
                    for r in conn.execute(
                        """
                        SELECT workflow_id, MAX(workflow_name) AS workflow_name, COUNT(*) AS cnt
                        FROM media_items
                        WHERE workflow_id != ''
                        GROUP BY workflow_id
                        ORDER BY cnt DESC, workflow_name ASC
                        """
                    ).fetchall()
                ]

                subfolders = [
                    {
                        "subfolder": str(r["subfolder"]),
                        "count": int(r["cnt"] or 0),
                    }
                    for r in conn.execute(
                        """
                        SELECT subfolder, COUNT(*) AS cnt
                        FROM media_items
                        WHERE subfolder != ''
                        GROUP BY subfolder
                        ORDER BY subfolder ASC
                        """
                    ).fetchall()
                ]

                tags = [
                    {
                        "tag": str(r["tag"]),
                        "count": int(r["cnt"] or 0),
                    }
                    for r in conn.execute(
                        """
                        SELECT mt.tag, COUNT(*) AS cnt
                        FROM media_tags mt
                        JOIN media_items m ON m.subfolder = mt.subfolder AND m.filename = mt.filename
                        GROUP BY mt.tag
                        ORDER BY cnt DESC, mt.tag ASC
                        """
                    ).fetchall()
                ]

                collections = [
                    {
                        "collection_id": str(r["collection_id"]),
                        "name": str(r["name"]),
                        "description": str(r["description"] or ""),
                        "count": int(r["cnt"] or 0),
                    }
                    for r in conn.execute(
                        """
                        SELECT c.collection_id, c.name, c.description, COUNT(m.id) AS cnt
                        FROM collections c
                        LEFT JOIN collection_items ci ON ci.collection_id = c.collection_id
                        LEFT JOIN media_items m ON m.subfolder = ci.subfolder AND m.filename = ci.filename
                        GROUP BY c.collection_id
                        ORDER BY LOWER(c.name) ASC
                        """
                    ).fetchall()
                ]

                return {
                    "total": int(agg["total"] or 0),
                    "total_bytes": int(agg["total_bytes"] or 0),
                    "favorites": int(agg["favorites"] or 0),
                    "by_kind": by_kind,
                    "workflows": workflows,
                    "subfolders": subfolders,
                    "tags": tags,
                    "collections": collections,
                    "unlinked_count": int(agg["unlinked_count"] or 0),
                }
            finally:
                conn.close()

    def get_media_timeline(
        self,
        *,
        q: str | None = None,
        kind: str | None = None,
        favorite_only: bool = False,
        exclude_favorites: bool = False,
        workflow_id: str | None = None,
        subfolder: str | None = None,
        tag: str | None = None,
        collection_id: str | None = None,
        tz_offset_minutes: int = 0,
    ) -> dict[str, Any]:
        clamped_tz = max(-840, min(840, int(tz_offset_minutes)))
        offset_sec = clamped_tz * 60

        base_where, base_params = self._build_media_where(
            kind=kind,
            favorite_only=favorite_only,
            exclude_favorites=exclude_favorites,
            workflow_id=workflow_id,
            subfolder=subfolder,
            tag=tag,
            collection_id=collection_id,
        )
        base_where.append("m.mtime > 0")

        raw_q = (q or "").strip()
        fts_q = _build_fts_query(raw_q) if raw_q else ""

        def _run_query(use_fts: bool) -> list[sqlite3.Row]:
            join_sql, where, params = self._apply_media_search_clause(
                base_where, base_params, raw_q, fts_q, use_fts
            )
            clause = f"WHERE {' AND '.join(where)}" if where else ""
            with self._lock:
                conn = self._connect()
                try:
                    return conn.execute(
                        f"""
                        SELECT strftime('%Y-%m-%d', m.mtime + ?, 'unixepoch') AS day,
                               COUNT(*) AS cnt
                        FROM media_items m {join_sql}
                        {clause}
                        GROUP BY day
                        ORDER BY day DESC
                        """,
                        [offset_sec, *params],
                    ).fetchall()
                finally:
                    conn.close()

        if raw_q and fts_q:
            try:
                rows = _run_query(use_fts=True)
            except sqlite3.OperationalError:
                rows = _run_query(use_fts=False)
        else:
            rows = _run_query(use_fts=False)

        years_map: dict[int, dict[str, list[dict[str, Any]]]] = {}
        total = 0
        for r in rows:
            day_str = str(r["day"] or "")
            cnt = int(r["cnt"] or 0)
            if len(day_str) != 10 or cnt <= 0:
                continue
            try:
                yr = int(day_str[:4])
            except ValueError:
                continue
            ym = day_str[:7]
            years_map.setdefault(yr, {}).setdefault(ym, []).append({"day": day_str, "count": cnt})
            total += cnt

        years_out: list[dict[str, Any]] = []
        for yr in sorted(years_map.keys(), reverse=True):
            months_map = years_map[yr]
            months_out: list[dict[str, Any]] = []
            yr_count = 0
            for ym in sorted(months_map.keys(), reverse=True):
                days_list = sorted(months_map[ym], key=lambda d: d["day"], reverse=True)
                m_count = sum(d["count"] for d in days_list)
                yr_count += m_count
                months_out.append({"month": ym, "count": m_count, "days": days_list})
            years_out.append({"year": yr, "count": yr_count, "months": months_out})

        return {"total": total, "years": years_out}

    # --- Tags, notes & virtual collections ------------------------------------

    def update_media_annotations(
        self,
        filename: str,
        subfolder: str = "",
        *,
        notes: str | None = None,
        tags: list[str] | None = None,
        workflow_names: dict[str, str] | None = None,
    ) -> dict[str, Any] | None:
        if not filename:
            return None
        sub = _normalize_subfolder(subfolder)
        wf_names = workflow_names or {}
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT id FROM media_items WHERE subfolder = ? AND filename = ?",
                    (sub, filename),
                ).fetchone()
                if row is None:
                    try:
                        path = output_path(filename, sub, "output")
                    except (FileNotFoundError, ValueError):
                        return None
                    if not path.is_file():
                        return None
                    _upsert_media_file_in_conn(conn, path, sub, filename, wf_names)

                if notes is not None:
                    conn.execute(
                        "UPDATE media_items SET notes = ? WHERE subfolder = ? AND filename = ?",
                        (notes.strip(), sub, filename),
                    )

                if tags is not None:
                    norm_tags = list(dict.fromkeys(_normalize_tag(t) for t in tags))
                    norm_tags = [t for t in norm_tags if t]
                    conn.execute(
                        "DELETE FROM media_tags WHERE subfolder = ? AND filename = ?",
                        (sub, filename),
                    )
                    now = time.time()
                    if norm_tags:
                        conn.executemany(
                            "INSERT OR IGNORE INTO media_tags (subfolder, filename, tag, created_at) VALUES (?, ?, ?, ?)",
                            [(sub, filename, t, now) for t in norm_tags],
                        )
                    _sync_media_tags_text(conn, sub, filename)

                conn.commit()
                updated = conn.execute(
                    "SELECT * FROM media_items WHERE subfolder = ? AND filename = ?",
                    (sub, filename),
                ).fetchone()
                if not updated:
                    return None
                return _enrich_media_dicts(conn, [_media_row_to_dict(updated)])[0]
            finally:
                conn.close()

    # --- Video Editor Projects & Autosave ------------------------------------

    AUTOSAVE_PROJECT_ID = "__autosave__"

    @staticmethod
    def _editor_project_row_to_summary(row: sqlite3.Row) -> dict[str, Any]:
        is_auto = bool(row["is_autosave"])
        t_file = str(row["thumbnail_filename"] or "")
        t_sub = _normalize_subfolder(str(row["thumbnail_subfolder"] or ""))
        t_url = thumb_url(t_file, t_sub) if t_file else None
        return {
            "project_id": str(row["project_id"]),
            "name": str(row["name"]),
            "source_kind": "autosave" if is_auto else "draft",
            "thumbnail": t_url,
            "segment_count": int(row["segment_count"] or 0),
            "total_duration_s": float(row["total_duration_s"] or 0.0),
            "updated_at": float(row["updated_at"] or 0.0),
            "created_at": float(row["created_at"] or 0.0),
            "output_filename": None,
            "output_subfolder": "",
            "project_filename": None,
            "missing_count": 0,
        }

    def save_editor_project(
        self,
        *,
        name: str,
        project: dict[str, Any],
        project_id: str | None = None,
        is_autosave: bool = False,
        thumbnail_filename: str = "",
        thumbnail_subfolder: str = "",
        segment_count: int = 0,
        total_duration_s: float = 0.0,
    ) -> dict[str, Any]:
        clean_name = (name or "").strip()
        if is_autosave:
            pid = self.AUTOSAVE_PROJECT_ID
            clean_name = clean_name or "Autosave"
        else:
            if not clean_name:
                raise ValueError("Project name is required")
            pid = (project_id or "").strip() or f"proj_{uuid.uuid4().hex[:12]}"
            if pid == self.AUTOSAVE_PROJECT_ID:
                pid = f"proj_{uuid.uuid4().hex[:12]}"

        now = time.time()
        payload = json.dumps(project, ensure_ascii=False)
        t_sub = _normalize_subfolder(thumbnail_subfolder)

        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    INSERT INTO editor_projects (
                        project_id, name, is_autosave, project_json,
                        thumbnail_filename, thumbnail_subfolder,
                        segment_count, total_duration_s, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(project_id) DO UPDATE SET
                        name = excluded.name,
                        is_autosave = excluded.is_autosave,
                        project_json = excluded.project_json,
                        thumbnail_filename = excluded.thumbnail_filename,
                        thumbnail_subfolder = excluded.thumbnail_subfolder,
                        segment_count = excluded.segment_count,
                        total_duration_s = excluded.total_duration_s,
                        updated_at = excluded.updated_at
                    """,
                    (
                        pid,
                        clean_name[:120],
                        1 if is_autosave else 0,
                        payload,
                        str(thumbnail_filename or ""),
                        t_sub,
                        int(segment_count),
                        float(total_duration_s),
                        now,
                        now,
                    ),
                )
                conn.commit()
                row = conn.execute(
                    "SELECT * FROM editor_projects WHERE project_id = ?",
                    (pid,),
                ).fetchone()
                assert row is not None
                return self._editor_project_row_to_summary(row)
            finally:
                conn.close()

    def list_editor_projects(self) -> tuple[dict[str, Any] | None, list[dict[str, Any]]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT * FROM editor_projects ORDER BY is_autosave DESC, updated_at DESC"
                ).fetchall()
                autosave: dict[str, Any] | None = None
                drafts: list[dict[str, Any]] = []
                for row in rows:
                    summary = self._editor_project_row_to_summary(row)
                    if row["is_autosave"]:
                        autosave = summary
                    else:
                        drafts.append(summary)
                return autosave, drafts
            finally:
                conn.close()

    def get_editor_project(self, project_id: str) -> dict[str, Any] | None:
        pid = (project_id or "").strip()
        if not pid:
            return None
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT * FROM editor_projects WHERE project_id = ?",
                    (pid,),
                ).fetchone()
                if row is None:
                    return None
                try:
                    proj = json.loads(row["project_json"] or "{}")
                except Exception:
                    proj = {}
                summary = self._editor_project_row_to_summary(row)
                summary["project"] = proj
                return summary
            finally:
                conn.close()

    def delete_editor_project(self, project_id: str) -> bool:
        pid = (project_id or "").strip()
        if not pid:
            return False
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute(
                    "DELETE FROM editor_projects WHERE project_id = ?",
                    (pid,),
                )
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()

    def batch_update_media_tags(
        self,
        items: list[tuple[str, str]],
        *,
        add_tags: list[str] | None = None,
        remove_tags: list[str] | None = None,
        workflow_names: dict[str, str] | None = None,
    ) -> int:
        if not items:
            return 0
        to_add = [t for t in dict.fromkeys(_normalize_tag(x) for x in (add_tags or [])) if t]
        to_remove = [t for t in dict.fromkeys(_normalize_tag(x) for x in (remove_tags or [])) if t]
        if not to_add and not to_remove:
            return 0
        wf_names = workflow_names or {}
        now = time.time()
        updated = 0
        with self._lock:
            conn = self._connect()
            try:
                for filename, subfolder in items:
                    if not filename:
                        continue
                    sub = _normalize_subfolder(subfolder)
                    row = conn.execute(
                        "SELECT id FROM media_items WHERE subfolder = ? AND filename = ?",
                        (sub, filename),
                    ).fetchone()
                    if row is None:
                        try:
                            path = output_path(filename, sub, "output")
                        except (FileNotFoundError, ValueError):
                            continue
                        if not path.is_file():
                            continue
                        _upsert_media_file_in_conn(conn, path, sub, filename, wf_names)

                    if to_add:
                        conn.executemany(
                            "INSERT OR IGNORE INTO media_tags (subfolder, filename, tag, created_at) VALUES (?, ?, ?, ?)",
                            [(sub, filename, t, now) for t in to_add],
                        )
                    if to_remove:
                        placeholders = ",".join("?" for _ in to_remove)
                        conn.execute(
                            f"DELETE FROM media_tags WHERE subfolder = ? AND filename = ? AND tag IN ({placeholders})",
                            [sub, filename, *to_remove],
                        )
                    _sync_media_tags_text(conn, sub, filename)
                    updated += 1
                conn.commit()
                return updated
            finally:
                conn.close()

    def batch_update_media_annotations(
        self,
        items: list[tuple[str, str]],
        *,
        add_tags: list[str] | None = None,
        remove_tags: list[str] | None = None,
        add_collection_ids: list[str] | None = None,
        remove_collection_ids: list[str] | None = None,
        notes_mode: str | None = None,
        notes: str | None = None,
        workflow_names: dict[str, str] | None = None,
    ) -> int:
        if not items:
            return 0
        to_add = [t for t in dict.fromkeys(_normalize_tag(x) for x in (add_tags or [])) if t]
        to_remove = [t for t in dict.fromkeys(_normalize_tag(x) for x in (remove_tags or [])) if t]
        req_add_cols = [c.strip() for c in dict.fromkeys(add_collection_ids or []) if c and c.strip()]
        req_rem_cols = [c.strip() for c in dict.fromkeys(remove_collection_ids or []) if c and c.strip()]
        cleaned_notes = (notes or "").strip()
        effective_mode = notes_mode if notes_mode in ("append", "replace", "clear") else None
        if effective_mode == "append" and not cleaned_notes:
            effective_mode = None

        if not to_add and not to_remove and not req_add_cols and not req_rem_cols and effective_mode is None:
            return 0

        wf_names = workflow_names or {}
        now = time.time()
        updated = 0
        with self._lock:
            conn = self._connect()
            try:
                valid_add_cols: list[str] = []
                if req_add_cols:
                    placeholders = ",".join("?" for _ in req_add_cols)
                    found_cols = {
                        str(r["collection_id"])
                        for r in conn.execute(
                            f"SELECT collection_id FROM collections WHERE collection_id IN ({placeholders})",
                            req_add_cols,
                        ).fetchall()
                    }
                    valid_add_cols = [c for c in req_add_cols if c in found_cols]

                if not to_add and not to_remove and not valid_add_cols and not req_rem_cols and effective_mode is None:
                    return 0

                touched_cols: set[str] = set()
                for filename, subfolder in items:
                    if not filename:
                        continue
                    sub = _normalize_subfolder(subfolder)
                    row = conn.execute(
                        "SELECT id, notes FROM media_items WHERE subfolder = ? AND filename = ?",
                        (sub, filename),
                    ).fetchone()
                    cur_notes = ""
                    if row is None:
                        try:
                            path = output_path(filename, sub, "output")
                        except (FileNotFoundError, ValueError):
                            continue
                        if not path.is_file():
                            continue
                        _upsert_media_file_in_conn(conn, path, sub, filename, wf_names)
                    else:
                        cur_notes = str(row["notes"] or "")

                    if to_add:
                        conn.executemany(
                            "INSERT OR IGNORE INTO media_tags (subfolder, filename, tag, created_at) VALUES (?, ?, ?, ?)",
                            [(sub, filename, t, now) for t in to_add],
                        )
                    if to_remove:
                        placeholders = ",".join("?" for _ in to_remove)
                        conn.execute(
                            f"DELETE FROM media_tags WHERE subfolder = ? AND filename = ? AND tag IN ({placeholders})",
                            [sub, filename, *to_remove],
                        )
                    if to_add or to_remove:
                        _sync_media_tags_text(conn, sub, filename)

                    if valid_add_cols:
                        conn.executemany(
                            "INSERT OR IGNORE INTO collection_items (collection_id, subfolder, filename, added_at) VALUES (?, ?, ?, ?)",
                            [(cid, sub, filename, now) for cid in valid_add_cols],
                        )
                        touched_cols.update(valid_add_cols)
                    if req_rem_cols:
                        placeholders = ",".join("?" for _ in req_rem_cols)
                        conn.execute(
                            f"DELETE FROM collection_items WHERE subfolder = ? AND filename = ? AND collection_id IN ({placeholders})",
                            [sub, filename, *req_rem_cols],
                        )
                        touched_cols.update(req_rem_cols)

                    if effective_mode == "append":
                        next_notes = f"{cur_notes.rstrip()}\n{cleaned_notes}" if cur_notes.strip() else cleaned_notes
                        conn.execute(
                            "UPDATE media_items SET notes = ? WHERE subfolder = ? AND filename = ?",
                            (next_notes, sub, filename),
                        )
                    elif effective_mode == "replace":
                        conn.execute(
                            "UPDATE media_items SET notes = ? WHERE subfolder = ? AND filename = ?",
                            (cleaned_notes, sub, filename),
                        )
                    elif effective_mode == "clear":
                        conn.execute(
                            "UPDATE media_items SET notes = '' WHERE subfolder = ? AND filename = ?",
                            (sub, filename),
                        )

                    updated += 1

                if touched_cols:
                    placeholders = ",".join("?" for _ in touched_cols)
                    conn.execute(
                        f"UPDATE collections SET updated_at = ? WHERE collection_id IN ({placeholders})",
                        [now, *touched_cols],
                    )
                conn.commit()
                return updated
            finally:
                conn.close()

    def list_collections(self) -> list[dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    """
                    SELECT c.collection_id, c.name, c.description, COUNT(m.id) AS cnt
                    FROM collections c
                    LEFT JOIN collection_items ci ON ci.collection_id = c.collection_id
                    LEFT JOIN media_items m ON m.subfolder = ci.subfolder AND m.filename = ci.filename
                    GROUP BY c.collection_id
                    ORDER BY LOWER(c.name) ASC
                    """
                ).fetchall()
                return [
                    {
                        "collection_id": str(r["collection_id"]),
                        "name": str(r["name"]),
                        "description": str(r["description"] or ""),
                        "count": int(r["cnt"] or 0),
                    }
                    for r in rows
                ]
            finally:
                conn.close()

    def create_collection(self, name: str, description: str = "") -> dict[str, Any]:
        cleaned = " ".join(str(name or "").strip().split())
        if not cleaned:
            raise ValueError("Collection name cannot be empty")
        now = time.time()
        col_id = f"col_{uuid.uuid4().hex[:8]}"
        with self._lock:
            conn = self._connect()
            try:
                dup = conn.execute(
                    "SELECT collection_id FROM collections WHERE LOWER(name) = LOWER(?)",
                    (cleaned,),
                ).fetchone()
                if dup is not None:
                    raise ValueError(f"Collection '{cleaned}' already exists")
                conn.execute(
                    """
                    INSERT INTO collections (collection_id, name, description, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (col_id, cleaned, description.strip(), now, now),
                )
                conn.commit()
                return {
                    "collection_id": col_id,
                    "name": cleaned,
                    "description": description.strip(),
                    "count": 0,
                }
            finally:
                conn.close()

    def rename_collection(
        self,
        collection_id: str,
        name: str,
        description: str | None = None,
    ) -> dict[str, Any] | None:
        cleaned = " ".join(str(name or "").strip().split())
        if not cleaned:
            raise ValueError("Collection name cannot be empty")
        with self._lock:
            conn = self._connect()
            try:
                existing = conn.execute(
                    "SELECT * FROM collections WHERE collection_id = ?",
                    (collection_id,),
                ).fetchone()
                if existing is None:
                    return None
                dup = conn.execute(
                    "SELECT collection_id FROM collections WHERE LOWER(name) = LOWER(?) AND collection_id != ?",
                    (cleaned, collection_id),
                ).fetchone()
                if dup is not None:
                    raise ValueError(f"Collection '{cleaned}' already exists")
                desc = existing["description"] if description is None else description.strip()
                conn.execute(
                    "UPDATE collections SET name = ?, description = ?, updated_at = ? WHERE collection_id = ?",
                    (cleaned, desc, time.time(), collection_id),
                )
                conn.commit()
                row = conn.execute(
                    """
                    SELECT c.collection_id, c.name, c.description, COUNT(m.id) AS cnt
                    FROM collections c
                    LEFT JOIN collection_items ci ON ci.collection_id = c.collection_id
                    LEFT JOIN media_items m ON m.subfolder = ci.subfolder AND m.filename = ci.filename
                    WHERE c.collection_id = ?
                    GROUP BY c.collection_id
                    """,
                    (collection_id,),
                ).fetchone()
                return (
                    {
                        "collection_id": str(row["collection_id"]),
                        "name": str(row["name"]),
                        "description": str(row["description"] or ""),
                        "count": int(row["cnt"] or 0),
                    }
                    if row
                    else None
                )
            finally:
                conn.close()

    def delete_collection(self, collection_id: str) -> bool:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute("DELETE FROM collection_items WHERE collection_id = ?", (collection_id,))
                cur = conn.execute("DELETE FROM collections WHERE collection_id = ?", (collection_id,))
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()

    def add_items_to_collection(
        self,
        collection_id: str,
        items: list[tuple[str, str]],
        workflow_names: dict[str, str] | None = None,
    ) -> int | None:
        wf_names = workflow_names or {}
        now = time.time()
        with self._lock:
            conn = self._connect()
            try:
                col = conn.execute(
                    "SELECT collection_id FROM collections WHERE collection_id = ?",
                    (collection_id,),
                ).fetchone()
                if col is None:
                    return None
                count = 0
                for filename, subfolder in items:
                    if not filename:
                        continue
                    sub = _normalize_subfolder(subfolder)
                    row = conn.execute(
                        "SELECT id FROM media_items WHERE subfolder = ? AND filename = ?",
                        (sub, filename),
                    ).fetchone()
                    if row is None:
                        try:
                            path = output_path(filename, sub, "output")
                        except (FileNotFoundError, ValueError):
                            continue
                        if not path.is_file():
                            continue
                        _upsert_media_file_in_conn(conn, path, sub, filename, wf_names)
                    conn.execute(
                        "INSERT OR IGNORE INTO collection_items (collection_id, subfolder, filename, added_at) VALUES (?, ?, ?, ?)",
                        (collection_id, sub, filename, now),
                    )
                    count += 1
                conn.execute(
                    "UPDATE collections SET updated_at = ? WHERE collection_id = ?",
                    (now, collection_id),
                )
                conn.commit()
                return count
            finally:
                conn.close()

    def remove_items_from_collection(
        self,
        collection_id: str,
        items: list[tuple[str, str]],
    ) -> int | None:
        with self._lock:
            conn = self._connect()
            try:
                col = conn.execute(
                    "SELECT collection_id FROM collections WHERE collection_id = ?",
                    (collection_id,),
                ).fetchone()
                if col is None:
                    return None
                removed = 0
                for filename, subfolder in items:
                    if not filename:
                        continue
                    sub = _normalize_subfolder(subfolder)
                    cur = conn.execute(
                        "DELETE FROM collection_items WHERE collection_id = ? AND subfolder = ? AND filename = ?",
                        (collection_id, sub, filename),
                    )
                    removed += int(cur.rowcount or 0)
                conn.execute(
                    "UPDATE collections SET updated_at = ? WHERE collection_id = ?",
                    (time.time(), collection_id),
                )
                conn.commit()
                return removed
            finally:
                conn.close()

    def get_collection_item_keys(self, collection_id: str) -> list[tuple[str, str]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT subfolder, filename FROM collection_items WHERE collection_id = ? ORDER BY added_at DESC",
                    (collection_id,),
                ).fetchall()
                return [(str(r["subfolder"] or ""), str(r["filename"])) for r in rows]
            finally:
                conn.close()

    def get_favorite_storage_stats(self) -> dict[str, int]:
        with self._lock:
            if not self.db_path.is_file():
                return {"items": 0, "files": 0, "bytes": 0}
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT subfolder, filename FROM media_items WHERE is_favorite = 1"
                ).fetchall()
            finally:
                conn.close()

        items = 0
        files = 0
        total_bytes = 0
        for r in rows:
            sub = str(r["subfolder"] or "")
            fname = str(r["filename"] or "")
            if not fname:
                continue
            try:
                p = output_path(fname, sub, "output")
            except (FileNotFoundError, ValueError):
                continue
            if not p.is_file():
                continue
            items += 1
            files += 1
            try:
                total_bytes += os.lstat(p).st_size
            except OSError:
                pass
            meta_p = p.parent / f"{p.name}.meta.json"
            if meta_p.is_file():
                files += 1
                try:
                    total_bytes += os.lstat(meta_p).st_size
                except OSError:
                    pass
            proj_p = find_project_path_for(p)
            if proj_p is not None and proj_p.is_file():
                files += 1
                try:
                    total_bytes += os.lstat(proj_p).st_size
                except OSError:
                    pass
        return {"items": items, "files": files, "bytes": total_bytes}

    def prune_non_favorites(self) -> dict[str, int]:
        """Remove non-favorite media, tags, collections links, and unlinked jobs while keeping favorites."""
        with self._lock:
            conn = self._connect()
            try:
                fav_rows = conn.execute(
                    "SELECT subfolder, filename, job_id FROM media_items WHERE is_favorite = 1"
                ).fetchall()
                fav_keys = {(str(r["subfolder"] or ""), str(r["filename"])) for r in fav_rows}

                protected_jobs: set[str] = {
                    str(r["job_id"]) for r in fav_rows if r["job_id"]
                }
                for jr in conn.execute(
                    """
                    SELECT DISTINCT jo.job_id
                    FROM job_outputs jo
                    JOIN media_items m ON m.subfolder = jo.subfolder AND m.filename = jo.filename
                    WHERE m.is_favorite = 1
                    """
                ).fetchall():
                    if jr["job_id"]:
                        protected_jobs.add(str(jr["job_id"]))

                conn.execute(
                    """
                    DELETE FROM media_tags
                    WHERE NOT EXISTS (
                        SELECT 1 FROM media_items m
                        WHERE m.subfolder = media_tags.subfolder AND m.filename = media_tags.filename AND m.is_favorite = 1
                    )
                    """
                )
                conn.execute(
                    """
                    DELETE FROM collection_items
                    WHERE NOT EXISTS (
                        SELECT 1 FROM media_items m
                        WHERE m.subfolder = collection_items.subfolder AND m.filename = collection_items.filename AND m.is_favorite = 1
                    )
                    """
                )
                conn.execute("DELETE FROM media_items WHERE is_favorite = 0")
                conn.execute(
                    """
                    DELETE FROM job_outputs
                    WHERE NOT EXISTS (
                        SELECT 1 FROM media_items m
                        WHERE m.subfolder = job_outputs.subfolder AND m.filename = job_outputs.filename AND m.is_favorite = 1
                    )
                    """
                )

                if protected_jobs:
                    placeholders = ",".join("?" for _ in protected_jobs)
                    conn.execute(
                        f"DELETE FROM jobs WHERE job_id NOT IN ({placeholders})",
                        list(protected_jobs),
                    )
                else:
                    conn.execute("DELETE FROM jobs")

                conn.execute(
                    "DELETE FROM batches WHERE batch_id NOT IN (SELECT DISTINCT batch_id FROM jobs WHERE batch_id IS NOT NULL)"
                )
                conn.commit()
                try:
                    conn.execute("VACUUM")
                except sqlite3.OperationalError:
                    pass
                return {"preserved_favorites": len(fav_keys), "preserved_jobs": len(protected_jobs)}
            finally:
                conn.close()

    def rename_media_item(
        self,
        old_filename: str,
        new_filename: str,
        subfolder: str = "",
        workflow_names: dict[str, str] | None = None,
    ) -> dict[str, Any] | None:
        if not old_filename or not new_filename:
            return None
        sub = _normalize_subfolder(subfolder)
        wf_names = workflow_names or {}
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT id FROM media_items WHERE subfolder = ? AND filename = ?",
                    (sub, old_filename),
                ).fetchone()
                if row is None:
                    try:
                        path = output_path(new_filename, sub, "output")
                    except (FileNotFoundError, ValueError):
                        return None
                    if not path.is_file():
                        return None
                    _upsert_media_file_in_conn(conn, path, sub, new_filename, wf_names)
                elif old_filename != new_filename:
                    conn.execute(
                        "UPDATE media_items SET filename = ? WHERE subfolder = ? AND filename = ?",
                        (new_filename, sub, old_filename),
                    )
                    conn.execute(
                        "UPDATE media_tags SET filename = ? WHERE subfolder = ? AND filename = ?",
                        (new_filename, sub, old_filename),
                    )
                    conn.execute(
                        "UPDATE collection_items SET filename = ? WHERE subfolder = ? AND filename = ?",
                        (new_filename, sub, old_filename),
                    )
                    affected_jobs = [
                        str(r["job_id"])
                        for r in conn.execute(
                            "SELECT DISTINCT job_id FROM job_outputs WHERE subfolder = ? AND filename = ?",
                            (sub, old_filename),
                        ).fetchall()
                        if r["job_id"]
                    ]
                    conn.execute(
                        "UPDATE job_outputs SET filename = ? WHERE subfolder = ? AND filename = ?",
                        (new_filename, sub, old_filename),
                    )
                    qs = f"?subfolder={urllib.parse.quote(sub)}" if sub else ""
                    new_url = f"/outputs/{urllib.parse.quote(new_filename)}{qs}"
                    new_thumb = thumb_url(new_filename, sub)
                    for jid in affected_jobs:
                        jrow = conn.execute(
                            "SELECT outputs_json FROM jobs WHERE job_id = ?",
                            (jid,),
                        ).fetchone()
                        if not jrow:
                            continue
                        try:
                            outs = json.loads(jrow["outputs_json"] or "[]")
                        except json.JSONDecodeError:
                            continue
                        changed = False
                        for entry in outs:
                            if not isinstance(entry, dict):
                                continue
                            if (
                                _normalize_subfolder(str(entry.get("subfolder") or "")) == sub
                                and str(entry.get("filename") or "") == old_filename
                            ):
                                entry["filename"] = new_filename
                                entry["url"] = new_url
                                entry["thumb"] = new_thumb
                                changed = True
                        if changed:
                            conn.execute(
                                "UPDATE jobs SET outputs_json = ? WHERE job_id = ?",
                                (json.dumps(outs, ensure_ascii=False), jid),
                            )

                conn.commit()
                updated = conn.execute(
                    "SELECT * FROM media_items WHERE subfolder = ? AND filename = ?",
                    (sub, new_filename),
                ).fetchone()
                if not updated:
                    return None
                return _enrich_media_dicts(conn, [_media_row_to_dict(updated)])[0]
            finally:
                conn.close()

    # --- Video Editor Projects & Autosave ------------------------------------

    AUTOSAVE_PROJECT_ID = "__autosave__"

    @staticmethod
    def _editor_project_row_to_summary(row: sqlite3.Row) -> dict[str, Any]:
        is_auto = bool(row["is_autosave"])
        t_file = str(row["thumbnail_filename"] or "")
        t_sub = _normalize_subfolder(str(row["thumbnail_subfolder"] or ""))
        t_url = thumb_url(t_file, t_sub) if t_file else None
        return {
            "project_id": str(row["project_id"]),
            "name": str(row["name"]),
            "source_kind": "autosave" if is_auto else "draft",
            "thumbnail": t_url,
            "segment_count": int(row["segment_count"] or 0),
            "total_duration_s": float(row["total_duration_s"] or 0.0),
            "updated_at": float(row["updated_at"] or 0.0),
            "created_at": float(row["created_at"] or 0.0),
            "output_filename": None,
            "output_subfolder": "",
            "project_filename": None,
            "missing_count": 0,
        }

    def save_editor_project(
        self,
        *,
        name: str,
        project: dict[str, Any],
        project_id: str | None = None,
        is_autosave: bool = False,
        thumbnail_filename: str = "",
        thumbnail_subfolder: str = "",
        segment_count: int = 0,
        total_duration_s: float = 0.0,
    ) -> dict[str, Any]:
        clean_name = (name or "").strip()
        if is_autosave:
            pid = self.AUTOSAVE_PROJECT_ID
            clean_name = clean_name or "Autosave"
        else:
            if not clean_name:
                raise ValueError("Project name is required")
            pid = (project_id or "").strip() or f"proj_{uuid.uuid4().hex[:12]}"
            if pid == self.AUTOSAVE_PROJECT_ID:
                pid = f"proj_{uuid.uuid4().hex[:12]}"

        now = time.time()
        payload = json.dumps(project, ensure_ascii=False)
        t_sub = _normalize_subfolder(thumbnail_subfolder)

        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    INSERT INTO editor_projects (
                        project_id, name, is_autosave, project_json,
                        thumbnail_filename, thumbnail_subfolder,
                        segment_count, total_duration_s, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(project_id) DO UPDATE SET
                        name = excluded.name,
                        is_autosave = excluded.is_autosave,
                        project_json = excluded.project_json,
                        thumbnail_filename = excluded.thumbnail_filename,
                        thumbnail_subfolder = excluded.thumbnail_subfolder,
                        segment_count = excluded.segment_count,
                        total_duration_s = excluded.total_duration_s,
                        updated_at = excluded.updated_at
                    """,
                    (
                        pid,
                        clean_name[:120],
                        1 if is_autosave else 0,
                        payload,
                        str(thumbnail_filename or ""),
                        t_sub,
                        int(segment_count),
                        float(total_duration_s),
                        now,
                        now,
                    ),
                )
                conn.commit()
                row = conn.execute(
                    "SELECT * FROM editor_projects WHERE project_id = ?",
                    (pid,),
                ).fetchone()
                assert row is not None
                return self._editor_project_row_to_summary(row)
            finally:
                conn.close()

    def list_editor_projects(self) -> tuple[dict[str, Any] | None, list[dict[str, Any]]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT * FROM editor_projects ORDER BY is_autosave DESC, updated_at DESC"
                ).fetchall()
                autosave: dict[str, Any] | None = None
                drafts: list[dict[str, Any]] = []
                for row in rows:
                    summary = self._editor_project_row_to_summary(row)
                    if row["is_autosave"]:
                        autosave = summary
                    else:
                        drafts.append(summary)
                return autosave, drafts
            finally:
                conn.close()

    def get_editor_project(self, project_id: str) -> dict[str, Any] | None:
        pid = (project_id or "").strip()
        if not pid:
            return None
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT * FROM editor_projects WHERE project_id = ?",
                    (pid,),
                ).fetchone()
                if row is None:
                    return None
                try:
                    proj = json.loads(row["project_json"] or "{}")
                except Exception:
                    proj = {}
                summary = self._editor_project_row_to_summary(row)
                summary["project"] = proj
                return summary
            finally:
                conn.close()

    def delete_editor_project(self, project_id: str) -> bool:
        pid = (project_id or "").strip()
        if not pid:
            return False
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute(
                    "DELETE FROM editor_projects WHERE project_id = ?",
                    (pid,),
                )
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()
