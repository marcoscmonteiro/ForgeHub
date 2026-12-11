"""Workflow catalog: load and inspect ComfyUI API-format workflows."""

import json
import os
import re
import uuid
from pathlib import Path
from typing import Any

from forgehub_backend.config import SETTINGS
from forgehub_backend.models import WorkflowMeta
from forgehub_backend.param_roles import migrate_meta_dict_to_v2


CATEGORY_HINTS = {
    "image": ["LoadImage", "SaveImage", "PreviewImage", "EmptyLatentImage", "VAEEncode", "VAEDecode"],
    "video": ["LoadVideo", "SaveVideo", "VideoCombine", "LTX", "Wan", "MiniMax", "MMAudio", "CogVideo"],
    "audio": ["LoadAudio", "SaveAudio", "Audio", "MMAudio", "SeedanceAudio"],
    "agent": ["Qwen", "LLM", "Prompt", "Text"],
}


def _slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def _workflow_id(path: Path, base_dir: Path) -> str:
    try:
        rel = path.relative_to(base_dir)
    except ValueError:
        rel = Path(path.name)
    return _slugify(str(rel.with_suffix("")))


def _is_api_format(workflow: dict[str, Any]) -> bool:
    return any(
        isinstance(node, dict) and "class_type" in node
        for node in workflow.values()
    )


def _score_categories(classes: set[str]) -> str:
    # Output type is the strongest signal: a workflow that saves video/audio
    # belongs to that category even when image nodes (frames, previews) are
    # present in the graph.
    if any("videocombine" in cls or "savevideo" in cls for cls in classes):
        return "video"
    if any("saveaudio" in cls or "audiosave" in cls for cls in classes):
        return "audio"
    scores = {}
    for category, hints in CATEGORY_HINTS.items():
        score = sum(1 for hint in hints if any(hint.lower() in cls for cls in classes))
        scores[category] = score
    if not scores or max(scores.values()) == 0:
        return "other"
    return max(scores, key=scores.get)


def _guess_category(workflow: dict[str, Any]) -> str:
    classes = {node.get("class_type", "").lower() for node in workflow.values() if isinstance(node, dict)}
    return _score_categories(classes)


def _ui_node_types(workflow: dict[str, Any]) -> set[str]:
    """Collect node type names from a UI-format (canvas) workflow graph."""
    nodes = workflow.get("nodes")
    if not isinstance(nodes, list):
        return set()
    return {
        str(node.get("type", "")).lower()
        for node in nodes
        if isinstance(node, dict)
    }


def _guess_category_ui(workflow: dict[str, Any]) -> str:
    return _score_categories(_ui_node_types(workflow))


def _outputs_from_types(classes: set[str]) -> list[str]:
    outputs = []
    for cls in classes:
        if cls in ("saveimage", "previewimage"):
            outputs.append("image")
        elif "savevideo" in cls or "videocombine" in cls:
            outputs.append("video")
        elif "saveaudio" in cls or "audiosave" in cls:
            outputs.append("audio")
    return list(set(outputs)) or ["unknown"]


def _extract_parameters(workflow: dict[str, Any]) -> list[dict[str, Any]]:
    parameters = []
    for node_id, node in workflow.items():
        if not isinstance(node, dict):
            continue
        inputs = node.get("inputs", {})
        for key, value in inputs.items():
            if isinstance(value, (str, int, float, bool)) and not isinstance(value, list):
                parameters.append({
                    "node_id": node_id,
                    "widget": key,
                    "type": type(value).__name__,
                    "value": value,
                })
    return parameters[:50]


def _extract_outputs(workflow: dict[str, Any]) -> list[str]:
    outputs = []
    for node in workflow.values():
        if not isinstance(node, dict):
            continue
        class_type = node.get("class_type", "")
        if class_type in ("SaveImage", "PreviewImage"):
            outputs.append("image")
        elif class_type in ("SaveVideo", "VideoCombine"):
            outputs.append("video")
        elif "SaveAudio" in class_type or "AudioSave" in class_type:
            outputs.append("audio")
    return list(set(outputs)) or ["unknown"]


def load_workflow(path: Path) -> dict[str, Any]:
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    if isinstance(data, dict):
        return data
    raise ValueError(f"Workflow file {path} does not contain a JSON object")


def _write_json_atomic(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{uuid.uuid4().hex[:8]}.tmp")
    try:
        tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def _as_v2(meta: WorkflowMeta) -> WorkflowMeta:
    """Custom workflows are persisted only as schema v2 (explicit roles)."""
    return WorkflowMeta(**migrate_meta_dict_to_v2(meta.model_dump(exclude_none=True)))


def load_meta(
    path: Path,
    workflow: dict[str, Any] | None = None,
    base_dir: Path | None = None,
    *,
    is_custom: bool = False,
) -> WorkflowMeta:
    meta_path = path.with_suffix(".meta.json")
    if meta_path.exists():
        with open(meta_path, "r", encoding="utf-8") as f:
            raw = json.load(f)
        if is_custom or raw.get("is_custom"):
            # Custom workflows (Workflow Studio) are always served as schema v2.
            raw = migrate_meta_dict_to_v2(raw)
        meta = WorkflowMeta(**raw)
        meta.is_custom = is_custom or bool(raw.get("is_custom", False))
        if "requires_endpoint" in raw:
            meta.requires_endpoint = bool(raw["requires_endpoint"]) and (meta.provider != "comfy_cloud")
        else:
            meta.requires_endpoint = (meta.provider != "comfy_cloud") and ("endpoint_id" in raw or "endpoint_name" in raw)
        if workflow is not None and not _is_api_format(workflow) and not raw.get("public_endpoint"):
            meta.format = "ui"
        return meta

    wf_id = _workflow_id(path, base_dir) if base_dir else _slugify(path.stem)
    name = path.stem.replace("_", " ").replace("-", " ").title()
    is_api = _is_api_format(workflow) if workflow else True
    if workflow and is_api:
        category = _guess_category(workflow)
        parameters = _extract_parameters(workflow)
        outputs = _extract_outputs(workflow)
    elif workflow:
        # UI format: category/outputs inferred from nodes[].type, parameters
        # left empty (widgets are resolved at conversion time via object_info).
        ui_types = _ui_node_types(workflow)
        category = _score_categories(ui_types)
        parameters = []
        outputs = _outputs_from_types(ui_types)
    else:
        category = "other"
        parameters = []
        outputs = ["unknown"]
    return WorkflowMeta(
        id=wf_id,
        name=name,
        category=category,
        description="",
        parameters=parameters,
        outputs=outputs,
        format="api" if is_api else "ui",
        is_custom=is_custom,
    )


class WorkflowCatalog:
    def __init__(self, directory: Path | None = None, custom_directory: Path | None = None):
        self.directory = directory
        self.custom_directory = custom_directory

    def _dir(self) -> Path:
        # Resolved per call: the startup workflow sync repoints
        # SETTINGS.workflow_dir when the synced copy lands.
        return self.directory or SETTINGS.workflow_dir

    def _custom_dir(self) -> Path | None:
        if self.custom_directory is not None:
            return self.custom_directory
        if self.directory is not None:
            return None
        return SETTINGS.custom_workflows_dir

    def _scan_roots(self) -> list[tuple[Path, bool]]:
        roots: list[tuple[Path, bool]] = [(self._dir(), False)]
        custom_dir = self._custom_dir()
        if custom_dir is not None:
            roots.append((custom_dir, True))
        return roots

    def list_workflows(self) -> list[WorkflowMeta]:
        results: list[WorkflowMeta] = []
        seen_ids: set[str] = set()
        for directory, is_custom in self._scan_roots():
            if not directory.exists():
                continue
            for path in sorted(directory.rglob("*.json")):
                if path.name.endswith(".meta.json"):
                    continue
                try:
                    workflow = load_workflow(path)
                    meta = load_meta(path, workflow, directory, is_custom=is_custom)
                    if (
                        meta.provider != "comfy_cloud"
                        and meta.requires_endpoint
                        and not meta.endpoint_id
                        and not meta.endpoint_name
                    ):
                        continue  # dedicated endpoint not configured yet
                    if meta.id in seen_ids:
                        continue
                    seen_ids.add(meta.id)
                    results.append(meta)
                except Exception as exc:
                    print(f"[ForgeHub] Failed to load workflow {path}: {exc}")
        results.sort(key=lambda m: (m.order if m.order is not None else 9999, m.name.lower()))
        return results

    def find_workflow_path(self, workflow_id: str) -> tuple[Path, dict[str, Any], WorkflowMeta, bool] | None:
        # Search custom workflows first, then official synced workflows.
        roots: list[tuple[Path, bool]] = []
        custom_dir = self._custom_dir()
        if custom_dir is not None:
            roots.append((custom_dir, True))
        roots.append((self._dir(), False))
        for directory, is_custom in roots:
            if not directory.exists():
                continue
            for path in sorted(directory.rglob("*.json")):
                if path.name.endswith(".meta.json"):
                    continue
                try:
                    workflow = load_workflow(path)
                    meta = load_meta(path, workflow, directory, is_custom=is_custom)
                    if meta.id == workflow_id or _slugify(path.stem) == workflow_id:
                        return path, workflow, meta, is_custom
                except Exception:
                    continue
        return None

    def get_workflow(self, workflow_id: str) -> tuple[dict[str, Any], WorkflowMeta] | None:
        found = self.find_workflow_path(workflow_id)
        if found is None:
            return None
        return found[1], found[2]

    def save_custom_workflow(
        self,
        workflow: dict[str, Any],
        meta: WorkflowMeta,
        *,
        overwrite: bool = False,
    ) -> tuple[Path, WorkflowMeta]:
        custom_root = self._custom_dir() or SETTINGS.custom_workflows_dir
        subdir = "comfy-cloud" if meta.provider == "comfy_cloud" else "runpod"
        slug = _slugify(meta.id or meta.name)
        if not slug:
            raise ValueError("Workflow id or name must contain alphanumeric characters")
        if not overwrite and self.find_workflow_path(slug) is not None:
            raise ValueError(f"Workflow '{slug}' already exists")
        saved_meta = _as_v2(meta).model_copy(update={
            "id": slug,
            "is_custom": True,
            "format": "api" if _is_api_format(workflow) else "ui",
            "requires_endpoint": False if meta.provider == "comfy_cloud" else meta.requires_endpoint,
        })
        dest_dir = custom_root / subdir
        wf_path = dest_dir / f"{slug}.json"
        meta_path = dest_dir / f"{slug}.meta.json"
        _write_json_atomic(wf_path, workflow)
        _write_json_atomic(meta_path, saved_meta.model_dump(exclude_none=True))
        return wf_path, saved_meta

    def update_custom_workflow(
        self,
        workflow_id: str,
        meta: WorkflowMeta,
        workflow: dict[str, Any] | None = None,
    ) -> tuple[Path, WorkflowMeta]:
        found = self.find_workflow_path(workflow_id)
        if found is None:
            raise FileNotFoundError(f"Workflow '{workflow_id}' not found")
        path, existing_wf, _, is_custom = found
        if not is_custom:
            raise PermissionError("Official RunPod workflows are read-only; clone to custom first.")
        target_wf = workflow if workflow is not None else existing_wf
        updated_meta = _as_v2(meta).model_copy(update={
            "id": workflow_id,
            "is_custom": True,
            "format": "api" if _is_api_format(target_wf) else "ui",
            "requires_endpoint": False if meta.provider == "comfy_cloud" else meta.requires_endpoint,
        })
        if workflow is not None:
            _write_json_atomic(path, workflow)
        _write_json_atomic(path.with_suffix(".meta.json"), updated_meta.model_dump(exclude_none=True))
        return path, updated_meta

    def delete_custom_workflow(self, workflow_id: str) -> WorkflowMeta:
        found = self.find_workflow_path(workflow_id)
        if found is None:
            raise FileNotFoundError(f"Workflow '{workflow_id}' not found")
        path, _, meta, is_custom = found
        if not is_custom:
            raise PermissionError("Official RunPod workflows cannot be deleted.")
        path.unlink(missing_ok=True)
        path.with_suffix(".meta.json").unlink(missing_ok=True)
        return meta

    def clone_workflow(
        self,
        source_id: str,
        *,
        new_name: str = "",
        new_id: str = "",
    ) -> tuple[dict[str, Any], WorkflowMeta]:
        found = self.get_workflow(source_id)
        if found is None:
            raise FileNotFoundError(f"Workflow '{source_id}' not found")
        workflow, src_meta = found
        if new_id.strip():
            slug = _slugify(new_id)
            if not slug:
                raise ValueError("Invalid workflow id")
            if self.find_workflow_path(slug) is not None:
                raise ValueError(f"Workflow '{slug}' already exists")
        else:
            base_slug = f"{src_meta.id}-custom"
            slug = base_slug
            idx = 2
            while self.find_workflow_path(slug) is not None:
                slug = f"{base_slug}-{idx}"
                idx += 1
        cloned_meta = src_meta.model_copy(update={
            "id": slug,
            "name": new_name.strip() or f"{src_meta.name} (Custom)",
            "is_custom": True,
            "base_workflow_id": src_meta.id,
            "remote_source_path": "",
        })
        _, saved_meta = self.save_custom_workflow(workflow, cloned_meta, overwrite=True)
        return workflow, saved_meta
