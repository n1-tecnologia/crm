# Phase 18: Lentidão do CRM: abrir rápido e trocar de Lista sem travar - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-26
**Phase:** 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
**Areas discussed:** Abrir e trocar de Lista; Telas que olham todas as Tarefas; Arquivadas e Lixeira; Entrega em degraus e a prova

**Correção durante a discussão:** na lista de áreas foram citados Início e Painel como telas que leem `state.tasks`. A verificação (grep em `page.tsx` e `paineis`) mostrou que não leem; já usam o CRM novo. A lista correta de telas que olham Tarefas de várias Listas está em D-18-05 a D-18-08.

---

## Abrir e trocar de Lista

| Pergunta | Opções | Escolhida |
|---|---|---|
| O que vem na primeira carga? | Só a estrutura + a Lista aberta / Estrutura + Lista aberta + "minhas Tarefas" / Você decide | Só a estrutura + a Lista aberta |
| O que a Mary vê ao clicar numa Lista ainda não carregada? | Tela da Lista com esqueleto / Fica na tela anterior / Você decide | Tela da Lista com esqueleto |
| Ao voltar a uma Lista já aberta na sessão? | Volta na hora e atualiza por baixo / Recarrega toda vez / Você decide | Volta na hora e atualiza por baixo |
| Quando outro Membro grava? | Relê só o que ela está vendo / Avisa e ela clica / Você decide | Relê só o que ela está vendo |

**Notes:** nenhuma observação em texto livre. Encerrada sem blocos extras.

---

## Telas que olham todas as Tarefas

| Pergunta | Opções | Escolhida |
|---|---|---|
| Como a Busca funciona sem as Tarefas todas carregadas? | Servidor busca e devolve os acertos / Índice leve no navegador / Você decide | Servidor busca e devolve os acertos |
| O que carrega nas páginas de Espaço e de Pasta? | Só Listas e contagens, Tarefas ao abrir a Lista / Tarefas em páginas de 50 / Você decide | Só Listas e contagens |
| Compartilhadas comigo e as telas raras? | Compartilhadas na abertura, raras pedem ao abrir / Todas pedem ao abrir / Você decide | Compartilhadas na abertura, raras pedem ao abrir |
| Tarefa aberta por link direto? | Só aquela Tarefa, pelo id / A Tarefa e a Lista inteira / Você decide | Só aquela Tarefa, pelo id |

**Notes:** nenhuma observação em texto livre.

---

## Arquivadas e Lixeira

| Pergunta | Opções | Escolhida |
|---|---|---|
| Como a Mary acha o que foi arquivado? | Fora da carga, "ver arquivadas" e Lixeira pedem ao abrir / Fora da carga, só a Lixeira / Você decide | Fora da carga, "ver arquivadas" e Lixeira pedem ao abrir |
| A Busca acha arquivadas? | Por padrão não, com "incluir arquivadas" / Sempre acha / Você decide | Por padrão não, com "incluir arquivadas" |

**Notes:** nenhuma observação em texto livre.

---

## Entrega em degraus e a prova

| Pergunta | Opções | Escolhida |
|---|---|---|
| Em que ordem a Mary recebe a melhora? | Dois degraus: ganho rápido, depois por Lista / Tudo junto / Você decide | Dois degraus |
| O que prova que a fase terminou? | Medida em produção nas 4 telas, pelo dono / Só teste local sintético / Você decide | Medida em produção nas 4 telas, pelo dono |
| Aproximar a API do banco entra na fase? | Fica fora, a fase mede / Entra como degrau 1.5 / Você decide | Fica fora, a fase mede |

**Notes:** nenhuma observação em texto livre.

---

## Claude's Discretion

Nenhuma pergunta foi respondida com "Você decide". Os detalhes técnicos (formato das rotas, paginação, política de descarte do cache de Listas, atraso da Busca, invalidação do cache de hidratação, convivência do store com `DataState` parcial) ficaram para a pesquisa e o planejamento.

## Deferred Ideas

- Busca que perde letras (campo da `/buscar`): `/gsd-quick`.
- Barra lateral com largura ajustável e tooltip: `/gsd-quick`.
- Documento nos Espaços: `/gsd-spec-phase`.
- Marcos Paulo sem login e "Esqueci a senha": passos do dono.
- Aproximar a API do banco: infra do dono.
