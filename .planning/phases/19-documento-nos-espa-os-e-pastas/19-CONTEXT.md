# Phase 19: Documento nos Espaços e Pastas - Context

**Gathered:** 2026-11-27
**Status:** Ready for planning

<domain>
## Phase Boundary

A equipe cria, escreve e guarda um **Documento** (uma página de texto da equipe, como o Doc do ClickUp) dentro de um Espaço ou de uma Pasta, e o abre pela barra lateral. É o bug 1 do relato do time de 2026-11-23: o CRM não tem onde guardar Docs, e a Pasta "00 - Documentos" importada do ClickUp está vazia. A Mary respondeu "pode criar da forma que achar melhor, um docs e tal", então o desenho abaixo foi escolhido pelo assistente com as opções recomendadas (modo `--auto`) e o dono pode trocar qualquer uma antes de o plano rodar.

**Entra:** criar, abrir, escrever, renomear, mover, ordenar, arquivar, mandar para a Lixeira e restaurar um Documento; menu "Criar" do Espaço e da Pasta (barra lateral e páginas); acesso herdado do Espaço ou da Pasta onde o Documento mora.

**Fica fora (ver Deferred):** ligar o Documento a Tarefas, link público, editor visual (WYSIWYG), edição simultânea em tempo real, histórico de versões, comentários, importar os 7 Docs do ClickUp, e o "Documento" de IA → Conhecimento (outra coisa: texto que alimenta o robô).

</domain>

<decisions>
## Implementation Decisions

### O que o Documento é
- **D-19-01:** A entidade se chama **`Doc`** no domínio (coleção `docs`, `objectType: "doc"`, operações `createDoc`, `updateDoc`, `moveDoc`, `reorderDocs`, `archiveDoc`, `trashDoc`, `restoreDoc`), e **"Documento"** na tela. Os nomes `Documento`, `documents` e `document` ficam proibidos: já são do Documento de Conhecimento (`KnowledgeDocument`, coleção `documents`). O `Doc` é folha, como a Lista: **não** estende `TipoDeConteiner`, para não espalhar mudança por `ROTULO`, `findContainer` e `siblingsOf`. — **Reversibility:** costly — o nome passa por tipos, operações, rotas, esquemas Zod e telas.
- **D-19-02:** Campos do `Doc`: `title` (até 120 caracteres, não vazio), `parentType` (`space` ou `folder`), `parentId`, `order`, `updatedAt`, `updatedByMemberId` e o `RecordBase` (com o `lifecycle` de sempre). O nome não pode repetir entre irmãos do mesmo tipo, nos moldes de `nameTaken`.

### Onde o texto mora
- **D-19-03:** **Metadados e corpo ficam em duas coleções de `plataforma.registros`, sem migração:** `docs` (id, título, pai, ordem, ciclo de vida, `updatedAt`) e `corposDeDoc` (o texto, mesmo id). `estruturaDoEstado`, `semInativos` e `inativosDe` zeram `corposDeDoc`, então **o corpo nunca viaja em `GET /estado` nem em `GET /estado/estrutura`** (desfazeria a Fase 18). O corpo é lido por uma rota própria por id, no molde de `GET /listas/:listId/tarefas`, lendo do mesmo cache por revisão. Tabela própria com migração `018` só entra se a medida real mostrar que o salvamento pesa; fica como Deferred. — **Reversibility:** costly — passar para tabela própria é migração e dois armazéns (`executarGestoMisto`).
- **D-19-04:** O corpo é limitado a **100.000 caracteres**, para proteger o cache e o diff de gravação. Acima disso a operação recusa com mensagem clara.

### Editor
- **D-19-05:** **Editor de fonte em Markdown, sem dependência nova:** o corpo é uma `string` Markdown, editada num `<textarea>` com uma barra de botões (título, negrito, itálico, lista, lista numerada, link) que insere a sintaxe, e a leitura é um renderer próprio, em React e sem HTML bruto, que estende o `Rico`/`partesDoTextoRico` de `features/tarefa/timeline.tsx` com `#`, `-`, `1.` e `[texto](url)`. Os estilos já existem em `.rico` (`estilos/tipografia.css`). Todo link passa pelo validador `url-segura.ts` do domínio (recusa `javascript:` e afins). O editor visual (Tiptap ou Lexical) é Deferred e é decisão do dono, porque exige dependência nova. — **Reversibility:** reversible — o corpo é Markdown guardado como texto, e trocar o editor não muda os dados.

### Quando salva
- **D-19-06:** O texto **não grava a cada tecla**: grava **2 s depois de a pessoa parar de digitar** e ao sair do campo ou da página, com o estado "Salvando…" / "Salvo" visível. Cada gravação passa por `POST /operacoes/updateDoc`, que hoje trava a linha do Espaço e sobe a revisão, então a pausa longa é o que mantém o cache útil.
- **D-19-07:** **Duas pessoas editando o mesmo Documento:** vale a última gravação, mas a operação leva a `updatedAt` que a tela viu (`baseUpdatedAt`) e **recusa se ele mudou** ("Este Documento foi alterado por outra pessoa. Recarregue para continuar."), em vez de sobrescrever em silêncio. Molde da recusa por versão desatualizada: `conferencia-desatualizada-recusada.test.ts`. Sem edição simultânea em tempo real.

### Quem vê e quem edita
- **D-19-08:** **O acesso é herdado do pai**, sem grant nem `isPrivate` próprios na v1: quem alcança o Espaço ou a Pasta (`memberReachesContainer`) lê o Documento, e quem pode construir ali (`mayBuild`) cria, edita, move e arquiva. "Compartilhar" na v1 é isso: as pessoas que já têm acesso ao lugar. Link público e acesso por Documento são Deferred.
- **D-19-09:** **O servidor recorta o que a pessoa não alcança:** `visibilidadePara` filtra `docs` por `memberReachesContainer(pai)` (não por `alcancados`, que inclui ancestrais expostos só pelo nome, RN-ESP-15) e soma os ids em `ocultos`; `recortarDiferenca` e `filtrarOrdens` os usam. A rota do corpo recusa quem não alcança o pai com a mesma resposta de "não existe". Teste de não vazamento é obrigatório.

### Ordem, ciclo de vida e Lixeira
- **D-19-10:** **Ordem:** o Doc é um **terceiro grupo de `order`** (`proximaOrdem` = máximo + 1). A árvore desenha Pastas, depois Listas, depois Documentos, dentro do mesmo pai. Ordem unificada entre os três tipos é Deferred, porque mexe em `reorderContainers`. Subir e Descer valem; arrastar na árvore fica fora da v1.
- **D-19-11:** **Arquivar, Lixeira e restaurar** seguem o `lifecycle` de Pasta e Lista, e **o Doc entra na cascata do pai**: `descendantsOf` passa a devolver `docs`, o ciclo de vida efetivo vem do pai (`ciclo-de-vida.ts`), e `cicloDeVidaIndexado`, `semInativos` e `inativosDe` o conhecem. O Documento aparece na página de Lixeira (`configuracoes/lixeira`) e no interruptor "Mostrar arquivados".

### Onde aparece na tela
- **D-19-12:** O menu "+" do Espaço e o da Pasta na barra lateral, e o menu "Criar" das páginas de Espaço e de Pasta, ganham o item **"Documento"**. O diálogo de criação é mínimo: só o título. A seção "Documentos" da página do Espaço e da Pasta lista os Documentos com a mesma régua de seção das Listas. A linha na árvore tem ícone próprio e o menu da linha oferece Renomear, Mover, Subir, Descer, Arquivar e Lixeira. A página do Documento é `/estrutura/documentos/[documento]`, com título editável e o corpo. Todas as linhas e o título levam o nome completo em `title`, como a barra lateral já faz.
- **D-19-13:** Registrar na Atividade só "Documento criado, renomeado, movido, arquivado, enviado à Lixeira e restaurado". **A edição do corpo não gera Atividade** (cada salvamento encheria a linha do tempo); fica `updatedAt` e `updatedByMemberId`.

### Claude's Discretion
- O desenho do diálogo, o ícone, a ordem dos botões da barra do editor e o texto das mensagens de erro.
- O nome exato da rota de leitura do corpo (sugestão: `GET /docs/:docId/corpo`) e o formato do hook web de leitura por Documento, que seguem o molde de `apps/web/src/dados/fatias.ts` e `dados/tarefas/`.
- Se o `Doc` ganha `icon` opcional agora ou depois.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Camadas e regras
- `CONTEXT.md` (raiz) — mapa das camadas e a regra de dependência: a mudança nasce no domínio e desce; `web` nunca depende de `api`.
- `apps/web/CONTEXT.md` e `apps/api/src/persistencia/CONTEXT.md` — estado fatiado da Fase 18, guarda `leitores-de-tarefas.test.ts`, `executar()` e o cache por revisão.
- `apps/web/AGENTS.md` — o Next.js desta versão tem mudanças que quebram o que se conhece; ler o guia em `node_modules/next/dist/docs/` antes de mexer em rotas.

### Modelo da Estrutura de Trabalho
- `packages/dominio/src/types/structure.ts` — `StructuralContainerBase` (:193), `Space` (:218), `Folder` (:253), `List` (:266), `PaiDeConteiner` (:247).
- `packages/dominio/src/types/primitives.ts` — `RecordBase` (:64) e `Lifecycle` (:55).
- `packages/dominio/src/operations/structure.ts` — `createFolder` (:190), `createList` (:307), `updateContainer` (:627), `moveContainer` (:1030), `reorderContainers` (:1133), `archiveContainer` (:1187), `trashContainer` (:1240), `restoreContainer` (:1294), `descendantsOf` (:581), auxiliares `mayBuild` (:25), `nameTaken` (:39), `proximaOrdem` (:50).
- `packages/dominio/src/operations/registro.ts` (`OPERACOES`, :365 e :505-513) e `operations/index.ts` (`instrumentar`, :214-222) — onde uma operação nova se registra.
- `packages/dominio/src/derive.ts` — `memberReachesContainer` (:1186), `containerAdminRefusal` (:1283), `irmaosOrdenados` (:116). `packages/dominio/src/derive-visibilidade.ts` (:110-224, `recortarDiferenca` :311) e `packages/dominio/src/ciclo-de-vida.ts`.
- `packages/dominio/src/fatias-do-estado.ts` — `estruturaDoEstado` (:151), `semInativos` (:49), `inativosDe` (:69).
- `packages/dominio/src/state.ts` (:96) e `packages/dominio/src/colecoes.ts` (:19, `TODAS`) — uma coleção nova não compila sem a chave; `apps/api/src/persistencia/repositorio.ts` (:123, :220) itera `COLECOES`.
- `ontologia/DECISOES-E-PENDENCIAS.md:597` — D1 "Documento colaborativo (Docs)": a entidade futura prevista, "distinta de Documento de Conhecimento". Esta fase a promove; **atualizar essa linha** no fim.

### O que já existe e não pode colidir
- `packages/dominio/src/types/ai.ts` (:567, :583) e `packages/dominio/src/operations/ia/conhecimento.ts` — `KnowledgeDocument` e suas operações.
- `packages/dominio/src/url-segura.ts` — validador de link.

### Tela e rotas
- `apps/web/src/features/shell/app-shell.tsx` — `StructureTree` (:574), `TreeSpace` (:767), `TreeFolder` (:877), `TreeList` (:972), menus "+" (:805-812, :929-943); `features/shell/linha-da-arvore.tsx`; `features/shell/rotas.ts`.
- `apps/web/src/features/estrutura/create-container-dialog.tsx` (:40, :57-70) — `ContainerKind` e o parâmetro `?criar=`.
- `apps/web/src/app/(shell)/estrutura/espacos/[espaco]/page.tsx`, `.../pastas/[pasta]/page.tsx` e `.../listas/[lista]/page.tsx` — páginas e padrão de rota; `app/(shell)/configuracoes/lixeira/page.tsx` (:96-130).
- `apps/web/src/features/tarefa/timeline.tsx` (`Rico`, `partesDoTextoRico`) e `apps/web/src/estilos/tipografia.css` (`.rico`).

### Servidor
- `apps/api/src/rotas/tarefas.ts` (:170) e `apps/api/src/servicos/tarefas/leitura.ts` (:108-132) — molde da leitura por recurso sobre o cache por revisão.
- `apps/api/src/rotas/esquemas/estrutura.ts` (:103) — todo `OPERACOES` precisa de esquema Zod.
- Testes-molde: `packages/dominio/src/operations/mover-conteiner.test.ts`, `ciclo-de-vida-de-conteineres.test.ts`, `derive-visibilidade.test.ts`, `apps/api/src/rotas/esquemas/estrutura.test.ts`, `apps/web/src/features/shell/arvore-menu.test.tsx`, `linha-da-arvore.test.tsx`, `features/estrutura/pagina-do-espaco.test.tsx`.

### Origem do pedido
- Relato do time de 2026-11-23 (bug 1, "Não dá para criar Documento") e a resposta da Mary de 2026-11-27, guardados em `.planning/ROADMAP.md` (Phase 19) e `.planning/STATE.md` (Roadmap Evolution).

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `nameTaken`, `mayBuild`, `proximaOrdem` (`operations/structure.ts`): copiar o padrão para o `Doc`.
- `memberReachesContainer` (`derive.ts:1186`): o acesso do `Doc` é o do pai.
- `Rico`/`partesDoTextoRico` e `.rico`: leitura de texto formatado sem HTML bruto.
- `ReguaDeSecao` das páginas de Pasta: a seção "Documentos" repete.
- `useMenuDeOrdem` e `useMenuDeMover` (`app-shell.tsx`): Subir, Descer e Mover da linha do Documento.
- Barra lateral com `title` completo em cada linha (quick `261127-kc0`): a linha do Documento já nasce com ele.

### Established Patterns
- Estrutura em `plataforma.registros` via `executar()` (sem migração), com o cache do Espaço por revisão e a gravação em 2 idas (Fase 18). Corpo grande não pode ir na estrutura (por isso `corposDeDoc`).
- Toda coleção nova entra em `state.ts`, `colecoes.ts` (`TODAS`), `visibilidadePara`, `semInativos`/`inativosDe` e `descendantsOf`. Esquecer um deles deixa o Documento visível a quem não deveria.
- Toda operação nova precisa de esquema Zod em `apps/api/src/rotas/esquemas/`, registro em `OPERACOES` e `instrumentar`.

### Integration Points
- A árvore (`StructureTree`) e as duas páginas (Espaço e Pasta), a Lixeira e o interruptor "Mostrar arquivados".
- A guarda `apps/web/src/dados/leitores-de-tarefas.test.ts` e o `DataState` fatiado: o hook de leitura do corpo é novo e não pode supor o Espaço inteiro na memória.
- O `GET /estado` ainda existe no modo inteiro (rotas públicas, api antiga): `docs` viaja nele (metadados), `corposDeDoc` não.

</code_context>

<specifics>
## Specific Ideas

- "Como o Doc do ClickUp": criar dentro de um Espaço ou Pasta, escrever e voltar depois. A Mary não pediu mais detalhe e deixou livre.
- A Pasta "00 - Documentos" importada do ClickUp continua vazia: a equipe recria os 7 Docs no CRM (tinham uma página só, sem conteúdo).

</specifics>

<deferred>
## Deferred Ideas

- **Ligar o Documento a Tarefas** (o relato cita "ligar a Tarefas, como no ClickUp"): capacidade nova, fase própria.
- **Editor visual (WYSIWYG)** com Tiptap ou Lexical, e menção `@Nome` no corpo: exige dependência nova e decisão do dono.
- **Tabela própria `plataforma.documentos_de_trabalho` (migração 018)** se o salvamento por `POST /operacoes` pesar na medida real.
- **Importar os Docs do ClickUp:** o exportador (`apps/api/src/importacao/clickup/exportar.ts`) não lê Docs; a API de Docs do ClickUp teria de ser lida em separado.
- **Link público do Documento, acesso por Documento (`isPrivate`/grant próprio), histórico de versões, comentários e edição simultânea em tempo real.**
- **Ordem unificada** de Pasta, Lista e Documento no mesmo pai, e **arrastar o Documento** na árvore (`arrastar-na-arvore.ts`).

### Reviewed Todos (not folded)
Nenhum — `todo.match-phase 19` não encontrou correspondências.

</deferred>

---

*Phase: 19-Documento nos Espaços e Pastas*
*Context gathered: 2026-11-27*
