# Decisões Arquiteturais (ADRs) e Lições Aprendidas

Este documento registra as decisões de design tomadas na construção do **Workflow Studio** e os problemas reais encontrados durante testes contra o `cloud.comfy.org`, evitando regressões futuras.

---

## Decisões Arquiteturais (ADRs)

### ADR-01 — Workflows oficiais RunPod são imutáveis
- **Decisão:** Não usar pasta `workflow_overrides/` nem permitir editar/excluir arquivos de `ForgeHub/workflows/`.
- **Motivo:** Manter atualizações upstream (`workflow_sync.py`) limpas e sem conflitos. Customizações de RunPod são feitas por **Clonagem** para `storage/custom_workflows/runpod/`.

### ADR-02 — Separação definitiva entre `Key` (UI/lógica) e `Target` (grafo)
- **Decisão:** Todo widget inspecionado nasce com `target: "node:<node_id>:<widget>"`, nunca `"node"`.
- **Motivo:** Permite renomear livremente a `Key` (ex.: `58:15:noise_seed` → `seed` ou `459:in_0:value` → `prompt`) para ativar comportamentos de UI sem quebrar o patch no grafo.
- **Cuidado:** `node_id` de subgraphs contém `:` (ex.: `459:458`). Sempre fazer split com `rsplit(":", 1)`.

### ADR-03 — Renderização explícita via `widget` + fallback inteligente
- **Decisão:** Introduzir `widget` explícito no `.meta.json` (`aspect_ratio`, `searchable_select`, `toggle`, `chips`, `textarea`, `wildcard_textarea`) em vez de depender exclusivamente do nome da `Key` (`image_size`, `prompt`).
- **Motivo:** Workflows do Comfy.org usam nomes arbitrários de widget (ex.: `79:aspect_ratio`). Listas com mais de 50 itens (ex.: `unet_name`, `lora_name`) recebem `searchable_select` automaticamente.

### ADR-04 — Síntese seletiva de nós `Primitive*` em Subgraphs
- **Decisão:** Na conversão UI → API, criar nós `Primitive*` apenas quando uma entrada sem link do Subgraph (ou `PrimitiveNode`) alimenta **2+ consumidores** ou alimenta um input **`forceInput`/`*`**, e **nunca** para `COMBO`.
- **Motivo:** Criar `Primitive*` para todo input quebrava validações estritas de `COMBO` no ComfyUI (`unet_name`, `scheduler`) e poluía o formulário. Já o fan-out seletivo resolve casos como `Qwen 2.1 T2I`, onde um único campo `prompt` precisa alimentar simultaneamente `TextGenerateV2.prompt` e `ComfySwitchNode.on_false`.

### ADR-05 — Convenção `Seed (-1 = random)` resolvida no backend
- **Decisão:** Seeds são importadas com `default: -1`. Em `_submit_single_job`, valores `< 0` em parâmetros de seed são convertidos em `secrets.randbelow(2**53)` antes do envio e registrados em `parameters_expanded`.
- **Motivo:** O `control_after_generate: "randomize"` do ComfyUI só roda no frontend web; a API v2 do Comfy.org exige inteiros `>= 0`.

### ADR-06 — Identidade estável de cards no React (`paramUids`)
- **Decisão:** Nunca usar `key={p.key}` nos cards do painel **Form & Parameters (.meta)**. Usar `paramUids` + `expandedAdvancedUids` controlado + drag-and-drop restrito à alça `GripVertical`.
- **Motivo:** Usar `p.key` desmontava o card e fechava a gaveta *Advanced* a cada tecla digitada no campo `Key`.

### ADR-07 — Schema `v2` (`key` / `role` / `target` / `widget`) e `patch_mode: "media_only"` no RunPod
- **Decisão:** Manter `key` como ID único técnico (sem criar campo `id` separado), introduzir `role` explícito (`param_roles.py` / `paramRoles.ts`), tornar `target` somente leitura no Studio (alterável apenas pelo seletor de vínculo) e restringir o Workflow Studio a `schema_version: 2` com migração automática e idempotente ao carregar/salvar workflows custom. Para workflows custom RunPod `v2` totalmente resolvidos no grafo, enviar `patch_mode: "media_only"` (e `media_targets` opcionais) ao worker `runpod-minimax-h3` (branch `workflow-v2`), pulando as heurísticas legadas de `_patch()`.
- **Motivo:** Elimina colisões ao ter múltiplos `random_seed` ou prompts renomeados, impede que erros de digitação em `target` quebrem a execução, e preserva Retrocompatibilidade 100% com workflows oficiais `v1` e clones que ainda dependem das heurísticas do worker RunPod.

---

## Lições Aprendidas em Testes Reais (`cloud.comfy.org`)

| Caso testado | Sintoma observado | Causa real descoberta | Correção aplicada |
|---|---|---|---|
| **Minimax H3 T2I** | Subgraphs geravam grafo vazio / incompleto; `aspect_ratio` não mostrava retângulos | `ui_to_api` não achatava `definitions.subgraphs`; `aspect_ratio` dependia de `key === "image_size"` | Flattening recursivo de Subgraphs + detecção automática/explícita de `widget: "aspect_ratio"` e `searchable_select` |
| **Qwen 2.1 T2I (Auth)** | Importação funcionava, mas `/execute` retornava `401 Unauthorized` | v1 aceita `X-API-Key`, mas v2 `/api/v2/jobs` exige `Authorization: Bearer <key>` | `auth_headers()` envia `X-API-Key` e `Authorization: Bearer` |
| **Qwen 2.1 T2I (Payload)** | `422 invalid_workflow: 'prompt' field must be an object` | `openapi-v2.yaml` exige `{"workflow": ...}` em `POST /api/v2/jobs` (não `{"prompt": ...}`) | `submit_job` atualizado para `json={"workflow": prompt_graph}` |
| **Qwen 2.1 T2I (`TextGenerateV2`)** | `422 mtp: 20 is not a valid value` | `sampling_mode` é `COMFY_DYNAMICCOMBO_V3` com 7 sub-widgets em `widgets_values` | Consumo recursivo de `COMFY_DYNAMICCOMBO_V3` com prefixo `.` |
| **Qwen 2.1 T2I (Prompt ignorado)** | Imagem gerada não seguia o prompt digitado | `459:474 (ComfySwitchNode)` com `switch=false` lia `on_false`, perdido na conversão do Subgraph | Síntese de `PrimitiveStringMultiline` conectado a `459:471.prompt` e `459:474.on_false` |
| **SeedVR2 7B Upscale** | `422 invalid_body: content_type is required and must be sent before the file field` | `POST /api/v2/assets` faz streaming e exige `content_type` e `file_path` **antes** de `file`, além de referência `core/ASSET` no grafo | `upload_asset` reordenado + `_build_comfy_asset_ref` gerando `core/ASSET` |
