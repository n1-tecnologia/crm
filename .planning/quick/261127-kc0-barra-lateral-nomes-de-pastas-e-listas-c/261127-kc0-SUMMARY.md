---
phase: quick-261127-kc0
plan: 01
subsystem: web/shell
tags: [barra-lateral, largura, localStorage, title, acessibilidade, relato-23-11-bug-3]
status: complete
requirements: [RELATO-23-11-BUG-3]
commits: 3
plan_head_before: 229826a787235e759d50ae8e7294c1c8aff0c64d
plan_head_after: 27407eeab2b9cf09d3cc3068ad799421ea297351
key-files:
  created:
    - apps/web/src/features/shell/largura-do-painel.ts
    - apps/web/src/features/shell/alca-do-painel.tsx
    - apps/web/src/features/shell/largura-do-painel.test.tsx
    - apps/web/src/features/shell/linha-da-arvore.test.tsx
  modified:
    - apps/web/src/features/shell/app-shell.tsx
    - apps/web/src/app/layout.tsx
    - apps/web/src/estilos/tokens.css
    - apps/web/src/features/shell/linha-da-arvore.tsx
    - apps/web/src/features/shell/compartilhadas-comigo.tsx
    - apps/web/src/features/shell/compartilhadas-comigo.test.tsx
    - apps/web/CONTEXT.md
actuals:
  tasks: 3
  commits: 3
---

# Quick 261127-kc0: largura da barra lateral e nome completo nas linhas

Uma alça `role="separator"` na borda direita do painel alarga a barra entre 192 e 480 px (ponteiro, teclado e duplo clique), a escolha fica em `localStorage` e é aplicada por um script no `<head>` antes da primeira pintura; as linhas da árvore e Compartilhadas comigo mostram o nome completo no `title`.

## Commits de código

| Task | Hash | Mensagem |
| ---- | ---- | -------- |
| 1 (tracer) | `4e844be` | feat(261127-kc0): arrastar a borda alarga a barra lateral |
| 2 | `fa37ed1` | feat(261127-kc0): teclado na alça e a largura guardada antes da primeira pintura |
| 3 | `27407ee` | feat(261127-kc0): nome completo ao passar o mouse na barra lateral |

Cada task foi um commit só (RED e GREEN no mesmo commit; a falha RED está registrada abaixo). Só caminhos explícitos, conferidos com `git diff --cached --name-only` antes de cada commit.

## RED de cada task

- **Task 1 (tracer):** com só o teste escrito, o vitest falhou na coleta: `Failed to resolve import "./alca-do-painel"` (0 testes). Depois da implementação: 5 de 5 verdes.
- **Task 2:** com os casos (b), (c), (d) e (f) acrescentados e sem teclado, duplo clique nem script: 7 falhas, 7 passando (de 14). Depois: 60 de 60 em `largura-do-painel.test.tsx` + `src/design/`.
- **Task 3:** 4 falhas (3 em `linha-da-arvore.test.tsx` pelo `title` que faltava e o caso (c) de `compartilhadas-comigo.test.tsx`). Depois: verde.

## Verificação

- `npm --prefix apps/web run test -- src/features/shell/ src/design/`: **21 arquivos, 186 testes passando**, saída 0 (inclui `largura-do-painel` com 14 testes, `linha-da-arvore` com 5, `compartilhadas-comigo`, `arvore-salvando`, `arvore-menu`, `arvore-arrastavel` e `tokens.test.ts`).
- `npm --prefix apps/web run typecheck`: saída 0, sem erro.
- `npm --prefix apps/web run lint`: saída 0, **0 erros e 2 avisos**, os dois antigos (`rotulos.ts` `KnowledgeDocument` e `app-shell.tsx` `Target`); nenhum aviso novo.
- `npm --prefix apps/web run verificar:tokens`: `446 definidos · 447 arquivos varridos · 0 falhas`.
- Escopo: `git diff --name-only 229826a..HEAD -- apps/api packages/dominio` vazio (0 linhas); `git diff --name-only 229826a..HEAD` lista exatamente os onze caminhos de `files_modified`. (O `git diff --name-only 229826a` sem `..HEAD` também lista as modificações não commitadas de outras fases que já estavam na árvore, e que não entraram em commit nenhum.)
- Testes da api não foram rodados; `apps/api/.env` não foi lido.

## Deviations from Plan

Nenhuma de regra 1 a 4. Ajustes de execução, sem mudar o comportamento planejado:

- RED e GREEN de cada task foram para um commit só (o plano permitia dois).
- No teste, o caso do layout raiz usa `vi.mock("@/app/globals.css")` (alias) em vez do caminho relativo do molde de `global-error.test.tsx`; funciona igual.
- Por `vi.resetModules()`, o teste importa `@testing-library/react` dinamicamente nos casos da alça (o plano previa isso se houvesse dois Reacts) e limpa o `render` do mesmo import no `afterEach`.

Tracer verificado de ponta a ponta antes de expandir (auto mode não estava em jogo; o gate foi o teste verde antes da Task 2).

## Known Stubs

Nenhum.

## Threat Flags

Nenhum. O `<script>` do `<head>` já está no `<threat_model>` do plano (T-kc0-02): texto constante montado só de números e da chave fixa, e o caso (f) confere que o script do `<head>` é exatamente a constante; o caso de paridade (c) cobre `"abc"`, `"9999"`, `"320px"` etc. (T-kc0-01).

## Human-check em aberto (do dono, no Chrome, tela de 1.512 px, em Trabalho → Espaços)

1. Passar o mouse em "14. Encerramento e transição…" e ver o nome inteiro na dica.
2. Arrastar a borda direita da barra até ler o nome inteiro; conferir que não passa de 480 px nem fica abaixo de 192 px.
3. Recarregar (F5) e ver o esqueleto e a barra já na largura escolhida, sem salto.
4. Tab até a alça: setas, End e Home mudam a largura; duplo clique volta ao padrão.
5. Com `npm run dev`, o console não mostra aviso de hidratação no `<html>` nem aviso de `<script>`.

Nada disto foi aberto num navegador por mim: só jsdom.

## Self-Check: PASSED

- Arquivos criados e commits `4e844be`, `fa37ed1` e `27407ee` presentes em `fase-18/lentidao-do-crm`.
