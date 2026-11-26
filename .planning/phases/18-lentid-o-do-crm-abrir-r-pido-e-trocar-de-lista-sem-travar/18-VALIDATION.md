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
> Fonte: `18-RESEARCH.md` § Validation Architecture. O planejador preenche o mapa por tarefa.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest ^5.0.0 (domínio, api, web); Playwright 1.63.0 só em `apps/web/e2e` (sem login) |
| **Config file** | `apps/api/vitest.config.mts` (`fileParallelism: false`, `testTimeout 180_000`, `setupFiles: ambiente-de-teste.ts`); `apps/web/vitest.config.mts` (`environment: "node"`, `jsdom` por arquivo); `packages/dominio` (`vitest run`) |
| **Quick run command** | domínio: `cd packages/dominio && npx vitest run src/derive-visibilidade.test.ts && npx tsc --noEmit` · api sem banco: `cd apps/api && DATABASE_URL= DATABASE_URL_MIGRACAO= npx vitest run src/rotas/estado.test.ts && npx tsc --noEmit` · web: `cd apps/web && npx vitest run src/dados/store.test.ts && npx tsc --noEmit` |
| **Full suite command** | `npm run check` na raiz, contra Postgres local de Docker com URL explícita (nunca o `.env`, que aponta para produção); o `check` do CI pula os testes de banco |
| **Estimated runtime** | quick ~30–60 s por workspace; full ~3 min em Docker local (13–17 min contra o banco remoto) |

---

## Sampling Rate

- **After every task commit:** Run o quick run do workspace tocado
- **After every plan wave:** `npm run typecheck` + testes dos 3 workspaces tocados + a suíte de banco do arquivo (Docker local)
- **Before `/gsd-verify-work`:** `npm run check` em Docker local migrado + gate de escala sintético verdes; depois o roteiro do dono (D-18-12)
- **Max feedback latency:** 60 seconds (quick run)

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 18-TBD | — | — | D-18-01 | T-18 / V4 | estrutura sem Tarefas nem Atividade; `sequencia` presente; paridade de visibilidade por perfil | integração (banco) | `cd apps/api && npx vitest run src/rotas/estado-estrutura.test.ts` | ❌ W0 | ⬜ pending |
| 18-TBD | — | — | D-18-02/03/04 | — | Lista guardada com teto; releitura recortada não chama `GET /estado` | unit web | `cd apps/web && npx vitest run src/dados/store-parcial.test.ts` | ❌ W0 | ⬜ pending |
| 18-TBD | — | — | D-18-05/10 | T-18 / V5 | busca no servidor respeita `memberSeesTask`; `q` ≤ 100, mínimo 2; arquivadas só com opção | integração (banco) + web | `cd apps/api && npx vitest run src/rotas/tarefas-busca.test.ts` | ❌ W0 | ⬜ pending |
| 18-TBD | — | — | D-18-06 | — | contagens == `abertasEm` | integração/paridade | `cd apps/api && npx vitest run src/rotas/tarefas-contagens.test.ts` | ❌ W0 | ⬜ pending |
| 18-TBD | — | — | D-18-07/08 | T-18 / V4 | digesto == `notificacoesDoMembro`; Tarefa por id com 404 uniforme | integração | `cd apps/api && npx vitest run src/rotas/tarefas-digestos.test.ts` | ❌ W0 | ⬜ pending |
| 18-TBD | — | — | D-18-09 | — | arquivadas e lixeira fora da carga; `inativos` sob demanda | integração | `cd apps/api && npx vitest run src/rotas/estado-inativos.test.ts` | ❌ W0 | ⬜ pending |
| 18-TBD | — | — | D-18-11 | — | cada degrau publicável sozinho; `GET /estado` antigo continua válido | contrato | `cd apps/api && npx vitest run src/rotas/estado.test.ts` | ✅ (estender) | ⬜ pending |
| 18-TBD | — | — | D-18-11 | T-18 / cache | cache por revisão: 2 idas com acerto/erro; escritor externo invalida; cache == hidratação | integração (banco) | `cd apps/api && npx vitest run src/persistencia/cache-do-espaco.test.ts src/persistencia/unidade-de-trabalho-cache.test.ts` | ❌ W0 | ⬜ pending |
| 18-TBD | — | — | D-18-13 | — | `"gravacao medida"` com `cache` e `idasEVoltas` | unit | `cd apps/api && npx vitest run src/rotas/operacoes-medicao.test.ts` | ✅ (estender) | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `apps/api/src/testes/espaco-grande.ts` — gerador do Espaço sintético (~6,5 mil Tarefas, ~6 Atividades/Tarefa, 4 Listas) sobre `semear`; promove os scripts `18-RESEARCH-medidas/01..05`
- [ ] CLI só-leitura `espaco:tamanho` (usa `medirTamanho` + SQL de `lifecycle`/`list_id`) para o dono rodar em produção
- [ ] `apps/api/src/persistencia/cache-do-espaco.test.ts`, `unidade-de-trabalho-cache.test.ts`
- [ ] Testes de rota (`estado-estrutura`, `estado-inativos`, `tarefas-*`) usando `testes/espaco-de-vazamento.ts` para a paridade por perfil
- [ ] `apps/web/src/dados/store-parcial.test.ts` e `apps/web/src/dados/escala.test.ts` (asserção por razão de tempo, não por ms)
- [ ] Guarda por teste: nenhum arquivo fora de `repositorio.ts`/`unidade-de-trabalho.ts`/`referencias.ts` escreve em `plataforma.registros` sem avançar a revisão
- [ ] Perfil de Chrome com API falsa (OQ-1) — opcional, ou delegar ao dono

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Abrir em até 3 s nas 4 telas do relato (Contas a pagar, Solicitações de pagamento, Contas a receber, Backlog) | D-18-12 | Chrome autenticado, Vercel e as 6.504 Tarefas reais só existem em produção; a publicação é do dono | Conta de administrador, mesmo teste do relato de 2026-11-23; cronometrar a abertura e guardar o HAR |
| Trocar de Lista em menos de 1 s | D-18-12 | idem | Cronometrar o clique nas 4 telas; perfil de Performance se passar de 1 s (OQ-1: DOM de ~2,9 mil linhas) |
| Teste de digitação na Busca (nenhuma letra perdida) | D-18-05 | depende do campo da `/buscar` (`/gsd-quick` à parte) e do Chrome | Digitar rápido, conferir uma requisição por pausa e o resultado final |
| Composição real de produção (arquivadas, lixeira, `links`, `files`, Atividade) | D-18-12/13 | só leitura em produção, rodada pelo dono | SQL só-leitura / CLI `espaco:tamanho` entregue no plano |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 60s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
