# Phase 19: Documento nos Espaços e Pastas - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-27
**Phase:** 19-Documento nos Espaços e Pastas
**Areas discussed:** O que o Documento é, Onde o texto mora, Editor, Quando salva, Quem vê e quem edita, Ordem e Lixeira, Onde aparece na tela

Modo `--auto` sem encadear: o assistente escolheu a opção recomendada de cada pergunta, sem AskUserQuestion, porque a Mary respondeu "pode criar da forma que achar melhor" e o dono mandou resolver por conta própria. O mapeamento do código veio de um agente de leitura (relatório de 2026-11-27) e não foi gravado em arquivo.

---

## O que o Documento é

| Option | Description | Selected |
|--------|-------------|----------|
| `Doc` (coleção `docs`), folha como a Lista | Nome livre; não estende `TipoDeConteiner` | ✓ |
| `DocumentoDeTrabalho` | Mais explícito, mais longo | |
| Estender `TipoDeConteiner` | Espalha mudança por `ROTULO`, `findContainer`, `siblingsOf` | |

**Choice:** `Doc`, rótulo "Documento" na tela.
**Notes:** `Documento`, `documents` e `document` já são do Documento de Conhecimento.

## Onde o texto mora

| Option | Description | Selected |
|--------|-------------|----------|
| Duas coleções em `registros` (`docs` + `corposDeDoc`), sem migração | Corpo fora da estrutura e do `GET /estado` | ✓ |
| Tudo na coleção `docs` | O texto viajaria em `/estado` e `/estado/estrutura`, desfazendo a Fase 18 | |
| Tabela própria `018` | Não sobe a revisão do Espaço, mas dois armazéns e migração do dono | |

**Choice:** duas coleções, lidas por rota própria sobre o cache por revisão.
**Notes:** a tabela própria vira Deferred se o salvamento pesar na medida real.

## Editor

| Option | Description | Selected |
|--------|-------------|----------|
| Markdown em `<textarea>` com barra de botões, renderer próprio | Sem dependência nova | ✓ |
| Tiptap ou Lexical (visual) | Dependência nova e decisão do dono | |
| Texto puro | Sem formatação | |

**Choice:** Markdown com barra e leitura renderizada.

## Quando salva

| Option | Description | Selected |
|--------|-------------|----------|
| 2 s depois de parar e ao sair, com recusa por versão desatualizada | Protege o cache; sem sobrescrever em silêncio | ✓ |
| A cada tecla | Hidrata o Espaço inteiro por tecla | |
| Só no botão Salvar | Perde texto se a pessoa esquecer | |

**Choice:** pausa de 2 s, saída do campo, `baseUpdatedAt`.

## Quem vê e quem edita

| Option | Description | Selected |
|--------|-------------|----------|
| Herdado do Espaço ou Pasta pai | Sem grant nem `isPrivate` próprios | ✓ |
| Privacidade e grant por Documento | Mais código no recorte de visibilidade | |

**Choice:** herdado; o servidor recorta por `memberReachesContainer(pai)`.

## Ordem e Lixeira

| Option | Description | Selected |
|--------|-------------|----------|
| Terceiro grupo de `order`; entra na cascata de `lifecycle` | Pastas, Listas, Documentos | ✓ |
| Ordem unificada com Pasta e Lista | Mexe em `reorderContainers` | |

**Choice:** terceiro grupo; ordem unificada e arrastar ficam Deferred.

## Onde aparece na tela

| Option | Description | Selected |
|--------|-------------|----------|
| Item "Documento" nos menus "+" e "Criar", seção nas páginas, rota `/estrutura/documentos/[documento]` | Diálogo mínimo (só título) | ✓ |

**Choice:** como acima.

## Claude's Discretion

Desenho do diálogo, ícone, ordem dos botões do editor, mensagens de erro, nome exato da rota de leitura do corpo.

## Deferred Ideas

Ligar a Tarefas, editor visual, tabela `018`, importar os Docs do ClickUp, link público e acesso por Documento, histórico, comentários, edição simultânea, ordem unificada e arrastar.
