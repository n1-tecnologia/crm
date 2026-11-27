---
phase: 19-documento-nos-espa-os-e-pastas
plan: 04
subsystem: api
tags: [api, rota, doc, corpo, cache-por-revisao, 404-uniforme, resposta-recortada]
requires: ["19-01"]
provides:
  - "criarLeituraDeDocs, LeituraDeDocs, CorpoDoDoc (servicos/docs/leitura.ts)"
  - "rotasDeDocs, OpcoesDeDocs e GET /docs/:docId/corpo (rotas/docs.ts), registrada em app.ts depois do hook de autenticação"
  - "recortarResposta sem registro de corposDeDoc em gravados e removidos"
affects: [19-05, 19-06, 19-07, 19-08]
tech-stack:
  added: []
  patterns:
    - "leitura por recurso sobre o MESMO cache por revisão de GET /estado (lerEspacoParaMembro), no molde de GET /listas/:listId/tarefas"
    - "404 de corpo idêntico para oculto e inexistente, provado por igualdade profunda"
    - "testes de rota sem banco: PoolClient falso devolvendo as linhas do estado, CACHE_DO_ESPACO=off"
key-files:
  created:
    - apps/api/src/servicos/docs/leitura.ts
    - apps/api/src/servicos/docs/leitura.test.ts
    - apps/api/src/rotas/docs.ts
    - apps/api/src/rotas/docs.test.ts
    - apps/api/src/rotas/resposta-recortada.test.ts
  modified:
    - apps/api/src/app.ts
    - apps/api/src/rotas/resposta-recortada.ts
decisions:
  - "Nome da rota fixado: GET /docs/:docId/corpo, resposta { ok, revisao, doc: { id, updatedAt, updatedByMemberId }, texto }"
  - "O Doc é procurado em leitura.visivel (com inativos): abrir Doc arquivado ou na lixeira vale para quem o alcança; o serviço não aplica visibilidadePara de novo"
  - "O corte do corpo na resposta de gravação fica em recortarResposta (um caminho só), depois de recortarDiferenca, e devolve a MESMA diferença quando não há corposDeDoc"
status: complete
commits: 3
plan_head_before: 1d7e24f84cc64acc65e0a4ebcba688cd0b97719e
plan_head_after: 9bf2e73de83ba40bc518ebc71fcecd9592930b2a
actuals:
  tokens: 7400
  tasks: 3
  commits: 3
metrics:
  duration: ~10 min
  completed: 2026-11-27
---

# Phase 19 Plan 04: Corpo do Documento por recurso Summary

O corpo do Documento tem uma porta só, `GET /docs/:docId/corpo`, sobre o cache por revisão de `GET /estado`, com 404 idêntico para Doc oculto e inexistente, e a resposta de `POST /operacoes/:nome` deixou de devolver `corposDeDoc` ao autor.

## Tarefas e commits

| Task | Nome | Commit | Arquivos principais |
|------|------|--------|---------------------|
| 1 (tracer) | `GET /docs/:docId/corpo` sobre o cache por revisão | `7ed3f6d` | servicos/docs/leitura.ts, rotas/docs.ts, app.ts, rotas/docs.test.ts |
| 2 (tdd) | 404 uniforme e não vazamento do corpo | `55dbdf4` | servicos/docs/leitura.test.ts, rotas/docs.test.ts |
| 3 (tdd) | A resposta da gravação não devolve o corpo | `9bf2e73` | rotas/resposta-recortada.ts, rotas/resposta-recortada.test.ts |

RED antes de GREEN: Task 1 falhou com `Cannot find module '../servicos/docs/leitura'` (suíte sem testes); Task 3 falhou em 2 de 4 (`['docs','corposDeDoc']` em vez de `['docs']` e o texto marcador na resposta serializada). Task 2 testa código que a Task 1 já deixou no lugar: os testes passaram de primeira, então foi feita uma mutação provisória (o serviço lendo `leitura.inteiro` em vez de `leitura.visivel`) e 3 dos 9 testes falharam (404 do oculto, release/mesmo 404, RN-ESP-15); o serviço foi restaurado e a mutação não foi commitada.

## Medições (saídas sem pipe, com `DATABASE_URL` e `DATABASE_URL_MIGRACAO` vazias: todos os testes do plano são sem banco)

- Task 1: `docs.test.ts` e `inventario-de-rotas.test.ts`: 2 arquivos, 13 testes, exit 0. `tsc --noEmit` exit 0. `npm run typecheck` (três workspaces) exit 0. O inventário cobriu a rota nova sem edição.
- Task 2: `leitura.test.ts` e `docs.test.ts`: 2 arquivos, 9 testes, exit 0; typecheck exit 0.
- Task 3: `resposta-recortada.test.ts`, `esquemas-de-argumentos.test.ts`, `operacoes-medicao.test.ts`, `inventario-de-rotas.test.ts`: 4 arquivos, 32 testes, exit 0; `npm run typecheck` exit 0.
- Final: `vitest run src/rotas src/servicos/docs src/seguranca`: 74 arquivos passaram, 21 pulados (os que exigem Postgres), 834 testes passaram, 581 pulados, exit 0. `git diff 229826a -- apps/api/migracoes` vazio. Nenhum container Docker foi criado.

## Deviations from Plan

None - plan executed exactly as written. (Dois detalhes de execução, não desvios: o fixture de teste foi duplicado em `docs.test.ts` e `leitura.test.ts` em vez de criar um ajudante compartilhado fora da lista de arquivos do plano; e `recortarResposta` ganhou a constante `COLECAO_DO_CORPO` com o comentário de cabeçalho D-19-03/Pitfall 4 pedido.)

## Known Stubs

None.

## Threat Flags

None. A rota nova é a que o `<threat_model>` do plano cobre (T-19-16 a T-19-20): Doc procurado só em `leitura.visivel`, 404 idêntico, `.strict()` nos params e na query, registrada depois do hook de autenticação, linha de log só com números (`responderComMedida`; o corpo e `args` nunca entram).

## Open Items

- `apps/api/src/rotas/CONTEXT.md` ainda não lista `GET /docs/:docId/corpo` nem diz que a resposta de gravação não leva `corposDeDoc`: fora dos arquivos do plano; fica para o plano que fecha a documentação da fase.
- A rota só foi provada sem banco (cliente falso) e sem navegador; a prova contra Postgres real e o cache ligado (`CACHE_DO_ESPACO=on`) não fez parte deste plano.
- O web ainda não chama a rota (19-05) e ainda precisa descartar `corposDeDoc` por conta própria (T-19-17 cita os dois lados).
- Nada foi publicado.

## Self-Check: PASSED

- FOUND: apps/api/src/servicos/docs/leitura.ts, leitura.test.ts, apps/api/src/rotas/docs.ts, docs.test.ts, resposta-recortada.test.ts
- FOUND commits (ancestrais de HEAD): 7ed3f6d, 55dbdf4, 9bf2e73
