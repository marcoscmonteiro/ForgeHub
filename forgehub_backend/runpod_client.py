"""Async client for the RunPod serverless HTTP API (/run + /status)."""

import asyncio
import json
from typing import Any

import aiohttp

from forgehub_backend.config import SETTINGS, runpod_base_url_for


TERMINAL_STATES = {"COMPLETED", "FAILED", "CANCELLED", "TIMED_OUT"}


def _pod_has_port_8000(pod: dict[str, Any]) -> bool:
    ports = pod.get("ports")
    if isinstance(ports, str):
        return any(p.strip().startswith("8000") for p in ports.split(","))
    if isinstance(ports, list):
        return any(
            (isinstance(p, str) and p.strip().startswith("8000"))
            or (isinstance(p, dict) and str(p.get("privatePort") or p.get("port") or "") == "8000")
            for p in ports
        )
    return False


def _pod_gpu_label(pod: dict[str, Any]) -> str:
    machine = pod.get("machine")
    if isinstance(machine, dict) and machine.get("gpuDisplayName"):
        return str(machine["gpuDisplayName"])
    gpu = pod.get("gpu")
    if isinstance(gpu, dict) and gpu.get("displayName"):
        return str(gpu["displayName"])
    if isinstance(pod.get("gpuDisplayName"), str):
        return pod["gpuDisplayName"]
    return ""


async def list_endpoints(api_key: str | None = None) -> list[dict[str, Any]]:
    """List the account's serverless endpoints and running Pods. Lets the UI
    fill in endpoint ids or Pod URLs instead of asking the user to copy them."""
    key = api_key or SETTINGS.runpod_api_key
    if not key:
        raise RuntimeError("RunPod API key not set")
    async with aiohttp.ClientSession(
        timeout=aiohttp.ClientTimeout(total=20),
        headers={"Authorization": f"Bearer {key}"},
    ) as session:
        async with session.get("https://api.runpod.io/v2/serverless") as resp:
            body = await resp.text()
            if not resp.ok:
                raise RuntimeError(f"RunPod {resp.status}: {body[:300]}")
            data = json.loads(body)

        pods_data: Any = []
        try:
            async with session.get("https://rest.runpod.io/v1/pods") as pods_resp:
                if pods_resp.ok:
                    pods_data = json.loads(await pods_resp.text())
        except Exception:
            pods_data = []

    items = data if isinstance(data, list) else next(
        (v for v in data.values() if isinstance(v, list)), [])
    endpoints: list[dict[str, Any]] = [
        {
            "id": ep.get("id", ""),
            "name": ep.get("name", ""),
            "gpus": ",".join(ep.get("gpu", {}).get("pools") or []),
            "workers": (ep.get("workers") or {}).get("max"),
            "createdAt": ep.get("createdAt", ""),
            "kind": "serverless",
        }
        for ep in items
    ]

    pod_items = pods_data if isinstance(pods_data, list) else (
        next((v for v in pods_data.values() if isinstance(v, list)), [])
        if isinstance(pods_data, dict) else []
    )
    for pod in pod_items:
        if not isinstance(pod, dict):
            continue
        pod_id = pod.get("id")
        if not pod_id:
            continue
        desired = pod.get("desiredStatus")
        if desired != "RUNNING" and not (desired is None and _pod_has_port_8000(pod)):
            continue
        endpoints.append({
            "id": f"https://{pod_id}-8000.proxy.runpod.net",
            "name": pod.get("name") or pod_id,
            "gpus": _pod_gpu_label(pod),
            "workers": pod.get("gpuCount") or 1,
            "createdAt": pod.get("createdAt") or pod.get("lastStartedAt") or "",
            "kind": "pod",
        })
    return endpoints


class RunPodClient:
    def __init__(
        self,
        endpoint_id: str | None = None,
        api_key: str | None = None,
        base_url: str | None = None,
    ):
        self.api_key = api_key or SETTINGS.runpod_api_key
        if base_url:
            self.base_url = base_url.rstrip("/")
        else:
            endpoint_id = endpoint_id or SETTINGS.runpod_endpoint_id
            self.base_url = runpod_base_url_for(endpoint_id)
        self._session: aiohttp.ClientSession | None = None

    async def _session_or_new(self) -> aiohttp.ClientSession:
        if self._session is None or self._session.closed:
            self._session = aiohttp.ClientSession(
                timeout=aiohttp.ClientTimeout(total=120),
                headers={"Authorization": f"Bearer {self.api_key}"},
            )
        return self._session

    async def close(self):
        if self._session and not self._session.closed:
            await self._session.close()
            self._session = None

    async def _request(self, method: str, path: str, **kwargs) -> dict[str, Any]:
        session = await self._session_or_new()
        async with session.request(method, f"{self.base_url}{path}", **kwargs) as response:
            body = await response.text()
            if not response.ok:
                raise RuntimeError(f"RunPod {response.status}: {body[:500]}")
            try:
                return json.loads(body)
            except json.JSONDecodeError:
                raise RuntimeError(f"RunPod returned non-JSON response: {body[:500]}")

    async def run(self, job_input: dict[str, Any]) -> str:
        """Queue a job; returns the RunPod job id."""
        body: dict[str, Any] = {"input": job_input}
        if SETTINGS.runpod_s3_endpoint and SETTINGS.runpod_s3_bucket:
            s3 = {
                "accessId": SETTINGS.runpod_s3_access_id,
                "accessSecret": SETTINGS.runpod_s3_access_secret,
                "bucketName": SETTINGS.runpod_s3_bucket,
                "endpointUrl": SETTINGS.runpod_s3_endpoint,
            }
            if SETTINGS.runpod_s3_region:
                s3["region"] = SETTINGS.runpod_s3_region
            body["s3Config"] = s3
        result = await self._request("POST", "/run", json=body)
        job_id = result.get("id")
        if not job_id:
            raise RuntimeError(f"RunPod /run did not return a job id: {result}")
        return job_id

    async def status(self, job_id: str) -> dict[str, Any]:
        return await self._request("GET", f"/status/{job_id}")

    async def cancel(self, job_id: str) -> dict[str, Any]:
        return await self._request("POST", f"/cancel/{job_id}")

    async def wait_for_completion(
        self,
        job_id: str,
        timeout: float | None = None,
        poll_interval: float | None = None,
    ) -> dict[str, Any]:
        """Poll /status until a terminal state; returns the full status payload."""
        timeout = timeout or SETTINGS.runpod_job_timeout
        poll_interval = poll_interval or SETTINGS.runpod_poll_interval
        loop = asyncio.get_event_loop()
        deadline = loop.time() + timeout
        while loop.time() < deadline:
            result = await self.status(job_id)
            state = result.get("status", "")
            if state in TERMINAL_STATES:
                return result
            await asyncio.sleep(poll_interval)
        return {"id": job_id, "status": "TIMED_OUT", "error": f"job exceeded {timeout}s"}
