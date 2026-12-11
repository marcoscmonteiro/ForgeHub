# Workflow Studio & Comfy.org — Visão de Produto e Regras de Negócio

## 1. Contexto e Objetivo de Negócio

O ForgeHub nasceu focado em workflows pré-empacotados para RunPod (serverless / pods), onde cada grafo possui um arquivo `.meta.json` que gera uma interface amigável de parâmetros. Com a integração ao **Comfy Cloud (`https://cloud.comfy.org`)** e a criação do **Workflow Studio**, o ForgeHub passa a permitir que o usuário:

1. **Consuma workflows da própria conta Comfy.org** (listagem, download, sincronização de atualizações remotas, execução e download automático das mídias geradas).
2. **Importe workflows JSON externos** (exportados como API ou no formato canvas UI do ComfyUI).
3. **Crie variações customizadas de workflows oficiais do RunPod** sem alterar os originais oficiais.
4. **Construa, edite e valide visualmente arquivos `.meta.json`** com preview em tempo real do formulário final.

---

## 2. Jornadas Principais do Usuário

### Jornada A — Importar e executar um workflow do Comfy.org
1. Configurar a **Comfy Cloud API Key** (`comfyui-...`) em **Configurações → Comfy Cloud** e testar a conexão.
2. Abrir o modo **Studio** → aba **Comfy.org** → listar os workflows salvos na conta remota.
3. Clicar em **Baixar** no workflow desejado:
   - O ForgeHub baixa o JSON remoto e o `/api/object_info` do Comfy Cloud.
   - Converte automaticamente UI → API (incluindo Subgraphs, `DynamicCombo` V3 e nós primitivos quando há fan-out).
   - Gera um rascunho `.meta.json` com controles visuais inferidos (`aspect_ratio`, `searchable_select`, `wildcard_textarea`, `toggle`) e seeds padronizadas em `-1`.
4. Ajustar labels, seções, `Key` e `Default` no painel **Form & Parameters (.meta)**, conferir no **Preview ao Vivo**, validar e clicar em **Salvar e Executar**.
5. O trabalho é submetido ao `cloud.comfy.org`, monitorado em segundo plano e as imagens/vídeos/áudios gerados são baixados automaticamente para a biblioteca de saídas do ForgeHub.

### Jornada B — Sincronizar alterações feitas no editor web do Comfy.org
1. O usuário edita o grafo no site `cloud.comfy.org`.
2. No **Workflow Studio**, abre o workflow salvo e clica em **Sync**.
3. O ForgeHub baixa o grafo remoto atualizado, preserva os labels/seções/widgets personalizados pelo usuário, atualiza listas de `options`, sinaliza parâmetros órfãos (nós removidos) e sugere novos widgets encontrados.

### Jornada C — Clonar e personalizar um workflow oficial do RunPod
1. Na aba **Clonar RunPod**, o usuário escolhe um workflow oficial (ex.: MiniMax H3).
2. O ForgeHub cria uma cópia editável em `storage/custom_workflows/runpod/`.
3. Os workflows oficiais em `workflows/` permanecem **100% intactos** (tentativas de edição/exclusão retornam `403`).

### Jornada D — Edição e Validação Segura de `.meta.json`
- O usuário pode alternar entre **Modo Visual** e **Modo JSON**.
- Cards podem ser reordenados por **arrastar e soltar** (alça esquerda) ou pelos botões `↑` / `↓`.
- Antes de salvar, o botão **Validar** (e a checagem automática ao salvar) identifica erros de vínculo com o grafo, chaves duplicadas, parâmetros que seriam ignorados no Comfy.org e oferece **auto-correção** em um clique para casos seguros.

---

## 3. Regras de Negócio Consolidados

| Regra | Definição |
|---|---|
| **Imutabilidade oficial RunPod** | Workflows oficiais em `ForgeHub/workflows/` nunca são editados ou sobrescritos. Customizações vão exclusivamente para `custom_workflows/runpod/`. |
| **Exclusão segura (Comfy.org)** | Ao excluir um workflow importado do Comfy.org, o usuário decide explicitamente se deseja apagar apenas localmente ou também na nuvem (`delete_remote=true`). |
| **Separação `Key` vs `Target`** | `Key` define o papel do campo na interface/lógica do ForgeHub; `Target` define o endereço físico no grafo (`node:<id>:<widget>`), `"prompt"` ou `"job"`. |
| **Chaves reservadas do ForgeHub** | `prompt` (prompt principal + wildcards + Prompt Assist), `enhance` (seletor Off/QwenVL/Prompt Assist), `images` (upload de imagem), `image_size` (picker visual de aspect ratio), `seed` (randomização com `-1`), `enable_<grupo>` (toggle de `bypass_groups`). |
| **Convenção de Seed** | `-1` significa **aleatório a cada submissão** (inclusive em lotes `repeat_count > 1`). Valores `>= 0` fixam o seed para reprodutibilidade. |
| **Unicidade de `Key`** | Dois cards no mesmo `.meta.json` não podem compartilhar a mesma `Key`, pois valores e roteamento são indexados por `Key`. |
