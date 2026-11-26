# Phase 18: Lentidão do CRM: abrir rápido e trocar de Lista sem travar - Context

**Gathered:** 2026-11-26
**Status:** Ready for planning

<domain>
## Phase Boundary

A Mary abre o CRM em até 2 a 3 s e troca de Lista em menos de 1 s, com as 6.504 Tarefas ativas do espelho do ClickUp. Hoje: abertura de 31 s (HTML de 32,5 MB, 2,2 MB comprimido), Contas a pagar 7,9 s, Solicitações de pagamento 2,9 s, Contas a receber 2,2 a 2,7 s, Backlog 1,8 s, com a página travada no clique. Relato do time de 2026-11-23, medido no Chrome com a conta de administrador.

A causa, já localizada no código: o layout do shell (`apps/web/src/app/(shell)/layout.tsx:34`) espera `GET /estado` inteiro (`cache: "no-store"`) antes de mostrar qualquer coisa, e o `DataState` do Espaço vai embutido na página. `hidratar()` (`apps/api/src/persistencia/repositorio.ts`) lê tudo de `plataforma.registros`; as Tarefas não têm rota por recurso; arquivados e lixeira não saem da carga.

**Esta fase decide COMO carregar menos e mais cedo, e não COMO o CRM passa a ter coisas novas.** Fica de fora: Documento nos Espaços, a busca que perde letras (campo da `/buscar`), a barra lateral (largura e tooltip), o e-mail do Marcos Paulo e o "Esqueci a senha" (ver Deferred).

</domain>

<decisions>
## Implementation Decisions

### Abrir e trocar de Lista
- **D-18-01:** A primeira carga traz só a **estrutura + a Lista da tela aberta**. Estrutura = Espaços, Pastas, Listas, Membros, Status, Campos e o que a barra lateral precisa. As Tarefas vêm só da Lista aberta (o que o relato pede e o padrão por recurso do CRM novo, Fase 7). — **Reversibility:** costly — 25 arquivos da web leem `.tasks` hoje; desfazer o recorte é religar todos ao estado inteiro.
- **D-18-02:** Ao clicar numa Lista cujas Tarefas ainda não chegaram, a tela da Lista **já aparece com esqueleto** (título, colunas e visões na hora; as linhas entram quando chegam). Reaproveitar `EsqueletoDaCasca` e `@/design/esqueletos`.
- **D-18-03:** Uma Lista **já aberta nesta sessão volta na hora e atualiza por baixo**: as Tarefas já baixadas aparecem imediatamente e uma releitura silenciosa confere se mudou algo. O vai e vem do dia a dia (Contas a pagar, Solicitações, Contas a receber) não espera. O custo aceito é memória crescendo conforme a Mary abre Listas. Planejar um teto razoável (ver Claude's Discretion).
- **D-18-04:** Quando outro Membro grava, a tela **relê só o que a Mary está vendo** (estrutura, a Lista aberta e as Listas guardadas quando ela voltar a elas), em vez de recarregar o Espaço inteiro. O comportamento visível (a mudança aparece sozinha, em até ~5 s) não muda; hoje o `GET /estado/revisao` (5 s) dispara a releitura do `/estado` inteiro.

### Telas que olham Tarefas de várias Listas
- **D-18-05:** A **Busca** passa a ser feita **no servidor**: a Mary digita, a API procura e devolve só os acertos, respeitando o que o Membro pode ver (`memberSeesTask`, que hoje roda no `GET /estado` e em `buscar/page.tsx`). Molde: `useBuscaNoCrm`. Com atraso curto ao digitar. — **Reversibility:** costly — define o contrato de uma rota nova de consulta de Tarefas.
- **D-18-06:** As páginas de **Espaço e de Pasta** (`estrutura/espacos/[espaco]/page.tsx`, `estrutura/pastas/[pasta]/page.tsx`) mostram **só as Listas, Subpastas e contagens** (quantas Tarefas e quantas abertas); as Tarefas vêm ao abrir a Lista. A visão agregada de Tarefas de várias Listas, se existir hoje nessas páginas, **some ou passa a ser pedida** — a pesquisa lê o que elas mostram hoje e confirma o corte antes de planejar. Contagens vêm do servidor, sem baixar Tarefas.
- **D-18-07:** **Compartilhadas comigo** (barra lateral, sempre visível, `features/shell/compartilhadas-comigo.tsx`) vem **na abertura**, junto com a estrutura (é um conjunto pequeno). As telas de uso raro que olham Tarefas de várias Listas (**Lixeira, tags e campos em Configurações, Aprovações da IA, Reuniões**) **pedem os dados ao servidor só quando abrem**, com esqueleto.
- **D-18-08:** Uma Tarefa aberta **direto por link** (resultado da Busca, Notificação, menção) carrega **só aquela Tarefa, pelo id** (subtarefas, checklist, comentários e anexos dela). A Lista dela só carrega se a Mary navegar para ela.

### Arquivadas e Lixeira
- **D-18-09:** Tarefas, Listas e Pastas **arquivadas ou na lixeira ficam fora da carga normal**. Um interruptor **"mostrar arquivadas"** na Lista e a tela **Lixeira** (`configuracoes/lixeira/page.tsx`) pedem ao servidor só quando abertos. Molde: `GET /<recurso>?estado=na_lixeira` do CRM novo (Fase 15, UCR-07). Efeito colateral aceito: arquivar Listas importadas deixa de ser necessário para aliviar a carga.
- **D-18-10:** A **Busca por padrão só traz o que está ativo**, com a opção **"incluir arquivadas"**. Itens na lixeira ficam só na tela Lixeira.

### Entrega em degraus e a prova
- **D-18-11:** **Dois degraus**, cada um uma publicação separada (API na VM pelo `publicar.sh` do dono; web na Vercel). **Degrau 1:** cache da hidratação (passo 2 da Fase 13: pular a releitura quando a revisão que a trava devolve não mudou, que acelera leitura e gravação) e arquivados e lixeira fora da carga (D-18-09), sem mexer nas 25 telas. **Degrau 2:** estrutura + Lista aberta, rotas de Tarefas por Lista, Busca no servidor e as telas das D-18-05 a D-18-08.
- **D-18-12:** A fase fecha com **medida em produção, pelo dono**, nas 4 telas do relato (Contas a pagar, Solicitações de pagamento, Contas a receber, Backlog): **abrir em até 3 s e trocar de Lista em menos de 1 s**, mais um teste de digitação na Busca. Antes disso, um **gate local** com um banco de ~6.500 Tarefas sintéticas (ou a cópia de `~/n1-ensaio`, se servir). Mesmo teste do relato: Chrome, conta de administrador, 6.504 Tarefas reais.
- **D-18-13:** **Aproximar a API do banco fica fora da fase** (passo 3 da Fase 13, decisão de infra do dono: API em Chicago, banco em Oregon, ~52 ms por ida). A fase **mede** e registra, por leitura, o número de idas e o tempo (o log `idasEVoltas` e o tempo de `hidratar` já existem na gravação), para o dono decidir a mudança com dado na mão. A fase não depende de a infra mudar para fechar.

### Claude's Discretion
O dono escolheu a opção recomendada em todas as perguntas; nenhuma ficou como "você decide". Ficam para a pesquisa e o planejamento, dentro dos limites acima:
- Formato das rotas novas (`/listas/:id/tarefas`, `/tarefas/:id`, consulta de busca, contagens), paginação e ordenação no servidor.
- Tamanho máximo e política de descarte das Listas guardadas na memória (D-18-03).
- Atraso (debounce) da Busca no servidor e quantidade de acertos por resposta.
- Como o cache de hidratação é invalidado (por revisão) e onde mora (processo da API).
- Como o store da web passa a conviver com um `DataState` **parcial** (ver Specifics, risco 1).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Decisões herdadas e fatos medidos
- `.planning/PROJECT.md` — D-DEC-01 (hidratar o `DataState` inteiro por Espaço, rodar a operação pura sem alterá-la), D-DEC-02 (`plataforma.registros` genérica, colunas geradas), D-DEC-06 ("escala futura por recorte de Lista, sem mudar o formato do `DataState`"). Esta fase é o "recorte de Lista" que D-DEC-06 deixou previsto.
- `.planning/codebase/CONCERNS.md` §"Performance Bottlenecks" — "Full DataState Hydration on Every Operation": o teto previsto era de 2.000 a 3.000 registros por Espaço; o caminho de melhora descrito é carregar só a Lista e seus registros, com `where`.
- `.planning/ROADMAP.md` — Phase 13 (passos 2 e 3 abertos) e Phase 18.
- `.planning/phases/15-unifica-o-do-crm-telas-no-modelo-novo-e-remo-o-do-modelo-ant/15-CONTEXT.md` — o CRM novo por rotas por recurso, `?estado=na_lixeira` (UCR-07) e o padrão `apps/web/src/dados/crm/`.
- `docs/08-migracao-financeiro/04-spike-persistencia.md` — a única medida antiga de tamanho do estado (906 registros / 475 KB), anterior ao Financeiro e ao espelho do ClickUp.
- Memória do projeto: Fase 13 (`1d0c554`, gravação em 2 idas; ~52 ms por ida; hidratação em uso real 500 a 800 ms).

### Caminho de carga (o que a fase troca)
- `apps/web/src/app/(shell)/layout.tsx` — o Server Component que espera o estado inteiro antes de montar a casca; `SessaoProvider`.
- `apps/web/src/dados/estado-inicial.ts` — `carregarEstadoInicial()`, `fetch ${API_URL}/estado` com `cache: "no-store"`.
- `apps/web/src/dados/store.ts` — `criarStore`, a releitura por revisão (5 s), `useData`, a cópia local do estado.
- `apps/web/src/dados/transporte.ts` — `EstadoDoServidor`, o contrato do transporte.
- `apps/api/src/rotas/estado.ts` — `GET /estado`, `GET /estado/revisao`, `visibilidadePara`, `filtrarOrdens`, `maiorIdDe`.
- `apps/api/src/persistencia/repositorio.ts` — `hidratar()` (leitura inteira de `plataforma.registros`) e `executar()` (a gravação hidrata o Espaço inteiro).
- `packages/dominio/src/derive-visibilidade.ts` — `visibilidadePara`, `memberSeesTask`, `filtrarOrdens` (a regra de acesso que as rotas novas precisam repetir no servidor).

### Telas que leem `.tasks` (as 25 que o recorte toca)
- `apps/web/src/app/(shell)/estrutura/listas/[lista]/page.tsx`, `estrutura/pastas/[pasta]/page.tsx`, `estrutura/espacos/[espaco]/page.tsx`
- `apps/web/src/app/(shell)/buscar/page.tsx`
- `apps/web/src/features/shell/compartilhadas-comigo.tsx`
- `apps/web/src/app/(shell)/configuracoes/lixeira/page.tsx`, `configuracoes/tags/page.tsx`, `configuracoes/campos/page.tsx`
- `apps/web/src/app/(shell)/ia/aprovacoes/page.tsx`, `crm/reunioes/[reuniao]/page.tsx`
- `apps/web/src/features/estrutura/financeiro/contas-view.tsx`, `conta-drawer.tsx`, `tarefa-completa.tsx`, `move-task-dialog.tsx`, `mover-conteiner-dialog.tsx`, `container-settings.tsx`, `sprint-panel.tsx`, `configuration-editors.tsx`, `collaboration-editors.tsx`
- A lista completa sai de `grep -rEl "\.tasks\b" apps/web/src` (25 arquivos fora de testes).

### Moldes a seguir
- `apps/api/src/rotas/crm/*.ts` e `apps/web/src/dados/crm/` — rotas por recurso, leitura por HTTP, filtros de estado (`?estado=na_lixeira`).
- `apps/web/src/design/esqueletos` e `EsqueletoDaCasca` — esqueletos que já existem.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/api/src/rotas/crm/*.ts` e `apps/web/src/dados/crm/`: o desenho "uma rota por recurso, a tela fala por HTTP" que a Fase 7 instituiu e a Fase 15 consolidou. As Tarefas ganham o mesmo.
- `useBuscaNoCrm`: o molde da Busca no servidor (D-18-05).
- `@/design/esqueletos` e `EsqueletoDaCasca`: o esqueleto de D-18-02.
- `GET /estado/revisao`: a revisão por Espaço (um número) já serve de gatilho de invalidação para o cache (D-18-11) e para a releitura recortada (D-18-04).
- Colunas geradas `status_id`, `list_id`, `due_date` e os índices parciais da migração `002` (PERS-07): a leitura de "Tarefas da Lista X" já tem índice no banco.
- Log `gravacao medida` com `idasEVoltas` (Fase 13): o ponto de partida da medida de D-18-13.

### Established Patterns
- `DataState` inteiro hidratado por Espaço, operação pura sem alteração, gravar só o diff (D-DEC-01). **A fase mexe só na leitura e no que a tela guarda; o formato do `DataState` e as operações do domínio não mudam** (D-DEC-06).
- Visibilidade: o servidor tira do estado o que o Membro não alcança (`visibilidadePara`); as rotas novas repetem a regra, nunca a deixam só na tela.
- A migração é numerada e imutável; a fase **não deve precisar de migração** de tabela (as Tarefas continuam em `plataforma.registros`, lidas por `list_id`).
- Lista, Pasta e Tarefa guardam `lifecycle` (`ativo`, `arquivado`, `naLixeira`); a barra lateral hoje só os esconde no cliente (`app-shell.tsx`).

### Integration Points
- O layout do shell deixa de esperar o estado inteiro e passa a esperar só a estrutura (e Compartilhadas comigo).
- O store da web passa a conviver com um `DataState` **parcial** e a pedir Tarefas por Lista; as 25 telas deixam de assumir `state.tasks` completo.
- Rotas novas em `apps/api/src/rotas/` para Tarefas por Lista, Tarefa por id, busca e contagens.
- `hidratar()` ganha um caminho de leitura recortada e um cache por revisão.

</code_context>

<specifics>
## Specific Ideas

- **A meta é do relato:** abrir em até 2 a 3 s e trocar de Lista em menos de 1 s, nas quatro telas medidas. Contas a pagar é a que mais pesa (7,9 s, e numa tentativa mais de 30 s).
- **Riscos que a pesquisa precisa fechar antes do plano** (são perguntas para o código, não para o dono):
  1. **A gravação com `DataState` parcial.** O store da web aplica a operação localmente e o servidor a repete sobre o Espaço inteiro (`sequencia` = contador de ids do estado inteiro, para a cópia local gerar os mesmos ids). Com Tarefas de outras Listas ausentes, é preciso provar quais operações dependem de Tarefas que a tela não carregou (mover, mesclar, regras do Financeiro que olham várias Listas).
  2. **Qual coleção pesa nos 32,5 MB.** Não há medida por coleção no repositório (a única é 906 registros / 475 KB, antiga). Tarefas, atividade, comentários ou outra: medir antes de decidir o corte do degrau 1.
  3. **Quanto o degrau 1 sozinho resolve.** O cache pula a releitura no servidor, mas a primeira carga continua embutindo o `DataState` na página; medir antes de prometer o número.
  4. **O que as páginas de Espaço e de Pasta mostram hoje** (D-18-06), antes de confirmar que a visão agregada some.
  5. **O Financeiro (`contas-view.tsx`, 1.038 linhas) pode precisar de mais de uma Lista** (por exemplo, Resumo, conferência de Contas entre Listas). Confirmar se alguma conta ou resumo atravessa Listas.
- **Não mexer no formato do `DataState` nem nas operações do domínio** (D-DEC-06 diz "sem mudar o formato").
- **Ramo próprio.** O código desta fase sai de uma branch a partir da `n1/main` (a Sessão 9 está em `sessao-9/email`, com o checkpoint do 17-16 aberto); a `n1/main` e a VM estão em `46feb80`. A publicação continua do dono, pelo `publicar.sh`.

</specifics>

<deferred>
## Deferred Ideas

- **A busca que perde letras** (`apps/web/src/app/(shell)/buscar/page.tsx:183-196`, valor vindo da URL e `router.replace` a cada tecla). Correção pequena e só da web (estado local mais atraso), em `/gsd-quick`. **Interação com D-18-05:** a busca passa ao servidor, então o campo local com atraso é pré-requisito natural; fazer a correção do campo antes ou junto do degrau 2.
- **Barra lateral: largura ajustável e nome completo ao passar o mouse** (`features/shell/app-shell.tsx`, `linha-da-arvore.tsx`, token `--painel-nav-w`). `/gsd-quick`.
- **Documento (Doc) dentro de Espaços e Pastas.** Função nova e grande; falta a decisão de ontologia (`ontologia/DECISOES-E-PENDENCIAS.md:597`, D1) e a resposta da Mary sobre o que ela tentava criar. `/gsd-spec-phase` antes de planejar.
- **Marcos Paulo é Membro mas nunca entrou:** passo do dono (e-mail real e convite). Já existem `alterarEmailDoConvite` e "Reenviar convite"; confirmar o estado real dele no banco (`pendente` ou `ativo` sem login).
- **"Esqueci a senha" leva a localhost:** Site URL e modelo de e-mail do Supabase. O código usa o `Origin` da requisição; a causa provável é configuração. Passo do dono.
- **Aproximar a API do banco** (passo 3 da Fase 13): infra do dono; a fase só mede (D-18-13).
- **A conta `ferramentas@` sem nome** (aparece o e-mail na saudação e em "Criada por"): detalhe menor, fora desta fase.

### Reviewed Todos (not folded)
Nenhum — `todo.match-phase 18` não encontrou correspondências.

</deferred>

---

*Phase: 18-Lentidão do CRM: abrir rápido e trocar de Lista sem travar*
*Context gathered: 2026-11-26*
