---
phase: quick-261127-jxk
plan: 01
subsystem: apps/web (Busca global)
tags: [busca, digitacao, router-replace, swr, d-18-05, d-18-12]
status: complete
requirements: [D-18-05, D-18-12]
key-files:
  created:
    - apps/web/src/app/(shell)/buscar/digitacao.test.tsx
  modified:
    - apps/web/src/app/(shell)/buscar/page.tsx
    - apps/web/src/dados/tarefas/busca.ts
    - apps/web/src/dados/tarefas/busca.test.tsx
    - apps/web/src/features/shell/busca-e-lixeira-do-crm.test.tsx
    - apps/web/CONTEXT.md
commits:
  - 38d5b80 fix(261127-jxk) o campo da Busca guarda o que a pessoa digita e busca uma vez por pausa
  - 8377b05 test(261127-jxk) eco atrasado da URL, link e voltar na Busca, e semPausa no hook
  - 5268eba docs(261127-jxk) a pausa da Busca é do campo
plan_head_before: 169975c
plan_head_after: 5268eba
actuals:
  tasks: 3
  commits: 3
---

# Quick 261127-jxk: a Busca deixa de perder letras ao digitar

O campo da `/buscar` virou um rascunho local que a URL nunca sobrescreve. Uma pausa só, de `ATRASO_DA_BUSCA_MS` (250 ms) no campo, escreve a URL e vira o termo de todos os grupos.

## O que mudou

- `page.tsx`: estados `texto` (campo), `termo` (o que já esperou a pausa), `urlVista` e `enviados` (valores escritos na URL cujo eco ainda não chegou). O ajuste guardado durante o render trata o `?q=` novo assim:
  - eco da própria escrita, o último ou um mais antigo e atrasado: não toca no campo;
  - qualquer outro valor (link, recarga, voltar, pílula da barra): põe o valor no campo e no termo e busca na hora.
- `page.tsx`: o temporizador da pausa (efeito em `[texto, termo, router]`) faz `setTermo`, anota em `enviados` e chama `router.replace(..., { scroll: false })`. Os parâmetros de agora vêm de um ref atualizado em efeito, então o eco no meio da pausa não a reinicia. Uma mudança por fora iguala `texto` e `termo`, e a limpeza do efeito cancela a pausa pendente.
- `busca.ts`: opção `semPausa` (padrão desligado) em `OpcoesDaBuscaDeTarefas`. A `/buscar` a liga; Reuniões, Âncora do chat, ensaio do Agente e Dependências seguem com a pausa do hook.
- Efeito colateral aceito: Contatos, Empresas, Negócios e Conversas, que pediam a cada tecla, ganham a mesma pausa (T-18-44). A `/buscar` aberta por link pede Tarefas na hora.

## Tracer (Task 1): falha contra o código antigo

O caso (a), "energia solar" a 100 ms por letra com cada letra somada ao valor que o campo mostra, falhou antes de mexer na página:

```
AssertionError: expected '' to be 'energia solar'   (digitacao.test.tsx:126)
```

O campo voltava ao valor da URL, que o roteador de mentira não move, como o eco atrasado do Next. Depois da correção o caso passa.

## Verificação

| Comando | Resultado |
|---|---|
| Task 1: `npm run test -- buscar/digitacao` | 1 arquivo, 1 teste passando, saída 0 |
| Task 2: os 4 arquivos da verificação do plano | 4 arquivos, 42 testes passando |
| Task 3: `npm run test -- buscar/ src/dados/tarefas/ src/features/shell/` | 23 arquivos, 233 testes passando, saída 0 |
| `npm --prefix apps/web run typecheck` | limpo, saída 0 |
| `npm --prefix apps/web run lint` | 0 erros, 2 avisos que já existiam (`rotulos.ts` e `app-shell.tsx`, nenhum nos arquivos desta tarefa), saída 0 |

Os casos de `digitacao.test.tsx` são seis, com relógio falso e cada um abaixo de 5 s simulados:
- (a) 100 ms por letra: uma escrita de URL e uma busca por grupo;
- (relato) 300 ms por letra: 12 escritas e 11 pedidos de `/tarefas`, sem repetição;
- (b) eco atrasado e mais antigo, e eco no meio da pausa que não a reinicia;
- (c) URL que muda por fora;
- (c') pausa pendente cancelada por mudança de URL.

As verificações por grep da Task 3 passaram:
- `value={texto}` aparece 1 vez e `value={query}` nenhuma;
- `semPausa: true` está na página e `semPausa` aparece 2 vezes ou mais em `busca.ts`;
- `ATRASO_DA_BUSCA_MS` aparece 3 vezes fora de comentário;
- a frase "pré-requisito do teste de digitação" saiu da página.

Conferências de escopo:
- `git diff --name-only 169975c -- apps/api packages/dominio` está vazio.
- `git diff --name-only 169975c -- apps packages` lista seis caminhos, os cinco do plano mais `busca-e-lixeira-do-crm.test.tsx` (ver Desvios).
- Nenhum arquivo de outras fases entrou nos commits. Os `git add` foram sempre por caminho explícito e `git diff --cached --name-only` foi conferido antes de cada commit.

## Desvios do plano

**1. [Rule 3 - bloqueio] `busca-e-lixeira-do-crm.test.tsx` precisou de um ajuste que o plano dava como "sem mudança".**
- **Encontrado na:** Task 1, rodando os arquivos vizinhos.
- **Problema:** o caso "o arquivado só é consultado quando a pessoa marca 'Incluir arquivadas'..." exigia que TODA chamada tivesse `estado=ativo`. Agora `/tarefas`, que não tem `estado`, sai na hora com o termo da URL (consequência prevista do `semPausa` ao abrir por link), e antes só as rotas do CRM tinham saído.
- **Correção:** a asserção passou a olhar só `/contatos`, `/empresas`, `/negocios` e `/conversas`, com um comentário. O resto do caso ficou igual.
- **Commit:** 8377b05.

## Stubs, ameaças e ledger

Nenhum stub, nenhuma superfície nova de ameaça. O `router.replace` monta `/buscar?` mais `URLSearchParams`, nunca o texto cru (T-jxk-01). Nada foi gravado em `.planning/WINDOWS.md`.

## Pendente para o dono (human-check)

Na medida de produção de D-18-12, no Chrome, na `/buscar`: digitar "energia" a cerca de 0,3 s por letra. O campo deve ficar com "energia", e o DevTools deve mostrar um `GET /tarefas` (e um de cada grupo do CRM) por pausa. A prova aqui é com relógio falso e roteador de mentira; nenhum navegador real foi usado. O teste de digitação do dono (D-18-12) deixa de depender desta correção.

## Self-Check: PASSED

Os 6 arquivos de código existem e os 3 commits (38d5b80, 8377b05, 5268eba) estão no ramo `fase-18/lentidao-do-crm`.
