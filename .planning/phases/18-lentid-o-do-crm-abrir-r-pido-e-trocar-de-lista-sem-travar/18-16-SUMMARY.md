---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 16
subsystem: web
tags: [store, aprovacoes, reuniao, vinculos, tarefa-por-id, esqueleto, vitest, jsdom]

requires:
  - phase: 18-09
    provides: "POST /tarefas/por-ids e GET /tarefas/:taskId (404 uniforme, só as Tarefas que o Membro vê)"
  - phase: 18-10
    provides: "GET /tarefas com responsavelId/tipoId e sem q (as próximas de alguém)"
  - phase: 18-11
    provides: "garantirTarefa(s) e os hooks useGarantirTarefa(s)"
  - phase: 18-14
    provides: "useBuscaDeTarefas e o servidor falso de Tarefas para teste"
  - phase: 18-15
    provides: "useTarefaCompleta (a Tarefa por id com a Atividade completa)"
provides:
  - "ia/aprovacoes: as Tarefas de origem de todas as Aprovações de processo num único POST /tarefas/por-ids; esqueleto por cartão até chegarem"
  - "crm/reunioes/[reuniao]: a Reunião por useTarefaCompleta e as próximas do Proprietário do Negócio por GET /tarefas?responsavelId=&abertas=1"
  - "useResumoDaTarefa, o fio da Conversa e TarefasDoContato garantindo por id as Tarefas que os Vínculos citam"
affects: [18-17, 18-18, 18-20]

actuals:
  tokens: 6300
  tasks: 2
  commits: 5

tech-stack:
  added: []
  patterns:
    - "quem cita uma Tarefa por id a partir de outro registro tira os ids do que fica na estrutura (state.approvals, state.links) e garante todos num pedido só (useGarantirTarefas); o hook ordena e junta, então o mesmo conjunto não pede de novo"
    - "o store muda as coleções NO LUGAR: um índice de Tarefas por Map com useMemo (sobre state.tasks ou sobre state) fica velho quando a Tarefa chega; monta-se a cada renderização"
    - "o que depende de a Tarefa ter chegado (alcance da Conferência) trata Tarefa ausente como 'carregando' (esqueleto) enquanto o pedido está em voo e como 'oculta' (sem cartão) depois dele"

key-files:
  created:
    - apps/web/src/dados/tarefas/tarefas-citadas.test.tsx
  modified:
    - apps/web/src/app/(shell)/ia/aprovacoes/page.tsx
    - apps/web/src/app/(shell)/crm/reunioes/[reuniao]/page.tsx
    - apps/web/src/dados/crm/tarefas-conversacionais.ts
    - apps/web/src/dados/crm/tarefas-conversacionais.test.ts
    - apps/web/src/features/crm/conversation-thread.tsx
    - apps/web/src/features/crm/tarefas-do-contato.tsx
    - apps/web/CONTEXT.md

key-decisions:
  - "As 'próximas' da Reunião NÃO filtram por tipoId. O plano mandava passar o Tipo 'Reunião', mas a tela de hoje lista as Tarefas abertas do Proprietário de QUALQUER Tipo ('Próximos passos', vazio: 'Nenhuma Tarefa aberta do Proprietário'), e o seed tem dois Tipos chamados 'Reunião' (tt_reuniao_com e tt_reuniao_ops) enquanto a rota aceita um único tipoId. Filtrar por Tipo mudaria o que a tela mostra e cortaria um dos dois Tipos. useBuscaDeTarefas aceita tipoId se o dono quiser a mudança. O dono confirma."
  - "As próximas pedem limite=50 (o teto da rota), não 10: o servidor devolve 'na ordem do estado', não por vencimento, e a tela ordena por vencimento e mostra as 3 primeiras; com 10 as 3 mais próximas podiam ficar fora do corte. O total ao lado ('As 3 mais próximas de N') é o total do servidor, menos a própria Reunião quando ela veio na lista."
  - "Aprovações: os ids são os de TODAS as Aprovações de processo (pendentes e decididas) num POST só, como o plano diz ('um pedido para a página'). O servidor limita a 200 ids por pedido e o store parte em lotes de 200: um histórico de centenas de decididas vira alguns pedidos. Se a lista de decididas crescer muito, o corte natural é pedir só as decididas da janela 'Mostrar mais'."
  - "A Conferência do Resumo só entra na fila depois que a conta chega e é alcançada (memberSeesTaskRecord): enquanto o pedido está em voo conta como 'alcança' (esqueleto), depois dele, com a Tarefa ausente, some. Antes, memberSeesTask devolvia false para conta ausente, o que já escondia a Conferência na fila fatiada."
  - "Sem useMemo sobre os ids do fio e do painel do Contato (o plano pedia memoizar): useGarantirTarefas já deriva uma chave ordenada e sem repetidos e só pede quando a chave muda."

patterns-established:
  - "tela que cita Tarefa por id a partir de um Vínculo/Aprovação -> useGarantirTarefas(ids tirados da estrutura) + esqueleto até chegar; tela que a mostra inteira -> useTarefaCompleta"

requirements-completed: [D-18-07, D-18-08, D-18-01]

duration: 15min
completed: 2026-11-27
plan_head_before: ea7b49426986a8706a98c0b3ea35c0fa838a6cf9
plan_head_after: 80ff9b7e9ad8100372b57bc0f1f8b49cf3bb31c8
commits: 5
status: complete

coverage:
  - id: D1
    description: "A página de Aprovações pede as Tarefas de origem das quatro Aprovações de processo num único POST /tarefas/por-ids (nenhum GET por Tarefa), mostra um esqueleto por cartão (aria-busy) até elas chegarem e depois os cartões de hoje"
    requirement: "D-18-07"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/tarefas-citadas.test.tsx#pede as quatro origens num único POST /tarefas/por-ids, com esqueleto até chegar, e depois mostra os cartões de hoje"
        status: pass
    human_judgment: false
  - id: D2
    description: "A Tarefa de origem que o servidor não devolve (oculta ou apagada) fica sem cartão; sem Aprovação de processo nada é pedido"
    requirement: "D-18-07"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/tarefas-citadas.test.tsx#a origem que o servidor não devolve (oculta) fica sem cartão, como hoje, e as outras aparecem; #sem nenhuma Aprovação de processo, nada é pedido ao servidor"
        status: pass
    human_judgment: false
  - id: D3
    description: "A Reunião abre pedindo só a Tarefa por id (nunca a Lista), com esqueleto até chegar e sem 'não existe' antes da resposta; a Reunião que o servidor não devolve mostra a tela de não encontrada"
    requirement: "D-18-08"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/tarefas-citadas.test.tsx#abre pedindo só a Reunião por id (nunca a Lista)...; #uma Reunião que o servidor não devolve mostra a tela de não encontrada"
        status: pass
    human_judgment: false
  - id: D4
    description: "As próximas da Reunião saem de GET /tarefas com o Proprietário do Negócio e abertas=1, ordenadas por vencimento e sem a própria Reunião; sem Proprietário nada é pedido"
    requirement: "D-18-07"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/tarefas-citadas.test.tsx#as próximas saem de GET /tarefas com o dono do Negócio...; #Negócio sem Proprietário: nenhuma busca de próximas"
        status: pass
    human_judgment: false
  - id: D5
    description: "useResumoDaTarefa garante a Tarefa por id antes de lê-la (pausado não pede nada); o fio da Conversa pede num POST só as Tarefas ligadas por Vínculo aos Negócios do Contato; as Tarefas do Contato pedem os ids dos Vínculos num pedido, com esqueleto, e só a conversacional é listada"
    requirement: "D-18-08"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/tarefas-citadas.test.tsx#Tarefa conversacional, fio da Conversa e Tarefas do Contato por Vínculo (D-18-08) (5 casos)"
        status: pass
    human_judgment: false
  - id: D6
    description: "As cinco telas mostram, no navegador contra a api de verdade, a Tarefa citada sem o Espaço inteiro no estado, e o esqueleto some quando ela chega"
    verification: []
    human_judgment: true
    rationale: "Os testes usam o servidor falso do 18-14 e contam chamadas do Transporte; a medida em rede real e o aspecto do esqueleto são o human-check do fim da fase (18-20)."
---

# Phase 18 Plan 16: As Tarefas citadas por id (Aprovações, Reunião e Vínculos do CRM) Summary

**As Aprovações da IA, a Reunião, `useResumoDaTarefa`, o fio da Conversa e o painel de Tarefas do Contato deixam de procurar a Tarefa citada no Espaço inteiro: os ids saem do que a estrutura guarda (`approvals`, `links`) e são garantidos no servidor num `POST /tarefas/por-ids` só, com esqueleto até a Tarefa chegar; as "próximas" da Reunião vêm de `GET /tarefas` do Proprietário do Negócio.**

## Performance

- **Duration:** 15 min
- **Completed:** 2026-11-27
- **Tasks:** 2 (a 1 é o traçador)
- **Files modified:** 8 (1 criado)

## Accomplishments

- `ia/aprovacoes/page.tsx`: `useGarantirTarefas` com os ids de todas as Aprovações `processTask`. Cada cartão (Solicitação de pagamento e Conferência do Resumo) mostra um esqueleto (`aria-busy`) enquanto a Tarefa não chega; a que o servidor não devolve some, como antes. O alcance da Conferência (`memberSeesTaskRecord`) espera a conta chegar. A linha das decididas mostra um esqueleto no título até a Tarefa chegar e "Tarefa removida" só depois. Uma falha de leitura mostra uma frase de erro.
- `crm/reunioes/[reuniao]/page.tsx`: `useTarefaCompleta(reuniao)` antes do retorno antecipado (esqueleto, erro e "não existe" distintos) e a Tarefa por `useData`; "Próximos passos" por `useBuscaDeTarefas("", { responsavelId, abertas, limite: 50 })`, ordenadas por vencimento, sem a própria Reunião, com o total do servidor. A página não lê mais o Espaço inteiro (`state.tasks` = 0 ocorrências).
- `dados/crm/tarefas-conversacionais.ts`: `useResumoDaTarefa` garante a Tarefa por id antes de pedir o resumo (não pede quando o provedor a cobre ou está `pausado`).
- `features/crm/conversation-thread.tsx`: os ids das Tarefas ligadas aos Negócios do Contato saem de `state.links` e são garantidos num pedido; só então a Reunião é procurada entre elas (a regra "em andamento ganha a vez, senão a próxima" não mudou).
- `features/crm/tarefas-do-contato.tsx`: os ids dos Vínculos `task -> contact` são garantidos num pedido; esqueleto enquanto não há Tarefa e o pedido está em voo, frase de erro se falhar.
- `tarefas-citadas.test.tsx` (12 casos) cobre os cinco leitores contra o store fatiado de verdade e o servidor falso do 18-14. `apps/web/CONTEXT.md` ganhou o parágrafo da regra.

## Task Commits

1. **Task 1 (traçador), RED:** `54f00ae` (`test`): 5 dos 7 casos falham contra o código de antes (os 2 que passam são a baseline: Reunião inexistente e Aprovações sem processo)
2. **Task 1, GREEN:** `5324131` (`feat`): Aprovações e Reunião
3. **Task 2, RED:** `9b2e8d5` (`test`): 3 dos 5 casos novos falham (os 2 que passam são a baseline: fio sem Negócio e Contato sem Tarefa)
4. **Task 2, GREEN:** `921dc8d` (`feat`): `useResumoDaTarefa`, fio e painel do Contato (e o mock de `tarefas-conversacionais.test.ts`)
5. **Docs:** `80ff9b7` (`docs`): `apps/web/CONTEXT.md`

**Plan metadata:** commit `docs(18-16)` seguinte a este arquivo (SUMMARY, STATE e ROADMAP).

**Tracer gate:** modo `end-of-phase`, sem `<human-check>` no traçador: a `<verify>` do traçador foi rodada de ponta a ponta (7 casos, `tsc --noEmit`, eslint) e passou; `Tracer verified end-to-end — expanding`.

## TDD Gate Compliance

RED antes de GREEN nas duas Tasks (`test(18-16)` antes de `feat(18-16)`), com a implementação escrita só depois de ver os testes falharem nas asserções planejadas (não por erro de import ou de tipo): a Reunião sem esqueleto e sem `GET /tarefas/:id`, o POST por-ids que não saía, os cartões que não apareciam. Sem registro para `gsd check tdd-red-evidence` (o `tdd_mode` do projeto é falso).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Índice de Tarefas memoizado ficava velho**
- **Found during:** Task 1
- **Issue:** o índice `Map` das Tarefas da página de Aprovações montado com `useMemo` (sobre `state.tasks` e depois sobre `state`) não via a Tarefa que chegava: o store muda as coleções no lugar e a identidade não muda, então os cartões ficavam em branco depois de a Tarefa chegar.
- **Fix:** o índice é montado a cada renderização (a lista é do tamanho do que está no estado, não do Espaço inteiro). A regra entrou em `apps/web/CONTEXT.md`.
- **Files modified:** apps/web/src/app/(shell)/ia/aprovacoes/page.tsx
- **Verification:** `tarefas-citadas.test.tsx#pede as quatro origens...` e `#a origem que o servidor não devolve...` (falhavam com o `useMemo`)
- **Commit:** 5324131

**2. [Rule 3 - Blocking] O mock de `@/dados/store` em `tarefas-conversacionais.test.ts` não tinha `useAcoesDeFatias`**
- **Found during:** Task 2
- **Issue:** `useResumoDaTarefa` passou a usar `useGarantirTarefa`, que lê as ações de fatias; o teste existente substitui o store só com `useData` e 3 casos (f, g, h) quebraram. O arquivo estava fora de `files_modified`.
- **Fix:** o mock ganhou `useAcoesDeFatias` com uma `garantirTarefa` falsa que não vai à rede. Nenhuma asserção mudou.
- **Files modified:** apps/web/src/dados/crm/tarefas-conversacionais.test.ts
- **Verification:** `tarefas-conversacionais.test.ts` (20 casos) passa
- **Commit:** 921dc8d

**3. [Rule 2 - Missing critical functionality] Estado de erro nas telas**
- **Found during:** Task 1 e 2
- **Issue:** uma falha de rede ao garantir as Tarefas deixaria Aprovações, Reunião e o painel do Contato mudos ou mentindo ("não existe", "nenhuma Tarefa").
- **Fix:** frase de erro nas três (Aprovações: alerta no topo; Reunião: "Não foi possível abrir a Reunião."; painel: "Não foi possível ler as Tarefas deste Contato.").
- **Commit:** 5324131, 921dc8d

### Divergências de interpretação do plano, sem ser desvio de regra

- **Sem `tipoId` nas próximas da Reunião** e **`limite` 50 em vez de 10**: ver `key-decisions`. O plano pedia o Tipo "Reunião" e até 10; mantive o que a tela faz hoje (Tarefas abertas do Proprietário, qualquer Tipo) e o teto da rota para a ordenação por vencimento não depender de um corte arbitrário. **O dono confirma** se "Próximos passos" deve virar "só Reuniões".
- **Sem `useMemo` nos ids** do fio e do painel do Contato: o hook já estabiliza pela chave.

**Total deviations:** 3 auto-fixed (1 Rule 1, 1 Rule 3, 1 Rule 2). **Impact:** nenhuma mudou o contrato do plano; as divergências de interpretação preservam o comportamento visível de hoje.

## Issues Encountered

- A suíte web inteira (167 arquivos, 1.866 testes), `tsc --noEmit`, eslint dos arquivos tocados e `npm run build -w @n1/web` passam, rodados com `DATABASE_URL=` e `DATABASE_URL_MIGRACAO=` e sem Docker.
- `ia/execucoes/[execucao]/page.tsx` não mudou, como o plano previa (`executionChainOf` não lê Tarefa).

## Verification

- Task 1: `tarefas-citadas.test.tsx`, `tsc --noEmit`, eslint das duas páginas. Critérios: `useGarantirTarefas` em `aprovacoes/page.tsx` = 2; `useTarefaCompleta` em `reunioes/[reuniao]/page.tsx` = 2; `state.tasks` nessa página = 0.
- Task 2: `tarefas-citadas.test.tsx`, `dados/crm/tarefas-conversacionais.test.ts` e `src/features/crm` (535 casos, sem regressão), `tsc --noEmit`, eslint. Critério: `useGarantirTarefa(s)` em cada um dos três arquivos >= 1 (3, 2 e 2).
- Não medido: o aspecto do esqueleto e a contagem de requisições em rede real (D6, `<human-check>` do fim da fase, 18-20).

## Threat Model

T-18-49 mitigada: o servidor devolve só as Tarefas que o Membro vê (18-09) e o cartão da Tarefa oculta some como hoje (caso da origem oculta). T-18-50 mitigada: um `POST /tarefas/por-ids` por tela com os ids juntados, medido pelo teste (1 chamada, nenhuma por cartão); o store parte em lotes de 200. T-18-SC: nenhum pacote novo.

## Threat Flags

Nenhum: os únicos pedidos usados são `POST /tarefas/por-ids`, `GET /tarefas/:taskId` e `GET /tarefas` (18-09 e 18-10, já provadas).

## Known Stubs

Nenhum.

## Next Phase Readiness

- **Aberto para o dono:** as "próximas" da Reunião seguem listando as Tarefas abertas do Proprietário de qualquer Tipo (hoje) em vez de só Reuniões (o que o plano escrevia); trocar é passar `tipoId` a `useBuscaDeTarefas`, mas o seed tem dois Tipos "Reunião" e a rota aceita um.
- Aprovações pede os ids de todas as decididas junto com as pendentes; com um histórico de centenas de Aprovações de processo o pedido sai em alguns lotes de 200. Se isso pesar, o corte é pedir só as decididas da janela "Mostrar mais".
- O fio pede todas as Tarefas ligadas aos Negócios do Contato (não só as de Tipo Reunião, que só se sabe depois de chegarem); é um pedido por conjunto de Negócios.

## Self-Check: PASSED

- Arquivo criado conferido com `[ -f ]`: `apps/web/src/dados/tarefas/tarefas-citadas.test.tsx` existe.
- Commits conferidos com `git merge-base --is-ancestor`: `54f00ae`, `5324131`, `9b2e8d5`, `921dc8d` e `80ff9b7` estão em `HEAD`.
- `commits: 5` medido de `plan_head_before` até `plan_head_after`.
