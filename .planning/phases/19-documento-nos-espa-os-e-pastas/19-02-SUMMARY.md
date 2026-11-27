---
phase: 19-documento-nos-espa-os-e-pastas
plan: 02
subsystem: web
tags: [dominio, web, markdown, xss, redos, editor]
requires: []
provides:
  - "linkSeguro, ESQUEMAS_DE_LINK_PERMITIDOS, LIMITE_DA_URL_DO_LINK (@n1/dominio/link-seguro)"
  - "blocosDoMarkdown, partesInline, tipos Bloco e Inline (features/documento/markdown.ts)"
  - "LeituraDoMarkdown (features/documento/leitura-do-markdown.tsx)"
  - "aplicarFormato, FormatoDaBarra (features/documento/formatar.ts)"
  - "BarraDoEditor (features/documento/barra-do-editor.tsx)"
  - ".rico h3 e .rico h4 em tipografia.css"
affects: [19-05]
tech-stack:
  added: []
  patterns: ["parser linear sem regex de link (varredura unica)", "validador de href no dominio, href = url.href"]
key-files:
  created:
    - packages/dominio/src/link-seguro.ts
    - packages/dominio/src/link-seguro.test.ts
    - apps/web/src/features/documento/markdown.ts
    - apps/web/src/features/documento/leitura-do-markdown.tsx
    - apps/web/src/features/documento/markdown.test.tsx
    - apps/web/src/features/documento/formatar.ts
    - apps/web/src/features/documento/formatar.test.ts
    - apps/web/src/features/documento/barra-do-editor.tsx
    - apps/web/src/features/documento/barra-do-editor.test.tsx
  modified:
    - apps/web/src/estilos/tipografia.css
decisions:
  - "A URL do link para de ser lida tambem em `)`: so o `)` a fecha com sucesso, e qualquer outro caractere de parada faz o trecho inteiro ficar como texto"
  - "Ordem dos botoes da barra (Discretion): Titulo, Negrito, Italico, Lista, Lista numerada, Link"
  - "Lista numerada ao pôr renumera todas as linhas tocadas (1., 2., ...); lista simples nao duplica o marcador de quem ja tem"
  - "Titulo atua so na linha do cursor e nao reconhece `## ` como alternancia: `# ` e acrescentado ou retirado"
status: complete
commits: 3
plan_head_before: 2757f5e60a386329e6f31fcc896013195e5baec0
plan_head_after: e772f544a1a186a478266c4cb7aa3ff49f483901
actuals:
  tokens: 8750
  tasks: 3
  commits: 3
metrics:
  duration: ~12 min
  completed: 2026-11-27
---

# Phase 19 Plan 02: Markdown do Documento e barra do editor Summary

Leitura e escrita do corpo do Documento sem dependencia nova: `linkSeguro` no dominio (allowlist de 4 esquemas, `new URL` sem base, `href` = `url.href`), parser Markdown linear sem regex de link, renderer so com nos de texto React e a barra de seis botoes que escreve exatamente a sintaxe que o parser le.

## Tarefas e commits

| Task | Nome | Commit | Arquivos principais |
|------|------|--------|---------------------|
| 1 (tracer) | Um corpo Markdown com link vira leitura segura no React | `c8d6f68` | link-seguro.ts, markdown.ts, leitura-do-markdown.tsx (+ testes) |
| 2 (tdd) | Entrada hostil: HTML bruto, esquemas, imagem, tetos e tempo linear | `efe8557` | markdown.test.tsx, tipografia.css |
| 3 (tdd) | Barra do editor: Titulo, Negrito, Italico, Lista, Lista numerada e Link | `e772f54` | formatar.ts, barra-do-editor.tsx (+ testes) |

RED antes de GREEN: Task 1 (as duas suites falharam por modulo inexistente; depois de implementar, 1 teste ainda falhou por um bug real, ver Deviations), Task 3 (as duas suites falharam por modulo inexistente). Task 2 e so teste e CSS: os testes hostis passaram de primeira porque o desenho linear da Task 1 ja os cobria (sem RED separado; medidas extras abaixo).

## Medicoes (saidas sem pipe)

- Task 1: `link-seguro.test.ts` 19 testes passando, exit 0; `markdown.test.tsx` 6 testes passando, exit 0; `tsc --noEmit` do dominio e da web exit 0; `eslint src/features/documento` exit 0.
- Task 2: `markdown.test.tsx` 28 testes passando (22 novos, 6 de tempo incluidos), exit 0; tsc e eslint exit 0; `npm run verificar:tokens`: 446 definidos, 449 arquivos, 0 falhas.
- Task 3: `vitest run src/features/documento`: 3 arquivos, 48 testes passando, exit 0; tsc, eslint exit 0; `verificar:tokens` 0 falhas (451 arquivos); `npm run typecheck` da raiz (api, web, dominio) exit 0.
- Fim: `vitest run src/features/documento src/features/tarefa/texto-rico.test.ts`: 4 arquivos, 53 testes, exit 0 (a reutilizacao de `partesDoTextoRico` nao quebrou o teste dele).
- Tempo do parser medido a mais, 100.000 caracteres: `_a `, `[a](http`, `**a _`, `[a]`, `[a](`+1990 `x`, `_`+50.000 `a`, `- [a](b)\n`, `*a*` ficaram entre 0,4 e 32,6 ms (teto do teste: 200 ms).
- `git diff 229826a -- apps/api/migracoes` vazio; nenhum `package.json`/`package-lock.json` alterado; `url-segura.ts` intacto. Nenhum teste de banco foi necessario (plano so de dominio e web).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] A URL do link nao parava no `)` e o link valido nunca era reconhecido**
- **Found during:** Task 1 (o teste de render do link seguro falhou depois da primeira implementacao)
- **Issue:** a lista de caracteres de parada do plano nao inclui `)`; o laco passava do `)` ate o proximo espaco e `texto[fim] === ")"` nunca era verdadeiro.
- **Fix:** `)` e `undefined` (fim do texto) entram em `paraAUrl`; so `)` fecha o link, qualquer outra parada deixa o trecho como texto.
- **Files modified:** apps/web/src/features/documento/markdown.ts
- **Commit:** `c8d6f68`

**2. [Rule 1 - Bug] Tipo do nivel do titulo**
- **Found during:** Task 1 (tsc)
- **Issue:** `nivel` herdava `0 | 1 | 2 | 3` do ternario.
- **Fix:** variavel anotada e guarda `!== 0`.
- **Commit:** `c8d6f68`

Fora isso, o plano foi executado como escrito.

## Auth gates

Nenhum.

## Known Stubs

Nenhum. A barra e a leitura ainda nao estao ligadas a nenhuma tela por desenho: o editor e do 19-05.

## Threat Flags

Nenhum alem do registro do plano. T-19-05 (href perigoso), T-19-06 (HTML bruto), T-19-07 (ReDoS) e T-19-08 (imagem remota) mitigados e cobertos por teste; o gate de grep confirma zero ocorrencias da prop de HTML bruto em `leitura-do-markdown.tsx`.

## Itens em aberto

- A barra nao confere o teto do corpo: o editor do 19-05 deve conferir o tamanho depois de `aplicarFormato`.
- Lista aninhada, imagem e bloco de codigo nao existem na leitura (por decisao D-19-05); o editor visual (Tiptap/Lexical) segue Deferred.
- Um link inserido pela barra nasce como `[texto](https://)`, que `linkSeguro` recusa ate a pessoa completar o endereco (aparece como texto na leitura).
- `.rico h3`/`.rico h4` ainda nao foram vistos num navegador; so a regra de tokens (0 falhas) foi verificada.
- `partesDoTextoRico` e importada de `features/tarefa/timeline.tsx` (arquivo `"use client"` grande): o parser puro carrega esse modulo nos testes; uma extracao para um arquivo proprio seria uma limpeza futura, fora do escopo.

## Self-Check: PASSED

Arquivos criados presentes (dominio: link-seguro.ts e teste; web: markdown.ts, leitura-do-markdown.tsx, markdown.test.tsx, formatar.ts e teste, barra-do-editor.tsx e teste); commits `c8d6f68`, `efe8557`, `e772f54` ancestrais de HEAD.
