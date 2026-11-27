---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 11
subsystem: web
tags: [store, zustand, fatias, estado-parcial, hooks, vitest, jsdom]

requires:
  - phase: 18-06
    provides: "o item de fila `fatia`, fatiaComoDiferenca, carregarInativos e a re-solicitação das partes inativas depois de hidratarAgora"
  - phase: 18-08
    provides: "estruturaDoEstado, fatiaDaLista, fatiaDaTarefa, fatiaPorIds, ordensDaFatia (@n1/dominio/fatias-do-estado)"
  - phase: 18-09
    provides: "GET /estado/estrutura, GET /listas/:listId/tarefas, GET /tarefas/:taskId e POST /tarefas/por-ids"
provides:
  - "dados/fatias.ts: LISTAS_GUARDADAS_ALEM_DA_ABERTA, TETO_DE_TAREFAS_GUARDADAS, TETO_DE_AVULSAS, FatiasCarregadas, diferencaDasFatias, mesclarFatiaDaLista, mesclarAvulsas, enxertarFatias, aplicarTeto, aplicarTetoDeAvulsas e as transições puras"
  - "store.ts: modo fatiado (estadoInicial.fatiado), fatias, carregarLista, abrirLista, fecharLista, garantirTarefa(s), re-hidratação recortada sem GET /estado, useAcoesDeFatias, useFatiasCarregadas"
  - "transporte.ts: estrutura?(), fatiaDaLista?(listId), tarefa?(taskId), tarefasPorIds?(ids) e EstadoDoServidor.fatiado"
  - "dados/tarefas/fatias.ts: useEstadoDaLista, useGarantirTarefa, useGarantirTarefas"
  - "apps/web/CONTEXT.md: a seção O estado parcial (Fase 18, Degrau 2) e a regra para tela nova"
affects: [18-12, 18-13, 18-14, 18-15, 18-16, 18-17, 18-18, 18-20]

actuals:
  tokens: 36000
  tasks: 3
  commits: 3

tech-stack:
  added: []
  patterns:
    - "servidor falso que guarda o Espaço INTEIRO e responde pelas mesmas funções do domínio que a api usa; a gravação roda a operação sobre o estado inteiro e devolve a diferença por uma comparação canônica"
    - "mescla de fatia em uma passada sobre o array (filtro + merge por ordem), nunca findIndex por registro: a Lista de 6 mil Tarefas não custa O(N²)"
    - "todo pedido de fatia entra na MESMA fila das gravações: a fatia espera a gravação em voo responder"
    - "prova de mutação: o filtro H3 e o piso de `sequencia` foram desligados à mão e os casos (ii), (iii) e (iv) falharam"

key-files:
  created:
    - apps/web/src/dados/fatias.ts
    - apps/web/src/dados/fatias.test.ts
    - apps/web/src/dados/store-parcial.test.ts
    - apps/web/src/dados/tarefas/fatias.ts
    - apps/web/src/dados/tarefas/fatias.test.tsx
  modified:
    - apps/web/src/dados/store.ts
    - apps/web/src/dados/transporte.ts
    - apps/web/CONTEXT.md

key-decisions:
  - "FatiasCarregadas ganhou dois campos além dos do plano: `compartilhadas` (as avulsas que vieram na estrutura, que o teto de 500 não tira) e `estruturaObsoleta` (uma fatia mais nova que a estrutura faz a próxima pergunta da revisão reler a estrutura mesmo com a revisão igual; sem isso a pergunta periódica nunca veria a diferença, porque a fatia já subiu `revisaoDoServidor`)"
  - "as Tarefas que vêm na estrutura (compartilhadas comigo) são avulsas: senão uma gravação nelas viraria remoção local pela regra de mover para Lista não carregada"
  - "o teto de Listas conta tudo que não é a aberta e tem dados: só uma Lista fica aberta por vez, e as outras (guardadas ou lidas sem abrir) passam pelo teto ao abrir, fechar e carregar"
  - "uma Lista que a estrutura nova já não traz sai com as Tarefas dela, menos a aberta (uma Lista inativa abre pelo endereço e não está na estrutura)"
  - "a releitura das avulsas esquece as que o servidor já não devolve; sem a rota da estrutura no transporte, o modo fatiado cai para o inteiro por GET /estado"
  - "uma fatia que continua com revisão menor depois da segunda tentativa deixa a Lista sem dados em `erro` (e rejeita); com dados, mantém os que tinha"

patterns-established:
  - "tela nova: uma Tarefa por id -> useGarantirTarefa; Tarefas de uma Lista -> useEstadoDaLista; várias Listas -> rota do servidor, nunca state.tasks"
  - "lerFatiaDaApi e lerEstadoDaApi em transporte.ts: uma leitura só para inativos, Lista, Tarefa, por-ids, estado e estrutura (um 400 da api sai sem `codigo`; a web só usa a frase)"

requirements-completed: [D-18-01, D-18-03, D-18-04, D-18-08]

duration: 17min
completed: 2026-11-27
plan_head_before: 3fc6cb2a1365f77e65c57006d22c43d56f13ebad
plan_head_after: 4d87abea6af8a2262ab666498e096cbb76fa3eea
commits: 3
status: complete

coverage:
  - id: D1
    description: "O store em modo fatiado nasce da estrutura sem Lista carregada, carrega a Lista pela fila (pronta com a revisão da fatia), não pede de novo uma Lista pronta e, somando as Listas, tem exatamente as Tarefas do modo inteiro na ordem do servidor"
    requirement: "D-18-01"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/store-parcial.test.ts#modo fatiado — carregar a estrutura e uma Lista (D-18-01)"
        status: pass
      - kind: unit
        ref: "apps/web/src/dados/fatias.test.ts#o invariante do modo: estrutura + fatias de todas as Listas == o modo inteiro"
        status: pass
    human_judgment: false
  - id: D2
    description: "H3: a diferença do servidor só entra no que o store tem (Tarefa de Lista não carregada e a Atividade dela ficam de fora, o registro de outra coleção entra) e mover uma Tarefa carregada para Lista não carregada a tira do estado com a Atividade; no modo inteiro a diferença entra como veio"
    requirement: "D-18-01"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/store-parcial.test.ts#(ii) H3 e (iii) H3"
        status: pass
      - kind: unit
        ref: "apps/web/src/dados/fatias.test.ts#diferencaDasFatias (H3)"
        status: pass
    human_judgment: false
  - id: D3
    description: "O piso de ids do Espaço inteiro vale com o estado parcial: createTask na cópia gera o mesmo id do servidor mesmo com Tarefas criadas em Lista que a tela não tem"
    requirement: "D-18-01"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/store-parcial.test.ts#(iv) sequencia"
        status: pass
    human_judgment: false
  - id: D4
    description: "H1 e H2: addDependency para Tarefa de Lista não carregada recusa sem rede até garantirTarefa, depois aceita e grava (a outra fica avulsa); garantirTarefas pede só o que falta num POST por-ids; 404 é naoEncontrada; a recusa do servidor reverte o que a cópia aceitou"
    requirement: "D-18-08"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/store-parcial.test.ts#(i) H1 — garantir a Tarefa antes do gesto (T-18-37)"
        status: pass
    human_judgment: false
  - id: D5
    description: "D-18-03: além da aberta, no máximo 2 Listas e 4.000 Tarefas guardadas (a menos usada sai com as Tarefas e a Atividade); nunca sai a aberta nem Lista citada por gravação na fila; Lista guardada pronta volta na hora; 500 avulsas no máximo"
    requirement: "D-18-03"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/store-parcial.test.ts#D-18-03 — o teto das Listas guardadas"
        status: pass
      - kind: unit
        ref: "apps/web/src/dados/fatias.test.ts#aplicarTeto (D-18-03) e aplicarTetoDeAvulsas"
        status: pass
    human_judgment: false
  - id: D6
    description: "D-18-04: rehidratar() em modo fatiado chama estrutura, a Lista aberta e as avulsas, nunca hidratar; as outras guardadas ficam obsoletas com os dados; o intervalo e o gatilho de 5 s não mudam"
    requirement: "D-18-04"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/store-parcial.test.ts#(v) D-18-04 — a re-hidratação recortada"
        status: pass
    human_judgment: false
  - id: D7
    description: "A revisão por fatia: a mais nova sobe a revisão e marca as outras obsoletas (e a estrutura); a menor é pedida de novo uma vez e descartada; a diferença sem salto atualiza as Listas prontas; a fatia espera a gravação em voo na fila"
    requirement: "D-18-04"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/store-parcial.test.ts#(vi) a revisão por fatia (T-18-38)"
        status: pass
    human_judgment: false
  - id: D8
    description: "Os três hooks de fatia: esqueleto até a fatia chegar, Lista guardada pronta no primeiro render sem rede, obsoleta como atualizando e relida em silêncio, Lista largada ao desmontar, pedido único por conjunto de ids; modo inteiro sempre pronta"
    requirement: "D-18-01"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/fatias.test.tsx"
        status: pass
    human_judgment: false
  - id: D9
    description: "O custo do structuredClone por gesto no navegador com as fatias guardadas dentro do teto (a pesquisa estima 3 a 4 vezes os 94 ms do Node)"
    verification: []
    human_judgment: true
    rationale: "Nenhum teste deste plano mede tempo no navegador; a medição fica para o gate 18-20 e para o Chrome do dono (D-18-12)."
---

# Phase 18 Plan 11: O store fatiado e os hooks de fatia Summary

**O store da web passa a conviver com um DataState parcial (estrutura + Listas abertas + Tarefas avulsas) sem mudar o formato do estado nem as operações do domínio: a diferença do servidor é filtrada pelas fatias carregadas (H3), a Tarefa por id é garantida antes do gesto (H1), a memória tem teto de duas Listas e 4.000 Tarefas fora da aberta e a re-hidratação relê só o recorte, nunca `GET /estado`.**

## Performance

- **Duration:** 17 min
- **Started:** 2026-11-27T11:30:00Z
- **Completed:** 2026-11-27T11:47:00Z
- **Tasks:** 3
- **Files modified:** 8 (5 criados, 3 alterados)

## Accomplishments

- `dados/fatias.ts` reúne as funções puras do estado parcial: o filtro H3 (`diferencaDasFatias`), a mescla que purga e insere uma fatia em uma passada (`mesclarFatiaDaLista`, `mesclarAvulsas`), o enxerto da estrutura nova sobre o que o store já tinha (`enxertarFatias`) e o teto (`aplicarTeto`, `aplicarTetoDeAvulsas`), com as três constantes exportadas e testadas.
- `store.ts` ganhou o modo `fatiado`: `carregarLista`, `abrirLista`, `fecharLista`, `garantirTarefa(s)` e a re-hidratação recortada, todos pela mesma fila das gravações. O modo `inteiro` ficou igual: `store.test.ts` e `store-inativos.test.ts` passam sem edição.
- `transporte.ts` tem os quatro métodos novos (`estrutura`, `fatiaDaLista`, `tarefa`, `tarefasPorIds`) e uma leitura de fatia dividida com `inativos`; um 400 da api sai só com a frase, sem depender de `codigo`.
- Os hooks `useEstadoDaLista`, `useGarantirTarefa` e `useGarantirTarefas` dão às telas do Degrau 2 o jeito de pedir exatamente o que mostram, e `apps/web/CONTEXT.md` ganhou "O estado parcial (Fase 18, Degrau 2)" com H1/H2/H3, o teto, a revisão por fatia e a regra para tela nova.
- Prova de mutação: desligar o filtro H3 derruba os casos (ii) e (iii), e zerar a `sequencia` derruba o (iv).

## Task Commits

1. **Task 1: Traçador — o store fatiado carrega a estrutura e uma Lista, grava e filtra a diferença (H3)**
   - `3f98d0e` (feat) — transporte, `fatias.ts`, `store.ts` e `store-parcial.test.ts` (carga de uma Lista, casos (ii) a (iv), rotas HTTP)
2. **Task 2: Garantir Tarefa (H1), teto das Listas guardadas (D-18-03) e re-hidratação recortada (D-18-04)**
   - `642afb9` (test) — `fatias.test.ts` e os casos (i), (v), (vi), o teto e H2 no store
3. **Task 3: Os hooks de fatia para as telas e o CONTEXT da web**
   - `4d87abe` (feat) — `dados/tarefas/fatias.ts`, o teste `jsdom` e a seção do CONTEXT

**Plan metadata:** commits seguintes (docs: SUMMARY, STATE e ROADMAP)

## Files Created/Modified

- `apps/web/src/dados/fatias.ts` - tipos, constantes, filtro H3, mescla, enxerto, teto e transições puras de `FatiasCarregadas`
- `apps/web/src/dados/store.ts` - modo fatiado, fila com os itens `lista` e `tarefas`, `hidratarRecortada`, `garantir`, hooks `useAcoesDeFatias` e `useFatiasCarregadas`, cabeçalho com os dois modos
- `apps/web/src/dados/transporte.ts` - os quatro métodos novos, `lerEstadoDaApi` e `lerFatiaDaApi`, `EstadoDoServidor.fatiado`, `MAXIMO_DE_IDS_POR_PEDIDO`
- `apps/web/src/dados/tarefas/fatias.ts` - os três hooks
- `apps/web/src/dados/fatias.test.ts` - 28 casos puros, incluindo o invariante estrutura + todas as Listas == modo inteiro
- `apps/web/src/dados/store-parcial.test.ts` - 33 casos contra o servidor falso (os seis do contrato, o teto, a fila, as rotas HTTP)
- `apps/web/src/dados/tarefas/fatias.test.tsx` - 13 casos dos hooks sobre o `StoreProvider`
- `apps/web/CONTEXT.md` - a seção "O estado parcial (Fase 18, Degrau 2)"

## Decisions Made

- `FatiasCarregadas` ganhou `compartilhadas` e `estruturaObsoleta` além dos campos do plano. As compartilhadas (as Tarefas da estrutura) contam como avulsas para o filtro H3 e ficam fora do teto de 500; `estruturaObsoleta` existe porque uma fatia mais nova sobe `revisaoDoServidor` e, sem a marca, `verificarRevisao` nunca veria o servidor à frente e a estrutura ficaria velha.
- O teto de Listas vale para tudo que não é a aberta e tem dados, e é aplicado ao abrir, ao fechar e ao carregar. Só uma Lista fica aberta por vez; as demais (guardadas ou lidas sem abrir) disputam as duas vagas.
- Uma Lista que a estrutura nova já não traz sai com as Tarefas dela, menos a aberta; a releitura das avulsas esquece as que o servidor já não devolve; sem `transporte.estrutura` o modo fatiado cai para o inteiro por `GET /estado`.
- A mescla de uma Lista não usa `aplicarDiferenca` (findIndex por registro, O(N²) com seis mil Tarefas): faz uma passada de filtro e merge por `ordem`, mantendo a ordem relativa do que ficou.
- Uma fatia que continua mais velha que a revisão do servidor depois da segunda tentativa deixa a Lista sem dados em `erro` e rejeita; com dados, o store mantém os que tinha.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical functionality] Estrutura obsoleta depois de uma fatia mais nova**
- **Found during:** Task 2 (regra de revisão por fatia)
- **Issue:** o plano manda a fatia mais nova subir `revisaoDoServidor` e marcar as outras fatias obsoletas, mas `verificarRevisao` só relê quando o servidor está à frente de `revisaoDoServidor`; depois da subida a estrutura ficaria velha para sempre.
- **Fix:** o campo `estruturaObsoleta` em `FatiasCarregadas` e a condição de `verificarRevisao` (relê mesmo com a revisão igual, uma vez); `hidratarRecortada` zera a marca.
- **Files modified:** apps/web/src/dados/fatias.ts, apps/web/src/dados/store.ts
- **Verification:** `store-parcial.test.ts#(vi)` (a estrutura obsoleta é relida uma vez e depois não mais)
- **Commit:** 3f98d0e

**2. [Rule 2 - Missing critical functionality] As Tarefas da estrutura são avulsas**
- **Found during:** Task 1 (filtro H3)
- **Issue:** uma Tarefa compartilhada (vem na estrutura, sem Lista carregada) gravada com o `listId` dela viraria remoção local pela regra de "mover para Lista não carregada", e a barra lateral a perderia.
- **Fix:** o store nasce com as Tarefas da estrutura como avulsas e `compartilhadas`; `enxertarFatias` as mantém e o teto de avulsas não as tira.
- **Files modified:** apps/web/src/dados/fatias.ts, apps/web/src/dados/store.ts
- **Verification:** `fatias.test.ts#aplicarTetoDeAvulsas` e `enxertarFatias`
- **Commit:** 3f98d0e

**3. [Rule 2 - Missing critical functionality] Reler os arquivados que a releitura da Lista apagou**
- **Found during:** Task 1 (mescla que purga)
- **Issue:** a fatia de uma Lista traz só as Tarefas ativas; purgar por `listId` apagaria as arquivadas que uma tela de arquivados (18-06) tinha pedido para aquela Lista.
- **Fix:** depois de mesclar uma Lista pela fila, `repedirPartesInativas(listId)` repede só as partes observadas dela (e `tudo`); na re-hidratação o repedido de todas continua no fim.
- **Files modified:** apps/web/src/dados/store.ts
- **Commit:** 3f98d0e

### Divergência de processo

- **Ordem RED, GREEN:** as três Tasks são `tdd="true"` num plano `type: execute`, mas escrevi o código das Tasks 1 e 2 antes dos testes e commitei por tarefa, não por fase do ciclo. Os testes foram conferidos por mutação (filtro H3 e `sequencia` desligados à mão, e os casos falharam), mas não há commit `test(...)` falhando antes do `feat(...)`. A implementação da Task 2 (garantir, teto, re-hidratação, revisão por fatia) entrou no commit da Task 1 porque `store.ts` foi escrito inteiro de uma vez; a Task 2 ficou com os testes que a provam (`642afb9`).

**Total deviations:** 3 auto-fixed (todas Rule 2) e 1 divergência de processo. **Impact:** nenhuma mudou o contrato do plano; as três primeiras fecham furos que o contrato deixava (estrutura velha, compartilhadas, arquivados).

## Issues Encountered

- A primeira versão do teste "a Lista aberta nunca sai" abria três Listas em sequência, mas só uma Lista fica aberta por vez; reescrevi com `carregarLista` sem abrir.
- O teste "a fatia entra pela fila" precisou subir a revisão do servidor falso junto com a resposta solta da gravação, senão a fatia chegava de uma revisão menor (artefato do falso, não do store).
- Nenhuma das falhas conhecidas do repositório apareceu: os testes da web (155 arquivos, 1.734 testes) passam, `tsc --noEmit`, `eslint` e `verificar:tokens` limpos.

## Verification

- Task 1: `store-parcial.test.ts`, `store.test.ts`, `store-inativos.test.ts`, `transporte.test.ts` — 104 testes passam; `tsc --noEmit` e `eslint` limpos; `git diff -- store.test.ts` vazio; `diferencaDasFatias` em `fatias.ts` = 1 e em `store.ts` = 3; `fatiado` em `transporte.ts` = 4.
- Task 2: `fatias.test.ts`, `store-parcial.test.ts`, `store.test.ts`, `store-inativos.test.ts` — 132 testes passam; as três constantes exportadas = 3; `garantirTarefa|garantirTarefas` em `store.ts` = 9; o caso (v) afirma `hidratar` não chamado.
- Task 3: `tarefas/fatias.test.tsx` e `store-parcial.test.ts` — 46 testes passam; os três hooks exportados = 3; a seção do CONTEXT presente.
- Regressão: `npx vitest run` em `apps/web` com `DATABASE_URL=` e `DATABASE_URL_MIGRACAO=` — 155 arquivos, 1.734 testes passam. Sem Docker nem banco.

## Threat Model

T-18-36 mitigada (`diferencaDasFatias` antes de `aplicarDiferenca`, casos (ii) e (iii)), T-18-37 mitigada (`garantirTarefa(s)` e a regra no CONTEXT, caso (i)), T-18-38 mitigada (a regra de revisão por fatia e a fila serializada, casos (vi)), T-18-39 mitigada (teto de 2 Listas, 4.000 Tarefas e 500 avulsas, constantes testadas). T-18-SC: nenhum pacote novo.

## Threat Flags

Nenhum: o plano só consome rotas já provadas em 18-09 e não abre superfície nova; o store continua sem guardar token e nunca chama outra origem que `apiUrl`.

## Known Stubs

Nenhum.

## Next Phase Readiness

Pronto para os planos de tela do Degrau 2 (18-12 em diante), que ligam `estadoInicial.fatiado` e trocam as leituras de `state.tasks` pelos três hooks. Três pontos para quem os escrever:

- **Atividade completa de uma Tarefa de Lista carregada.** A fatia da Lista leva só a Atividade "Status alterado"; `garantirTarefa(id)` devolve `pronta` na hora para uma Tarefa que já está no estado e por isso NÃO busca a Atividade completa (comentários, histórico). A ficha da Tarefa precisa pedir a Atividade pela rota de Atividade de Tarefa (18-10) ou por `GET /tarefas/:id`, não confiar em `garantirTarefa`.
- **Nenhuma tela está ligada.** Sem `estadoInicial.fatiado` o store nasce no modo inteiro e se comporta como antes; o fatiado só existe até 18-12 passar a flag.
- **O custo do `structuredClone` no navegador** (D-18-12) continua para o gate 18-20.

## Self-Check: PASSED

- Arquivos criados conferidos com `[ -f ]`: `fatias.ts`, `fatias.test.ts`, `store-parcial.test.ts`, `tarefas/fatias.ts` e `tarefas/fatias.test.tsx` existem.
- Commits conferidos com `git merge-base --is-ancestor`: `3f98d0e`, `642afb9` e `4d87abe` estão em `HEAD`.
