---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 19
subsystem: web
tags: [tabela, teto-de-linhas, mostrar-mais, contas-a-pagar, desempenho, vitest, jsdom]

requires:
  - phase: 18-12
    provides: "a casca autenticada nasce fatiada: o store só traz a estrutura e as Listas abertas"
provides:
  - "features/estrutura/linhas-por-vez.ts: LINHAS_POR_VEZ = 200 e useLinhasPorVez(total, chave)"
  - "features/estrutura/linhas-do-grupo.tsx: LinhasDoGrupo, um estado de teto por grupo dentro do tbody, com a faixa \"Mostrar mais (N restantes)\""
  - "FinanceTable (Contas a pagar e a receber) e TabelaDeTarefas desenham até 200 linhas por grupo; contagem, subtotal, \"todas do grupo\" e seleção em lote seguem sobre todas as filtradas"
affects: [18-20]

actuals:
  tokens: 4480
  tasks: 3
  commits: 3

tech-stack:
  added: []
  patterns:
    - "hook de teto por grupo via componente de render-prop (LinhasDoGrupo): um hook não cabe dentro do map de grupos, e o componente dá um estado por grupo sem reescrever o desenho das linhas"
    - "estado do teto guarda a chave a que pertence: trocar a chave volta a 200 na leitura, sem efeito"

key-files:
  created:
    - apps/web/src/features/estrutura/linhas-por-vez.ts
    - apps/web/src/features/estrutura/linhas-do-grupo.tsx
    - apps/web/src/features/estrutura/linhas-por-vez.test.tsx
  modified:
    - apps/web/src/features/estrutura/financeiro/contas-view.tsx
    - apps/web/src/features/estrutura/tabela-de-tarefas.tsx
    - apps/web/CONTEXT.md

key-decisions:
  - "OQ-1 (D-18-12), decidido pelo DONO em 2026-11-27 (pelo orquestrador, opção \"teto\"): desenhar no máximo 200 linhas por grupo com \"Mostrar mais\". Não existia perfil do Chrome (o dono adiou a publicação do Degrau 1 no 18-07 e decidiu publicar tudo uma vez no fim), então a escolha se apoia na recomendação do próprio plano para o caso sem medida; o 18-20 mede e, se o clique em Contas a pagar ainda passar de 1 s por causa do desenho, volta como plano de lacuna. Nenhum arquivo de apps/web/src mudou antes da resposta."
  - "Nenhuma biblioteca de janela/virtualização entrou (T-18-SC): a opção \"virtualizar\" não foi escolhida"
  - "O teto mora num componente (LinhasDoGrupo) e não num hook chamado direto na tabela, porque os grupos saem de um map e hook não pode ser chamado ali"

patterns-established:
  - "Tabela grande: as linhas do grupo passam por LinhasDoGrupo; só o desenho corta, tudo que conta ou seleciona usa a lista inteira"

requirements-completed: [D-18-12, D-18-01]

duration: 12min
completed: 2026-11-27
plan_head_before: 650574aa886cb80e61006926e5a4f30ab3a3feb9
plan_head_after: 66b509974c522d92d49215c0a252ab18012dee9c
commits: 3
status: complete

coverage:
  - id: D1
    description: "A decisão do OQ-1 está registrada: o dono escolheu o teto de 200 linhas por grupo em 2026-11-27, sem perfil do Chrome, e nenhum arquivo de apps/web/src mudou antes da resposta"
    requirement: "D-18-12"
    verification: []
    human_judgment: true
    rationale: "É uma decisão do dono, não um comportamento que um teste afirme; o ganho real de tempo só o 18-20 mede no navegador."
  - id: D2
    description: "useLinhasPorVez: LINHAS_POR_VEZ vale 200; visiveis = min(total, 200 × partes); mostrarMais soma 200 e no fim não passa do total; mudar a chave volta a 200"
    requirement: "D-18-12"
    verification:
      - kind: unit
        ref: "apps/web/src/features/estrutura/linhas-por-vez.test.tsx#useLinhasPorVez"
        status: pass
    human_judgment: false
  - id: D3
    description: "FinanceTable com 2.900 Contas num grupo desenha 200 linhas e \"Mostrar mais (2700 restantes)\"; um clique desenha 400; o contador do grupo segue 2900; filtrar para 50 desenha 50 sem botão; \"todas do grupo\" entrega as 2.900 ids"
    requirement: "D-18-12"
    verification:
      - kind: unit
        ref: "apps/web/src/features/estrutura/linhas-por-vez.test.tsx#FinanceTable — Contas a pagar desenha por partes"
        status: pass
    human_judgment: false
  - id: D4
    description: "TabelaDeTarefas com 1.700 Tarefas num grupo desenha 200 e \"Mostrar mais (1500 restantes)\"; \"todas do grupo\" segue marcando as 1.700; até 200 Tarefas desenham tudo sem botão"
    requirement: "D-18-12"
    verification:
      - kind: unit
        ref: "apps/web/src/features/estrutura/linhas-por-vez.test.tsx#TabelaDeTarefas — o mesmo teto"
        status: pass
    human_judgment: false
  - id: D5
    description: "Contas a pagar deixa de ser lenta ao abrir (clique em menos de 1 s com ~2,9 mil linhas)"
    requirement: "D-18-12"
    verification: []
    human_judgment: true
    rationale: "Tempo de desenho no Chrome real; o jsdom não mede Rendering/Painting. É a medida do portão 18-20."
---

# Phase 18 Plan 19: O teto de linhas das tabelas grandes Summary

**As tabelas de Contas a pagar (`FinanceTable`) e de Tarefas (`TabelaDeTarefas`) desenham no máximo 200 linhas por grupo, com "Mostrar mais (N restantes)"; a contagem, o subtotal e a seleção em lote continuam sobre tudo.**

## A decisão (Task 1, checkpoint:decision)

- **Pergunta (OQ-1):** desenhar todas as ~2,9 mil linhas de Contas a pagar ou cortar o desenho em 200 por grupo.
- **Escolha:** `teto` (200 linhas por grupo com "Mostrar mais").
- **Quem e quando:** o dono, em 2026-11-27, respondendo pelo orquestrador.
- **A medida que a apoiou:** nenhuma. Não existia perfil do Chrome (Scripting / Rendering / Painting do clique), porque o dono adiou a publicação do Degrau 1 no 18-07 e decidiu publicar tudo uma vez no fim da fase. A escolha segue a recomendação do próprio plano para o caso sem medida (aplicar o teto e medir no 18-20). Se o clique ainda passar de 1 s por causa do desenho, o 18-20 devolve isso como plano de lacuna. Desfazer o teto é subir a constante `LINHAS_POR_VEZ`.
- Nenhum arquivo de `apps/web/src` mudou antes da resposta.

## Accomplishments

- `linhas-por-vez.ts`: `LINHAS_POR_VEZ = 200` e `useLinhasPorVez(total, chave)` devolvendo `{ visiveis, restantes, mostrarMais }`; o estado guarda a chave, então trocá-la volta a 200 sem efeito.
- `linhas-do-grupo.tsx`: `LinhasDoGrupo`, um componente de render-prop que vai dentro do `<tbody>` do grupo, entrega só o pedaço visível às linhas e põe a faixa "Mostrar mais (N restantes)" (botão `btn btn-sm`) quando sobra.
- `FinanceTable` e `TabelaDeTarefas` passam as linhas de cada grupo por `LinhasDoGrupo` (chave = o grupo). A contagem da faixa do grupo, o subtotal, `todos`, "todas do grupo" e a seleção da página usam `itens` inteiro: só o desenho corta (T-18-56).
- `apps/web/CONTEXT.md` registra o teto, a decisão do dono e o que ele não cobre.

## Task Commits

1. **Task 1** (checkpoint:decision): respondida pelo dono, sem commit de código.
2. **Task 2 RED:** `5136121` test(18-19): teto de 200 linhas por grupo na tabela de Contas a pagar.
3. **Task 2 GREEN:** `b2f8387` feat(18-19): Contas a pagar desenha 200 linhas por grupo com "Mostrar mais".
4. **Task 3:** `66b5099` feat(18-19): TabelaDeTarefas desenha 200 linhas por grupo com "Mostrar mais".

## Verification

- `vitest run` em `linhas-por-vez.test.tsx` e `features/estrutura/financeiro`: 5 arquivos, 27 testes verdes; em `src/features/estrutura` inteiro: 38 arquivos, 326 testes verdes (duas rodadas); no `apps/web` inteiro: 166 arquivos, 1850 testes verdes. `tsc --noEmit` e `eslint` dos arquivos tocados sem erro.
- RED conferido nas duas pontas: sem `linhas-por-vez.ts` o arquivo de teste não carregava; com `tabela-de-tarefas.tsx` revertido, o caso das 1.700 Tarefas falhava.
- Critérios de aceite: `grep` de `export const LINHAS_POR_VEZ = 200` = 1; `grep -c useLinhasPorVez` em `contas-view.tsx` = 1 e em `tabela-de-tarefas.tsx` = 1 (ver o desvio abaixo).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] O hook não pode ser chamado direto dentro do `map` de grupos**
- **Found during:** Task 2
- **Issue:** o plano manda "`useLinhasPorVez` por grupo na `FinanceTable`", mas os grupos saem de `grupos.map(...)` e um hook não pode ser chamado ali.
- **Fix:** o componente `LinhasDoGrupo` (`linhas-do-grupo.tsx`, arquivo novo) chama `useLinhasPorVez` por grupo. Por isso `contas-view.tsx` e `tabela-de-tarefas.tsx` só citam `useLinhasPorVez` num comentário que aponta para ele, o que basta para o `grep` do critério de aceite mas deve ser lido assim.
- **Files modified:** `linhas-do-grupo.tsx` (novo), `contas-view.tsx`, `tabela-de-tarefas.tsx`
- **Commit:** `b2f8387`, `66b5099`

**2. [Rule 1 - Bug de teste] Tempo de 5 s não basta com a suíte em paralelo**
- **Found during:** Task 3 (rodando `src/features/estrutura` inteiro)
- **Issue:** o caso das 2.900 Contas passava sozinho e estourava os 5 s do vitest com 38 arquivos em paralelo.
- **Fix:** os casos com milhares de linhas levam teto de 30 s (`TEMPO`). Duas rodadas seguidas passaram.
- **Commit:** `66b5099`

**3. [Escolha de teste] O caso da `TabelaDeTarefas` usa o Conjunto de Status de Contas a pagar, não o das Solicitações**
- O plano cita 1.700 Solicitações; o seed não tem tantas, então o teste clona Tarefas do seed num grupo de Status existente. O que importa (teto por grupo, seleção do grupo sobre todas) é o mesmo. A cláusula "Subtarefas expandidas não contam no teto da raiz" não tem o que testar: a página entrega só Tarefas-raiz à tabela (`parentTaskId === undefined`) e a `TabelaDeTarefas` não expande Subtarefas.

**Total deviations:** 3 (1 bloqueio, 1 de teste, 1 de escolha de teste). **Impact:** nenhum no comportamento pedido.

## Issues Encountered

- **Fora do escopo do plano, registrado para o 18-20:** `FinanceCards` (a versão estreita da página, em `<div className="sm:hidden">`) continua desenhando todas as contas. Ela fica escondida por CSS, mas está no DOM, e o React a monta junto com a `FinanceTable`, então o custo de desenhar ~2,9 mil cartões segue existindo em Contas a pagar. O plano lista só as duas tabelas em `files_modified`, por isso não mexi nela. Se o 18-20 medir o clique acima de 1 s, esse é o primeiro suspeito (cortar o desenho do `FinanceCards` da mesma forma, ou só montá-lo em tela estreita).
- Ctrl+F do navegador não acha linha ainda não desenhada (a busca da Lista acha): consequência da escolha do dono, já dita no plano.

## Known Stubs

Nenhum.

## Threat Flags

Nenhum: só desenho na tela, sem endpoint, auth ou acesso a arquivo novo. T-18-56 mitigada (seleção e lote seguem sobre as filtradas; teste de "todas do grupo" com 2.900 e 1.700). T-18-SC mitigada (nenhuma biblioteca instalada).

## Adendo (lacuna do FinanceCards)

- **O que se achou:** o item "Fora do escopo do plano, registrado para o 18-20" acima era uma lacuna real. Em `apps/web/src/app/(shell)/estrutura/listas/[lista]/page.tsx`, o `FinanceCards` fica em `<div className="sm:hidden">` em todas as larguras; `sm:hidden` só esconde por CSS, então no computador o React ainda criava um cartão por conta (~2,9 mil em Contas a pagar, cada um com `groupOf`, `StatusBadge` e `PilulaDaConferencia`), o que anulava o teto de 200 por grupo da `FinanceTable` e da `TabelaDeTarefas`.
- **O que mudou:** só `features/estrutura/financeiro/contas-view.tsx`. O `FinanceCards` agora chama `useLinhasPorVez` (antes do retorno antecipado) e desenha no máximo 200 cartões, mais um `<li data-faixa="true">` com o botão "Mostrar mais (N restantes)". A chave é `Lista:total`, então trocar a Lista ou o filtro volta a 200. Estado vazio e conteúdo de cada cartão intactos; a `page.tsx`, a `FinanceTable` e a `TabelaDeTarefas` não foram tocadas. O teto e a constante são os mesmos que o dono escolheu em 2026-11-27.
- **Testes:** 4 casos novos em `linhas-por-vez.test.tsx` (2.900 contas: 200 cartões e "Mostrar mais (2700 restantes)", clique soma 200; até 200 sem botão; filtrar para 50 tira o botão; vazio inalterado). RED visto antes: 2 falharam (2900 cartões em vez de 200; sem botão). Commits `a4eb263` (teste) e `df033c8` (correção).
- **Fechado:** o item "Open item for 18-20" sobre o `FinanceCards` está fechado. O 18-20 mede o clique sem esse suspeito.

## Next Phase Readiness

Pronto para o 18-20 (portão da fase): medir o clique em Contas a pagar no Chrome, depois da publicação única do dono.

## Self-Check: PASSED

- Arquivos criados existem: `linhas-por-vez.ts`, `linhas-do-grupo.tsx`, `linhas-por-vez.test.tsx`.
- Commits `5136121`, `b2f8387` e `66b5099` estão no HEAD da branch `fase-18/lentidao-do-crm`.
