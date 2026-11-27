---
phase: "19"
slug: "documento-nos-espa-os-e-pastas"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-11-27"
---

# Phase 19 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Fonte: `## Validation Architecture` de `19-RESEARCH.md`.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 5.0.1 nos três workspaces |
| **Config file** | `packages/dominio/vitest.config.mts`, `apps/api/vitest.config.mts` (setup `src/testes/ambiente-de-teste.ts`, `fileParallelism: false`), `apps/web/vitest.config.mts` |
| **Quick run command** | domínio: `npx vitest run --root packages/dominio <arquivo>`; api e web: `cd apps/<ws> && npx vitest run <arquivo>` (0,5-0,9 s por arquivo) |
| **Full suite command** | `npm run check` na raiz (typecheck, lint, tokens, contratos e testes dos 3 workspaces; 13-17 min) |
| **Estimated runtime** | ~1 s por arquivo; ~15 min a suíte completa |

Regra de banco: a `.env` do dono aponta para PRODUÇÃO e nunca é lida. Testes da api que precisam de Postgres rodam contra um container Docker próprio (`crm-n1-pg-19xx`, porta 559xx) com `DATABASE_URL` e `DATABASE_URL_MIGRACAO` exportados para ele; sem banco, os testes de banco pulam. Falhas ambientais conhecidas que não são regressão: `whatsapp-cloud` "503 dizendo o que falta" (passa com `META_APP_SECRET=`), outbox-worker h–k, colunas-geradas, lote-contas-a-pagar (d).

---

## Sampling Rate

- **After every task commit:** o(s) arquivo(s) de teste da tarefa + `npm run typecheck` (raiz)
- **After every plan wave:** `npm run test -w @n1/dominio` e, conforme a onda, `-w @n1/api` / `-w @n1/web`
- **Before `/gsd-verify-work`:** `npm run check` verde, mais o roteiro humano em navegador autenticado (duas abas, conflito, F5, Lixeira)
- **Max feedback latency:** 60 segundos por tarefa

---

## Per-Task Verification Map

| Behavior | Requirement | Test Type | Automated Command | File Exists | Status |
|----------|-------------|-----------|-------------------|-------------|--------|
| criar, nome único entre irmãos, título 1..120, prefixo `dcm`, só `space`/`folder` | D-19-01/02 | unit | `npx vitest run --root packages/dominio src/operations/docs.test.ts` | ❌ W0 | ⬜ pending |
| `corposDeDoc` ausente em `semInativos`, `estruturaDoEstado`, `inativosDe`, diferença e `ordens` | D-19-03 | unit | `npx vitest run --root packages/dominio src/fatias-do-estado.test.ts` | ✅ estender | ⬜ pending |
| api: `resposta-recortada` retira o corpo; `recorteDe` tira `ordens.corposDeDoc` | D-19-03 | unit sem banco | `cd apps/api && npx vitest run src/rotas/resposta-recortada.test.ts` | ❌ W0 | ⬜ pending |
| 100.000 aceita, 100.001 recusa, sem efeito na recusa | D-19-04 | unit | `npx vitest run --root packages/dominio src/operations/docs.test.ts` | ❌ W0 | ⬜ pending |
| `linkSeguro` e renderer Markdown (HTML bruto, `javascript:`, `data:`, ReDoS < 200 ms) | D-19-05 | unit | `npx vitest run --root packages/dominio src/link-seguro.test.ts` e `cd apps/web && npx vitest run src/features/documento/markdown.test.tsx` | ❌ W0 | ⬜ pending |
| autosave 2 s, saída do campo, desmontagem, single-flight, "Salvando…"/"Salvo" | D-19-06 | web (timers falsos) | `cd apps/web && npx vitest run src/dados/docs.test.tsx` | ❌ W0 | ⬜ pending |
| `idsNaoConfirmados` isenta `corposDeDoc` | D-19-06 | unit | `cd apps/web && npx vitest run src/dados/store.test.ts` | ✅ estender | ⬜ pending |
| recusa por `baseUpdatedAt` sem efeito e com a frase exata | D-19-07 | unit | `npx vitest run --root packages/dominio src/operations/docs.test.ts` | ❌ W0 | ⬜ pending |
| `mayBuild`: Convidado, suspenso e quem não alcança o pai recusados; Membro comum cria | D-19-08 | unit | idem | ❌ W0 | ⬜ pending |
| `visibilidadePara` oculta Doc e corpo de quem não alcança o pai; ancestral exposto só pelo nome NÃO libera; ids em `ocultos`; Atividade some | D-19-09 | unit | `npx vitest run --root packages/dominio src/derive-visibilidade.test.ts` | ✅ estender | ⬜ pending |
| rota do corpo: 404 idêntico para oculto e inexistente; 200 para quem alcança; suspenso 403 | D-19-09 | rota sem banco | `cd apps/api && npx vitest run src/rotas/docs.test.ts` | ❌ W0 | ⬜ pending |
| `reorderDocs`: grupo próprio, Subir/Descer, ids que o ator não vê ficam na vaga | D-19-10 | unit | `npx vitest run --root packages/dominio src/operations/docs.test.ts` | ❌ W0 | ⬜ pending |
| cascata: trash/restore do pai levam Docs com a mesma marca; arquivar o pai deixa o Doc efetivamente arquivado | D-19-11 | unit | `npx vitest run --root packages/dominio src/operations/ciclo-de-vida-de-conteineres.test.ts src/fatias-do-estado.test.ts` | ✅ estender | ⬜ pending |
| Lixeira lista e restaura Doc; "Mostrar arquivados" mostra Doc arquivado | D-19-11 | web | `cd apps/web && npx vitest run src/features/shell/arvore-menu.test.tsx "src/app/(shell)/configuracoes/lixeira"` | ✅ estender | ⬜ pending |
| menus "+" e "Criar" com Documento (Espaço, Pasta, Subpasta); linha com `title`; página `/estrutura/documentos/[documento]`; `formaDe` | D-19-12 | web | `cd apps/web && npx vitest run src/features/shell/rotas.test.ts src/features/shell/arvore-menu.test.tsx src/features/shell/linha-da-arvore.test.tsx` | ✅ estender | ⬜ pending |
| Atividade só nos seis gestos; edição do corpo não registra | D-19-13 | unit | `npx vitest run --root packages/dominio src/operations/docs.test.ts` | ❌ W0 | ⬜ pending |
| 7 linhas de "Quem pode" | tabela | unit | `npx vitest run --root packages/dominio src/quem-pode.test.ts` | ✅ passa só com as linhas | ⬜ pending |
| `ESQUEMAS` cobre `OPERACOES`; formas literais do web passam; chave extra é 400 | esquema | unit | `cd apps/api && npx vitest run src/rotas/esquemas/docs.test.ts src/rotas/esquemas-de-argumentos.test.ts` | ❌ W0 / ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `packages/dominio/src/operations/docs.test.ts` — D-19-01/02/04/07/08/10/11/13
- [ ] `packages/dominio/src/link-seguro.test.ts` — esquemas de link
- [ ] `apps/api/src/rotas/esquemas/docs.test.ts` — molde `esquemas/estrutura.test.ts`
- [ ] `apps/api/src/rotas/docs.test.ts` — rota com `leitura` injetada
- [ ] `apps/api/src/rotas/resposta-recortada.test.ts` — retirada do corpo
- [ ] `apps/web/src/features/documento/markdown.test.tsx` e `barra-do-editor.test.ts`
- [ ] `apps/web/src/dados/docs.test.tsx` — autosave, single-flight, conflito
- [ ] (opcional) `apps/api/src/rotas/docs-banco.test.ts` contra o Espaço de vazamento
- [ ] Medida de custo (sem asserção apertada): `planejarGravacao` sobre N Docs de 100.000 caracteres, registrada em `19-PROVAS.md`

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Escrever, esperar 2 s, F5 e o texto continua | D-19-05/06 | precisa de navegador e API reais | criar um Documento num Espaço, digitar, esperar o "Salvo", F5 |
| Duas abas editando o mesmo Documento | D-19-07 | precisa de duas sessões | editar na aba A e B; a segunda gravação mostra a frase de "alterado por outra pessoa" |
| Quem não alcança o Espaço não vê o Documento | D-19-08/09 | precisa de duas contas | entrar com um Membro sem acesso e conferir a árvore e a rota do corpo |
| Lixeira e "Mostrar arquivados" | D-19-11 | tela real | arquivar, restaurar e mandar à Lixeira um Documento e a Pasta que o contém |
| Barra do editor e leitura renderizada no Chrome | D-19-05 | aparência | título, negrito, lista e link; link `javascript:` não vira clicável |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 60s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
