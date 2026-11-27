# Phase 19: Documento nos Espaços e Pastas - Research

**Researched:** 2026-11-27
**Domain:** modelo de dados e operações no domínio (`packages/dominio`), leitura por recurso sobre o cache por revisão (`apps/api`), árvore/páginas/editor Markdown (`apps/web`)
**Confidence:** HIGH para o mapa de código e para as armadilhas (tudo lido ou medido nesta sessão); MEDIUM para as três suposições de permissão/semântica listadas no Assumptions Log

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

- **D-19-01:** A entidade se chama **`Doc`** no domínio (coleção `docs`, `objectType: "doc"`, operações `createDoc`, `updateDoc`, `moveDoc`, `reorderDocs`, `archiveDoc`, `trashDoc`, `restoreDoc`), e **"Documento"** na tela. Os nomes `Documento`, `documents` e `document` ficam proibidos: já são do Documento de Conhecimento (`KnowledgeDocument`, coleção `documents`). O `Doc` é folha, como a Lista: **não** estende `TipoDeConteiner`, para não espalhar mudança por `ROTULO`, `findContainer` e `siblingsOf`. — **Reversibility:** costly — o nome passa por tipos, operações, rotas, esquemas Zod e telas.
- **D-19-02:** Campos do `Doc`: `title` (até 120 caracteres, não vazio), `parentType` (`space` ou `folder`), `parentId`, `order`, `updatedAt`, `updatedByMemberId` e o `RecordBase` (com o `lifecycle` de sempre). O nome não pode repetir entre irmãos do mesmo tipo, nos moldes de `nameTaken`.
- **D-19-03:** **Metadados e corpo ficam em duas coleções de `plataforma.registros`, sem migração:** `docs` (id, título, pai, ordem, ciclo de vida, `updatedAt`) e `corposDeDoc` (o texto, mesmo id). `estruturaDoEstado`, `semInativos` e `inativosDe` zeram `corposDeDoc`, então **o corpo nunca viaja em `GET /estado` nem em `GET /estado/estrutura`** (desfaria a Fase 18). O corpo é lido por uma rota própria por id, no molde de `GET /listas/:listId/tarefas`, lendo do mesmo cache por revisão. Tabela própria com migração `018` só entra se a medida real mostrar que o salvamento pesa; fica como Deferred. — **Reversibility:** costly — passar para tabela própria é migração e dois armazéns (`executarGestoMisto`).
- **D-19-04:** O corpo é limitado a **100.000 caracteres**, para proteger o cache e o diff de gravação. Acima disso a operação recusa com mensagem clara.
- **D-19-05:** **Editor de fonte em Markdown, sem dependência nova:** o corpo é uma `string` Markdown, editada num `<textarea>` com uma barra de botões (título, negrito, itálico, lista, lista numerada, link) que insere a sintaxe, e a leitura é um renderer próprio, em React e sem HTML bruto, que estende o `Rico`/`partesDoTextoRico` de `features/tarefa/timeline.tsx` com `#`, `-`, `1.` e `[texto](url)`. Os estilos já existem em `.rico` (`estilos/tipografia.css`). Todo link passa pelo validador `url-segura.ts` do domínio (recusa `javascript:` e afins). O editor visual (Tiptap ou Lexical) é Deferred e é decisão do dono, porque exige dependência nova. — **Reversibility:** reversible — o corpo é Markdown guardado como texto, e trocar o editor não muda os dados.
- **D-19-06:** O texto **não grava a cada tecla**: grava **2 s depois de a pessoa parar de digitar** e ao sair do campo ou da página, com o estado "Salvando…" / "Salvo" visível. Cada gravação passa por `POST /operacoes/updateDoc`, que hoje trava a linha do Espaço e sobe a revisão, então a pausa longa é o que mantém o cache útil.
- **D-19-07:** **Duas pessoas editando o mesmo Documento:** vale a última gravação, mas a operação leva a `updatedAt` que a tela viu (`baseUpdatedAt`) e **recusa se ele mudou** ("Este Documento foi alterado por outra pessoa. Recarregue para continuar."), em vez de sobrescrever em silêncio. Molde da recusa por versão desatualizada: `conferencia-desatualizada-recusada.test.ts`. Sem edição simultânea em tempo real.
- **D-19-08:** **O acesso é herdado do pai**, sem grant nem `isPrivate` próprios na v1: quem alcança o Espaço ou a Pasta (`memberReachesContainer`) lê o Documento, e quem pode construir ali (`mayBuild`) cria, edita, move e arquiva. "Compartilhar" na v1 é isso: as pessoas que já têm acesso ao lugar. Link público e acesso por Documento são Deferred.
- **D-19-09:** **O servidor recorta o que a pessoa não alcança:** `visibilidadePara` filtra `docs` por `memberReachesContainer(pai)` (não por `alcancados`, que inclui ancestrais expostos só pelo nome, RN-ESP-15) e soma os ids em `ocultos`; `recortarDiferenca` e `filtrarOrdens` os usam. A rota do corpo recusa quem não alcança o pai com a mesma resposta de "não existe". Teste de não vazamento é obrigatório.
- **D-19-10:** **Ordem:** o Doc é um **terceiro grupo de `order`** (`proximaOrdem` = máximo + 1). A árvore desenha Pastas, depois Listas, depois Documentos, dentro do mesmo pai. Ordem unificada entre os três tipos é Deferred, porque mexe em `reorderContainers`. Subir e Descer valem; arrastar na árvore fica fora da v1.
- **D-19-11:** **Arquivar, Lixeira e restaurar** seguem o `lifecycle` de Pasta e Lista, e **o Doc entra na cascata do pai**: `descendantsOf` passa a devolver `docs`, o ciclo de vida efetivo vem do pai (`ciclo-de-vida.ts`), e `cicloDeVidaIndexado`, `semInativos` e `inativosDe` o conhecem. O Documento aparece na página de Lixeira (`configuracoes/lixeira`) e no interruptor "Mostrar arquivados".
- **D-19-12:** O menu "+" do Espaço e o da Pasta na barra lateral, e o menu "Criar" das páginas de Espaço e de Pasta, ganham o item **"Documento"**. O diálogo de criação é mínimo: só o título. A seção "Documentos" da página do Espaço e da Pasta lista os Documentos com a mesma régua de seção das Listas. A linha na árvore tem ícone próprio e o menu da linha oferece Renomear, Mover, Subir, Descer, Arquivar e Lixeira. A página do Documento é `/estrutura/documentos/[documento]`, com título editável e o corpo. Todas as linhas e o título levam o nome completo em `title`, como a barra lateral já faz.
- **D-19-13:** Registrar na Atividade só "Documento criado, renomeado, movido, arquivado, enviado à Lixeira e restaurado". **A edição do corpo não gera Atividade** (cada salvamento encheria a linha do tempo); fica `updatedAt` e `updatedByMemberId`.

### Claude's Discretion

- O desenho do diálogo, o ícone, a ordem dos botões da barra do editor e o texto das mensagens de erro.
- O nome exato da rota de leitura do corpo (sugestão: `GET /docs/:docId/corpo`) e o formato do hook web de leitura por Documento, que seguem o molde de `apps/web/src/dados/fatias.ts` e `dados/tarefas/`.
- Se o `Doc` ganha `icon` opcional agora ou depois.

### Deferred Ideas (OUT OF SCOPE)

- **Ligar o Documento a Tarefas** (o relato cita "ligar a Tarefas, como no ClickUp"): capacidade nova, fase própria.
- **Editor visual (WYSIWYG)** com Tiptap ou Lexical, e menção `@Nome` no corpo: exige dependência nova e decisão do dono.
- **Tabela própria `plataforma.documentos_de_trabalho` (migração 018)** se o salvamento por `POST /operacoes` pesar na medida real.
- **Importar os Docs do ClickUp:** o exportador (`apps/api/src/importacao/clickup/exportar.ts`) não lê Docs; a API de Docs do ClickUp teria de ser lida em separado.
- **Link público do Documento, acesso por Documento (`isPrivate`/grant próprio), histórico de versões, comentários e edição simultânea em tempo real.**
- **Ordem unificada** de Pasta, Lista e Documento no mesmo pai, e **arrastar o Documento** na árvore (`arrastar-na-arvore.ts`).
</user_constraints>

<phase_requirements>
## Phase Requirements

Sem IDs formais (ROADMAP diz TBD). As decisões D-19-01..D-19-13 fazem o papel de requisitos.

| ID | Descrição | Research Support |
|----|-----------|------------------|
| D-19-01/02 | Entidade `Doc`, campos, nome único entre irmãos | Seção "Modelo de dados"; prefixo de id `dcm` (colisão com `doc_`); `nameTaken`/`proximaOrdem` hoje são privados |
| D-19-03/04 | Duas coleções, corpo fora de `GET /estado*`, 100.000 caracteres | Seção "Corpo nunca viaja"; 5 pontos que precisam zerar/retirar `corposDeDoc`; medidas de custo |
| D-19-05 | Markdown sem dependência | Descoberta crítica: `url-segura.ts` NÃO é validador de link; regex ingênua de link mede 14,6 s em 100k `[` |
| D-19-06/07 | Autosave 2 s e recusa por `baseUpdatedAt` | Molde de recusa, single-flight, armadilha de `idsNaoConfirmados`, semântica de `updatedAt` |
| D-19-08/09 | Acesso herdado, recorte no servidor, 404 uniforme | Helpers por operação, `visibilidadePara`, serviço de leitura sem banco |
| D-19-10/11 | Ordem em terceiro grupo; cascata, Lixeira, arquivados | `descendantsOf` privado, `cicloDeVidaIndexado`, partes `conteineres`/`tudo` |
| D-19-12/13 | Telas e Atividade | Árvore, diálogos, páginas, `formaDe`, Lixeira, rótulos |
</phase_requirements>

## Summary

O desenho do CONTEXT.md se sustenta no código, com **dez correções/armadilhas** que o planejador precisa carregar para os planos (todas verificadas nesta sessão): (1) `packages/dominio/src/url-segura.ts` **não é um validador de link**: exporta só `mascararSegredoDeUrl` (tira segredo de URL para log), então o validador de `javascript:`/`data:` do D-19-05 **não existe e é código novo**; (2) o prefixo de id `doc` **já é do Documento de Conhecimento** (`nextId("doc")` em `operations/ia/conhecimento.ts:479`), então o `Doc` precisa de outro prefixo (recomendado `dcm`); (3) `idsNaoConfirmados` (web) compara id por coleção entre `data` e `confirmado`: com o corpo só no estado otimista, **a linha do Documento viraria "Salvando…" e a guarda de navegação bloquearia o link a cada autosave**, salvo se `corposDeDoc` for isento; (4) `POST /operacoes` devolve o registro inteiro em `diferenca.gravados`, então cada salvamento devolveria até 100.000 caracteres ao próprio autor; o corpo deve ser retirado da diferença; (5) `mayBuild`, `nameTaken`, `proximaOrdem` e `descendantsOf` são privados de `structure.ts`; (6) registrar as sete operações em `OPERACOES` quebra o `typecheck` do `apps/api` (portão `satisfies EsquemasCompletos`) e o teste `quem-pode.test.ts` (tabela em `packages/dominio/CONTEXT.md`) até existirem o esquema Zod e as sete linhas, então registro + esquema + tabela são **um plano só**; (7) as sete operações do D-19-01 não incluem desarquivar: `restoreDoc` precisa cobrir `arquivado` ou falta uma oitava operação; (8) a chave SWR do corpo **não pode** levar a revisão do servidor (o molde de `contagens.ts` leva) senão o editor relê e sobrescreve o que a pessoa digita; (9) uma regex de link ingênua é quadrática (14.628 ms em 100.000 `[`, medido); (10) `updatedAt` precisa ser carimbo **só do corpo**, senão renomear ou mover gera falso "alterado por outra pessoa".

O caminho de leitura é limpo: `docs` (metadados pequenos) viaja na estrutura e em `GET /estado` sem código extra assim que `visibilidadePara`, `semInativos` e `inativosDe` o conhecerem, e o corpo é lido por `GET /docs/:docId/corpo` sobre `lerEspacoParaMembro` (mesmo cache por revisão), no molde exato de `servicos/tarefas/leitura.ts` e `rotas/tarefas.ts` (que já aceitam injeção de leitura para teste sem banco). A gravação otimista de `createDoc`/`updateDoc` funciona sem código novo no store (o `run()` usa o barril instrumentado e o registro `OPERACOES`).

**Primary recommendation:** seis planos em quatro ondas: (01) modelo e leitura no domínio, (02) link seguro + parser/renderer Markdown (paralelo ao 01), (03) operações + registro + esquema Zod + tabela "Quem pode" (atômico), (04) rota/serviço de leitura do corpo + retirada do corpo da resposta (paralelo ao 03), (05) camada de dados web (hook do corpo, autosave, isenção em `idsNaoConfirmados`), (06) telas (árvore, diálogos, páginas, Lixeira) e documentação. Sem pacote novo. Re-grepar todas as âncoras na execução (a tarefa rápida `261127-pd7` mexe em `members.ts`, `operations/index.ts`, `operations/registro.ts` e `esquemas/membros.ts` antes desta fase).

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Regras do Doc (nome, limite, recusa por versão, permissão, cascata) | Domínio (`packages/dominio`) | — | As mesmas regras valem na tela (cópia otimista) e no servidor; CONTEXT raiz: o que a coisa É nasce no domínio |
| Recorte de acesso e ciclo de vida efetivo | Domínio (`visibilidadePara`, `cicloDeVidaIndexado`, `semInativos`) | API (aplica) | O servidor aplica a regra do domínio antes de responder; a tela repete só como segunda barreira |
| Guardar docs/corpos | API / Backend (`executar()`, `plataforma.registros`) | Banco | Sem migração; mesma unidade de trabalho de toda operação |
| Ler o corpo por id | API / Backend (rota + serviço sobre o cache por revisão) | — | Corpo nunca em `GET /estado*`; 404 uniforme é decisão do servidor |
| Esquema de `args` das operações | API (`rotas/esquemas/docs.ts`) | — | Validação de transporte; regra (120/100.000) fica no domínio |
| Árvore, páginas, diálogos, Lixeira | Browser / Client | — | "Como aparece" nasce em `apps/web` |
| Editor (textarea, barra, autosave, conflito) | Browser / Client | API (recusa) | Estado do texto digitado só existe no cliente; o servidor é a autoridade da recusa |
| Renderer Markdown e validação de link | Browser / Client (parser) + Domínio (função pura de link) | — | Só a web renderiza; a função pura de link vai ao domínio ao lado de `url-segura.ts` para ser testável e reutilizável |

## Standard Stack

Nenhum pacote novo. Tudo é feito com o que já está no repositório.

### Core (já instalado)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| zod | ^4.6.1 [CITED: packages/dominio/package.json, apps/web/package.json] | esquema `.strict()` dos `args` e dos params da rota | molde de `esquemas/estrutura.ts` |
| swr | 2.5.1 [CITED: apps/web/package.json] | leitura do corpo por id | molde de `dados/tarefas/contagens.ts` |
| zustand | ^5.0.15 [CITED: apps/web/package.json] | store (sem mudança de arquitetura) | já é o store |
| react / react-dom | 19.2.8 [CITED: apps/web/package.json] | páginas e renderer | já é a base |
| next | 16.3.4 [CITED: node_modules/next/package.json] | rota `/estrutura/documentos/[documento]` | `params` é `Promise` e a página cliente usa `use(params)` [CITED: node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/dynamic-routes.md:54-61] |
| vitest | 5.0.1 [VERIFIED: execução `npx vitest run` nos três workspaces nesta sessão] | testes | já é o runner |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Renderer próprio | `markdown-it`/`remark` | Dependência nova; D-19-05 proíbe. Exigiria Package Legitimacy Gate |
| Textarea + barra | Tiptap/Lexical | Deferred (decisão do dono) |
| `POST /operacoes/updateDoc` | `PUT /docs/:id/corpo` | Locked D-19-06; a rota própria só entraria com a migração 018 (Deferred) |

**Installation:** nenhuma. **Version verification:** não se aplica (sem pacote novo).

## Package Legitimacy Audit

Nenhum pacote externo é instalado nesta fase. `gsd_run query package-legitimacy check` não foi executado por não haver o que auditar.

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

## Architecture Patterns

### System Architecture Diagram

```
LEITURA (metadados)                              LEITURA (corpo)
GET /estado, /estado/estrutura                   GET /docs/:docId/corpo
        |                                                |
        v                                                v
 lerEspacoParaMembro  ----(mesmo cache por revisão)---- lerEspacoParaMembro
        |                                                |
 visibilidadePara  (docs por memberReachesContainer(pai); ocultos += ids de docs e corpos)
        |                                                |
 semInativos (docs pelo ciclo efetivo; corposDeDoc := [])  leitura.visivel (com inativos)
        |                                                |
 estruturaDoEstado (docs ficam; corposDeDoc [])   acha doc em visivel.docs? não -> 404 uniforme
        |                                                | sim -> { texto, updatedAt }
        v                                                v
 store web (confirmado.docs)  --->  árvore, páginas       hook do corpo (SWR, chave SEM revisão)
                                                          |
GRAVAÇÃO                                                  v
 editor (textarea) --2 s sem digitar/blur/sair--> runConfirmado(updateDoc(docId, {body, baseUpdatedAt}))
        |   (single-flight: uma gravação em voo; a próxima espera a confirmação)
        v
 cópia otimista (run) --> POST /operacoes/updateDoc --> esquema Zod .strict() --> executar()
        |                                                     |
        |                              updateDoc: mayBuild(pai) + ciclo efetivo ativo
        |                              + baseUpdatedAt === doc.updatedAt (senão recusa)
        |                              + body.length <= 100000; upsert corposDeDoc; doc.updatedAt = agora
        v                                                     v
 aplicarDiferenca (confirmado) <-- recortarResposta: diferenca SEM corposDeDoc; value = Doc (sem corpo)
```

### Recommended Project Structure
```
packages/dominio/src/
├── types/structure.ts            # + Doc, CorpoDeDoc (ao lado de List)
├── state.ts, colecoes.ts, seed.ts# + docs, corposDeDoc
├── derive.ts                     # + docsOrdenados, effectiveLifecycleOfDoc
├── ciclo-de-vida.ts              # + doDoc(id)
├── derive-visibilidade.ts        # + filtro de docs/corposDeDoc
├── fatias-do-estado.ts           # + docs em semInativos/inativosDe; corposDeDoc zerado
├── link-seguro.ts                # NOVO: validador de href (http, https, mailto, tel)
└── operations/docs.ts            # NOVO: 7 operações + recusas exportadas
apps/api/src/
├── rotas/esquemas/docs.ts        # NOVO
├── rotas/docs.ts                 # NOVO: GET /docs/:docId/corpo
├── servicos/docs/leitura.ts      # NOVO (molde: servicos/tarefas/leitura.ts)
└── rotas/resposta-recortada.ts   # retira corposDeDoc da diferença
apps/web/src/
├── dados/docs.ts                 # NOVO: useCorpoDoDoc, useAutosaveDoDoc
├── features/documento/           # NOVO: markdown.ts (parser puro), markdown.tsx, barra-do-editor.ts, editor.tsx
├── features/estrutura/           # criar-documento-dialog.tsx, mover-documento-dialog.tsx
└── app/(shell)/estrutura/documentos/[documento]/page.tsx
```

### Pattern 1: coleção nova atravessa nove pontos (nenhum pode ficar para trás)
**What:** acrescentar `docs` e `corposDeDoc` é compile-gated só em parte; o resto é vazamento silencioso.
**Compilam ou quebram sozinhos:** `TODAS: Record<ChaveDeColecao, true>` em `colecoes.ts:23` (sem a chave não compila) [CITED: packages/dominio/src/colecoes.ts:23-67]; `DataState` em `state.ts` (literais completos em `seed.ts:781` e `operations/id-sequence.test.ts:94` deixam de compilar); `diferenca.test.ts:18` (`ordensDoSeed` itera `COLECOES` e faz `lista.forEach`, então o seed precisa de `docs: []` e `corposDeDoc: []`).
**Vazam em silêncio se esquecidos:** `visibilidadePara` devolve `{ ...state, ... }` (`derive-visibilidade.ts:220`), então `docs` e `corposDeDoc` passam inteiros a quem não alcança; `semInativos`/`inativosDe` (`fatias-do-estado.ts:49,69`); `cicloDeVidaIndexado` (`ciclo-de-vida.ts:39`); `descendantsOf` (`structure.ts:581`); `recorteDe` em `apps/api/src/persistencia/leitura-do-espaco.ts` (ordens).

### Pattern 2: leitura por recurso sobre o cache por revisão
Molde: `criarLeituraDeTarefas({ conectar })` com `ler()` -> `lerEspacoParaMembro` e `recusa(404, ..., { codigo: "NAO_ENCONTRADO" })` [CITED: apps/api/src/servicos/tarefas/leitura.ts:108-132, :152-160]; `rotasDeTarefas(app, opcoes)` com `opcoes.leitura` injetável "SÓ PARA TESTE" [CITED: apps/api/src/rotas/tarefas.ts:84-93]. Registrar a rota nova em `app.ts` ao lado de `app.register(rotasDeTarefas, ...)` (`app.ts:277`).

### Pattern 3: terceiro grupo de `order`
`irmaosOrdenados` é tipado para `"space"|"folder"|"list"` e devolve `Space|Folder|List` [CITED: derive.ts:116]. Não o estender: criar `docsOrdenados(state, pai)` (mesma ordenação estável por `order`, desempate pela posição no array) e `recusaDeReordenarDocs`. `reorderDocs` espelha `reorderContainers` (vagas dos ids citados, renumera 0..n-1, devolve só os ids que o ator alcança, Atividade "Ordem alterada" no pai) [CITED: structure.ts:1096-1180].

### Anti-Patterns to Avoid
- **Chave SWR do corpo com a revisão do servidor** (como `contagens.ts`): cada gravação de qualquer pessoa relê o corpo e apaga o que está sendo digitado. Chave = `[caminho, docId]`, sem revisão, sem `keepPreviousData`, componente do editor com `key={docId}`.
- **Estender `CreateContainerDialog`** com um quarto tipo: o diálogo tem templates, privacidade, modelo de Tarefa, canais (600+ linhas). Criar diálogo próprio de uma caixa de texto (ver Discretion).
- **Regex de link com `[^\]\n]*` sem teto**: quadrática (medido).
- **Gravar a cada tecla ou sem single-flight**: a segunda gravação roda a cópia local contra `doc.updatedAt` de relógio do cliente e a recusa localmente sem motivo.
- **Pôr o corpo em `value` ou deixá-lo na diferença devolvida ao autor.**

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Recorte por Membro | filtro no handler da rota | `visibilidadePara` + `lerEspacoParaMembro` | única fonte; teste de paridade existente cobre |
| Ciclo de vida efetivo | subir a árvore à mão na tela | `cicloDeVidaIndexado(...).doDoc` (novo) + `effectiveLifecycleOfDoc` | paridade registro a registro já é o padrão do repo |
| Leitura sem banco em teste | mock do `pg` | `criarLeituraDeTarefas`-style com `conectar` falso + linhas de `estadoDasLinhas` | `plano-de-gravacao.test.ts` já monta estado por linhas |
| Aplicar a diferença | merge manual no store | `aplicarDiferenca` (generico por coleção) | já cria coleção ausente com `??=` |
| Ordem Subir/Descer | trocar `order` na tela | `reorderDocs` | a operação renumera o grupo e conserta `order` repetido |
| Erro de operação na tela | toast próprio | `runConfirmado` -> `{ local, confirmado }` e `lastResult` | molde `StructureTree.gravar` (`app-shell.tsx`) |

**Key insight:** quase tudo que a fase precisa já tem molde com teste; o que é novo de verdade é o validador de link, o parser Markdown linear e a semântica do corpo fora do estado da tela.

## Common Pitfalls

### Pitfall 1: `url-segura.ts` não valida link
**What goes wrong:** o D-19-05 manda "todo link passa pelo validador `url-segura.ts`". O arquivo exporta apenas `mascararSegredoDeUrl`:
`export function mascararSegredoDeUrl(url: string): string {` [VERIFIED: packages/dominio/src/url-segura.ts:24]. Seguir o CONTEXT à letra produz um link `javascript:` renderizado.
**How to avoid:** criar `packages/dominio/src/link-seguro.ts` com `linkSeguro(href): string | null`: `new URL(href.trim())` em `try/catch`, aceitar só `http:`, `https:`, `mailto:`, `tel:` (as mesmas quatro que a limpeza de e-mail já adota [CITED: apps/api/src/mensageria/provedores/email/html.ts:14]), recusar relativo e `//host`, e **devolver `url.href`** (o navegador recebe o que foi validado, não a string crua). `<a href={seguro} rel="noopener noreferrer" target="_blank">`; sem match -> texto puro.
**Warning signs:** teste com `[x](javascript:alert(1))` renderizando `<a href="javascript:...">`.

### Pitfall 2: prefixo `doc` já existe
`id: nextId("doc")` cria o `KnowledgeDocument` [VERIFIED: packages/dominio/src/operations/ia/conhecimento.ts:479]. `ocultos`, `fora` e o filtro de Atividade são por id de qualquer coleção; um prefixo igual confunde leitura de log e grep, e o contador é global, então colisão real é improvável mas o ruído é certo. Usar `nextId("dcm")`; o padrão de id aceito por `maiorIdDe` é `^[a-z]+_([0-9a-z]{6})$` [VERIFIED: packages/dominio/src/operations/activity.ts:31] e `dcm_` satisfaz. O corpo usa o **mesmo id** do Doc (o registro é `{ id, text }`).

### Pitfall 3: "Salvando…" fantasma e links bloqueados a cada autosave
`idsNaoConfirmados` percorre cada coleção de `data` e marca o id que não está **na mesma coleção** de `confirmado`:
```
for (const [colecao, valor] of Object.entries(data)) { ... const outra = doConfirmado[colecao]; ... if (!confirmados.has(id)) pendentes.add(id); }
```
[VERIFIED: apps/web/src/dados/store.ts:1508-1522]. Enquanto um `updateDoc` voa, `data.corposDeDoc` tem o registro e `confirmado.corposDeDoc` não (o corpo não volta na diferença), então o id do Doc entra em `pendentes`: a linha da árvore vira `salvando` (sem link) e a guarda de navegação cancela cliques para o Doc. **Fix:** isentar `corposDeDoc` (conjunto `COLECOES_QUE_NAO_PENDEM`) nessa função, com teste em `store.test.ts`.

### Pitfall 4: o corpo volta ao autor em toda gravação
`planejarGravacao` devolve em `diferenca.gravados[].dados` o próprio registro [CITED: apps/api/src/persistencia/repositorio.ts `planejarGravacao`]; `recortarDiferenca` só filtra por `ocultos` e passa `recortarRegistro` (default intacto) [CITED: derive-visibilidade.ts:311-319]. Sem tratamento, `corposDeDoc` (até 100.000 caracteres, até ~400 KB em UTF-8) entra em `confirmado` do autor e acumula bodies no `structuredClone` de todo `run()`. **Fix:** em `rotas/resposta-recortada.ts` retirar `colecao === "corposDeDoc"` de `diferenca.gravados`; `updateDoc` devolve `ok(doc)` (metadados) e nunca o corpo; defesa na web: `diferencaDasFatias` descarta `corposDeDoc` (hoje "o resto entra sempre" [CITED: apps/web/src/dados/fatias.ts:90-95]).

### Pitfall 5: semântica de `updatedAt` e falso conflito
`baseUpdatedAt` compara com `doc.updatedAt`. Se renomear, mover ou arquivar também subir `updatedAt`, quem digita recebe "alterado por outra pessoa" sem que o texto tenha mudado. **Fix:** `updatedAt`/`updatedByMemberId` são o carimbo do **corpo** (e nascem iguais a `createdAt`/criador); renomear/mover/arquivar não os tocam (a Atividade registra esses gestos). Está no Assumptions Log (A3). A tela deve enviar como `baseUpdatedAt` o `updatedAt` **devolvido por `GET /docs/:id/corpo`** (a versão do texto que ela tem), não o do store, que pode já ser mais novo.

### Pitfall 6: gravação concorrente do próprio autor
A cópia otimista roda `updateDoc` contra `doc.updatedAt` local; depois do primeiro salvamento, enquanto está pendente, `data.docs[i].updatedAt` vale o relógio do cliente, não o do servidor. Uma segunda gravação disparada antes da confirmação levaria `baseUpdatedAt` antigo e seria recusada localmente. **Fix:** single-flight no hook de autosave (uma gravação em voo; ao confirmar, a linha de base vira `confirmado.value.updatedAt` e, se o texto mudou nesse meio tempo, dispara a próxima).

### Pitfall 7: quadrático no parser
Medido nesta sessão (Node 24): a regex `/\[([^\]\n]*)\]\(([^)\s]*)\)/g` leva **14.628 ms** em 100.000 `[` e **4.463 ms** em `[a](` repetido 25.000 vezes; já a regex existente de `partesDoTextoRico` leva 0-4 ms nas mesmas entradas hostis (`_`, `**a `, `**`) [VERIFIED: execução local `node -e` nesta sessão]. O parser de links deve ser linear: varrer com `indexOf`, limitar o rótulo (<= 500 caracteres) e a URL (<= 2.000) e abandonar a tentativa ao ultrapassar, e ter um teste de tempo (100.000 caracteres hostis em < 200 ms).

### Pitfall 8: `inativosDe` quebra testes que comparam chaves exatas
Ver Q1. Se `docs` entra em `conteineres` e `tudo`, `estado-inativos.test.ts` (chaves exatas) precisa listar `docs`.

### Pitfall 9: a lixeira não elimina Docs
Só `purgeExpiredTasks` elimina por prazo [CITED: operations/tasks.ts:788-816; grep de `retentionDays`]. Pasta e Lista na lixeira também ficam para sempre; o Documento segue o mesmo regime. A página da Lixeira mostra contagem regressiva por `trashedAt`; não prometer eliminação.

### Pitfall 10: regras do ESLint do Next 16
`eslint-config-next` traz `eslint-plugin-react-hooks` 7.1.1 (regras `set-state-in-effect` e `refs`) [VERIFIED: node_modules/eslint-plugin-react-hooks, grep do bundle]. O hook de autosave não pode gravar estado de forma síncrona dentro de `useEffect` nem ler `ref` durante o render; o precedente comentado é `dados/inativos.ts` ("Nada é gravado de forma síncrona no efeito"). Colocar o disparo do debounce em handler (`onChange`) e em `setTimeout`, não em efeito que seta estado.

## Q1 — Tudo que enumera coleções, operações, rotas ou chaves de estado (e o que fazer)

Nº de linha "no momento do planejamento"; re-grepar na execução.

**Compilação (quebram o `typecheck` até serem tocados):**
1. `packages/dominio/src/colecoes.ts:23-65` `TODAS` — somar `docs: true`, `corposDeDoc: true` [CITED: colecoes.ts:23-67].
2. `packages/dominio/src/state.ts` `DataState` — somar `docs: Doc[]` e `corposDeDoc: CorpoDeDoc[]` junto a `lists`/`tasks`.
3. `packages/dominio/src/seed.ts:781` (literal `comunidades: []`, `flows: []`) — somar `docs: []`, `corposDeDoc: []`. Sem Doc de demonstração (D-15-13: Espaço nasce vazio).
4. `packages/dominio/src/operations/id-sequence.test.ts:94-129` — literal `DataState` `minimo` (único outro literal completo; achado por `grep "flows: \[\]"`).
5. `apps/api/src/rotas/esquemas-de-argumentos.ts` (`ESQUEMAS ... satisfies EsquemasCompletos`) — sem esquema das 7 operações, o `typecheck` do api quebra no instante em que `OPERACOES` as registra. Somar `...DOCS`.
6. `packages/dominio/src/operations/index.ts` (`export const x = instrumentar("x")`) e `registro.ts` (`OPERACOES`): as sete operações, nos dois.

**Testes que quebram ou precisam crescer (sem DB, rodam no `npm run check`):**
7. `packages/dominio/src/quem-pode.test.ts`: uma linha por chave de `OPERACOES` na tabela `## Quem pode (1.2.4)` de `packages/dominio/CONTEXT.md` (formato `| \`nome\` | \`operations/docs.ts\` | conferência | observação |`); o teste também confere que a coluna Arquivo é o módulo de onde `registro.ts` importa. Somar 7 linhas (`createDoc`, `updateDoc`, `moveDoc`, `reorderDocs`, `archiveDoc`, `trashDoc`, `restoreDoc`) com `mayBuild` (ver A1 sobre trash/restore). [CITED: quem-pode.test.ts:1-120]
8. `packages/dominio/src/operations/registro.test.ts:20-35` (toda chave é função com `length >= 2` e o barril não é o cru): passa sozinho se cada operação tiver `(state, actingMemberId, ...)` e entrada em `index.ts`.
9. `packages/dominio/src/fatias-do-estado.test.ts`: `:154-159` ("as outras coleções saem com os mesmos registros", `toBe` por chave, exclui 5 chaves) -> somar `docs` e `corposDeDoc` à exclusão e testá-las à parte; `:161-168` (`fora` = ids de Espaço/Pasta/Lista/Tarefa) -> passa a incluir ids de Doc quando o estado de teste tem Docs inativos (somar Docs inativos a `estadoComInativos()`); `:170-178` (união `semInativos ∪ inativosDe("tudo")`) -> somar `docs`; `:197-204` (`conteineres`) -> somar `docs`; `:300-313` (estrutura: `expect(estrutura[chave]).toBe(ativo[chave])` por **referência**) -> se `estruturaDoEstado` criar um `corposDeDoc: []` novo isso falha; manter a referência quando já está vazio: `corposDeDoc: ativo.corposDeDoc.length === 0 ? ativo.corposDeDoc : []` [CITED: fatias-do-estado.test.ts:126-205, :280-313].
10. `packages/dominio/src/derive-visibilidade.test.ts:482-484` (toda chave de `COLECOES` presente) -> passa; somar casos de vazamento de Doc.
11. `packages/dominio/src/diferenca.test.ts:18` -> passa com `docs: []`/`corposDeDoc: []` no seed.
12. `packages/dominio/src/operations/ciclo-de-vida-de-conteineres.test.ts` e `mover-conteiner.test.ts`: moldes; somar cascata de Docs (trash/restore com a mesma marca `trashedAt`).
13. `apps/web/src/dados/operacoes-instrumentadas.test.ts`: proíbe importar operação por `@n1/dominio/operations/<módulo>`; as telas importam de `@n1/dominio/operations` (barril). Constantes e helpers (limites, `recusaDeMoverDoc`) podem vir do módulo.
14. `apps/web/src/dados/operacoes-que-esperam.test.ts` (conjunto fechado): **não** acrescentar as operações de Doc (critério de D-13 é valor aleatório/relógio do agendador, que não é o caso).
15. `apps/web/src/dados/leitores-de-tarefas.test.ts`: só pega arquivo que lê `.tasks`; o código novo de Doc não lê. Nenhuma entrada nova, mas **a Lixeira já está registrada** como "sob-demanda" e continua valendo.
16. `apps/web/src/features/shell/rotas.test.ts` (`formaDe`), `arvore-menu.test.tsx`, `linha-da-arvore.test.tsx`, `arvore-salvando.test.tsx`, `features/estrutura/pagina-do-espaco.test.tsx`: estender (Documento na árvore, "+" com item Documento, seção "Documentos").

**Testes de banco (pulam sem Postgres local; o `check` do CI os PULA, mas devem ser atualizados):**
17. `apps/api/src/rotas/estado-inativos.test.ts`: `:159` (`Object.keys(inativos.fatia.colecoes).sort()` igual à lista local `COLECOES` de 4 coleções) e `:197-203` (`parte=conteineres` igual a `["folders","lists","spaces"]`) -> somar `"docs"`; os laços `:140`, `:147`, `:160-177` iteram a lista local: somar `"docs"` a ela [CITED: estado-inativos.test.ts:29, :140-177, :197-203].
18. `apps/api/src/rotas/estado-estrutura.test.ts:201-216`: laços sobre `COLECOES` global (ids iguais ao `ativo` do Membro, e `ordens` só de ids presentes): passam se `semInativos` zerar `corposDeDoc` **e** `ordens.corposDeDoc` não viajar; **exige** a retirada de `corposDeDoc` das `ordens` de `GET /estado` (ver Q2/Q6).
19. `apps/api/src/rotas/estado.test.ts:139` e `:287-291`: toda chave de `COLECOES` presente no corpo -> passa (a chave existe como `[]`).
20. `apps/api/src/persistencia/escritores-de-registros.test.ts`: lista FECHADA de quem escreve SQL em `plataforma.registros`; **não** escrever SQL de Doc (usar `executar()`), então nenhum ajuste [CITED: escritores-de-registros.test.ts:20-26].
21. `apps/api/src/seguranca/inventario-de-rotas.test.ts`: toda rota com JWT é coberta sozinha (sem token 401, token recusado 401, suspenso 403); a rota nova passa sem editar o teste, desde que registrada depois do hook de autenticação [CITED: inventario-de-rotas.test.ts:1-50].
22. `apps/api/src/rotas/esquemas-de-argumentos.test.ts:107-128` ("(j) ESQUEMAS cobre exatamente OPERACOES"): passa com o esquema novo.
23. Auto-cobertos (nada a fazer): `bootstrap-gestao.ts:48` e `apps/api/src/bootstrap/conferir-contas-a-receber.ts:274` montam o estado vazio a partir de `COLECOES`; `repositorio.ts:123` idem.

**Não enumeram nada de Doc (verificado):** o exportador do ClickUp (`importacao/clickup`, Docs são Deferred); `migracao-crm/*` (coleções do CRM antigo); `gesto-no-crm/estrutura.ts` (só Listas/Templates leem Canais; operações de Doc não tocam o CRM); expurgo por prazo (só Tarefas); sucessão de Membro removido (`previewSuccession`/`members.ts` só lista `grants`, nomes de Pasta/Lista).

## Q2 — Store web, `GET /estado/estrutura`, gravação otimista e o que leva `docs` à árvore sem levar `corposDeDoc`

- **Como a estrutura chega:** `hidratarRecortada` troca `confirmado` pela `data` da estrutura (exceto `tasks`/`activity`, que `enxertarFatias` recompõe) [CITED: apps/web/src/dados/store.ts:742-775 e fatias.ts:311-335]. Qualquer coleção nova que o servidor mande (`docs`) entra sem código; a estrutura é `estruturaDoEstado(ativo)`, que deixa "todas as outras coleções" intactas [CITED: fatias-do-estado.ts:151-157].
- **`run()` e `createDoc`:** `run` clona `data`, roda a operação pura na cópia com o gravador ligado (`gravarChamadas`) e envia nome+args [CITED: store.ts:1085-1140]. `createDoc` funciona otimista **sem código de store** desde que: (a) exista em `operations/index.ts` como `instrumentar("createDoc")` (a web importa do barril), (b) esteja em `OPERACOES` (o `refazer` e o servidor despacham por ele), (c) tenha esquema Zod. O id é gerado por `nextId` depois de `syncIdSequence(copia, sequenciaDoServidor)`: igual ao do servidor se ninguém gravou no meio; quem navega para o Doc novo usa `runConfirmado` e o `value.id` confirmado (molde `create-container-dialog.tsx`, `confirm`).
- **`updateDoc` não precisa entrar em `OPERACOES_QUE_ESPERAM`** (a lista é um conjunto fechado por teste e o critério é valor aleatório/relógio do agendador).
- **O que garantir para `docs` chegar e `corposDeDoc` nunca:** `semInativos` (docs pelo ciclo efetivo, `corposDeDoc: []`), `inativosDe` (`docs` em `conteineres` e `tudo`; nunca `corposDeDoc`), `estruturaDoEstado` (guarda), `recorteDe` (retirar `corposDeDoc` de `ordens`), `recortarResposta` (retirar `corposDeDoc` de `diferenca.gravados`), `diferencaDasFatias` (defesa), `idsNaoConfirmados` (isenção). São os seis pontos da lista acima; os quatro primeiros estão em D-19-03, os outros dois são achados desta pesquisa.
- **Efeito colateral aceito (D-19-06):** cada autosave sobe a revisão; as outras abas relêem `GET /estado/estrutura` em até 5 s (`INTERVALO_DA_REVISAO_MS`). A estrutura pesa ~1% do estado inteiro (Fase 18), então é custo conhecido, mas deve ser mencionado em `19-PROVAS.md`.

## Q3 — Caminho de gravação do corpo: recusa por versão desatualizada

**Molde mais próximo no domínio:** `conferencia-desatualizada-recusada.test.ts` prova a **forma** (recusa com a frase, retrato do estado idêntico antes e depois, "SEM efeito") [CITED: operations/conferencia-desatualizada-recusada.test.ts:1-60]; a régua ali é uma impressão de dados, não timestamp. Molde na api para o mesmo estilo de frase: "A situação do Negócio mudou enquanto você agia. Recarregue e tente de novo." [CITED: apps/api/src/servicos/crm/negocios.ts:88]. **Não há** operação de domínio que receba um `baseUpdatedAt`; esta é a primeira.

**Assinatura proposta (nova):** `updateDoc(state, actor, docId, input: { title?: string; body?: string; baseUpdatedAt?: string })`. Com `body` presente, `baseUpdatedAt` é obrigatório (sem ele a API aceitaria sobrescrita cega); recusa se `baseUpdatedAt !== doc.updatedAt` com a frase do D-19-07 e **sem efeito** (nenhuma mutação). `title` sozinho (renomear) não exige base e registra Atividade "Documento renomeado" com `before`/`after`. `body` igual ao atual: `ok(doc)` sem tocar `updatedAt` (evita revisão à toa; a tela também não envia texto igual ao salvo).

**Onde a recusa aparece na web:** `runConfirmado` devolve `{ local, confirmado }`. `local.ok === false` (a cópia recusou, incluindo conflito já visível pela releitura de 5 s) mostra na hora; a recusa do servidor chega em `confirmado` como `{ ok: false, error }` (HTTP 200, "recusa do domínio é valor" [CITED: apps/api/src/rotas/operacoes.ts, cabeçalho]) e o store também a põe em `lastResult` [CITED: store.ts:857,882]. Molde de uso: `StructureTree.gravar` (`app-shell.tsx`). O editor mostra o estado "Conflito" com botão Recarregar (refaz a leitura do corpo e descarta o rascunho, oferecendo copiar o texto local antes).

**Detecção antecipada (opcional, barata):** o store relê `docs` a cada revisão nova; se `doc.updatedAt` do store difere da base do editor e não há gravação em voo, mostrar o aviso antes de a pessoa ser recusada.

## Q4 — Modelo de permissão das sete operações

| Operação | Recusa a chamar | Observação |
|---|---|---|
| leitura (todas) | `memberReachesContainer(state, ator, doc.parentType, doc.parentId)` | Doc que o ator não alcança: "Documento não encontrado." (mesma frase de inexistente), como `requireContainer` [CITED: structure.ts:544-548] |
| `createDoc` | `mayBuild(state, ator, { type, id: parentId })` + pai existe + `effectiveLifecycleOfContainer(pai) === "ativo"` | `mayBuild` exige Membro `ativo`, recusa base `convidado` e exige alcançar o pai [VERIFIED: structure.ts:25-37]; usar o ciclo EFETIVO (stricter que `createList`, que olha só o próprio) |
| `updateDoc` | `mayBuild(pai)` + Doc efetivamente `ativo` | arquivado/lixeira: "desarquive/restaure antes de editar" |
| `moveDoc` | `mayBuild(pai de origem)` + `mayBuild(destino)` + destino ativo e alcançado (sem pista, RN-ESP-15) | molde `recusarMover` [CITED: structure.ts:735-790]; sem as regras de Subpasta/estrutura fixa; nome único no destino; "Já está aqui." |
| `reorderDocs` | `recusaDeReordenarDocs(state, ator, pai)` exportada (mesma frase desliga Subir/Descer) | espelha `recusaDeReordenar` [CITED: structure.ts:1096-1117] |
| `archiveDoc` | `mayBuild(pai)` | na lixeira: recusa; já arquivado: `ok` |
| `trashDoc` / `restoreDoc` | `mayBuild(pai)` (ver A1) | `restoreDoc`: pai não pode estar na lixeira por estado próprio; colisão de nome recusa; devolve `lifecycleBeforeTrash`; e **também desarquiva** (ver A2) |

`mayBuild`, `nameTaken` e `proximaOrdem` são **privados** de `structure.ts` [VERIFIED: structure.ts:25,39,50]: exportá-los (3 `export`) é o menor diff; o barril `export *` não colide (grep: nenhum outro `mayBuild`/`nameTaken`/`proximaOrdem` no pacote).

**O recorte `ocultos` (D-19-09):** em `visibilidadePara`, depois de calcular o alcance, `docs = state.docs.filter(d => alcancaPai(d) || !ocultos.add(d.id))` com memo por `type:parentId` (como `alcanceDaLista`), e `corposDeDoc = state.corposDeDoc.filter(c => !ocultos.has(c.id))` (mesmo id do Doc). Como o id do corpo é o do Doc, `filtrarDiferenca`/`recortarDiferenca`/`filtrarOrdens` (todos por id) já cobrem os dois; a Atividade do Doc oculto sai por `activity.filter(!ocultos.has(a.objectId))` [CITED: derive-visibilidade.ts:204]. **Não** usar `alcancados` (inclui ancestrais expostos só pelo nome).

**Rota do corpo para quem não alcança:** o Doc já não está em `leitura.visivel.docs`; responder exatamente `404 { ok: false, error: "Documento não encontrado.", codigo: "NAO_ENCONTRADO" }` nos dois casos (corpo idêntico, teste de igualdade profunda), como a rota da Tarefa [CITED: servicos/tarefas/leitura.ts:127-133, :152-160].

## Q5 — Segurança do renderer Markdown

**Pontos de extensão:** `Rico` é **privado** (`function Rico`, não exportada) e devolve um único `<p>`; só `partesDoTextoRico` é exportada [VERIFIED: timeline.tsx:68-100]. Não "estender" `Rico`: criar `features/documento/markdown.ts` (parser puro, `string -> Bloco[]`) e `markdown.tsx` (render React), **reaproveitando a mesma regex linear de negrito/itálico** de `partesDoTextoRico` (exportada) para o inline e acrescentando links por varredura limitada. Blocos: `#`/`##`/`###` -> `h2`/`h3`/`h4` (os estilos `.rico h2`, `ul`, `ol`, `li`, `a`, `blockquote`, `code` existem [CITED: estilos/tipografia.css:133-190]), `- `/`* ` lista, `1. ` lista numerada, parágrafo por linha em branco. Sem listas aninhadas, sem imagem (`![x](u)` vira texto, nada remoto é carregado), sem HTML bruto, nunca `dangerouslySetInnerHTML`.

**Casos de teste a exigir (XSS/ReDoS):**
1. HTML bruto: `<script>alert(1)</script>`, `<img src=x onerror=alert(1)>`, `<b>x</b>` -> aparecem como TEXTO.
2. Esquemas: `[x](javascript:alert(1))`, `[x](JaVaScRiPt:alert(1))`, `[x](  javascript:alert(1))`, `[x](data:text/html;base64,PHNjcmlwdD4=)`, `[x](vbscript:msgbox(1))`, `[x](//evil.com)`, `[x](/relativo)`, `[x](&#106;avascript:alert(1))`, `[x](http://a.com" onmouseover="alert(1))` -> sem `<a>`, ou `<a>` com `href` idêntico ao `url.href` validado.
3. Permitidos: `https://`, `http://`, `mailto:a@b.com`, `tel:+5511999999999` -> `<a rel="noopener noreferrer" target="_blank">`.
4. Ênfase aninhada e desbalanceada: `**_a_**`, `**a**b**`, `**` sem fechar, `_` sem fechar, `FORNECEDOR_NAO_RESOLVIDO` intacto.
5. Entrada enorme: 100.000 caracteres de `[`, de `[a](`, de `**`, de `_`, de `\n- ` e de `\n#` -> termina em < 200 ms e sem lançar; rótulo > 500 e URL > 2.000 caracteres -> texto puro.
6. Unicode: URL com caracteres de controle (`\t`, `\u0000`) -> recusada.

**Como `url-segura.ts` é usado hoje:** só `mascararSegredoDeUrl` (log, Sentry, `map` do nginx); nenhum chamador valida esquema de link. O precedente de allowlist de esquema é `limparHtmlDoEmail` (`allowedSchemes: ["http", "https", "mailto", "tel"]`).

**Barra do editor:** funções puras `aplicarFormato(texto, ini, fim, tipo) -> { texto, ini, fim }` testáveis sem DOM; o `<textarea>` leva `maxLength={100000}` (conta unidades UTF-16, igual a `String.length` do domínio, A6) e o contador de caracteres.

## Q6 — Lixeira e "Mostrar arquivados"

- **Quem pede o quê:** a Lixeira usa `useInativos("tudo", undefined, true)` [CITED: configuracoes/lixeira/page.tsx:81]; o interruptor da barra lateral usa `useInativos("conteineres", undefined, showArchived)` [CITED: features/shell/app-shell.tsx:322]; a Lista usa `"lista"` com id [CITED: listas/[lista]/page.tsx:218-219]; a Busca usa `"conteineres"`.
- **Regra:** `docs` entra em `conteineres` e em `tudo` (o Doc inativo é parte da árvore), e **não** em `lista` (que é só Tarefas da Lista). `ColecaoDeFatia` (`fatias-do-estado.ts:31`) ganha `"docs"`; `fatiaComoDiferenca` (web) é genérica por coleção e não muda. `semInativos` põe o id do Doc inativo em `fora` (assim a Atividade dele sai da carga normal e `filtrarOrdens(ordens, fora)` corta a ordem).
- **Lixeira (página):** novas linhas `state.docs.filter(d => d.lifecycle === "naLixeira")` com `family: "Documento"`, `href: /estrutura/documentos/{id}`, `trashedAt`, e `restoreOf.Documento = (data, memberId) => restoreDoc(data, memberId, row.id)` (importar de `@n1/dominio/operations`). Em `rotuloRestaurado` somar "Documento" à lista dos masculinos ("Espaço", "Negócio", "Contato", "Agente"). O Doc que foi à lixeira junto com a Pasta aparece como linha própria (como a Lista), e restaurar exige o pai fora da lixeira.
- **Interruptor:** na árvore, `visibleDoc`: `lifecycle !== "naLixeira"` e (`!== "arquivado"` ou `showArchived`), com o selo "arquivado" que `TreeRow` já desenha.
- **Ordens:** `recorteDe` deve tirar `corposDeDoc` de `ordens` (senão `GET /estado` leva ids de corpos que não vieram, e `estado-estrutura.test.ts:212-216`/`estado-inativos.test.ts:147` exigem coerência).

## Q7 — Rota dinâmica no Next 16 e o esqueleto

- Confirmado: o guia local diz que `params` é `Promise` e mostra a página **cliente** com `import { use } from 'react'` e `const { slug } = use(params)` [CITED: node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/dynamic-routes.md:54-61]; a Tarefa já faz exatamente isso: `export default function TarefaPage({ params }: { params: Promise<{ tarefa: string }> }) { const { tarefa } = use(params);` [CITED: apps/web/src/app/(shell)/estrutura/tarefas/[tarefa]/page.tsx]. Nova página: `app/(shell)/estrutura/documentos/[documento]/page.tsx` (`"use client"`, `params: Promise<{ documento: string }>`).
- **Esqueleto:** `formaDe(pathname)` cai em `"tabela"` por padrão [CITED: features/shell/rotas.ts:17-30]. Somar `if (/^\/estrutura\/documentos\/[^/]+/.test(pathname)) return "registro";` (mesma família da Tarefa e dos registros do CRM) e o caso em `rotas.test.ts`. `chaveDeChegada` não muda.
- **Cabeçalho da página:** o caminho vem de `containerPath(state, doc.parentType, doc.parentId)` (Espaço > Pasta); Doc que a pessoa não alcança, inexistente ou ainda não carregado: o mesmo `EmptyState` "não encontrado" das páginas de Espaço/Pasta.

## Q8 — Seed, demo, bootstrap, importador, exclusão

- **Seed/demo:** `buildSeed()` só precisa de `docs: []` e `corposDeDoc: []` (compilação e `diferenca.test.ts`). Não criar Doc de demonstração: a regra do repo é Espaço novo vazio (D-15-13) e nenhum teste de Doc precisa de seed (cada teste chama `createDoc`). `bootstrap-gestao.ts` e `semear` seguem `COLECOES`.
- **Importador do ClickUp:** não lê Docs (Deferred). **Exclusão de Espaço/Pasta/Lista:** não existe eliminação física de contêiner (só `purgeTask`); a cascata é por ciclo de vida (`trashContainer`), que agora precisa tocar os Docs.
- **Atividade `objectType`:** é `string` livre [VERIFIED: types/primitives.ts, `readonly objectType: string;` em `ActivityRecord`]; `"doc"` não precisa de união. O rótulo da Auditoria vem de `OBJECT_TYPE_LABEL`, que já tem `document: "Documento"` (Conhecimento) em `RESOURCE_TYPE_LABEL` [CITED: rotulos.ts:23-54]; somar `doc: "Documento"` em `OBJECT_TYPE_LABEL` cria **duas opções "Documento"** no filtro da Auditoria (ver Open Question 3).
- **Sucessão de Membro removido:** Doc guarda `createdBy`/`updatedByMemberId` como histórico (ActorRef/Id), como Lista e Tarefa; nada a migrar.
- **Documentação a atualizar no fim:** `packages/dominio/CONTEXT.md` (tabela "Quem pode", obrigatório pelo teste), `CONTEXT.md` da raiz (parágrafo "A partir da Fase 19"), `apps/web/CONTEXT.md`, `apps/api/src/rotas/CONTEXT.md` (rota nova), `ontologia/DECISOES-E-PENDENCIAS.md:597` (D1 "Documento colaborativo (Docs)": promovida).

## Q9 — Tamanho, desempenho e o que a operação devolve

- **Onde o teto de 100.000 é aplicado:** só no domínio (`updateDoc` recusa com mensagem clara). Os esquemas Zod do repo **não** usam `.min()/.max()` ("nenhum schema usa `.min()`, `.max()`..." [CITED: esquemas-de-argumentos.ts, cabeçalho]); o limite de transporte é o `bodyLimit` padrão do Fastify de 1 MiB (corpo > 1 MiB dá 413, provado por `entrada-hostil.test.ts` [CITED: rotas/CONTEXT.md, "Entrada hostil"]). 100.000 caracteres cabem (até ~400 KB em UTF-8). Contar com `.length` (unidades UTF-16) e pôr o mesmo número em `maxLength` do textarea (A6). Constante exportada do domínio (`LIMITE_DO_CORPO_DO_DOC`) para a tela contar com a mesma fonte.
- **Medidas desta sessão (Node 24.14, esta máquina):** `JSON.stringify` de 100 Docs de 100.000 caracteres (10,1 MB) = **11,8 ms**; `structuredClone` dos mesmos = **8,5 ms** [VERIFIED: execução local `node -e`]. É o custo extra por gravação do Espaço inteiro (a Unidade de Trabalho clona o estado guardado, e `planejarGravacao` canoniza TODOS os registros a cada gravação [CITED: repositorio.ts `planejarGravacao`; unidade-de-trabalho.ts:508]). A VM de produção é outra máquina: tratar como ordem de grandeza (A7) e medir com a linha `"gravacao medida"`.
- **Memória do cache:** o teto é por registros, não bytes (`CACHE_DO_ESPACO_MAX_REGISTROS`, 150.000); o corpo é guardado no estado e em `original` (texto canônico), ~2x o tamanho [CITED: persistencia/CONTEXT.md]. Dezenas de Docs grandes são irrelevantes frente ao teto da unidade (`MemoryMax=1536M`).
- **O que `updateDoc` devolve:** `ok(doc)` (o `Doc` com o novo `updatedAt`, sem corpo). A diferença traz `docs[id]` (pequeno) e `corposDeDoc[id]` (grande); a rota retira `corposDeDoc` da diferença antes de responder. O autor já tem o texto; a linha de base vem de `value.updatedAt`.

## Q10 — Planos, ondas e o que mantém `npm run check` verde

Acoplamentos que forçam a divisão:
- **Registro ↔ esquema Zod ↔ tabela "Quem pode":** `OPERACOES` sem esquema não compila no api; sem as 7 linhas, `quem-pode.test.ts` falha. Logo: registro (`registro.ts`, `index.ts`), esquema (`esquemas/docs.ts` + composição) e tabela entram **no mesmo plano**.
- **`DataState` ↔ literais:** acrescentar as coleções exige `seed.ts` e `id-sequence.test.ts` no mesmo plano.
- **`semInativos` zerando corpo ↔ testes de referência:** ajustar `fatias-do-estado.test.ts` no mesmo plano.

| Onda | Plano | Conteúdo | Depende de |
|---|---|---|---|
| 1 | 19-01 | tipos `Doc`/`CorpoDeDoc`, `DataState`, `TODAS`, seed, `docsOrdenados`, `effectiveLifecycleOfDoc`, `doDoc`, `visibilidadePara`, `semInativos`/`inativosDe`/`estruturaDoEstado`, `recorteDe` (ordens) + testes (domínio e o `estado-inativos` de banco) | — |
| 1 | 19-02 | `link-seguro.ts` + parser/renderer Markdown + barra (funções puras) + testes XSS/ReDoS | — (arquivos disjuntos de 01) |
| 2 | 19-03 | `operations/docs.ts` (7 operações + recusas), export de `mayBuild`/`nameTaken`/`proximaOrdem`, `descendantsOf` com `docs` e a cascata em archive/trash/restore, `registro.ts`, `index.ts`, `esquemas/docs.ts`, composição, linhas de "Quem pode" + testes | 01 |
| 2 | 19-04 | `servicos/docs/leitura.ts`, `rotas/docs.ts`, registro em `app.ts`, `resposta-recortada.ts` (retirar corpo), testes sem banco e de banco | 01 (só a leitura) |
| 3 | 19-05 | `dados/docs.ts` (corpo por id, autosave single-flight, conflito), `idsNaoConfirmados` isenta `corposDeDoc`, `diferencaDasFatias` descarta, testes | 03, 04 |
| 3 | 19-06 | árvore (linha, "+", menu da linha), diálogos de criar e mover, página do Documento, seções nas páginas de Espaço/Pasta (inclusive Subpasta), Lixeira, `formaDe`, `OBJECT_TYPE_LABEL`, testes de tela | 02, 05 |
| 4 | 19-07 | CONTEXT.md (domínio, raiz, web, rotas), ontologia D1, `19-PROVAS.md` com o roteiro humano (duas abas, conflito, F5, Lixeira) e medidas | 06 |

Após cada plano: `npm run typecheck` (raiz, os 3 workspaces) + os testes do arquivo; o gate completo (`npm run check`, 13-17 min por registro de memória) só ao fim da onda.

## Code Examples

Todos são **propostas** (código novo), não trechos existentes.

### Tipos e coleções
```ts
// types/structure.ts (proposta)
export interface Doc extends RecordBase {
  title: string;                      // 1..120, único entre irmãos do mesmo pai (fora da lixeira)
  parentType: "space" | "folder";
  parentId: Id;
  order: number;
  /** Carimbo do CORPO (A3): renomear/mover/arquivar não o mudam. */
  updatedAt: Instant;
  updatedByMemberId: Id;
}
export interface CorpoDeDoc { readonly id: Id; text: string }   // id === Doc.id
```

### `visibilidadePara` (acréscimo)
```ts
const alcancePai = new Map<string, boolean>();
const alcanca = (d: Doc): boolean => {
  const k = `${d.parentType}:${d.parentId}`;
  let v = alcancePai.get(k);
  if (v === undefined) { v = memberReachesContainer(state, memberId, d.parentType, d.parentId); alcancePai.set(k, v); }
  return v;
};
const docs = state.docs.filter((d) => alcanca(d) || !ocultos.add(d.id));
const corposDeDoc = state.corposDeDoc.filter((c) => !ocultos.has(c.id));
// ... e somar docs, corposDeDoc ao objeto devolvido (hoje `{ ...state, members, ... }`).
```
**Importante:** calcular os Docs depois de `ocultos` das Listas/Pastas e antes de filtrar `activity` (a Atividade filtra por `ocultos`).

### `semInativos` / `inativosDe` (acréscimo)
```ts
const docs = estado.docs.filter((d) => ativo(ciclo.doDoc(d.id), d.id));
return { estado: { ...estado, spaces, folders, lists, tasks, docs, corposDeDoc: [], activity }, fora };
// inativosDe: conteineres() ganha docs: estado.docs.filter((d) => ciclo.doDoc(d.id) !== "ativo")
```

### Operação com recusa por versão (esqueleto)
```ts
export function updateDoc(state: DataState, actingMemberId: Id, docId: Id,
  input: { title?: string; body?: string; baseUpdatedAt?: string }): OperationResult<Doc> {
  const doc = achar(state, actingMemberId, docId);                       // 404 uniforme se não alcança
  if (typeof doc === "string") return fail(doc);
  const recusa = mayBuild(state, actingMemberId, { type: doc.parentType, id: doc.parentId });
  if (recusa) return fail(recusa);
  if (efetivo(state, doc) !== "ativo") return fail("Documento arquivado ou na lixeira: restaure antes de editar.");
  if (input.body !== undefined) {
    if (input.body.length > LIMITE_DO_CORPO_DO_DOC) return fail("O Documento passa de 100.000 caracteres.", "corpo");
    if (input.baseUpdatedAt !== doc.updatedAt)
      return fail("Este Documento foi alterado por outra pessoa. Recarregue para continuar.", "corpo"); // sem mutar nada antes
    // upsert do corpo, doc.updatedAt = now(), doc.updatedByMemberId = actingMemberId
  }
  // title: trim, não vazio, <= 120, nameTaken entre irmãos -> Atividade "Documento renomeado"
  return ok(doc);
}
```

### Esquema Zod (molde `esquemas/estrutura.ts`)
```ts
export const DOCS = {
  createDoc: z.tuple([z.object({ title: z.string(), parentType: z.enum(["space", "folder"]), parentId: ID }).strict()]),
  updateDoc: z.tuple([ID, z.object({ title: z.string().optional(), body: z.string().optional(), baseUpdatedAt: z.string().optional() }).strict()]),
  moveDoc: z.tuple([ID, z.object({ parentType: z.enum(["space", "folder"]), parentId: ID }).strict()]),
  reorderDocs: z.tuple([PAI_DE_CONTEINER, z.array(ID)]),
  archiveDoc: z.tuple([ID]), trashDoc: z.tuple([ID]), restoreDoc: z.tuple([ID]),
} satisfies Esquemas;   // sem .min()/.max(): a regra é do domínio
```

### Rota do corpo (molde `rotas/tarefas.ts:170`)
```ts
rotas.get("/docs/:docId/corpo", { schema: { params: PARAMS_DO_DOC, querystring: SEM_QUERY } }, async (request, reply) => {
  const inicio = performance.now();
  const r = await leitura.corpo(request.membro, request.params.docId);   // 404 uniforme dentro do serviço
  if (!r.ok) return responder(reply, r);
  return responderComMedida(request, reply, "GET /docs/:docId/corpo", r.valor.corpo, r.valor.medicao, inicio);
});
// serviço: leitura.visivel.docs.find(...) ?? 404; texto = visivel.corposDeDoc.find(c => c.id === docId)?.text ?? ""
// resposta: { ok: true, revisao, doc: { id, updatedAt, updatedByMemberId }, texto }
```

### Isenção em `idsNaoConfirmados` (acréscimo)
```ts
const NAO_PENDEM = new Set(["corposDeDoc"]);   // o corpo só existe na cópia otimista; o id é o do Doc
for (const [colecao, valor] of Object.entries(data)) { if (NAO_PENDEM.has(colecao) || !Array.isArray(valor)) continue; ...
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Ler o Espaço inteiro a cada pedido | cache por revisão, estrutura sem Tarefas, corpo por recurso | Fase 18 | O corpo do Doc segue o mesmo padrão, senão desfaz a fase |
| `params` síncrono | `params: Promise<...>` + `use(params)` | Next 15/16 | Página nova precisa seguir o mesmo |

**Deprecated/outdated:** nada nesta fase.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `trashDoc`/`restoreDoc` exigem `mayBuild` (não `containerTrashRefusal`/administrar). D-19-08 cita criar, editar, mover e arquivar; a Lixeira não está dita | Q4 | Se o dono quiser "só quem administra manda à Lixeira", muda a recusa e a linha de "Quem pode" (1 linha de código) |
| A2 | `restoreDoc` também desarquiva (`arquivado` -> `ativo`) para fechar as 7 operações; sem isso não há como desarquivar | Summary, Q4 | Se o dono quiser `unarchiveDoc` explícito, é uma oitava operação (registro, esquema, tabela, menu) |
| A3 | `updatedAt`/`updatedByMemberId` carimbam só o corpo (renomear/mover/arquivar não os mudam) | Pitfall 5 | Se também mudarem com renomear, há falsos "alterado por outra pessoa"; a escolha é do planejador |
| A4 | Prefixo de id `dcm` | Pitfall 2 | Cosmético; qualquer prefixo diferente de `doc` serve |
| A5 | Rótulo `doc: "Documento"` em `OBJECT_TYPE_LABEL` | Q8 | Duas opções "Documento" na Auditoria; alternativa "Documento (Doc)" |
| A6 | O teto conta unidades UTF-16 (`String.length`), igual ao `maxLength` do textarea | Q9 | Emoji conta 2; a diferença é só de arredondamento do teto |
| A7 | Custos medidos (stringify 11,8 ms, clone 8,5 ms) valem como ordem de grandeza na VM de produção | Q9 | A VM é outra máquina; medir pelo log `"gravacao medida"` depois de publicar |
| A8 | Diálogos próprios de criar e mover (não estender `CreateContainerDialog`/`MoverConteinerDialog`) | Anti-Patterns | Só estilo; estender também funciona, com mais condicionais |
| A9 | A web nova pode encontrar uma api sem `docs` se a ordem de publicação falhar; leitura defensiva `data.docs ?? []` na árvore custa uma linha | Q10 | Sem ela, a barra lateral inteira quebraria contra uma api antiga |

## Open Questions

1. **Desarquivar Doc: `restoreDoc` cobre ou entra `unarchiveDoc`?** Sabe-se: D-19-01 lista 7 nomes e a fronteira diz "arquivar, mandar para a Lixeira e restaurar". Falta: confirmação. Recomendação: `restoreDoc` cobre os dois (A2); o menu da linha de Doc arquivado mostra "Restaurar".
2. **Quem pode mandar o Doc à Lixeira?** Recomendação: `mayBuild` (A1); o dono confirma na revisão do plano.
3. **Rótulo na Auditoria.** Recomendação: `doc: "Documento"` (honra D-19-01) e aceitar a duplicidade com `document`, ou usar "Documento (Doc)" só no filtro.
4. **Publicação.** A fase corre na branch `fase-18/lentidao-do-crm`, cuja publicação única ainda não aconteceu (memória do projeto). Ordem: api primeiro, depois web (mesma regra da Fase 18); nada de migração, então não há `publicar.sh` com `migrar` por causa desta fase.
5. **Medida em produção.** O dono mede o custo de gravação com um Doc grande (linha `"gravacao medida"`) antes de dar a fase por fechada; a tabela própria (migração 018) só entra se pesar.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| node | tudo | sim | v24.14.0 [VERIFIED: `node --version`] | — |
| npm | scripts | sim | 11.9.0 [VERIFIED: `npm --version`] | — |
| vitest | testes | sim | 5.0.1 [VERIFIED: execução nos três workspaces] | — |
| docker (cliente) | Postgres local para testes de banco | cliente presente (29.3.1); daemon não verificado | 29.3.1 [VERIFIED: `docker --version`] | os testes de banco pulam sem `DATABASE_URL` local; priorizar testes sem banco |
| psql / pg_isready | diagnóstico | sim | — | — |

**Regra de banco:** o `.env` do `apps/api` aponta para PRODUÇÃO (não ler nem imprimir). Teste de banco só contra container próprio (`crm-n1-pg-19xx`, porta `559xx`), exportando `DATABASE_URL` e `DATABASE_URL_MIGRACAO` para ele; `describeComBanco` só liga com host local [CITED: apps/api/src/testes/banco-crm.ts:1-30].
**Missing dependencies with no fallback:** nenhuma.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | vitest 5.0.1 nos três workspaces [VERIFIED: execuções nesta sessão] |
| Config file | `packages/dominio/vitest.config.mts`, `apps/api/vitest.config.mts` (setup `src/testes/ambiente-de-teste.ts`, `fileParallelism: false`), `apps/web/vitest.config.mts` |
| Quick run command | de cada workspace: `npx vitest run <arquivo>` (domínio: `npx vitest run --root packages/dominio <arquivo>`); medido: 0,5-0,9 s por arquivo |
| Full suite command | `npm run check` na raiz (typecheck, lint, tokens, contratos, testes dos 3 workspaces; 13-17 min por registro de memória) |

### Phase Requirements -> Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| D-19-01/02 | criar, nome único entre irmãos, título 1..120, prefixo `dcm`, só `space`/`folder` | unit | `npx vitest run --root packages/dominio src/operations/docs.test.ts` | Wave 0 |
| D-19-03 | `corposDeDoc` ausente em `semInativos`, `estruturaDoEstado`, `inativosDe`, diferença e `ordens` | unit | `npx vitest run --root packages/dominio src/fatias-do-estado.test.ts` | existe; estender |
| D-19-03 | api: `resposta-recortada` retira o corpo; `recorteDe` retira `ordens.corposDeDoc` | unit sem banco | `cd apps/api && npx vitest run src/rotas/resposta-recortada.test.ts` | Wave 0 |
| D-19-04 | 100.000 aceita, 100.001 recusa; sem efeito na recusa | unit | `npx vitest run --root packages/dominio src/operations/docs.test.ts` | Wave 0 |
| D-19-05 | `linkSeguro` (esquemas) e renderer (casos 1-6 de Q5), tempo < 200 ms | unit | `npx vitest run --root packages/dominio src/link-seguro.test.ts` e `cd apps/web && npx vitest run src/features/documento/markdown.test.tsx` | Wave 0 |
| D-19-06 | autosave 2 s, blur, desmontagem, single-flight, "Salvando…"/"Salvo" | web (timers falsos) | `cd apps/web && npx vitest run src/dados/docs.test.tsx` | Wave 0 |
| D-19-06 | `idsNaoConfirmados` isenta `corposDeDoc` | unit | `cd apps/web && npx vitest run src/dados/store.test.ts` | existe; estender |
| D-19-07 | recusa por `baseUpdatedAt` sem efeito (retrato igual) e frase exata | unit | `npx vitest run --root packages/dominio src/operations/docs.test.ts` | Wave 0 |
| D-19-08 | `mayBuild`: Convidado, suspenso e quem não alcança o pai recusados; Membro comum cria | unit | idem | Wave 0 |
| D-19-09 | `visibilidadePara` oculta Doc e corpo de quem não alcança o pai; ancestral exposto só pelo nome NÃO libera; ids em `ocultos`; Atividade some | unit | `npx vitest run --root packages/dominio src/derive-visibilidade.test.ts` | existe; estender |
| D-19-09 | rota do corpo: 404 idêntico para oculto e inexistente; 200 para quem alcança; suspenso 403 | rota sem banco (leitura injetada) | `cd apps/api && npx vitest run src/rotas/docs.test.ts` | Wave 0 |
| D-19-09 | idem contra o Espaço de vazamento (sete perfis) | integração (Postgres local) | `cd apps/api && DATABASE_URL=... npx vitest run src/rotas/docs-banco.test.ts` | Wave 0 (opcional) |
| D-19-10 | `reorderDocs`: grupo próprio, Subir/Descer, ids que o ator não vê ficam na vaga | unit | `npx vitest run --root packages/dominio src/operations/docs.test.ts` | Wave 0 |
| D-19-11 | cascata: trash/restore do pai levam Docs com a mesma marca; arquivar pai deixa Doc efetivamente arquivado; paridade `doDoc` x `effectiveLifecycleOfDoc` | unit | `npx vitest run --root packages/dominio src/operations/ciclo-de-vida-de-conteineres.test.ts src/fatias-do-estado.test.ts` | existem; estender |
| D-19-11 | Lixeira lista e restaura Doc; "Mostrar arquivados" mostra Doc arquivado | web | `cd apps/web && npx vitest run src/features/shell/arvore-menu.test.tsx "src/app/(shell)/configuracoes/lixeira"` | estender / Wave 0 |
| D-19-12 | menus "+" e "Criar" com Documento (Espaço, Pasta, Subpasta); linha com `title` completo; página `/estrutura/documentos/[documento]`; `formaDe` | web | `cd apps/web && npx vitest run src/features/shell/rotas.test.ts src/features/shell/arvore-menu.test.tsx src/features/shell/linha-da-arvore.test.tsx src/features/estrutura/pagina-do-espaco.test.tsx` | existem; estender |
| D-19-13 | Atividade só nos seis gestos; edição do corpo não registra | unit | `npx vitest run --root packages/dominio src/operations/docs.test.ts` | Wave 0 |
| tabela | 7 linhas de "Quem pode" | unit | `npx vitest run --root packages/dominio src/quem-pode.test.ts` | existe; só passa com as linhas |
| esquema | `ESQUEMAS` cobre `OPERACOES`; formas literais do web passam; chave extra é 400 | unit | `cd apps/api && npx vitest run src/rotas/esquemas/docs.test.ts src/rotas/esquemas-de-argumentos.test.ts` | Wave 0 / existe |

### Sampling Rate
- **Per task commit:** o(s) arquivo(s) de teste da tarefa + `npm run typecheck` (raiz).
- **Per wave merge:** `npm run test -w @n1/dominio` e, conforme a onda, `-w @n1/api` / `-w @n1/web` (sem Postgres local, os testes de banco pulam).
- **Phase gate:** `npm run check` verde antes de `/gsd-verify-work`; mais o roteiro humano em navegador autenticado (duas abas, conflito, F5, Lixeira), que a pesquisa não consegue provar.

### Wave 0 Gaps
- [ ] `packages/dominio/src/operations/docs.test.ts` — D-19-01/02/04/07/08/10/11/13
- [ ] `packages/dominio/src/link-seguro.test.ts` — esquemas de link
- [ ] `apps/api/src/rotas/esquemas/docs.test.ts` — molde `esquemas/estrutura.test.ts` (cobertura das 7 chaves, formas do web, chave extra)
- [ ] `apps/api/src/rotas/docs.test.ts` — rota com `leitura` injetada (molde `OpcoesDeTarefas`) e linhas montadas por `estadoDasLinhas`
- [ ] `apps/api/src/rotas/resposta-recortada.test.ts` — retirada do corpo
- [ ] `apps/web/src/features/documento/markdown.test.tsx` e `barra-do-editor.test.ts`
- [ ] `apps/web/src/dados/docs.test.tsx` — autosave, single-flight, conflito
- [ ] (opcional) `apps/api/src/rotas/docs-banco.test.ts` contra o Espaço de vazamento (`describeComBanco`)
- [ ] Teste de custo (sem asserção apertada): `planejarGravacao` sobre N Docs de 100.000 caracteres, só para registrar a medida em `19-PROVAS.md`

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | herdado | JWT do Supabase no hook da api; rota nova é coberta por `inventario-de-rotas.test.ts` |
| V3 Session Management | herdado | idem |
| V4 Access Control | sim | `memberReachesContainer` no domínio, `visibilidadePara` no servidor, 404 uniforme, `mayBuild` nas escritas |
| V5 Input Validation / Output Encoding | sim | Zod `.strict()` (forma) + domínio (120/100.000); renderer sem HTML bruto, `linkSeguro` com allowlist de esquema |
| V6 Cryptography | não | sem segredo novo |
| V8 Data Protection / Logging | sim | o corpo nunca vai ao log (a linha `"gravacao medida"` só tem nome da operação e números; `"leitura medida"` idem); não logar `args` |

### Known Threat Patterns for este stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| IDOR no corpo (`GET /docs/:id/corpo`) | Information Disclosure | Doc recortado por `visibilidadePara`; 404 idêntico a inexistente; Espaço e Membro só de `request.membro` |
| Vazamento por diferença, `ordens`, Atividade ou `value` | Information Disclosure | ids de Doc e de corpo em `ocultos`; `recortarDiferenca`/`filtrarOrdens`/filtro de Atividade; teste de não vazamento obrigatório (D-19-09) |
| XSS armazenado via Markdown | Tampering / Elevation | parser próprio, nada de `dangerouslySetInnerHTML`; `linkSeguro` http/https/mailto/tel e `href` = `url.href`; sem imagem remota |
| ReDoS / CPU na renderização | Denial of Service | parser linear, tetos de rótulo/URL, teste de tempo com 100.000 caracteres hostis |
| Corpo gigante / gravação frequente | Denial of Service | teto de 100.000 no domínio; `bodyLimit` 1 MiB; autosave a cada 2 s de pausa |
| Perda silenciosa por edição concorrente | Tampering | `baseUpdatedAt` obrigatório com `body`, recusa sem efeito, trava do Espaço serializa as duas |
| Escrita por Convidado ou Membro suspenso | Elevation | `mayBuild` recusa Convidado; hook da api recusa suspenso (403) |
| Segredo ou dado pessoal no corpo | Information Disclosure | o corpo é texto da equipe sob acesso do pai; sem link público na v1 |

## Project Constraints (from CLAUDE.md)

- Camadas: `packages/dominio` não depende de ninguém; `apps/web` e `apps/api` dependem só do domínio e nunca um do outro. A mudança nasce no domínio e desce [CITED: CONTEXT.md raiz].
- Next 16 tem mudanças que quebram o que se conhece: ler `node_modules/next/dist/docs/` antes de mexer em rotas (feito para `params`) [CITED: apps/web/AGENTS.md].
- Cor só sai de `src/estilos/tokens.css`; `npm run verificar:tokens` falha com hex em componente [CITED: apps/web/CONTEXT.md, "Regras de estilo"].
- Toda operação nova: registro em `OPERACOES`, `instrumentar` no barril, esquema Zod, linha em "Quem pode".
- Nunca ler/imprimir `apps/api/.env`; teste de banco só em Postgres local (`describeComBanco`).
- Textos de tela em pt-BR; identificadores em inglês conforme o domínio; sem emoji.
- A guarda `leitores-de-tarefas.test.ts` impede tela que supõe o Espaço inteiro na memória: o hook do corpo é novo e não lê `state.tasks`.

## Sources

### Primary (HIGH confidence — lidos nesta sessão)
- `packages/dominio/src/fatias-do-estado.ts`, `ciclo-de-vida.ts`, `derive-visibilidade.ts`, `derive.ts`, `colecoes.ts`, `state.ts`, `diferenca.ts`, `url-segura.ts`, `rotulos.ts`, `operations/structure.ts`, `activity.ts`, `registro.ts`, `index.ts`, `ia/conhecimento.ts`
- `apps/api/src/rotas/estado.ts`, `operacoes.ts`, `tarefas.ts`, `resposta-recortada.ts`, `leitura-medida.ts`, `esquemas-de-argumentos.ts`, `esquemas/estrutura.ts`, `persistencia/leitura-do-espaco.ts`, `repositorio.ts`, `servicos/tarefas/leitura.ts`, `persistencia/CONTEXT.md`, `rotas/CONTEXT.md`
- `apps/web/src/dados/store.ts`, `fatias.ts`, `inativos.ts`, `tarefas/contagens.ts`, `operacoes-que-esperam.ts`, `features/shell/app-shell.tsx`, `linha-da-arvore.tsx`, `rotas.ts`, `features/tarefa/timeline.tsx`, `estilos/tipografia.css`, `app/(shell)/estrutura/*`, `configuracoes/lixeira/page.tsx`
- Testes lidos: `quem-pode`, `fatias-do-estado`, `estado-inativos`, `estado-estrutura`, `estado`, `escritores-de-registros`, `inventario-de-rotas`, `leitores-de-tarefas`, `operacoes-instrumentadas`, `operacoes-que-esperam`, `diferenca`, `seed-sem-crm-antigo`, `id-sequence`
- `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/{page,dynamic-routes}.md`
- Medidas locais (`node -e`): regex de link quadrática, `JSON.stringify` e `structuredClone` de 10 MB

### Secondary (MEDIUM confidence)
- Nenhuma fonte externa foi necessária (sem biblioteca nova).

### Tertiary (LOW confidence)
- Nenhuma.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - sem dependência nova, versões lidas dos `package.json`
- Architecture: HIGH - cada ponto de extensão foi lido; os moldes têm teste
- Pitfalls: HIGH - os dez foram verificados no código ou medidos; A1-A3 são decisões de semântica ainda sem confirmação do dono

**Research date:** 2026-11-27
**Valid until:** 2026-12-11 (o código se move rápido: re-grepar as âncoras na execução; a tarefa `261127-pd7` altera `members.ts`, `operations/index.ts`, `operations/registro.ts` e `esquemas/membros.ts` antes)
