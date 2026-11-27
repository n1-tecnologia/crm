---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 13
subsystem: web
tags: [contagens, swr, estado-parcial, estrutura, vitest, jsdom]

requires:
  - phase: 18-09
    provides: "GET /listas/contagens: { ok, revisao, contagens: { [listId]: { total, abertas, todas } } }, só das Listas que o Membro alcança"
  - phase: 18-11
    provides: "o store fatiado (fatias.modo, revisaoDoServidor) e contagensPorLista/ContagemDaLista no domínio"
  - phase: 18-12
    provides: "a casca autenticada nasce em modo fatiado: quem ainda lia state.tasks de várias Listas passou a ver só a estrutura"
provides:
  - "dados/tarefas/contagens.ts: useContagensDasListas(opcoes?) e useContagemDaLista(listId, opcoes?), com a opção pausado"
  - "store.ts: useRevisaoDoServidor()"
  - "a página do Espaço, a da Pasta, o Painel de Sprint, o diálogo de mover Lista e as configurações do contêiner sem nenhuma leitura de state.tasks"
affects: [18-14, 18-15, 18-16, 18-17, 18-18, 18-20]

actuals:
  tokens: 21000
  tasks: 2
  commits: 4

tech-stack:
  added: []
  patterns:
    - "contagem por Lista é lida do servidor com SWR de chave em tupla [caminho, revisaoDoServidor]: a revisão nova relê, não vai na query (a rota é .strict()) e keepPreviousData evita piscar"
    - "sem dado, sem número: a tela omite o rótulo (nunca um 0 inventado); o gesto que dependia da contagem fica desabilitado até ela chegar"
    - "modo inteiro devolve contagensPorLista(estado) em uma passada, sem rede, para os testes e a api de antes do corte"

key-files:
  created:
    - apps/web/src/dados/tarefas/contagens.ts
    - apps/web/src/dados/tarefas/contagens.test.tsx
    - apps/web/src/dados/tarefas/contagens-nas-telas.test.tsx
  modified:
    - apps/web/src/dados/store.ts
    - apps/web/src/app/(shell)/estrutura/espacos/[espaco]/page.tsx
    - apps/web/src/app/(shell)/estrutura/pastas/[pasta]/page.tsx
    - apps/web/src/features/estrutura/sprint-panel.tsx
    - apps/web/src/features/estrutura/mover-conteiner-dialog.tsx
    - apps/web/src/features/estrutura/container-settings.tsx

key-decisions:
  - "Os hooks devolvem direto o mapa por Lista (ou a contagem de uma Lista), não o objeto do SWR: a tela só precisa do número ou de undefined, e o modo inteiro não tem objeto de SWR. O plano falava em useContagensDasListas().data?.contagens."
  - "A opção pausado nos dois hooks: o diálogo de mover só precisa da contagem quando o que se move é uma Lista, e as configurações só quando o contêiner é uma Lista; sem ela, abrir as configurações de um Espaço pediria as contagens à toa."
  - "useRevisaoDoServidor entrou em store.ts (o plano não o listava em files_modified): era o único jeito de a chave do SWR ler a revisão sem expor o StoreShape."
  - "Enquanto a contagem não chega, o interruptor do modelo de Tarefa mostra 'Conferindo se a Lista tem Tarefas…' antes da frase de permissão: o dado que falta vem primeiro (T-18-43)."

requirements-completed: [D-18-06, D-18-01]

duration: 10min
completed: 2026-11-27
plan_head_before: aa2bf4fa88ee6088479eeee4ec5c939ce4a796ba
plan_head_after: 028aee82b7b078b5180a6eca15543c672837c67a
commits: 4
status: complete

coverage:
  - id: D1
    description: "useContagensDasListas em modo fatiado chama GET /listas/contagens com Bearer e sem a revisão na query, relê quando a revisão do servidor sobe, mantém o número anterior enquanto relê e não devolve nada antes da resposta; em modo inteiro não chama a rede e devolve a conta do domínio"
    requirement: "D-18-06"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/contagens.test.tsx#useContagensDasListas (D-18-06)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A página do Espaço mostra 'N abertas' com o abertas do servidor; antes da resposta, ou para a Lista que a resposta não traz, o rótulo não existe (nunca um 0 inventado)"
    requirement: "D-18-06"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/contagens.test.tsx#a página do Espaço com as contagens do servidor (D-18-06)"
        status: pass
    human_judgment: false
  - id: D3
    description: "A página da Pasta e o Painel de Sprint mostram o abertas do servidor, e fechar a sprint diz quantas Tarefas abertas vão para a próxima (sem a contagem: 'As Tarefas abertas')"
    requirement: "D-18-06"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/contagens-nas-telas.test.tsx#a página da Pasta e o Painel de Sprint (D-18-06)"
        status: pass
    human_judgment: false
  - id: D4
    description: "O diálogo de mover Lista conta as Tarefas por todas (0, 1 e N) e cai na frase genérica sem dado; mover Pasta não pede a contagem"
    requirement: "D-18-06"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/contagens-nas-telas.test.tsx#o diálogo de mover Lista (D-18-06)"
        status: pass
    human_judgment: false
  - id: D5
    description: "As configurações da Lista decidem 'já tem Tarefas' por todas > 0 (a lixeira conta) e, enquanto a contagem não chega, o interruptor do modelo fica desabilitado com 'Conferindo se a Lista tem Tarefas…'; as de um Espaço não pedem a contagem"
    requirement: "D-18-06"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/contagens-nas-telas.test.tsx#as configurações da Lista (D-18-06, T-18-43)"
        status: pass
    human_judgment: false
  - id: D6
    description: "Nenhum dos cinco leitores lê state.tasks e as telas não mudaram para quem usa o modo inteiro (os testes que já existiam passam sem edição)"
    requirement: "D-18-01"
    verification:
      - kind: command
        ref: "grep -c state.tasks nos cinco arquivos = 0; npx vitest run (web inteiro): 158 arquivos, 1765 testes"
        status: pass
    human_judgment: false
  - id: D7
    description: "O número que a Mary vê no navegador contra a api de verdade (a contagem do servidor igual à de hoje, relida ao criar uma Tarefa)"
    verification: []
    human_judgment: true
    rationale: "Os testes usam fetch falso e a contagem do domínio; a igualdade com a api real (18-09 prova a rota) e a releitura ao criar Tarefa no navegador ficam para o human-check do fim da fase."
---

# Phase 18 Plan 13: Contagens por Lista vindas do servidor Summary

**As páginas de Espaço e de Pasta, o Painel de Sprint, o diálogo de mover Lista e as configurações do contêiner passam a ler "N abertas", "quantas Tarefas mudam de lugar" e "a Lista já tem Tarefas?" de `GET /listas/contagens` (SWR de chave `["/listas/contagens", revisaoDoServidor]`), sem baixar Tarefa e sem nunca inventar um 0.**

## Performance

- **Duration:** 10 min
- **Started:** 2026-11-27T13:31Z (aprox.)
- **Completed:** 2026-11-27T13:41Z
- **Tasks:** 2 (a 1 é o traçador)
- **Files modified:** 9 (3 criados)

## Accomplishments

- `dados/tarefas/contagens.ts`: `useContagensDasListas` e `useContagemDaLista`. Em modo fatiado, SWR com a chave em tupla (a revisão fica fora da URL, porque a rota é `.strict()`), `keepPreviousData` e `valeRepetir`; em modo inteiro, `contagensPorLista(estado)` em uma passada, sem rede. A opção `pausado` não lê nada.
- Espaço e Pasta: o rótulo "N abertas" só existe quando a contagem chegou e traz a Lista; sem ela, a linha da Lista aparece inteira, sem número.
- Painel de Sprint: "· N aberta(s)" pela mesma contagem; o diálogo de fechar a sprint diz "As Tarefas abertas vão…" até o número chegar.
- Mover Lista: a frase usa `todas` (0, 1 e N, como hoje) e cai em "A Lista e as Tarefas dela mudam de lugar juntas." sem dado; `descricaoDe` recebe a contagem por parâmetro.
- Configurações da Lista: `temTarefas` é `todas > 0` (a lixeira conta, como antes) e o interruptor do modelo de Tarefa fica desabilitado com "Conferindo se a Lista tem Tarefas…" enquanto a contagem não chega (T-18-43).
- `useRevisaoDoServidor` em `store.ts`, para a chave do SWR.

## Task Commits

1. **Task 1 (traçador), RED:** `054ee4d` (`test`) — 6 casos de `contagens.test.tsx` contra o esqueleto dos hooks; falharam nas asserções
2. **Task 1, GREEN:** `2a47c5e` (`feat`) — hooks, `useRevisaoDoServidor` e a página do Espaço
3. **Task 2, RED:** `c44844d` (`test`) — `contagens-nas-telas.test.tsx`, 8 casos
4. **Task 2, GREEN:** `028aee8` (`feat`) — Pasta, Sprint, mover Lista e configurações; a opção `pausado`

**Tracer gate:** a `<verify>` do traçador (vitest, `tsc --noEmit`, eslint) foi rodada de novo de ponta a ponta antes do commit do GREEN e passou; modo `end-of-phase`, sem `<human-check>` no traçador, então sem checkpoint, e a expansão seguiu.

## TDD Gate Compliance

RED e GREEN presentes nas duas Tasks (`test(18-13)` antes de `feat(18-13)`). Task 1: o RED rodou contra o esqueleto dos hooks e os 6 casos falharam nas asserções. Task 2: escrevi primeiro o código e depois o teste, então a prova de RED foi feita revertendo os cinco arquivos de produção ao HEAD (`git checkout -- <arquivos>`, sem tocar no resto) e rodando o teste: 6 dos 8 casos falharam (os 2 que passaram são os negativos, "mover Pasta não pede a contagem" e "as configurações do Espaço não pedem a contagem", que valem no código antigo), e o patch foi reaplicado. O commit `c44844d` contém só o teste, na ordem do ciclo. Sem registro para `gsd check tdd-red-evidence` (o `tdd_mode` do projeto não foi exigido).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `useRevisaoDoServidor` não existia e `store.ts` não estava na lista de arquivos**
- **Found during:** Task 1
- **Issue:** o plano manda a chave do SWR levar `revisaoDoServidor`, mas o store só expunha `useData`, `useFatiasCarregadas` e outros; `useStore` é interno.
- **Fix:** hook de uma linha em `store.ts`, ao lado dos outros.
- **Files modified:** apps/web/src/dados/store.ts
- **Commit:** 2a47c5e

**2. [Rule 2 - Missing critical functionality] A opção `pausado` nos dois hooks**
- **Found during:** Task 2
- **Issue:** `ContainerSettings` serve Espaço, Pasta e Lista e o diálogo de mover serve Pasta e Lista; sem a opção, abrir a configuração de um Espaço dispararia `GET /listas/contagens` sem que a tela usasse o resultado.
- **Fix:** `useContagensDasListas(opcoes)` e `useContagemDaLista(id, opcoes)` com `pausado`, usada onde o contêiner não é uma Lista.
- **Files modified:** apps/web/src/dados/tarefas/contagens.ts, container-settings.tsx, mover-conteiner-dialog.tsx
- **Commit:** 028aee8

### Divergências menores, sem ser desvio

- O plano escreve `useContagensDasListas().data?.contagens[l.id]?.abertas`; os hooks devolvem o mapa direto (`contagens?.[l.id]?.abertas`). O comportamento do `<behavior>` é o mesmo.
- Arquivo de teste a mais: `contagens-nas-telas.test.tsx` (as quatro telas da Task 2 precisavam de um store fatiado e de `fetch` falso, e juntá-las ao `contagens.test.tsx` o deixaria com dois mundos de mock). A `<verify>` da Task 2 roda só `contagens.test.tsx` e `src/features/estrutura`, que não o pegam; rodei também `src/dados/tarefas`.

**Total deviations:** 2 auto-fixed (1 Rule 3, 1 Rule 2). **Impact:** nenhuma mudou o contrato; as duas fecham pontas que o plano deixou soltas.

## Issues Encountered

- O `fetch` de `chamarCrm` só sai depois de `await getSession()`: um teste que soltava a resposta logo depois do `render` síncrono soltava antes de o `fetch` existir. O auxiliar `segurarContagens` espera `fetchMock` ser chamado antes de responder.
- Nenhuma das falhas conhecidas do repositório apareceu: `vitest` da web inteira (158 arquivos, 1765 testes), `tsc --noEmit`, eslint dos arquivos tocados e `verificar:tokens` limpos.

## Verification

- Task 1: `contagens.test.tsx` (6 casos) e `pagina-do-espaco.test.tsx` passam; `tsc --noEmit` e eslint limpos; `useContagensDasListas` na página do Espaço = 2; `state.tasks` = 0.
- Task 2: `contagens.test.tsx`, `contagens-nas-telas.test.tsx` e `src/features/estrutura` (39 arquivos, 341 testes) passam; `state.tasks` = 0 nos quatro arquivos; "Conferindo se a Lista tem Tarefas" = 1 em `container-settings.tsx`.
- Regressão: `npx vitest run` em `apps/web` com `DATABASE_URL=` e `DATABASE_URL_MIGRACAO=`; sem Docker nem banco.

## Threat Model

T-18-42 (contagem de Lista oculta): a tela não calcula acesso, só mostra o que a rota devolve; a Lista que a resposta não traz fica sem número. T-18-43 (gesto liberado sem dado): o interruptor do modelo fica desabilitado até a contagem chegar, caso coberto por teste. T-18-SC: nenhum pacote novo.

## Threat Flags

Nenhum: a única superfície é a rota que o 18-09 já provou, pedida com o mesmo `chamarCrm` das outras rotas REST (Bearer só no cabeçalho, para `NEXT_PUBLIC_API_URL`).

## Known Stubs

Nenhum.

## Next Phase Readiness

Duas telas desta família ainda dependem de `state.tasks` por dentro do domínio, fora do escopo deste plano (que só trocou o que a tela lia); quem escrever os planos seguintes deve saber:

- **Mapear Status ao mover uma Lista de Espaço.** `consequenciasDeMover` (`packages/dominio/src/operations/structure.ts`, ~l. 961) conta os Status em uso por `state.tasks.filter(t => t.listId === ...)`. No store fatiado, a Lista que se move só tem Tarefas se estiver carregada; "Novo · N Tarefas" e a exigência de mapear cada Status em uso podem sair incompletas. O servidor refaz a conta e recusa, mas a tela não avisa antes. Vale o 18-14 em diante cobrir isso (carregar a Lista antes de abrir o diálogo, ou uma rota de contagem por Status).
- **Fechar sprint.** `closeSprint` roda sobre a cópia local; com a sprint não carregada ela move 0 Tarefas localmente e o servidor move as de verdade. O diálogo agora conta certo ("N Tarefa(s) aberta(s)"), mas o Toast de sucesso usa o `moved` da cópia local.

Não medido: a igualdade do número com a api real e a releitura ao criar uma Tarefa, no navegador (D7, `<human-check>` do fim da fase).

Pronto para o 18-14.

## Self-Check: PASSED

- Arquivos criados conferidos com `[ -f ]`: `contagens.ts`, `contagens.test.tsx` e `contagens-nas-telas.test.tsx` existem.
- Commits conferidos com `git merge-base --is-ancestor`: `054ee4d`, `2a47c5e`, `c44844d` e `028aee8` estão em `HEAD`.
