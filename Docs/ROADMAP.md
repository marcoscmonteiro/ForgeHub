# Roadmap e Próximas Evoluções — Workflow Studio & Comfy Cloud

## 1. Estado Entregue (`v1` + `v2`)
- [x] Cliente Comfy Cloud v1 (`user`, `userdata`, `object_info` com cache) e v2 (`assets`, `jobs`).
- [x] Conversor `ui_to_api` com suporte a Subgraphs aninhados, `Reroute`, `COMFY_DYNAMICCOMBO_V3` e síntese seletiva de `Primitive*`.
- [x] Workflow Studio completo (fontes `Custom`, `Clone RunPod`, `Comfy.org`, `Import JSON`; editor Visual/JSON; preview ao vivo; drag-and-drop; modificadores `wildcard_prefix`, `splits`, `parent`, `cast`, `prepend`, `bypass_groups`).
- [x] Motor de validação (`POST /workflows/validate`) + auto-fix no Studio + confirmação pré-salvamento.
- [x] Suporte automático a `Seed (-1 = random)` e `Prompt Assist` para prompts com `target: "node:..."`.
- [x] Execução, upload de mídia (`core/ASSET`), polling e download autenticado de saídas no Comfy.org.
- [x] **Schema `v2` (`key` / `role` / `target` / `widget`) & Desacoplamento (`P1 v2`):** separação entre ID único (`key`), papel semântico (`role` em `param_roles.py` / `paramRoles.ts`), controle visual (`widget`) e endereço de grafo (`target` somente leitura no Studio com seletor de vínculo); migração automática v1→v2 para workflows custom; suporte a `patch_mode: "media_only"` no ForgeHub e em `runpod-minimax-h3` (branch `workflow-v2`).

---

## 2. Limitações Conhecidas da `v1`
1. **Nós pagos / Partner Nodes no Comfy Cloud (`api_key_comfy_org`):**
   - `ComfyCloudClient.submit_job` ainda não envia `extra_data.api_key_comfy_org` no corpo de `POST /api/v2/jobs`. Workflows que utilizam nós de parceiros (ex.: Gemini, OpenAI, Seedream dentro do Comfy Cloud) podem exigir esse campo segundo a `openapi-v2.yaml`.
2. **Múltiplos loaders de mídia (`LoadImage` / `LoadVideo` / `LoadAudio`):**
   - `_upload_and_patch_comfy_cloud_media` faz match sequencial nos nós `LoadImage` encontrados no grafo; se o workflow tiver 2 nós `LoadImage` e apenas o segundo for exposto no `.meta.json`, o match posicional pode preencher o nó errado.
3. **Nó `COMFY_DYNAMICSLOT_V3` / `COMFY_AUTOGROW_V3` com inputs variáveis:**
   - Inputs dinâmicos de lista (como entradas múltiplas em nós V3 autogrow) ainda não possuem controle visual dedicado no `.meta.json`.
4. **Progresso em tempo real (SSE):**
   - O monitoramento no Comfy Cloud usa polling (`GET /api/v2/jobs/{id}`), sem consumir ainda o stream SSE `GET /api/v2/jobs/{id}/events` para barra de progresso por nó/step.

---

## 3. Backlog Sugerido para Próximos Prompts

| Prioridade | Evolução | Escopo técnico resumido |
|---|---|---|
| ~~**P1 (v2)**~~ *(Entregue)* | ~~**Refatoração `key` / `target` / `role` & Desacoplamento**~~ | Entregue em `feat/workflow-studio` (ForgeHub) e `workflow-v2` (`runpod-minimax-h3`). Ver [Seção 4](#4-refatoração-estrutural-v2-entregue-separação-de-key-target-role-e-desacoplamento-de-workflows-customizados). |
| **P1** | **Suporte a `extra_data` / Partner Nodes** | Permitir envio opcional de `api_key_comfy_org` em `ComfyCloudClient.submit_job` (e toggle/configuração no Studio ou Settings). |
| **P1** | **Patch de mídia direcionado por `target`** | Em `_upload_and_patch_comfy_cloud_media`, respeitar `target: "node:<id>:<widget>"` quando definido no `.meta.json`, mantendo fallback sequencial apenas quando `target == "job"`. |
| **P2** | **Diff visual no `Sync` com Comfy.org** | Mostrar lado a lado parâmetros preservados, opções atualizadas, novos parâmetros recomendados (com checkbox para adicionar em 1 clique) e órfãos removidos. |
| **P2** | **Progresso ao vivo via SSE (`events`)** | Consumir `GET /api/v2/jobs/{id}/events` no monitor para exibir % de progresso e nó atual no Comfy Cloud. |
| **P3** | **Exportar / Importar pacote (`.zip`)** | Exportar `<workflow>.json` + `<workflow>.meta.json` + wildcards referenciados em um único pacote compartilhável. |
| **P3** | **Templates iniciais no Studio** | Botão *"Novo a partir de modelo"* para começar workflows do zero (T2I, I2I, T2V) já com seções e chaves padrão configuradas. |
| **P3** | **Notas de workflows (`Note` / `MarkdownNote`)** | Extrair `widgets_values[0]` de nós `Note` e `MarkdownNote` do JSON UI durante a importação/inspeção (hoje ignorados em `_SKIP_UI_NODE_TYPES`), salvar em `.meta.json` (ex.: `notes`) e exibir na UI de submissão de trabalhos. |

---

## 4. Refatoração Estrutural (v2 — Entregue): Separação de `key`, `target`, `role` e Desacoplamento de Workflows Customizados

### 4.1 Diagnóstico do Problema Atual (`v1`)
Na arquitetura herdada dos workflows RunPod legados, o campo `key` acabou acumulando **quatro responsabilidades conflitantes**:
1. **ID de estado do formulário/histórico:** `App.tsx`, `RecipeForm.tsx` e `_split_parameters` (`main.py`) indexam valores em um dicionário plano `values[key]` e `targets[key]`. Por isso `key` **não pode se repetir** no mesmo `.meta.json` — mesmo quando dois nós diferentes têm o mesmo papel (ex.: dois samplers ou um `KSampler` + `TextGenerateV2` ambos precisando de `seed = -1` aleatório).
2. **Fallback legado de endereço no grafo:** quando `target == "node"`, `_split_parameters` e `_apply_parameters` dependem de `key` conter `:` (ex.: `"58:15:noise_seed"`). Ao renomear `key` sem promover `target`, o parâmetro quebra silenciosamente.
3. **Gatilho de renderização visual:** `RecipeForm.tsx` ainda possui atalhos acoplados a nomes específicos de `key` (ex.: `key === "prompt"`, `key === "enhance"`, `key === "image_size"`, `key === "seed"` para agrupamento).
4. **Gatilho de comportamento em runtime:** `_submit_single_job` (`main.py`) usa `key` para decidir randomização de seed, `Prompt Assist`, `bypass_groups` (`enable_<grupo>`) e upload de mídia.

Além disso, no **Workflow Studio**, o campo `target` hoje é uma caixa de texto livre na gaveta *Avançado*. Uma edição acidental em `target` (ex.: apagar `node:` ou errar o `node_id`) quebra a execução sem necessidade, pois o usuário não deveria precisar digitar endereços de nós manualmente.

---

### 4.2 Modelo Proposto para a `v2` do `.meta.json`

Como os workflows gerados pelo Workflow Studio (`comfy-cloud/` e `custom_workflows/runpod/`) operam de forma apartada dos workflows oficiais legados (`ForgeHub/workflows/`), é possível evoluir o contrato de forma limpa mantendo retrocompatibilidade total com os legados (`schema_version: 2` opcional ou presença de `role`/`id`):

| Campo | Papel único | Editável no Studio? | Pode repetir entre cards? |
|---|---|---|---|
| **`id`** *(ou `key` mantida apenas como ID técnico)* | Identificador único do campo no estado da UI (`values[id]`), rascunhos e histórico de jobs. Não carrega regra visual nem de grafo. | Opcional (gerado automaticamente, ex.: `459_458_seed`, ou slug amigável). | **Não** (identidade única do campo). |
| **`role`** *(novo campo semântico)* | Define o **comportamento negocial/runtime**: `none`, `primary_prompt`, `prompt_modifier`, `random_seed`, `enhancer_toggle`, `bypass_toggle`, `media_image`, `media_video`, `media_audio`, `resolution_split`. | Sim (dropdown explícito no Studio). | **Sim** (ex.: múltiplos nós com `role: "random_seed"` ou `prompt_modifier` sem colidir `id`). |
| **`target`** *(endereço físico no grafo)* | Aponta exclusivamente para o grafo (`node:<id>:<widget>`, `splits`, `bypass_group:<nome>`). | **Somente leitura** para widgets vinculados a nós (alterável apenas escolhendo outro nó/widget na árvore ou via preset). | Sim (se necessário). |
| **`widget`** *(apresentação visual)* | Define apenas o controle de UI (`textarea`, `wildcard_textarea`, `aspect_ratio`, `searchable_select`, `toggle`, `chips`). | Sim (dropdown `Controle Visual`). | Sim. |

**Benefícios diretos:**
- Ter dois nós com `role: "random_seed"` (ex.: `id: "ksampler_seed"` e `id: "enhancer_seed"`) sem colisão e sem depender do nome da chave.
- Eliminar a ambiguidade de `key` como "endereço vs modificador".
- Impedir que o usuário quebre `target` por erro de digitação (`target` somente leitura).

---

### 4.3 Impacto e Adaptação no Projeto Irmão (`runpod-minimax-h3`)

Na análise de `c:\Users\marco\source\ForgeHub-Companion\runpod-minimax-h3\handler.py` (linhas 949–956):
- Mesmo quando o ForgeHub envia o grafo completo via `payload["prompt_graph"]` (`executor.py`), o `handler.py` sempre executa `_patch(inputs["prompt_graph"], inputs)` antes de `_apply_node_params(prompt, inputs.get("params"))`.
- O `_patch()` do `runpod-minimax-h3` contém heurísticas legadas baseadas em nomes fixos de `job_input` (presets `config`, needles de `unet`/`lora`, `prompt`, `vl_preset`, etc.) pensadas para os workflows oficiais.
- **Adaptação recomendada para a v2:**
  1. Para **workflows oficiais legados** (`ForgeHub/workflows/`): manter o fluxo atual inalterado (`_patch` + `_apply_node_params`), garantindo zero regressão no RunPod Serverless/Pod.
  2. Para **workflows customizados v2** (`is_custom: true` e/ou `schema_version >= 2` no RunPod): introduzir no payload uma flag explícita (ex.: `patch_mode: "media_only"` ou `raw_graph: true`), fazendo o `handler.py` realizar apenas o upload/injeção de mídia (respeitando `target` quando informado) e aplicar `node_params`, sem rodar heurísticas legadas em cima do grafo já montado pelo ForgeHub.
  3. Isso unifica o modelo mental de execução entre **Comfy Cloud (`comfy.org`)** e **RunPod Custom**.

---

### 4.4 Arquivos Impactados na Futura Refatoração

- **ForgeHub Backend:** `forgehub_backend/models.py` (`WorkflowParam` / `schema_version`), `forgehub_backend/workflow_inspector.py` (geração/validação de `role` e `target`), `forgehub_backend/main.py` (`_split_parameters`, `_submit_single_job` guiado por `role`), `forgehub_backend/executor.py` (envio de `patch_mode` para RunPod custom).
- **ForgeHub Frontend:** `forgehub-app/src/api.ts`, `forgehub-app/src/components/RecipeForm.tsx` (renderização guiada por `widget` + `role` com fallback legado), `forgehub-app/src/components/studio/WorkflowStudioView.tsx` (`target` somente leitura, seletor de `role`, remoção da sobrecarga de `KeyCombobox`), `forgehub-app/src/App.tsx`.
- **RunPod Worker (`runpod-minimax-h3`):** `handler.py` (suporte a `patch_mode: "media_only"` no bloco `prompt_graph`).
