---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 17
subsystem: web
tags: [swr, digesto, store-fatiado, notificacoes, inicio, minhas-tarefas, paginacao, vitest]

requires:
  - phase: 18-08
    provides: "digestoDoMembro, minhasTarefas, estatisticasComConcluidas, tarefasConcluidasDoMembro (as contas do domínio)"
  - phase: 18-10
    provides: "GET /tarefas/digesto, /tarefas/minhas e /tarefas/estatisticas"
  - phase: 18-12
    provides: "a casca nasce fatiada: o store só tem a estrutura e as Listas abertas"
  - phase: 18-13
    provides: "contagens.ts, o molde de um hook de fatia (chave do SWR em tupla com a revisão)"
provides:
  - "dados/tarefas/digesto.ts: useDigestoDoMembro, useMinhasTarefas e useConcluidasDoPeriodo (modo inteiro calcula no domínio, sem rede)"
  - "useNotificacoesDoMembro pelo digesto: total do selo = digesto.notificacoes.total + total das Conversas; devolve totais e digestoPronto"
  - "barra global, página de Notificações (Mostrando N de M), panorama do robô e Início sem ler as Tarefas do store"
  - "features/inicio/fila-do-inicio.ts: a fila de Suas Tarefas na ordem de gruposDeTarefas, sobre as 50 primeiras abertas do digesto"
  - "Minhas Tarefas paginada de 50 em 50 (RecordList com total, aoMostrarMais e carregandoMais)"
affects: [18-18, 18-19, 18-20]

actuals:
  tokens: 15400
  tasks: 3
  commits: 7

tech-stack:
  added: []
  patterns:
    - "hook de leitura de servidor: chave do SWR em tupla [caminho, revisaoDoServidor, ...pedido], keepPreviousData só quando a resposta guardada é do MESMO pedido (recorte, página, período)"
    - "tela sem dado: undefined e esqueleto (classe esqueleto), nunca um 0; o selo fica sem número até o digesto chegar"
    - "paginação no servidor sem efeito: as páginas anteriores ficam em estado local gravado no clique de Mostrar mais, a página atual vem do hook"
    - "o Membro nunca vai no pedido: nenhum hook manda memberId (T-18-51)"

key-files:
  created:
    - apps/web/src/dados/tarefas/digesto.ts
    - apps/web/src/dados/tarefas/digesto.test.tsx
    - apps/web/src/features/inicio/fila-do-inicio.ts
    - apps/web/src/features/inicio/fila-do-inicio.test.ts
  modified:
    - apps/web/src/features/shell/use-notificacoes.ts
    - apps/web/src/features/shell/barra-global.tsx
    - apps/web/src/app/(shell)/notificacoes/page.tsx
    - apps/web/src/features/inicio/panorama-do-robo.ts
    - apps/web/src/features/inicio/resumo-do-inicio.tsx
    - apps/web/src/app/(shell)/estrutura/tarefas/page.tsx
    - apps/web/src/features/shell/record-list.tsx
    - apps/web/CONTEXT.md

key-decisions:
  - "A fila de Suas Tarefas do Início é refeita no navegador (filaDoInicio) sobre as 50 primeiras abertas do digesto, na mesma ordem de gruposDeTarefas (o teste compara as duas sobre três Membros do seed); o digesto só traz os totais por grupo, não as listas por grupo"
  - "Sem digesto o total do selo é 0 mesmo que as Conversas já tenham chegado (o selo não inventa número): carregando fica verdadeiro e digestoPronto falso"
  - "Minhas Tarefas guarda as páginas anteriores no clique de Mostrar mais e dá à página atual o que o hook devolve; uma página antiga não é relida na mudança de revisão, só a atual (e o que se repetir sai por id)"
  - "A coluna Estado de Minhas Tarefas é sempre ativo: todo recorte já descarta arquivado e lixeira, e effectiveLifecycleOfTask daria naLixeira para uma Tarefa que não está no store fatiado"

requirements-completed: [D-18-01, D-18-08]

duration: 70min
completed: 2026-11-27
plan_head_before: f52de1b022c35655ddac6d127a4f1e97511ca14c
plan_head_after: 8655a07601b6d6735f512fefe5ff1d30c4f4cc52
commits: 7
status: complete

coverage:
  - id: D1
    description: "useDigestoDoMembro em modo fatiado chama GET /tarefas/digesto com o Bearer, sem a revisão na query, não devolve nada antes da resposta e relê quando a revisão do servidor sobe; em modo inteiro devolve digestoDoMembro sobre o store sem rede"
    requirement: "D-18-01"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/digesto.test.tsx#useDigestoDoMembro (D-18-01)"
        status: pass
    human_judgment: false
  - id: D2
    description: "O sino soma o digesto (12 vencidas, 3 bloqueadas, 2 menções) com as 5 Conversas e mostra 22; sem o digesto o total é 0 e carregando verdadeiro; em modo inteiro o total é o do domínio mais as Conversas"
    requirement: "D-18-01"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/digesto.test.tsx#useNotificacoesDoMembro com o digesto do servidor (D-18-01)"
        status: pass
      - kind: unit
        ref: "apps/web/src/features/shell/use-notificacoes.test.tsx (os quatro casos de 15-14, em modo inteiro)"
        status: pass
    human_judgment: false
  - id: D3
    description: "A barra global mostra as vencidas e as abertas do digesto (detalhe \"21 atribuídas, 12 vencidas\") e o sino 22; antes do digesto não mostra número em lugar nenhum"
    requirement: "D-18-01"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/digesto.test.tsx#a barra global com o digesto do servidor (D-18-01)"
        status: pass
    human_judgment: false
  - id: D4
    description: "A página de Notificações conta cada seção pelo total exato do digesto, diz \"Mostrando N de M.\" quando cortada, abre a Tarefa por /estrutura/tarefas/<id> e não declara \"Nada aguarda você.\" antes do digesto"
    requirement: "D-18-01"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/digesto.test.tsx#a página de Notificações com o digesto do servidor (D-18-01)"
        status: pass
      - kind: unit
        ref: "apps/web/src/app/(shell)/notificacoes/notificacoes.test.tsx (sem edição, em modo inteiro)"
        status: pass
    human_judgment: false
  - id: D5
    description: "O panorama do robô lê abertas, vencidas e as 3 urgentes do digesto e os totais exatos de menções, aprovações e vencidas; sem o digesto não inventa número de Tarefa"
    requirement: "D-18-01"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/digesto.test.tsx#o panorama do robô com o digesto (D-18-01)"
        status: pass
      - kind: unit
        ref: "apps/web/src/features/inicio/inicio-no-crm-novo.test.tsx (sem edição, em modo inteiro)"
        status: pass
    human_judgment: false
  - id: D6
    description: "O Início lê atalhos (abertas, vencidas, em andamento, hoje) e a vencida mais antiga do digesto, mostra só a forma até ele chegar, as Tarefas concluídas das Estatísticas vêm de GET /tarefas/estatisticas?periodo=, e a fila de Suas Tarefas tem os mesmos ids e a mesma ordem de gruposDeTarefas sobre o store"
    requirement: "D-18-01"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/digesto.test.tsx#o Início com o digesto do servidor (D-18-01)"
        status: pass
      - kind: unit
        ref: "apps/web/src/features/inicio/fila-do-inicio.test.ts"
        status: pass
    human_judgment: false
  - id: D7
    description: "Minhas Tarefas pede 50 por vez a GET /tarefas/minhas, o contador de cada aba e o N de M do cabeçalho são os totais do servidor, Mostrar mais acrescenta (botão ocupado enquanto carrega, some no fim), trocar de aba volta ao começo e ?recorte= escolhe a aba inicial; em modo inteiro as telas de visibilidade seguem iguais"
    requirement: "D-18-01"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/digesto.test.tsx#Minhas Tarefas paginada pelo servidor (D-18-01)"
        status: pass
      - kind: unit
        ref: "apps/web/src/features/shell/visibilidade-na-tela.test.tsx (k, l, m, sem edição)"
        status: pass
    human_judgment: false
  - id: D8
    description: "O número do sino, do selo e de Minhas Tarefas depois da publicação é o mesmo de antes, com o mesmo Membro e o mesmo dia, contra o servidor real e o Espaço grande"
    verification: []
    human_judgment: true
    rationale: "É a prova de fim de fase do plano (<human-check>): só se compara com o servidor publicado. A paridade de contas está provada no servidor (18-10) e a de soma aqui contra dublês; nenhum teste deste plano toca a api real."
---

# Phase 18 Plan 17: Os leitores de todas as Tarefas passam ao digesto do servidor Summary

**O selo, o sino, a barra global, as Notificações, o panorama do robô, o Início e Minhas Tarefas deixaram de ler `state.tasks` e leem `GET /tarefas/digesto`, `/tarefas/minhas` e `/tarefas/estatisticas` por três hooks novos, com totais exatos, listas cortadas em 50 e paginação de 50 em 50 em Minhas Tarefas.**

## Performance

- **Duration:** 70 min
- **Started:** 2026-11-27T13:10:00Z
- **Completed:** 2026-11-27T14:25:00Z
- **Tasks:** 3 (um traçador e duas automáticas, todas com TDD)
- **Files modified:** 12 (4 criados, 8 alterados)

## Accomplishments

- `dados/tarefas/digesto.ts` tem `useDigestoDoMembro`, `useMinhasTarefas(recorte, limite, deslocamento)` e `useConcluidasDoPeriodo(periodo)` no molde de `contagens.ts`: chave do SWR em tupla com `revisaoDoServidor` (o digesto é relido a cada revisão e a revisão fica fora da URL), `keepPreviousData` só para o mesmo pedido e `undefined` até a resposta chegar. Em modo inteiro calculam com `digestoDoMembro`, `minhasTarefas` e `tarefasConcluidasDoMembro` sobre o store, sem rede.
- O selo e o sino leem o digesto: `useNotificacoesDoMembro` devolve a mesma forma de antes mais `totais` e `digestoPronto`, com `total` = `digesto.notificacoes.total` + o `total` das Conversas. Com o digesto falso de 12 vencidas, 3 bloqueadas, 2 menções e 5 Conversas o sino mostra 22; sem o digesto o total é 0 e o selo fica sem número. A barra global usa `abertas.total` e `grupos.vencidas` do digesto.
- A página de Notificações conta cada seção pelo total exato (`totais`) e diz "Mostrando N de M." nas listas cortadas em 50; o panorama do robô recebe o digesto por parâmetro; o Início tira atalhos, a vencida mais antiga e a agenda de hoje do digesto, as Estatísticas de `GET /tarefas/estatisticas`, e monta a fila de Suas Tarefas com `filaDoInicio`, que reproduz a ordem de `gruposDeTarefas` (testada contra o domínio para três Membros do seed e para um relógio no futuro).
- Minhas Tarefas pede 50 por vez: contador das seis abas e "N de M Tarefas ativas" vêm do servidor, "Mostrar mais" acrescenta a página seguinte (botão ocupado enquanto carrega, some ao fim), trocar de aba volta ao começo e `?recorte=` continua escolhendo a aba inicial.
- A suíte inteira do web passa: 164 arquivos, 1822 testes, com `tsc --noEmit` e `eslint` limpos nos arquivos tocados.

## Task Commits

Cada tarefa seguiu RED, GREEN (sem REFACTOR):

1. **Task 1 (tracer): o selo e o sino pelo digesto**
   - `667d402` (test) — 7 de 8 casos falhando (esqueleto dos hooks devolvendo `undefined`)
   - `86e8aca` (feat) — `digesto.ts`, `use-notificacoes.ts` e `barra-global.tsx`
2. **Task 2: Notificações, panorama do robô e Início**
   - `61d4d91` (test) — 10 casos falhando (Notificações, panorama, Início e a fila)
   - `1b78b2e` (feat) — as três telas e `fila-do-inicio.ts`
3. **Task 3: Minhas Tarefas paginada**
   - `e55d6e1` (test) — 6 casos falhando (a página não pedia nada ao servidor)
   - `a584135` (feat) — a página e `RecordList` com paginação do servidor
4. **Documentação**
   - `8655a07` (docs) — `apps/web/CONTEXT.md` descreve o digesto e Minhas Tarefas paginada

**Plan metadata:** commits `docs(18-17)` seguintes a este arquivo (SUMMARY, STATE e ROADMAP).

O gate do traçador foi cumprido sem checkpoint (modo `end-of-phase`, `<verify>` só automático): o comando de verificação rodou inteiro depois da última edição do traçador e passou antes de qualquer expansão.

## Files Created/Modified

- `apps/web/src/dados/tarefas/digesto.ts` - os três hooks de leitura do servidor
- `apps/web/src/dados/tarefas/digesto.test.tsx` - 21 casos: hooks, sino, barra, Notificações, panorama, Início e Minhas Tarefas
- `apps/web/src/features/shell/use-notificacoes.ts` - soma o digesto com o total das Conversas; `totais` e `digestoPronto`
- `apps/web/src/features/shell/barra-global.tsx` - abertas e vencidas do digesto; sem número antes dele
- `apps/web/src/app/(shell)/notificacoes/page.tsx` - total exato por seção e "Mostrando N de M."
- `apps/web/src/features/inicio/panorama-do-robo.ts` - `montarPanorama` com o digesto por parâmetro
- `apps/web/src/features/inicio/resumo-do-inicio.tsx` - atalhos, fila e estatísticas pelo digesto; só a forma enquanto carrega
- `apps/web/src/features/inicio/fila-do-inicio.ts` e `.test.ts` - a ordem de `gruposDeTarefas` sobre as abertas do digesto
- `apps/web/src/app/(shell)/estrutura/tarefas/page.tsx` - `useMinhasTarefas`, páginas de 50, abas com o total do servidor
- `apps/web/src/features/shell/record-list.tsx` - `total`, `aoMostrarMais` e `carregandoMais` (retrocompatível)
- `apps/web/CONTEXT.md` - o parágrafo do digesto e a linha de Minhas Tarefas na tabela de visibilidade

## Decisions Made

- A fila do Início é montada no navegador sobre as 50 primeiras abertas do digesto, porque o digesto só traz os totais por grupo. Com até 50 abertas é exatamente a fila do domínio; com mais, é a das 50 primeiras que o servidor mandou, e o total da seção vem exato.
- O selo não soma só as Conversas quando o digesto não chegou: total 0 e `carregando` verdadeiro, como o plano pede.
- Minhas Tarefas não usa efeito para acumular: grava as páginas anteriores no clique de "Mostrar mais" e usa o hook para a atual. Uma página já acumulada não é relida quando a revisão sobe (só a atual), e uma Tarefa repetida entre as duas sai por id.
- A coluna Estado de Minhas Tarefas é sempre "ativo": todo recorte já exclui arquivado e lixeira, e `effectiveLifecycleOfTask` devolveria `naLixeira` para uma Tarefa que o store fatiado não tem.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] RecordList ganhou paginação do servidor**
- **Found during:** Task 3
- **Issue:** `RecordList` corta a lista em 25 e tem o próprio "Mostrar mais" e "Mostrando N de M"; com as 50 do servidor haveria dois botões de mesmo nome e o total da linha de rodapé seria o das Tarefas carregadas, não o exato. O arquivo não estava em `files_modified`.
- **Fix:** três props opcionais (`total`, `aoMostrarMais`, `carregandoMais`); com `aoMostrarMais` a lista mostra todos os `items`, o rodapé diz "Mostrando N de M" com o total do servidor e o botão usa o `carregando` do `Button` (aria-busy, `aria-disabled` e a razão dita). Os outros usos de `RecordList` não mudam.
- **Files modified:** `apps/web/src/features/shell/record-list.tsx`
- **Verification:** `visibilidade-na-tela.test.tsx` (k, l, m) e os novos casos de Minhas Tarefas
- **Committed in:** `a584135`

**2. [Rule 3 - Blocking] `fila-do-inicio.ts` e `fila-do-inicio.test.ts` (arquivos novos)**
- **Found during:** Task 2
- **Issue:** a fila de Suas Tarefas lia `gruposDeTarefas` sobre o store, e o digesto só traz os totais por grupo; o plano não nomeia de onde a lista sai.
- **Fix:** a ordem do domínio refeita sobre as 50 primeiras abertas do digesto, com teste de paridade contra `gruposDeTarefas`.
- **Files modified:** `apps/web/src/features/inicio/fila-do-inicio.ts`, `apps/web/src/features/inicio/fila-do-inicio.test.ts`
- **Verification:** paridade de ids e ordem para `mem_thiago`, `mem_maryane` e `mem_julia` e com o relógio no futuro
- **Committed in:** `61d4d91` e `1b78b2e`

**3. [Rule 3 - Blocking] Esqueleto dos blocos com a classe `esqueleto`, não `EsqueletoDeTela forma="inicio"`**
- **Found during:** Task 2
- **Issue:** a forma `inicio` de `EsqueletoDeTela` é o palco preto da tela inteira, com carregador; não cabe dentro de um atalho ou de um bloco do resumo.
- **Fix:** peças da classe global `esqueleto` nos três atalhos de Tarefas, na fila e nas seções de Notificações e Minhas Tarefas.
- **Files modified:** `resumo-do-inicio.tsx`, `notificacoes/page.tsx`, `estrutura/tarefas/page.tsx`
- **Verification:** os casos "enquanto o digesto não chega" e "antes da primeira página"
- **Committed in:** `1b78b2e` e `a584135`

**4. [Registro pedido pelo plano] Testes existentes sem edição**
- Os testes do Início, do panorama (`inicio-no-crm-novo.test.tsx`), das Notificações, de `use-notificacoes.test.tsx` e de `visibilidade-na-tela.test.tsx` passam sem nenhuma edição: eles montam o store em modo inteiro, em que os hooks calculam com o domínio. `montarPanorama` ganhou o digesto como sétimo parâmetro opcional, então as chamadas antigas continuam válidas. A injeção do digesto (modo fatiado com `fetch` roteado) está nos casos novos de `digesto.test.tsx`.

---

**Total deviations:** 3 auto-fixed (3 blocking) e 1 registro
**Impact on plan:** nenhum no contrato dos hooks nem nos números; dois arquivos novos e uma extensão compatível de `RecordList`.

## Issues Encountered

- A primeira versão do botão desabilitado usava `disabled`, que o `Button` do sistema ignora (ele usa `aria-disabled` e exige a razão, §11); passou a `carregando` com `disabledReason`.
- O teste das Notificações reaproveitava as mesmas Tarefas do seed em duas seções e achava o título duas vezes; o dado de teste passou a usar Tarefas diferentes.
- Nenhuma falha dos conhecidos apareceu (a suíte web não usa banco).

## Verification

- Task 1: `vitest run src/dados/tarefas/digesto.test.tsx src/features/shell` (15 arquivos, 129 testes), `tsc --noEmit` e `eslint` dos quatro arquivos: passam. Greps: `useDigestoDoMembro` em `use-notificacoes.ts` (3) e `barra-global.tsx` (2); `tarefasAbertasDoMembro(state` na barra (0); `notificacoesDoMembro(estado` no hook (0).
- Task 2: `vitest run src/features/inicio src/dados/tarefas/digesto.test.tsx` mais a página de Notificações e `src/features/shell` (22 arquivos, 199 testes), `tsc` e `eslint`: passam. Greps: leitura do store sobre as quatro funções (0 em cada arquivo) e "Mostrando" nas Notificações (4).
- Task 3: `vitest run src/dados/tarefas/digesto.test.tsx` e as telas de visibilidade, `tsc` e `eslint`: passam. Greps: `useMinhasTarefas` (3), `recortesDeTarefas(state` (0), "Mostrar mais" (1, no comentário do cabeçalho; o botão mora em `RecordList`).
- Plano inteiro: `DATABASE_URL= DATABASE_URL_MIGRACAO= npx vitest run` no `apps/web`: 164 arquivos, 1822 testes passam. O `<human-check>` de fim de fase (comparar o número do sino antes e depois da publicação) fica para o 18-20.

## Threat Model

T-18-51 mitigada: nenhum dos três hooks manda `memberId` ou `membroId` no pedido (os testes de `GET /tarefas/minhas` e `/tarefas/estatisticas` conferem), o Membro é o da sessão no servidor. T-18-52 mitigada: o teste do sino soma as mesmas parcelas que `notificacoesDoMembro` (digesto + `total` das Conversas), em modo fatiado com dublê e em modo inteiro contra o domínio. T-18-SC: nenhum pacote novo.

## Threat Flags

Nenhum: os hooks só leem rotas que 18-10 já tem e que passam pelo inventário de rotas; nenhuma superfície de rede nova.

## Known Stubs

Nenhum. Os esqueletos e o "—" nas Estatísticas são estados de carregamento reais, não dados fixos.

## Next Phase Readiness

Os leitores indiretos de todas as Tarefas estão no servidor. Quem ainda lê `state.tasks` de várias Listas (a fase 18 trata nos planos seguintes) vê só a estrutura e as Listas abertas. A prova com número real (sino, selo e Minhas Tarefas antes e depois, com o mesmo Membro e o mesmo dia) e o tempo das três rotas ficam para o gate 18-20.

## Self-Check: PASSED

- Arquivos criados conferidos com `[ -f ]`: `digesto.ts`, `digesto.test.tsx`, `fila-do-inicio.ts` e `fila-do-inicio.test.ts` existem.
- Commits conferidos com `git merge-base --is-ancestor`: `667d402`, `86e8aca`, `61d4d91`, `1b78b2e`, `e55d6e1`, `a584135` e `8655a07` estão no HEAD.
- `commits: 7` medido de `plan_head_before` até `plan_head_after`.
