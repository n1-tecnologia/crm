---
phase: 19-documento-nos-espa-os-e-pastas
plan: 03
subsystem: dominio
tags: [dominio, operacoes, doc, versao-base, lixeira, esquema-zod, quem-pode]
requires: ["19-01"]
provides:
  - "createDoc, updateDoc, moveDoc, reorderDocs, archiveDoc, trashDoc, restoreDoc (operations/docs.ts), registradas em OPERACOES e no barril instrumentado"
  - "recusaDeEditarDoc, recusaDoCicloDoDoc, recusaDeMoverDoc, recusaDeReordenarDocs (a tela desliga itens com a mesma frase)"
  - "LIMITE_DO_TITULO_DO_DOC, LIMITE_DO_CORPO_DO_DOC, FRASE_DE_CONFLITO_DO_DOC; tipos CreateDocInput, UpdateDocInput, DestinoDoDoc"
  - "DOCS (esquemas Zod .strict() das sete operações) e sete linhas de 'Quem pode (1.2.4)'"
  - "mayBuild, nameTaken e proximaOrdem exportados de structure.ts; descendantsOf com docs; cascata de lixeira do Espaço e da Pasta"
affects: [19-04, 19-05, 19-06, 19-07, 19-08]
tech-stack:
  added: []
  patterns:
    - "primeira operação do domínio com versão-base (baseUpdatedAt): recusa SEM EFEITO, provada por retrato structuredClone do estado"
    - "toda conferência antes de qualquer mutação em updateDoc"
    - "registro, barril, esquema Zod e linha de Quem pode no mesmo commit"
key-files:
  created:
    - packages/dominio/src/operations/docs.ts
    - packages/dominio/src/operations/docs.test.ts
    - apps/api/src/rotas/esquemas/docs.ts
    - apps/api/src/rotas/esquemas/docs.test.ts
  modified:
    - packages/dominio/src/operations/structure.ts
    - packages/dominio/src/operations/index.ts
    - packages/dominio/src/operations/registro.ts
    - packages/dominio/src/operations/ciclo-de-vida-de-conteineres.test.ts
    - packages/dominio/CONTEXT.md
    - apps/api/src/rotas/esquemas-de-argumentos.ts
decisions:
  - "A1 mantida: trashDoc e restoreDoc por mayBuild no pai (o contêiner exige excluir); o dono pode trocar"
  - "A2 mantida: restoreDoc também desarquiva; não há unarchiveDoc"
  - "A3 mantida: updatedAt e updatedByMemberId são o carimbo só do corpo; renomear, mover e arquivar não os mudam"
  - "updatedAt do corpo é estritamente crescente: se o relógio não passou do updatedAt anterior, soma 1 ms, para que uma versão-base velha nunca coincida com a nova"
  - "Ordem das conferências de updateDoc: Doc/permissão/ciclo, nada a alterar, versão-base (ausente, divergente), teto do corpo, título"
status: complete
commits: 3
plan_head_before: 6f1bd3ef339798db29224a6e45ac0e7ada0e08ca
plan_head_after: fb80d09b0322b0390d9e048b32b176d205ef9122
actuals:
  tokens: 19000
  tasks: 3
  commits: 3
metrics:
  duration: ~12 min
  completed: 2026-11-27
---

# Phase 19 Plan 03: Operações do Documento Summary

As sete operações do Documento (criar, salvar corpo e renomear com recusa por versão-base, mover, ordenar, arquivar, lixeira e restaurar) existem no domínio com permissão herdada do pai, esquema Zod `.strict()`, linha em "Quem pode" e entram na cascata da lixeira do Espaço e da Pasta.

## Tarefas e commits

| Task | Nome | Commit | Arquivos principais |
|------|------|--------|---------------------|
| 1 (tracer) | createDoc e updateDoc com recusa por versão, registro e esquema | `0c0d930` | docs.ts, docs.test.ts, structure.ts (3 exports), index.ts, registro.ts, CONTEXT.md, esquemas/docs.ts, esquemas/docs.test.ts, esquemas-de-argumentos.ts |
| 2 (tdd) | mover, ordenar, arquivar, lixeira e restaurar o Documento | `90fd343` | docs.ts, docs.test.ts, index.ts, registro.ts, CONTEXT.md, esquemas/docs.ts, esquemas/docs.test.ts |
| 3 (tdd) | Documento na cascata de lixeira do Espaço e da Pasta | `fb80d09` | structure.ts (`descendantsOf`, `trashContainer`, `restoreContainer`), ciclo-de-vida-de-conteineres.test.ts |

RED antes de GREEN em todas: Task 1 (`Cannot find module './docs'`, suíte sem testes), Task 2 (18 de 41 falhando: `moveDoc is not a function` e as demais), Task 3 (3 de 17 falhando: Docs ficavam `ativo` depois da lixeira do contêiner; os outros 3 casos já passavam e entraram como guarda).

## Medições (saídas sem pipe)

- Task 1: domínio `docs.test.ts`, `quem-pode.test.ts`, `registro.test.ts`: 3 arquivos, 37 testes, exit 0. API `esquemas/docs.test.ts` e `esquemas-de-argumentos.test.ts` (com `DATABASE_URL` e `DATABASE_URL_MIGRACAO` vazias, são testes puros): 2 arquivos, 16 testes, exit 0. `npm run typecheck` (três workspaces) exit 0.
- Task 2: domínio os mesmos três arquivos: 55 testes, exit 0. API: 17 testes, exit 0. Web `operacoes-instrumentadas.test.ts` e `operacoes-que-esperam.test.ts`: 2 arquivos, 17 testes, exit 0. Typecheck exit 0. `git diff --name-only 15b68bb -- apps/web/src/dados/operacoes-que-esperam.ts` vazio.
- Task 3: suíte INTEIRA do domínio: 148 arquivos, 2.858 testes passando, exit 0. Typecheck exit 0.
- Final: `apps/web` `src/dados`: 38 arquivos, 541 testes, exit 0. API `src/rotas/esquemas` (variáveis de banco vazias): 27 arquivos, 99 testes, exit 0. `npm run verificar:contratos` exit 0 (avisa que o repositório irmão `financeiro-tria` não existe aqui e pula). `git diff 229826a -- apps/api/migracoes package.json package-lock.json` vazio.
- Nenhum teste com Postgres foi necessário neste plano (só domínio e esquemas puros): nenhum container foi criado.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] `updatedAt` do corpo podia repetir o valor anterior no mesmo milissegundo**
- **Found during:** Task 1 (desenho do teste de conflito)
- **Issue:** com `now()` direto, um Doc criado e salvo dentro do mesmo milissegundo ficaria com o `updatedAt` igual ao anterior; uma versão-base velha passaria a conferência de D-19-07 e sobrescreveria em silêncio.
- **Fix:** o carimbo novo é `now()` se maior que o anterior, senão o anterior mais 1 ms. Teste "a base de antes do salvamento de outra pessoa é a velha: conflito mesmo no mesmo milissegundo".
- **Files modified:** packages/dominio/src/operations/docs.ts, docs.test.ts
- **Commit:** `0c0d930`

**2. [Rule 2 - Missing critical functionality] Nome dos pais e "pai ausente" na Atividade**
- O plano não dizia de onde vem o nome do pai para "Documento criado" (detail) e "Documento movido" (before/after). `parentName` de `structure.ts` é privada e eu a deixei assim (o plano só pede três exports); `docs.ts` tem um `nomeDoPai` local de 3 linhas que cai no id quando o pai já não existe.
- **Commit:** `0c0d930`

Fora isso, o plano foi executado como escrito.

## Auth gates

Nenhum.

## Known Stubs

Nenhum. O corpo nasce na primeira gravação (decisão do plano): um Doc recém-criado não tem registro em `corposDeDoc`, e a leitura (19-04) devolve texto vazio.

## Threat Flags

Nenhum além do registro do plano. Mitigações aplicadas: T-19-09 (`mayBuild` no pai nas sete, com casos para Convidado, Membro suspenso e Membro sem alcance), T-19-10 (`baseUpdatedAt` obrigatório com `body`, recusa sem efeito provada por retrato igual), T-19-11 (teto de 100.000 no domínio), T-19-12 ("Documento não encontrado." e "Destino não encontrado." iguais para inexistente e não alcançado, testados por igualdade de resultado), T-19-13 (`reorderDocs` devolve só os ids que o ator alcança), T-19-14 (`.strict()` em todo objeto de `esquemas/docs.ts`, teste "(c)"), T-19-15 (Atividade dos seis gestos, corpo com `updatedByMemberId`).

## Itens em aberto

- A suíte completa do `apps/api` (13-17 min) não foi rodada: só os arquivos de esquema, que não tocam banco. Nenhuma rota nova foi escrita neste plano; `POST /operacoes/:nome` já aceita as sete pelo registro e pelo esquema, mas nenhum teste de rota exercita `createDoc` de ponta a ponta com Postgres (fica para os planos que ligam a leitura do corpo e a tela).
- A1 (lixeira e restauração por `mayBuild`) e A2 (`restoreDoc` desarquiva) seguem como decisões do planejador que o dono pode trocar.
- `trashDoc` registra no domínio, mas a leitura do corpo (`GET /docs/:docId/corpo`) e a tela são dos planos 19-04 em diante.

## Self-Check: PASSED

- Arquivos criados existem: docs.ts, docs.test.ts (domínio), esquemas/docs.ts, esquemas/docs.test.ts.
- Commits `0c0d930`, `90fd343`, `fb80d09` ancestrais de HEAD.
