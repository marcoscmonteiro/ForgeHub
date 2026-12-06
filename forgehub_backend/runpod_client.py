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
    if isinstance(gpu, dict):
        if gpu.get("displayName"):
            return str(gpu["displayName"])
        if gpu.get("id"):
            return str(gpu["id"])
    if isinstance(pod.get("gpuDisplayName"), str):
        return pod["gpuDisplayName"]
    return ""


async def _fetch_serverless(session: aiohttp.ClientSession) -> list[dict[str, Any]]:
    async with session.get("https://api.runpod.io/v2/serverless") as resp:
        body = await resp.text()
        if not resp.ok:
            raise RuntimeError(f"Serverless HTTP {resp.status}: {body[:200]}")
        data = json.loads(body)
    items = data if isinstance(data, list) else next(
        (v for v in data.values() if isinstance(v, list)), [])
    return [
        {
            "id": ep.get("id", ""),
            "name": ep.get("name", ""),
            "gpus": ",".join(ep.get("gpu", {}).get("pools") or []),
            "workers": (ep.get("workers") or {}).get("max"),
            "createdAt": ep.get("createdAt", ""),
            "kind": "serverless",
        }
        for ep in items
        if isinstance(ep, dict) and ep.get("id")
    ]


async def _fetch_pods(session: aiohttp.ClientSession) -> list[dict[str, Any]]:
    async with session.get("https://api.runpod.io/v2/pods") as pods_resp:
        body = await pods_resp.text()
        if not pods_resp.ok:
            raise RuntimeError(f"Pods HTTP {pods_resp.status}: {body[:200]}")
        pods_data = json.loads(body)

    pod_items = pods_data if isinstance(pods_data, list) else (
        pods_data.get("pods")
        if isinstance(pods_data, dict) and isinstance(pods_data.get("pods"), list)
        else next((v for v in pods_data.values() if isinstance(v, list)), [])
        if isinstance(pods_data, dict) else []
    )
    pods: list[dict[str, Any]] = []
    for pod in pod_items:
        if not isinstance(pod, dict):
            continue
        pod_id = pod.get("id")
        if not pod_id:
            continue
        status = pod.get("status") or pod.get("desiredStatus")
        has_port_8000 = _pod_has_port_8000(pod)
        if status != "RUNNING" and not (status is None and has_port_8000):
            continue
        gpu_info = pod.get("gpu") if isinstance(pod.get("gpu"), dict) else {}
        pods.append({
            "id": f"https://{pod_id}-8000.proxy.runpod.net",
            "name": pod.get("name") or pod_id,
            "gpus": _pod_gpu_label(pod),
            "workers": pod.get("gpuCount") or gpu_info.get("count") or 1,
            "createdAt": pod.get("createdAt") or pod.get("startedAt") or pod.get("lastStartedAt") or "",
            "kind": "pod",
            "status": status or "RUNNING",
            "port8000": has_port_8000,
        })
    return pods


async def list_endpoints_with_warnings(
    api_key: str | None = None,
) -> tuple[list[dict[str, Any]], list[str]]:
    """List serverless endpoints and running Pods independently, returning (endpoints, warnings)."""
    key = api_key or SETTINGS.runpod_api_key
    if not key:
        raise RuntimeError("RunPod API key not set")
    async with aiohttp.ClientSession(
        timeout=aiohttp.ClientTimeout(total=20),
        headers={"Authorization": f"Bearer {key}"},
    ) as session:
        sv_res, pod_res = await asyncio.gather(
            _fetch_serverless(session),
            _fetch_pods(session),
            return_exceptions=True,
        )

    endpoints: list[dict[str, Any]] = []
    warnings: list[str] = []

    if isinstance(sv_res, BaseException):
        warnings.append(str(sv_res))
    else:
        endpoints.extend(sv_res)

    if isinstance(pod_res, BaseException):
        warnings.append(str(pod_res))
    else:
        endpoints.extend(pod_res)

    if isinstance(sv_res, BaseException) and isinstance(pod_res, BaseException):
        raise RuntimeError(f"RunPod lookup failed ({sv_res}; {pod_res})")

    return endpoints, warnings


async def list_endpoints(api_key: str | None = None) -> list[dict[str, Any]]:
    """List the account's serverless endpoints and running Pods. Lets the UI
    fill in endpoint ids or Pod URLs instead of asking the user to copy them."""
    endpoints, _ = await list_endpoints_with_warnings(api_key)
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
