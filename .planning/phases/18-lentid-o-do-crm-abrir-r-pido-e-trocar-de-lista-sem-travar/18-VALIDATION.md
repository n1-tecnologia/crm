---
phase: "18"
slug: "lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-11-26"
---

# Phase 18 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Fonte: `18-RESEARCH.md` § Validation Architecture. Mapa por tarefa preenchido pelo planejador (20 planos, 11 ondas).

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest ^5.0.0 (domínio, api, web); Playwright 1.63.0 só em `apps/web/e2e` (sem login) |
| **Config file** | `apps/api/vitest.config.mts` (`fileParallelism: false`, `testTimeout 180_000`, `setupFiles: ambiente-de-teste.ts`); `apps/web/vitest.config.mts` (`environment: "node"`, `jsdom` por arquivo); `packages/dominio` (`vitest run`) |
| **Quick run command** | domínio: `cd packages/dominio && npx vitest run src/<arquivo>.test.ts && npx tsc --noEmit` · api sem banco: `cd apps/api && DATABASE_URL= DATABASE_URL_MIGRACAO= npx vitest run src/<arquivo>.test.ts && npx tsc --noEmit` · api com banco: contêiner `crm-n1-pg-18NN` próprio do plano na porta `558NN` (`docker rm -f` antes e depois, `pg_isready`, `npm run --silent migrar`, `exit $s`) · web: `cd apps/web && npx vitest run src/<arquivo> && npx tsc --noEmit && npx eslint <arquivos>` |
| **Full suite command** | `npm run check` na raiz com `DATABASE_URL`/`DATABASE_URL_MIGRACAO` exportadas para o Postgres de Docker migrado (nunca o `.env`, que aponta para produção); o `check` do CI pula os testes de banco |
| **Estimated runtime** | quick ~30–60 s por workspace; full ~3–5 min em Docker local (13–17 min contra o banco remoto) |

**Cache nos testes:** `apps/api/src/testes/ambiente-de-teste.ts` nasce com `CACHE_DO_ESPACO=off` (43 testes escrevem em `plataforma.registros` direto no SQL); os testes do cache e os cenários de escala ligam com `vi.stubEnv("CACHE_DO_ESPACO", "on")` e `CACHE_DO_ESPACO_CONGELAR=1`.

**Baseline que NÃO é regressão:** `outbox-worker` casos h–k; `colunas-geradas` "ordena como dueDate.value" / "planejador escolhe o índice"; `lote-contas-a-pagar (d)` só contra banco remoto.

---

## Sampling Rate

- **After every task commit:** o `<automated>` da tarefa (quick run do workspace tocado; com banco, o contêiner próprio do plano)
- **After every plan wave:** `npm run typecheck` + testes dos workspaces tocados + a suíte de banco do arquivo (Docker local)
- **Gate de degrau:** 18-07 Task 1 (Degrau 1) e 18-20 Task 1 (Degrau 2): cenário de escala + `npm run check` em Docker migrado (+ `next build` no Degrau 2)
- **Before `/gsd-verify-work`:** os dois gates verdes + o roteiro do dono (18-07 Task 3 e 18-20 Task 3, D-18-12)
- **Max feedback latency:** 60 seconds (quick run)

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 18-01-T1 | 18-01 | 1 | D-18-12, D-18-13 | T-18-01, T-18-03 | CLI em transação `read only`; Espaço grande só em banco local | integração (banco 55801) | `npx vitest run src/observabilidade/tamanho-do-espaco.test.ts` | ❌ W0 | ⬜ pending |
| 18-01-T2 | 18-01 | 1 | D-18-11 | T-18-07 | nenhum escritor de `registros` fora da lista com motivo | unit (código-fonte) | `npx vitest run src/testes/espaco-grande.test.ts src/persistencia/escritores-de-registros.test.ts` | ❌ W0 | ⬜ pending |
| 18-01-T3 | 18-01 | 1 | D-18-13 | — | doc do comando só-leitura | grep | `grep -c "espaco:tamanho" apps/api/src/observabilidade/CONTEXT.md` | ✅ | ⬜ pending |
| 18-02-T1 | 18-02 | 1 | D-18-11 | T-18-04 | `visibilidadePara` com a mesma saída por Membro, sem O(N²) | unit domínio | `npx vitest run src/derive-visibilidade.test.ts src/derive-visibilidade-escala.test.ts` | ❌ W0 | ⬜ pending |
| 18-02-T2 | 18-02 | 1 | D-18-09 | T-18-05 | corte por ciclo efetivo; ativo ∪ inativos = visível | unit domínio | `npx vitest run src/fatias-do-estado.test.ts` | ❌ W0 | ⬜ pending |
| 18-03-T1 | 18-03 | 2 | D-18-11 | T-18-06 | cache por Espaço/Membro da sessão; corpo idêntico com e sem cache | integração (banco 55803) | `npx vitest run src/rotas/estado-cache.test.ts src/rotas/estado.test.ts` | ❌ W0 | ⬜ pending |
| 18-03-T2 | 18-03 | 2 | D-18-11 | T-18-08, T-18-09 | teto LRU, TTL 60 s, um voo só, desligar, congelado | unit | `npx vitest run src/persistencia/cache-do-espaco.test.ts` | ❌ W0 | ⬜ pending |
| 18-03-T3 | 18-03 | 2 | D-18-13 | T-18-10 | "leitura medida" só com números; nada no corpo/cabeçalho | integração (banco 55803) | `npx vitest run src/rotas/estado-cache.test.ts src/rotas/operacoes-medicao.test.ts` | ❌ W0 | ⬜ pending |
| 18-04-T1 | 18-04 | 3 | D-18-11 | T-18-11, T-18-12, T-18-13 | 2 idas com acerto; cache == banco depois de 20 gravações; recusa/conflito/exceção não tocam | integração (banco 55804) | `npx vitest run src/persistencia/unidade-de-trabalho-cache.test.ts src/persistencia/unidade-de-trabalho-em-lote.test.ts src/persistencia/unidade-de-trabalho-concorrencia.test.ts src/persistencia/unidade-de-trabalho-trava.test.ts src/persistencia/persistencia.test.ts` | ❌ W0 | ⬜ pending |
| 18-04-T2 | 18-04 | 3 | D-18-13 | — | `cache` em "gravacao medida"; relatório lê linhas antigas | unit | `npx vitest run src/rotas/operacoes-medicao.test.ts src/observabilidade/medicao-da-gravacao.test.ts` | ✅ (estender) | ⬜ pending |
| 18-05-T1 | 18-05 | 3 | D-18-09 | T-18-14, T-18-15, T-18-16 | inativos por perfil; 404 uniforme; query `.strict()` | integração (banco 55805) | `npx vitest run src/rotas/estado-inativos.test.ts src/rotas/estado-cache.test.ts` | ❌ W0 | ⬜ pending |
| 18-05-T2 | 18-05 | 3 | D-18-11 | T-18-14 | leitores de `GET /estado` sem afrouxar visibilidade | integração + e2e (banco 55805) | `npx vitest run src/rotas/estado.test.ts … src/seguranca/inventario-de-rotas.test.ts src/e2e/criar-conta.test.ts src/e2e/falhas-injetadas.test.ts` | ✅ (estender) | ⬜ pending |
| 18-06-T1 | 18-06 | 4 | D-18-09, D-18-07 | T-18-18 | Lixeira por `GET /estado/inativos`; 404 da api antiga = nada | unit web | `npx vitest run src/dados/store-inativos.test.ts src/dados/store.test.ts src/dados/transporte.test.ts` | ❌ W0 | ⬜ pending |
| 18-06-T2 | 18-06 | 4 | D-18-09 | — | interruptores; re-solicitação depois de re-hidratar | unit web + tokens | `npx vitest run src/dados/store-inativos.test.ts src/dados/store.test.ts` + `npm run verificar:tokens` | ❌ W0 | ⬜ pending |
| 18-07-T1 | 18-07 | 5 | D-18-11, D-18-12 | — | gate local do Degrau 1 na escala do relato | e2e (banco 55807) + suíte | `npx vitest run src/e2e/escala-degrau-1.test.ts` + `npm run check` | ❌ W0 | ⬜ pending |
| 18-07-T2 | 18-07 | 5 | D-18-11 | T-18-19, T-18-22 | gzip só de JSON; SSE intacto | prova nginx (Docker) | `bash apps/api/deploy/provar-nginx.sh` | ✅ (estender) | ⬜ pending |
| 18-07-T3 | 18-07 | 5 | D-18-11, D-18-12, D-18-13 | T-18-20, T-18-21 | publicação e medida só do dono, só leitura | manual (dono) | — (checkpoint:human-action) | — | ⬜ pending |
| 18-08-T1 | 18-08 | 6 | D-18-01, D-18-06, D-18-07 | T-18-23, T-18-24 | estrutura ∪ fatias = ativo visível; contagens == `abertasEm` | unit domínio | `npx vitest run src/fatias-do-estado.test.ts` | ❌ W0 | ⬜ pending |
| 18-08-T2 | 18-08 | 6 | D-18-05, D-18-08, D-18-10 | T-18-25 | busca literal sem lixeira; Tarefa por id | unit domínio | `npx vitest run src/fatias-do-estado.test.ts src/consultas-de-tarefas.test.ts` | ❌ W0 | ⬜ pending |
| 18-08-T3 | 18-08 | 6 | D-18-01 | — | digesto == `notificacoesDoMembro`/`recortesDeTarefas` | unit domínio | `npx vitest run src/digesto-do-membro.test.ts src/derive-resumo.test.ts` | ❌ W0 | ⬜ pending |
| 18-09-T1 | 18-09 | 7 | D-18-01, D-18-07, D-18-11 | T-18-26, T-18-28, T-18-29 | paridade por 7 perfis (estrutura + Listas + inativos) | integração (banco 55809) | `npx vitest run src/rotas/estado-estrutura.test.ts src/rotas/estado.test.ts src/seguranca/inventario-de-rotas.test.ts` | ❌ W0 | ⬜ pending |
| 18-09-T2 | 18-09 | 7 | D-18-08 | T-18-26, T-18-27, T-18-28 | 404 uniforme; por-ids sem oráculo; `secret` | integração (banco 55809) | `npx vitest run src/rotas/tarefas-por-id.test.ts src/rotas/anexos-da-tarefa.test.ts` | ❌ W0 | ⬜ pending |
| 18-09-T3 | 18-09 | 7 | D-18-06 | — | contagens == `abertasEm`, só Listas visíveis | integração (banco 55809) | `npx vitest run src/rotas/tarefas-contagens.test.ts` | ❌ W0 | ⬜ pending |
| 18-10-T1 | 18-10 | 8 | D-18-05, D-18-10 | T-18-31, T-18-32 | busca recortada por perfil; `q` 2..100; sem lixeira | integração (banco 55810) | `npx vitest run src/rotas/tarefas-busca.test.ts` | ❌ W0 | ⬜ pending |
| 18-10-T2 | 18-10 | 8 | D-18-01 | T-18-33 | digesto só do Membro da sessão; paridade do selo | integração (banco 55810, `TZ=America/Sao_Paulo`) | `npx vitest run src/rotas/tarefas-digestos.test.ts` | ❌ W0 | ⬜ pending |
| 18-10-T3 | 18-10 | 8 | D-18-07 | T-18-34, T-18-35 | usos/sucessão/Atividade recortados | integração (banco 55810) | `npx vitest run src/rotas/tarefas-usos.test.ts` | ❌ W0 | ⬜ pending |
| 18-11-T1 | 18-11 | 7 | D-18-01 | T-18-36 | H3: diff filtrado; `sequencia` com piso | unit web | `npx vitest run src/dados/store-parcial.test.ts src/dados/store.test.ts` | ❌ W0 | ⬜ pending |
| 18-11-T2 | 18-11 | 7 | D-18-03, D-18-04, D-18-08 | T-18-37, T-18-38, T-18-39 | H1 garantir; teto; re-hidratação sem `GET /estado` | unit web | `npx vitest run src/dados/fatias.test.ts src/dados/store-parcial.test.ts` | ❌ W0 | ⬜ pending |
| 18-11-T3 | 18-11 | 7 | D-18-03 | — | hooks de fatia | unit web (jsdom) | `npx vitest run src/dados/tarefas/fatias.test.tsx` | ❌ W0 | ⬜ pending |
| 18-12-T1 | 18-12 | 8 | D-18-01, D-18-02 | T-18-40, T-18-41 | casca sem `await`; `usuarioAtual` antes do Suspense | unit web (jsdom) | `npx vitest run src/dados/casca-fatiada.test.tsx` | ❌ W0 | ⬜ pending |
| 18-12-T2 | 18-12 | 8 | D-18-03, D-18-04 | — | pré-carga; volta na hora; build | unit web + build | `npx vitest run src/dados/casca-fatiada.test.tsx` + `npm run build -w @n1/web` | ❌ W0 | ⬜ pending |
| 18-13-T1 | 18-13 | 9 | D-18-06 | T-18-42 | contagem do servidor, sem 0 inventado | unit web (jsdom) | `npx vitest run src/dados/tarefas/contagens.test.tsx` | ❌ W0 | ⬜ pending |
| 18-13-T2 | 18-13 | 9 | D-18-06 | T-18-43 | gesto desabilitado sem contagem | unit web | `npx vitest run src/dados/tarefas/contagens.test.tsx src/features/estrutura` | ❌ W0 | ⬜ pending |
| 18-14-T1 | 18-14 | 9 | D-18-05, D-18-10 | T-18-44 | uma requisição por pausa; sem lixeira | unit web (jsdom, timers falsos) | `npx vitest run src/dados/tarefas/busca.test.tsx` | ❌ W0 | ⬜ pending |
| 18-14-T2 | 18-14 | 9 | D-18-05 | T-18-45, T-18-46 | escolher → garantir → operação | unit web | `npx vitest run src/features/ia src/features/estrutura/collaboration src/dados/tarefas` | ❌ W0 | ⬜ pending |
| 18-15-T1 | 18-15 | 9 | D-18-08 | T-18-47 | ficha por id; "não encontrada" uniforme | unit web (jsdom) | `npx vitest run src/dados/tarefas/tarefa-completa.test.tsx src/dados/tarefas/fatias.test.tsx` | ❌ W0 | ⬜ pending |
| 18-15-T2 | 18-15 | 9 | D-18-08 | T-18-48 | gaveta/mover só com a Tarefa garantida | unit web | `npx vitest run src/dados/tarefas/tarefa-completa.test.tsx src/features/estrutura/financeiro` | ❌ W0 | ⬜ pending |
| 18-16-T1 | 18-16 | 10 | D-18-07, D-18-08 | T-18-49, T-18-50 | Aprovações num pedido só; Reunião por id | unit web (jsdom) | `npx vitest run src/dados/tarefas/tarefas-citadas.test.tsx` | ❌ W0 | ⬜ pending |
| 18-16-T2 | 18-16 | 10 | D-18-08 | — | Vínculos do CRM garantidos por id | unit web | `npx vitest run src/dados/tarefas/tarefas-citadas.test.tsx src/dados/crm/tarefas-conversacionais.test.ts src/features/crm` | ❌ W0 | ⬜ pending |
| 18-17-T1 | 18-17 | 9 | D-18-01 | T-18-51, T-18-52 | selo == soma de hoje | unit web (jsdom) | `npx vitest run src/dados/tarefas/digesto.test.tsx src/features/shell` | ❌ W0 | ⬜ pending |
| 18-17-T2 | 18-17 | 9 | D-18-01 | — | Notificações/Início/robô pelo digesto | unit web | `npx vitest run src/features/inicio src/dados/tarefas/digesto.test.tsx` | ❌ W0 | ⬜ pending |
| 18-17-T3 | 18-17 | 9 | D-18-01 | — | Minhas Tarefas paginada | unit web | `npx vitest run src/dados/tarefas/digesto.test.tsx` | ❌ W0 | ⬜ pending |
| 18-18-T1 | 18-18 | 9 | D-18-07 | T-18-54 | usos só ao abrir | unit web (jsdom) | `npx vitest run src/dados/tarefas/consultas-raras.test.tsx` | ❌ W0 | ⬜ pending |
| 18-18-T2 | 18-18 | 9 | D-18-07 | — | Compartilhadas pela regra do domínio | unit web | `npx vitest run src/dados/tarefas/consultas-raras.test.tsx src/features/shell src/features/ia/agentes` | ❌ W0 | ⬜ pending |
| 18-18-T3 | 18-18 | 9 | D-18-07 | T-18-53, T-18-55 | Auditoria/Membro sob demanda | unit web | `npx vitest run src/dados/tarefas/consultas-raras.test.tsx "src/app/(shell)/configuracoes"` | ❌ W0 | ⬜ pending |
| 18-19-T1 | 18-19 | 9 | D-18-12 | — | decisão do OQ-1 com a medida do Chrome | manual (dono) | — (checkpoint:decision) | — | ⬜ pending |
| 18-19-T2 | 18-19 | 9 | D-18-12 | T-18-56 | teto de desenho; totais e lote sobre tudo | unit web (jsdom) | `npx vitest run src/features/estrutura/linhas-por-vez.test.tsx src/features/estrutura/financeiro` | ❌ W0 | ⬜ pending |
| 18-19-T3 | 18-19 | 9 | D-18-12 | T-18-56 | teto na TabelaDeTarefas | unit web | `npx vitest run src/features/estrutura/linhas-por-vez.test.tsx src/features/estrutura/pagina-da-lista-visualizacoes.test.tsx` | ❌ W0 | ⬜ pending |
| 18-20-T1 | 18-20 | 11 | D-18-12 | — | gate local do Degrau 2 (servidor + cliente) | e2e (banco 55820) + suíte + build | `npx vitest run src/e2e/escala-degrau-2.test.ts` + `npx vitest run src/dados/escala.test.ts` + `npm run check` + `npm run build -w @n1/web` | ❌ W0 | ⬜ pending |
| 18-20-T2 | 18-20 | 11 | D-18-01 | T-18-59 | nenhum leitor novo de Tarefa sem escopo | unit (código-fonte) | `npx vitest run src/dados/leitores-de-tarefas.test.ts` | ❌ W0 | ⬜ pending |
| 18-20-T3 | 18-20 | 11 | D-18-12, D-18-13 | T-18-57, T-18-58 | publicação api → web; medida só leitura | manual (dono) | — (checkpoint:human-action) | — | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `apps/api/src/testes/espaco-grande.ts` — gerador do Espaço sintético (6.504 Tarefas, ~6 Atividades/Tarefa, 4 Listas) sobre `semear`; promove os scripts `18-RESEARCH-medidas/01..05` → **18-01-T1**
- [ ] CLI só-leitura `espaco:tamanho` (`medirTamanho` + SQL de `lifecycle`/`list_id`/Atividade/`links`/`files`) para o dono rodar em produção → **18-01-T1**
- [ ] `apps/api/src/persistencia/cache-do-espaco.test.ts` → **18-03-T2**; `unidade-de-trabalho-cache.test.ts` → **18-04-T1**
- [ ] Testes de rota com o espaço de vazamento para a paridade por perfil: `estado-inativos` (**18-05-T1**), `estado-estrutura`/`tarefas-por-id`/`tarefas-contagens` (**18-09**), `tarefas-busca`/`tarefas-digestos`/`tarefas-usos` (**18-10**)
- [ ] `apps/web/src/dados/store-parcial.test.ts` → **18-11-T1/T2**; `apps/web/src/dados/escala.test.ts` (razão de tempo) → **18-20-T1**
- [ ] Guarda por teste: nenhum arquivo fora da lista com motivo escreve em `plataforma.registros` → **18-01-T2**
- [ ] Perfil de Chrome no clique de Contas a pagar (OQ-1) — pedido ao dono em **18-07-T3**, decidido em **18-19-T1**

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Composição real de produção (arquivadas, lixeira, `links`, `files`, Atividade) | D-18-12/13 | só leitura em produção, rodada pelo dono | `npm run espaco:tamanho -w @n1/api -- --workspace=ws_n1` na VM (18-07 Task 3, passo 5) |
| Custo de desenho de ~2,9 mil linhas (OQ-1) | D-18-12 | precisa de Chrome com sessão e dados reais | Perfil de Performance no clique de Contas a pagar (18-07 Task 3, passo 6); decisão em 18-19 Task 1 |
| Abrir em até 3 s nas 4 telas do relato (Contas a pagar, Solicitações de pagamento, Contas a receber, Backlog) | D-18-12 | Chrome autenticado, Vercel e as 6.504 Tarefas reais só existem em produção; a publicação é do dono | 18-20 Task 3, passo 5 (conta de administrador; HAR da abertura) |
| Trocar de Lista em menos de 1 s | D-18-12 | idem | 18-20 Task 3, passo 5 (perfil de Performance se passar de 1 s) |
| Teste de digitação na Busca (nenhuma letra perdida) | D-18-05 | depende do campo da `/buscar` (`/gsd-quick` à parte) e do Chrome | 18-20 Task 3, passos 4 e 6 (uma requisição `/tarefas?q=` por pausa) |
| Idas e tempo por leitura em produção | D-18-13 | só o journal da VM tem | `sudo journalctl --no-pager -u n1-crm-api.service -n 80 \| grep -E "leitura medida\|gravacao medida"` (18-07 e 18-20, Task 3) |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or are owner checkpoints (18-07-T3, 18-19-T1, 18-20-T3)
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references (each new test file is created by the task that first runs it)
- [x] No watch-mode flags
- [x] Feedback latency < 60s for quick runs (the two degree gates are longer by design)
- [ ] `nyquist_compliant: true` set in frontmatter (by `/gsd-validate-phase` after execution)

**Approval:** pending
