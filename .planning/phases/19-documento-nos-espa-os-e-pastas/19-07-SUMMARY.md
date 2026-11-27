---
phase: 19-documento-nos-espa-os-e-pastas
plan: 07
subsystem: web
tags: [web, arvore, menu-da-linha, lixeira, renomear, mover, ordem, auditoria, d-19-10, d-19-11, d-19-12, d-19-13]
requires: ["19-03", "19-06"]
provides:
  - "useMenuDoDoc (app-shell.tsx): menu da linha do Documento (Renomear, Mover para…, Subir, Descer, Arquivar, Enviar à Lixeira; Restaurar e Enviar à Lixeira no arquivado), vazio na árvore inerte"
  - "OrdemDaArvore ganhou gravar, avisar, irmaosDocs, reordenarDocs, abrirRenomearDoc e abrirMoverDoc"
  - "RenomearDocumentoDialog / useRenomearDocumentoDialog (?renomear-documento=<id>) e MoverDocumentoDialog / useMoverDocumentoDialog (?mover-documento=<id>) em documento-dialogs.tsx, montados na casca fora do <aside>"
  - "Lixeira: família 'Documento' com link, restoreDoc e sem contagem de prazo"
  - "OBJECT_TYPE_LABEL.doc = 'Documento da equipe' (Auditoria)"
affects: [19-08]
tech-stack:
  added: []
  patterns:
    - "o menu do Documento grava pelo MESMO gravar da StructureTree (uma gravação por vez, aria-busy, Toast de erro), exposto no contexto da árvore"
    - "diálogos por parâmetro de URL que só abrem para um Documento que o Membro alcança (id adulterado não abre nada)"
key-files:
  created:
    - apps/web/src/features/documento/lixeira-do-documento.test.tsx
  modified:
    - apps/web/src/features/shell/app-shell.tsx
    - apps/web/src/features/estrutura/documento-dialogs.tsx
    - apps/web/src/features/estrutura/documento-dialogs.test.tsx
    - apps/web/src/features/shell/arvore-menu.test.tsx
    - apps/web/src/app/(shell)/configuracoes/lixeira/page.tsx
    - packages/dominio/src/rotulos.ts
decisions:
  - "A linha do Documento na Lixeira não mostra 'Restam N dia(s)': só a Tarefa expira por prazo (Pitfall 9), então a coluna fica '—'"
  - "O Documento arquivado só oferece Restaurar e Enviar à Lixeira (sem Renomear, Mover, Subir, Descer): o domínio recusaria os quatro, e esconder é mais honesto que desligar"
  - "O diálogo de mover lista só os destinos que recusaDeMoverDoc aceita (o pai atual, inativos e títulos repetidos saem), pelo caminho 'Espaço / Pasta'; o aviso diz só o nome do destino"
  - "'Documento da equipe' só no rótulo da Auditoria, para não repetir a opção 'Documento' (o document do Conhecimento); decisão do planejador que o dono pode trocar"
status: complete
commits: 2
plan_head_before: 9d6dce323688191940e9cba3fe87b03563769412
plan_head_after: 491017370e7f095ad82e588c79b281fbac8d1565
actuals:
  tokens: 28000
  tasks: 2
  commits: 2
metrics:
  duration: ~20 min
  completed: 2026-11-27
---

# Phase 19 Plan 07: Organizar o Documento (menu da linha, Lixeira, renomear, mover e ordem) Summary

O Documento se organiza como a Pasta e a Lista na barra lateral: o menu "⋯" da linha renomeia, move, sobe, desce, arquiva, envia à Lixeira e restaura (cada item desligado com a frase do domínio), a página de Lixeira lista o Documento com link e "Restaurar", e a Auditoria nomeia o tipo `doc` como "Documento da equipe".

## Tarefas e commits

| Task | Nome | Commit | Arquivos principais |
|------|------|--------|---------------------|
| 1 (tracer) | "Enviar à Lixeira" pela árvore e "Restaurar" pela página de Lixeira | `235623f2` | app-shell.tsx, lixeira/page.tsx, rotulos.ts, lixeira-do-documento.test.tsx (novo), arvore-menu.test.tsx |
| 2 (tdd) | Renomear, Mover, Subir, Descer, Arquivar, Restaurar e "Mostrar arquivados" | `49101737` | app-shell.tsx, documento-dialogs.tsx (+ teste), arvore-menu.test.tsx |

## Prova (saídas sem pipe onde decidem passa/falha)

- RED da Task 1: `lixeira-do-documento.test.tsx` falhou nos 3 casos da Lixeira (a linha do Documento não existia) e no do rótulo (`OBJECT_TYPE_LABEL.doc` indefinido); os 2 casos novos de `arvore-menu.test.tsx` falharam com "Unable to find ... button /^Ações de /" (a linha do Documento não tinha menu). Vistos com um `tail`/`grep` só para ler a falha, não como comando de decisão.
- GREEN da Task 1 (`vitest run lixeira-do-documento arvore-menu busca-e-lixeira-do-crm leitores-de-tarefas`): 4 arquivos, 59 testes, exit 0. `tsc --noEmit` (web e domínio): exit 0. `eslint` dos arquivos tocados: 0 erros.
- Task 2: os testes dos diálogos e do menu completo foram escritos DEPOIS da implementação (a Task 2 é `type="auto"`, não traçador), então não há RED registrado para eles. Dois dos meus próprios testes falharam na primeira rodada por erro de arranjo e foram corrigidos (o menu aberto não fecha ao abrir outro; "Já está no topo." vence "Gravando a ordem…" no limite, igual a `useMenuDeOrdem`).
- `vitest run src/features/shell src/features/estrutura src/features/documento src/dados`: 100 arquivos, 1.142 testes, exit 0.
- Suíte inteira do web, uma rodada: 180 arquivos, 2.031 testes, exit 0. Nenhum flake apareceu (cada comando rodou uma vez e passou).
- `npm run typecheck` (três workspaces): exit 0. `npm --prefix apps/web run lint`: 0 erros, 2 avisos que já existiam em `HEAD` (`Target` em `app-shell.tsx:52` e `KnowledgeDocument` em `features/ia/conhecimento/rotulos.ts`); nenhum novo. `npm run verificar:tokens`: 446 definidos, 0 falhas. `leitores-de-tarefas.test.ts` verde.
- Nenhuma suíte do `apps/api` foi rodada (plano só web, sem banco), nem a do domínio inteira (a única mudança no domínio é uma entrada de rótulo; `tsc` do domínio passa).
- Critérios de aceitação por `grep`: `restoreDoc(` e `family: "Documento"` na Lixeira; `doc: "Documento da equipe"` em `rotulos.ts`; `trashDoc(`, `archiveDoc(`, `restoreDoc(` e `reorderDocs(` em `app-shell.tsx`; `export function MoverDocumentoDialog` e `export function RenomearDocumentoDialog` uma linha cada; `mover-documento` e `renomear-documento` em `documento-dialogs.tsx`.

## Como ficou

- O Convidado tem a árvore inerte: `TreeDoc` ganhou a prop `inert` (vinda de `TreeSpace` e `TreeFolder`) e o menu vem vazio, sem "⋯".
- "Subir"/"Descer" trocam com o vizinho visível do grupo de Documentos do mesmo pai por `reorderDocs`, desligados no topo ("Já está no topo."), no fim ("Já está no fim."), por `recusaDeReordenarDocs` e durante uma gravação ("Gravando a ordem…"). O Documento arquivado que a árvore mostra com "Mostrar arquivados" entra na contagem dos irmãos (a árvore mostra, o grupo conta).
- O arrastar do Documento ficou de fora, como o plano manda (`TreeDoc` não ganhou `arrastar`).
- A recusa do domínio quando o pai também está na lixeira ("<pai> está na lixeira. Restaure o contêiner antes.") aparece na Lixeira pelo Toast de erro, e nada é gravado (a cópia local recusa).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] O diálogo de renomear não tinha `description` (obrigatória no `ConfirmDialog`)**
- **Found during:** Task 2 (`tsc`)
- **Issue:** o `ConfirmDialog` exige `description`; o diálogo de criar já a tinha, o de renomear não.
- **Fix:** descrição "O título aparece na barra lateral, na página do Documento e na Lixeira."
- **Files modified:** apps/web/src/features/estrutura/documento-dialogs.tsx
- **Commit:** 49101737

**2. [Ajuste de plano] "Sem permissão, cada item vem desligado" só é alcançável com o pai fora de uso**
- **Found during:** Task 2 (teste do Membro sem permissão)
- **Issue:** `mayBuild` só recusa o Convidado (que tem a árvore inerte, sem menu) e o contêiner inalcançável (que a árvore nem mostra). Um Membro comum que vê o pai constrói nele, então o caso "item desligado por falta de permissão" não existe na prática com este domínio. Os itens desligados que a pessoa vê de verdade são os de pai arquivado (Renomear e Mover: "Este Documento está arquivado ou na lixeira: restaure-o antes de editar."; Subir e Descer: "Esta Pasta não está ativa.") e os de gravação em curso; é isso que o teste cobre. A cobertura de permissão do servidor segue nos testes do domínio (19-03).
- **Files modified:** apps/web/src/features/shell/arvore-menu.test.tsx

**3. [Escolha dentro do plano] Coluna "Restam" da Lixeira em branco para o Documento**
- O plano diz que a Lixeira não promete eliminação por prazo; a linha do Documento passa `null` em `remaining` (aparece "—") em vez de calcular `retentionDays` a partir de `trashedAt`, como as outras famílias fazem.

## Known Stubs

Nenhum.

## Threat Flags

Nenhum. Os diálogos por parâmetro de URL abrem só para um Documento que o Membro alcança (`memberReachesDoc`), o mover só oferece destinos que `recusaDeMoverDoc` aceita (T-19-30), e toda gravação passa pela operação do domínio na cópia e no servidor (T-19-28). A Lixeira lê só o estado que chegou, já recortado por `visibilidadePara` (T-19-29).

## Itens em aberto

- Sem prova em navegador real: tudo foi provado com jsdom, Transporte falso e a casca de verdade. Nenhuma tela foi aberta num navegador autenticado.
- O rótulo "Documento da equipe" é decisão do planejador; o dono pode trocar.
- A Lixeira não oferece "Eliminar agora" para o Documento (só a Tarefa tem), e nada elimina o Documento por prazo: a Lixeira o guarda até alguém decidir. Se o dono quiser purga, é plano novo.
- A contagem de comandos de estado do GSD pode estar uma posição atrás (o avanço do 19-05 não foi aplicado); o orquestrador reconcilia no fechamento da fase.

## Self-Check: PASSED

- Arquivos: `apps/web/src/features/documento/lixeira-do-documento.test.tsx` existe; os outros cinco foram modificados e estão nos dois commits.
- Commits: `235623f2` e `49101737` são ancestrais de `HEAD`.
