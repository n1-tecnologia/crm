---
phase: 19-documento-nos-espa-os-e-pastas
plan: 01
subsystem: dominio
tags: [dominio, visibilidade, ciclo-de-vida, fatias-do-estado, doc]
requires: []
provides:
  - "Doc e CorpoDeDoc em DataState (coleções docs e corposDeDoc, sem migração)"
  - "docsOrdenados, effectiveLifecycleOfDoc, memberReachesDoc (derive.ts)"
  - "CicloDeVidaIndexado.doDoc"
  - "visibilidadePara recorta docs/corposDeDoc pelo alcance do pai"
  - "semInativos/inativosDe/estruturaDoEstado conhecendo Docs e zerando o corpo"
  - "recorteDe sem a chave corposDeDoc nas ordens"
affects: [19-02, 19-03, 19-04]
tech-stack:
  added: []
  patterns: ["coleção nova atravessa nove pontos (19-RESEARCH Pattern 1)", "guarda de referência vazia (toBe) em semInativos/estruturaDoEstado"]
key-files:
  created:
    - packages/dominio/src/doc-no-estado.test.ts
    - apps/api/src/persistencia/leitura-do-espaco.test.ts
  modified:
    - packages/dominio/src/types/structure.ts
    - packages/dominio/src/state.ts
    - packages/dominio/src/colecoes.ts
    - packages/dominio/src/seed.ts
    - packages/dominio/src/operations/id-sequence.test.ts
    - packages/dominio/src/derive-visibilidade.ts
    - packages/dominio/src/fatias-do-estado.ts
    - packages/dominio/src/ciclo-de-vida.ts
    - packages/dominio/src/derive.ts
    - packages/dominio/src/fatias-do-estado.test.ts
    - packages/dominio/src/derive-visibilidade.test.ts
    - apps/api/src/persistencia/leitura-do-espaco.ts
    - apps/api/src/rotas/estado-inativos.test.ts
decisions:
  - "Doc de pai ausente (nem Espaço nem Pasta com o id) vale naLixeira em doDoc, igual a effectiveLifecycleOfDoc via effectiveLifecycleOfContainer (caminho vazio)"
  - "semCorposDeDoc é uma cópia rasa aplicada em recorteDe; a entrada do cache nunca é mutada"
status: complete
commits: 3
plan_head_before: bc201d6ba2640604e0a51647a3af7f510da6701c
plan_head_after: 1418cb46bf40e649b2fe1bd2f1cbb7775f1ad72d
actuals:
  tokens: 12000
  tasks: 3
  commits: 3
metrics:
  duration: ~10 min
  completed: 2026-11-27
---

# Phase 19 Plan 01: Doc no estado e na leitura do Espaço Summary

O Documento existe no contrato (`Doc` + `CorpoDeDoc`, duas coleções de `plataforma.registros`), só chega a quem alcança o pai, herda o ciclo de vida do pai, tem ordem própria, e nenhuma carga do Membro leva o corpo, nem como id nas ordens.

## Tarefas e commits

| Task | Nome | Commit | Arquivos principais |
|------|------|--------|---------------------|
| 1 (tracer) | Doc com corpo atravessa o estado e chega à estrutura sem o corpo | `6e582bf` | structure.ts, state.ts, colecoes.ts, seed.ts, derive-visibilidade.ts, fatias-do-estado.ts, doc-no-estado.test.ts |
| 2 (tdd) | Ciclo de vida do Doc vem do pai: carga normal, inativos e ordem | `6f9ea00` | ciclo-de-vida.ts, derive.ts, fatias-do-estado.ts (+ testes) |
| 3 (tdd) | Ordens do recorte sem `corposDeDoc`; Docs em `GET /estado/inativos` | `1418cb4` | leitura-do-espaco.ts, leitura-do-espaco.test.ts, estado-inativos.test.ts |

RED antes de GREEN em todas: Task 1 (6/6 falhando por `docs` indefinido), Task 2 (6 falhas: `doDoc is not a function`, docs ausentes), Task 3 (2/2 falhando: `corposDeDoc` presente nas ordens).

## Medições (saídas sem pipe)

- Task 1: `vitest run` de doc-no-estado, fatias-do-estado, derive-visibilidade, diferenca, id-sequence: 5 arquivos, 85 testes, exit 0. `npm run typecheck` exit 0.
- Task 2: domínio inteiro: 146 arquivos, 2792 testes passando, exit 0. `apps/web` `src/dados`: 38 arquivos, 541 testes passando, exit 0 (nenhuma expectativa da web precisou mudar). Typecheck exit 0.
- Task 3 (Postgres 16 local no container `crm-n1-pg-1901`, porta 55901, `DATABASE_URL`/`DATABASE_URL_MIGRACAO` exportadas para ele; `npm run migrar` aplicou 001-017 no banco vazio, exit 0): `estado-inativos`, `estado-estrutura`, `estado`, `leitura-do-espaco`: 4 arquivos, 89 testes passando, nenhum pulado, exit 0. `npx tsc --noEmit` do api e `npm run typecheck` da raiz exit 0. Container removido ao fim.
- `git diff 229826a -- apps/api/migracoes package.json package-lock.json` vazio: sem migração, sem pacote novo.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Doc de pai ausente: `doDoc` dava `ativo`, `effectiveLifecycleOfDoc` dava `naLixeira`**
- **Found during:** Task 2 (teste de paridade registro a registro)
- **Issue:** `subir` do índice ignora pai inexistente e devolve o ciclo próprio; `effectiveLifecycleOfContainer` dá `naLixeira` para caminho vazio.
- **Fix:** `doDoc` devolve `naLixeira` quando o pai direto (Espaço ou Pasta) não existe, preservando a paridade e o lado seguro (o Doc órfão não aparece como ativo).
- **Files modified:** packages/dominio/src/ciclo-de-vida.ts
- **Commit:** `6f9ea00`

Fora isso, o plano foi executado como escrito. `derive-visibilidade.test.ts` e o caso de `filtrarOrdens` já passavam antes da implementação da Task 2 (o recorte e o `filtrarOrdens` genérico vieram da Task 1); entraram como guarda.

## Auth gates

Nenhum.

## Known Stubs

Nenhum. `docs` e `corposDeDoc` nascem vazios no seed por decisão (D-15-13); as operações que os preenchem são do 19-03.

## Threat Flags

Nenhum além do registro do plano (T-19-01..04 mitigados: filtro por `memberReachesContainer` do pai, corpo zerado em `semInativos`/`estruturaDoEstado`/ordens, Atividade do Doc oculto, corte de ciclo de vida só sobre o estado já recortado).

## Itens em aberto

- A suíte completa do api (13-17 min) não foi rodada: só os arquivos que o plano exige. As falhas ambientais conhecidas (whatsapp-cloud 503, outbox-worker h-k, colunas-geradas, lote-contas-a-pagar d) não foram exercitadas.
- `estado-estrutura.test.ts` passou sem edição, como a pesquisa previa.
- Os pontos seguintes da "coleção nova atravessa nove pontos" (operações, esquemas das rotas, `GET /docs/:docId/corpo`, telas) ficam para 19-02 em diante.

## Self-Check: PASSED

- Arquivos criados existem: doc-no-estado.test.ts, leitura-do-espaco.test.ts.
- Commits `6e582bf`, `6f9ea00`, `1418cb4` ancestrais de HEAD.
