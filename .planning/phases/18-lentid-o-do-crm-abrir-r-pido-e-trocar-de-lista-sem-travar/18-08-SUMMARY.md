---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 08
subsystem: dominio
tags: [carga-recortada, fatias, busca, digesto, vitest, paridade]

requires:
  - phase: 18-02
    provides: "fatias-do-estado.ts (semInativos, inativosDe, cicloDeVidaIndexado, ordensDaFatia) e memberSeesTaskRecord"
provides:
  - "estruturaDoEstado, fatiaDaLista, fatiaDaTarefa, fatiaPorIds, contagensPorLista, tarefasCompartilhadasCom, ACAO_DA_FATIA_DA_LISTA (@n1/dominio/fatias-do-estado)"
  - "buscarTarefas, validarFiltroDaBusca, LIMITES_DA_BUSCA, usosDaConfiguracao, atividadeDeTarefas, validarFiltroDeAtividadeDeTarefas (@n1/dominio/consultas-de-tarefas)"
  - "digestoDoMembro, minhasTarefas, validarPaginaDasMinhas, LIMITE_DO_DIGESTO, LIMITES_DAS_MINHAS, RecorteDasMinhas (@n1/dominio/digesto-do-membro)"
  - "tarefasConcluidasDoMembro e estatisticasComConcluidas (derive-resumo), estatisticasDoMembro como composição das duas"
  - "@n1/dominio/ciclo-de-vida (cicloDeVidaIndexado, reexportado por fatias-do-estado)"
affects: [18-09, 18-10, 18-11, 18-12, 18-13, 18-14, 18-15, 18-16, 18-17, 18-18]

actuals:
  tokens: 21000
  tasks: 3
  commits: 7

tech-stack:
  added: []
  patterns:
    - "paridade contra a regra de antes: a referência é composta das funções que continuam exportadas (ou copiada da tela) e comparada registro a registro, por Membro, no seed e num estado sintético de 2.000 Tarefas"
    - "prova de complexidade por contagem de chamadas a métodos do array num Proxy (500 contra 1.000), nunca por milissegundos"
    - "refactor de regra existente conferido uma vez contra a saída antiga por hash (descartável) antes de commitar"

key-files:
  created:
    - packages/dominio/src/ciclo-de-vida.ts
    - packages/dominio/src/consultas-de-tarefas.ts
    - packages/dominio/src/consultas-de-tarefas.test.ts
    - packages/dominio/src/digesto-do-membro.ts
    - packages/dominio/src/digesto-do-membro.test.ts
  modified:
    - packages/dominio/src/fatias-do-estado.ts
    - packages/dominio/src/fatias-do-estado.test.ts
    - packages/dominio/src/derive.ts
    - packages/dominio/src/derive-resumo.ts
    - packages/dominio/src/derive-resumo.test.ts
    - packages/dominio/src/recortes-de-tarefas.ts
    - packages/dominio/CONTEXT.md

key-decisions:
  - "A Atividade de Tarefa viaja com a Tarefa (SUPOSIÇÃO DO PLANEJADOR, A CONFIRMAR PELO DONO): na fatia da Lista só a ação \"Status alterado\" (a Lente do Financeiro lê o pagoEm por ela), na fatia da Tarefa a completa (Tarefa e descendentes), e a estrutura não leva nenhuma Atividade de Tarefa. links e files ficam na estrutura (A8)."
  - "cicloDeVidaIndexado foi para ciclo-de-vida.ts e fatias-do-estado o reexporta: derive.ts precisa dele e fatias-do-estado importa de derive.ts, o que seria uma importação circular."
  - "No cursor da Atividade de Tarefa, ate sozinho é exclusivo (tudo antes do instante) e ate com ateId é o cursor composto (at, id) em ordem decrescente, igual ao do CRM (crm/atividades.ts)."
  - "O total das notificações do digesto NÃO inclui as Conversas (a web soma o total de GET /conversas, como hoje); vencidaMaisAntiga sai do objeto quando não há vencida (exactOptionalPropertyTypes)."
  - "A relacionada de uma fatia só entra se existe no estado recebido; a de fora que a dependência cita viaja uma vez só, e a ordem das Tarefas é sempre a do estado."

patterns-established:
  - "Toda função de fatia, consulta e digesto recebe o estado JÁ recortado por visibilidadePara; a api nunca passa o inteiro (T-18-23)"
  - "Validador separado da função pura (validarFiltroDaBusca, validarFiltroDeAtividadeDeTarefas, validarPaginaDasMinhas): a rota valida e responde 400 com a frase do domínio; a função só consulta"

requirements-completed: [D-18-01, D-18-05, D-18-06, D-18-07, D-18-08, D-18-10]

duration: 11min
completed: 2026-11-27
plan_head_before: 1a227aea69929429a65aa71c8fa8badefd662b2b
plan_head_after: 76159d612d596dc74ff1b6faef27e1c2c323ae52
commits: 7
status: complete

coverage:
  - id: D1
    description: "A estrutura e a fatia de cada Lista somam exatamente as Tarefas do Espaço ativo de cada Membro (seed e estado sintético de 2.000 Tarefas com dependência para outra Lista e concessão direta), e isBlocked e subtaskProgress dão sobre estrutura + fatia o que dariam sobre o estado ativo"
    requirement: "D-18-01"
    verification:
      - kind: unit
        ref: "packages/dominio/src/fatias-do-estado.test.ts#estrutura + fatia da Lista = o Espaço ativo do Membro (D-18-01)"
        status: pass
    human_judgment: false
  - id: D2
    description: "tarefasCompartilhadasCom mora no domínio com a regra e a ordem da barra lateral; a estrutura não leva Atividade de Tarefa"
    requirement: "D-18-07"
    verification:
      - kind: unit
        ref: "packages/dominio/src/fatias-do-estado.test.ts#a estrutura traz as compartilhadas na ordem da barra lateral, nenhuma Atividade de Tarefa e as outras coleções intactas"
        status: pass
    human_judgment: false
  - id: D3
    description: "contagensPorLista: abertas é a conta literal de abertasEm; fatiaDaLista e contagensPorLista não procuram a Tarefa no array por Tarefa"
    requirement: "D-18-06"
    verification:
      - kind: unit
        ref: "packages/dominio/src/fatias-do-estado.test.ts#contagensPorLista e #não procura a Tarefa no array por Tarefa"
        status: pass
    human_judgment: false
  - id: D4
    description: "fatiaDaTarefa (subárvore, ancestrais, relacionadas, Atividade completa, undefined se oculta) e fatiaPorIds"
    requirement: "D-18-08"
    verification:
      - kind: unit
        ref: "packages/dominio/src/fatias-do-estado.test.ts#fatiaDaTarefa e fatiaPorIds (D-18-08)"
        status: pass
    human_judgment: false
  - id: D5
    description: "buscarTarefas acha o mesmo que o predicado da página (ciclo efetivo, arquivadas só a pedido, nunca lixeira, texto literal, limites)"
    requirement: "D-18-05"
    verification:
      - kind: unit
        ref: "packages/dominio/src/consultas-de-tarefas.test.ts#buscarTarefas (D-18-05)"
        status: pass
    human_judgment: false
  - id: D6
    description: "usosDaConfiguracao e atividadeDeTarefas (cursor composto sem pular linha do mesmo instante) iguais às contas literais das telas"
    requirement: "D-18-10"
    verification:
      - kind: unit
        ref: "packages/dominio/src/consultas-de-tarefas.test.ts#usosDaConfiguracao (D-18-10) e #atividadeDeTarefas (D-18-05)"
        status: pass
    human_judgment: false
  - id: D7
    description: "digestoDoMembro e minhasTarefas dão os mesmos totais que notificacoesDoMembro, recortesDeTarefas e gruposDeTarefas, para todo Membro do seed e do sintético, com as listas cortadas em 50"
    requirement: "D-18-06"
    verification:
      - kind: unit
        ref: "packages/dominio/src/digesto-do-membro.test.ts#digestoDoMembro (D-18-06) e #minhasTarefas (D-18-06)"
        status: pass
    human_judgment: false
  - id: D8
    description: "estatisticasDoMembro mantém a saída e vira tarefasConcluidasDoMembro + estatisticasComConcluidas; pendingMentions e comentariosObservados dão a mesma saída sem find por Tarefa"
    requirement: "D-18-06"
    verification:
      - kind: unit
        ref: "packages/dominio/src/derive-resumo.test.ts#tarefasConcluidasDoMembro e estatisticasComConcluidas (18-08) e os casos antigos sem edição"
        status: pass
      - kind: unit
        ref: "packages/dominio/src/digesto-do-membro.test.ts#menções e observadas sem find por Tarefa (D-18-11)"
        status: pass
    human_judgment: false
  - id: D9
    description: "A suposição de que a Atividade de Tarefa viaja com a Tarefa (e fica fora da estrutura) é a certa para o produto"
    verification: []
    human_judgment: true
    rationale: "Nenhuma decisão D-18 nomeia a Atividade; é uma escolha de produto (o que a Lista e a estrutura mostram de histórico) que só o dono confirma."
---

# Phase 18 Plan 08: As cargas do Degrau 2 no domínio Summary

**Estrutura, fatia da Lista, fatia da Tarefa, Tarefas por ids, contagens, busca, usos de configuração, Atividade de Tarefa, digesto do Membro e Minhas Tarefas por recorte, como funções puras do domínio com paridade provada contra o que a tela calculava.**

## Performance

- **Duration:** 11 min
- **Started:** 2026-11-27T11:00:09Z
- **Completed:** 2026-11-27T11:11:17Z
- **Tasks:** 3 (um traçador e duas automáticas, todas com TDD)
- **Files modified:** 12 (5 novos)

## Accomplishments

- A estrutura (`estruturaDoEstado`) e a fatia de cada Lista (`fatiaDaLista`) somam, sem sobrar nem faltar, as Tarefas do Espaço ativo de cada Membro: provado no seed e num estado sintético de 2.000 Tarefas com dependência para outra Lista e concessão direta numa Lista que o Membro não alcança. `isBlocked` e `subtaskProgress` dão sobre `estrutura + fatia` o que dariam sobre o estado ativo. A estrutura não leva Atividade de Tarefa (T-18-24).
- `contagensPorLista` tem uma definição só de "N abertas" (a conta literal de `abertasEm`), numa passada; `fatiaDaLista` e `contagensPorLista` não procuram a Tarefa no array por Tarefa (500 contra 1.000, mesmo número de buscas).
- `fatiaDaTarefa` (subárvore, ancestrais, relacionadas, Atividade completa; `undefined` para 404 uniforme), `fatiaPorIds`, `buscarTarefas` (texto literal, ciclo efetivo, nunca lixeira), `usosDaConfiguracao` e `atividadeDeTarefas` (cursor composto `(at, id)`) com paridade contra o predicado de `buscar/page.tsx` e as contas literais das cinco telas de configuração.
- `digestoDoMembro` e `minhasTarefas` dão os mesmos totais que `notificacoesDoMembro`, `recortesDeTarefas` e `gruposDeTarefas` para todo Membro, com as listas cortadas em 50 e o total exato ao lado.
- `estatisticasDoMembro` virou `tarefasConcluidasDoMembro` + `estatisticasComConcluidas` com a mesma saída (os casos antigos de `derive-resumo.test.ts` passam sem edição).
- `pendingMentions`, `comentariosObservados`, `tarefasAbertasDoMembro` e `recortesDeTarefas` deixaram de ser O(N²) (o digesto roda no servidor a cada revisão), com a mesma saída conferida por hash contra a antiga em todos os Membros.

## Task Commits

1. **Task 1 (tracer): estrutura, fatia da Lista e contagens** — `51b84ea` (test, RED), `a014fc4` (feat)
2. **Task 2: fatia da Tarefa, por ids, busca, usos e Atividade** — `3e623f5` (test, RED), `36a4931` (feat)
3. **Task 3: digesto, Minhas Tarefas e concluídas do Início** — `42481ed` (refactor: ciclo de vida indexado em derive), `2aa5751` (test, RED), `76159d6` (feat)

**Plan metadata:** commit `docs(18-08)` seguinte a este arquivo.

## Files Created/Modified

- `packages/dominio/src/fatias-do-estado.ts` - estrutura, fatia da Lista e da Tarefa, por ids, contagens, compartilhadas
- `packages/dominio/src/consultas-de-tarefas.ts` - busca, usos de configuração, Atividade de Tarefa e os validadores
- `packages/dominio/src/digesto-do-membro.ts` - digesto e Minhas Tarefas por recorte
- `packages/dominio/src/ciclo-de-vida.ts` - `cicloDeVidaIndexado` (movido; reexportado por `fatias-do-estado`)
- `packages/dominio/src/derive.ts`, `recortes-de-tarefas.ts` - menções, observadas, abertas e recortes sem `find` por Tarefa
- `packages/dominio/src/derive-resumo.ts` - `tarefasConcluidasDoMembro` e `estatisticasComConcluidas`
- `packages/dominio/CONTEXT.md` - as cargas do Degrau 2, a suposição da Atividade e a regra do estado já recortado
- Testes: `fatias-do-estado.test.ts`, `consultas-de-tarefas.test.ts`, `digesto-do-membro.test.ts`, `derive-resumo.test.ts` (só acréscimos)

## Decisions Made

- **Atividade de Tarefa viaja com a Tarefa (suposição, a confirmar pelo dono).** Na Lista só `"Status alterado"`; na Tarefa a completa; fora da estrutura. `links` e `files` ficam na estrutura (A8, medidos pelo `espaco:tamanho` do 18-07).
- `ate` sozinho é exclusivo e `ate` + `ateId` é o cursor composto, igual ao CRM.
- `total` das notificações do digesto exclui as Conversas; `vencidaMaisAntiga` sai do objeto quando não há vencida.
- Validadores separados das funções puras (a rota valida e responde 400 com a frase do domínio).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] cicloDeVidaIndexado movido para `ciclo-de-vida.ts`**
- **Found during:** Task 3 (pendingMentions e comentariosObservados sem `find`)
- **Issue:** `derive.ts` precisa do ciclo indexado para o digesto não custar o quadrado das Tarefas, mas `fatias-do-estado.ts` (onde ele estava) já importa de `derive.ts` desde a Task 1: importação circular.
- **Fix:** a função e seus auxiliares foram para `ciclo-de-vida.ts` (só tipos como dependência) e `fatias-do-estado.ts` a reexporta, então quem importava de `@n1/dominio/fatias-do-estado` não muda.
- **Files modified:** `ciclo-de-vida.ts` (novo), `fatias-do-estado.ts`, `derive.ts`
- **Verification:** `fatias-do-estado.test.ts` (casos de 18-02 sem edição) e saída idêntica por hash.
- **Committed in:** `42481ed`

**2. [Rule 2 - Missing critical] `tarefasAbertasDoMembro` e `recortesDeTarefas` também sem `find` por Tarefa**
- **Found during:** Task 3
- **Issue:** o digesto os chama a cada revisão no servidor; `recortesDeTarefas` fazia `effectiveLifecycleOfTask` e `memberSeesTask` (um `find` cada) para toda Tarefa do Espaço, O(N²), e `recortes-de-tarefas.ts` não estava em `files_modified`.
- **Fix:** ciclo indexado e `memberSeesTaskRecord` com o alcance de cada Lista lido uma vez, mesma saída.
- **Files modified:** `derive.ts`, `recortes-de-tarefas.ts`
- **Verification:** golden por hash em 11 Membros x (estado inteiro, visível) com 400 Tarefas, menções, observadoras e concessão; os 2.771 testes do domínio passam.
- **Committed in:** `42481ed`

**3. [Rule 2 - Missing critical] Validadores e limites que o plano só nomeava em texto**
- **Found during:** Tasks 2 e 3
- **Issue:** "termo de 2 a 100", "limite de 1 a 50/200" e o cursor válido precisam de uma frase de recusa do domínio para as rotas (18-10) responderem 400 sem repeti-la.
- **Fix:** `validarFiltroDaBusca` (planejado), mais `validarFiltroDeAtividadeDeTarefas`, `validarPaginaDasMinhas` e `LIMITES_DAS_MINHAS`, com teste.
- **Committed in:** `36a4931`, `76159d6`

---

**Total deviations:** 3 auto-fixed (1 blocking, 2 missing critical)
**Impact on plan:** nenhuma muda o contrato do plano; a (1) é pré-requisito do teste de complexidade pedido para `pendingMentions`/`comentariosObservados`, a (2) é a mesma otimização estendida às duas funções que o digesto chama, e a (3) só nomeia o que o texto já pedia.

## Issues Encountered

Nenhum. `derive-resumo.test.ts` só ganhou imports e um bloco novo no fim; nenhum caso antigo foi alterado.

## Known Stubs

Nenhum.

## Threat Flags

Nenhum. T-18-23 (função de fatia sobre o estado inteiro) está mitigado pelo contrato escrito no cabeçalho dos módulos e no `CONTEXT.md`; os testes de rota de 18-09 e 18-10 provam a paridade com `visibilidadePara` por perfil. T-18-24 (Atividade de Tarefa na estrutura): teste. T-18-25 (busca com regex ou termo enorme): substring literal, termo de 2 a 100, `limite` até 50, teste com `.*`, `%` e `_`.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Pronto para 18-09 (rotas de estrutura, Lista e Tarefa) e 18-10 (busca, digesto, Minhas Tarefas, usos e Atividade): os nomes e assinaturas são os que os planos delas citam.
- A suposição da Atividade (ver Decisions Made) precisa da confirmação do dono antes de a web depender dela (18-14 em diante).
- Perguntas abertas para 18-10: `atividadeDeTarefas` devolve só o array (a rota pede `limite + 1` se quiser saber se há mais).

## Self-Check: PASSED

Arquivos criados conferidos no disco, os sete commits conferidos como ancestrais de HEAD, os critérios de aceite das três Tasks rodados (grep de exports, ausência de `new RegExp` e `.match(`, `derive-resumo.test.ts` sem linha removida) e os comandos de verificação passam: `vitest run` dos quatro arquivos (78 testes), a suíte inteira do domínio (2.771 testes) e `tsc --noEmit` no domínio, em `apps/api` e em `apps/web`.

---
*Phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar*
*Completed: 2026-11-27*
