---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 09
subsystem: api
tags: [fastify, zod, cache-por-revisao, fatias, visibilidade, paridade, vitest, postgres]

requires:
  - phase: 18-03
    provides: "lerEspacoParaMembro, cacheDoEspaco().memoDoMembro e responderComMedida (o cache por revisão e a linha leitura medida)"
  - phase: 18-05
    provides: "GET /estado/inativos e a paridade por perfil sobre o espaço de vazamento"
  - phase: 18-08
    provides: "estruturaDoEstado, fatiaDaLista, fatiaDaTarefa, fatiaPorIds, contagensPorLista, ordensDaFatia (@n1/dominio/fatias-do-estado)"
provides:
  - "GET /estado/estrutura: { data, revisao, ordens, sequencia, sessao, fatiado: true }, sem Tarefas além das compartilhadas e sem Atividade de Tarefa"
  - "GET /listas/:listId/tarefas: { ok, revisao, sequencia, fatia } com as Tarefas ativas da Lista, as relacionadas e a Atividade Status alterado"
  - "GET /listas/contagens: { ok, revisao, contagens } igual a contagensPorLista, só das Listas visíveis"
  - "GET /tarefas/:taskId e POST /tarefas/por-ids (1 a 200 ids, .strict()): 404 uniforme e só as visíveis"
  - "criarLeituraDeTarefas (apps/api/src/servicos/tarefas/leitura.ts), rotasDeTarefas (rotas/tarefas.ts) e opcoes.tarefas em buildApp"
affects: [18-10, 18-11, 18-12, 18-13, 18-14, 18-15, 18-16, 18-17, 18-18, 18-20]

actuals:
  tokens: 14800
  tasks: 3
  commits: 6

tech-stack:
  added: []
  patterns:
    - "um caminho só: toda fatia parte de lerEspacoParaMembro (o cache de GET /estado), sem SQL por Lista; o serviço não recorta por conta própria"
    - "memo por Membro com a entrada do cache (membro.id + NUL + nome) para o que se repete a cada leitura (estrutura, contagens); a fatia por Lista e por Tarefa é calculada na hora"
    - "prova de não-oráculo por igualdade de corpo: oculta e inexistente dão JSON idêntico, e por-ids dá o mesmo corpo com ou sem os ids que faltam"
    - "perfis extras nascem no próprio teste (concessão direta e Campo person), sem tocar TOKENS_DE_VAZAMENTO"

key-files:
  created:
    - apps/api/src/servicos/tarefas/leitura.ts
    - apps/api/src/rotas/tarefas.ts
    - apps/api/src/rotas/estado-estrutura.test.ts
    - apps/api/src/rotas/tarefas-por-id.test.ts
    - apps/api/src/rotas/tarefas-contagens.test.ts
  modified:
    - apps/api/src/rotas/estado.ts
    - apps/api/src/app.ts
    - apps/api/src/rotas/CONTEXT.md

key-decisions:
  - "GET /estado/estrutura vive em estado.ts (ao lado de GET /estado) e o serviço é criado ali com as dependências padrão; só as quatro rotas de Tarefa ficam em rotas/tarefas.ts com opcoes.tarefas para teste"
  - "ordensDaFatia só recebe as coleções que são lista (o DataState tem workspace e inbox, que não são coleção): colecoesDe filtra por Array.isArray antes de montar as ordens da estrutura"
  - "GET /listas/:listId/tarefas decide o 404 pelo estado visível COM inativos (visivel.lists) e fatia o ativo: Lista visível e inativa dá 200 com a fatia vazia, e a Lista oculta dá o mesmo 404 da inexistente"
  - "GET /tarefas/:taskId e por-ids partem do estado visível COM os inativos (abrir uma Tarefa arquivada é permitido a quem a vê) e usam as ordens do visível"
  - "o teste de gravação (createTask) roda depois de toda a paridade, porque a paridade compara com o estado semeado em memória"

patterns-established:
  - "Rota de leitura por recurso: params e querystring .strict() em zod, serviço devolve { corpo, medicao } ou ResultadoCrm de recusa, rota só chama responderComMedida ou responder"
  - "Corpo de recusa 404 igual para o oculto e o inexistente, fixado por teste de corpo idêntico"

requirements-completed: [D-18-01, D-18-06, D-18-07, D-18-08, D-18-11]

duration: 16min
completed: 2026-11-27
plan_head_before: 93a9c6c333dc6fb9069ee8099b403c6da35401be
plan_head_after: ba18f68b1bc4f244c8f764280ea4329bdc30188d
commits: 6
status: complete

coverage:
  - id: D1
    description: "A estrutura e a fatia de cada Lista, somadas aos inativos, são exatamente as Tarefas que visibilidadePara entrega, para sete perfis (Proprietário, Administrador, A, B, Convidado, concessão direta numa Tarefa e nomeado por Campo person), cada Tarefa como recortarRegistro daria, com o cache desligado e ligado"
    requirement: "D-18-01"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/estado-estrutura.test.ts#a união da estrutura, das Listas e dos inativos é exatamente o que visibilidadePara entrega"
        status: pass
    human_judgment: false
  - id: D2
    description: "A estrutura não leva Tarefa além das compartilhadas (D-18-07), nem Atividade de Tarefa, mantém todas as coleções, a sequencia do Espaço inteiro e ordens só dos registros que vieram; nenhum id oculto aparece; Aprovação e Execução de Tarefa oculta ficam de fora"
    requirement: "D-18-07"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/estado-estrutura.test.ts#a estrutura não leva Tarefa (além das compartilhadas) nem Atividade de Tarefa, e o resto é o estado ativo"
        status: pass
    human_judgment: false
  - id: D3
    description: "Lista oculta e inexistente dão o mesmo 404 (corpo idêntico); Lista visível e inativa dá 200 sem Tarefas ativas; o segredo do link público chega vazio a quem não administra a Lista"
    requirement: "D-18-01"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/estado-estrutura.test.ts#Lista oculta para B e Lista que não existe respondem 404 com o mesmo corpo"
        status: pass
      - kind: integration
        ref: "apps/api/src/rotas/estado-estrutura.test.ts#Lista visível e inativa responde 200, com a fatia sem Tarefas ativas"
        status: pass
    human_judgment: false
  - id: D4
    description: "GET /tarefas/:taskId traz descendentes, ancestrais, relacionadas e a Atividade completa, abre a arquivada que o Membro vê e dá 404 uniforme para a oculta e a inexistente; POST /tarefas/por-ids devolve só as visíveis, com a mesma resposta com ou sem os ids que faltam, teto de 200 e corpo estrito"
    requirement: "D-18-08"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/tarefas-por-id.test.ts#a Tarefa traz descendentes, ancestrais, relacionadas e a Atividade COMPLETA"
        status: pass
      - kind: integration
        ref: "apps/api/src/rotas/tarefas-por-id.test.ts#por-ids: 3 visíveis + 1 oculta + 1 inexistente devolvem as 3, e a resposta é a mesma de pedir só as 3"
        status: pass
    human_judgment: false
  - id: D5
    description: "GET /listas/contagens é contagensPorLista do estado do Membro e a conta literal de abertasEm, sem chave de Lista oculta, e a gravação de uma Tarefa muda a conta e a revisão na leitura seguinte com o cache ligado"
    requirement: "D-18-06"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/tarefas-contagens.test.ts#as contagens são contagensPorLista do estado que o Membro alcança, e a conta literal de abertasEm"
        status: pass
      - kind: integration
        ref: "apps/api/src/rotas/tarefas-contagens.test.ts#POST /operacoes/createTask numa Lista soma uma aberta e uma todas nela"
        status: pass
    human_judgment: false
  - id: D6
    description: "GET /estado segue no ar e igual, toda rota nova passa pelo inventário de rotas (401/403) sem edição e escreve a linha leitura medida com a rota dela"
    requirement: "D-18-11"
    verification:
      - kind: integration
        ref: "apps/api/src/seguranca/inventario-de-rotas.test.ts e apps/api/src/rotas/estado.test.ts"
        status: pass
      - kind: integration
        ref: "apps/api/src/rotas/estado-estrutura.test.ts#cada rota nova escreve UMA linha com a rota dela e as nove medidas"
        status: pass
    human_judgment: false
  - id: D7
    description: "O desempenho das rotas novas contra um Espaço grande (tempo e bytes de GET /estado/estrutura e de GET /listas/:listId/tarefas)"
    verification: []
    human_judgment: true
    rationale: "Nenhum teste deste plano mede tempo; a medição fica para o gate 18-20 (T-18-30), que lê a linha leitura medida contra o Espaço grande."
---

# Phase 18 Plan 09: As rotas por recurso das Tarefas, parte 1 Summary

**Cinco rotas de leitura servidas do mesmo cache de GET /estado (estrutura, Tarefas de uma Lista, contagens, Tarefa por id e Tarefas por ids), com o recorte de `visibilidadePara` do estado inteiro feito antes da fatia e 404 uniforme provado por corpo idêntico em sete perfis.**

## Performance

- **Duration:** 16 min
- **Started:** 2026-11-27T11:13:00Z
- **Completed:** 2026-11-27T11:29:00Z
- **Tasks:** 3
- **Files modified:** 8 (5 criados, 3 alterados)

## Accomplishments

- `GET /estado/estrutura` entrega o Espaço ativo do Membro sem Tarefas (só as compartilhadas, D-18-07) e sem Atividade de Tarefa, com `sequencia` do Espaço inteiro, `ordens` só dos registros que vieram e `fatiado: true`; é lembrada por Membro com a entrada do cache.
- `GET /listas/:listId/tarefas`, `GET /tarefas/:taskId` e `POST /tarefas/por-ids` servem a Lista aberta e a Tarefa aberta por link sem baixar o Espaço; oculto e inexistente respondem o mesmo corpo, e por-ids responde igual com ou sem os ids que faltam.
- `GET /listas/contagens` dá o "N abertas" das páginas de Espaço, Pasta e Sprint sem baixar Tarefa, com a conta literal de `abertasEm`.
- A paridade de acesso está provada por sete perfis (inclui concessão direta numa Tarefa e nomeado só por Campo `person`), com o cache desligado e ligado: estrutura + Listas + inativos = `visibilidadePara`, cada Tarefa como `recortarRegistro` daria.
- `GET /estado` não mudou; as cinco rotas passam pelo inventário de rotas (401/403) sem edição e escrevem a linha `leitura medida` com a rota própria. A documentação das rotas está em `apps/api/src/rotas/CONTEXT.md`.

## Task Commits

Cada tarefa seguiu RED, GREEN:

1. **Task 1: Traçador — estrutura e Tarefas de uma Lista com paridade por perfil**
   - `152b71e` (test) — os 43 casos, falhando porque as rotas não existiam
   - `3b70451` (feat) — `criarLeituraDeTarefas`, `rotasDeTarefas`, `GET /estado/estrutura`
2. **Task 2: Tarefa por id e Tarefas por ids**
   - `06b374c` (test)
   - `3d191f6` (feat)
3. **Task 3: Contagens das Listas e CONTEXT das rotas**
   - `33e23fa` (test)
   - `ba18f68` (feat)

**Plan metadata:** commit seguinte (docs: SUMMARY, STATE e ROADMAP)

## Files Created/Modified

- `apps/api/src/servicos/tarefas/leitura.ts` - `criarLeituraDeTarefas`: estrutura, daLista, contagens, tarefa, porIds; toda leitura parte de `lerEspacoParaMembro`
- `apps/api/src/rotas/tarefas.ts` - `rotasDeTarefas`: as quatro rotas por recurso, zod `.strict()`, envelopes do plano
- `apps/api/src/rotas/estado.ts` - `GET /estado/estrutura` ao lado de `GET /estado`
- `apps/api/src/app.ts` - `opcoes.tarefas` e `app.register(rotasDeTarefas)` logo depois de `rotasDeEstado`
- `apps/api/src/rotas/estado-estrutura.test.ts` - paridade por sete perfis, 404 uniforme, querystring estrita, 401/403, linha medida
- `apps/api/src/rotas/tarefas-por-id.test.ts` - Tarefa por id, por-ids sem oráculo, tetos e corpo estrito
- `apps/api/src/rotas/tarefas-contagens.test.ts` - contagens por perfil e depois de gravar, com o cache desligado e ligado
- `apps/api/src/rotas/CONTEXT.md` - seção "Rotas por recurso das Tarefas (Fase 18)" e a lista de arquivos

## Decisions Made

- `GET /estado/estrutura` mora em `estado.ts` (molde de `GET /estado`) e usa o serviço com as dependências padrão; as outras quatro rotas ficam em `rotas/tarefas.ts`, injetáveis por `opcoes.tarefas`.
- A estrutura monta as `ordens` só sobre as coleções que são lista: o `DataState` também tem `workspace` e `inbox`, e `ordensDaFatia` itera os registros de cada coleção.
- A decisão de 404 da Lista usa o estado visível com inativos e a fatia sai do estado ativo: Lista visível e inativa dá 200 vazio, Lista oculta dá o 404 da inexistente.
- A Tarefa por id e por ids partem do estado visível com inativos e das `ordens` do visível: abrir uma arquivada ou na lixeira é permitido a quem a vê.
- Só `estrutura` e `contagens` são memoizadas por Membro; a fatia por Lista e por Tarefa é calculada a cada leitura (a pesquisa pede um caminho só, e o memo por Membro tem teto de 64 entradas por Espaço, que Lista a Lista esvaziaria).

## Deviations from Plan

None - plan executed exactly as written.

Duas observações que não são desvio: o plano nomeou `visivel.estado`, `ativo.fora` e `ativo.ordens` na seção de interfaces, mas `LeituraDoMembro.visivel` é o próprio `DataState` (não há `.estado`); usei `leitura.visivel` e `leitura.ativo.estado`. E, para a ordem RED, GREEN por tarefa, o serviço nasceu na Task 1 só com `estrutura` e `daLista` e ganhou `tarefa`, `porIds` e `contagens` nas Tasks 2 e 3.

## Issues Encountered

- A primeira versão do teste não mapeava o token do Membro suspenso no app próprio do teste (o `appDoEspaco` fixa os tokens): acrescentei o suspenso ao mapa para provar o 403.
- Nenhuma falha dos conhecidos (outbox-worker h-k, colunas-geradas, lote-contas-a-pagar d, whatsapp-cloud 503) apareceu na regressão que rodei.

## Verification

Banco de teste: container próprio `crm-n1-pg-1809` (postgres:16, porta 55809), removido no fim, migrado com `npm run migrar`.

- Task 1: `estado-estrutura.test.ts`, `estado.test.ts` e `inventario-de-rotas.test.ts` — 67 testes passam; `tsc --noEmit` limpo.
- Task 2: `tarefas-por-id.test.ts`, `anexos-da-tarefa.test.ts` e `inventario-de-rotas.test.ts` — 45 testes passam.
- Task 3: os três testes novos — 80 testes passam.
- Regressão: `npx vitest run src/rotas src/seguranca src/plugins` — 90 arquivos, 1281 testes passam, 2 esperados falhar, 1 pulado.
- Critérios de aceitação: `"/estado/estrutura"` em `estado.ts` = 1, `rotasDeTarefas` em `app.ts` ≥ 2, nenhum SQL em `rotas/tarefas.ts` (0), `lerEspacoParaMembro` no serviço ≥ 1, `"/tarefas/:taskId"`, `"/tarefas/por-ids"`, `max(200)` e `"/listas/contagens"` presentes, seção do CONTEXT presente.

## Threat Model

T-18-26 a T-18-29 mitigadas e provadas: IDOR por `listId` e `taskId` (404 de corpo idêntico, paridade por sete perfis), enumeração por `por-ids` (resposta igual com ou sem os ids que faltam, teto de 200, `.strict()`), `publicShare.secret` (vazio a B, com valor ao Proprietário) e ids ocultos em `ordens` (a estrutura só leva ordens de registros presentes). T-18-30 aceita: o tamanho da fatia é o da própria Lista, e a medição é do gate 18-20. T-18-SC: nenhum pacote novo.

## Threat Flags

Nenhum: as cinco rotas leem pelo mesmo cache e pelo mesmo recorte de `GET /estado`, sem escrita nem superfície nova de rede além dos caminhos previstos no `<threat_model>` do plano.

## Known Stubs

Nenhum.

## Next Phase Readiness

Pronto para 18-10 (parte 2 das rotas: busca, Atividade de Tarefa, digesto) e para a web do Degrau 2 (18-11), que consome os envelopes de `<interfaces>`. A suposição de 18-08 (a Atividade de Tarefa viaja com a Tarefa) continua aguardando o dono. O desempenho real das rotas novas só se mede no gate 18-20.

## Self-Check: PASSED

- Arquivos criados conferidos com `[ -f ]`: os cinco existem.
- Commits conferidos com `git merge-base --is-ancestor`: `152b71e`, `3b70451`, `06b374c`, `3d191f6`, `33e23fa` e `ba18f68` estão no HEAD.
- `commits: 6` medido de `plan_head_before` até `plan_head_after`.
