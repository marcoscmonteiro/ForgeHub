"""Async HTTP client for Comfy Cloud (https://cloud.comfy.org) & Comfy API Deployments."""

import json
import time
import urllib.parse
from pathlib import Path
from typing import Any

import aiohttp

from forgehub_backend.config import SETTINGS

COMFY_CLOUD_DEFAULT_URL = "https://cloud.comfy.org"
TERMINAL_JOB_STATES = {"completed", "succeeded", "error", "failed", "cancelled", "canceled", "expired"}


class ComfyCloudClient:
    """Async client wrapping Comfy API v2 (jobs/assets) and v1 Cloud API (user/userdata/object_info)."""

    def __init__(
        self,
        api_key: str | None = None,
        base_url: str | None = None,
        timeout_s: float = 120.0,
    ):
        self.api_key = (api_key if api_key is not None else SETTINGS.comfy_cloud_api_key).strip()
        raw_url = (base_url if base_url is not None else SETTINGS.comfy_cloud_base_url).strip()
        self.base_url = (raw_url or COMFY_CLOUD_DEFAULT_URL).rstrip("/")
        self._timeout_s = timeout_s
        self._session: aiohttp.ClientSession | None = None
        self._object_info_cache: dict[str, Any] | None = None
        self._object_info_ts: float = 0.0

    def auth_headers(self) -> dict[str, str]:
        """Return authentication headers for Comfy Cloud requests."""
        if not self.api_key:
            raise RuntimeError("Comfy Cloud API key is not set")
        return {
            "X-API-Key": self.api_key,
            "Authorization": f"Bearer {self.api_key}",
        }

    def asset_content_url(self, asset_id: str) -> str:
        """Build the authenticated asset content download URL."""
        encoded = urllib.parse.quote(asset_id, safe="")
        return f"{self.base_url}/api/v2/assets/{encoded}/content"

    async def _session_or_new(self) -> aiohttp.ClientSession:
        headers = self.auth_headers()
        if self._session is None or self._session.closed:
            self._session = aiohttp.ClientSession(
                timeout=aiohttp.ClientTimeout(total=self._timeout_s),
                headers=headers,
            )
        return self._session

    async def close(self) -> None:
        """Close the underlying aiohttp session if open."""
        if self._session and not self._session.closed:
            await self._session.close()
            self._session = None

    async def _request(self, method: str, path: str, **kwargs: Any) -> Any:
        session = await self._session_or_new()
        url = f"{self.base_url}{path}"
        async with session.request(method, url, **kwargs) as response:
            body = await response.text()
            if not response.ok:
                raise RuntimeError(f"Comfy Cloud {response.status}: {body[:500]}")
            if not body:
                return {}
            try:
                return json.loads(body)
            except json.JSONDecodeError as exc:
                raise RuntimeError(f"Comfy Cloud returned non-JSON response: {body[:500]}") from exc

    async def get_user(self) -> dict[str, Any]:
        """Fetch authenticated user & subscription info (GET /api/user)."""
        data = await self._request("GET", "/api/user")
        return data if isinstance(data, dict) else {"raw": data}

    async def get_object_info(
        self,
        force_refresh: bool = False,
        cache_ttl_s: float = 3600.0,
    ) -> dict[str, Any]:
        """Fetch ComfyUI node definitions (GET /api/object_info) with memory + disk cache."""
        now = time.time()
        if (
            not force_refresh
            and self._object_info_cache is not None
            and (now - self._object_info_ts) < cache_ttl_s
        ):
            return self._object_info_cache

        cache_path = SETTINGS.storage_dir / "cache" / "comfy_object_info.json"
        if not force_refresh and cache_path.is_file():
            try:
                age = now - cache_path.stat().st_mtime
                if age < cache_ttl_s:
                    cached = json.loads(cache_path.read_text(encoding="utf-8"))
                    if isinstance(cached, dict):
                        self._object_info_cache = cached
                        self._object_info_ts = now
                        return cached
            except Exception:
                pass

        data = await self._request("GET", "/api/object_info")
        if not isinstance(data, dict):
            raise RuntimeError("Comfy Cloud /api/object_info did not return a JSON object")
        self._object_info_cache = data
        self._object_info_ts = now
        try:
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            cache_path.write_text(json.dumps(data), encoding="utf-8")
        except Exception:
            pass
        return data

    async def list_workflows(
        self,
        directory: str = "workflows/",
        recurse: bool = True,
        full_info: bool = True,
    ) -> list[Any]:
        """List user workflow files from Comfy Cloud (GET /api/userdata)."""
        params = {
            "dir": directory,
            "recurse": "true" if recurse else "false",
            "full_info": "true" if full_info else "false",
        }
        qs = urllib.parse.urlencode(params)
        data = await self._request("GET", f"/api/userdata?{qs}")
        return data if isinstance(data, list) else []

    async def download_workflow(self, file_path: str) -> dict[str, Any]:
        """Download a workflow JSON file from user data (GET /api/userdata/{file})."""
        encoded = urllib.parse.quote(file_path, safe="")
        data = await self._request("GET", f"/api/userdata/{encoded}")
        if not isinstance(data, dict):
            raise RuntimeError(f"Workflow {file_path} did not return a JSON object")
        return data

    async def upload_workflow(
        self,
        file_path: str,
        workflow: dict[str, Any],
        overwrite: bool = True,
    ) -> dict[str, Any]:
        """Upload or update a workflow JSON file in user data (POST /api/userdata/{file})."""
        encoded = urllib.parse.quote(file_path, safe="")
        qs = urllib.parse.urlencode({"overwrite": "true" if overwrite else "false"})
        data = await self._request(
            "POST",
            f"/api/userdata/{encoded}?{qs}",
            json=workflow,
        )
        return data if isinstance(data, dict) else {"result": data}

    async def delete_workflow(self, file_path: str) -> None:
        """Delete a workflow file from user data (DELETE /api/userdata/{file})."""
        encoded = urllib.parse.quote(file_path, safe="")
        await self._request("DELETE", f"/api/userdata/{encoded}")

    async def upload_asset(
        self,
        data: bytes,
        filename: str,
        content_type: str = "application/octet-stream",
    ) -> dict[str, Any]:
        """Upload an input media asset (POST /api/v2/assets).

        Comfy API v2 streams multipart uploads and requires `content_type` and
        `file_path` to be sent *before* `file` (which must be the last part).
        """
        safe_path = Path(filename).name.lstrip(".") or "upload.bin"
        clean_ct = (content_type or "application/octet-stream").strip() or "application/octet-stream"
        form = aiohttp.FormData()
        form.add_field("content_type", clean_ct)
        form.add_field("file_path", safe_path)
        form.add_field("file", data, filename=safe_path, content_type=clean_ct)
        resp = await self._request("POST", "/api/v2/assets", data=form)
        return resp if isinstance(resp, dict) else {"result": resp}

    async def submit_job(
        self,
        prompt_graph: dict[str, Any],
        idempotency_key: str | None = None,
    ) -> dict[str, Any]:
        """Submit an API-format workflow graph for execution (POST /api/v2/jobs)."""
        headers: dict[str, str] = {}
        if idempotency_key:
            headers["Idempotency-Key"] = idempotency_key
        resp = await self._request(
            "POST",
            "/api/v2/jobs",
            json={"workflow": prompt_graph},
            headers=headers or None,
        )
        if not isinstance(resp, dict):
            raise RuntimeError("Comfy Cloud /api/v2/jobs did not return a JSON object")
        return resp

    async def get_job_status(self, job_id: str) -> dict[str, Any]:
        """Fetch job execution status and outputs (GET /api/v2/jobs/{id})."""
        encoded = urllib.parse.quote(job_id, safe="")
        resp = await self._request("GET", f"/api/v2/jobs/{encoded}")
        if not isinstance(resp, dict):
            raise RuntimeError(f"Comfy Cloud /api/v2/jobs/{job_id} did not return a JSON object")
        return resp

    async def cancel_job(self, job_id: str) -> dict[str, Any]:
        """Cancel a queued or running job (POST /api/v2/jobs/{id}/cancel)."""
        encoded = urllib.parse.quote(job_id, safe="")
        resp = await self._request("POST", f"/api/v2/jobs/{encoded}/cancel")
        return resp if isinstance(resp, dict) else {"result": resp}
