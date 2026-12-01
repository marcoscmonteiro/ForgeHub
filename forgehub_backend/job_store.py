"""SQLite-backed job persistence and unified submission history."""

import hashlib
import json
import sqlite3
import threading
import time
import urllib.parse
from pathlib import Path
from typing import Any

from forgehub_backend.config import SETTINGS
from forgehub_backend.files import (
    IMAGE_THUMB_EXTS,
    VIDEO_THUMB_EXTS,
    output_path,
    read_output_meta,
    thumb_url,
)
from forgehub_backend.models import JobOutput, JobRecord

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
    outputs_json TEXT NOT NULL DEFAULT '[]'
);

CREATE INDEX IF NOT EXISTS idx_jobs_created_at ON jobs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
CREATE INDEX IF NOT EXISTS idx_jobs_workflow_id ON jobs(workflow_id);
"""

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


def _check_output_exists(filename: str, subfolder: str = "") -> bool:
    if not filename:
        return False
    try:
        return output_path(filename, subfolder, "output").is_file()
    except Exception:
        return False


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
                        job_id, workflow_id, workflow_name, endpoint_id,
                        status, remote_status, created_at, started_at, finished_at,
                        elapsed_ms, delay_ms, execution_ms, download_ms, cost_usd, error,
                        parameters_json, parameters_expanded_json, inputs_json, texts_json,
                        total_download_bytes, bytes_downloaded, bytes_total,
                        files_done, files_total, outputs_json
                    ) VALUES (
                        ?, ?, ?, ?,
                        ?, ?, ?, ?, ?,
                        ?, ?, ?, ?, ?, ?,
                        ?, ?, ?, ?,
                        ?, ?, ?,
                        ?, ?, ?
                    )
                    """,
                    (
                        record.job_id,
                        record.workflow_id,
                        record.workflow_name or record.workflow_id,
                        record.endpoint_id,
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
                    ),
                )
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
                "LOWER(workflow_id) LIKE ? OR "
                "LOWER(workflow_name) LIKE ? OR "
                "LOWER(parameters_json) LIKE ? OR "
                "LOWER(parameters_expanded_json) LIKE ? OR "
                "LOWER(texts_json) LIKE ? OR "
                "LOWER(COALESCE(error, '')) LIKE ? OR "
                "LOWER(outputs_json) LIKE ?"
                ")"
            )
            params.extend([like] * 7)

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
                cur = conn.execute("DELETE FROM jobs WHERE job_id = ?", (job_id,))
                conn.commit()
                return cur.rowcount > 0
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
                        if p.is_file() and not p.name.startswith(".") and not p.name.endswith(".meta.json")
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
                        imported += 1

                conn.execute(
                    "INSERT OR REPLACE INTO store_meta (key, value) VALUES ('legacy_migrated', ?)",
                    (str(int(time.time())),),
                )
                conn.commit()
                return imported
            finally:
                conn.close()
