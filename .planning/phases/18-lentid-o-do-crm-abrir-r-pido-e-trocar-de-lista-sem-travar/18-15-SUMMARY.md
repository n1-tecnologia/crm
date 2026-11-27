---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 15
subsystem: web
tags: [store, ficha-da-tarefa, tarefa-por-id, atividade, estado-parcial, vitest, jsdom]

requires:
  - phase: 18-09
    provides: "GET /tarefas/:taskId -> { ok, revisao, sequencia, fatia } com a Atividade COMPLETA da Tarefa e das descendentes (404 uniforme)"
  - phase: 18-11
    provides: "o store fatiado (garantirTarefa, mesclarAvulsas, a re-hidratação recortada) e os hooks useGarantirTarefa(s)"
  - phase: 18-12
    provides: "a casca autenticada nasce em modo fatiado"
  - phase: 18-14
    provides: "o servidor falso de Tarefas para teste (servidor-de-tarefas-de-teste.tsx)"
provides:
  - "store.ts: carregarTarefaCompleta(id) e abrirTarefaCompleta(id) (tarefasCompletasAbertas), item `completa` na fila, relerCompletas na re-hidratação recortada"
  - "fatias.ts: tarefasDaFicha(confirmado, completas) e mesclarFatiaDaLista(..., completas) que não apaga a Atividade das completas"
  - "dados/tarefas/fatias.ts: useTarefaCompleta(taskId)"
  - "a ficha (página e popup), a gaveta da Conta e o diálogo de mover Tarefa pedindo só a Tarefa por id, com esqueleto e sem recusa falsa"
affects: [18-16, 18-17, 18-18, 18-20]

actuals:
  tokens: 7900
  tasks: 2
  commits: 5

tech-stack:
  added: []
  patterns:
    - "ficha por id: o hook registra a Tarefa como 'completa' no store (contagem por montagem, fora do estado) e pede GET /tarefas/:id SEMPRE, mesmo com a Tarefa já no estado, porque a fatia da Lista leva só a Atividade 'Status alterado'"
    - "o que a ficha aberta protege: a Tarefa, os ancestrais e as Subtarefas (tarefasDaFicha) não saem pelo teto; uma Tarefa de Lista descartada vira avulsa em vez de sumir"
    - "esqueleto só para Tarefa AUSENTE: a Tarefa que já está no estado abre na hora e a linha do tempo completa chega por cima"

key-files:
  created:
    - apps/web/src/dados/tarefas/tarefa-completa.test.tsx
  modified:
    - apps/web/src/dados/store.ts
    - apps/web/src/dados/fatias.ts
    - apps/web/src/dados/tarefas/fatias.ts
    - apps/web/src/dados/tarefas/servidor-de-tarefas-de-teste.tsx
    - apps/web/src/features/estrutura/tarefa-completa.tsx
    - apps/web/src/features/estrutura/financeiro/conta-drawer.tsx
    - apps/web/src/features/estrutura/move-task-dialog.tsx
    - apps/web/CONTEXT.md

key-decisions:
  - "Como a ficha obtém a Atividade completa (a suposição aberta do 18-08): useTarefaCompleta chama carregarTarefaCompleta, que pede GET /tarefas/:taskId pela fila e mescla por mesclarAvulsas (que troca a Atividade das Tarefas cuja Atividade a fatia traz). NÃO usa garantirTarefa, que devolve `pronta` sem rede para uma Tarefa já no estado. A rota de Atividade do 18-10 não foi usada: a fatia por id já traz a Atividade das descendentes também. A suposição segue com o dono confirmar: a Atividade de Tarefa só viaja com a Tarefa."
  - "Tarefa já no estado (Lista carregada): a ficha abre na hora, sem esqueleto, e a Atividade completa chega por cima. Durante uma fração de segundo a linha do tempo tem só 'Status alterado'. O plano diz 'enquanto a Tarefa não chega, esqueleto'; a Tarefa já chegou. O esqueleto vale só para Tarefa ausente (link direto, Notificação)."
  - "O teto de memória (D-18-03) não tira a ficha aberta: tarefasDaFicha protege a Tarefa, os ancestrais e todas as descendentes; uma Tarefa protegida de Lista descartada vira avulsa. Sem isso, abrir a ficha de uma Tarefa da Lista guardada mais antiga e navegar a faria sumir sob os pés."
  - "A releitura da ficha aberta (relerCompletas) roda depois da Lista aberta e das avulsas na re-hidratação recortada; um 404 de uma Tarefa que o estado tinha a tira do estado, e a ficha cai na tela de 'não encontrada'."
  - "No mover e na gaveta da Conta, useGarantirTarefa (como o plano manda), não useTarefaCompleta: ambos só abrem a partir de uma ficha ou de uma Lista já carregada, onde as Subtarefas já estão no estado; para a Tarefa AUSENTE, GET /tarefas/:id já traz as descendentes."

patterns-established:
  - "tela que mostra uma Tarefa por id inteira (com Atividade completa) -> useTarefaCompleta(id); só precisa da Tarefa para um gesto -> useGarantirTarefa(id)"

requirements-completed: [D-18-08, D-18-01]

duration: 20min
completed: 2026-11-27
plan_head_before: f7851435af7eafa26a2aa2bc3288ccfce348b72d
plan_head_after: 9a54e1150f33b0bd620166639e2b86e5539b63c2
commits: 5
status: complete

coverage:
  - id: D1
    description: "A ficha aberta com o store fatiado sem nenhuma Lista chama GET /tarefas/:id uma vez e nunca a Lista; mostra o esqueleto (aria-busy) até a resposta, nunca 'não encontrada' antes dela; depois traz a Tarefa, as Subtarefas e a Atividade completa (Tarefa criada e Status alterado)"
    requirement: "D-18-08"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/tarefa-completa.test.tsx#a ficha aberta por link carrega só a Tarefa, completa (D-18-08)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Com a Lista da Tarefa já carregada (só 'Status alterado' no store), montar a ficha também pede a Tarefa por id e a linha do tempo ganha as outras ações"
    requirement: "D-18-08"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/tarefa-completa.test.tsx#com a Lista dela já carregada (só `Status alterado` no store)…"
        status: pass
    human_judgment: false
  - id: D3
    description: "Com a ficha aberta, rehidratar() relê a Lista aberta e depois a Tarefa por id, e a Atividade completa não some na mescla da Lista; desmontar a ficha tira a Tarefa de 'completas' e a próxima mescla volta a só 'Status alterado'"
    requirement: "D-18-08"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/tarefa-completa.test.tsx#a ficha mantém a Tarefa completa enquanto está aberta (18-15)"
        status: pass
    human_judgment: false
  - id: D4
    description: "O teto de memória não tira a Tarefa da ficha aberta quando a Lista dela é descartada; tarefasDaFicha devolve a Tarefa, as descendentes e os ancestrais"
    requirement: "D-18-01"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/tarefa-completa.test.tsx#o teto de memória não tira a Tarefa da ficha aberta…; #tarefasDaFicha: o que o teto não tira (18-15)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Tarefa com 404 mostra a MESMA tela de 'não encontrada' no popup e na página (a oculta e a inexistente são iguais para a tela)"
    requirement: "D-18-08"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/tarefa-completa.test.tsx#Tarefa com 404: a MESMA tela de não encontrada, no popup e na página"
        status: pass
    human_judgment: false
  - id: D6
    description: "A gaveta da Conta e o mover Tarefa garantem a Tarefa antes do gesto: esqueleto/'Conferindo a Tarefa…' com 'Mover' desligado, sem recusa falsa; 404 só depois da resposta; as Listas de destino vêm da estrutura sem carregar Lista"
    requirement: "D-18-01"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/tarefa-completa.test.tsx#a gaveta da Conta e o mover Tarefa garantem a Tarefa antes do gesto (T-18-48)"
        status: pass
    human_judgment: false
  - id: D7
    description: "Abrir uma Tarefa por link de Notificação sem ter aberto a Lista dela custa UMA requisição de Tarefa, medida no navegador contra a api de verdade"
    verification: []
    human_judgment: true
    rationale: "Os testes usam servidor falso e contam chamadas do Transporte; a contagem em rede real é o human-check do fim da fase (18-20)."
---

# Phase 18 Plan 15: A Tarefa por id (ficha, gaveta da Conta e mover) Summary

**A ficha da Tarefa (página e popup), a gaveta da Conta e o diálogo de mover deixam de procurar a Tarefa no Espaço inteiro: a ficha pede `GET /tarefas/:taskId` (Tarefa, Subtarefas, ancestrais e Atividade completa) sem carregar a Lista, e o store a mantém completa enquanto ela está aberta, sem a mescla da Lista apagar a Atividade nem o teto tirar a Tarefa.**

## Performance

- **Duration:** 20 min
- **Completed:** 2026-11-27
- **Tasks:** 2 (a 1 é o traçador)
- **Files modified:** 9 (1 criado)

## Accomplishments

- `store.ts`: `carregarTarefaCompleta(id)` (item `completa` na mesma fila das gravações, pedidos repetidos esperam o mesmo) e `abrirTarefaCompleta(id)` (a contagem `tarefasCompletasAbertas`, fora do estado). A re-hidratação recortada relê cada ficha aberta depois da Lista aberta e das avulsas (`relerCompletas`); um 404 de uma Tarefa que o estado tinha a tira, e a ficha cai na tela de "não encontrada".
- `fatias.ts`: `mesclarFatiaDaLista` recebe as completas abertas e não purga a Atividade delas (a fatia da Lista só traz "Status alterado"); `tarefasDaFicha` devolve a Tarefa, os ancestrais e todas as descendentes, que o teto (`descartarExcedentes`) não tira (uma Tarefa protegida de Lista descartada vira avulsa).
- `useTarefaCompleta(taskId)` registra a Tarefa como completa ao montar, a solta ao desmontar e devolve `carregando | pronta | naoEncontrada | erro`; no modo inteiro responde `pronta` sem rede.
- `tarefa-completa.tsx`: o hook entra junto dos outros, antes do retorno antecipado. Sem Tarefa e `carregando`, `EsqueletoDeTela forma="registro"` (popup e página); `erro`, uma frase de falha de leitura; `naoEncontrada`, a tela de sempre.
- `conta-drawer.tsx` e `move-task-dialog.tsx`: `useGarantirTarefa` antes do retorno antecipado. A gaveta mostra o esqueleto e o botão de Status só habilita com a Tarefa `pronta`; o mover mostra "Conferindo a Tarefa…" com "Mover" desligado e as Listas de destino continuam as da estrutura.
- `apps/web/CONTEXT.md` ganhou o parágrafo da ficha por id.

## Task Commits

1. **Task 1 (traçador), RED:** `2fe57dc` (`test`) — `tarefa-completa.test.tsx` e `fatiaDaLista` no servidor falso; 7 dos 8 casos falham contra o código de antes (o de 404 passa: já era o comportamento)
2. **Task 1, GREEN:** `fb0f382` (`feat`) — store, `fatias.ts`, `useTarefaCompleta` e a ficha
3. **Task 2, RED:** `2a6654c` (`test`) — os 4 casos da gaveta e do mover, falhando contra o código de antes
4. **Task 2, GREEN:** `16b7dce` (`feat`) — gaveta da Conta e mover
5. **Docs:** `9a54e11` (`docs`) — `apps/web/CONTEXT.md`

**Plan metadata:** commit `docs(18-15)` seguinte a este arquivo (SUMMARY, STATE e ROADMAP).

**Tracer gate:** modo `end-of-phase`, sem `<human-check>` no traçador: a `<verify>` do traçador foi rodada de ponta a ponta (82 testes, `tsc --noEmit`, eslint) e passou; `⚡ Tracer verified end-to-end — expanding`.

## TDD Gate Compliance

RED e GREEN presentes nas duas Tasks (`test(18-15)` antes de `feat(18-15)`). Escrevi o código antes dos testes e produzi o RED depois: guardei os arquivos da implementação no scratchpad, devolvi-os ao HEAD com `git checkout -- <arquivo>`, rodei os testes (7 de 8 e 4 de 4 falharam nas asserções), commitei só o teste e restaurei a implementação. Prova de mutação adicional: tirar a guarda `!completas.has` da mescla derrubou 3 casos; tirar a proteção do teto derrubou o caso do teto; tirar `relerCompletas` derrubou o caso do `rehidratar()`. Sem registro para `gsd check tdd-red-evidence` (o `tdd_mode` do projeto é falso).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical functionality] O teto de memória tirava a Tarefa da ficha aberta**
- **Found during:** Task 1
- **Issue:** o plano pede que a Tarefa fique completa, mas `descartarExcedentes` (D-18-03) removia as Tarefas das Listas descartadas e as avulsas mais antigas: com a ficha aberta e a Lista dela guardada como a mais antiga, abrir outras Listas faria a Tarefa (e as Subtarefas e o caminho que a ficha lê) sumirem, e a ficha cairia em "não encontrada".
- **Fix:** `tarefasDaFicha` protege a Tarefa, os ancestrais e as descendentes de cada ficha aberta; no descarte de Lista elas viram avulsas, e o teto de avulsas as respeita.
- **Files modified:** apps/web/src/dados/fatias.ts, apps/web/src/dados/store.ts
- **Verification:** `tarefa-completa.test.tsx#o teto de memória não tira a Tarefa da ficha aberta…` (falha sem a proteção)
- **Commit:** fb0f382

**2. [Rule 3 - Blocking] O servidor falso de Tarefas não tinha `fatiaDaLista`**
- **Found during:** Task 1
- **Issue:** os casos "Lista já carregada" e "rehidratar relê a Lista aberta" precisam de `GET /listas/:id/tarefas`, que `servidor-de-tarefas-de-teste.tsx` (18-14, fora de `files_modified`) não respondia.
- **Fix:** acrescentei `fatiaDaLista` (e `transporte` na saída), pela mesma função do domínio que a api usa, registrando `lista:<id>` em `eventos`. Aditivo: os testes do 18-14 passam sem edição.
- **Files modified:** apps/web/src/dados/tarefas/servidor-de-tarefas-de-teste.tsx
- **Commit:** 2fe57dc

**3. [Rule 2 - Missing critical functionality] Estado de erro da ficha**
- **Found during:** Task 1
- **Issue:** o plano trata `carregando` e `naoEncontrada`; uma falha de rede (`erro`) sem Tarefa cairia em "Tarefa não encontrada", que mente (diz que ela pode ter sido eliminada).
- **Fix:** com `erro` e sem Tarefa, a ficha mostra "Não foi possível abrir a Tarefa. Confira a conexão e tente de novo." (a gaveta, equivalente).
- **Files modified:** apps/web/src/features/estrutura/tarefa-completa.tsx, apps/web/src/features/estrutura/financeiro/conta-drawer.tsx
- **Commit:** fb0f382, 16b7dce

### Divergências de interpretação do plano, sem ser desvio

- **Esqueleto só para Tarefa ausente.** Com a Tarefa já no estado (Lista carregada) a ficha abre na hora e a Atividade completa chega por cima, em vez de esqueleto até a resposta. Ver `key-decisions`.
- **Mover e gaveta com `useGarantirTarefa`, não `useTarefaCompleta`.** Por isso o mover não garante explicitamente "as filhas diretas": para uma Tarefa ausente a fatia por id já traz as descendentes, e para uma Tarefa presente as Subtarefas estão na mesma Lista carregada ou na ficha (que as mantém). Um caminho que abra o mover com uma avulsa vinda de `POST /tarefas/por-ids` (sem descendentes) hoje não existe: o mover só abre pela ficha e pela página da Lista.
- **Ordem RED/GREEN** reconstruída depois do código (ver "TDD Gate Compliance").

**Total deviations:** 3 auto-fixed (2 Rule 2, 1 Rule 3). **Impact:** nenhuma mudou o contrato do plano; fecham o teto que tirava a ficha, o servidor falso que não cobria a Lista e a mentira de "não encontrada" numa falha de rede.

## Issues Encountered

- Uma sequência de comandos de mutação que escrevi cometeu um `cd` dentro de uma função de shell e copiou `fatias.ts` e `store.ts` para `apps/web/` (arquivos soltos). Removi os dois, restaurei os originais do scratchpad e rodei os testes de novo antes de commitar; nada disso foi para o histórico.
- A suíte web inteira (162 arquivos, 1.797 testes), `tsc --noEmit`, eslint dos arquivos tocados, `verificar:tokens` e `npm run build -w @n1/web` passam.

## Verification

- Task 1: `tarefa-completa.test.tsx`, `tarefas/fatias.test.tsx`, `store-parcial.test.ts`, `fatias.test.ts` (82 testes) passam; `tsc --noEmit` e eslint limpos. Critérios: `useTarefaCompleta` em `tarefa-completa.tsx` = 2; `forma="registro"` = 1; `carregarTarefaCompleta` em `store.ts` = 4.
- Task 2: `tarefa-completa.test.tsx` (12 casos) e `src/features/estrutura/financeiro` (32 testes no total) passam; eslint limpo. Critério: `useGarantirTarefa` = 2 em `conta-drawer.tsx` e 2 em `move-task-dialog.tsx`.
- Regressão: `npx vitest run` em `apps/web` com `DATABASE_URL=` e `DATABASE_URL_MIGRACAO=`, sem Docker nem banco: 162 arquivos, 1.797 testes.
- Não medido: uma requisição de Tarefa por link de Notificação em rede real (D7, `<human-check>` do fim da fase, 18-20).

## Threat Model

T-18-47 mitigada: o servidor dá 404 uniforme (18-09) e a ficha cai na MESMA tela de "não encontrada" para a oculta e a inexistente (caso de 404 no popup e na página). T-18-48 mitigada: gaveta e mover só habilitam o gesto com a Tarefa pronta e não decidem antes da resposta (4 casos). T-18-SC: nenhum pacote novo.

## Threat Flags

Nenhum: o único pedido usado é `GET /tarefas/:taskId` (18-09, já provada), pelo mesmo `lerFatiaDaApi` do 18-11.

## Known Stubs

Nenhum.

## Next Phase Readiness

- **A suposição do 18-08 segue aberta para o dono:** a Atividade de Tarefa viaja só com a Tarefa (`GET /tarefas/:id`) e a fatia da Lista leva só "Status alterado". Se o dono decidir outra coisa, `useTarefaCompleta` é o único ponto da web a mudar (mais a mescla da Lista).
- Uma Tarefa de uma Lista que não está na estrutura (Lista arquivada ou na lixeira) aberta por link continua caindo em "não encontrada" (`effectiveListConfig` sem a Lista): é o comportamento do Degrau 1 (inativos fora da carga normal), fora deste plano.
- A releitura da ficha aberta custa uma requisição `GET /tarefas/:id` a cada re-hidratação recortada (a cada mudança de revisão, até 5 s): barato, mas entra na contagem do `<human-check>` do 18-20.

## Self-Check: PASSED

- Arquivo criado conferido com `[ -f ]`: `apps/web/src/dados/tarefas/tarefa-completa.test.tsx` existe.
- Commits conferidos com `git merge-base --is-ancestor`: `2fe57dc`, `fb0f382`, `2a6654c`, `16b7dce` e `9a54e11` estão em `HEAD`.
- `commits: 5` medido de `plan_head_before` até `plan_head_after`.
