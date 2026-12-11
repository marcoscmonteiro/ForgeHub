# Arquitetura Técnica — Workflow Studio & Comfy Cloud

## 1. Visão Geral

```mermaid
flowchart LR
    UI["WorkflowStudioView.tsx + RecipeForm.tsx"] --> API["api.ts (HTTP/JSON)"]
    API --> Main["main.py (FastAPI)"]
    Main --> Insp["workflow_inspector.py\n(ui_to_api / inspect / merge / validate)"]
    Main --> Cat["workflow_catalog.py\n(official / custom runpod / comfy-cloud)"]
    Main --> Exec["executor.py\n(_apply_parameters / _bypass_nodes)"]
    Exec --> CC["comfy_cloud_client.py\n(v1 userdata/object_info + v2 assets/jobs)"]
    CC --> Cloud["https://cloud.comfy.org"]
    Exec --> RP["RunPod Client / Serverless"]
```

---

## 2. Layout de Armazenamento

```text
ForgeHub/
├── workflows/                              # Workflows oficiais RunPod (somente leitura)
└── data/storage/
    ├── cache/comfy_object_info.json        # Cache de /api/object_info (TTL 1h)
    └── custom_workflows/
        ├── runpod/                         # Clones/customizações RunPod (<id>.json + .meta.json)
        └── comfy-cloud/                    # Workflows importados do Comfy.org (<id>.json + .meta.json)
```

---

## 3. Endpoints HTTP do Backend (`forgehub_backend/main.py`)

| Método & Rota | Finalidade |
|---|---|
| `POST /comfy-cloud/test` | Testa conectividade e credencial via `GET /api/user`. |
| `GET /comfy-cloud/workflows` | Lista workflows remotos (`GET /api/userdata?dir=workflows/&recurse=true`) cruzando com os já importados localmente. |
| `POST /comfy-cloud/workflows/download` | Baixa workflow remoto + `object_info`, converte UI → API e retorna `draft_meta` + `nodes` + `warnings`. |
| `POST /comfy-cloud/workflows/{workflow_id}/sync` | Rebaixa o grafo remoto, faz merge preservando customizações do `.meta.json` e retorna órfãos/novos recomendados. |
| `DELETE /comfy-cloud/workflows/remote` | Remove arquivo remoto no Comfy.org (`DELETE /api/userdata/{path}`). |
| `POST /workflows/inspect` | Inspeciona um JSON local (API ou UI) e gera `draft_meta` sem salvar em disco. |
| `POST /workflows/validate` | Executa `validate_workflow_meta(workflow, meta)` e retorna `{valid, has_errors, has_warnings, summary, issues}`. |
| `GET /workflows/{workflow_id}/inspect` | Carrega workflow existente (custom ou oficial) para edição/visualização no Studio. |
| `POST /workflows/{workflow_id}/clone` | Clona workflow oficial do RunPod para `custom_workflows/runpod/`. |
| `POST /workflows/custom` | Cria workflow customizado em disco (`runpod` ou `comfy_cloud`). |
| `PUT /workflows/custom/{workflow_id}` | Atualiza workflow/meta customizado (retorna `403` para oficiais). |
| `DELETE /workflows/custom/{workflow_id}` | Exclui workflow customizado local (e opcionalmente o remoto se `?delete_remote=true`). |

---

## 4. Schema `.meta.json` e Modificadores Suportados

### Campos de Workflow (`WorkflowMeta`)
- Identificação e roteamento: `id`, `name`, `category`, `description`, `tags`, `order`, `outputs`, `format` (`"api"` | `"ui"`), `provider` (`"runpod"` | `"comfy_cloud"`), `is_custom`.
- Origem/Execução: `remote_source_path`, `base_workflow_id`, `comfy_cloud_url`, `handler`, `remote_file`, `endpoint_id`, `endpoint_name`, `requires_endpoint`, `public_endpoint`, `price_hint`.
- `bypass_groups`: mapa `{"<grupo>": ["<node_id>", ...]}` para desligar grupos de nós quando `enable_<grupo>` está `"off"`.

### Campos e Modificadores de Parâmetro (`WorkflowParam`)
- **Identidade & Roteamento:**
  - `key`: identificador no formulário (com suporte a chaves especiais: `prompt`, `enhance`, `images`, `image_size`, `seed`, `enable_<grupo>`).
  - `target`: `"node:<node_id>:<widget>"`, `"prompt"` (concatenado ao prompt principal) ou `"job"` (controle virtual / `splits` / mídia).
  - `prepend` *(bool)*: quando `target == "prompt"`, insere o texto antes do prompt principal.
- **Apresentação (`RecipeForm.tsx`):**
  - `type`: `"text"` | `"int"` | `"float"` | `"bool"` | `"select"` | `"images"` | `"video"` | `"audio"`.
  - `widget` *(opcional)*: `"auto"` | `"aspect_ratio"` | `"searchable_select"` | `"toggle"` | `"chips"` | `"textarea"` | `"wildcard_textarea"`.
  - `section` *(opcional)*: `"Prompt"` | `"Generation"` | `"Enhancer (QwenVL)"`.
  - `wildcard_prefix` *(opcional)*: restringe autocomplete de wildcards (ex.: `"mmh3/"`).
  - `parent` *(opcional)*: chave de toggle pai (`enable_<grupo>`) que controla visibilidade condicional do card.
  - `splits` *(opcional)*: lista de destinos (ex.: `["129:98:width", "129:98:height"]`) populados por regex `(\d+)[xX*](\d+)` de um `select`.
  - `cast` *(opcional)*: `"int"` | `"float"` para converter valores antes de aplicar no grafo.
  - `max` *(opcional)*: limite de imagens para `type: "images"`.

---

## 5. Pipeline `ui_to_api` (`workflow_inspector.py`)

1. Detecta se o JSON já está em formato API (`_is_api_format`).
2. Carrega definições de Subgraphs em `definitions.subgraphs` por UUID.
3. Achata recursivamente (`_flatten_graph`) com prefixos `<inst_id>:` (suportando subgraphs aninhados), resolvendo fios através de `Reroute` e `inputNode` (`-10`) / `outputNode` (`-20`).
4. Alinha `widgets_values` via `_ordered_widget_specs_from_input_def` usando `object_info`:
   - Avança corretamente em widgets ligados e pula strings `control_after_generate` (`fixed`/`increment`/`decrement`/`randomize`) após seeds.
   - Suporta `COMFY_DYNAMICCOMBO_V3` recursivamente com separador `.` (ex.: `sampling_mode.temperature`).
5. **Síntese seletiva de nós primitivos (`_primitive_class_and_default`):**
   - Para entradas de Subgraph sem link externo ou `PrimitiveNode` no canvas:
     - Se houver **fan-out** (`2+` consumidores) ou consumidor de link obrigatório (`forceInput` / `*`), sintetiza `PrimitiveStringMultiline` / `PrimitiveInt` / `PrimitiveFloat` / `PrimitiveBoolean` (exceto `COMBO`).
     - Se houver **1 único consumidor** regular ou `COMBO`, injeta o valor literal diretamente no nó interno.

---

## 6. Contrato Comfy Cloud API v1/v2 (`comfy_cloud_client.py` + `executor.py`)

| Operação | Endpoint | Regras críticas |
|---|---|---|
| Autenticação | Todos | Enviar **`X-API-Key`** (v1) **e** **`Authorization: Bearer <key>`** (v2). |
| Usuário / Dados / Schema | `GET /api/user`, `/api/userdata`, `/api/object_info` | Endpoints v1. |
| Upload de mídia | `POST /api/v2/assets` | Multipart **em streaming**: enviar `content_type` e `file_path` **antes** de `file` (sempre por último). |
| Referência no grafo | `LoadImage` / `LoadVideo` / `LoadAudio` | Usar objeto `{"__type": "core/ASSET", "info": {"id": "<uuid>", "file_path": "..."}}`. |
| Submissão de job | `POST /api/v2/jobs` | Corpo JSON: `{"workflow": <api_graph>}` (+ header `Idempotency-Key` opcional). |
| Polling / Cancelamento | `GET /api/v2/jobs/{id}`, `POST .../cancel` | Mapear `succeeded` → `COMPLETED`, `canceling` → `IN_PROGRESS`, `JobError` dict → `message`, URLs relativas → `base_url + url`. |

---

## 7. Motor de Validação (`validate_workflow_meta`)

Verifica 18+ condições antes de salvar/executar, classificadas em `error`, `warning` e `info`:
- **Erros (`error`):** `empty_key`, `duplicate_key`, `invalid_node_target`, `missing_node`, `missing_widget`, `connected_input_link`, `invalid_split_target`.
- **Avisos (`warning`):** `broken_node_target`, `ignored_job_param`, `missing_primary_prompt`, `unknown_target`, `type_mismatch`, `invalid_split_option`, `empty_select_options`, `default_not_in_options`, `empty_bypass_group`, `missing_bypass_node` *(auto-fix)*, `orphan_bypass_toggle`, `enhance_without_prompt`, `missing_media_loader`, `empty_outputs`.
- **Sugestões (`info`):** `legacy_node_target` *(auto-fix: promove `target: "node"` para `node:<id>:<widget>`)*.
