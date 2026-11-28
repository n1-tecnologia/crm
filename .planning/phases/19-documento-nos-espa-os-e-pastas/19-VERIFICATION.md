---
phase: 19-documento-nos-espa-os-e-pastas
verified: 2026-11-27T21:10:00Z
status: human_needed
score: 17/17 must-haves verified
covered_files:
  - .planning/phases/19-documento-nos-espa-os-e-pastas/19-01-PLAN.md
  - .planning/phases/19-documento-nos-espa-os-e-pastas/19-01-SUMMARY.md
  - .planning/phases/19-documento-nos-espa-os-e-pastas/19-02-PLAN.md
  - .planning/phases/19-documento-nos-espa-os-e-pastas/19-02-SUMMARY.md
  - .planning/phases/19-documento-nos-espa-os-e-pastas/19-03-PLAN.md
  - .planning/phases/19-documento-nos-espa-os-e-pastas/19-03-SUMMARY.md
  - .planning/phases/19-documento-nos-espa-os-e-pastas/19-04-PLAN.md
  - .planning/phases/19-documento-nos-espa-os-e-pastas/19-04-SUMMARY.md
  - .planning/phases/19-documento-nos-espa-os-e-pastas/19-05-PLAN.md
  - .planning/phases/19-documento-nos-espa-os-e-pastas/19-05-SUMMARY.md
  - .planning/phases/19-documento-nos-espa-os-e-pastas/19-06-PLAN.md
  - .planning/phases/19-documento-nos-espa-os-e-pastas/19-06-SUMMARY.md
  - .planning/phases/19-documento-nos-espa-os-e-pastas/19-07-PLAN.md
  - .planning/phases/19-documento-nos-espa-os-e-pastas/19-07-SUMMARY.md
  - .planning/phases/19-documento-nos-espa-os-e-pastas/19-08-PLAN.md
  - .planning/phases/19-documento-nos-espa-os-e-pastas/19-08-SUMMARY.md
  - apps/api/src/rotas/docs.ts
  - apps/api/src/rotas/esquemas/docs.ts
  - apps/api/src/rotas/resposta-recortada.ts
  - apps/api/src/servicos/docs/leitura.ts
  - apps/web/src/dados/docs.ts
  - apps/web/src/features/documento/editor-do-documento.tsx
  - apps/web/src/features/documento/markdown.ts
  - apps/web/src/features/documento/pagina-do-documento.tsx
  - packages/dominio/src/ciclo-de-vida.ts
  - packages/dominio/src/derive-visibilidade.ts
  - packages/dominio/src/fatias-do-estado.ts
  - packages/dominio/src/link-seguro.ts
  - packages/dominio/src/operations/docs.ts
covered_digest: "v3:sha256:effda53a4a869b023908769e3670691a17975f9104218d099af7bc5b46355764"
behavior_unverified: 0
overrides_applied: 0
human_verification:
  - test: "Roteiro 1 — criar um Documento num Espaço pelo '+' da barra lateral, escrever, esperar o 'Salvo' e apertar F5"
    expected: "O Documento abre sozinho na página dele; o indicador passa por 'Salvando…' até 'Salvo'; depois do F5 o texto continua"
    why_human: "Nenhuma tela foi aberta num navegador autenticado; só jsdom e Postgres local provam o caminho"
  - test: "Roteiro 2 — criar um Documento numa Subpasta pelo menu 'Criar nesta Subpasta'"
    expected: "Aparece na seção 'Documentos' da Subpasta e na árvore, depois das Listas"
    why_human: "Ordem e menu só provados em teste de componente"
  - test: "Roteiro 3 — abrir o mesmo Documento em duas abas reais, salvar na A e escrever na B"
    expected: "A B mostra 'Este Documento foi alterado por outra pessoa. Recarregue para continuar.' com 'Copiar meu texto' e 'Recarregar'; nada da A é sobrescrito em silêncio"
    why_human: "A recusa por versão está provada no servidor (Postgres) e na tela em jsdom, mas não com duas abas reais"
  - test: "Roteiro 4 — usar a barra do editor (título, negrito, lista, lista numerada, link) e digitar um link javascript:alert(1)"
    expected: "A sintaxe entra no texto; na leitura o javascript: aparece como texto e não é clicável; um link https:// é clicável"
    why_human: "Renderização no Chrome; o domínio e o jsdom já provam que o href perigoso vira texto"
  - test: "Roteiro 5 — pela linha da árvore: Renomear, Mover para…, Subir e Descer"
    expected: "O título muda e o nome completo aparece no title (mouse); Mover recusa título repetido; Subir e Descer só mudam entre Documentos irmãos"
    why_human: "Menus e tooltip nativo só provados em jsdom"
  - test: "Roteiro 6 — arquivar o Documento, ligar 'Mostrar arquivados', Restaurar"
    expected: "Some da árvore; com o interruptor aparece com o selo; Restaurar o devolve"
    why_human: "Comportamento do interruptor no navegador real"
  - test: "Roteiro 7 — mandar a Pasta do Documento à Lixeira, abrir a página de Lixeira, tentar restaurar o Documento antes da Pasta, depois restaurar a Pasta"
    expected: "O Documento vai junto e aparece na Lixeira; restaurar só o Documento recusa; restaurar a Pasta o traz de volta"
    why_human: "A cascata está provada no domínio e no Postgres, a página de Lixeira só em jsdom"
  - test: "Roteiro 8 — entrar com um Membro que não alcança o Espaço (por exemplo o privado de Marketing) e abrir o endereço do Documento"
    expected: "Não aparece na árvore; o endereço mostra 'Documento não encontrado.' (a mesma tela de um endereço inventado)"
    why_human: "O 404 idêntico está provado no servidor; a tela com um Membro real não foi vista"
  - test: "Roteiro 9 — abrir a Auditoria e filtrar por tipo"
    expected: "Existe 'Documento da equipe', sem repetir 'Documento' do Conhecimento; as seis linhas de ciclo de vida aparecem; salvar o corpo não gera linha"
    why_human: "O rótulo vem de rotulos.ts (verificado no código), mas a tela da Auditoria não foi aberta"
  - test: "Roteiro 10 — num Documento perto de 100.000 caracteres, gravar e ler a linha 'gravacao medida' de updateDoc no log da api em produção"
    expected: "Anotar tempo e idas ao banco; decide se a tabela própria (018) entra numa fase seguinte"
    why_human: "A medida de produção só existe depois da publicação (a do notebook está em 19-PROVAS.md)"
  - test: "Chrome e Safari: barra do editor sem corte em tela estreita, e o aviso do beforeunload ao sair com texto sem gravar"
    expected: "Barra legível em tela estreita; o navegador avisa e o texto é gravado ao fechar a aba"
    why_human: "Só um navegador real exercita beforeunload e o layout"
---

# Phase 19: Documento nos Espaços e Pastas — Verification Report

**Phase Goal:** A equipe cria, escreve e guarda um Documento (página de texto da equipe, como o Doc do ClickUp) dentro de um Espaço ou de uma Pasta. Origem: bug 1 do relato do time de 23/11. Fica fora o "Documento" de IA → Conhecimento.
**Verified:** 2026-11-27T21:10:00Z
**Status:** human_needed
**Re-verification:** Não — verificação inicial (não havia VERIFICATION.md anterior).

Postura adotada: o objetivo foi tratado como não alcançado até que o código e os testes provassem o contrário. Nenhuma afirmação dos SUMMARYs foi aceita sem abrir o arquivo. O que foi rodado por mim, nesta sessão, está em "Spot-checks".

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Roteiro do objetivo: uma pessoa cria, escreve e guarda um Documento num Espaço ou Pasta e o reabre depois | VERIFIED (código e Postgres) | Caminho inteiro presente e ligado: `createDoc`/`updateDoc` em `packages/dominio/src/operations/docs.ts` -> registrados em `operations/registro.ts` e `operations/index.ts` -> esquema Zod `apps/api/src/rotas/esquemas/docs.ts` (`...DOCS` em `esquemas-de-argumentos.ts`) -> `GET /docs/:docId/corpo` registrada em `app.ts` depois do hook de JWT -> hook web `apps/web/src/dados/docs.ts` -> `pagina-do-documento.tsx` + `editor-do-documento.tsx`. `apps/api/src/rotas/operacoes-docs.test.ts` rodou contra o Postgres 16 do contêiner `crm-n1-pg-19v` (criar, salvar com a base lida na rota, ler de volta). A confirmação num navegador real é do roteiro do dono. |
| 2 | D-19-01: entidade `Doc` ("Documento" na tela), coleção `docs`, sete operações, nomes `Documento`/`documents`/`document` não usados, `Doc` não entra em `TipoDeConteiner` | VERIFIED | `types/structure.ts` define `Doc extends RecordBase` e `CorpoDeDoc`, sem tocar `TipoDeConteiner`. As sete operações existem em `operations/docs.ts`, em `OPERACOES` (`registro.ts`), no barril instrumentado (`index.ts`) e no esquema `DOCS`. Id `dcm_` (`nextId("dcm")`). `docs` e `corposDeDoc` em `state.ts` e `colecoes.ts` (`TODAS`). Linhas "Quem pode" em `packages/dominio/CONTEXT.md` (336-342); `quem-pode.test.ts` passa. |
| 3 | D-19-02: campos do Doc e título 1..120, aparado, único entre irmãos fora da lixeira (pt-BR) | VERIFIED | `validarTitulo` usa `nameTaken` (compara `toLocaleLowerCase("pt-BR")`, ignora lixeira) sobre `docsOrdenados`; `LIMITE_DO_TITULO_DO_DOC = 120`; campos `title,parentType,parentId,order,updatedAt,updatedByMemberId` + `RecordBase`. `docs.test.ts` verde. |
| 4 | D-19-03: o corpo nunca viaja em `GET /estado`, `/estado/estrutura`, `/estado/inativos` nem na resposta de `POST /operacoes` | VERIFIED | Quatro barreiras lidas no código: `semInativos` e `estruturaDoEstado` zeram `corposDeDoc` (`fatias-do-estado.ts`); `inativosDe` não tem a chave; `leitura-do-espaco.ts` tira `corposDeDoc` das `ordens` (`semCorposDeDoc`); `resposta-recortada.ts` tira `corposDeDoc` de `gravados`/`removidos`. Defesa do lado web em `fatias.ts`/`store.ts` e `idsNaoConfirmados` ignora a coleção. `operacoes-docs.test.ts` (banco, os dois modos de cache) procura um marcador único no corpo das três respostas e não o acha; `custo-do-corpo-do-doc.test.ts`: estrutura com o mesmo tamanho com e sem 20 corpos de 100.000. Sem migração (duas coleções em `plataforma.registros`). |
| 5 | D-19-04: corpo até 100.000 caracteres; 100.001 recusa sem efeito | VERIFIED | `LIMITE_DO_CORPO_DO_DOC = 100_000`; `updateDoc` recusa com "O Documento passa de 100.000 caracteres." antes de qualquer mutação; `maxLength` no `<textarea>` e contador `N / 100.000`; teste "aceita 100.000 e recusa 100.001 sem efeito" verde. |
| 6 | D-19-05: editor Markdown sem dependência nova, sem HTML bruto, links só por `linkSeguro`, sem ReDoS | VERIFIED | `package.json` e `package-lock.json` sem alteração desde `229826a`. `LeituraDoMarkdown` só emite nós React (nenhum `dangerouslySetInnerHTML` na pasta `features/documento`). `link-seguro.ts`: teto de 2.000, rejeita caractere de controle, `new URL` sem base (relativo, `//host`, entidade HTML lançam), só `http:`, `https:`, `mailto:`, `tel:`, devolve `url.href`. `markdown.ts`: varredura do link sem regex, rótulo <= 500, URL <= 2.000, `![` nunca vira link; `partesDoTextoRico` usa regex com classes negadas, sem retrocesso aninhado (li o padrão). `markdown.test.tsx`, `link-seguro.test.ts` verdes (inclui entrada hostil e tempo linear). |
| 7 | D-19-06: grava 2 s depois de parar, ao sair do campo e da página; "Salvando…"/"Salvo"; uma gravação por vez | VERIFIED (jsdom; navegador real em human) | `useAutosaveDoDoc`: `ESPERA_DO_AUTOSAVE_MS = 2000`, `onBlur={salvarAgora}`, gravação no unmount e em `beforeunload`, `emVoo` serializa, rótulos "Alterações não salvas/Salvando…/Salvo". Corpo lido com chave SWR sem revisão (não apaga rascunho por baixo). `docs.test.tsx` e `pagina-do-documento.test.tsx` verdes. Comportamento de transição coberto por teste, então não é presença sem comportamento. |
| 8 | D-19-07: gravação com base velha recusada sem efeito, com a frase exata | VERIFIED | `updateDoc` exige `baseUpdatedAt` com `body`, recusa `FRASE_DE_CONFLITO_DO_DOC` ("Este Documento foi alterado por outra pessoa. Recarregue para continuar.") antes de mutar; a base é a de `GET /docs/:docId/corpo`; a tela mostra a frase, guarda rascunho, oferece "Copiar meu texto" e "Recarregar" e não regrava sozinha. `operacoes-docs.test.ts` (banco): segunda gravação com a base velha volta `ok:false` com a frase e o corpo segue o da primeira. Carimbo novo é sempre maior que o anterior. |
| 9 | D-19-08: acesso herdado do pai; escrever exige `mayBuild`; Doc inalcançável responde a frase de inexistente | VERIFIED | `acharDoc` usa `memberReachesDoc` -> `memberReachesContainer(pai)`; toda escrita passa por `mayBuild` no pai (`recusaDoCicloDoDoc`, `recusaDeEditarDoc`, `recusaDeMoverDoc`, `recusaDeReordenarDocs`); sem `isPrivate`/grant no tipo `Doc`. Teste de banco: Convidado não cria, suspenso recebe 403. |
| 10 | D-19-09: o servidor recorta o que o Membro não alcança; mesmo 404 para oculto e inexistente na rota do corpo | VERIFIED | `visibilidadePara` filtra `docs`/`corposDeDoc` por `memberReachesContainer(pai)` (cache por pai), soma ids em `ocultos`, antes do filtro de Atividade. `servicos/docs/leitura.ts` procura só em `leitura.visivel.docs` e devolve `recusa(404, "Documento não encontrado.", {codigo:"NAO_ENCONTRADO"})` para ambos; a rota fica atrás do hook de JWT e não lê Espaço/Membro de parâmetro. `operacoes-docs.test.ts` (banco): `toEqual` entre o 404 do oculto e o do inexistente; sem token 401. WR-04: `Cache-Control: no-store` na 200 e na 404 (lido em `rotas/docs.ts`). |
| 11 | D-19-10: Doc é o terceiro grupo de `order`; árvore Pastas -> Listas -> Documentos; Subir e Descer | VERIFIED | `docsOrdenados` + `proximaOrdem(docsOrdenados(...))`; `reorderDocs` renumera só o grupo e deixa os não citados na vaga; `app-shell.tsx` desenha `childFolders`, `childLists`, depois `TreeDoc`; `Subir/Descer` por `reorderDocs`. Arrastar não foi construído (Deferred). Testes de domínio e `arvore-menu.test.tsx` verdes. |
| 12 | D-19-11: arquivar, Lixeira e restaurar pelo pai; cascata; Lixeira e "Mostrar arquivados" | VERIFIED (domínio, Postgres e jsdom; navegador em human) | `descendantsOf` devolve `docs` (guardado contra `state.docs` ausente, WR-01); `trashContainer`/`restoreContainer` levam o Doc com a MESMA marca e restauram só os que foram junto; `cicloDeVidaIndexado.doDoc` = `effectiveLifecycleOfDoc`; `semInativos`/`inativosDe("conteineres"|"tudo")` conhecem o Doc, `"lista"` nunca. Lixeira (`configuracoes/lixeira/page.tsx`, família "Documento", `restoreDoc`) e `useInativos("conteineres", ..., showArchived)` no shell. Teste de banco: Pasta à lixeira tira o Doc de `GET /estado` e o põe em `/estado/inativos?parte=tudo`; restaurar a Pasta o traz de volta. |
| 13 | D-19-12: acessível pela barra lateral e pelas páginas de Espaço e Pasta; página `/estrutura/documentos/[documento]`; menu da linha | VERIFIED (jsdom) | Item "Documento" nos "+" do Espaço e da Pasta (`app-shell.tsx` ~943, ~1083) e nos menus "Criar" das páginas (`espacos/[espaco]/page.tsx` 115, `pastas/[pasta]/page.tsx` 111/125); seção "Documentos" com `ReguaDeSecao` nas duas páginas; `TreeDoc` com `title` completo; `useMenuDoDoc` oferece Renomear, Mover para…, Subir, Descer, Arquivar, Enviar à Lixeira (Restaurar quando arquivado, inerte para o Convidado). Rota `app/(shell)/estrutura/documentos/[documento]/page.tsx` e `formaDe` em `rotas.ts`; página mostra "Documento não encontrado." para inexistente e inalcançável. `leitores-de-tarefas.test.ts` (guarda da Fase 18) continua verde. |
| 14 | D-19-13: Atividade só dos seis gestos; o corpo e a reordenação não geram Atividade | VERIFIED | `recordActivity` apenas em `createDoc` ("Documento criado"), `updateDoc` só no ramo do título ("Documento renomeado"), `moveDoc`, `archiveDoc`, `trashDoc`, `restoreDoc`; o ramo do corpo e `reorderDocs` não registram. Rótulo "Documento da equipe" só em `rotulos.ts` (Auditoria). `docs.test.ts` verde. |
| 15 | Implantação: sem migração, sem mudança de `package.json`/`package-lock.json`; ordem api primeiro, depois web | VERIFIED | `git diff --name-only 229826a HEAD -- apps/api/migracoes` vazio; nenhuma alteração em `package.json`/`package-lock.json` desde `229826a`. Web nova contra api velha lê `docs ?? []` (guardas A9 em `app-shell.tsx`, `linha-de-documento.tsx`, `pagina-do-documento.tsx`, `lixeira/page.tsx`, `ciclo-de-vida.ts`, `derive.ts`, `structure.ts`). |
| 16 | Ideias adiadas NÃO foram construídas | VERIFIED | Não há Tiptap/Lexical (nenhuma dependência nova), tabela própria/migração 018, link público, `isPrivate`/grant no `Doc`, histórico, comentários, vínculo com Tarefa, ordem unificada, arrastar (`arrastar-na-arvore.ts` fora do diff) nem importação de Docs do ClickUp (`importacao/clickup` fora do diff). `ontologia/DECISOES-E-PENDENCIAS.md` D1 atualizada. |
| 17 | As correções da revisão estão no código (WR-01..04) | VERIFIED | WR-01: `(state.docs ?? [])` em `descendantsOf`, `docsOrdenados`, `effectiveLifecycleOfDoc`, `memberReachesDoc` (commit 9c5554a4). WR-02: `try/catch` em volta de `runConfirmado` zera `emVoo` (2b700ca1). WR-03: rascunho em `sessionStorage` por Membro e Documento, aplicável só se a versão-base coincide, nunca aplicado sozinho (4a8cdf1d). WR-04: `reply.header("Cache-Control","no-store")` (4420c621). |

**Score:** 17/17 truths verified (0 present, behavior-unverified). O status é `human_needed` só por causa dos itens de navegador abaixo.

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `packages/dominio/src/operations/docs.ts` | sete operações e recusas | VERIFIED | 373 linhas, conferências antes de qualquer mutação |
| `packages/dominio/src/link-seguro.ts` | validador de link | VERIFIED | Usado por `markdown.ts` |
| `packages/dominio/src/derive-visibilidade.ts`, `fatias-do-estado.ts`, `ciclo-de-vida.ts`, `derive.ts` | recorte, fatias, ciclo | VERIFIED | Docs conhecidos em todos |
| `apps/api/src/rotas/docs.ts`, `servicos/docs/leitura.ts` | `GET /docs/:docId/corpo` | VERIFIED | Registrada em `app.ts`, no cache por revisão |
| `apps/api/src/rotas/esquemas/docs.ts` | Zod `.strict()` das sete operações | VERIFIED | `satisfies Esquemas`, `...DOCS` em `ESQUEMAS` |
| `apps/web/src/dados/docs.ts` | leitura do corpo e autosave | VERIFIED | Usado por `editor-do-documento.tsx` |
| `apps/web/src/features/documento/*` | página, editor, barra, Markdown | VERIFIED | Ligados à rota `/estrutura/documentos/[documento]` |
| `apps/web/src/features/estrutura/documento-dialogs.tsx`, `linha-de-documento.tsx` | criar, renomear, mover, seção | VERIFIED | Usados pelo shell e pelas duas páginas |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| Editor (web) | `POST /operacoes/updateDoc` | `runConfirmado(updateDoc ...)` com `baseUpdatedAt` da rota | WIRED | `dados/docs.ts` |
| Página do Documento | `GET /docs/:docId/corpo` | `useCorpoDoDoc` (SWR, chave sem revisão) | WIRED | `dados/docs.ts` |
| `GET /docs/:docId/corpo` | cache por revisão | `lerEspacoParaMembro(...).visivel` | WIRED | `servicos/docs/leitura.ts` |
| `POST /operacoes` | recorte sem corpo | `recortarResposta` -> `semCorposDeDoc` | WIRED | `resposta-recortada.ts` |
| `visibilidadePara` | `docs`, `corposDeDoc`, `ocultos` | `memberReachesContainer(pai)` | WIRED | Atividade do Doc oculto some |
| Barra lateral e páginas | criar Documento | `?criar=documento` + `CriarDocumentoDialog` | WIRED | tree + Espaço + Pasta + Subpasta |
| Lixeira | `restoreDoc` | família "Documento" | WIRED | `lixeira/page.tsx` |

### Data-Flow Trace (Level 4)

| Artifact | Variável | Fonte | Dados reais | Status |
|----------|----------|-------|-------------|--------|
| `EditorDoDocumento` | `corpo.texto` | `GET /docs/:id/corpo` -> `corposDeDoc` em `plataforma.registros` | Sim (teste de banco grava e relê) | FLOWING |
| Árvore e seções | `state.docs` | `GET /estado` / `/estado/inativos` | Sim (teste de banco) | FLOWING |

### Behavioral Spot-Checks (rodados por mim)

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Domínio, arquivos da fase | `npx vitest run --root packages/dominio` (7 arquivos de Doc/visibilidade/fatias/ciclo/link/id) | 162 passed | PASS |
| Domínio inteiro | `npm run test -w @n1/dominio` | 2.859 passed | PASS |
| API da fase contra Postgres 16 próprio (`crm-n1-pg-19v`, porta 55919, removido ao fim) | `operacoes-docs`, `docs`, `leitura`, `esquemas/docs`, `resposta-recortada`, `estado-inativos`, `leitura-do-espaco`, `custo-do-corpo-do-doc`, `estado-estrutura` | 9 arquivos, 106 passed, 0 pulados | PASS |
| API: inventário de rotas, esquemas, estado, operações | `inventario-de-rotas`, `esquemas`, `estado`, `operacoes` | 29 arquivos, 156 passed | PASS |
| API: regressão da Fase 18 | `src/e2e` (escala degraus 1 e 2), `tarefas`, `cache-do-espaco`, `executar` | 18 arquivos passed (2 pulados), 125 passed | PASS |
| Web inteira | `npm run test -w @n1/web` | 180 arquivos, 2.043 passed | PASS |
| Tipos | `npm run typecheck` (web, domínio) e `tsc --noEmit` em `apps/api` | exit 0 | PASS |
| Migração/dependência | `git diff --name-only 229826a HEAD -- apps/api/migracoes` e filtro de `package*.json` | vazios | PASS |
| Marcadores de dívida | grep `TBD|FIXME|XXX` nos arquivos não-teste da fase | nenhum | PASS |

Não rodei a suíte inteira da api (13-17 min, e inclui falhas ambientais conhecidas); rodei os subconjuntos acima, que cobrem tudo o que a fase toca e a regressão da Fase 18. Nunca li nem imprimi `apps/api/.env`.

### Requirements Coverage

`REQUIREMENTS.md` não tem requisitos formais da Fase 19 (o ROADMAP diz `Requirements: TBD`). Os ids dos planos são ids de decisão (`D-19-01..13`, travados em `19-CONTEXT.md`) e do relato (`RELATO-23-11-BUG-1`); **nenhum deles existe em `REQUIREMENTS.md`**. As duas ocorrências de "D-19" nesse arquivo (SEG-07 e EST-11) são decisões D-19/D-20 de outra fase e não têm relação com esta. A rastreabilidade é por `19-CONTEXT.md`. Nenhum requisito órfão: não há linha da Fase 19 em REQUIREMENTS.md.

| Id | Planos que o declaram | Descrição | Status | Evidência |
|----|----------------------|-----------|--------|-----------|
| D-19-01 | 19-01, 19-03, 19-08 | Entidade `Doc`, nomes, sete operações | SATISFIED | Verdade 2 |
| D-19-02 | 19-01, 19-03, 19-08 | Campos e título | SATISFIED | Verdade 3 |
| D-19-03 | 19-01, 19-04, 19-05, 19-08 | Duas coleções, o corpo fora da carga | SATISFIED | Verdade 4 |
| D-19-04 | 19-03, 19-05, 19-08 | Teto de 100.000 | SATISFIED | Verdade 5 |
| D-19-05 | 19-02, 19-05, 19-08 | Editor Markdown | SATISFIED | Verdade 6 |
| D-19-06 | 19-05, 19-08 | Autosave de 2 s | SATISFIED (navegador em human) | Verdade 7 |
| D-19-07 | 19-03, 19-05, 19-08 | Recusa por versão | SATISFIED (duas abas reais em human) | Verdade 8 |
| D-19-08 | 19-03, 19-08 | Acesso herdado | SATISFIED | Verdade 9 |
| D-19-09 | 19-01, 19-04, 19-08 | Recorte e 404 uniforme | SATISFIED | Verdade 10 |
| D-19-10 | 19-01, 19-03, 19-06, 19-07, 19-08 | Terceiro grupo de ordem | SATISFIED | Verdade 11 |
| D-19-11 | 19-01, 19-03, 19-07, 19-08 | Cascata, Lixeira, arquivados | SATISFIED (navegador em human) | Verdade 12 |
| D-19-12 | 19-05, 19-06, 19-07, 19-08 | Onde aparece na tela | SATISFIED (navegador em human) | Verdade 13 |
| D-19-13 | 19-03, 19-07, 19-08 | Atividade só do ciclo de vida e título | SATISFIED | Verdade 14 |
| RELATO-23-11-BUG-1 | 19-01..19-08 | Não dá para criar Documento | SATISFIED no código; só falta a confirmação do dono em produção | Verdade 1 |

### Anti-Patterns Found

Nenhum bloqueador. Nenhum `TBD`/`FIXME`/`XXX`, nenhum `dangerouslySetInnerHTML`, nenhum stub (retornos vazios só em ramos de guarda).

| Item | Severidade | Nota |
|------|-----------|------|
| WR-05 (filtro `semCorposDeDoc` repetido em três camadas) | Warning, aberto por decisão | Refactor de consistência; cada cópia tem teste. Não é gap. |
| IN-01..IN-07 | Info, abertos por decisão | Ver `19-REVIEW-DISPOSITION.md`; não reportados de novo |

Observações fora do escopo da fase, não cobradas: `renomearMembro` (261127-pd7) e largura/título da barra lateral (261127-kc0) estão no diff do ramo; o contador de STATE.md fora por um (19-05) é conhecido.

### Human Verification Required

Os 10 passos do "Roteiro do dono" de `19-PROVAS.md` e a conferência de Chrome/Safari estão no frontmatter (`human_verification`), cada um com o passo exato. Todos estão marcados como "não feito" naquele arquivo e nenhum foi feito por mim. Resumo do que só um navegador autenticado decide:

1. Criar, escrever, "Salvo" e F5 (roteiro 1) e criar na Subpasta (2).
2. Conflito com duas abas reais (3).
3. Barra do editor e `javascript:` renderizado no Chrome (4).
4. Menu da linha, arquivar, Lixeira com cascata (5, 6, 7).
5. Membro sem acesso abrindo o endereço do Documento (8).
6. Rótulo da Auditoria (9).
7. Medida do `"gravacao medida"` em produção, que decide a tabela própria 018 (10).
8. `beforeunload` e tela estreita no Chrome e no Safari.

### Gaps Summary

Nenhuma lacuna de código. Todas as decisões D-19-01..13 estão implementadas, ligadas e provadas por testes que rodei (domínio, web e api contra Postgres local próprio). As quatro recusas e as invariantes de comportamento (recusa por versão sem efeito, 404 idêntico, o corpo fora de quatro respostas, cascata da lixeira) têm teste que exercita a transição, não só presença de símbolo. O que impede `passed` é apenas o que nenhum teste automático prova: o comportamento real de um navegador autenticado, que o próprio `19-PROVAS.md` declara como não feito. Nada foi publicado; a ordem de publicação do ramo (Fase 18 + Fase 19) é api primeiro, depois web, sem migração.

---

_Verified: 2026-11-27T21:10:00Z_
_Verifier: Claude (gsd-verifier)_
