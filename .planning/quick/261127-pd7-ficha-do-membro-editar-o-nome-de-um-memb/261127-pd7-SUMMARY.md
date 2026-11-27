---
phase: quick-261127-pd7
plan: 01
subsystem: dominio, api, web (Membros)
tags: [membros, renomear, displayName, dominio, operacoes]
status: complete
requirements: [PEDIDO-27-11-NOME-DO-MEMBRO]
key-files:
  created:
    - packages/dominio/src/operations/renomear-membro.test.ts
    - apps/web/src/features/shell/membro-renomear.test.tsx
  modified:
    - packages/dominio/src/operations/members.ts
    - packages/dominio/src/operations/ciclo-do-membro.ts
    - packages/dominio/src/operations/registro.ts
    - packages/dominio/src/operations/index.ts
    - packages/dominio/CONTEXT.md
    - apps/api/src/rotas/esquemas/membros.ts
    - apps/api/src/rotas/esquemas/membros.test.ts
    - "apps/web/src/app/(shell)/configuracoes/membros/[membro]/page.tsx"
decisions:
  - "Quem governa Membros (Administrador ou Proprietário ATIVO, por recusaDeGovernanca) renomeia qualquer Membro não removido, inclusive o Proprietário e a si mesmo; quem não governa não renomeia nem a si mesmo (não há regra de nome único: seria se passar por outra pessoa na Atividade e em Criada por)."
  - "O teto de 80 caracteres tem uma fonte só (TAMANHO_MAXIMO_DO_NOME_DO_MEMBRO, em members.ts), usada pelo aceite do convite e pelo renomear."
commits: 3
plan_head_before: 82a251bd8b99c80bc6e606dd9438804c686acbb4
plan_head_after: 55e1e224059716bd3a56f82955dd2d62e214bc5b
actuals:
  tasks: 3
  commits: 3
---

# Quick 261127-pd7: ficha do Membro, editar o nome

A ficha do Membro (`/configuracoes/membros/[membro]`) ganhou um painel Nome com Salvar: `renomearMembro` troca só o `displayName`, por `POST /operacoes/renomearMembro`, com Atividade `Nome alterado` (antes e depois, ator = quem renomeou). Sem migração, sem rota nova.

## Commits de código

| Task | Hash | Mensagem |
|------|------|----------|
| 1 | `4519005` | feat(261127-pd7): renomearMembro no domínio, só o nome do Membro |
| 2 | `d092e1c` | feat(261127-pd7): renomearMembro no registro e em POST /operacoes |
| 3 | `55e1e22` | feat(261127-pd7): campo Nome na ficha do Membro |

Escopo conferido: `git log --grep=261127-pd7 --name-only` lista só os dez caminhos de `files_modified`. Ramo `fase-18/lentidao-do-crm`, sem ramo novo nem worktree. `git diff 229826a -- apps/api/migracoes` vazio.

## RED de cada tarefa

- Tarefa 1: `renomear-membro.test.ts` 9/9 falhando, `TypeError: renomearMembro is not a function` (a constante ainda `undefined`; o caso (i) falhou com `Informe o seu nome.` em vez de `O nome tem no máximo 80 caracteres.`, porque `"c".repeat(undefined + 1)` dá texto vazio, esperado antes de a constante existir).
- Tarefa 2: `membros.test.ts` 2 falhando de 6: (a) as 8 chaves (faltava `renomearMembro`) e (e) `Cannot read properties of undefined (reading 'safeParse')`.
- Tarefa 3: `membro-renomear.test.tsx` 3/3 falhando, `Unable to find a label with the text of: Nome neste Espaço de Trabalho`.

## Resultados

- Tarefa 1: `renomear-membro` + `alterar-papel-do-membro` + `ciclo-do-membro`: 3 arquivos, 23 testes passando; typecheck do domínio exit 0.
- Tarefa 2: `registro.test.ts`, `quem-pode.test.ts`, `renomear-membro.test.ts`: 3 arquivos, 23 passando; api `membros.test.ts` + `esquemas-de-argumentos.test.ts` (com `DATABASE_URL=` e `DATABASE_URL_MIGRACAO=` vazias): 2 arquivos, 18 passando; typecheck exit 0 nos três workspaces.
- Tarefa 3: `membro-renomear`, `membro-sucessao-no-crm`, `operacoes-instrumentadas`, `leitores-de-tarefas`: 4 arquivos, 16 passando; typecheck web exit 0; lint exit 0, 0 erros e 2 avisos antigos (`features/ia/conhecimento/rotulos.ts`, `features/shell/app-shell.tsx`), nenhum em `page.tsx`; `verificar:tokens` 0 falhas.
- Suíte inteira do domínio: 145 arquivos, 2780 testes passando (exit 0).
- Suíte inteira da web: 173 arquivos, 1903 testes passando (exit 0).
- A suíte inteira da api não foi rodada (depende de banco; só os dois arquivos puros, como o plano manda).

## Deviations from Plan

None - plano executado como escrito. Dois detalhes de implementação, não desvios: a ficha envia o texto como digitado (`"  Ana Ferramentas  "`) e quem apara é o domínio; e a Atividade grava `objectName: nome` (o nome novo), como o plano manda.

## Known Stubs

Nenhum.

## Threat Flags

Nenhum: sem endpoint, auth, migração ou arquivo novo em fronteira de confiança além do que o plano já cobria (T-pd7-01 a 07).

## Atenção

Nada disto vale em produção antes da publicação única da Fase 18 (a api primeiro, depois a web).

## human-check em aberto para o dono

Só depois da publicação única da Fase 18, em produção, com conta Administrador ou Proprietário:
1. Configurações → Membros → abrir a ficha do `ferramentas@`.
2. No painel Nome, trocar o e-mail pelo nome da pessoa e clicar Salvar nome; ver `Nome alterado para …` e o título da ficha mudar.
3. F5: o nome continua (gravou no servidor).
4. Com a conta `ferramentas@`, abrir o Início e ver a saudação com o primeiro nome, não o e-mail.
5. Abrir uma Tarefa criada por essa conta e ver `Criada por <nome>`.
6. Configurações → Auditoria mostra `Nome alterado` com o antes e o depois.

## Self-Check: PASSED

Arquivos criados e commits `4519005`, `d092e1c`, `55e1e22` presentes no ramo `fase-18/lentidao-do-crm`.
