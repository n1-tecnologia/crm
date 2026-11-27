---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 06
subsystem: web
tags: [carga-recortada, inativos, store, fila, lixeira, arquivados, zustand, vitest]

requires:
  - phase: 18-02
    provides: "@n1/dominio/fatias-do-estado (ParteInativa, FatiaDoEstado, semInativos, inativosDe, ordensDaFatia)"
  - phase: 18-05
    provides: "GET /estado sem inativos e GET /estado/inativos?parte=conteineres|lista|tudo"
provides:
  - "Transporte.inativos?(parte, lista?) -> fatia | semRota | falha (404 da api velha = nada a acrescentar)"
  - "store.carregarInativos(parte, lista?) pela fila das gravações, fatiaComoDiferenca(fatia) e observarInativos(parte, lista?)"
  - "useInativos(parte, lista, ligado) -> { carregando, erro } (dados/inativos.ts)"
  - "Lixeira, 'Mostrar arquivados' da barra lateral e 'Mostrar arquivadas' da Lista pedindo os inativos ao servidor"
affects: [18-07]

actuals:
  tokens: 14000
  tasks: 2
  commits: 3

tech-stack:
  added: []
  patterns:
    - "a fatia de inativos entra no `confirmado` como uma Diferenca (aplicarDiferenca), pela MESMA fila das gravações, e refaz as pendentes por cima"
    - "re-solicitação das partes observadas dentro de hidratarAgora, antes de refazerPendentes"
    - "useInativos deriva `carregando` (ligado e sem desfecho para a chave), sem setState síncrono no efeito"

key-files:
  created:
    - apps/web/src/dados/inativos.ts
    - apps/web/src/dados/store-inativos.test.ts
    - apps/web/src/features/estrutura/pagina-da-lista-arquivadas.test.tsx
  modified:
    - apps/web/src/dados/transporte.ts
    - apps/web/src/dados/store.ts
    - apps/web/src/app/(shell)/configuracoes/lixeira/page.tsx
    - apps/web/src/features/shell/app-shell.tsx
    - apps/web/src/app/(shell)/estrutura/listas/[lista]/page.tsx
    - apps/web/CONTEXT.md
    - apps/web/src/features/shell/arvore-menu.test.tsx
    - apps/web/src/features/estrutura/tarefa-salvando.test.tsx

key-decisions:
  - "A re-solicitação das partes observadas mora em hidratarAgora (não só no item `rehidratar` da fila): assim as re-hidratações de conflito e de revisão divergente de uma gravação também repõem os inativos, e continua dentro da mesma passada da fila, antes de refazerPendentes."
  - "Uma fatia de revisão MAIOR que a local entra sem subir revisaoDoServidor: a pergunta periódica da revisão re-hidrata e a re-solicitação repõe a parte. Menor: pedida de novo uma vez e descartada se continuar menor."
  - "A Lista que é ela mesma inativa não existe no estado normal, então 'Lista não encontrada' viria antes de qualquer pedido: a página pede `conteineres` enquanto não acha a Lista (e enquanto ela for inativa) e mostra o esqueleto nesse intervalo."
  - "404 de GET /estado/inativos é `semRota` também para Lista oculta/inexistente na api nova: nos dois casos não há nada a acrescentar, e o corpo do 400 não é lido por `codigo` (18-05)."

patterns-established:
  - "Quem precisa de inativos liga useInativos(parte, lista, ligado); nenhuma tela lê inativo de uma carga que não os traz."

requirements-completed: [D-18-07, D-18-09, D-18-11]

duration: 16min
completed: 2026-11-27
plan_head_before: 62c064719fdad365fc660ebaca7f6bc006fd0a45
plan_head_after: 2c48a8d373d5174799396e7f56d42e8934e4452d
commits: 3
status: complete

coverage:
  - id: D1
    description: "transporte.inativos chama GET /estado/inativos?parte=...[&lista=...] com o Bearer; 200 vira fatia, 404 vira semRota (a api velha), 400/5xx/rede/corpo sem fatia/sem token viram falha"
    requirement: "D-18-11"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/store-inativos.test.ts#transporteHttp.inativos (5 casos)"
        status: pass
    human_judgment: false
  - id: D2
    description: "carregarInativos mescla a fatia no confirmado pela fila, na posição da ordem, sem duplicar, sobe sequenciaDoServidor por Math.max e não toca revisaoDoServidor; espera a gravação em voo; mantém a pendente otimista em `data`; semRota e transporte sem `inativos` não mudam nada; fatia velha é pedida de novo uma vez"
    requirement: "D-18-09"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/store-inativos.test.ts#carregarInativos — mescla a fatia no confirmado / a fila (D-16)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Enquanto a tela que pediu a parte está aberta, cada re-hidratação a pede de novo antes de refazer as pendentes; duas telas contam duas vezes; falha ao repedir não derruba a re-hidratação; sem observador nada é pedido"
    requirement: "D-18-09"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/store-inativos.test.ts#partes pedidas e a re-hidratação (4 casos)"
        status: pass
    human_judgment: false
  - id: D4
    description: "A Lixeira pede parte=tudo ao montar e mostra o esqueleto enquanto a fatia não chega; restaurar e eliminar seguem como hoje"
    requirement: "D-18-09"
    verification:
      - kind: integration
        ref: "apps/web/src/features/shell/busca-e-lixeira-do-crm.test.tsx (Lixeira, sem regressão)"
        status: pass
    human_judgment: true
    rationale: "O esqueleto e a ordem esqueleto -> itens só se veem num navegador com a api do 18-05; o teste cobre a lógica e a regressão da Lixeira com a Tarefa já no estado."
  - id: D5
    description: "'Mostrar arquivados' da barra lateral pede parte=conteineres ao ligar e não repete ao desligar"
    requirement: "D-18-09"
    verification:
      - kind: integration
        ref: "apps/web/src/features/shell/arvore-menu.test.tsx#«Mostrar arquivados» pede os contêineres inativos ao servidor"
        status: pass
    human_judgment: false
  - id: D6
    description: "'Mostrar arquivadas' da Lista: desligado por padrão (aria-pressed false, nada pedido), liga pede parte=lista&lista=<id> e mostra a arquivada, desliga esconde; a lixeira nunca aparece; Lista arquivada aberta pelo endereço pede os contêineres e as Tarefas dela; Lista inexistente continua 'não encontrada'"
    requirement: "D-18-09"
    verification:
      - kind: integration
        ref: "apps/web/src/features/estrutura/pagina-da-lista-arquivadas.test.tsx (4 casos)"
        status: pass
    human_judgment: false
  - id: D7
    description: "A web nova funciona com a api de antes (404 de GET /estado/inativos = nada a acrescentar), então a web pode subir antes da api; a suíte inteira da web passa"
    requirement: "D-18-11"
    verification:
      - kind: unit
        ref: "cd apps/web && npx vitest run (152 arquivos, 1660 testes)"
        status: pass
    human_judgment: false
  - id: D8
    description: "Aparência e uso reais do interruptor 'Mostrar arquivadas' na barra da Lista e dos esqueletos, com a api do 18-05 local"
    verification: []
    human_judgment: true
    rationale: "Plano <human-check> (fim de fase, human_verify_mode=end-of-phase): abrir a Lixeira e ver esqueleto e depois os itens; ligar os dois interruptores com uma Tarefa arquivada."
---

# Phase 18 Plan 06: A web pede os arquivados e a lixeira só quando abre Summary

**O store ganha `carregarInativos` (a fatia de `GET /estado/inativos` entra pela fila das gravações, como uma Diferenca, e volta depois de cada re-hidratação enquanto a tela está aberta), e a Lixeira, o "Mostrar arquivados" da barra lateral e o novo "Mostrar arquivadas" da Lista passam a pedir os inativos ao servidor; um 404 da rota é "nada a acrescentar", então a web sobe antes da api.**

## Performance

- **Duration:** ~16 min
- **Completed:** 2026-11-27
- **Tasks:** 2
- **Files modified:** 11 (3 criados, 8 alterados)

## Accomplishments

- `transporte.ts`: `Transporte.inativos?(parte, lista?)` e o tipo `RespostaDeInativos` (`fatia` | `semRota` | `falha`); `transporteHttp.inativos` no molde de `hidratar` (token com prazo, `AbortSignal.timeout`, 404 vira `semRota`, corpo sem `fatia` vira `falha`).
- `store.ts`: item de fila `fatia`, `fatiaComoDiferenca` (ordem do servidor; sem ordem vai ao fim), `carregarInativos` (resolve na hora sem `transporte.inativos`), `observarInativos` (contagem por chave `conteineres` | `tudo` | `lista:<id>`) e a re-solicitação dentro de `hidratarAgora`.
- `dados/inativos.ts`: `useInativos(parte, lista, ligado)` devolve `{ carregando, erro }` sem `setState` síncrono no efeito (o `carregando` é derivado) e desregistra ao desmontar.
- Lixeira: `useInativos("tudo", undefined, true)`, `EsqueletoDeTela forma="lista"` enquanto carrega (restaurar e eliminar só depois da fatia, T-18-18) e um aviso quando a leitura falha.
- Barra lateral: `useInativos("conteineres", undefined, showArchived)`.
- Lista: interruptor "Mostrar arquivadas" (`aria-pressed`, desligado por padrão, tokens, na `fim` da barra de criação); `todas` mostra o ciclo efetivo `ativo`, mais `arquivado` com o interruptor ligado ou quando a própria Lista é inativa; a lixeira nunca aparece.
- `apps/web/CONTEXT.md`: parágrafo "Arquivados e lixeira sob demanda (Fase 18, D-18-09)".

## Task Commits

1. **Task 1 (tracer), RED:** `38d7b00` (test) — 18 dos 19 casos falham (o alvo real não existe: `carregarInativos`, `observarInativos`, `transporte.inativos`).
2. **Task 1 (tracer), GREEN:** `5c13586` (feat) — transporte, store, `useInativos` e a Lixeira. Tracer verificado de ponta a ponta (vitest dos três arquivos + `tsc` + `eslint`, todos limpos) antes de seguir para o Task 2.
3. **Task 2:** `2c48a8d` (feat) — os dois interruptores, a Lista inativa pelo endereço, testes de tela e CONTEXT.

**Plan metadata:** commit `docs(18-06): complete ...` (SUMMARY, STATE, ROADMAP).

## Decisions Made

Ver `key-decisions`. Em resumo: a re-solicitação vive em `hidratarAgora`; fatia de revisão maior não sobe a revisão local; a Lista inativa procura nos contêineres inativos antes de dizer "não encontrada"; 404 vale `semRota` para tudo.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Lista inativa aberta pelo endereço cairia em "Lista não encontrada"**
- **Found during:** Task 2 (ao ler `listas/[lista]/page.tsx`)
- **Issue:** o plano manda a Lista inativa pedir "a própria parte ao abrir", mas com o corte de 18-05 ela nem está em `state.lists`: `list` é indefinido e a página retorna "não encontrada" antes de qualquer pedido (o banner `restrictedBy` de "Arquivada porque a Pasta..." ficaria inalcançável por endereço direto).
- **Fix:** `useInativos("conteineres", undefined, list === undefined || listaInativa)` antes do retorno de "não encontrada" (esqueleto enquanto procura; continua pedindo enquanto a Lista for inativa, senão a próxima re-hidratação a tiraria de novo), mais `useInativos("lista", lista, mostrarArquivadas || listaInativa)` e esqueleto enquanto as Tarefas da Lista inativa chegam.
- **Files modified:** `apps/web/src/app/(shell)/estrutura/listas/[lista]/page.tsx`
- **Verification:** `pagina-da-lista-arquivadas.test.tsx` (Lista arquivada pelo endereço e Lista inexistente).
- **Committed in:** `2c48a8d`

**2. [Rule 1 - Bug] A re-solicitação cobre todas as re-hidratações, não só o item `rehidratar`**
- **Found during:** Task 1 (desenho do store)
- **Issue:** o plano a põe no item `rehidratar` de `processarFila`, mas `hidratarAgora` também roda dentro de `enviar` (conflito, revisão divergente, resposta incerta). Nesses caminhos o `confirmado` seria trocado por uma carga sem inativos e a Lixeira aberta os perderia.
- **Fix:** `repedirPartesInativas()` roda no fim de `hidratarAgora`, depois do `set` e antes de qualquer `refazerPendentes` (continua na mesma passada da fila). Nunca lança.
- **Files modified:** `apps/web/src/dados/store.ts`
- **Verification:** `store-inativos.test.ts#partes pedidas e a re-hidratação`.
- **Committed in:** `5c13586`

**3. [Rule 1 - Bug] Teste existente assumia Tarefa arquivada visível por padrão**
- **Found during:** Task 2 (suíte inteira da web)
- **Issue:** `tarefa-salvando.test.tsx` ("uma Tarefa de antes continua abrindo") pegava a primeira Tarefa da Lista do seed, que é arquivada; com D-18-09 a Lista só mostra ativas por padrão.
- **Fix:** o caso passou a escolher a primeira Tarefa ATIVA e de nível raiz (a mesma busca que o caso seguinte já usava). Nenhuma asserção foi afrouxada.
- **Files modified:** `apps/web/src/features/estrutura/tarefa-salvando.test.tsx`
- **Committed in:** `2c48a8d`

---

**Total deviations:** 3 auto-fixed (3 Rule 1).
**Impact on plan:** nenhum no escopo; os dois primeiros fecham buracos que o plano deixava abertos, o terceiro é a consequência intencional de D-18-09.

### Desvios de processo

- **TDD do Task 2:** o RED da re-solicitação já estava no commit RED do Task 1 (`store-inativos.test.ts`). Os testes de tela do Task 2 (`pagina-da-lista-arquivadas.test.tsx`, o caso novo de `arvore-menu.test.tsx`) foram escritos depois do código e passaram de primeira; a utilidade deles foi conferida pelo caso "desligado por padrão" e pela Lista arquivada, que só passam com o corte e o interruptor no lugar.
- **Teste novo fora da lista de arquivos do plano:** `pagina-da-lista-arquivadas.test.tsx` e o caso em `arvore-menu.test.tsx` (o plano só nomeava `store-inativos.test.ts`).
- **Lint:** `app-shell.tsx` mostra o aviso `'Target' is defined but never used` (linha 51), que já existia e não é desta mudança.

## Issues Encountered

None.

## Known Stubs

None.

## Threat Flags

None - sem rota, tabela ou pacote novo; a web só pede ao servidor o que ele já recorta (`GET /estado/inativos`, 18-05) e nenhuma regra de acesso nasceu no cliente (T-18-17). T-18-18 (falsa recusa na Lixeira) mitigado: a página mostra o esqueleto até a fatia chegar e o servidor continua a autoridade. T-18-SC: nenhum pacote instalado.

## User Setup Required

None - nada foi publicado. Ordem de publicação (vai no roteiro do 18-07): web antes da api.

## Next Phase Readiness

- Pronto para o 18-07 (roteiro de publicação e medição): a web nova funciona com a api de antes.
- Conferência humana pendente (fim de fase): com a api do 18-05 local, abrir a Lixeira (esqueleto e depois os itens), ligar "Mostrar arquivados" na barra e "Mostrar arquivadas" numa Lista com Tarefa arquivada.
- Efeito colateral a lembrar: outras telas que liam Tarefa arquivada do `DataState` (Busca, calendários e relatórios fora da Lista e da Lixeira) deixam de vê-las na carga normal; o plano não as tocou (escopo: "sem tocar nas outras telas").

## Verification

- Task 1: `npx vitest run src/dados/store-inativos.test.ts src/dados/store.test.ts src/dados/transporte.test.ts` + `tsc --noEmit` + `eslint` dos arquivos tocados: passa (também `busca-e-lixeira-do-crm.test.tsx`).
- Task 2: `npx vitest run src/dados/store-inativos.test.ts src/dados/store.test.ts` + `tsc --noEmit` + `eslint` + `npm run verificar:tokens` (446 definidos, 0 falhas): passa.
- Suíte inteira da web (`DATABASE_URL= DATABASE_URL_MIGRACAO=`): 152 arquivos, 1660 testes, todos passam.
- Critérios de aceite: `carregarInativos` em `store.ts` = 5; `useInativos` na Lixeira = 3; `EsqueletoDeTela` na Lixeira = 2; `semRota` em `transporte.ts` = 3; `useInativos` em `app-shell.tsx` = 2; "Mostrar arquivadas" na Lista = 2; `mostrarArquivadas` na Lista = 6 linhas; "Fase 18" em `apps/web/CONTEXT.md` = 1.
- Nenhum Postgres foi necessário; nenhum `.env` foi lido; nada foi publicado.

## Self-Check: PASSED
