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
"""

_BATCH_SCALAR_FIELDS = {
    "workflow_id",
    "workflow_name",
    "endpoint_id",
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
            ):
                if col_name not in cols:
                    conn.execute(f"ALTER TABLE jobs ADD COLUMN {col_name} {col_type}")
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
                        files_done, files_total, outputs_json,
                        batch_id, batch_index, batch_total
                    ) VALUES (
                        ?, ?, ?, ?,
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
                        "DELETE FROM job_outputs; DELETE FROM jobs; DELETE FROM batches; DELETE FROM store_meta;"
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
                        batch_id, workflow_id, workflow_name, endpoint_id,
                        status, total_count, submitted_count, completed_count,
                        failed_count, cancelled_count, active_count, max_in_flight,
                        created_at, finished_at, error, request_json
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        batch.batch_id,
                        batch.workflow_id,
                        batch.workflow_name or batch.workflow_id,
                        batch.endpoint_id,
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
