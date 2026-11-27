---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 05
subsystem: api
tags: [carga-recortada, ciclo-de-vida, visibilidade, rota-nova, vitest, postgres]

requires:
  - phase: 18-02
    provides: "@n1/dominio/fatias-do-estado: semInativos, inativosDe, ordensDaFatia (a regra única do corte por ciclo de vida efetivo)"
  - phase: 18-03
    provides: "lerEspacoParaMembro, memoDoMembro e responderComMedida (a leitura pelo cache e a linha leitura medida)"
provides:
  - "GET /estado sem Espaço, Pasta, Lista e Tarefa inativos (pelo ciclo EFETIVO) e sem a Atividade deles; sequencia do Espaço inteiro"
  - "GET /estado/inativos?parte=conteineres|lista|tudo[&lista=<id>] -> { ok, revisao, sequencia, fatia: { colecoes, ordens } }"
  - "LeituraDoMembro.ativo ({ estado, fora, ordens }), calculado uma vez por Membro e lembrado com o recorte"
affects: [18-06, 18-07]

actuals:
  tokens: 14600
  tasks: 2
  commits: 3

tech-stack:
  added: []
  patterns:
    - "o corte de ciclo de vida roda SEMPRE sobre visibilidadePara(...).estado, nunca sobre o estado inteiro (T-18-05)"
    - "404 uniforme: Lista oculta e Lista inexistente saem pelo mesmo ramo, com o mesmo corpo"
    - "paridade por perfil: união de GET /estado com a rota nova == visibilidadePara, com o cache desligado e ligado"

key-files:
  created:
    - apps/api/src/rotas/estado-inativos.test.ts
  modified:
    - apps/api/src/rotas/estado.ts
    - apps/api/src/persistencia/leitura-do-espaco.ts
    - apps/api/src/rotas/estado.test.ts
    - apps/api/src/rotas/CONTEXT.md

key-decisions:
  - "O corte de inativos entra no MESMO memo por Membro do recorte (campo ativo em RecorteDoMembro): não roda de novo por leitura. As fatias de GET /estado/inativos não são lembradas: são O(N) sobre o recorte e a rota é de uso raro (Lixeira, interruptores), o que evita chaves de memo vindas do pedido."
  - "O 400 de parte=lista sem lista é escrito pela própria rota com codigo VALOR_INVALIDO; o 400 da query estrita (chave desconhecida, parte inválida, lista longa) sai pelo tratador global de app.ts, que responde { ok: false, error: 'Entrada inválida: ...' } sem codigo."
  - "A rota só decide 404 olhando leitura.visivel.lists (o que o Membro alcança), então Lista oculta e inexistente são indistinguíveis; uma Lista alcançável mas toda ativa responde 200 com tasks vazio."

patterns-established:
  - "Quem lê inativos pede a rota nova; o estado normal do Membro não os traz. A web (18-06) trata o 404 da rota nova como 'nada a acrescentar' enquanto a api velha ainda os manda em GET /estado."

requirements-completed: [D-18-09, D-18-11]

duration: 12min
completed: 2026-11-27
plan_head_before: a66d5af6d368043f11e32faf97c477af8bc5617c
plan_head_after: f4ff52c64429b2bd9274cf7c91e4e5f8d8397272
commits: 3
status: complete

coverage:
  - id: D1
    description: "GET /estado não traz Espaço, Pasta, Lista nem Tarefa de ciclo efetivo não ativo (Lista ativa em Pasta arquivada, Subtarefa de Tarefa na lixeira e de Tarefa arquivada, Espaço arquivado) nem a Atividade deles; sequencia é maiorIdDe do Espaço inteiro; ordens sem id que saiu; mesmas chaves de antes"
    requirement: "D-18-09"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/estado-inativos.test.ts#GET /estado não traz Espaço, Pasta, Lista nem Tarefa inativos (pelo efetivo) nem a Atividade deles (cache desligado e ligado)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Para Proprietário, Administrador, A, B e Convidado, GET /estado mais GET /estado/inativos?parte=tudo são exatamente os Espaços, Pastas, Listas e Tarefas de visibilidadePara, sem repetir registro, com o mesmo segredo de link público que recortarRegistro daria; o Convidado não recebe Tarefa de Lista que não alcança"
    requirement: "D-18-09"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/estado-inativos.test.ts#<perfil>: GET /estado mais GET /estado/inativos?parte=tudo são exatamente o que visibilidadePara entrega (5 perfis x 2 modos de cache)"
        status: pass
      - kind: integration
        ref: "apps/api/src/rotas/estado-inativos.test.ts#o Convidado não recebe, nem pelos inativos, Tarefa de Lista que não alcança"
        status: pass
    human_judgment: false
  - id: D3
    description: "As três partes (conteineres, lista, tudo) trazem só o que dizem, com ordens só dos ids da fatia; parte omitida vale tudo"
    requirement: "D-18-09"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/estado-inativos.test.ts#parte=conteineres... / parte=lista&lista=<id>... / sem parte vale tudo"
        status: pass
    human_judgment: false
  - id: D4
    description: "parte=lista sem lista é 400 VALOR_INVALIDO; Lista oculta para B e Lista inexistente respondem 404 com corpo idêntico; query estrita recusa chave desconhecida, parte inválida e lista com mais de 64 caracteres em 400; sem token 401"
    requirement: "D-18-09"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/estado-inativos.test.ts#parte=lista sem lista / Lista oculta para B e Lista que não existe / querystring estrita / sem token é 401"
        status: pass
    human_judgment: false
  - id: D5
    description: "O contrato de GET /estado continua válido para a web publicada hoje (mesmas chaves) e a rota nova é coberta por inventario-de-rotas.test.ts sem edição; os leitores de GET /estado do repositório concordam com o corte"
    requirement: "D-18-11"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/estado.test.ts (14), seguranca/inventario-de-rotas.test.ts, seguranca/dados-de-outro-membro.test.ts, seguranca/matriz-de-papeis.test.ts, e2e/criar-conta.test.ts: passam sem afrouxar asserção de visibilidade"
        status: pass
    human_judgment: false
  - id: D6
    description: "Quanto o corte tira do peso e do tempo de GET /estado em produção (7,3 mil Tarefas reais, parte delas arquivada) e se a Lixeira e os interruptores continuam completos na tela nova"
    requirement: "D-18-09"
    verification: []
    human_judgment: true
    rationale: "A prova é de paridade, sobre o seed e um Postgres local. O ganho real aparece na linha leitura medida (bytes, serializarMs) depois da publicação, e a tela é o 18-06."
---

# Phase 18 Plan 05: A carga sem inativos e a rota sob demanda Summary

**`GET /estado` deixa de levar o que está arquivado ou na lixeira (pelo ciclo de vida efetivo) e `GET /estado/inativos?parte=conteineres|lista|tudo` devolve esse resto só a quem pede, recortado pela mesma `visibilidadePara`; a união das duas rotas é, para cinco perfis, exatamente o que a visibilidade entrega.**

## Performance

- **Duration:** ~12 min
- **Completed:** 2026-11-27
- **Tasks:** 2
- **Files modified:** 5 (1 criado, 4 alterados)

## Accomplishments

- `leitura-do-espaco.ts`: `LeituraDoMembro.ativo = { estado, fora, ordens }`, calculado dentro do mesmo `memoDoMembro` do recorte (`semInativos(visivel)` e `filtrarOrdens(ordens, fora)`); o corte não roda de novo a cada leitura e parte sempre do estado que o Membro alcança (T-18-05).
- `rotas/estado.ts`: `GET /estado` responde `leitura.ativo.estado` e `leitura.ativo.ordens`, com `sequencia` do Espaço inteiro e as mesmas cinco chaves. `GET /estado/inativos` (`withTypeProvider<ZodTypeProvider>()`, `querystring` `.strict()` com `parte` e `lista` até 64) lê por `lerEspacoParaMembro`, devolve `{ ok, revisao, sequencia, fatia: { colecoes: inativosDe(visivel, ...), ordens: ordensDaFatia(...) } }` por `responderComMedida` (`rota: "GET /estado/inativos"`), 400 para `parte=lista` sem `lista` e o mesmo 404 para Lista oculta e inexistente. Nenhum SQL novo na rota.
- `estado-inativos.test.ts` (30 casos, 15 por modo de cache): seed de vazamento com Pasta arquivada (Lista ativa dentro), Espaço arquivado, Tarefa na lixeira com Subtarefa, Tarefa arquivada com Subtarefa e link público; paridade por perfil (Proprietário, Administrador, A, B, Convidado) com segredo conferido contra `recortarRegistro`; as três partes; 400, 404 uniforme (`JSON.stringify` igual), query estrita e 401. Roda com `CACHE_DO_ESPACO=off` e `on` (com congelamento).
- `estado.test.ts` e `rotas/CONTEXT.md` ajustados (ver abaixo) e documentados, inclusive a ordem de publicação (web antes da api).

## Task Commits

1. **Task 1 (tracer), RED:** `b9ab1b5` (test) 26 de 30 casos falham em asserção (a rota não existe; `spc_mkt` ainda vem em `GET /estado`); os 4 que passam são o seed do teste e o 401.
2. **Task 1 (tracer), GREEN:** `5b8b89a` (feat) o corte no memo, `GET /estado` sem inativos e a rota nova. Tracer verificado de ponta a ponta nos dois modos do cache antes de seguir.
3. **Task 2:** `f4ff52c` (test) leitores de `GET /estado` e CONTEXT das rotas.

**Plan metadata:** commit `docs(18-05): complete ...` (SUMMARY, STATE, ROADMAP).

## Casos de teste existentes ajustados (Task 2)

Só um caso do repositório esperava inativo no corpo de `GET /estado`:

- `estado.test.ts` "devolve o Espaço inteiro, a revisão, as ordens e a sessão do Membro (D-04)": afirmava `corpo.data.tasks.length === estadoVisivelPara(semente, maryane).tasks.length` (93, com o seed trazendo 6 Tarefas arquivadas ou na lixeira); com o corte vêm 87. Passou a afirmar "o Espaço menos os inativos" (`semInativos(visivel).estado.tasks.length`, e menor que o visível). Renomeado. Nenhuma asserção de visibilidade foi afrouxada: o teto `<= semente.tasks.length` e o conteúdo das chaves seguem.
- Novo caso no mesmo arquivo: lê `GET /estado/inativos?parte=tudo` como Maryane e confere que a soma com `GET /estado` é o `estadoVisivelPara` dela em Tarefas e Listas (inclui `lst_piloto` na lixeira).

Os demais suítes (`membros`, `suspensao`, `convites`, `seguranca/dados-de-outro-membro`, `seguranca/matriz-de-papeis`, `seguranca/inventario-de-rotas`, `e2e/criar-conta`) passaram sem edição. `e2e/falhas-injetadas.test.ts` aparece como pulado (precisa do Financeiro Tria no ambiente, `temFinanceiroTria`; já pulava em 18-03); ele só procura Tarefas novas e ativas em `GET /estado`, que o corte não toca.

## Decisions Made

Ver `key-decisions`. Em resumo: o `ativo` mora no memo por Membro; as fatias da rota nova não são lembradas; o 400 do `parte=lista` sem `lista` leva `VALOR_INVALIDO`, o da query estrita sai pelo tratador global (sem `codigo`); o 404 olha só o que o Membro alcança.

## Deviations from Plan

### Auto-fixed Issues

None - o plano foi executado como escrito.

### Desvios de processo (não de código)

- **TDD tracer (Task 1):** o RED é do alvo real (a rota nova responde "Rota não encontrada" e `GET /estado` ainda traz `spc_mkt`). Dois casos do meu próprio teste estavam errados no primeiro GREEN e foram corrigidos no teste, não no código: o Convidado não alcança a Lista com o link público (a asserção do segredo passou a valer só para quem alcança a Tarefa) e `lst_prospeccao` já tinha Tarefas não ativas no seed (a expectativa passou a vir de `cicloDeVidaIndexado` sobre o estado inteiro). O classificador `gsd_run check tdd-red-evidence` não foi usado: o plano é `type: execute`.
- **Montagem dos inativos do teste:** Espaço, Pasta e Tarefa na lixeira foram feitos pelas operações do domínio (`archiveContainer`, `trashTask`); a Tarefa arquivada por si, a Subtarefa dela e o link público foram escritos direto no estado (`lifecycle`, `parentTaskId`, `publicShare`) antes de `semearEspacoDeVazamento`, porque não há operação de domínio que arquive uma Tarefa sem efeitos laterais que o teste não precisa.
- **Contrato do 400 da query estrita:** a interface do plano promete `codigo: "VALOR_INVALIDO"` em todo 400; o 400 de schema do zod sai pelo `setErrorHandler` de `app.ts` como `{ ok: false, error: "Entrada inválida: ..." }`, igual em todas as rotas. Só o `parte=lista` sem `lista` leva o `codigo`. A web (18-06) não deve depender do `codigo` no 400 de forma.
- **Lint:** `apps/api` não tem ESLint próprio; só `tsc --noEmit` (limpo).

---

**Total deviations:** 0 de código, 4 de processo registrados.
**Impact on plan:** nenhum no escopo.

## Issues Encountered

None.

## Achados para os próximos planos

- **18-06 (web):** `GET /estado/inativos` devolve `fatia.colecoes` já no formato do `DataState` (`spaces`, `folders`, `lists`, `tasks`, e `activity` só em `parte=lista`) e `fatia.ordens` só com os ids da fatia: dá para mesclar por id no estado local. `revisao` e `sequencia` vêm do mesmo estado que `GET /estado`; se a `revisao` da fatia for diferente da do estado local, a fatia é de outro instante e deve ser pedida de novo.
- **Efeito de `visibilidadePara` sobre o ciclo efetivo:** o corte usa o ciclo efetivo calculado sobre o estado VISÍVEL (como pede 18-02). Uma Lista que o Membro alcança por concessão direta dentro de uma Pasta que ele não alcança teria o pai "ausente" e valeria `naLixeira` ali; nenhum perfil do seed cai nisso (a paridade da união com `visibilidadePara` vale de qualquer jeito, só o lado onde o registro aparece mudaria). Se aparecer no dado real, o ajuste é do 18-02 (`cicloDeVidaIndexado`), não desta rota.
- **18-07 (roteiro):** publicar a web antes da api; conferir `leitura medida` com `rota: "GET /estado"` (bytes menores) e `"GET /estado/inativos"`.

## Known Stubs

None.

## Threat Flags

None - sem tabela, sem migração e sem pacote novo; a rota nova é só leitura sob a mesma sessão e o mesmo recorte de `GET /estado`. T-18-14 (inativo de contêiner privado ou Tarefa oculta) mitigado: `inativosDe` roda sobre `leitura.visivel`, com teste de paridade por cinco perfis e o segredo de `publicShare` conferido contra `recortarRegistro`. T-18-15 (oráculo de existência): o mesmo 404 e o mesmo corpo para Lista oculta e inexistente, comparados no teste. T-18-16: `.strict()`, `lista` com teto de 64, 400 antes do serviço. T-18-SC: nenhum pacote instalado.

## User Setup Required

None - nada foi publicado. Ordem de publicação (vai no roteiro do 18-07): web primeiro, depois a api.

## Next Phase Readiness

- Pronto para o 18-06 (a web pede os inativos pela rota nova) e o 18-07.
- Nada bloqueando.

## Verification

- Task 1: Postgres 16 próprio (`crm-n1-pg-1805`, porta 55805, migrado por `npm run migrar`): `vitest run src/rotas/estado-inativos.test.ts src/rotas/estado-cache.test.ts` (41 testes, nenhum pulado) + `tsc --noEmit`: passa, nos dois modos do cache.
- Task 2: no mesmo Postgres, `estado`, `estado-inativos`, `estado-cache`, `membros`, `suspensao`, `convites`, `seguranca/dados-de-outro-membro`, `seguranca/matriz-de-papeis`, `seguranca/inventario-de-rotas`, `e2e/criar-conta` e `e2e/falhas-injetadas`: 10 arquivos passam, 1 pulado (`falhas-injetadas`, ver acima), 130 testes passam; `tsc --noEmit` limpo.
- Critérios de aceite: `"/estado/inativos"` em `estado.ts` = 1; `.strict()` = 2; `semInativos` em `leitura-do-espaco.ts` = 2; `cliente.query`/`pool().query` em `estado.ts` = 1, igual a antes; `estado/inativos` em `estado.test.ts` = 3; "Fase 18, D-18-09" em `rotas/CONTEXT.md` = 1.
- O container `crm-n1-pg-1805` foi removido; nenhum comando tocou `.env`, banco de produção ou serviço remoto.

## Self-Check: PASSED
