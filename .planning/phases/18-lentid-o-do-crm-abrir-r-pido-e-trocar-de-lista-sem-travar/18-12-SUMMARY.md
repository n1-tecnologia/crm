---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 12
subsystem: web
tags: [next16, suspense, use-promise, estrutura, fatias, esqueleto, pre-carga, vitest, jsdom]

requires:
  - phase: 18-09
    provides: "GET /estado/estrutura, GET /listas/:listId/tarefas"
  - phase: 18-11
    provides: "o store fatiado, carregarLista/abrirLista/fecharLista, useEstadoDaLista e a re-hidratação recortada"
provides:
  - "layout.tsx: a casca que não espera o estado (usuarioAtual() aguardado antes do Suspense; carregarEstadoInicial() sem await)"
  - "SessaoProvider({ userId, inicialPromise, children }): use(promessa) dentro do Suspense do layout; os ramos semSessao, semAcesso e indisponivel"
  - "estado-inicial.ts: carga por GET /estado/estrutura (no-store), com queda para GET /estado na api de antes do corte"
  - "pre-carga-da-lista.ts: preCarregarListaDoEndereco, consumirPreCarga, reiniciarPreCargaDaLista (só teste)"
  - "página da Lista: useEstadoDaLista, EsqueletoDeTela no lugar das linhas, aviso de erro com Tentar de novo"
  - "apps/web/CONTEXT.md: 'A casca não espera o estado'"
affects: [18-13, 18-14, 18-15, 18-16, 18-17, 18-18, 18-20]

actuals:
  tokens: 40000
  tasks: 2
  commits: 4

tech-stack:
  added: []
  patterns:
    - "layout Server Component não aguarda o dado: chama a função sem await e passa a Promise a um provider de cliente que a desembrulha com use() dentro do Suspense"
    - "decisões que dependem do dado (redirect, 'Sem acesso') descem para o provider: depois de o fluxo começar, redirect() é do cliente"
    - "pré-carga pelo endereço: a promessa fica num mapa de módulo e o store a consome na primeira volta de carregarLista; falha vira undefined e o pedido é refeito"
    - "teste de componente com use(): montar dentro de act assíncrono, com UMA promessa por teste (use() de promessa nova a cada render suspende de novo)"

key-files:
  created:
    - apps/web/src/dados/pre-carga-da-lista.ts
    - apps/web/src/dados/casca-fatiada.test.tsx
  modified:
    - apps/web/src/app/(shell)/layout.tsx
    - apps/web/src/dados/sessao-provider.tsx
    - apps/web/src/dados/estado-inicial.ts
    - apps/web/src/app/(shell)/estrutura/listas/[lista]/page.tsx
    - apps/web/src/dados/store.ts
    - apps/web/CONTEXT.md

key-decisions:
  - "carregarEstadoInicial cai para GET /estado quando GET /estado/estrutura responde 404 (a api de antes do corte): a web pode subir antes da api (D-18-11) e o store nasce inteiro, como já fazia com os inativos. O plano não pedia a queda; sem ela, publicar a web primeiro derrubaria a casca."
  - "A pré-carga só vale para /estrutura/listas/<id> (e a barra final), não para /configuracoes: a página da Lista não monta lá. A decisão 'uma vez por carregamento' mora no próprio módulo (flag de módulo), não no provider, para o provider poder chamar a cada render sem efeito."
  - "Uma pré-carga que falhou (resposta falha ou rejeição) vira undefined e carregarLista pede de novo; naoEncontrado vale (é a resposta do servidor sobre aquela Lista)."
  - "Enquanto as Tarefas da Lista não chegam a página não afirma nada sobre elas: a contagem do cabeçalho e os indicadores do Financeiro saem (senão apareceria '0 Tarefas')."

patterns-established:
  - "tela de Lista: useEstadoDaLista(lista) antes do return de 'Lista não encontrada'; situação carregando = EsqueletoDeTela, erro = aviso + carregarLista"

requirements-completed: [D-18-01, D-18-02, D-18-03, D-18-04]

duration: 30min
completed: 2026-11-27
plan_head_before: 09b3ac70524f6b80a1b60f6125389874aac32c53
plan_head_after: fc995c25bf359ed876b2957a1592553c6b1a50bc
commits: 4
status: complete

coverage:
  - id: D1
    description: "O layout não espera o estado: o SessaoProvider mostra o fallback do Suspense com a promessa pendente e monta o store em modo fatiado quando ela resolve; semAcesso (aceite do convite ou 'Sem acesso'), indisponivel e semSessao (redirect para /entrar) continuam, dentro do provider"
    requirement: "D-18-01"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/casca-fatiada.test.tsx#SessaoProvider com a promessa da estrutura (D-18-01)"
        status: pass
    human_judgment: false
  - id: D2
    description: "carregarEstadoInicial lê GET /estado/estrutura com Bearer e cache no-store, devolve o estado fatiado, cai para GET /estado no 404 e mapeia 401, 403 e rede fora"
    requirement: "D-18-01"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/casca-fatiada.test.tsx#carregarEstadoInicial (D-18-01)"
        status: pass
    human_judgment: false
  - id: D3
    description: "A página da Lista mostra título e abas na hora e o esqueleto no lugar das linhas até a fatia chegar, sem afirmar 'Nenhuma Tarefa'; chegando a fatia, as linhas entram e o esqueleto sai; o erro mostra o aviso e 'Tentar de novo'"
    requirement: "D-18-02"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/casca-fatiada.test.tsx#a página da Lista com o store fatiado (D-18-02)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Voltar a uma Lista guardada mostra as Tarefas na hora, sem esqueleto e sem pedir de novo quando pronta; obsoleta mostra as linhas e relê em silêncio"
    requirement: "D-18-03"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/casca-fatiada.test.tsx#voltar a uma Lista guardada / voltar a uma Lista obsoleta"
        status: pass
    human_judgment: false
  - id: D5
    description: "Abrir o CRM direto numa Lista pede a fatia antes de a estrutura resolver; a página consome a pré-carga sem pedir de novo; pré-carga que falhou é refeita; fora de uma Lista nada é pedido"
    requirement: "D-18-01"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/casca-fatiada.test.tsx#a Lista do endereço pedida junto com a estrutura (D-18-01)"
        status: pass
    human_judgment: false
  - id: D6
    description: "Com outro Membro gravando, a Lista aberta muda sozinha na próxima pergunta da revisão, relendo estrutura e Lista e sem GET /estado"
    requirement: "D-18-04"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/casca-fatiada.test.tsx#outro Membro gravando"
        status: pass
    human_judgment: false
  - id: D7
    description: "npm run build -w @n1/web passa, com a fronteira Suspense ainda cobrindo useSearchParams da casca"
    verification:
      - kind: command
        ref: "npm run build -w @n1/web"
        status: pass
    human_judgment: false
  - id: D8
    description: "O esqueleto da casca aparece antes do dado no navegador e o fluxo realmente sai antes da resposta do Espaço (streaming do Next 16 em produção na Vercel); o ganho de tempo percebido"
    verification: []
    human_judgment: true
    rationale: "Os testes provam o desenho (Suspense, use(), ordem das chamadas), não o tempo nem o streaming real; a conferência é do <human-check> do fim da fase (api do Degrau 2 local, esqueleto antes do dado, Contas a pagar com título e abas na hora)."
---

# Phase 18 Plan 12: A casca que não espera o estado e a Lista com esqueleto Summary

**A casca sobe sem esperar o Espaço: o layout começa `GET /estado/estrutura` sem `await` e entrega a `Promise` ao `SessaoProvider`, que a desembrulha com `use()` dentro do `Suspense` do layout; a página da Lista mostra título e abas da estrutura na hora, o esqueleto no lugar das linhas, e a Lista do endereço é pedida junto com a estrutura.**

## Performance

- **Duration:** 30 min
- **Started:** 2026-11-27T11:44Z (aprox.)
- **Completed:** 2026-11-27T12:14Z
- **Tasks:** 2 (a 1 é o traçador)
- **Files modified:** 8 (2 criados)

## Accomplishments

- `layout.tsx` não faz mais `await` do estado: `usuarioAtual()` continua antes do `<Suspense>` (redirect HTTP de verdade, T-18-40), `carregarEstadoInicial()` começa sem `await`. O `EsqueletoDaCasca`, que antes nunca aparecia, agora é o que o servidor entrega até a estrutura chegar.
- `SessaoProvider` recebe `inicialPromise` e usa `use()`; os três desfechos que o layout decidia (`semSessao` com `redirect("/entrar")`, `semAcesso` com o aceite do convite ou "Sem acesso", `indisponivel`) moram nele. O token continua só em `estado-inicial.ts` (`server-only`): a promessa carrega só o `EstadoInicial` (T-18-41).
- `carregarEstadoInicial` lê `GET /estado/estrutura` (`no-store`, Bearer) e o store nasce fatiado; o 404 cai para `GET /estado`.
- Página da Lista: `useEstadoDaLista(lista)`; `carregando` troca o corpo por `EsqueletoDeTela` (`quadro` no Quadro, `tabela` nas demais), `erro` mostra o aviso e "Tentar de novo" (`carregarLista`), e a Lista guardada volta sem esqueleto.
- `pre-carga-da-lista.ts`: quem abre o CRM em `/estrutura/listas/<id>` tem a fatia pedida no mesmo instante da estrutura; `carregarLista` a consome (e pede de novo se ela falhou).
- `apps/web/CONTEXT.md` ganhou "A casca não espera o estado".

## Task Commits

1. **Task 1 (traçador), RED:** `7e02c5a` (`test`) — 11 casos: provider, `carregarEstadoInicial`, página da Lista
2. **Task 1, GREEN:** `d874cc2` (`feat`) — layout, provider, estado inicial, página da Lista
3. **Task 2, RED:** `34c7435` (`test`) — pré-carga, volta na hora, mudança de outro Membro (com o esqueleto vazio de `pre-carga-da-lista.ts`, para o teste falhar na asserção e não na importação)
4. **Task 2, GREEN:** `fc995c2` (`feat`) — pré-carga, consumo em `carregarLista`, CONTEXT.md

**Tracer gate:** a `<verify>` do traçador foi rodada de novo de ponta a ponta depois do commit (vitest, `tsc --noEmit`, eslint) e passou; modo `end-of-phase`, sem `<human-check>` no traçador, então sem checkpoint.

## TDD Gate Compliance

RED e GREEN presentes nas duas Tasks (`test(18-12)` antes de `feat(18-12)`). RED da Task 1: 10 dos 11 casos falharam (o provider ainda recebia `inicial`, não `inicialPromise`); RED da Task 2: 3 dos 5 casos novos falharam na asserção (a pré-carga não pedia nada). Os outros dois casos da Task 2 (Lista obsoleta que volta com as linhas, e a mudança de outro Membro) já passavam no RED porque exercitam o que o 18-11 e a Task 1 entregaram; eles entram como prova de integração de D-18-03 e D-18-04 pela página, não como RED. A avaliação semântica foi feita pela leitura da saída do vitest (asserções de chamadas e de texto), sem registro para `gsd check tdd-red-evidence` (o modo `tdd_mode` do projeto não foi exigido pelo orquestrador).

## Files Created/Modified

- `apps/web/src/app/(shell)/layout.tsx` — a casca sem `await` do estado
- `apps/web/src/dados/sessao-provider.tsx` — `use(inicialPromise)`, ramos de acesso, pré-carga
- `apps/web/src/dados/estado-inicial.ts` — carga por `/estado/estrutura`, queda para `/estado`
- `apps/web/src/dados/pre-carga-da-lista.ts` — novo
- `apps/web/src/dados/store.ts` — `carregarLista` consome a pré-carga
- `apps/web/src/app/(shell)/estrutura/listas/[lista]/page.tsx` — `useEstadoDaLista`, esqueleto, erro
- `apps/web/src/dados/casca-fatiada.test.tsx` — novo, 17 casos
- `apps/web/CONTEXT.md`

## Decisions Made

Ver `key-decisions` no cabeçalho. A mais relevante: a queda para `GET /estado` no 404 da estrutura, que mantém a web publicável antes da api.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical functionality] Queda para `GET /estado` quando a api não conhece `/estado/estrutura`**
- **Found during:** Task 1
- **Issue:** o plano trocava a carga para `/estado/estrutura` sem tratar a api de antes do corte (404); publicar a web antes da api deixaria a casca em "Servidor indisponível". O 18-11 e a D-18-11 já tratam a mesma situação nos inativos.
- **Fix:** 404 da estrutura repete a leitura em `GET /estado`, sem `fatiado`; o store nasce inteiro.
- **Files modified:** `apps/web/src/dados/estado-inicial.ts`
- **Verification:** caso "a api de antes do corte (404 na estrutura) cai para GET /estado" em `casca-fatiada.test.tsx`
- **Commit:** `d874cc2`

**2. [Rule 1 - Bug] A contagem do cabeçalho e os indicadores do Financeiro mostrariam "0 Tarefas"/zeros com a fatia a caminho**
- **Found during:** Task 1
- **Issue:** com o store fatiado, `todas` é vazio até a fatia chegar; o título "0 Tarefas" afirmaria o que ainda não se sabe.
- **Fix:** `meta` e `FinanceIndicators` só aparecem fora do `carregando`.
- **Files modified:** `apps/web/src/app/(shell)/estrutura/listas/[lista]/page.tsx`
- **Commit:** `d874cc2`

**Total deviations:** 2 auto-fixed (1 Rule 2, 1 Rule 1). **Impact:** nenhuma mudança de escopo; a primeira protege a ordem de publicação.

Detalhes menores, sem ser desvio: a pré-carga só casa `/estrutura/listas/<id>` (sem `/configuracoes`), mais estrita que o `^/estrutura/listas/([^/]+)` do plano; a flag "uma vez por carregamento" fica no módulo da pré-carga, não no provider; `reiniciarPreCargaDaLista` é exportada só para teste.

## Issues Encountered

- `use()` de uma promessa nativa nunca retomava dentro do `waitFor` do Testing Library: os testes montam dentro de `await act(async () => ...)` e usam UMA promessa por teste (uma promessa nova a cada `rerender` suspenderia de novo).
- `eslint react-hooks/immutability` recusou atribuir ao objeto da sonda durante a renderização do teste; a atribuição foi para um `useEffect`.

## Known Stubs

Nenhum.

## Threat Flags

Nenhum. A superfície nova é a que o plano já listava (T-18-40, T-18-41): o token continua só em `estado-inicial.ts` (`server-only`) e no transporte do navegador; o `redirect` HTTP antes do `Suspense` e o do cliente dentro do provider cobrem a sessão.

## Next Phase Readiness

**Atenção para os próximos planos (13 em diante):** a partir deste commit a casca autenticada nasce em modo fatiado (a web passa `fatiado` por `GET /estado/estrutura`). Qualquer tela que ainda leia `state.tasks` de várias Listas (Início, Minhas Tarefas, Busca, Notificações, painéis, Financeiro fora das Listas) enxerga só a estrutura e as Listas abertas até ser migrada; é o trabalho dos planos 18-13 a 18-18, e nenhum teste da web falha por isso (todos usam o modo inteiro ou o fatiado de teste). Não há `GET /estado/estrutura` em produção até a publicação única do 18-20: antes dela, a queda para `GET /estado` mantém a casca de pé.

**Não medido:** o custo do `structuredClone` no navegador com as fatias guardadas (herdado do 18-11) e o streaming real do Next 16 na Vercel ficam para o `<human-check>` do fim da fase e para o gate 18-20.

Pronto para o 18-13.

## Self-Check: PASSED

- `apps/web/src/dados/pre-carga-da-lista.ts` e `apps/web/src/dados/casca-fatiada.test.tsx` existem; commits `7e02c5a`, `d874cc2`, `34c7435`, `fc995c2` são ancestrais de HEAD.
- Critérios de aceitação: `await carregarEstadoInicial` = 0; `await usuarioAtual` = 1; `/estado/estrutura` = 2 e `cache: "no-store"` = 2 em `estado-inicial.ts`; `useEstadoDaLista` = 3 e `EsqueletoDeTela` = 4 na página; `consumirPreCarga` = 2 no store; `preCarregarListaDoEndereco` = 2 no provider.
- Verificação: `vitest` (casca-fatiada, store-parcial, store: 102 passam; web inteiro: 156 arquivos, 1751 testes), `tsc --noEmit`, eslint dos arquivos tocados e `npm run build -w @n1/web` passam, sem aviso de `useSearchParams`.
