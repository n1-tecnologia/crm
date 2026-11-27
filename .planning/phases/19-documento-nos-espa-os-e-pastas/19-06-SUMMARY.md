---
phase: 19-documento-nos-espa-os-e-pastas
plan: 06
subsystem: web
tags: [web, arvore, barra-lateral, criar-documento, secao-documentos, d-19-10, d-19-12]
requires: ["19-01", "19-03"]
provides:
  - "CriarDocumentoDialog e useCriarDocumentoDialog (documento-dialogs.tsx): diálogo só com o título, aberto por ?criar=documento:<space|folder>:<id>, navega para o id do servidor"
  - "KindDeCriacao (create-container-dialog.tsx): openCreate aceita 'documento'; CreateContainerDialog continua sem abrir para ele"
  - "TreeDoc, visibleDoc, docsUnder e o item Documento no + do Espaço, da Pasta e da Subpasta (app-shell.tsx)"
  - "documentosDoPai e LinhaDeDocumento (linha-de-documento.tsx), compartilhadas pelas páginas do Espaço e da Pasta/Subpasta"
  - "item Documento nos menus Criar; menu 'Criar nesta Subpasta'; seção 'Documentos' nas duas páginas"
affects: [19-07, 19-08]
tech-stack:
  added: []
  patterns:
    - "diálogo próprio de um campo no mesmo parâmetro ?criar=, em vez de estender o CreateContainerDialog"
    - "leitura defensiva de data.docs (A9) na árvore e nas páginas"
key-files:
  created:
    - apps/web/src/features/estrutura/documento-dialogs.tsx
    - apps/web/src/features/estrutura/documento-dialogs.test.tsx
    - apps/web/src/features/estrutura/linha-de-documento.tsx
  modified:
    - apps/web/src/features/estrutura/create-container-dialog.tsx
    - apps/web/src/features/shell/app-shell.tsx
    - apps/web/src/features/shell/arvore-menu.test.tsx
    - apps/web/src/app/(shell)/estrutura/espacos/[espaco]/page.tsx
    - apps/web/src/app/(shell)/estrutura/pastas/[pasta]/page.tsx
    - apps/web/src/features/estrutura/pagina-do-espaco.test.tsx
    - packages/dominio/src/ciclo-de-vida.ts
decisions:
  - "Diálogo próprio de uma caixa de texto (A8), montado fora do <aside> ao lado do MoverConteinerDialog, para abrir também com o painel recolhido"
  - "Quem fecha o diálogo depois de criar é a navegação (como em CreateContainerDialog): fechar antes desfaria o push; o botão fica 'Abrindo o Documento…' até lá"
  - "Título da frase do aviso vem do Documento que o servidor devolveu (já aparado), não do texto digitado"
  - "A página mostra o Documento arquivado com selo e esconde o da lixeira (efetivo do pai incluído); a árvore esconde os arquivados salvo 'Mostrar arquivados'"
status: complete
commits: 2
plan_head_before: de53f617ba00c126d30ee5906685b35c6d36eb3f
plan_head_after: b1b76fb7aecd9794d66ad18cf8b03d5d3de8e053
actuals:
  tokens: 16000
  tasks: 2
  commits: 2
metrics:
  duration: ~12 min
  completed: 2026-11-27
---

# Phase 19 Plan 06: Criar e achar o Documento (árvore, menus Criar e seção Documentos) Summary

A equipe cria um Documento pelo "+" do Espaço, da Pasta e da Subpasta e pelo "Criar" das três páginas, com um diálogo que pede só o título e leva ao id confirmado pelo servidor, e o acha na árvore (Pastas, depois Listas, depois Documentos, na ordem gravada) e na seção "Documentos" das páginas.

## Tarefas e commits

| Task | Nome | Commit | Arquivos principais |
|------|------|--------|---------------------|
| 1 (tracer) | "+" do Espaço, "Documento", título, linha na árvore e navegação | `bfcecca` | documento-dialogs.tsx (+ teste), create-container-dialog.tsx, app-shell.tsx, arvore-menu.test.tsx, ciclo-de-vida.ts |
| 2 (tdd) | Pasta e Subpasta na árvore, menus "Criar" e seção "Documentos" das páginas | `b1b76fb` | linha-de-documento.tsx, páginas do Espaço e da Pasta, pagina-do-espaco.test.tsx, arvore-menu.test.tsx |

O item "Documento" do "+" da Pasta e da Subpasta (passo 1 da Task 2) e os `TreeDoc` sob `TreeFolder` entraram no commit da Task 1, porque moram na mesma função e no mesmo arquivo que o "+" do Espaço; a Task 2 só os cobriu com testes.

## Prova (saídas sem pipe)

- RED da Task 1: `documento-dialogs.test.tsx` falhou com "Failed to resolve import ... documento-dialogs" (0 testes) e os 5 casos novos de `arvore-menu.test.tsx` falharam antes da implementação. GREEN depois: 5 arquivos, 55 testes, exit 0 (`documento-dialogs`, `arvore-menu`, `arvore-salvando`, `linha-da-arvore`, `leitores-de-tarefas`).
- Task 2: os testes das páginas foram escritos depois das edições (a ordem do plano pedia as páginas primeiro no passo 2 e 3 e os testes no 4), então não há RED registrado para eles. Para provar que pegam regressão, tirei o item "Documento" do menu da Subpasta: o caso da Subpasta falhou (31 passam, 1 falha) e o arquivo foi restaurado.
- `npx vitest run src/features/estrutura src/features/shell`: 56 arquivos, 502 testes, exit 0.
- Suíte inteira do web: 179 arquivos, 2.005 testes, exit 0. Suíte inteira do domínio: 148 arquivos, 2.858 testes, exit 0 (rodada depois de mexer em `ciclo-de-vida.ts`).
- `npx tsc --noEmit` (web) e `npm run typecheck` (três workspaces): exit 0. `npm --prefix apps/web run lint`: 0 erros, 2 avisos que já existiam (`Target` em `app-shell.tsx:52` e `KnowledgeDocument` em `rotulos.ts`); nenhum novo. `npm run verificar:tokens`: 446 definidos, 0 falhas. `leitores-de-tarefas.test.ts`: 7 testes, exit 0.
- Nenhuma suíte do `apps/api` foi rodada (plano só web, sem banco). Nenhum flake apareceu: cada comando rodou uma vez e passou.
- Critérios de aceitação conferidos por `grep`: `openCreate("documento", "space"` 1 e `"folder"` 1 em `app-shell.tsx`; `function TreeDoc` na linha 1083; `docsOrdenados` 2; `data.docs ?? []` 1 (no comentário que explica a leitura defensiva); `/estrutura/documentos/` em `documento-dialogs.tsx`; `rotulo="Documentos"` 1 em cada página; `Criar nesta Subpasta` 1; `openCreate("documento"` 2 na Pasta e 1 no Espaço.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical functionality] `cicloDeVidaIndexado` quebrava sem `state.docs` (A9)**
- **Found during:** Task 1 (teste "um estado sem a coleção `docs` não quebra a árvore")
- **Issue:** a verdade do plano é "uma web nova contra uma api sem a coleção `docs` não quebra a barra lateral", mas `Navegacao` chama `useNotificacoesDoMembro`, que chega em `cicloDeVidaIndexado` (19-01), e este fazia `porId(state.docs)` sem guarda: o app inteiro caía antes de a árvore desenhar.
- **Fix:** `porId<Doc>(state.docs ?? [])` em `packages/dominio/src/ciclo-de-vida.ts` (uma linha). Fora da lista de arquivos do plano e na camada do domínio; foi a única leitura de `docs` que derrubou o teste. Outras leituras do domínio que não passaram por esse teste podem ter o mesmo problema (ver itens em aberto).
- **Files modified:** packages/dominio/src/ciclo-de-vida.ts
- **Commit:** `bfcecca`

**2. [Rule 3 - Blocking] Arquivo novo `linha-de-documento.tsx`**
- O plano não o lista. As duas páginas precisavam da mesma lista filtrada (`documentosDoPai`, com a segunda barreira de alcance e a exclusão da lixeira) e da mesma linha; duplicar divergiria. O `rotulo="Documentos"` fica literal em cada página, como o critério de aceitação pede.
- **Commit:** `b1b76fb`

**3. [Ajuste de teste] Pai inexistente no diálogo**
- O caso "pai que o domínio não conhece" esperava a frase "não encontrado"; quem recusa é o `mayBuild`, com a frase de alcance ("Você não alcança este contêiner..."). O teste passou a exigir só a recusa, sem gravar e sem navegar, que é o que T-19-27 pede.

Fora isso, o plano foi executado como escrito.

## Auth gates

Nenhum.

## Known Stubs

Nenhum. A linha do Documento na árvore não tem menu (Renomear, Mover, Subir, Descer, Arquivar, Lixeira) e a árvore não tem "Mostrar arquivados" para Documentos nem Lixeira dele: isso é do 19-07, como o plano diz, não um stub deste.

## Threat Flags

Nenhum além do registro do plano. Mitigações aplicadas: T-19-25 (o diálogo mostra a recusa do `mayBuild` de `createDoc` e não navega; testado com o Convidado), T-19-26 (`visibleDoc` na árvore e `documentosDoPai` nas páginas filtram por `memberReachesDoc`; testado direto em `documentosDoPai` com Pasta privada), T-19-27 (o hook só aceita `documento:space|folder:<id>`; tipo inválido e id ausente não abrem nada; id inexistente é recusado sem gravar).

## Itens em aberto

- Sem janela de navegador: nada disso foi visto numa tela real; a prova é jsdom. O foco inicial no campo vem do `useModal` do `ConfirmDialog` (não usei `autoFocus`).
- O critério `grep -c "data.docs ?? \[\]"` conta 1 porque a expressão está no comentário de `app-shell.tsx`; o código usa `data.docs ? data : { ...data, docs: [] }` (o tipo de `docs` é não opcional e `?? []` sobre ele é o que o ESLint da casca costuma marcar).
- Outras leituras de `state.docs` no domínio (fora `cicloDeVidaIndexado`) não foram auditadas para o caso "api sem a coleção". A ordem de publicação da fase (api antes da web) evita o caso na prática; só a barra lateral e a Navegação foram provadas.
- A página mostra o Documento arquivado (com selo), como mostra a Lista arquivada; a árvore o esconde sem "Mostrar arquivados". É o desenho do plano, mas é uma diferença entre as duas telas que o dono pode querer igualar no 19-07.
- O cabeçalho das páginas (`1 Lista · 2 Pastas`, `Pasta de nível 1 · N Listas`) não conta Documentos; o plano não pede e os testes antigos fixam o texto.

## Self-Check: PASSED

- Arquivos criados existem: documento-dialogs.tsx, documento-dialogs.test.tsx, linha-de-documento.tsx.
- Commits `bfcecca` e `b1b76fb` ancestrais de HEAD; `commits: 2` medido por `git rev-list --count de53f61..HEAD`.
