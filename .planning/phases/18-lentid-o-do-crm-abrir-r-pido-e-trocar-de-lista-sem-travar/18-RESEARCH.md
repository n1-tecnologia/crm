# Phase 18: Lentidão do CRM: abrir rápido e trocar de Lista sem travar - Research

**Researched:** 2026-11-26
**Domain:** carga e leitura do `DataState` por Espaço (Fastify + Postgres `plataforma.registros` + store zustand + Next 16 App Router). Fase de investigação de código, não de biblioteca: **nenhum pacote novo**.
**Confidence:** MEDIUM-HIGH. O desenho do servidor e as medidas de CPU são verificados em código e em Postgres local; o que NÃO foi possível medir aqui (Vercel, rede API→Vercel→navegador, renderização no Chrome, composição real de produção) está marcado `[ASSUMED]` e vira tarefa do Wave 0.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-18-01:** A primeira carga traz só a **estrutura + a Lista da tela aberta**. Estrutura = Espaços, Pastas, Listas, Membros, Status, Campos e o que a barra lateral precisa. As Tarefas vêm só da Lista aberta (o que o relato pede e o padrão por recurso do CRM novo, Fase 7). — **Reversibility:** costly — 25 arquivos da web leem `.tasks` hoje; desfazer o recorte é religar todos ao estado inteiro.
- **D-18-02:** Ao clicar numa Lista cujas Tarefas ainda não chegaram, a tela da Lista **já aparece com esqueleto** (título, colunas e visões na hora; as linhas entram quando chegam). Reaproveitar `EsqueletoDaCasca` e `@/design/esqueletos`.
- **D-18-03:** Uma Lista **já aberta nesta sessão volta na hora e atualiza por baixo**: as Tarefas já baixadas aparecem imediatamente e uma releitura silenciosa confere se mudou algo. O vai e vem do dia a dia (Contas a pagar, Solicitações, Contas a receber) não espera. O custo aceito é memória crescendo conforme a Mary abre Listas. Planejar um teto razoável (ver Claude's Discretion).
- **D-18-04:** Quando outro Membro grava, a tela **relê só o que a Mary está vendo** (estrutura, a Lista aberta e as Listas guardadas quando ela voltar a elas), em vez de recarregar o Espaço inteiro. O comportamento visível (a mudança aparece sozinha, em até ~5 s) não muda; hoje o `GET /estado/revisao` (5 s) dispara a releitura do `/estado` inteiro.
- **D-18-05:** A **Busca** passa a ser feita **no servidor**: a Mary digita, a API procura e devolve só os acertos, respeitando o que o Membro pode ver (`memberSeesTask`, que hoje roda no `GET /estado` e em `buscar/page.tsx`). Molde: `useBuscaNoCrm`. Com atraso curto ao digitar. — **Reversibility:** costly — define o contrato de uma rota nova de consulta de Tarefas.
- **D-18-06:** As páginas de **Espaço e de Pasta** (`estrutura/espacos/[espaco]/page.tsx`, `estrutura/pastas/[pasta]/page.tsx`) mostram **só as Listas, Subpastas e contagens** (quantas Tarefas e quantas abertas); as Tarefas vêm ao abrir a Lista. A visão agregada de Tarefas de várias Listas, se existir hoje nessas páginas, **some ou passa a ser pedida** — a pesquisa lê o que elas mostram hoje e confirma o corte antes de planejar. Contagens vêm do servidor, sem baixar Tarefas.
- **D-18-07:** **Compartilhadas comigo** (barra lateral, sempre visível, `features/shell/compartilhadas-comigo.tsx`) vem **na abertura**, junto com a estrutura (é um conjunto pequeno). As telas de uso raro que olham Tarefas de várias Listas (**Lixeira, tags e campos em Configurações, Aprovações da IA, Reuniões**) **pedem os dados ao servidor só quando abrem**, com esqueleto.
- **D-18-08:** Uma Tarefa aberta **direto por link** (resultado da Busca, Notificação, menção) carrega **só aquela Tarefa, pelo id** (subtarefas, checklist, comentários e anexos dela). A Lista dela só carrega se a Mary navegar para ela.
- **D-18-09:** Tarefas, Listas e Pastas **arquivadas ou na lixeira ficam fora da carga normal**. Um interruptor **"mostrar arquivadas"** na Lista e a tela **Lixeira** (`configuracoes/lixeira/page.tsx`) pedem ao servidor só quando abertos. Molde: `GET /<recurso>?estado=na_lixeira` do CRM novo (Fase 15, UCR-07). Efeito colateral aceito: arquivar Listas importadas deixa de ser necessário para aliviar a carga.
- **D-18-10:** A **Busca por padrão só traz o que está ativo**, com a opção **"incluir arquivadas"**. Itens na lixeira ficam só na tela Lixeira.
- **D-18-11:** **Dois degraus**, cada um uma publicação separada (API na VM pelo `publicar.sh` do dono; web na Vercel). **Degrau 1:** cache da hidratação (passo 2 da Fase 13: pular a releitura quando a revisão que a trava devolve não mudou, que acelera leitura e gravação) e arquivados e lixeira fora da carga (D-18-09), sem mexer nas 25 telas. **Degrau 2:** estrutura + Lista aberta, rotas de Tarefas por Lista, Busca no servidor e as telas das D-18-05 a D-18-08.
- **D-18-12:** A fase fecha com **medida em produção, pelo dono**, nas 4 telas do relato (Contas a pagar, Solicitações de pagamento, Contas a receber, Backlog): **abrir em até 3 s e trocar de Lista em menos de 1 s**, mais um teste de digitação na Busca. Antes disso, um **gate local** com um banco de ~6.500 Tarefas sintéticas (ou a cópia de `~/n1-ensaio`, se servir). Mesmo teste do relato: Chrome, conta de administrador, 6.504 Tarefas reais.
- **D-18-13:** **Aproximar a API do banco fica fora da fase** (passo 3 da Fase 13, decisão de infra do dono: API em Chicago, banco em Oregon, ~52 ms por ida). A fase **mede** e registra, por leitura, o número de idas e o tempo (o log `idasEVoltas` e o tempo de `hidratar` já existem na gravação), para o dono decidir a mudança com dado na mão. A fase não depende de a infra mudar para fechar.

(Também travado em CONTEXT `<specifics>`/`<code_context>`: **não mudar o formato do `DataState` nem as operações do domínio** (D-DEC-06); **sem migração de tabela** — Tarefas ficam em `plataforma.registros`, lidas por `list_id`; código da fase sai de **ramo próprio a partir da `n1/main`**; a publicação é do dono.)

### Claude's Discretion
O dono escolheu a opção recomendada em todas as perguntas; nenhuma ficou como "você decide". Ficam para a pesquisa e o planejamento, dentro dos limites acima:
- Formato das rotas novas (`/listas/:id/tarefas`, `/tarefas/:id`, consulta de busca, contagens), paginação e ordenação no servidor.
- Tamanho máximo e política de descarte das Listas guardadas na memória (D-18-03).
- Atraso (debounce) da Busca no servidor e quantidade de acertos por resposta.
- Como o cache de hidratação é invalidado (por revisão) e onde mora (processo da API).
- Como o store da web passa a conviver com um `DataState` **parcial** (ver Specifics, risco 1).

### Deferred Ideas (OUT OF SCOPE)
- A busca que perde letras (`buscar/page.tsx:183-196`) — `/gsd-quick` (campo local com atraso é pré-requisito natural de D-18-05; fazer antes ou junto do degrau 2).
- Barra lateral: largura ajustável e nome completo ao passar o mouse — `/gsd-quick`.
- Documento (Doc) dentro de Espaços e Pastas — `/gsd-spec-phase` antes.
- Marcos Paulo sem login; "Esqueci a senha" leva a localhost — passos do dono.
- Aproximar a API do banco (passo 3 da Fase 13) — infra do dono; a fase só mede (D-18-13).
- A conta `ferramentas@` sem nome — detalhe menor.
</user_constraints>

<phase_requirements>
## Phase Requirements

Nenhum ID de requisito mapeado (TBD no ROADMAP). A fase cobre as decisões D-18-01..D-18-13; o planejador deve criar IDs locais (ex.: LEN-01..) a partir da tabela abaixo.

| Decisão | Descrição | Research Support |
|---|---|---|
| D-18-01/02/03/04 | Estrutura + Lista aberta, esqueleto, Listas guardadas, releitura recortada | Seções "Contrato do `DataState` parcial" (Risco 1), "Padrão: store com fatias", "Layout sem await" |
| D-18-05/10 | Busca no servidor, só ativas + "incluir arquivadas" | "Rotas novas" (busca), "Segurança" (paridade de acesso), tabela de escopo |
| D-18-06 | Espaço/Pasta só com contagens | Risco 4 (confirmado: só `abertasEm`), "contagens" |
| D-18-07/08 | Compartilhadas na abertura; telas raras sob demanda; Tarefa por id | Tabela arquivo → escopo; satélites de dependência |
| D-18-09 | Arquivadas/lixeira fora da carga | "Degrau 1", armadilha do interruptor da barra lateral |
| D-18-11 | Dois degraus | "Degrau 1 sozinho" (Risco 3) e plano de entrega |
| D-18-12 | Gate local + medida do dono | "Validation Architecture" |
| D-18-13 | Só medir idas/tempo | "Instrumentação" (log `idasEVoltas`/`hidratarMs` + campos novos) |
</phase_requirements>

## Summary

**O que dói e por quê (medido aqui, em Postgres local, 6.504 Tarefas sintéticas + a atividade que cada importação do ClickUp deixa).** O Espaço inteiro hidratado tem ≈ **25,7 MB de JSON** `[VERIFIED: medida local 18-RESEARCH-medidas/01]`: `activity` **56 %** (43 mil registros, 14,4 MB) e `tasks` **43 %** (7,3 mil, 11,1 MB). Tudo o mais soma < 1 %. Somado `ordens` (~1 MB) e o escape do JSON dentro do payload RSC, isso bate com o "HTML de 32,5 MB" do relato `[ASSUMED: composição das Tarefas reais; a medida de produção é tarefa do Wave 0]`. **O maior peso não são as Tarefas: é a Atividade (`state.activity`), que nenhuma decisão D-18-xx menciona** — e cada Tarefa importada carrega ~6 registros (≈ 2 KB) de Atividade (dump do ensaio: `lst_contas_a_receber` 6,1 por Tarefa; `lst_solicitacoes_de_pagamento` 6,1; `lst_contas_a_pagar` 22,7 nas contas de teste) `[VERIFIED: psql no restore de ~/n1-ensaio, ws_n1]`.

**O servidor sozinho já gasta ~0,7–1,0 s de CPU por requisição de leitura e por gravação, só por causa do tamanho:** `hidratar()` 375–465 ms, `visibilidadePara` 150–250 ms (145 ms desses são o `state.tasks.find` O(N) dentro de `memberSeesTask`, chamado uma vez por Tarefa), `JSON.stringify` 66 ms, `maiorIdDe` 15 ms. Uma gravação (`executar()` + `recortarResposta`) mede 610–770 ms **sem** rede nem os 25 MB de transferência do banco `[VERIFIED: 02]`. No cliente, o selo/sino de Notificações (`notificacoesDoMembro`, sem memo, roda em todo render) custa **222 ms** por passada só no Node, e cada `run()` clona o estado inteiro (`structuredClone` 94 ms Node; ~3–4× no navegador `[ASSUMED]`). **A lentidão de clique (1,8–8 s) é CPU de cliente O(N²) × vários re-renders + 2,9 mil linhas de DOM em Contas a pagar**, não rede: o filtro da página de Contas a pagar custa 128 ms com o estado inteiro contra 29 ms recortado à Lista, e `pagoEm` 81 ms contra 1 ms `[VERIFIED: 03]`. O custo de DOM de 2,9 mil linhas **não foi medido** (não há navegador com sessão aqui) — é o risco nº 1 da meta "< 1 s em Contas a pagar".

**Quatro achados que mudam o plano** (nenhum está em CONTEXT.md):
1. **Notificações, Minhas Tarefas, Início e a barra global leem TODAS as Tarefas** por funções do domínio (`tarefasAbertasDoMembro`, `pendingMentions`, `comentariosObservados`, `isBlocked`, `recortesDeTarefas`, `estatisticasDoMembro`, `previewSuccession`) — não aparecem no `grep "\.tasks"` dos "25 arquivos". Sem rota de servidor para elas, o recorte D-18-01 quebra o selo de Notificações e Minhas Tarefas em toda tela. (Ao contrário do que o DISCUSSION-LOG afirma, `features/inicio/resumo-do-inicio.tsx:132-133,636` lê `state.tasks` pelo domínio.)
2. **A Atividade (56 % do peso) e `files`/`links` precisam de política própria**: a Lente do Financeiro (`lens.ts:316 pagoEm`) lê a Atividade "Status alterado" de cada Conta; a ficha da Tarefa lê a Atividade completa (`tarefa-completa.tsx:490`).
3. **Degrau 1 "sem mexer nas telas" quebra a Lixeira e dois interruptores** se arquivados saírem de `GET /estado` sem rota sob demanda: a Lixeira (`configuracoes/lixeira/page.tsx:77`) e o "Mostrar arquivados" da barra lateral (`app-shell.tsx:316,510,589-616`) leem `lifecycle != ativo` do store. Precisa de uma rota/ação sob demanda mínima já no Degrau 1.
4. **Cache por revisão vale para leitura E gravação, mas a gravação continua O(N)** (o domínio opera sobre o `DataState` inteiro no servidor): com cache, cada gravação passa de ~0,4–0,8 s de leitura+parse para ~94 ms de clone, **se** a revisão não mudou desde a última leitura/gravação (escrita própria atualiza o cache, escrita de outro processo o invalida).

**Primary recommendation:** (a) Degrau 1 = cache em processo por `(workspace, revisão)` que guarda o `DataState` imaculado + `original`/`ordem` + corpo de `GET /estado` por Membro, usado em `GET /estado` e em `executar()` (leitura condicional no mesmo lote: `... where w.revisao <> <cacheada>`, mantendo **2 idas**), mais `visibilidadePara` O(N), mais "inativos" fora de `GET /estado` com UMA rota sob demanda (`GET /estado/inativos`) para Lixeira e interruptores; (b) Degrau 2 = `GET /estado/estrutura` + `GET /listas/:id/tarefas` + `GET /tarefas/:id` + `GET /tarefas` (busca/lixeira/minhas) + `POST /tarefas/por-ids` + digestos de Notificações/Início/contagens, todos servidos **do mesmo cache** (sem SQL por Lista no caminho quente) com a regra de acesso repetida por `memberSeesTask`/`recortarRegistro`; no store, um **contrato de fatias** (estrutura + Listas carregadas + avulsas) em que o diff do servidor só é aplicado a registros de fatias carregadas.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Recorte de acesso (`memberSeesTask`, `recortarRegistro`) para Tarefas por Lista/id/busca | API / Backend | — | "o servidor recorta ANTES de responder" (derive-visibilidade.ts:1-53); rota nova nunca deixa a regra só na tela |
| Cache por revisão do `DataState` hidratado | API / Backend (processo) | Database (revisão em `plataforma.workspaces`) | A revisão é o gatilho de invalidação; a VM tem 1 processo (MemoryMax=1536M) |
| Contagens por Lista (total/abertas), usos de tag/campo/tipo | API / Backend | — | Evita baixar Tarefas (D-18-06); mesma conta de `abertasEm` |
| Digesto de Notificações / Minhas Tarefas / estatísticas do Início | API / Backend | Browser (SWR + selo) | São funções do domínio sobre o estado inteiro; só o servidor o tem |
| Busca de Tarefas (título, `readableId`, descrição) | API / Backend | Browser (debounce, SWR) | D-18-05; molde `useBuscaNoCrm` |
| Fatias do `DataState` (estrutura, Listas guardadas, avulsas) e fila de gravação | Browser / Client (store) | — | O store é o único ponto onde o domínio vira estado de tela (`apps/web/CONTEXT.md`) |
| Esqueleto e navegação sem bloquear | Frontend Server (layout RSC) | Browser | O layout deixa de `await` o estado (docs Next 16: streaming + `use()` em provider) |
| Layout/renderização de 2,9 mil linhas | Browser / Client | — | Medida do dono; possível janela/virtualização (Open Question) |
| Persistência das Tarefas | Database / Storage | — | `plataforma.registros` por `list_id` (índice parcial da 002); sem migração |

## Standard Stack

### Core (tudo já está no repositório; nenhuma instalação)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| fastify | ^5.12.5 | rotas novas em `apps/api/src/rotas/` | `[VERIFIED: apps/api/package.json]` mesmo molde de `rotas/crm/*.ts` |
| zod + @fastify/type-provider-zod | ^4.6.5 / ^1.0.0 | `querystring`/`params` `.strict()` | molde de `rotas/crm/atividades.ts` |
| pg | ^8.23.0 | leitura/`executar()` | já em uso |
| swr | 2.5.1 | hooks `useTarefasDaLista`, `useBuscaDeTarefas`, `useDigestoDeNotificacoes` | `[VERIFIED: apps/web/package.json]` molde de `dados/crm/negocios.ts` |
| zustand | ^5.0.15 | store com fatias | já é o store |
| next / react | 16.3.4 / 19.2.8 | layout com promessa + `use()` | docs locais em `node_modules/next/dist/docs/01-app/02-guides/{streaming,single-page-applications}.md` |
| vitest | ^5.0.0 | testes | já em uso (api e web) |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Cache do `DataState` inteiro em memória, servindo todas as rotas novas | SQL recortado por `list_id` por rota | SQL por Lista não depende da taxa de acerto do cache, mas `GET /estado/estrutura` e `sequencia` precisam do estado inteiro para a paridade de `visibilidadePara` (ver Risco 1/Segurança); dois caminhos = risco de divergência. **Recomendado: cache primeiro; SQL por `list_id` só como plano B se a taxa de acerto medida for baixa.** |
| Compressão do JSON na API | `@fastify/compress` ou nginx `gzip_types application/json` | Não adicionar pacote. O `gzip_types` no `nginx-n1-crm-api.conf` é config de deploy (do dono). `[ASSUMED]` que hoje `application/json` não é comprimido na VM; confirmar com `curl -H 'Accept-Encoding: gzip' -I` |
| Virtualização de linhas | nova biblioteca | Fora do escopo declarado; só se o perfil de Chrome mostrar que o DOM de 2,9 mil linhas estoura < 1 s (Open Question OQ-1). **Não recomendar pacote sem passar pelo gate de legitimidade.** |

**Installation:** nenhuma. **Version verification:** versões lidas de `package.json` (acima); nada foi consultado no registro porque nada novo entra.

## Package Legitimacy Audit

Esta fase não instala nenhum pacote externo. Auditoria: **nenhum pacote a verificar**. `Packages removed due to [SLOP]: none`. `Packages flagged [SUS]: none`. Se o planejador decidir por uma biblioteca de virtualização (OQ-1), ela é `[ASSUMED]` e exige `checkpoint:human-verify` + `gsd-tools query package-legitimacy check` antes.

## Medidas desta pesquisa (Postgres 16 local, Node 24.14, SEM produção)

Ambiente: contêiner `crm-n1-pg-18` (porta 55618, `postgres:16`), banco `ensaio` = restauração de `~/n1-ensaio/backup-plataforma-pre-011-20261105-1113.dump` (5.278 registros em `ws_n1`: 763 Tarefas, 4.192 Atividade, `ws_n1` em 2026-11-05) + Espaço `ws_syn` sintético (**7.267 Tarefas, 43.213 Atividade, 50.803 registros**: as 763 reais + 6.504 clones de moldes importados do ClickUp — Contas a receber/Solicitações, ~1,5–2 KB e ~6 Atividades cada —, distribuídas em 2.861 Contas a pagar / 1.700 Solicitações / 1.500 Contas a receber / resto Backlog; **a distribuição por Lista é hipótese** `[ASSUMED]`). Scripts reproduzíveis em `.planning/phases/18-.../18-RESEARCH-medidas/` (01..05). Os tempos são de CPU+SQL **sem latência de rede**.

| Medida | Valor | Fonte |
|---|---|---|
| JSON do `DataState` inteiro | 25,7 MB (activity 14,40 MB = 56 %; tasks 11,06 MB = 43 %; resto < 1 %) | `[VERIFIED: medida 01]` |
| Corpo de `GET /estado` (data + ordens vazias) | 24.424 KB | `[VERIFIED: 01]` |
| `hidratar()` (SQL + parse + `canonico`) | 375–465 ms (3 rodadas) | `[VERIFIED: 01]` |
| `visibilidadePara(state, owner)` | 202 ms (1ª), 149–247 ms nas gravações; **145 ms** são `tasks.filter(memberSeesTask)` | `[VERIFIED: 01, 02, 05]` |
| `JSON.stringify` do corpo / `maiorIdDe` | 66 ms / 15 ms | `[VERIFIED: 01]` |
| `executar()` de `updateTask` | total 611–772 ms: `inicioMs` 219–329 (SQL+transferência local), `hidratarMs` 155–173, `gravarMs` 186–230 (inclui `planejarGravacao` sobre 50 mil registros), `idasEVoltas` 2, `linhasLidas` 50.803; + `recortarResposta` 149–247 ms | `[VERIFIED: 02]` |
| Heap de um Espaço hidratado (state+original+ordem) | ≈ 104 MB (25,4 MB de JSON); +48 MB por um `structuredClone` | `[VERIFIED: 04]` |
| SQL "Tarefas da Lista CP" por `list_id` | 34 ms, 2.887 linhas, 4,5 MB; plano: `Index Scan using registros_tasks_list_status_idx`, `Execution Time 9.3 ms` (Sort externo por `ordem` em disco 4,5 MB — ajustar `work_mem` ou ordenar no Node) | `[VERIFIED: 01]` |
| SQL "Atividade das Tarefas da Lista CP" (`dados->>'objectId' = any(...)`, sem índice) | 33 ms, 17.773 linhas | `[VERIFIED: 01]` |
| Cliente: `tarefasAbertasDoMembro` / `pendingMentions` / `notificacoesDoMembro` | 1 ms / 259 ms / 222 ms por chamada (estado inteiro) | `[VERIFIED: 01]` |
| Cliente: `JSON.parse` do corpo / `structuredClone` por `run()` | 46 ms / 94 ms | `[VERIFIED: 01]` |
| Cliente, página Contas a pagar (2.887 tarefas): filtro `effectiveLifecycleOfTask` + `applyFinanceFilters` + `groupOf` + `pagoEm` | estado inteiro: 128 + 17 + 10 + 81 ms; recortado à Lista: 29 + 10 + 7 + 1 ms | `[VERIFIED: 03]` |
| Dump real (Nov/05, `ws_n1`): peso por coleção | activity 4.192 reg / 1.439 KB; tasks 763 / 1.081 KB (1.450 B médios; Contas a pagar 3.334 B, Solicitações 1.958 B) | `[VERIFIED: psql]` |
| `12-PROVAS.md` (2026-10-31, produção): 4.601 registros, 2.422,8 KB de texto; 3.786 `activity` e 534 `tasks` | referência histórica | `[CITED: .planning/phases/12-*/12-PROVAS.md:348-378]` |

**Consistência com o relato (cálculo, não medida):** 25,7 MB (estado) + ~1 MB (`ordens`, ~19 B × 50 mil ids) + ~12 % de escape de aspas do JSON dentro do script RSC ≈ 30–33 MB, compatível com "HTML de 32,5 MB". `[ASSUMED]` que a composição real de produção é parecida com a sintética; **a primeira tarefa do plano mede a real** (comando abaixo).

## Respostas aos cinco riscos de CONTEXT `<specifics>`

### Risco 1 — Gravação com `DataState` parcial: o que depende de Tarefas não carregadas, e o contrato seguro

**Fato central (verificado):** o **servidor** sempre opera sobre o Espaço inteiro: `executar()` hidrata tudo (`unidade-de-trabalho.ts:444-447`: `emLote(cliente, [inicioDaTransacaoTravada(), sqlDaTrava(espaco), sqlDeHidratar(espaco)])`) e a rota responde `diferenca` recortada + `sequencia: maiorIdDe(depois)` (`resposta-recortada.ts`: `sequencia: maiorIdDe(depois)`). Logo **nenhuma operação do domínio muda de resultado no servidor** — o risco está só na **cópia local** do store (`rodarNaCopia`, `store.ts:554-603`): o `run()` roda a operação num `structuredClone(data)` (`store.ts:567`), e **se o domínio recusar localmente, NADA vai à rede** (`store.ts:572-576`). Há três classes de dano com `tasks` parcial:

| Classe | Mecanismo | Exemplos verificados | Contrato |
|---|---|---|---|
| **H1 — recusa local falsa** | a operação procura um operando por id em `state.tasks` e não acha → `fail(...)` → o gesto morre sem rede | `addDependency` (`collaboration.ts:127` `state.tasks.find(dependency.taskId)`, e grava nas DUAS Tarefas); `requireTask(state, parentTaskId)` em `createTask` (`tasks.ts:135-136`); `converterSolicitacaoEmContaAPagar` (`conversao-de-solicitacao.ts:175,191`); `anexos-enviados.ts:64` (`"Tarefa não encontrada."`); `aprovações` (`ai.ts:234,329,440`); seletores de dependência/âncora/ensaio que listam **todas** as Tarefas | **Toda tela que oferece uma Tarefa por id (seletor, link, aprovação, reunião) chama `garantirTarefa(id)` ANTES de habilitar o gesto**: o store busca `GET /tarefas/:id` (ou `POST /tarefas/por-ids`) e mescla o registro (e satélites) em `confirmado` como **avulsa**. Teste de contrato: para cada operação do registro que recebe `taskId` em `args`, a tela que a chama usa `garantirTarefa` (grep guardado em teste, como `regime-dos-chamadores.test.ts`). |
| **H2 — efeito local diferente do servidor** | validações/cascatas que olham várias Tarefas: `configuration.ts:257,299,630,729,829` (campo/status/tipo "em uso"), `structure.ts:601,961,1044,1200,1262,1325` (mover/arquivar/restaurar contêiner), `members.ts:50,288`, `conversao-de-solicitacao.ts:175` | O servidor é a verdade: a cópia aceita/recusa diferente, o diff do servidor entra em `confirmado` e `refazerPendentes` reconstrói `data` (`store.ts:270-305`, `terminar` 467-475). Já é o comportamento de hoje quando "a ponte grava sozinha". **Aceito**; a recusa do servidor reverte e mostra o erro (D-14). Telas que **mostram a contagem** que alimenta a decisão (`mover-conteiner-dialog.tsx:192`, `container-settings.tsx:161`, `configuration-editors.tsx:124,519,811`) passam a ler **contagens do servidor**, não `state.tasks`. |
| **H3 — diff com registro de fatia não carregada** | a resposta traz Tarefas (e Atividade) de Listas que a tela não tem: mover Tarefa para outra Lista, `addDependency` (a "outra" Tarefa), cascata de arquivar Lista, A1 recorrência, remoção de Membro | `aplicarDiferenca` insere em `confirmado.tasks` qualquer registro gravado (`diferenca.ts`, loop `for (const gravado of diferenca.gravados)`) — criaria uma Lista "meio carregada" | **No `enviar()` (`store.ts:405`) filtrar `diferenca.gravados` antes de aplicar**: `tasks` só se `listId ∈ listasCarregadas` ou `id ∈ avulsas`; `activity`/`files`/`links` só se o objeto-pai está carregado; `removidos` aplicam sempre. Mover uma Tarefa de uma Lista carregada para uma não carregada: o registro gravado tem `listId` novo → **remover** da fatia antiga (tratar `listId ∉ carregadas` + id presente = remover). Quando uma Lista é (re)carregada, o loader **purga** `tasks` com aquele `listId` e insere o que veio. |

**`sequencia` e ids (verificado):** os ids nascem de UM contador global (`nextId`: `${prefix}_${sequence.toString(36).padStart(6,"0")}`, `activity.ts`), `maiorIdDe` percorre o estado recursivamente com `PADRAO_ID = /^[a-z]+_([0-9a-z]{6})$/` (`activity.ts:31,64`), e `syncIdSequence(copia, get().sequenciaDoServidor)` (`store.ts:568` e `:282`) põe o piso do servidor. **Isso já funciona com estado parcial**, porque o piso é o do Espaço INTEIRO: (a) toda resposta de gravação traz `sequencia` do estado inteiro, que o store aplica com `Math.max` (`store.ts:408`); (b) hoje `GET /estado` também (`estado.ts:48`). **O que falta: a rota de estrutura precisa devolver `sequencia`** — com o cache, `maiorIdDe(entrada.state)` é memoizado por revisão (15 ms, grátis). Sem cache (miss), o custo é o da hidratação inteira (aceitável: o miss já paga isso). **Piso aproximado barato (plano B, não recomendado como primário):** `select max(substring(id from '_([0-9a-z]{6})$')) ... where id ~ '^[a-z]+_[0-9a-z]{6}$'` compara certo como texto porque o sufixo é `padStart(6,"0")`, mas ignora ids aninhados (comentários, checklists) — todo gesto grava um id de Atividade posterior, então o teto de ids de topo ≥ aninhados **na prática** `[ASSUMED]`; o `descartarSeguintesDeIdDivergente` (`store.ts:483-497`) e `idsNaoConfirmados` (D-15) já tratam divergência, então um piso baixo degrada para "id local ≠ id do servidor", nunca corrompe. Teste: após N operações aleatórias, `SQL max` == `maiorIdDe`.

**`effectiveLifecycleOfTask` devolve `"naLixeira"` para Tarefa ausente** (`derive.ts:144-145`: `const task = state.tasks.find(...); if (!task) return "naLixeira";`): toda leitura "ativa?" sobre uma Tarefa não carregada diz "na lixeira". Consequência de contrato: **nenhuma tela pode chamar leituras do domínio (`isBlocked`, `taskLevel`, `subtaskProgress`, `executionChainOf`…) sobre Tarefa fora das fatias** — e `isBlocked` (`derive.ts:484-490`: `const source = state.tasks.find(...); if (!source) return false;`) mostra "não bloqueada" quando a Tarefa que bloqueia está em outra Lista não carregada. **Contrato dos satélites:** `GET /listas/:id/tarefas` e `GET /tarefas/:id` devolvem também, em `relacionadas`, as Tarefas citadas por `dependencies[].taskId`, `parentTaskId`/`rootTaskId` que estão fora da Lista; o store as guarda como **avulsas** (não marcam a Lista como carregada; purgadas quando a Lista delas carrega).

**Tamanho da cópia por gesto.** `run()` clona `data` inteiro a cada gesto. Com o teto de D-18-03, se a Mary visitar as 4 Listas do relato o estado volta a ~100 % das 6,5 mil Tarefas (as 4 Listas **são** quase todo o Espaço) e o clone volta a 94 ms (Node) / provável 300 ms no Chrome. **Recomendação:** teto de Listas guardadas = a aberta + as **2** mais recentes (LRU) e ≤ 4.000 Tarefas fora da aberta; nunca descartar Lista com gravação na fila ou aberta; o número é uma constante exportada e coberta por teste. Medir o clone no navegador do dono (D-18-12).

**Revisão por fatia.** `revisaoDoServidor` é única. Contrato: toda fatia responde com `revisao`; o store só aceita fatia com `revisao >= revisaoDoServidor`; fatia **mais nova** sobe `revisaoDoServidor` e marca estrutura + Listas guardadas como obsoletas (releitura recortada, D-18-04); a verificação `resposta.revisaoAnterior !== get().revisaoDoServidor` (`store.ts:382`) continua e dispara a releitura recortada (estrutura + Lista aberta) no lugar de `GET /estado`. `hidratarAteRevisao` (`store.ts:341-347`) passa a esperar a estrutura.

### Risco 2 — Qual coleção pesa nos 32,5 MB

Resposta: **`activity` (≈ 56 %) e `tasks` (≈ 43 %)** na composição sintética `[VERIFIED: medida 01; composição ASSUMED]`. Base independente: no dump real de 2026-11-05 `activity` = 4.192 registros/1.439 KB e `tasks` = 763/1.081 KB (as duas = 96 % do texto), e cada Tarefa importada carrega ≈ 6 Atividades. **Não há medida de produção por coleção desde 2026-11-02** (`12-PROVAS.md`). A função `medirTamanho(workspaceId)` já existe, é só leitura (`begin transaction read only`) e imprime registros/bytes por coleção (`apps/api/src/observabilidade/medir-gravacao.ts:304-340`), mas o comando `gravacao:medir` **escreve** `ZZ-MEDICAO-*` em `ws_n1`. **Tarefa 1 do plano (Wave 0):** um CLI só-leitura `npm run espaco:tamanho -w @n1/api -- --workspace ws_n1` que chama `medirTamanho` e acrescenta (read-only):
```sql
select colecao, coalesce(dados->>'lifecycle','(sem)') lc, count(*) from plataforma.registros
 where workspace_id=$1 and colecao in ('tasks','lists','folders','spaces') group by 1,2 order by 1,2;
select list_id, count(*), sum(octet_length(dados::text)) from plataforma.registros
 where workspace_id=$1 and colecao='tasks' group by 1 order by 2 desc;
select count(*) filter (where dados->>'objectType'='task') as atividade_de_tarefa, count(*) as atividade_total
  from plataforma.registros where workspace_id=$1 and colecao='activity';
```
O dono roda (leitura) e cola. **Sem esse número, o ganho do corte "arquivados fora" (D-18-09) é desconhecido** — ver Risco 3.

### Risco 3 — Quanto o Degrau 1 sozinho compra

- **No servidor:** com cache por revisão, uma leitura que acerta o cache pula `hidratar` (≈ 400 ms CPU **mais** o SQL e a transferência de ~25 MB do banco em Oregon para a API em Chicago, que NÃO medi), `visibilidadePara` (200 ms, memoizado por Membro e revisão) e `stringify` (66 ms, o corpo pode ser guardado como string). Uma gravação que acerta o cache pula SQL de leitura + `estadoDasLinhas` (≈ 400 ms local) e paga um clone (≈ 94 ms). Em soma, ~0,6–0,9 s de CPU por requisição + a transferência do banco `[ASSUMED não medida]`.
- **O que o Degrau 1 NÃO muda:** a primeira carga continua embutindo o `DataState` (menos arquivados) na página (`layout.tsx:34` espera `carregarEstadoInicial()`; `estado-inicial.ts:47-50` `fetch ... cache: "no-store"`), continua levando ~24 MB da API à Vercel sem compressão `[ASSUMED]`, ~30 MB de payload RSC ao navegador, parse/hidratação no Chrome e os O(N²) de cliente com N = 6,5 mil. **Estimativa honesta: o Degrau 1 sozinho NÃO chega a 3 s** — tira, no máximo, a parte do servidor (~1–4 s dos 31 s, dependendo da transferência do banco) mais a fração `f` de arquivados/lixeira (desconhecida até a medida do Risco 2; as 6.504 são as **ativas**, então `f` pode ser pequena). Só o Degrau 2 muda a ordem de grandeza (estrutura ≈ 250 KB + uma Lista).
- **Recomendação:** não prometer número ao dono para o Degrau 1; registrar nele apenas **`hit/miss`, `hidratarMs`, `visibilidadeMs`, `serializarMs`, bytes e `idasEVoltas`** no log (D-18-13), e pedir ao dono um HAR/Performance do Chrome para repartir os 31 s (API, Vercel, download, parse/hidratação, CPU de cliente).

### Risco 4 — O que as páginas de Espaço e de Pasta mostram hoje (D-18-06)

**Confirmado: não há visão agregada de Tarefas de várias Listas.** Ambas mostram só Listas/Subpastas/atalhos e, por Lista, **"N abertas"**, calculado por `abertasEm(listId)` = `state.tasks.filter(t => t.listId === listId && !t.parentTaskId && t.lifecycle === "ativo" && !isTerminalCategory(statusCategory(state, t))).length` (`espacos/[espaco]/page.tsx:71-75`, idêntico em `pastas/[pasta]/page.tsx:76-80` e em `sprint-panel.tsx:57-61`). Nada "some": a única mudança é a **fonte do número**. A rota de contagens deve reproduzir a conta exata (raiz, `lifecycle ativo`, categoria do Status não terminal) e devolver também `total` (D-18-06 pede "quantas Tarefas e quantas abertas"). Implementação sem baixar Tarefas: agrupar no servidor por `(listId, statusId)` sobre o estado em cache (ou `select list_id, status_id, count(*) ... group by` com o índice `registros_tasks_list_status_idx`) e mapear `statusId → categoria` com `effectiveListConfig` no Node.

### Risco 5 — Financeiro: alguma conta ou resumo atravessa Listas?

**Não.** `contas-view.tsx` recebe `tasks` por prop (`:139,145,461,1004`) — as da Lista aberta; o único `tasks[0]` (`:156`) é da mesma prop. `conta-drawer.tsx:48` acha a Tarefa por id (a Conta aberta). `lens.ts` e `use-nomes-dos-clientes.ts` não leem `state.tasks`. **Mas a lente lê `state.activity`**: `pagoEm` (`lens.ts:316-327`) filtra a Atividade `a.action === "Status alterado" && a.result === "ok" && a.after === nome` por Conta paga. Logo a rota da Lista **financeira** deve devolver, junto, a Atividade "Status alterado" das Tarefas dela (a ficha completa traz o resto). E a página da Lista chama `useNomesDosClientes(state, state.tasks.filter(listId))` (`page.tsx:130`) — já é por Lista. O resumo/conferência (`derive-resumo.ts`, `operations/financeiro.ts`) roda **no servidor** (operações) ou como `estatisticasDoMembro` no Início (cross-Lista, ver tabela).

## Tabela: arquivo → escopo de dados necessário

Legenda: **L** = Tarefas de UMA Lista (fatia carregada); **T** = Tarefa por id (+ filhas, Atividade, vínculos, satélites); **C** = contagem do servidor; **B** = busca do servidor; **D** = digesto do servidor; **A** = sob demanda (tela rara, com esqueleto); **N** = só estrutura. Os 25 arquivos de `grep -rEl "\.tasks\b" apps/web/src` (fora de testes) vêm primeiro; o segundo bloco são **leitores indiretos pelo domínio que o grep não vê**.

| # | Arquivo (linhas) | Lê hoje | Escopo |
|---|---|---|---|
| 1 | `app/(shell)/estrutura/listas/[lista]/page.tsx` (130, 259) | Tarefas da Lista (+ filtro `effectiveLifecycleOfTask`) | **L** (+ Atividade "Status alterado" nas Listas financeiras; satélites) |
| 2 | `.../estrutura/pastas/[pasta]/page.tsx` (77) | `abertasEm` | **C** |
| 3 | `.../estrutura/espacos/[espaco]/page.tsx` (72) | `abertasEm` | **C** |
| 4 | `.../buscar/page.tsx` (213) | filtra todas por `memberSeesTask` + título/`readableId`/descrição | **B** |
| 5 | `features/shell/compartilhadas-comigo.tsx` (69; montada em `app-shell.tsx:512`) | todas, `!alcancaLista && memberSeesTask` | **D** (no payload de estrutura: D-18-07) |
| 6 | `.../configuracoes/lixeira/page.tsx` (77, 260) | Tarefas `naLixeira` e filhas | **A** (`?estado=na_lixeira`) |
| 7 | `.../configuracoes/tags/page.tsx` (68) | uso de cada Tag | **A**/**C** |
| 8 | `.../configuracoes/campos/page.tsx` (106) | Valores por Campo (`filled`/`archived`) | **A**/**C** |
| 9 | `.../ia/aprovacoes/page.tsx` (262, 361, 450, 640) | Tarefa da origem de cada Aprovação | **T** em lote (`POST /tarefas/por-ids`) |
| 10 | `.../crm/reunioes/[reuniao]/page.tsx` (132, 206, 233) | a Reunião por id; Atividade; "próximas" do dono do Negócio | **T** + **B**/**D** (próximas por responsável) |
| 11 | `features/estrutura/financeiro/contas-view.tsx` (156) | prop `tasks` da Lista | **L** |
| 12 | `.../financeiro/conta-drawer.tsx` (48) | a Conta aberta | **T** |
| 13 | `features/estrutura/tarefa-completa.tsx` (300, 332, 490, 552) | a Tarefa, filhas, Atividade, vínculos | **T** |
| 14 | `features/estrutura/move-task-dialog.tsx` (67, 236) | a Tarefa + filhas diretas | **T** (Listas de destino = estrutura) |
| 15 | `features/estrutura/mover-conteiner-dialog.tsx` (192) | quantas Tarefas há na Lista | **C** |
| 16 | `features/estrutura/container-settings.tsx` (161) | `some(listId)` | **C** |
| 17 | `features/estrutura/sprint-panel.tsx` (58) | `abertasEm` | **C** |
| 18 | `features/estrutura/configuration-editors.tsx` (124, 519, 811) | Tarefas por Status do Conjunto; valores por Campo; uso do Tipo | **C**/**A** (`GET /configuracoes/usos`) |
| 19 | `features/estrutura/collaboration-editors.tsx` (55-96) | cadeia de pais, filhas, candidatas a dependência, títulos | **T** (+ **B** para o seletor; satélites para os títulos) |
| 20 | `features/ia/ancora-do-chat.tsx` (84, 94) | seletor de todas as Tarefas ativas | **B** + **T** (nome da escolhida) |
| 21 | `features/ia/agentes/agente-completo.tsx` (175) | contagem atribuídas ao Agente | **C** |
| 22 | `features/ia/agentes/ensaiar-dialog.tsx` (79, 90) | seletor de Tarefas | **B** |
| 23 | `features/crm/conversation-thread.tsx` (330) | Reuniões ligadas aos Negócios do Contato (via `state.links`) | **T** por ids (ver OQ-3: `links`) |
| 24 | `dados/crm/tarefas-conversacionais.ts` (155) | `useData(dados.tasks.find(id))` | **T** (`garantirTarefa`) |
| 25 | `features/estrutura/tarefa-conversacional-de-teste.ts` (64) | helper de teste | **N** (só teste) |
| 26 | **`features/shell/barra-global.tsx` (49-55)** | `tarefasAbertasDoMembro(state, memberId)` em TODA tela | **D** |
| 27 | **`features/shell/use-notificacoes.ts` (40)** (consumida por `notificacoes/page.tsx`, `barra-global.tsx`, `panorama-do-robo.ts`, selo do trilho) | `notificacoesDoMembro`: `pendingMentions` (derive.ts:1306), `comentariosObservados`, `isBlocked`, vencidas | **D** |
| 28 | **`features/inicio/resumo-do-inicio.tsx` (132-133, 636)**, `panorama-do-robo.ts` (39) | `tarefasAbertasDoMembro`, `recortesDeTarefas`, `estatisticasDoMembro` (`derive-resumo.ts:419`) | **D** |
| 29 | **`app/(shell)/estrutura/tarefas/page.tsx` (55)** ("Minhas Tarefas") | `recortesDeTarefas` | **D** |
| 30 | **`features/crm/tarefas-do-contato.tsx`** | `tarefasConversacionaisDoContato` (`derive-conversacional.ts:60`) | **T**/**B** por Contato |
| 31 | **`app/(shell)/configuracoes/membros/[membro]/page.tsx` (94, 104)** | `previewSuccession` (`members.ts:23,50`) + Atividade por ator | **A**/**D** (sucessão no servidor) |
| 32 | **`features/estrutura/cartao-de-tarefa.tsx`, `tabela-de-tarefas.tsx`** | `isBlocked`, `subtaskProgress` | **L** + satélites + filhas na própria fatia |
| 33 | **`app/(shell)/ia/execucoes/[execucao]/page.tsx`, `ia/aprovacoes`** | `executionChainOf` | **L**/**T** |
| 34 | **`configuracoes/auditoria/page.tsx` (89)**, `ia/*` (`state.activity` de objetos não-Tarefa) | `state.activity` | **A** (Atividade de objeto não-Tarefa é pequena e pode ficar na estrutura) |

(≈ 150 chamadas `useData((data) => data)` re-renderizam a cada revisão: `grep -rn "useData((data|dados|estado) => ..)"`.)

## Padrões de arquitetura

### Fluxo (diagrama)

```
Navegador (Mary)
  │ 1) HTML estático da casca (EsqueletoDaCasca) ─────────────── layout NÃO espera o estado
  │ 2) cliente: GET /estado/estrutura ──┐   3) cliente (em paralelo): GET /listas/:id/tarefas
  ▼                                      ▼
apps/web (Vercel)                 apps/api (VM, 1 processo, MemoryMax=1536M)
  RSC layout:                      hook JWT → request.membro
  usuarioAtual() + promessa         ┌─ cache-do-espaco (workspace → {revisao, state imaculado, original, ordem,
  (sem await) → Provider use()      │    sequencia, memo por Membro: visibilidade/corpo})
                                    │   1 ida: select revisao ── igual? usa cache; diferente? hidratar (1 ida) e repovoa
                                    ├─ servicos/tarefas-leitura: fatias recortadas (memberSeesTask / recortarRegistro)
                                    └─ executar(): begin; trava; leitura-condicional(w.revisao <> cache) → 2 idas
                                         ↓ commit → atualiza cache (estado imaculado + diff) → resposta recortada
Postgres (Oregon)  plataforma.registros (list_id gerada, índice parcial da 002) + plataforma.workspaces.revisao
```

### Estrutura recomendada
```
apps/api/src/
├── persistencia/cache-do-espaco.ts        # cache por (workspace, revisão): entrada, LRU por registros, TTL de segurança, single-flight, kill-switch
├── persistencia/leitura-do-espaco.ts      # lerEspaco(cliente, ws): "revisao → cache ou hidratar" (usado por GET /estado*, rotas novas)
├── servicos/tarefas/leitura.ts            # fatias recortadas: estrutura, lista, tarefa, busca, minhas, digestos, contagens
├── rotas/tarefas.ts                       # GET /listas/:id/tarefas, GET /tarefas, GET /tarefas/:id, POST /tarefas/por-ids, GET /tarefas/minhas ...
└── rotas/estado.ts                        # + GET /estado/estrutura, GET /estado/inativos (Degrau 1)
apps/web/src/
├── dados/tarefas/*.ts                     # hooks SWR no molde de dados/crm/negocios.ts (chaves "/listas/…/tarefas", "/tarefas…")
├── dados/store.ts                         # fatias: estrutura + listasCarregadas + avulsas; filtro do diff; rehidratar recortado
└── app/(shell)/layout.tsx + sessao-provider.tsx   # promessa não aguardada + use() dentro do Suspense existente
```

### Padrão 1 — Cache por revisão no mesmo lote (mantém 2 idas)
**What:** o `abrirTravado` manda `begin; trava; leitura` numa mensagem (`unidade-de-trabalho.ts:444-447`). Trocar a 3ª instrução por uma leitura **condicional** que devolve 0 linhas quando a revisão travada é a do cache: `... from plataforma.workspaces w left join plataforma.registros r on r.workspace_id = w.workspace_id where w.workspace_id = ${espaco} and w.revisao <> ${revisaoDoCache}` (+ `order by r.colecao, r.ordem`). Se a 3ª volta com 0 linhas e a trava achou o Espaço, usa a entrada de cache **capturada no envio**; senão `estadoDasLinhas` e repovoa. Correção: a leitura roda DEPOIS da trava no mesmo `READ COMMITTED`, e a revisão é a mesma linha que a trava segura — ninguém muda entre a trava e a leitura.
**Operação muta:** entregar a `operacao` um `structuredClone(entrada.state)`; `original`/`ordem` são só lidos por `planejarGravacao` (compartilhar). Depois do `commit`, aplicar `plano.diferenca` (com `JSON.parse(json)` dos upserts, para a mesma forma que uma releitura do banco daria) ao estado imaculado, atualizar `original`/`ordem` e a revisão, **na mesma tarefa síncrona** que processa a resposta do `commit`. Recusa do domínio ou exceção: **não** mexe no cache (o clone é descartado).
**Quando não aplicar:** `regime: "otimista"` (importações), `aoConfirmar`/eventos (caminho instrução-por-instrução) usam o mesmo cache só para a leitura inicial; o `semear`/bootstrap invalidam. **Escritor fora de `executar()`** (script SQL, `migracao-crm/guardar.ts:154`, SQL manual do dono) NÃO sobe a revisão: o cache fica velho → **TTL de segurança de 60 s** e guarda em teste: nenhum arquivo fora de `repositorio.ts`/`unidade-de-trabalho.ts`/`referencias.ts` escreve em `plataforma.registros` sem `avancarRevisaoDoEspaco` (molde: `regime-dos-chamadores.test.ts`).
**Limites:** `MemoryMax=1536M` (`n1-crm-api.service:56`) e ≈ 104 MB por Espaço de 25 MB: teto por **registros lidos** (ex.: 150 mil ≈ 300 MB), 2 entradas, LRU; Espaços de teste (19 hoje) quase não pesam. Um processo só (`HOST=127.0.0.1`, uma unidade systemd), mas **a validação por revisão a cada uso torna o cache seguro mesmo com mais de uma instância** (só perde acertos). `single-flight` por Espaço para dois misses simultâneos. Kill-switch por ambiente (`CACHE_DO_ESPACO=off`, drop-in do dono) e contadores `hit/miss/ttl` no log (`"gravacao medida"` ganha `cache`).

### Padrão 2 — Rotas por recurso no molde do CRM
- Rota magra (`rotas/crm/atividades.ts`: `querystring` `.strict()`, `limite` com teto, envelope `{ ok: true, itens, total }` / `{ ok: true, dados }`, erros `{ ok:false, error, codigo }`), serviço sem SQL na rota, `seguranca/inventario-de-rotas.test.ts` cobre rota nova sem JWT.
- Web: SWR com chave = caminho (`/listas/<id>/tarefas?...`), `chamarCrm`, `invalidarCrm(prefixo)`, `keepPreviousData`, `shouldRetryOnError: valeRepetir` (`dados/crm/negocios.ts`). A busca de Tarefas replica `useBuscaNoCrm` (`buscar/page.tsx:104`) com `POR_GRUPO = 10`, `MIN_QUERY = 2` (`buscar/page.tsx:68,70`).

### Padrão 3 — Store com fatias (sem mudar o formato do `DataState`)
`confirmado` continua sendo um `DataState`; o store ganha, ao lado, `listasCarregadas: Map<listId, {revisao, incluiInativas, ultimoUso}>`, `avulsas: Set<id>` e as ações `carregarEstrutura()`, `carregarLista(id)`, `garantirTarefa(id)`, `mesclarRegistros(fatia)`, `rehidratarRecortado()`. `rehidratar()`/`hidratarAgora()`/`verificarRevisao()` (`store.ts:308,628,652`) viram "estrutura + Lista aberta + guardadas ao voltar" (D-18-04); o **gatilho** (`INTERVALO_DA_REVISAO_MS = 5_000`, `store.ts:706`; evento `mensagem.nova`/`conversa.mudou`) não muda. Callers de `useRehidratar()` (`conversation-thread.tsx:1226`, `nova-tarefa-conversacional-dialog.tsx`, páginas de retorno de Canal) passam a `garantirTarefa(idDaTarefaCriada)`.

### Padrão 4 — Layout sem `await` (docs Next 16)
`layout.tsx:34` hoje faz `await carregarEstadoInicial()` antes do `<Suspense fallback={<EsqueletoDaCasca />}>` — o esqueleto da casca **nunca aparece** porque nada é entregue antes da resposta. O guia local manda iniciar a requisição no Server Component **sem `await`**, passar a `Promise` ao provider e desembrulhar com `use()` dentro de `<Suspense>` `[CITED: node_modules/next/dist/docs/01-app/02-guides/single-page-applications.md, seção "Using React's use within a Context Provider"; streaming.md]`:
```tsx
// layout.tsx (esboço) — usuarioAtual() continua aguardado (valida o token); o estado NÃO
const usuario = await usuarioAtual();
if (!usuario) redirect("/entrar");
const inicial = carregarEstadoInicial(); // sem await: Promise<EstadoInicial>
return (
  <Suspense fallback={<EsqueletoDaCasca />}>
    <SessaoProvider userId={usuario.id} inicialPromise={inicial}> <AppShell>{children}</AppShell> </SessaoProvider>
  </Suspense>
);
// sessao-provider.tsx ("use client"): const inicial = use(inicialPromise); ... criarStore só depois
```
Os redirecionamentos `semSessao`/`indisponivel` (hoje no layout, linhas 38-54) migram para dentro do filho que faz `use()`. O layout **persiste** entre navegações (a Lista nova não refaz a carga). Com a estrutura pequena (Degrau 2) o payload RSC cai de ~30 MB para algumas centenas de KB; no Degrau 1 o ganho de não bloquear é só o esqueleto mais cedo.

### Anti-padrões
- **Servir as rotas novas de SQL por Lista E de cache** em paralelo (duas verdades; divergência de recorte). Escolha uma (cache) e meça.
- **Rodar `visibilidadePara` sobre estado parcial** para montar a estrutura: aprovações/execuções/arquivos referenciam Tarefas por `ocultos` (`derive-visibilidade.ts:202-215`); sem as Tarefas, uma Aprovação de Tarefa oculta vazaria. A estrutura sai de `visibilidadePara(estadoInteiro)` e **depois** é fatiada.
- **Aplicar o diff do servidor a fatias não carregadas** (cria Lista "meio carregada").
- **Esquecer `recortarRegistro("tasks", …)`** nas respostas por Tarefa: ele zera `publicShare.secret` para quem não administra a Lista (`derive-visibilidade.ts:94-99`).

## Don't Hand-Roll

| Problema | Não construir | Usar | Por quê |
|---|---|---|---|
| Quem vê qual Tarefa | filtro novo por Lista/Papel | `memberSeesTask` + `recortarRegistro` + `visibilidadePara` do domínio | paridade com `GET /estado`; `memberSeesTask` só precisa de grants/listas/pastas/Espaços/Papéis/Campos + a própria Tarefa, então roda exato sobre `estrutura + tarefas da fatia` |
| Aplicar diff no cliente | merge manual por coleção | `aplicarDiferenca` (com filtro de fatias antes) | já trata ordem fracionária e coleção desconhecida |
| Debounce/cache de busca e hooks | timers e `Map` próprios | SWR 2.5.1 + um `useDeferredValue`/atraso simples | molde `useBuscaNoCrm`, `keepPreviousData` |
| Comparar/gravar o estado | outra serialização | `canonico`, `planejarGravacao`, `sqlsDoPlano` | a Fase 13 já provou 2 idas |
| Esqueleto | novo componente | `EsqueletoDeTela({forma})` (`design/esqueletos.tsx:238`; formas `"lista" \| "quadro" \| "tabela" ...`) e `EsqueletoDaCasca` | D-18-02 |
| Contagens `abertas` | uma 2ª definição | a conta literal de `abertasEm` (`isTerminalCategory(statusCategory(...))`) | senão "N abertas" diverge entre pontos |
| Selo de Notificações | recalcular no cliente | digesto do servidor com as mesmas funções do domínio | `pendingMentions`/`notificacoesDoMembro` são O(N²) |

## Armadilhas comuns

### 1. Degrau 1 que esvazia a Lixeira e o "Mostrar arquivados"
**O que dá errado:** tirar `lifecycle != ativo` de `GET /estado` sem rota sob demanda deixa `configuracoes/lixeira/page.tsx:77` vazia e o interruptor `app-shell.tsx:316,510,589-616` sem efeito. **Evitar:** `GET /estado/inativos` (mesmo recorte de visibilidade, mesmo formato parcial) + ação `carregarInativos()` que mescla no store; ligada na Lixeira, no interruptor da barra e no "mostrar arquivadas" da Lista. O recorte é por **ciclo de vida efetivo** (Lista ativa dentro de Pasta arquivada sai também; `effectiveLifecycleOfList/Task`).

### 2. Operação local recusada por falta de Tarefa carregada (H1)
**Sinal:** "Tarefa não encontrada." num gesto de seletor/link. **Evitar:** `garantirTarefa(id)` antes do gesto; teste que lista as operações com `taskId` em `args` e as telas que as chamam.

### 3. Selo de Notificações zerado/errado
`notificacoesDoMembro(estado, …)` (`use-notificacoes.ts:40`) passa a contar sobre Tarefas parciais. **Evitar:** digesto no servidor (menções, observadas, vencidas, bloqueadas), chave SWR invalidada pela mudança de revisão, e o `total` do selo vindo dele.

### 4. O(N²) escondido nas funções do domínio
`memberSeesTask`/`effectiveLifecycleOfTask` fazem `state.tasks.find` por Tarefa (`derive.ts:144,1221`); `visibilidadePara` (113) e `pendingMentions` (1309) chamam-nas em laço. **Evitar:** variantes que recebem a Tarefa (`memberSeesTaskRecord`), `Map` por id construído uma vez por chamada em `visibilidadePara`; **não muda formato nem operações** (D-DEC-06), só leitura derivada. Cobrir com teste de razão de tempo (2N ≤ ~3× N), nunca com ms absolutos.

### 5. Cache velho por escritor fora de `executar()`
Ver Padrão 1 (TTL 60 s + teste-guarda do grep + kill-switch).

### 6. Corrida entre o commit da gravação própria e o próximo escritor
Resolvida por capturar a entrada no envio e comparar com a revisão **travada** (Padrão 1); o pior caso é um miss, nunca estado velho.

### 7. `Sort` externo em disco na leitura por Lista
`explain` mostrou `Sort Method: external merge Disk: 4528kB` para 2,9 mil linhas de 1,5 KB: ordenar por `ordem` no Node (ou limitar colunas) em vez de `order by` no SQL, ou usar `SET LOCAL work_mem` — só relevante se o plano B por SQL for adotado.

### 8. Clone por gesto cresce com as Listas guardadas (D-18-03)
Ver Risco 1: teto = aberta + 2 recentes, ≤ 4.000 Tarefas; constante testada; medir no Chrome.

### 9. Busca com `ilike` sobre `jsonb`
Se for SQL (plano B): sempre parametrizado (`$n`), nunca concatenado; `escape` de `%`/`_`. Com o cache, a busca é substring case-insensitive em memória (milissegundos para 6,5 mil Tarefas) sobre `title`, `readableId`, `description` — o mesmo predicado de `buscar/page.tsx:213-216`.

## Exemplos de código

### Leitura condicional no lote (mantém 2 idas)
```ts
// Source: derivado de apps/api/src/persistencia/repositorio.ts:93-99 (sqlDeHidratar) e unidade-de-trabalho.ts:444-447
export function sqlDeHidratarSeMudou(workspaceId: string, revisaoEmCache: number | null): string {
  const condicao = revisaoEmCache === null ? "" : ` and w.revisao <> ${Math.trunc(revisaoEmCache)}`; // número, nunca texto livre
  return `select r.colecao, r.id, r.dados, r.ordem, w.revisao
       from plataforma.workspaces w
       left join plataforma.registros r on r.workspace_id = w.workspace_id
      where w.workspace_id = ${workspaceId}${condicao}
      order by r.colecao, r.ordem`;
}
// abrirTravado: resultados.at(-1).rowCount === 0 && daTrava.rowCount === 1 → usar a entrada capturada
```

### Filtro do diff por fatias carregadas (store)
```ts
// Source: ponto de aplicação em apps/web/src/dados/store.ts:405 (aplicarDiferenca(get().confirmado, get().ordens, resposta.diferenca))
function diferencaDasFatias(d: Diferenca, f: { listas: ReadonlySet<string>; avulsas: ReadonlySet<string> }, tarefaPorId: ReadonlyMap<string, string>): Diferenca {
  const aceita = (g: RegistroGravado) => {
    if (g.colecao !== "tasks") return true; // activity/files/links: ver regra de pai carregado
    const listId = (g.dados as { listId?: string }).listId;
    return (listId !== undefined && f.listas.has(listId)) || f.avulsas.has(g.id);
  };
  // gravado com listId fora das fatias cujo id está carregado vira remoção da fatia antiga
  ...
}
```

### Contrato de rota (esboço)
```
GET  /estado/estrutura            → { data (sem tasks, sem activity de Tarefa, sem files/links de Tarefa, com Tarefas compartilhadas),
                                     ordens, revisao, sequencia, sessao, contagens: { [listId]: { total, abertas } } }
GET  /estado/inativos             → mesmo recorte de visibilidade; só o que o Degrau 1 tirou (arquivados + lixeira, efetivos)
GET  /listas/:id/tarefas?estado=ativo|arquivado|na_lixeira[&limite&deslocamento]
                                  → { ok, revisao, tarefas, atividade (Financeiro: só "Status alterado"), arquivos, relacionadas, ordens }
GET  /tarefas/:id                 → { ok, revisao, tarefa, filhas, atividade (completa), arquivos, vinculos, relacionadas, ordens }   (404 uniforme se oculta)
GET  /tarefas?q=&incluirArquivadas=0|1&limite=10|estado=na_lixeira|responsavelId=&abertas=1
POST /tarefas/por-ids  { ids: string[≤200] }
GET  /tarefas/minhas · GET /tarefas/notificacoes · GET /tarefas/estatisticas?periodo=   (digestos do Membro da sessão)
GET  /configuracoes/usos          → usos de Tag, Campo, Tipo, Status por Conjunto (telas raras)
```
`querystring` `.strict()`; `workspaceId` e `memberId` **só da sessão** (T-15-12).

## State of the Art (Next 16.3.4)

| Antigo | Atual | Impacto |
|---|---|---|
| Layout `await` o dado e passa por props (tudo no RSC) | Iniciar sem `await`, passar `Promise`, `use()` num provider cliente dentro de `<Suspense>` | A casca (e o esqueleto) sai na hora; o dado entra por streaming `[CITED: docs/01-app/02-guides/single-page-applications.md]` |
| Skeleton só por `loading.js` por rota | `loading.js` envolve `page.js` em `<Suspense>`; o layout continua fora | Já existe `(shell)/financeiro/loading.tsx` como precedente; as páginas da Lista são "use client", o esqueleto vai **dentro** da página (D-18-02) |

**Deprecated/evitar:** `cache: "no-store"` em `carregarEstadoInicial` é correto enquanto o dado for por Membro e mudar a cada gravação; não trocar por cache do Next.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | A composição de produção (6.504 Tarefas ativas) tem ~6 Atividades/Tarefa e Tarefas de 1,5–2 KB, como as importadas do ensaio | Summary, Medidas | Se for muito menor, o ganho por tirar Atividade da carga é menor; mudar prioridades do corte |
| A2 | A distribuição das 6,5 mil Tarefas por Lista (CP 2.861 / Solic. 1.700 / CR 1.500 / resto) | Medidas | Afeta o peso de "uma Lista" e o teto de D-18-03; Wave 0 mede por `list_id` |
| A3 | `application/json` da API não sai comprimido na VM (24 MB Vercel←API sem gzip) | Risco 3 | Se já comprime, o ganho do Degrau 1 na rede é menor |
| A4 | O DOM de ~2,9 mil linhas de Contas a pagar é o resto do 7,9 s; clone/`useData` são ~3–4× mais lentos no Chrome que no Node | Summary | A meta < 1 s em CP pode exigir janela/virtualização (OQ-1) |
| A5 | O piso de `sequencia` por SQL (max do sufixo de ids de topo) cobre os ids aninhados na prática | Risco 1 | Só relevante no plano B; divergência de id já é tolerada pelo store |
| A6 | A taxa de acerto do cache é alta o bastante (poucos escritores fora das telas) | Padrão 1 | Se a ponte/agendador gravar a cada poucos segundos, o cache quase não acerta; plano B SQL por `list_id` (34 ms por Lista medidos) |
| A7 | Uma fatia da Lista de Contas a pagar com Atividade "Status alterado" não passa de ~10 MB sem compressão | Risco 5 | Pode exigir paginação do lado do servidor para a visão tabela |
| A8 | `links` e `files` são pequenos o bastante para ficar na estrutura | OQ-3 | Se não forem, entram por Tarefa/Lista |

## Open Questions

1. **OQ-1 — DOM de 2,9 mil linhas em Contas a pagar.** What we know: o CPU de dados cai (128→29 ms, 81→1 ms) mas a página renderiza todas as linhas (`grep` por virtualização/janela no `apps/web/src` não achou nenhuma) e o filtro padrão é `periodo: "todos"`. What's unclear: o custo de render no Chrome. Recomendação: no Wave 0, perfil de Chrome com uma API falsa (Playwright `page.route` devolvendo as respostas sintéticas — sem Supabase, sob `next start`) **ou** a medida do dono; só então decidir limite de linhas ("Mostrar mais") ou janela. Não instalar biblioteca sem gate.
2. **OQ-2 — Taxa de acerto do cache e idas.** Recomendação: instrumentar `hit/miss/ttl`, `hidratarMs`, `visibilidadeMs`, `serializarMs`, `bytes`, `idasEVoltas` já no Degrau 1 (D-18-13) e decidir o plano B com o dado.
3. **OQ-3 — `links` (Vínculos) e `files`.** `conversation-thread.tsx:330` e `tarefa-completa.tsx` (bloco `alvosDosVinculos`, logo depois da linha 300) leem `state.links`; `files` define a visibilidade de anexos (`derive-visibilidade.ts:210-215`). Medir o peso real em produção; se pequenos, ficam na estrutura (e a regra de arquivo órfão continua exata); senão vão por Tarefa/Lista.
4. **OQ-4 — Quem escreve em `plataforma.registros` fora de `executar()`.** `migracao-crm/guardar.ts:154` (script temporário) e SQL manual. Decidir: guarda por teste + TTL 60 s (recomendado).
5. **OQ-5 — Compressão da resposta JSON** (`nginx gzip_types application/json`, config do dono) — confirmar com `curl`.
6. **OQ-6 — Notificação por link (D-18-08).** O digesto devolve ids; abrir a Tarefa usa `GET /tarefas/:id`. Confirmar com o dono que o selo conta o mesmo que hoje (paridade medida em teste).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node | testes, scripts | ✓ | v24.14.0 | — |
| Docker | Postgres local de teste | ✓ | 29.3.1 (contêiner `crm-n1-pg-18` já no ar, porta 55618, banco `ensaio` com `ws_syn`; remover com `docker rm -f crm-n1-pg-18`) | — |
| psql / pg_restore | inspeção / restauro do ensaio | ✓ | 18.3 cliente (o restauro de dump de PG 17 em PG 16 avisa só `transaction_timeout`) | — |
| Postgres local | testes com banco | ✓ via Docker | 16.15 (`postgres:16`) | `postgres:17` também existe como imagem |
| `~/n1-ensaio` | gate local | ✓ | dump de 2026-11-05 (CRM + `ws_n1` de 5.278 registros) | gerar sintético (scripts 01–05) |
| Chrome autenticado / Vercel / produção | medida D-12 | ✗ (aqui) | — | **medida do dono** (D-12) + Playwright com API falsa (OQ-1) |
| Supabase local (`supabase_*`) | — | presente mas é de OUTRO projeto (`rede-social`) | — | **não usar** |

**Missing dependencies with no fallback:** navegador com sessão para a medida de render (é do dono, D-12). **With fallback:** composição real de produção (SQL só-leitura entregue ao dono).

## Validation Architecture

> `workflow.nyquist_validation: true` em `.planning/config.json`.

### Test Framework
| Property | Value |
|----------|-------|
| Framework | vitest ^5.0.0 (api, web, domínio); Playwright 1.63.0 só em `apps/web/e2e` (sem login) |
| Config files | `apps/api/vitest.config.mts` (`fileParallelism: false`, `testTimeout 180_000`, `setupFiles: ambiente-de-teste.ts`), `apps/web/vitest.config.mts` (`environment: "node"`, `jsdom` por arquivo), domínio: `packages/dominio` (`vitest run`) |
| Quick run (domínio) | `cd packages/dominio && npx vitest run src/derive-visibilidade.test.ts && npx tsc --noEmit` |
| Quick run (api, sem banco) | `cd apps/api && DATABASE_URL= DATABASE_URL_MIGRACAO= npx vitest run src/rotas/estado.test.ts src/persistencia/plano-de-gravacao.test.ts && npx tsc --noEmit` |
| Quick run (api, com banco local) | `docker run -d --name crm-n1-pg-18 -e POSTGRES_PASSWORD=pg -p 55618:5432 postgres:16` (já existe); `createdb`; `DATABASE_URL=postgres://postgres:pg@localhost:55618/n1_18 DATABASE_URL_MIGRACAO=<igual> npm run migrar -w @n1/api`; depois `cd apps/api && DATABASE_URL=<igual> DATABASE_URL_MIGRACAO=<igual> npx vitest run <arquivo>` — **nunca** sem a URL local explícita (o `.env` aponta para produção, `carregarEnv()` só preenche o que falta) |
| Quick run (web) | `cd apps/web && npx vitest run src/dados/store.test.ts src/dados/store-parcial.test.ts && npx tsc --noEmit` |
| Full suite | `npm run check` na raiz (tipos, lint, tokens, contratos, testes; **o CI pula os testes de banco** — só a suíte local em Docker os cobre; leva 13–17 min contra o banco remoto, ~3 min em Docker local; baseline conhecido: `lote-contas-a-pagar (d)`, `outbox-worker h–k`, `colunas-geradas` ordem/planejador) |

### Como cada medida de sucesso será verificada
| Medida (CONTEXT) | Verificação automática local | Verificação do dono (D-12) |
|---|---|---|
| **Abrir ≤ 3 s** | (a) Servidor: teste com banco do estado sintético ~6,5 mil Tarefas que sobe `buildApp` (molde `medir-gravacao.cli.ts`/`appDoEspaco`) e afirma, por **razão e contagem**, não ms absolutos: corpo de `GET /estado/estrutura` < N KB e **zero** registros `tasks`/`activity` de Tarefa; `idasEVoltas ≤ 2` nas leituras; segundo `GET` com a mesma revisão não chama `hidratar` (espiar o repositório). (b) Cliente: teste do store que monta com a estrutura e **não** itera `tasks`. (c) Orçamento de payload: o JSON da estrutura medido no gate. | Chrome (conta de administrador, 6.504 Tarefas reais): cronometrar abertura nas 4 telas do relato + HAR (para repartir API/Vercel/rede) |
| **Trocar de Lista < 1 s** | (a) `GET /listas/:id/tarefas` da Lista de Contas a pagar sintética: tempo de servidor com cache quente e frio registrado no log; (b) benchmark de funções de cliente sobre a fatia (script 03 promovido a `apps/web/src/dados/escala.test.ts`, asserção por **razão** 2N/N < ~3 e por contagem de chamadas a `state.tasks.find`) | Chrome: cronometrar o clique nas 4 telas; perfil de Performance se > 1 s (OQ-1) |
| **Digitação na Busca** | `GET /tarefas?q=` com 6,5 mil Tarefas: p95 do servidor registrado; teste web: **uma** requisição por pausa de digitação (debounce) e **cancela** a anterior; mínimo de 2 caracteres | Teste de digitação rápido no Chrome (nenhuma letra perdida; depende do `/gsd-quick` do campo) |
| **Paridade de regra de acesso** | Teste com banco: para cada perfil do `testes/espaco-de-vazamento.ts` (Proprietário, Administrador, Membro, Convidado, Membro com concessão direta na Tarefa, Membro nomeado por Campo `person`), a **união** das Tarefas devolvidas por `GET /estado/estrutura` (compartilhadas) + `GET /listas/:id/tarefas` (todas as Listas alcançadas) + `GET /tarefas?q=` **==** as de `visibilidadePara(estadoInteiro).estado.tasks`; `publicShare.secret === ""` para quem não administra; Tarefa oculta → 404 uniforme (mesmo corpo que inexistente); `ordens` sem ids ocultos; Aprovação/Execução de Tarefa oculta não aparece na estrutura | — |
| **Gravação com `DataState` parcial** | `apps/web/src/dados/store-parcial.test.ts` (transporte falso, molde de `store.test.ts`): estrutura + 1 Lista; (i) `addDependency` para Tarefa fora da fatia só roda depois de `garantirTarefa`; (ii) diff com Tarefa de Lista não carregada **não** entra em `confirmado.tasks`; (iii) mover Tarefa para Lista não carregada a remove da fatia; (iv) `sequencia` do servidor mantém o piso de ids; (v) `rehidratar()` relê estrutura + Lista aberta e **não** chama `GET /estado`; (vi) revisão de fatia mais nova invalida as demais. API: `unidade-de-trabalho-cache.test.ts` com banco: 2 idas com acerto/erro de cache, invalidação por escritor externo (revisão sobe), recusa do domínio não altera o cache, resultado do cache == resultado da hidratação (`deepEqual` do `DataState` depois de N operações) | — |
| **Cache** | `cache-do-espaco.test.ts` (sem banco, `Pool` falso): LRU por registros, TTL 60 s, single-flight, kill-switch, entrada imutável (`Object.freeze` em dev) | Ler `idasEVoltas`/`cache` no `journalctl` (D-13) |

### Phase Requirements → Test Map
| Decisão | Comportamento | Tipo | Comando | Existe? |
|---|---|---|---|---|
| D-18-01 | estrutura sem Tarefas; `sequencia` presente | integração (banco) | `npx vitest run src/rotas/estado-estrutura.test.ts` | ❌ Wave 0 |
| D-18-02/03 | esqueleto e Lista guardada (teto) | unit web | `npx vitest run src/dados/store-parcial.test.ts` | ❌ Wave 0 |
| D-18-04 | releitura recortada | unit web | idem | ❌ Wave 0 |
| D-18-05/10 | busca servidor + incluir arquivadas | integração (banco) + web | `npx vitest run src/rotas/tarefas-busca.test.ts` | ❌ Wave 0 |
| D-18-06 | contagens == `abertasEm` | integração/paridade | `npx vitest run src/rotas/tarefas-contagens.test.ts` | ❌ Wave 0 |
| D-18-07/08 | compartilhadas; por id; digesto == `notificacoesDoMembro` | integração | `npx vitest run src/rotas/tarefas-digestos.test.ts` | ❌ Wave 0 |
| D-18-09 | arquivadas/lixeira fora; `inativos` | integração | `npx vitest run src/rotas/estado-inativos.test.ts` | ❌ Wave 0 |
| D-18-11 | cada degrau publicável sozinho | e2e de contrato (`GET /estado` antigo continua válido) | `npx vitest run src/rotas/estado.test.ts` | ✅ (estender) |
| D-18-13 | `"gravacao medida"` com `cache`, `idasEVoltas` | unit | `npx vitest run src/rotas/operacoes-medicao.test.ts` | ✅ (estender) |

### Sampling Rate
- **Per task commit:** o "quick run" do workspace tocado.
- **Per wave merge:** `npm run typecheck` + testes dos 3 workspaces tocados + a suíte de banco do arquivo (Docker local).
- **Phase gate:** `npm run check` em Docker local migrado + gate de escala sintético + roteiro do dono (D-12) antes de `/gsd-verify-work`.

### Wave 0 Gaps
- [ ] `apps/api/src/testes/espaco-grande.ts` — gerador do Espaço sintético (~6,5 mil Tarefas, ~6 Atividades/Tarefa, 4 Listas) sobre `semear`; promove os scripts `18-RESEARCH-medidas/01..05`
- [ ] CLI só-leitura `espaco:tamanho` (usa `medirTamanho` + SQL de `lifecycle`/`list_id`) para o dono rodar em produção
- [ ] `apps/api/src/persistencia/cache-do-espaco.test.ts`, `unidade-de-trabalho-cache.test.ts`
- [ ] Testes de rota (`estado-estrutura`, `estado-inativos`, `tarefas-*`) usando `testes/espaco-de-vazamento.ts` para a paridade
- [ ] `apps/web/src/dados/store-parcial.test.ts` e `apps/web/src/dados/escala.test.ts` (razão de tempo)
- [ ] Guarda por teste: nenhum arquivo fora de `repositorio.ts`/`unidade-de-trabalho.ts`/`referencias.ts` escreve em `plataforma.registros` sem avançar a revisão
- [ ] Perfil de Chrome com API falsa (OQ-1) — opcional, ou delegar ao dono

## Security Domain

`security_enforcement` não está `false`; `security_asvs_level: 1`.

### Applicable ASVS Categories
| ASVS Category | Applies | Standard Control |
|---|---|---|
| V2 Authentication | não muda | hook JWT existente; rota nova herda e é coberta por `seguranca/inventario-de-rotas.test.ts` |
| V3 Session Management | não muda | — |
| V4 Access Control | **sim (núcleo)** | `memberSeesTask` / `memberReachesContainer` / `recortarRegistro` do domínio, `workspaceId` e `memberId` só de `request.membro`; 404 uniforme para Tarefa oculta/inexistente; `recusaDeSuspenso` |
| V5 Input Validation | sim | zod `.strict()` em `querystring`/`params`/`body`; `limite` com teto (≤ 200), `ids` ≤ 200; `q` ≤ 100 caracteres e `MIN_QUERY = 2` |
| V6 Cryptography | não | segredo de link só por `recortarRegistro` |
| V8 Data protection | sim | `publicShare.secret` zerado; `ordens` sem ids ocultos (`filtrarOrdens`); anexos só de Tarefas visíveis (`membroVeArquivo`) |

### Known Threat Patterns
| Pattern | STRIDE | Mitigation |
|---|---|---|
| Vazar Tarefa/Aprovação oculta por rota de fatia ou pela estrutura | Information Disclosure | estrutura = `visibilidadePara(estadoInteiro)` depois fatiada; rotas por Lista/id/busca reaplicam `memberSeesTask`; teste de paridade por perfil |
| Existência de Tarefa revelada por 403 vs 404 | Information Disclosure | 404 uniforme (mesmo corpo) |
| `publicShare.secret` em resposta por Tarefa | Information Disclosure | `recortarRegistro("tasks", …)` em toda resposta que carregue Tarefa |
| Busca parametrizada mal feita (injeção) | Tampering | em memória (cache) ou `$n` com escape de `%`/`_`; nunca concatenar |
| Cache servindo estado de outro Espaço/Membro | Information Disclosure | chave `(workspaceId da sessão)`; memo por `memberId` da sessão; teste de dois Espaços e dois Membros |
| DoS por `limite` alto/`ids` enormes ou miss repetido (hidratação de 25 MB) | DoS | tetos no zod; single-flight; `MemoryMax` + teto do cache; limite por IP existente do Fastify |
| Cache envenenado por escritor externo | Tampering | TTL 60 s + validação por revisão + guarda por teste |

## Project Constraints (from CLAUDE.md)

- **Três camadas:** `packages/dominio` não conhece ninguém; `apps/web` e `apps/api` conhecem o domínio e **nunca um ao outro**. Rotas novas e hooks novos respeitam isso (o contrato é o JSON + tipos de `@n1/dominio/...`). Mudanças que valem para as duas telas e o servidor (ex.: `memberSeesTaskRecord`, contagem `abertas`) nascem no domínio.
- **Onde uma mudança nasce:** o que a coisa é → domínio; como aparece → web; como se guarda/serve → api. Quando as três: comece pelo domínio e desça.
- **Next.js 16 diferente do conhecido:** ler `node_modules/next/dist/docs/` antes de qualquer API (feito: `streaming.md`, `single-page-applications.md`, `layout.md`/`loading.md` listados); `loading.js` envolve a página em `<Suspense>`; o layout persiste.
- **Migrações numeradas e imutáveis; esta fase não deve precisar de migração** (última aplicada: 017 só pelo `publicar.sh` do dono; nada de 018 aqui).
- **Sem mudar `DataState` nem operações do domínio** (D-DEC-06). Leituras derivadas (`derive*.ts`) podem ganhar variantes O(N).
- **Publicação é do dono** (`publicar.sh`, chave `n1_crm_deploy_ci`); a fase não publica sozinha.
- **Gate de testes:** não rodar `npm test` contra o `.env` (produção): usar Postgres de Docker com URL explícita; `npm test` completo leva 13–17 min, CI `check` **pula** testes de banco; baseline de falhas conhecido (ver Validation).
- **Ramo próprio** a partir da `n1/main` (`46feb80`), não de `sessao-9/email`.
- Idioma dos docs: português; identificadores em original.

## Sources

### Primary (HIGH confidence — lidos nesta sessão)
- `apps/api/src/rotas/estado.ts`, `rotas/operacoes.ts`, `rotas/resposta-recortada.ts`, `persistencia/repositorio.ts`, `persistencia/unidade-de-trabalho.ts`, `persistencia/CONTEXT.md`, `rotas/CONTEXT.md`, `rotas/crm/atividades.ts`, `rotas/crm/comum.ts`, `rotas/crm/index.ts`, `observabilidade/medir-gravacao.ts`, `deploy/n1-crm-api.service`, `deploy/nginx-n1-crm-api.conf`
- `packages/dominio/src/derive-visibilidade.ts`, `derive.ts` (143-157, 484-490, 1220-1227, 1306-1432), `operations/activity.ts`, `diferenca.ts`, `colecoes.ts`
- `apps/web/src/dados/store.ts`, `estado-inicial.ts`, `transporte.ts`, `sessao-provider.tsx`, `tempo-real.ts`, `store.test.ts`; `app/(shell)/layout.tsx`, `buscar/page.tsx`, `estrutura/{listas,pastas,espacos}/…/page.tsx`, `features/estrutura/financeiro/{lens.ts,contas-view.tsx,conta-drawer.tsx}`, `features/shell/{use-notificacoes.ts,barra-global.tsx,compartilhadas-comigo.tsx,app-shell.tsx}`, `design/esqueletos.tsx`
- `apps/api/migracoes/002-registros-colunas-geradas.sql`: "add column list_id text generated always as (dados->>'listId') stored;" e índice `registros_tasks_list_status_idx on plataforma.registros (workspace_id, list_id, status_id) where colecao = 'tasks'`
- `node_modules/next/dist/docs/01-app/02-guides/{streaming,single-page-applications}.md` (Next 16.3.4)
- `.planning/phases/12-*/12-PROVAS.md:341-380` (tamanho por coleção em 2026-10-31)
- Medidas locais: `.planning/phases/18-…/18-RESEARCH-medidas/01..05` + restauro de `~/n1-ensaio`

### Secondary / Tertiary
- Nenhuma fonte web foi necessária (pesquisa de código). Estimativas de rede/Vercel/Chrome: `[ASSUMED]` (A3, A4).

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — nada novo; versões lidas de `package.json`.
- Arquitetura do servidor (cache, rotas, paridade): MEDIUM-HIGH — desenho derivado de código lido e medido; a taxa de acerto do cache depende de produção (A6).
- Contrato do store parcial: MEDIUM — derivado de leitura detalhada de `store.ts`; precisa dos testes de Wave 0.
- Metas de tempo no Chrome: LOW-MEDIUM — o custo de render/rede não pôde ser medido aqui (OQ-1, A3, A4).
- Pitfalls: HIGH para os achados de código (Notificações, Atividade, Lixeira/interruptor), MEDIUM para os de desempenho.

**Research date:** 2026-11-26
**Valid until:** ~7 dias para os números de produção (Espaço cresce); 30 dias para o desenho. Os scripts de medida reproduzem os números.
