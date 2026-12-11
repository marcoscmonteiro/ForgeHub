# ForgeHub — Workflow Studio & Comfy.org Integration Docs

Documentação técnica, negocial e de continuidade para o módulo **Workflow Studio** e integração com **Comfy Cloud (`https://cloud.comfy.org`)**, consolidada na versão preliminar `v1` (branch `feat/workflow-studio`).

---

## Guia de Leitura por Perfil

| Público | Documento recomendado | O que você encontra |
|---|---|---|
| **Agentes de IA (novo prompt limpo)** | [`AI_CONTEXT.md`](./AI_CONTEXT.md) | Mapa de arquivos, invariantes arquiteturais obrigatórias, contratos de API v1/v2 e comandos exatos de build/teste. |
| **Produto / Negócio / Usuários** | [`WORKFLOW_STUDIO_PRODUCT.md`](./WORKFLOW_STUDIO_PRODUCT.md) | Proposta de valor, jornadas do usuário, regras de negócio (RunPod vs Comfy Cloud) e chaves reservadas de `.meta.json`. |
| **Engenharia / Manutenção** | [`ARCHITECTURE.md`](./ARCHITECTURE.md) | Diagrama de arquitetura, rotas HTTP, schema `.meta.json`, pipeline `ui_to_api`, contrato `openapi-v2` e regras do validador. |
| **Decisões & Histórico Técnico** | [`DECISIONS_AND_LESSONS.md`](./DECISIONS_AND_LESSONS.md) | ADRs (por que cada escolha foi feita) e lições aprendidas em testes reais (`Minimax H3`, `Qwen 2.1 T2I`, `SeedVR2`). |
| **Evoluções Futuras** | [`ROADMAP.md`](./ROADMAP.md) | Escopo concluído na v1, limitações conhecidas e backlog priorizado para os próximos prompts. |

---

## Como iniciar um novo prompt com contexto limpo

Ao abrir um novo prompt para evoluir o **Workflow Studio** ou a integração **Comfy Cloud**, referencie os dois arquivos principais de contexto:

```text
@ForgeHub/Docs/AI_CONTEXT.md @ForgeHub/Docs/ROADMAP.md
```

Se a tarefa envolver regras de interface ou conversão de grafos do ComfyUI, inclua também:

```text
@ForgeHub/Docs/ARCHITECTURE.md
```

---

## Estado Atual e Comandos de Verificação

- **Branch:** `feat/workflow-studio` (`github`: `https://github.com/marcoscmonteiro/ForgeHub.git`)
- **Backend (`pytest`)** — a partir de `ForgeHub\`:
  ```powershell
  .\.venv\Scripts\python.exe -m pytest tests\test_comfy_cloud_phase1.py tests\test_comfy_cloud_phase2.py tests\test_comfy_cloud_phase3.py tests\test_comfy_cloud_phase5_e2e.py tests\test_serverless.py
  ```
- **Frontend (`tsc` + `vite` + `electron`)** — a partir de `ForgeHub\forgehub-app\`:
  ```powershell
  npm.cmd run build
  ```
