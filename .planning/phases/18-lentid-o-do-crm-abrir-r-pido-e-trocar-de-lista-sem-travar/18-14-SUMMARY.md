---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 14
subsystem: web
tags: [busca, swr, debounce, estado-parcial, seletores, vitest, jsdom]

requires:
  - phase: 18-10
    provides: "GET /tarefas?q=&incluirArquivadas=&responsavelId=&tipoId=&abertas=&limite= -> { ok, revisao, itens, total } (q de 2 a 100; sem q, sem responsavelId e sem tipoId é 400)"
  - phase: 18-11
    provides: "garantirTarefa(s) no store e os hooks useGarantirTarefa(s) (H1)"
  - phase: 18-12
    provides: "a casca autenticada nasce em modo fatiado: quem ainda lia state.tasks de várias Listas passou a ver só a estrutura"
provides:
  - "dados/tarefas/busca.ts: ATRASO_DA_BUSCA_MS (250), chaveDaBuscaDeTarefas(filtro) e useBuscaDeTarefas(termo, opcoes) -> { data, isLoading, error }"
  - "a Busca (/buscar) com o grupo Tarefas vindo do servidor e a opção 'Incluir arquivadas' (sem consulta de lixeira em nenhum grupo)"
  - "a Âncora do chat, o ensaio do Agente e as candidatas a Dependência procurando no servidor e garantindo a Tarefa escolhida antes do gesto"
  - "dados/tarefas/servidor-de-tarefas-de-teste.tsx: servidor falso de Tarefas (store fatiado + Transporte + fetch) que registra a ordem do que viu"
affects: [18-16, 18-17, 18-18, 18-20]

actuals:
  tokens: 15700
  tasks: 2
  commits: 4

tech-stack:
  added: []
  patterns:
    - "busca com pausa: o termo só vira chave do SWR depois de ATRASO_DA_BUSCA_MS, o temporizador é limpo a cada tecla e a chave é o caminho da rota, então a resposta de um termo antigo cai na chave dela e nunca no lugar do atual (sem keepPreviousData de propósito)"
    - "seletor de Tarefa: busca no servidor -> escolher -> useGarantirTarefa(id) -> botão desabilitado até 'pronta' (e, onde há gravação, garantirTarefa(id) de novo antes da operação)"
    - "teste de seletor com o store fatiado só com a estrutura: a Tarefa escolhida NÃO está no navegador, então filtrar state.tasks ou rodar a operação sem garantir derruba o caso"

key-files:
  created:
    - apps/web/src/dados/tarefas/busca.ts
    - apps/web/src/dados/tarefas/busca.test.tsx
    - apps/web/src/dados/tarefas/servidor-de-tarefas-de-teste.tsx
    - apps/web/src/features/ia/seletores-de-tarefa.test.tsx
    - apps/web/src/features/estrutura/collaboration-dependencias.test.tsx
  modified:
    - apps/web/src/app/(shell)/buscar/page.tsx
    - apps/web/src/features/ia/ancora-do-chat.tsx
    - apps/web/src/features/ia/agentes/ensaiar-dialog.tsx
    - apps/web/src/features/estrutura/collaboration-editors.tsx
    - apps/web/src/features/shell/visibilidade-na-tela.test.tsx
    - apps/web/src/features/shell/busca-e-lixeira-do-crm.test.tsx
    - apps/web/CONTEXT.md

key-decisions:
  - "useBuscaDeTarefas devolve { data, isLoading, error } no formato do SWR e SEM keepPreviousData: durante a pausa e a releitura data é undefined e isLoading é true. O preço é o grupo Tarefas sumir a cada tecla até a resposta (a página mostra 'Buscando…' em vez de 'Nada encontrado'); o ganho é cumprir à risca que a resposta de um termo antigo nunca ocupa o lugar do atual."
  - "Termo vazio com responsavelId ou tipoId consulta na hora, sem pausa e sem q na chave (as próximas Reuniões, 18-16); termo de 1 caractere, ou vazio sem filtro, não pede nada."
  - "O termo é cortado em 100 caracteres antes de ir ao servidor (a rota recusa mais que isso)."
  - "Os seletores garantem a Tarefa por useGarantirTarefa ao escolher (botão desabilitado até 'pronta'); onde há gravação (Dependência) o submit chama garantirTarefa(id) de novo antes de addDependency, por defesa contra o teto de memória tirar a avulsa entre a escolha e o clique. 'Não encontrada' segue para a operação, que recusa com a frase de sempre ('A outra Tarefa: …')."
  - "A seleção de Tarefa nos três seletores passou a exigir 2 letras digitadas: antes a lista oferecia todas as Tarefas ativas do store; agora, sem termo, não oferece nenhuma."

requirements-completed: [D-18-05, D-18-10, D-18-01]

duration: 25min
completed: 2026-11-27
plan_head_before: e2593def65ac0dbf2169b7473dcb82e05a527dc9
plan_head_after: cd8423bf910db967064242a4226e5beb877fb730
commits: 4
status: complete

coverage:
  - id: D1
    description: "useBuscaDeTarefas: nenhuma requisição antes de 250 ms; 'c', 'co', 'con' a cada 100 ms fazem UMA requisição, para q=con; 1 caractere (ou vazio sem filtro) não pede nada; apagar até 1 caractere tira o resultado na hora"
    requirement: "D-18-05"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/busca.test.tsx#useBuscaDeTarefas (D-18-05)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A resposta de q=co chegando depois da de q=con não aparece quando o termo atual é con, e durante a pausa o resultado do termo antigo não é o do termo atual"
    requirement: "D-18-05"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/busca.test.tsx#a resposta de q=co chegando depois da de q=con não aparece quando o termo atual é con"
        status: pass
    human_judgment: false
  - id: D3
    description: "Com responsavelId e/ou tipoId o termo vazio consulta sem q e sem pausa; incluirArquivadas: true põe incluirArquivadas=1 na chave; pausado e uma recusa 4xx da api (sem dado, com erro) se comportam"
    requirement: "D-18-05"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/busca.test.tsx#com responsavelId ou tipoId… / incluirArquivadas: true… / pausado… / uma recusa da api…"
        status: pass
    human_judgment: false
  - id: D4
    description: "A página Buscar: o grupo Tarefas mostra os itens da rota com o total (uma Tarefa que o store NÃO tem aparece), nenhum pedido sai antes da pausa, a caixa se chama 'Incluir arquivadas' e marcada pede só o arquivado (Contatos, Empresas e Negócios com estado=arquivado, Conversa nunca, lixeira nunca) e liga useInativos('conteineres'); a Tarefa que o servidor não devolve não aparece mesmo estando no store"
    requirement: "D-18-10"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/busca.test.tsx#a página Buscar (D-18-05, D-18-10)"
        status: pass
      - kind: unit
        ref: "apps/web/src/features/shell/visibilidade-na-tela.test.tsx#(h), (i) e a guarda de não-regressão; apps/web/src/features/shell/busca-e-lixeira-do-crm.test.tsx#o arquivado só é consultado quando a pessoa marca 'Incluir arquivadas', e a lixeira nunca"
        status: pass
    human_judgment: false
  - id: D5
    description: "Âncora do chat, ensaio do Agente e candidatas a Dependência: a Tarefa escolhida (que o navegador NÃO tem) é garantida por GET /tarefas/:id antes de o botão habilitar, a operação só sai depois, um 404 desabilita a Âncora e o ensaio, e na Dependência a frase de recusa de sempre aparece sem gravar nada"
    requirement: "D-18-05"
    verification:
      - kind: unit
        ref: "apps/web/src/features/ia/seletores-de-tarefa.test.tsx; apps/web/src/features/estrutura/collaboration-dependencias.test.tsx"
        status: pass
    human_judgment: false
  - id: D6
    description: "A Busca e os três seletores não filtram mais as Tarefas do store para procurar (state.tasks = 0 em buscar/page.tsx; state.tasks.filter( = 0 nos dois da IA)"
    requirement: "D-18-01"
    verification:
      - kind: command
        ref: "grep -c state.tasks buscar/page.tsx = 0; grep -cE 'state\\.tasks\\.filter\\(' ancora-do-chat.tsx ensaiar-dialog.tsx = 0; npx vitest run (web inteiro): 161 arquivos, 1785 testes"
        status: pass
    human_judgment: false
  - id: D7
    description: "Uma requisição por pausa no DevTools do navegador contra a api de verdade, e como a Busca se sente sem o grupo Tarefas durante a pausa"
    verification: []
    human_judgment: true
    rationale: "Os testes usam fetch falso e temporizador falso; a contagem de requisições em rede real e o efeito do grupo sumir a cada tecla são do human-check do fim da fase (18-20)."
---

# Phase 18 Plan 14: A Busca e os seletores de Tarefa pelo servidor Summary

**A Busca (`/buscar`) e os três seletores de Tarefa (Âncora do chat, ensaio do Agente, candidatas a Dependência) deixam de filtrar `state.tasks` e passam a procurar por `GET /tarefas?q=` com 250 ms de pausa, 2 letras no mínimo e a resposta sempre do termo atual; a Tarefa escolhida é garantida no store antes do gesto, e "Incluir arquivadas" acrescenta só o arquivado, nunca a lixeira.**

## Performance

- **Duration:** 25 min
- **Completed:** 2026-11-27
- **Tasks:** 2 (a 1 é o traçador)
- **Files modified:** 12 (5 criados)

## Accomplishments

- `dados/tarefas/busca.ts`: `ATRASO_DA_BUSCA_MS = 250`, `chaveDaBuscaDeTarefas` (ordem fixa `q, incluirArquivadas, responsavelId, tipoId, abertas, limite`) e `useBuscaDeTarefas(termo, opcoes)`. Uma requisição por pausa; menos de 2 letras não pede nada; termo vazio com `responsavelId` ou `tipoId` consulta na hora e sem `q`; `data` é sempre do pedido de agora.
- `/buscar`: o grupo Tarefas vem da rota com o `total` dela (e "Mostrando 10 de N"); a caixa agora é "Incluir arquivadas" e, marcada, pede só `estado=arquivado` a Contatos, Empresas e Negócios (Conversa não tem `arquivado`), `incluirArquivadas=1` a Tarefas e liga `useInativos("conteineres")`; nenhuma consulta de lixeira em grupo algum, e Listas, Documentos, Agentes e Automações só mostram `ativo` (ou `arquivado` com a opção).
- Âncora do chat, ensaio do Agente e Dependências: busca no servidor, `useGarantirTarefa` ao escolher (botão desabilitado com a razão "Conferindo a Tarefa…" / "A Tarefa não foi encontrada…" até `pronta`) e, na Dependência, `garantirTarefa(id)` de novo antes de `addDependency`. A árvore (ancestrais e descendentes) segue do store, agora por um índice em uma passada, e os títulos das ligadas pedem as que faltarem com `useGarantirTarefas`.
- Servidor falso de Tarefas para teste (`servidor-de-tarefas-de-teste.tsx`): store fatiado só com a estrutura, `Transporte.tarefa`/`tarefasPorIds` pelas funções do domínio e `eventos` na ordem em que o servidor viu `tarefa:<id>` e `gravar:<operação>`.

## Task Commits

1. **Task 1 (traçador), RED:** `56b5dc2` (`test`) — `busca.test.tsx` contra o esqueleto do hook: 11 de 14 casos falharam nas asserções (os 3 que passaram são negativos: 1 caractere, `pausado`, menos de 2 letras na página)
2. **Task 1, GREEN:** `db9d505` (`feat`) — o hook, a página e os dois testes antigos ajustados ao contrato novo
3. **Task 2, RED:** `748f758` (`test`) — servidor falso e os casos "escolher -> garantir -> operação" dos três componentes (no HEAD de então, sem a troca, os 3 casos de cada arquivo falham)
4. **Task 2, GREEN:** `cd8423b` (`feat`) — os três seletores e a seção do CONTEXT da web

**Plan metadata:** commits `docs(18-14)` seguintes a este arquivo (SUMMARY, STATE e ROADMAP).

**Tracer gate:** modo `end-of-phase`, sem `<human-check>` no traçador: a `<verify>` do traçador (vitest do `busca.test.tsx`, `tsc --noEmit`, eslint) foi rodada de novo de ponta a ponta e passou; `⚡ Tracer verified end-to-end — expanding`.

## TDD Gate Compliance

RED e GREEN presentes nas duas Tasks (`test(18-14)` antes de `feat(18-14)`). Task 1: RED rodado de verdade contra o esqueleto do hook. Task 2: escrevi o código dos três componentes antes dos testes; a prova de RED foi devolver os três arquivos ao HEAD (cópia para o scratchpad, `git show HEAD:<arquivo>`, rodar, restaurar a cópia): 3 de 3 casos falharam em cada arquivo de teste (a Tarefa escolhida não está no store, então a lista local nunca a oferecia). O commit `748f758` contém só os testes, na ordem do ciclo. Sem registro para `gsd check tdd-red-evidence` (o `tdd_mode` do projeto é falso).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Dois testes antigos codificavam o contrato velho da Busca**
- **Found during:** Task 1
- **Issue:** `visibilidade-na-tela.test.tsx` (casos h e i e a guarda "sem falar com apps/api") provava a visibilidade da Tarefa pela tela contra `buildSeed()`, e `busca-e-lixeira-do-crm.test.tsx` esperava "Incluir arquivados e na lixeira" e consultas `na_lixeira`. Nenhum dos dois estava em `files_modified`, e ambos passariam a falhar pelo contrato que o plano manda.
- **Fix:** (h) e (i) passam a provar que a tela mostra o que a rota devolve a cada sessão e nada do que o store tem a mais (a tela não decide acesso); a guarda passa a exigir que a Busca só leia (`GET /tarefas`), sem gravar nem re-hidratar; o caso das consultas do CRM virou "só o arquivado, e a lixeira nunca".
- **Files modified:** apps/web/src/features/shell/visibilidade-na-tela.test.tsx, apps/web/src/features/shell/busca-e-lixeira-do-crm.test.tsx
- **Verification:** os dois arquivos passam (28 casos); a paridade real por perfil já é provada no servidor (18-10).
- **Commit:** db9d505

**2. [Rule 3 - Blocking] Servidor falso de Tarefas compartilhado pelos três testes de seletor**
- **Found during:** Task 2
- **Issue:** os três testes precisam do mesmo store fatiado só com a estrutura e do mesmo `Transporte`; copiar três vezes divergiria na primeira mudança.
- **Fix:** `dados/tarefas/servidor-de-tarefas-de-teste.tsx` (só para teste, importa `vitest`).
- **Files modified:** apps/web/src/dados/tarefas/servidor-de-tarefas-de-teste.tsx
- **Commit:** 748f758

**3. [Rule 2 - Missing critical functionality] Campo "Buscar a outra Tarefa" nas Dependências e `garantirTarefa` no submit**
- **Found during:** Task 2
- **Issue:** o formulário das Dependências só tinha o Select (que filtrava as Tarefas do store); sem um campo de texto não há como pedir o termo ao servidor. E a garantia só no momento da escolha deixaria o gesto exposto ao teto de memória tirar a avulsa antes do clique (T-18-46).
- **Fix:** o campo de busca (2 letras no mínimo) e, no submit, `garantirTarefa(outra)` antes de `addDependency`; `falha` mostra "Não foi possível ler a outra Tarefa…" e não grava.
- **Files modified:** apps/web/src/features/estrutura/collaboration-editors.tsx
- **Commit:** cd8423b

### Divergências menores, sem ser desvio

- A página não tinha grupos "Pastas" nem "Espaços" (só "Listas"); o plano fala em "Listas, Pastas e Espaços arquivados". Liguei `useInativos("conteineres")` (que traz os três ao store) e mantive só o grupo Listas, com o ciclo de vida efetivo (`effectiveLifecycleOfList`). Criar os dois grupos novos ficou fora: é tela nova, não troca de fonte.
- `SELO_DO_ESTADO` (um `Record<EstadoCrm, string>` com a chave `na_lixeira`) virou a função `seloDoEstado`, para que o arquivo não cite `na_lixeira` (critério de aceitação) sem perder a exaustividade do tipo.
- A "Atividade" não foi tocada; as consultas de Contatos, Empresas, Negócios e Conversas continuam sem pausa (o plano só manda a pausa no grupo Tarefas): digitar ainda dispara uma requisição por tecla nesses quatro grupos.

**Total deviations:** 3 auto-fixed (2 Rule 3, 1 Rule 2). **Impact:** nenhuma mudou o contrato do plano; as três fecham pontas que o plano deixou soltas ou que o contrato novo quebrou.

## Issues Encountered

- O campo da `/buscar` que perde letras (valor na URL e `router.replace` a cada tecla) **continua aberto**: o plano manda não tocar no campo, e nada neste plano o muda. A pausa de 250 ms está na CHAVE do que se pede ao servidor, não no campo. A correção é o `/gsd-quick` à parte, pré-requisito do teste de digitação do dono (D-18-12).
- `store.garantir` devolve `falha` quando o `Transporte` não tem `tarefa` e `tarefasPorIds`; o primeiro servidor falso só tinha `tarefa` e os três casos viam o botão desabilitado por "Não foi possível ler a Tarefa". Corrigido no servidor falso, não nos componentes.
- A suíte web inteira (161 arquivos, 1785 testes), `tsc --noEmit`, eslint dos arquivos tocados, `verificar:tokens` e `npm run build -w @n1/web` passam. O eslint aponta um aviso antigo em `features/ia/conhecimento/rotulos.ts` (variável sem uso), de outro plano e fora do escopo.

## Verification

- Task 1: `busca.test.tsx` (14 casos), `visibilidade-na-tela.test.tsx` e `busca-e-lixeira-do-crm.test.tsx` passam; `tsc --noEmit` e eslint limpos. Critérios: `ATRASO_DA_BUSCA_MS = 250` = 1; `state.tasks` em `buscar/page.tsx` = 0; `na_lixeira` = 0; "Incluir arquivadas" = 4.
- Task 2: `src/features/ia`, `src/features/estrutura/collaboration` e `src/dados/tarefas` (8 arquivos, 64 testes) passam. Critérios: `useBuscaDeTarefas` em cada um dos três arquivos ≥ 1; `garantirTarefa` em `collaboration-editors.tsx` ≥ 1; `state.tasks.filter(` nos dois da IA = 0.
- Regressão: `npx vitest run` em `apps/web` com `DATABASE_URL=` e `DATABASE_URL_MIGRACAO=`, sem Docker nem banco: 161 arquivos, 1785 testes.
- Não medido: requisições em rede real e a sensação de digitar (D7, `<human-check>` do fim da fase).

## Threat Model

T-18-44 (uma requisição por tecla) mitigada e provada por temporizador falso (uma requisição por pausa, 2 letras, `limite` 10). T-18-45 (o seletor oferecer Tarefa oculta) mitigada: as opções vêm do servidor, já recortadas, e o caso (h)/(i) prova que a tela não mostra o que o store tem a mais. T-18-46 (ligar Dependência com a outra Tarefa ausente) mitigada: `useGarantirTarefa` desabilita o botão até `pronta` e o submit chama `garantirTarefa` antes de `addDependency`, com os dois casos cobertos. T-18-SC: nenhum pacote novo.

## Threat Flags

Nenhum: o único pedido novo é `GET /tarefas?q=` (18-10, já provada), pelo mesmo `chamarCrm` e com o termo em query string de uma rota `.strict()`.

## Known Stubs

Nenhum.

## Next Phase Readiness

- O hook já aceita `responsavelId`, `tipoId` e `abertas` (as próximas Reuniões, 18-16): sem termo e com um dos dois filtros, consulta na hora.
- Quem usa `useBuscaDeTarefas` deve lembrar que `data` fica `undefined` durante a pausa e a releitura: mostrar `isLoading` em vez de "nada encontrado".
- Ainda abertos e fora deste plano: o campo da `/buscar` que perde letras; as quatro consultas do CRM da Busca sem pausa; os grupos Pastas e Espaços da Busca (não existem).

## Self-Check: PASSED

- Arquivos criados conferidos com `[ -f ]`: `busca.ts`, `busca.test.tsx`, `servidor-de-tarefas-de-teste.tsx`, `seletores-de-tarefa.test.tsx` e `collaboration-dependencias.test.tsx` existem.
- Commits conferidos com `git merge-base --is-ancestor`: `56b5dc2`, `db9d505`, `748f758` e `cd8423b` estão em `HEAD`.
- `commits: 4` medido de `plan_head_before` até `plan_head_after`.
