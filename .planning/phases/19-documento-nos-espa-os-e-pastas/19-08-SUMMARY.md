---
phase: 19-documento-nos-espa-os-e-pastas
plan: 08
subsystem: api-prova-e-documentacao
tags: [doc, prova-de-ponta-a-ponta, postgres-local, custo-do-corpo, provas, contexto, ontologia]
requires: ["19-05", "19-07"]
provides:
  - "apps/api/src/rotas/operacoes-docs.test.ts: o Documento de ponta a ponta contra o Postgres local"
  - "apps/api/src/persistencia/custo-do-corpo-do-doc.test.ts: a medida do custo do corpo"
  - "19-PROVAS.md com provas por decisão, medidas, gate, roteiro do dono, publicação, não provado e decisões abertas"
  - "CONTEXT.md (raiz, dominio, web, rotas, persistencia) e a ontologia D1 descrevendo o Documento"
affects: []
tech-stack:
  added: []
  patterns: ["prova de ponta a ponta com o Espaço de vazamento e concessão acrescentada ao fixture", "medida de custo sem banco com asserção só sobre o que não pode crescer"]
key-files:
  created:
    - apps/api/src/rotas/operacoes-docs.test.ts
    - apps/api/src/persistencia/custo-do-corpo-do-doc.test.ts
    - .planning/phases/19-documento-nos-espa-os-e-pastas/19-PROVAS.md
  modified:
    - CONTEXT.md
    - packages/dominio/CONTEXT.md
    - apps/web/CONTEXT.md
    - apps/api/src/rotas/CONTEXT.md
    - apps/api/src/persistencia/CONTEXT.md
    - ontologia/DECISOES-E-PENDENCIAS.md
decisions:
  - "O seed não tem contêiner que A alcança e B não: o teste dá a A uma concessão `ver` na subárvore de `spc_mkt` (privado) antes de semear, sem SQL novo"
  - "A prova roda com o cache desligado e ligado (CACHE_DO_ESPACO off/on, congelado), como as provas da Fase 18"
  - "As verificações humanas ficam no roteiro do dono de 19-PROVAS.md, todas marcadas 'não feito'"
status: complete
commits: 4
plan_head_before: 0cbcc241dd957251c800982ac2c1680ca686ec70
plan_head_after: 6bb9fa9c70f80b0883fffebf9b5996295e7edb14
actuals:
  tokens: 11200
  tasks: 3
  commits: 4
metrics:
  duration: ~30 min
  completed: 2026-11-27
---

# Phase 19 Plan 08: Prova de ponta a ponta, medida do corpo e documentação Summary

O Documento está provado de ponta a ponta no servidor contra um Postgres 16 local (cria, grava com versão-base, lê de volta,
conflito, 404 idêntico, Convidado, suspenso, lixeira pelo pai, com o cache desligado e ligado), o custo do corpo foi medido,
o `19-PROVAS.md` traz o roteiro do dono, e as cinco camadas mais a ontologia descrevem o Documento.

## O que foi feito

### Task 1 (tracer) — `08036da0`

`apps/api/src/rotas/operacoes-docs.test.ts`: 5 casos em dois modos de cache (10 testes). Um Membro (A) com concessão no Espaço
privado cria por `POST /operacoes/createDoc` (id `/^dcm_[0-9a-z]{6}$/`), lê `GET /docs/:id/corpo` (texto vazio, versão U1), grava
por `POST /operacoes/updateDoc` com `baseUpdatedAt: U1` e lê o marcador de volta com `updatedAt` novo. O marcador não aparece
na resposta da gravação, em `GET /estado` nem em `GET /estado/estrutura` (os dois com `corposDeDoc: []`, o Doc em `docs`). Segunda
gravação com a base velha: `ok: false` com a frase do D-19-07, corpo intacto. B recebe o 404 de `GET /docs/<id>/corpo` com
`toEqual` ao de `dcm_zzzzzz`, e o Documento não está no estado dele. O Convidado recebe `ok: false` em `createDoc`; o suspenso, 403.
`trashContainer` da Pasta leva o Documento: sai de `GET /estado`, entra em `GET /estado/inativos?parte=tudo` sem corpo,
`restoreContainer` o traz de volta.

**RED antes do GREEN:** o código de produção já existia (19-01 a 19-07), então o RED foi de mutação: inverti de propósito a
asserção "a resposta da gravação NÃO contém o marcador" e os 2 testes do caso (um por modo de cache) falharam com a resposta
real da api na tela; restaurei o arquivo e passou. Verificação do plano: `operacoes-docs`, `estado-inativos`, `estado-estrutura`,
`estado`, `docs`, `inventario-de-rotas`: 6 arquivos, 112 testes, exit 0; `tsc --noEmit` exit 0.

### Task 2 — `9874212c`

`apps/api/src/persistencia/custo-do-corpo-do-doc.test.ts` (sem banco) e `19-PROVAS.md`. Medida (Node 24.14.0, Apple M4, mediana
de 7): 20 Documentos de 100.000 caracteres = 2,23 MiB de JSON no estado; gravar UM corpo escreve 2 registros (100.338
caracteres de JSON); `planejarGravacao` 4,65 ms, `structuredClone` 2,29 ms, `JSON.stringify` 1,58 ms; a estrutura tem 200.886
caracteres com e sem os 20 corpos. `19-PROVAS.md` tem as seções pedidas (provas por D-19-01..13, medidas, roteiro do dono com 10
passos, publicação, o que NÃO foi provado, decisões que o dono pode trocar).

### Task 3 — `672f2be8` e `6bb9fa9c`

`CONTEXT.md` ganhou "A partir da Fase 19"; `packages/dominio/CONTEXT.md` a seção "Documento (Fase 19)" (as sete linhas de "Quem pode"
já estavam desde o 19-03, conferido); `apps/web/CONTEXT.md` a seção do Documento (`semCorposDeDoc`, `COLECOES_QUE_NAO_PENDEM`,
chave SWR sem revisão, autosave, onde ficam página, editor e diálogos); `apps/api/src/rotas/CONTEXT.md` a rota do corpo e o corte
em `recortarResposta`; `apps/api/src/persistencia/CONTEXT.md` o corte nas ordens de `recorteDe`; a linha D1 da ontologia diz que
a entidade foi promovida na Fase 19. O gate foi registrado em `19-PROVAS.md` (`6bb9fa9c`).

## O gate da fase (medido, sem filtro)

| Comando | Resultado |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run lint` | exit 0, 0 erros, 2 avisos preexistentes (`features/ia/conhecimento/rotulos.ts`, `features/shell/app-shell.tsx`) |
| `npm run verificar:tokens` | exit 0, 446 definidos, 0 falhas |
| `npm run test -w @n1/dominio` | exit 0, 148 arquivos, 2.858 testes |
| `npm run test -w @n1/web` | exit 0, 180 arquivos, 2.031 testes |
| `META_APP_SECRET= npx vitest run` (api, Postgres do contêiner `crm-n1-pg-1908`) | 301 arquivos passaram, 2 pulados; 4.374 testes passaram, 22 pulados, 1 todo, 2 falhas esperadas; **nenhuma falha, nem as ambientais conhecidas** |
| `git diff --quiet 229826a -- apps/api/migracoes` | exit 0 (vazio) |

Nenhum flake observado, então não há par de saídas "alone vs. full" para registrar. O contêiner `crm-n1-pg-1908` foi removido; os
contêineres `crm-n1-pg-18` e `supabase_*` não foram tocados. Os logs estão em `scratchpad/exec19-*.log` e `exec19-api.json`.

## Deviations from Plan

None - plan executed as written. Dois detalhes que não são desvio de regra: (1) o fixture não tinha o par de alcance pedido, e o
plano já previa acrescentar ao estado antes de semear: acrescentei uma concessão em vez de uma Pasta privada; (2) o RED do tracer
foi de mutação porque o código de produção já existia.

## Auth gates

Nenhum.

## Known Stubs

Nenhum stub nos arquivos criados ou alterados.

## Threat Flags

Nenhum. T-19-31 mitigado (prova de banco mais roteiro e "não provado"), T-19-32 mitigado (o `19-PROVAS.md` só tem comandos e
números, sem segredo, token nem URL de produção), T-19-33 mitigado (todo teste de banco rodou contra o contêiner próprio com
`DATABASE_URL` e `DATABASE_URL_MIGRACAO` exportados antes; o `.env` não foi lido).

## Itens abertos (para o dono)

- O roteiro humano de `19-PROVAS.md` (10 passos, navegador autenticado, depois da publicação) está inteiro **não feito**: nenhuma
  tela foi aberta por mim.
- A medida que decide a tabela própria (`018`) é a linha `"gravacao medida"` de `updateDoc` em produção; ainda não existe.
- A publicação da Fase 19 vai junto da Fase 18 (api primeiro, depois a web, sem migração) e é do dono.
- Decisões que ele pode trocar: A1, A2, A3, prefixo `dcm`, rótulo "Documento da equipe" só na Auditoria, sem ícone por Documento.

## State updates

Cada comando foi chamado uma vez e nenhum foi negado pelo sistema de permissões: `state.advance-plan` (plano 7 para 8 de 8),
`roadmap.update-plan-progress 19` (8 de 8 planos com SUMMARY, status "In Progress", a verificação da fase vem depois),
`state.record-metric`, `state.add-decision`, `state.record-session`. `state.update-progress` respondeu "skipped — phase scope is
unscoped" e deixou o Progress como estava. `requirements.mark-complete` não achou nenhum dos 14 ids (D-19-01..13 e
RELATO-23-11-BUG-1 não são itens de `REQUIREMENTS.md`): nada foi marcado. O contador do STATE.md não foi editado à mão.

## Self-Check: PASSED

- FOUND: apps/api/src/rotas/operacoes-docs.test.ts
- FOUND: apps/api/src/persistencia/custo-do-corpo-do-doc.test.ts
- FOUND: .planning/phases/19-documento-nos-espa-os-e-pastas/19-PROVAS.md
- FOUND commits: 08036da0, 9874212c, 672f2be8, 6bb9fa9c
