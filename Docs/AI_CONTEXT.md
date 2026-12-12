# AI Agent Handoff Context — Workflow Studio & Comfy.org (`v2`)

> **Use this file at the start of any clean prompt** (`@ForgeHub/Docs/AI_CONTEXT.md`) when continuing work on Workflow Studio, `.meta.json` editing/validation, `ui_to_api`, or Comfy Cloud execution.

---

## 1. Module Purpose
The **Workflow Studio** enables users to:
1. Browse, download, sync, and delete workflows hosted on **Comfy Cloud** (`https://cloud.comfy.org`).
2. Clone official **RunPod** workflows (read-only originals in `workflows/`) into editable custom copies (`storage/custom_workflows/runpod/`).
3. Import local ComfyUI JSON files (both API format and UI canvas format, including nested Subgraphs).
4. Visually construct and validate `.meta.json` form definitions with live `<RecipeForm />` preview, then execute jobs against either **Comfy Cloud** (`provider: "comfy_cloud"`) or **RunPod** (`provider: "runpod"`).

---

## 2. File Map (21 Core Files)

### Backend (`forgehub_backend/`)
| File | Responsibility |
|---|---|
| `comfy_cloud_client.py` | Async HTTP client for Comfy v1 (`/api/user`, `/api/userdata`, `/api/object_info`) and v2 (`/api/v2/assets`, `/api/v2/jobs`). |
| `param_roles.py` | Schema v2 semantic roles (`VALID_ROLES`), `effective_role()` with v1 legacy fallback, idempotent `migrate_meta_dict_to_v2()`, and `runpod_media_only_plan()`. |
| `workflow_inspector.py` | `ui_to_api()` (subgraph flattening, `COMFY_DYNAMICCOMBO_V3`, selective `Primitive*` synthesis), `inspect_workflow()` (emits v2), `merge_meta_on_update()`, `validate_workflow_meta()` (role-aware). |
| `workflow_catalog.py` | Discovers official `workflows/`, `storage/custom_workflows/runpod/`, and `storage/custom_workflows/comfy-cloud/`. Blocks editing/deleting official RunPod workflows (`403`). Auto-migrates custom workflows to `schema_version: 2` on load/save. |
| `executor.py` | Dispatches jobs to `comfy_cloud` or `runpod` (with `patch_mode: "media_only"` for graph-resolved custom v2), uploads input media (`_upload_and_patch_comfy_cloud_media` + `core/ASSET`), patches graph parameters (`_apply_parameters`), bypasses nodes (`_bypass_nodes`), polls status (`_normalize_comfy_cloud_status`), downloads outputs with auth headers. |
| `main.py` | HTTP routes (`/comfy-cloud/*`, `/workflows/inspect`, `/workflows/validate`, `/workflows/custom*`, `/workflows/{id}/clone`), role-driven `_split_parameters()`, `Prompt Assist`, multi-`random_seed` (`-1`), and `patch_mode: "media_only"` in `_submit_single_job()`. |
| `models.py` | `WorkflowParameter` (`role`), `WorkflowMeta` (`schema_version`, `provider`, `comfy_cloud_url`, `remote_source_path`, `base_workflow_id`, `is_custom`), `JobRecord` (`provider`), `BatchRecord` (`provider`). |
| `config.py` | `SETTINGS.comfy_cloud_api_key`, `SETTINGS.comfy_cloud_base_url`, `custom_runpod_workflows_dir`, `custom_comfy_cloud_workflows_dir`. |
| `job_store.py` | SQLite persistence of `provider` on jobs and batches. |
| `files.py` | Authenticated output file downloads (`headers` passed to `aiohttp`). |

### Frontend (`forgehub-app/src/`)
| File | Responsibility |
|---|---|
| `components/studio/WorkflowStudioView.tsx` | 3-column Studio UI (v2 only): Sources (`Custom`, `Clone RunPod`, `Comfy.org`, `Import JSON`), Form & Parameters (`.meta`) editor + Visual/JSON toggle + Validation/Auto-fix + explicit `role` selector + read-only `target` with binding picker + drag-and-drop cards, and Live `<RecipeForm />` Preview. |
| `paramRoles.ts` | Client-side mirror of `param_roles.py` (`effectiveRole`, `firstWithRole`, `primaryPromptKey`, `migrateParamsToV2`). |
| `components/RecipeForm.tsx` | Dynamic form renderer driven by `widget` + `role` (`aspect_ratio`, `searchable_select`, `wildcard_textarea`, `toggle`, `chips`, `textarea`, `splits`, `parent` visibility, `wildcard_prefix`, `enhancer_toggle` 3-mode selector). |
| `App.tsx` | Integrates `"studio"` mode, refreshes catalog after Studio saves, merges missing defaults on active workflow updates without wiping user edits. |
| `api.ts` | TypeScript interfaces (`WorkflowParam`, `Workflow`, `InspectWorkflowResult`, `WorkflowValidationResult`, etc.) and client methods (`validateWorkflow`, `syncComfyCloudWorkflow`, etc.). |
| `components/SettingsDialog.tsx` | Comfy Cloud API Key / URL configuration and connection test. |
| `components/ModeSwitcher.tsx` & `Sidebar.tsx` | Studio mode tab + `Edit in Studio` / `COMFY` badges. |
| `i18n.ts` | Translations in `en`, `it`, `es`, `pt` (all keys MUST exist in all 4 locales). |

### Tests (`tests/`)
- `tests/test_comfy_cloud_phase1.py` (client, settings, store)
- `tests/test_comfy_cloud_phase2.py` (executor, media upload, polling, `core/ASSET`, v2 status/error)
- `tests/test_comfy_cloud_phase3.py` (UI-to-API, subgraphs, `DynamicCombo`, `Primitive*` fan-out, validator, `Prompt Assist`, `Seed -1`, sync, clone)
- `tests/test_comfy_cloud_phase5_e2e.py` (end-to-end FastAPI `TestClient` lifecycle)
- `tests/test_meta_v2_roles.py` (schema v2 roles, v1→v2 migration, validator role rules, multi-seed randomization, `patch_mode: "media_only"`)

---

## 3. Non-Negotiable Architectural Invariants

1. **`Key` / `Role` / `Target` / `Widget` separation (schema `v2`):**
   - `Key` is strictly the unique form/state identifier (`values[key]`). In `v2`, `key` carries no runtime or visual behaviour.
   - `Role` (`param_roles.py` / `paramRoles.ts`) defines runtime behaviour (`none`, `primary_prompt`, `prompt_modifier`, `random_seed`, `enhancer_toggle`, `bypass_toggle`, `media_image`, `media_video`, `media_audio`, `resolution_split`). Official `v1` metas without `role` fall back via `effective_role()`. Custom workflows in the Studio are always migrated to `schema_version: 2`.
   - `Target` is the physical graph address (`node:<node_id>:<widget>`, `"prompt"`, `"bypass_group:<name>"`, or `"job"`), read-only in the Studio (changeable only via the node/widget binding picker).
   - `Widget` controls UI presentation only.
   - `node_id` can contain colons when flattened from subgraphs (e.g. `"58:15"`, `"459:in_0"`). **ALWAYS use `rsplit(":", 1)`**, never `split(":", 1)`.
2. **Official RunPod workflows are immutable:**
   - Do not modify files in `ForgeHub/workflows/` via Studio or create `workflow_overrides/`. Editable RunPod copies live only in `storage/custom_workflows/runpod/`.
3. **Comfy Cloud API v1 vs v2 contract:**
   - `auth_headers()` MUST send **both** `"X-API-Key"` (for v1 `/api/userdata`, `/api/object_info`, `/api/user`) and `"Authorization": "Bearer ..."` (required by v2 `/api/v2/*`).
   - `POST /api/v2/jobs` payload key is **`"workflow"`** (not `"prompt"`).
   - `POST /api/v2/assets` multipart field order MUST be: `content_type` -> `file_path` -> `file` (last).
   - Uploaded media references inside the v2 workflow graph MUST use `{"__type": "core/ASSET", "info": {"id": ..., "file_path": ...}}`.
   - Official v2 `JobStatus` values include `queued`, `running`, `succeeded`, `canceling`, `canceled`, `failed`, `expired` (and `error` may be a `JobError` dict).
4. **UI-to-API conversion rules (`workflow_inspector.py`):**
   - `widgets_values` cursor in `expand_subgraph()` MUST advance on **all** widget inputs (even linked ones) and skip `control_after_generate` strings after seeds.
   - `COMFY_DYNAMICCOMBO_V3` sub-widgets are keyed with `.` separator (e.g. `sampling_mode.temperature`).
   - Synthesize `Primitive*` nodes **only** for fan-out (`len(consumers) > 1`) or `forceInput`/`*` consumers, and **never** for `COMBO` inputs. Inject single-consumer regular/COMBO values directly into the target node.
5. **Seed `-1 = random`:**
   - Seed widgets import with `default: -1`. `_submit_single_job()` replaces negative integers on seed targets with `secrets.randbelow(2**53)` and logs the actual seed in `parameters_expanded`.
6. **React card identity in `WorkflowStudioView.tsx`:**
   - Never key parameter cards by `p.key`. Use `paramUids` and `expandedAdvancedUids` kept in lockstep with `draftMeta.parameters`.

---

## 4. Environment & Verification Commands (Windows PowerShell 5.1)
- Shell uses `;` (not `&&`). Always use `npm.cmd` (not `npm.ps1`).
- `tsc --noEmit` enforces `noUnusedLocals`.
- Every i18n key must be added to `Translations` and all 4 locales (`en`, `it`, `es`, `pt`).
- Backend tests:
  ```powershell
  Set-Location "c:\Users\marco\source\ForgeHub-Companion\ForgeHub"
  .\.venv\Scripts\python.exe -m pytest tests\test_comfy_cloud_phase1.py tests\test_comfy_cloud_phase2.py tests\test_comfy_cloud_phase3.py tests\test_comfy_cloud_phase5_e2e.py tests\test_serverless.py
  ```
- Frontend build:
  ```powershell
  Set-Location "c:\Users\marco\source\ForgeHub-Companion\ForgeHub\forgehub-app"
  npm.cmd run build
  ```
