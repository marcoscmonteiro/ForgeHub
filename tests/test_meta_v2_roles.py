"""Phase 1 of the v2 meta refactor: roles, v1->v2 migration, role-driven routing."""

from forgehub_backend.main import _is_seed_param, _split_parameters
from forgehub_backend.models import ExecuteRequest, WorkflowMeta
from forgehub_backend.param_roles import (
    ROLE_BYPASS_TOGGLE,
    ROLE_ENHANCER_TOGGLE,
    ROLE_MEDIA_IMAGE,
    ROLE_NONE,
    ROLE_PRIMARY_PROMPT,
    ROLE_PROMPT_MODIFIER,
    ROLE_RANDOM_SEED,
    ROLE_RESOLUTION_SPLIT,
    effective_role,
    migrate_meta_dict_to_v2,
    params_with_role,
)


def _req(**params):
    return ExecuteRequest(workflow_id="w", parameters=params)


def test_legacy_role_inference():
    groups = ["upscale"]
    assert effective_role({"key": "prompt"}, groups) == ROLE_PRIMARY_PROMPT
    assert effective_role({"key": "style", "target": "prompt"}, groups) == ROLE_PROMPT_MODIFIER
    assert effective_role({"key": "enhance"}, groups) == ROLE_ENHANCER_TOGGLE
    assert effective_role({"key": "enable_upscale"}, groups) == ROLE_BYPASS_TOGGLE
    assert effective_role({"key": "enable_other"}, groups) == ROLE_NONE
    assert effective_role({"key": "images", "type": "images"}) == ROLE_MEDIA_IMAGE
    assert effective_role({"key": "size", "splits": ["w", "h"]}) == ROLE_RESOLUTION_SPLIT
    assert effective_role({"key": "seed", "target": "node:58:15:noise_seed"}) == ROLE_RANDOM_SEED
    assert effective_role({"key": "steps", "target": "node:3:steps"}) == ROLE_NONE


def test_explicit_role_wins_and_invalid_falls_back():
    assert effective_role({"key": "x", "role": "random_seed"}) == ROLE_RANDOM_SEED
    assert effective_role({"key": "prompt", "role": "bogus"}) == ROLE_PRIMARY_PROMPT


def test_migration_is_idempotent_and_promotes_node_target():
    raw = {
        "id": "w",
        "name": "W",
        "bypass_groups": {"upscale": ["9"]},
        "parameters": [
            {"key": "58:15:noise_seed", "target": "node", "type": "int"},
            {"key": "enable_upscale", "target": "job"},
        ],
    }
    v2 = migrate_meta_dict_to_v2(raw)
    assert v2["schema_version"] == 2
    p0, p1 = v2["parameters"]
    assert p0["target"] == "node:58:15:noise_seed" and p0["role"] == ROLE_RANDOM_SEED
    assert p1["role"] == ROLE_BYPASS_TOGGLE
    assert migrate_meta_dict_to_v2(v2) == v2
    assert "role" not in raw["parameters"][0]  # input untouched


def test_two_random_seed_roles_with_distinct_keys():
    params = [
        {"key": "ksampler_seed", "role": "random_seed", "target": "node:3:seed"},
        {"key": "enhancer_seed", "role": "random_seed", "target": "node:7:seed"},
    ]
    assert len(params_with_role(params, ROLE_RANDOM_SEED)) == 2


def test_v2_split_requires_explicit_target_but_v1_keeps_colon_fallback():
    # Undeclared colon keys: legacy v1 routes them to the graph, v2 does not.
    v1 = WorkflowMeta(id="w", name="W", parameters=[])
    v2 = WorkflowMeta(id="w", name="W", parameters=[], schema_version=2)
    assert _split_parameters(_req(**{"3:seed": 5}), v1) == ({}, {"3:seed": 5})
    assert _split_parameters(_req(**{"3:seed": 5}), v2) == ({"3:seed": 5}, {})


def test_v2_bypass_group_target_routes_to_enable_flag():
    meta = WorkflowMeta(
        id="w", name="W", schema_version=2,
        parameters=[{"key": "up", "target": "bypass_group:upscale", "role": "bypass_toggle"}],
        bypass_groups={"upscale": ["9"]},
    )
    jobs, nodes = _split_parameters(_req(up="off"), meta)
    assert jobs == {"enable_upscale": "off"} and nodes == {}


def test_prompt_modifier_merges_into_renamed_primary_prompt():
    meta = WorkflowMeta(
        id="w", name="W", schema_version=2,
        parameters=[
            {"key": "main_text", "role": "primary_prompt", "target": "node:6:text"},
            {"key": "style", "role": "prompt_modifier", "target": "prompt"},
        ],
    )
    _, nodes = _split_parameters(_req(main_text="a cat", style="oil"), meta)
    assert nodes == {"6:text": "a cat\n\noil"}


def test_is_seed_param_backwards_compatible():
    assert _is_seed_param("seed", None) and _is_seed_param(None, "5:noise_seed")
    assert not _is_seed_param("steps", "5:steps")


# ---------------------------------------------------------------- Phase 2
from forgehub_backend.workflow_inspector import merge_meta_on_update, validate_workflow_meta  # noqa: E402

_GRAPH = {
    "3": {"class_type": "KSampler", "inputs": {"seed": 1, "steps": 20}},
    "7": {"class_type": "KSampler", "inputs": {"seed": 2}},
    "6": {"class_type": "CLIPTextEncode", "inputs": {"text": "x"}},
}


def _codes(result):
    return [i["code"] for i in result["issues"]]


def test_validator_flags_legacy_schema_with_migration_fix():
    meta = WorkflowMeta(id="w", name="W", parameters=[])
    res = validate_workflow_meta(_GRAPH, meta)
    legacy = [i for i in res["issues"] if i["code"] == "legacy_schema"]
    assert legacy and legacy[0]["fix"] == {"action": "migrate_to_v2"}
    v2 = WorkflowMeta(id="w", name="W", parameters=[], schema_version=2)
    assert "legacy_schema" not in _codes(validate_workflow_meta(_GRAPH, v2))


def test_validator_invalid_and_duplicate_roles():
    meta = WorkflowMeta(id="w", name="W", schema_version=2, parameters=[
        {"key": "a", "role": "primary_prompt", "target": "node:6:text"},
        {"key": "b", "role": "primary_prompt", "target": "node:6:text"},
        {"key": "c", "role": "nonsense", "target": "job"},
    ])
    codes = _codes(validate_workflow_meta(_GRAPH, meta))
    assert "duplicate_role" in codes and "invalid_role" in codes


def test_validator_allows_two_random_seeds_and_renamed_prompt():
    meta = WorkflowMeta(id="w", name="W", schema_version=2, provider="comfy_cloud", parameters=[
        {"key": "s1", "role": "random_seed", "target": "node:3:seed", "type": "int"},
        {"key": "s2", "role": "random_seed", "target": "node:7:seed", "type": "int"},
        {"key": "txt", "role": "primary_prompt", "target": "node:6:text"},
        {"key": "enh", "role": "enhancer_toggle", "target": "job"},
    ])
    codes = _codes(validate_workflow_meta(_GRAPH, meta))
    assert "duplicate_key" not in codes and "duplicate_role" not in codes
    assert "enhance_without_prompt" not in codes


def test_validator_orphan_bypass_toggle_by_role():
    meta = WorkflowMeta(id="w", name="W", schema_version=2, parameters=[
        {"key": "enable_x", "role": "bypass_toggle", "target": "job"},
    ])
    assert "orphan_bypass_toggle" in _codes(validate_workflow_meta(_GRAPH, meta))


def test_merge_on_update_preserves_role_and_emits_v2():
    old = WorkflowMeta(id="w", name="W", parameters=[
        {"key": "my_seed", "role": "random_seed", "target": "node:3:seed", "type": "int", "widget": "input"},
    ])
    out = merge_meta_on_update(old, _GRAPH)
    merged = out["merged_meta"]
    assert merged["schema_version"] == 2
    p = merged["parameters"][0]
    assert p["role"] == "random_seed" and p["target"] == "node:3:seed" and p["widget"] == "input"
    assert all("role" in r for r in out["new_recommended_parameters"])


# ---------------------------------------------------------------- Phase 4
import pytest  # noqa: E402

from forgehub_backend.main import _submit_single_job  # noqa: E402
from forgehub_backend.param_roles import runpod_media_only_plan  # noqa: E402


def _custom_v2(params, **kw):
    return WorkflowMeta(id="c", name="C", is_custom=True, schema_version=2, parameters=params, **kw)


def test_media_only_plan_for_fully_graph_resolved_custom_v2():
    meta = _custom_v2(
        [
            {"key": "prompt", "role": "primary_prompt", "target": "node:6:text"},
            {"key": "style", "role": "prompt_modifier", "target": "prompt"},
            {"key": "seed", "role": "random_seed", "target": "node:3:seed"},
            {"key": "ref", "role": "media_image", "type": "images", "target": "node:12:image"},
            {"key": "size", "role": "resolution_split", "target": "job", "splits": ["5:width", "node:5:height"]},
            {"key": "enable_up", "role": "bypass_toggle", "target": "job"},
        ],
        bypass_groups={"up": ["9"]},
    )
    assert runpod_media_only_plan(meta) == (True, {"images": ["12:image"]})


def test_media_only_plan_rejects_legacy_dependent_metas():
    # Clone of an official MMH3 workflow: job-level fields need the worker heuristics.
    clone = _custom_v2([
        {"key": "prompt", "role": "primary_prompt", "target": "job"},
        {"key": "config", "role": "none", "target": "job"},
    ])
    assert runpod_media_only_plan(clone)[0] is False
    enhancer = _custom_v2([{"key": "enhance", "role": "enhancer_toggle", "target": "job"}])
    assert runpod_media_only_plan(enhancer)[0] is False
    official = WorkflowMeta(id="o", name="O", parameters=[{"key": "x", "target": "node:1:x"}])
    assert runpod_media_only_plan(official)[0] is False
    cloud = _custom_v2([{"key": "x", "target": "node:1:x"}], provider="comfy_cloud")
    assert runpod_media_only_plan(cloud)[0] is False


class _Store:
    def create_job(self, rec):
        pass


class _Backend:
    def __init__(self):
        self.store = _Store()
        self.job_input = None
        self.parameters = None
        self.job_meta = None

    async def queue(self, workflow, parameters, job_input, **kw):
        self.parameters = parameters
        self.job_input = job_input
        self.job_meta = kw.get("job_meta")
        return "job-1"


@pytest.mark.asyncio
async def test_submit_sends_patch_mode_only_when_eligible():
    eligible = _custom_v2([
        {"key": "seed", "role": "random_seed", "target": "node:3:seed"},
        {"key": "ref", "role": "media_image", "type": "images", "target": "node:12:image"},
    ])
    backend = _Backend()
    await _submit_single_job(backend, {}, eligible, ExecuteRequest(workflow_id="c", parameters={"seed": 1}), "")
    assert backend.job_input["patch_mode"] == "media_only"
    assert backend.job_input["media_targets"] == {"images": ["12:image"]}

    legacy = _custom_v2([{"key": "config", "target": "job"}])
    backend = _Backend()
    await _submit_single_job(backend, {}, legacy, ExecuteRequest(workflow_id="c", parameters={"config": "a"}), "")
    assert "patch_mode" not in backend.job_input and "media_targets" not in backend.job_input


# ---------------------------------------------------------------- Phase 5
@pytest.mark.asyncio
async def test_submit_randomizes_multiple_random_seed_roles_independently():
    meta = _custom_v2([
        {"key": "ksampler_seed", "role": "random_seed", "target": "node:3:seed", "type": "int"},
        {"key": "enhancer_seed", "role": "random_seed", "target": "node:7:seed", "type": "int"},
    ])
    backend = _Backend()
    req = ExecuteRequest(workflow_id="c", parameters={"ksampler_seed": -1, "enhancer_seed": -1})
    await _submit_single_job(backend, {}, meta, req, "")
    s1 = backend.parameters["3:seed"]
    s2 = backend.parameters["7:seed"]
    assert isinstance(s1, int) and s1 >= 0
    assert isinstance(s2, int) and s2 >= 0
    assert s1 != s2
    expanded = backend.job_meta["parameters_expanded"]
    assert expanded["ksampler_seed"] == s1 and expanded["enhancer_seed"] == s2


@pytest.mark.asyncio
async def test_submit_v1_without_role_preserves_legacy_seed_and_bypass():
    v1 = WorkflowMeta(
        id="official",
        name="Official",
        schema_version=1,
        is_custom=False,
        bypass_groups={"upscale": ["9"]},
        parameters=[
            {"key": "seed", "target": "node:3:seed", "type": "int"},
            {"key": "enable_upscale", "target": "job", "type": "select"},
        ],
    )
    backend = _Backend()
    req = ExecuteRequest(workflow_id="official", parameters={"seed": -1, "enable_upscale": "off"})
    await _submit_single_job(backend, {}, v1, req, "")
    assert isinstance(backend.parameters["3:seed"], int) and backend.parameters["3:seed"] >= 0
    assert backend.job_input["bypass_nodes"] == ["9"]
    assert "patch_mode" not in backend.job_input


def test_validator_blocks_invalid_target_with_error():
    meta = _custom_v2([
        {"key": "bad_fmt", "role": "none", "target": "node:only_id", "type": "int"},
        {"key": "missing", "role": "none", "target": "node:999:seed", "type": "int"},
    ])
    res = validate_workflow_meta(_GRAPH, meta)
    assert res["has_errors"] is True
    assert res["valid"] is False
    codes = _codes(res)
    assert "invalid_node_target" in codes and "missing_node" in codes
