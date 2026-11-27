---
phase: 19-documento-nos-espa-os-e-pastas
plan: 05
subsystem: web
tags: [web, documento, editor, autosave, swr, store, markdown]
requires: ["19-02", "19-03", "19-04"]
provides:
  - "useCorpoDoDoc, useAutosaveDoDoc, caminhoDoCorpo, ESPERA_DO_AUTOSAVE_MS, TENTATIVAS_COM_ESTADO_ATRASADO, SituacaoDoSalvamento (dados/docs.ts)"
  - "EditorDoDocumento e PaginaDoDocumento (features/documento/)"
  - "a rota /estrutura/documentos/[documento]"
  - "semCorposDeDoc (dados/fatias.ts) e COLECOES_QUE_NAO_PENDEM em idsNaoConfirmados (dados/store.ts)"
  - "formaDe: a página do Documento usa o esqueleto de registro"
  - "criarServidorDeDoc (dados/servidor-de-doc-de-teste.tsx): servidor falso de um Documento que roda updateDoc de verdade"
affects: [19-06, 19-07, 19-08]
tech-stack:
  added: []
  patterns:
    - "leitura do corpo por SWR com chave [caminho, docId], sem revisão e sem dado anterior; a leitura guardada de uma visita anterior nunca é entregue (revalidateOnMount + isValidating)"
    - "autosave só com refs lidas em handlers, setTimeout e then; a função mais recente vai a uma ref atualizada em efeito (react-hooks/refs e set-state-in-effect em 0 erros)"
    - "pedido de inativos preso por um latch de estado (setState condicional no render) para o Doc arquivado não sumir na re-hidratação"
key-files:
  created:
    - apps/web/src/dados/docs.ts
    - apps/web/src/dados/docs.test.tsx
    - apps/web/src/dados/servidor-de-doc-de-teste.tsx
    - apps/web/src/features/documento/editor-do-documento.tsx
    - apps/web/src/features/documento/pagina-do-documento.tsx
    - apps/web/src/features/documento/pagina-do-documento.test.tsx
    - "apps/web/src/app/(shell)/estrutura/documentos/[documento]/page.tsx"
  modified:
    - apps/web/src/dados/store.ts
    - apps/web/src/dados/store.test.ts
    - apps/web/src/dados/fatias.ts
    - apps/web/src/dados/fatias.test.ts
    - apps/web/src/features/shell/rotas.ts
    - apps/web/src/features/shell/rotas.test.ts
    - apps/web/src/design/tela.tsx
decisions:
  - "A leitura do corpo sempre confirma na rede ao abrir: com revalidateIfStale:false o SWR entregaria o texto e a versão de uma visita anterior (sem o que a pessoa gravou depois), o que faria a primeira gravação conflitar com o próprio autor. revalidateOnMount:true e dedupingInterval:0, e o hook só devolve `corpo` quando não está validando e não há erro"
  - "O editor abre em «Ler» quando já há texto e em «Escrever» quando o corpo está vazio e a pessoa pode editar (como o plano manda); o campo existe só em «Escrever»"
  - "Depois de uma recusa a gravação não sai sozinha: conflito até recarregar; erro (teto, transporte) até a próxima tecla"
  - "O pedido de inativos da página fica preso depois de feito (latch por setState condicional no render), senão o Doc arquivado sumiria do estado na próxima re-hidratação"
  - "CabecalhoDeTela passa a pôr title={titulo} no título truncado (D-19-12 pede o nome completo em title)"
status: complete
commits: 3
plan_head_before: 197bf6c82a6787a91ae4c422aa5d464f29cecad3
plan_head_after: 7b50a2132084cdb6dd3ad09b2abe846706b9a0eb
actuals:
  tokens: 13000
  tasks: 3
  commits: 3
metrics:
  duration: ~25 min
  completed: 2026-11-27
---

# Phase 19 Plan 05: A página do Documento, o editor e o autosave Summary

`/estrutura/documentos/[documento]` abre um Documento, mostra o texto lido de `GET /docs/:docId/corpo` e salva o que a pessoa escreve por `updateDoc` (espera de 2 s, uma gravação em voo, recusa por versão com rascunho guardado), e o store nunca guarda o corpo no `confirmado` nem mostra "Salvando…" por ele.

## Tarefas e commits

| Task | Nome | Commit | Arquivos principais |
|------|------|--------|---------------------|
| 1 (tracer) | Abrir o Documento, escrever e salvar ao sair do campo | `4e3db4a` | dados/docs.ts, features/documento/{editor,pagina}-do-documento.tsx, rota `[documento]/page.tsx`, pagina-do-documento.test.tsx, servidor-de-doc-de-teste.tsx, design/tela.tsx |
| 2 (tdd) | Autosave de 2 s, uma gravação por vez e conflito | `ade2c8c` | dados/docs.test.tsx |
| 3 (tdd) | O corpo fora do confirmado e dos pendentes, esqueleto da página | `7b50a21` | dados/store.ts, dados/fatias.ts, features/shell/rotas.ts e os três testes |

## RED antes de GREEN (e onde não houve)

- Task 3: RED de verdade. Os testes foram escritos antes do código e falharam: `Tests 8 failed | 83 passed (91)` em `fatias.test.ts` (4: `semCorposDeDoc is not a function` e o corte do corpo), `store.test.ts` (3: o id do Documento entrava em `idsNaoConfirmados` com o corpo só na cópia) e `rotas.test.ts` (1: `tabela` em vez de `registro`). Depois da implementação, `src/dados` + `rotas` + `features/documento`: 44 arquivos, 617 testes, exit 0.
- Task 1 e Task 2: o código do hook e do editor foi escrito antes dos testes (o hook de autosave é uma peça só e saiu inteiro na Task 1, com a espera, a desmontagem, o `beforeunload` e o conflito). Para provar que os testes mordem, mutações provisórias, nunca commitadas, e cada uma derrubou o teste certo:
  - Task 1: tirar `onBlur` do campo, 1 de 5 falhou ("Alterações não salvas" em vez de "Salvo").
  - Task 2: espera 1000 ms (3 falharam), sem uma gravação em voo (1), sem gravar ao desmontar (1), sem usar a versão confirmada da primeira (1), sem `preventDefault` no `beforeunload` (1), conflito regravando sozinho (1).
  A divisão em dois commits ficou assim: `4e3db4a` traz o hook inteiro; `ade2c8c` traz a prova dele.

## Medições (saídas sem pipe)

- Task 1: `vitest run src/features/documento src/dados/leitores-de-tarefas.test.ts src/dados/operacoes-instrumentadas.test.ts` 6 arquivos, 61 testes, exit 0; `tsc --noEmit` 0; `eslint` 0; `npm run typecheck` (3 workspaces) 0. A guarda `leitores-de-tarefas` ficou verde.
- Task 2: `vitest run src/dados/docs.test.tsx src/features/documento src/dados/leitores-de-tarefas.test.ts` 6 arquivos, 72 testes, exit 0 (12 testes novos em `docs.test.tsx`); tsc 0; eslint 0. Um erro de lint (`react-hooks/globals`: variável de módulo reatribuída no render da sonda de teste) apareceu e foi corrigido movendo a atribuição para um efeito.
- Task 3 (comando do plano): `vitest run src/dados src/features/shell/rotas.test.ts src/features/documento` 44 arquivos, 617 testes, exit 0; tsc 0; eslint 0; `npm run typecheck` 0.
- Final: `npm --prefix apps/web run lint` 0 erros e 2 avisos que já existiam (`rotulos.ts` e `app-shell.tsx`, arquivos que este plano não tocou); `verificar:tokens` 446 definidos, 456 arquivos, 0 falhas; suíte inteira da web `vitest run`: 178 arquivos, 1.976 testes, exit 0 (o `TimeoutNaNWarning` do Node aparece na suíte inteira e já não vem deste plano: não aparece rodando só os arquivos novos). Nenhum teste de banco foi rodado (plano só da web).

## O que cada peça faz

- `useCorpoDoDoc(docId)`: SWR com chave `[caminho, docId]`, sem revisão e sem dado anterior; `{ corpo, naoEncontrado, erro, recarregar }`. Só devolve `corpo` com leitura fresca.
- `useAutosaveDoDoc(docId, base)`: espera de 2.000 ms, grava ao sair do campo, ao desmontar e no `beforeunload`; uma gravação em voo (a seguinte sai com o texto mais novo e o `updatedAt` que a anterior confirmou); recusa por versão vira `conflito` (rascunho guardado, nunca regrava sozinho); recusa LOCAL com a frase de conflito quando o `updatedAt` do estado da tela é anterior à versão da rota reagenda em 2 s até 3 vezes e na quarta vira conflito; teto de 100.000 mostra a frase do domínio.
- `EditorDoDocumento`: "Escrever"/"Ler", barra de formatação sobre `selectionStart/End`, contador `N / 100.000`, `maxLength`, linha de situação com `role="status"`, e no conflito "Copiar meu texto" e "Recarregar".
- `PaginaDoDocumento`: caminho do pai, título (com `title`), Renomear (Enter e sair gravam, Escape cancela, recusa em `Toast`), selo do ciclo, "Atualizado em", Doc inexistente/inalcançável/404 do corpo = "Documento não encontrado."; Doc arquivado ou na lixeira abre só para leitura com "Restaure o Documento para editar.".
- Store: `semCorposDeDoc` na diferença dos dois modos e `COLECOES_QUE_NAO_PENDEM` em `idsNaoConfirmados`.

## Deviations from Plan

### Auto-fixed / acrescentado

**1. [Rule 2 - Missing critical functionality] `title` no título do cabeçalho de tela**
- **Found during:** Task 1
- **Issue:** a página pede o título com o nome completo em `title`, mas `CabecalhoDeTela` trunca o título num `<span class="truncate">` sem `title`; um título de 120 caracteres ficava ilegível.
- **Fix:** `title={titulo}` no `<span>` do título em `apps/web/src/design/tela.tsx` (arquivo fora da lista do plano, uma linha, vale para todas as telas).
- **Commit:** `4e3db4a`

**2. [Rule 3 - Blocking] Servidor falso compartilhado**
- **Found during:** Task 1
- **Issue:** a página e o autosave precisam do mesmo servidor falso (domínio de verdade, gravação segurável); o plano lista só os dois testes.
- **Fix:** `apps/web/src/dados/servidor-de-doc-de-teste.tsx` (molde de `servidor-de-tarefas-de-teste.tsx`, só para teste).
- **Commit:** `4e3db4a`

**3. [Rule 1 - Bug] A leitura guardada não pode ser entregue**
- **Found during:** Task 1 (desenho do hook)
- **Issue:** com `revalidateIfStale:false` e o cache do SWR, voltar à página entregaria o corpo e a versão-base da visita anterior; a primeira gravação conflitaria com o próprio autor.
- **Fix:** `revalidateOnMount:true`, `dedupingInterval:0` e `corpo` só quando `!isValidating && !error`.
- **Commit:** `4e3db4a`

**4. [Rule 1 - Bug] Pedido de inativos solto cedo demais**
- **Found during:** Task 1
- **Issue:** ligar `useInativos` só enquanto o Doc não está no estado soltaria o pedido assim que o Doc aparece; a próxima re-hidratação o tiraria do estado e a página diria "não encontrado" no meio da leitura.
- **Fix:** o pedido fica preso depois de feito (`setState` condicional no render, padrão aceito pelo lint).
- **Commit:** `4e3db4a`

Fora isso, o plano foi executado como escrito.

## Known Stubs

None.

## Threat Flags

None. T-19-21 a T-19-24 foram mitigados como o `<threat_model>` pedia (uma gravação em voo, base da rota, chave sem revisão, espera de 2 s, `semCorposDeDoc` nos dois modos, gravação na desmontagem e `beforeunload`). Nenhuma superfície nova: o plano só consome `GET /docs/:docId/corpo` e `updateDoc`, sem rota, migração, pacote ou cor fora de `tokens.css`.

## Open Items

- Nada foi aberto num navegador: a página, o texto rico, o `beforeunload` real e o toque nos botões da barra só foram provados em jsdom. O botão "Renomear" e o caminho do Toast de erro não têm teste próprio (o plano não os listou nos `<behavior>`); o plano 19-08 ou a prova humana da fase cobre.
- A página não é alcançável por nenhum link ainda: a árvore, a página do Espaço e da Pasta e a Busca ganham o Documento nos planos seguintes (19-06 em diante).
- O estado da tela atrasado em relação à rota só reagenda (3 x 2 s) porque a releitura da revisão roda a cada 5 s; se a api passar a mandar o `updatedAt` pelo SSE, esse caso some.
- `apps/api/src/rotas/CONTEXT.md` (herdado do 19-04) segue sem listar a rota nova; `apps/web/CONTEXT.md` também não cita `dados/docs.ts` nem a página do Documento. Fica para o plano que fecha a documentação da fase.

## Self-Check: PASSED

- Arquivos: `docs.ts`, `docs.test.tsx`, `servidor-de-doc-de-teste.tsx`, `editor-do-documento.tsx`, `pagina-do-documento.tsx`, `pagina-do-documento.test.tsx` e a rota `[documento]/page.tsx` existem.
- Commits `4e3db4a`, `ade2c8c` e `7b50a21` são ancestrais de HEAD; `git rev-list --count 197bf6c..HEAD` = 3.
