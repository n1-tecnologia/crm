# Phase 19: Documento nos Espaços e Pastas - Pattern Map

**Mapped:** 2026-11-27
**Files analyzed:** 34 (14 novos, 20 modificados)
**Analogs found:** 34 / 34 (o parser Markdown e o hook de autosave têm só analogo parcial)

Todos os analogos citados são arquivos rastreados pelo git (verificado: `timeline.tsx`, `url-segura.ts`, `contagens.ts`). Linhas são do momento do mapeamento (2026-11-27); **re-grepar a âncora antes de editar** (a tarefa `261127-pd7` e a `261127-kc0` mexeram em `members.ts`, `registro.ts`, `index.ts`, `esquemas/membros.ts`, `linha-da-arvore.tsx`, `app-shell.tsx`).

## File Classification

| Arquivo novo/modificado | Role | Data Flow | Analogo mais próximo | Qualidade |
|---|---|---|---|---|
| `packages/dominio/src/types/structure.ts` (+`Doc`, `CorpoDeDoc`) | model | CRUD | `List` no mesmo arquivo (:266) | exact |
| `packages/dominio/src/state.ts`, `colecoes.ts`, `seed.ts`, `operations/id-sequence.test.ts` | config/model | CRUD | linhas de `lists`/`comunidades` | exact |
| `packages/dominio/src/derive.ts` (+`docsOrdenados`, `effectiveLifecycleOfDoc`) | utility | transform | `irmaosOrdenados` (:116), `effectiveLifecycleOfContainer` | role-match |
| `packages/dominio/src/ciclo-de-vida.ts` (+`doDoc`) | utility | transform | `daLista` em `cicloDeVidaIndexado` (:39) | exact |
| `packages/dominio/src/derive-visibilidade.ts` | middleware (recorte) | transform | filtro de `lists`/`alcanceDaLista` no mesmo arquivo | exact |
| `packages/dominio/src/fatias-do-estado.ts` | utility | transform | `semInativos` (:49), `inativosDe` (:69) | exact |
| `packages/dominio/src/link-seguro.ts` (novo) | utility | transform | `limparHtmlDoEmail` allowlist (`apps/api/.../email/html.ts:14`); NÃO `url-segura.ts` | partial |
| `packages/dominio/src/operations/docs.ts` (novo) | service | CRUD | `operations/structure.ts` (`createList`, `reorderContainers`, `archive/trash/restoreContainer`) | exact |
| `packages/dominio/src/operations/structure.ts` (exportar helpers, `descendantsOf` com docs) | service | CRUD | ele mesmo | exact |
| `packages/dominio/src/operations/index.ts`, `registro.ts` | config | request-response | commit `d092e1c` (`renomearMembro`) | exact |
| `packages/dominio/CONTEXT.md` (7 linhas "Quem pode") | config | - | commit `d092e1c` | exact |
| `packages/dominio/src/operations/docs.test.ts` + testes de cascata/visibilidade/fatias | test | CRUD | `renomear-membro.test.ts`, `mover-conteiner.test.ts`, `ciclo-de-vida-de-conteineres.test.ts`, `conferencia-desatualizada-recusada.test.ts` | exact |
| `apps/api/src/rotas/esquemas/docs.ts` (novo) + composição em `esquemas-de-argumentos.ts` | config | request-response | `esquemas/estrutura.ts` (:103), `esquemas/membros.ts` | exact |
| `apps/api/src/servicos/docs/leitura.ts` (novo) | service | request-response | `servicos/tarefas/leitura.ts` (`daLista`/`tarefa`) | exact |
| `apps/api/src/rotas/docs.ts` (novo) + registro em `app.ts` (:277) | controller | request-response | `rotas/tarefas.ts` (:170-185) | exact |
| `apps/api/src/rotas/resposta-recortada.ts` | middleware | transform | ele mesmo | exact |
| `apps/api/src/persistencia/leitura-do-espaco.ts` (`recorteDe`: tirar `corposDeDoc` das ordens) | utility | transform | ele mesmo | role-match |
| testes de banco `estado-inativos.test.ts`, `estado-estrutura.test.ts` | test | request-response | eles mesmos | exact |
| `apps/web/src/dados/docs.ts` (novo): `useCorpoDoDoc`, `useAutosaveDoDoc` | hook/service | request-response + debounce | `dados/tarefas/contagens.ts` (SWR + `chamarCrm`), `dados/inativos.ts` | partial |
| `apps/web/src/dados/store.ts` (`idsNaoConfirmados`) e `dados/fatias.ts` (`diferencaDasFatias`) | store | transform | eles mesmos | exact |
| `apps/web/src/features/documento/markdown.ts(x)`, `barra-do-editor.ts`, `editor.tsx` (novos) | component/utility | transform | `partesDoTextoRico` + `Rico` em `features/tarefa/timeline.tsx` (:60-100) | role-match |
| `apps/web/src/features/shell/app-shell.tsx` (TreeDoc, "+", menus, `visibleDoc`) | component | request-response | `TreeList` (:972), `useMenuDeOrdem` (:725), `useMenuDeMover` (:748) | exact |
| `apps/web/src/features/shell/linha-da-arvore.tsx`, `rotas.ts` (`formaDe`) | component | - | commit `27407ee` (`title`) | exact |
| `apps/web/src/features/estrutura/criar-documento-dialog.tsx`, `mover-documento-dialog.tsx` (novos) | component | request-response | `create-container-dialog.tsx` (:40-70), `mover-conteiner-dialog.tsx` | role-match |
| `apps/web/src/app/(shell)/estrutura/documentos/[documento]/page.tsx` (novo) | route/page | request-response | `estrutura/tarefas/[tarefa]/page.tsx` | exact |
| `espacos/[espaco]/page.tsx`, `pastas/[pasta]/page.tsx` (seção Documentos) | component | CRUD | seção "Listas" `ReguaDeSecao` (espaço :139) | exact |
| `configuracoes/lixeira/page.tsx` | component | CRUD | linhas `state.lists` (:117-127) e `restoreOf` (:239-247) | exact |
| `apps/web/src/features/shell/*.test.tsx` | test | - | `arvore-menu.test.tsx`, `linha-da-arvore.test.tsx`, `rotas.test.ts`, `membro-renomear.test.tsx` | exact |

## Pattern Assignments

### `packages/dominio/src/operations/docs.ts` (service, CRUD)

**Analogo:** `packages/dominio/src/operations/structure.ts` (helpers privados :25-52 que viram `export`), `createList` (:307).

**Helpers a exportar (3 `export`, sem mover código)** (structure.ts:25-52):
```ts
function mayBuild(state: DataState, actingMemberId: Id, parent?: { readonly type: "space" | "folder"; readonly id: Id }): string | undefined {
  const member = state.members.find((m) => m.id === actingMemberId);
  if (!member || member.state !== "ativo") return "Só um Membro ativo cria contêiner.";
  const base = state.roles.find((r) => r.id === member.roleId)?.base;
  if (base === "convidado") { return "Um Convidado não cria contêiner: ..."; }
  if (parent && !memberReachesContainer(state, actingMemberId, parent.type, parent.id)) { return "Você não alcança este contêiner: ..."; }
  return undefined;
}
function nameTaken(existing: ReadonlyArray<{ name: string; lifecycle: string }>, name: string): boolean {
  const norm = (value: string) => value.trim().toLocaleLowerCase("pt-BR");
  return existing.some((item) => item.lifecycle !== "naLixeira" && norm(item.name) === norm(name));
}
function proximaOrdem(irmaos: ReadonlyArray<{ readonly order: number }>): number {
  return irmaos.length === 0 ? 0 : Math.max(...irmaos.map((c) => c.order)) + 1;
}
```
Atencao: `nameTaken` lê `.name`, e o `Doc` tem `title`. Chamar com `docs.map((d) => ({ name: d.title, lifecycle: d.lifecycle }))`, ou escrever `tituloEmUso` local de 3 linhas. Não renomear o campo.

**Core de criação** (createList :316-375): `mayBuild` -> nome vazio -> pai existe e ativo -> `siblings = state.docs.filter(parentType/parentId)` -> `nameTaken` -> objeto com `id: nextId("dcm")` (NÃO `doc`: já é do `KnowledgeDocument`, `operations/ia/conhecimento.ts:479`), `workspaceId: state.workspace.id`, `createdBy: memberActor(actingMemberId)`, `createdAt: now()`, `lifecycle: "ativo"`, `order: proximaOrdem(siblings)`. Depois `state.docs.push`, `state.corposDeDoc.push({ id, text: "" })`, `recordActivity(...)`, `return ok(doc)`.

**Atividade** (analogo fresco, `renomearMembro` em members.ts, commit `4519005`):
```ts
recordActivity(state, {
  actor: memberActor(actingMemberId),
  action: "Nome alterado",
  objectType: "member",
  objectId: membro.id,
  objectName: nome,
  before: antes,
  after: nome,
});
```
Para o Doc: `objectType: "doc"`, ações "Documento criado/renomeado/movido/arquivado/enviado à Lixeira/restaurado". `updateDoc` com `body` NÃO chama `recordActivity` (D-19-13).

**Recusa por versão (primeira do tipo; forma de `conferencia-desatualizada-recusada.test.ts`):** conferir `baseUpdatedAt !== doc.updatedAt` ANTES de qualquer mutação e devolver `fail("Este Documento foi alterado por outra pessoa. Recarregue para continuar.", "corpo")`; teste compara retrato do estado antes/depois (sem efeito). Esqueleto completo em 19-RESEARCH.md, "Operação com recusa por versão".

**Reordenar:** espelhar `recusaDeReordenar` (structure.ts:1096) e `reorderContainers` (:1133): exportar `recusaDeReordenarDocs(state, ator, pai)`, usada pela tela para desligar Subir/Descer.

**Mover:** molde `recusarMover` (structure.ts:735), sem regras de Subpasta/estrutura fixa; destino alcançado e ativo, nome único no destino, "Já está aqui.".

**Arquivar/Lixeira/Restaurar:** molde `archiveContainer` (:1187), `trashContainer` (:1240), `restoreContainer` (:1294). `descendantsOf` (:581, privado) passa a devolver também `docs`, de modo que trash/restore de Espaço/Pasta/Lista (Lista nao tem Doc, só Espaço e Pasta) leve os Docs com a mesma marca `trashedAt`. `restoreDoc` também desarquiva (Assumption A2).

---

### `packages/dominio/src/operations/index.ts` + `registro.ts` + tabela "Quem pode" (config)

**Analogo (mais fresco): commit `d092e1c` (`renomearMembro`).** Três lugares + a tabela, no MESMO plano:

`index.ts` (barril instrumentado):
```ts
// members.ts
export const alterarPapelDoMembro = instrumentar("alterarPapelDoMembro");
export const renomearMembro = instrumentar("renomearMembro");
```
`registro.ts` (import por módulo + chave em `OPERACOES`):
```ts
import { alterarEmailDoConvite, ..., renomearMembro, transferWorkspaceOwnership } from "./members";
...
export const OPERACOES = {
  // members.ts
  alterarEmailDoConvite,
  alterarPapelDoMembro,
  renomearMembro,
```
Para docs: `import { createDoc, updateDoc, moveDoc, reorderDocs, archiveDoc, trashDoc, restoreDoc } from "./docs";` + bloco `// docs.ts` com as sete chaves + sete `instrumentar(...)`. Toda operação precisa de assinatura `(state, actingMemberId, ...)` (`registro.test.ts` exige `length >= 2`).

`packages/dominio/CONTEXT.md`, seção "Quem pode (1.2.4)": uma linha por operação, formato exato (o `quem-pode.test.ts` confere a coluna Arquivo contra o import de `registro.ts`):
```
| `renomearMembro` | `operations/members.ts` | `recusaDeGovernanca` (Administrador ou Proprietário ativo) | muda só o `displayName` ... |
```
-> `| \`createDoc\` | \`operations/docs.ts\` | \`mayBuild\` (pai) | ... |` x7.

---

### `apps/api/src/rotas/esquemas/docs.ts` + composição (config, request-response)

**Analogo:** `apps/api/src/rotas/esquemas/estrutura.ts:95-117` e `esquemas/membros.ts` (commit `d092e1c`).
```ts
const PAI_DE_CONTEINER = z.object({ type: z.enum(["space", "folder"]), id: ID }).strict();
export const ESTRUTURA = {
  createSpace: z.tuple([CREATE_SPACE_INPUT]),
  reorderContainers: z.tuple([CONTAINER_TYPE, PAI_DE_CONTEINER.nullable(), z.array(ID)]),
  archiveContainer: z.tuple([CONTAINER_TYPE, ID]),
  ...
} satisfies Esquemas;
```
Molde de limite de transporte do `renomearMembro` (comentário obrigatório de por que o teto é só de transporte):
```ts
// 200 é teto de transporte ...; o teto de verdade (80) e o "não vazio" são regra do domínio.
renomearMembro: z.tuple([z.object({ memberId: ID, nome: z.string().max(200) }).strict()]),
```
Para `updateDoc`, NÃO pôr `.max()` no `body` (os esquemas do repo não usam; 1 MiB do Fastify é o teto; a regra de 100.000 é do domínio). Esquema novo `export const DOCS = {...} satisfies Esquemas` e somar `...DOCS` em `esquemas-de-argumentos.ts` (portão `satisfies EsquemasCompletos`: sem isso o `typecheck` do api quebra no instante do registro). Teste: estender `esquemas/estrutura.test.ts`/`membros.test.ts` (ver diff do commit `d092e1c`).

---

### `apps/api/src/servicos/docs/leitura.ts` e `apps/api/src/rotas/docs.ts` (service + controller, request-response)

**Analogo:** `servicos/tarefas/leitura.ts` (`daLista`, :108-132 região) e `rotas/tarefas.ts`.

Imports e esquemas da rota (rotas/tarefas.ts:29-42):
```ts
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { responder } from "./crm/comum";
import { responderComMedida } from "./leitura-medida";
const PARAMS_DA_TAREFA = z.object({ taskId: z.string().min(1).max(64) }).strict();
const SEM_QUERY = z.object({}).strict();
```
Estrutura da rota, com leitura injetável "SÓ PARA TESTE" (tarefas.ts:84-93, 170-177):
```ts
export interface OpcoesDeTarefas { /** SÓ PARA TESTE: ... */ readonly leitura?: LeituraDeTarefas; }
export async function rotasDeTarefas(app: FastifyInstance, opcoes: OpcoesDeTarefas = {}): Promise<void> {
  const rotas = app.withTypeProvider<ZodTypeProvider>();
  const leitura = opcoes.leitura ?? criarLeituraDeTarefas();
  rotas.get("/listas/:listId/tarefas", { schema: { params: PARAMS_DA_LISTA, querystring: SEM_QUERY } }, async (request, reply) => {
    const inicio = performance.now();
    const resultado = await leitura.daLista(request.membro, request.params.listId);
    if (!resultado.ok) return responder(reply, resultado);
    return responderComMedida(request, reply, "GET /listas/:listId/tarefas", resultado.valor.corpo, resultado.valor.medicao, inicio);
  });
```
Serviço, o 404 uniforme (leitura.ts):
```ts
const leitura = await ler(membro);
if (!leitura.visivel.lists.some((l) => l.id === listId)) return recusa(404, "Lista não encontrada.", { codigo: "NAO_ENCONTRADO" });
return sucesso({ corpo: { ok: true, revisao: leitura.revisao, ... }, medicao: leitura.medicao });
```
Para o Doc: ler de `leitura.visivel` (com inativos, para abrir Doc arquivado), `visivel.docs.find(...)`; ausente OU oculto -> o MESMO `recusa(404, "Documento não encontrado.", { codigo: "NAO_ENCONTRADO" })`; senão `{ ok: true, revisao, doc: { id, updatedAt, updatedByMemberId }, texto: visivel.corposDeDoc.find(c => c.id === docId)?.text ?? "" }`. Registrar em `app.ts` junto de `app.register(rotasDeTarefas, opcoes.tarefas ?? {})` (:277), DEPOIS do hook de autenticação (o `inventario-de-rotas.test.ts` cobre a rota sem edição). Teste sem banco: injetar `conectar` falso como em `servicos/tarefas/leitura` e estado por `estadoDasLinhas` (`plano-de-gravacao.test.ts`); teste de não vazamento com igualdade profunda entre "oculto" e "inexistente".

---

### `apps/api/src/rotas/resposta-recortada.ts` (middleware, transform)

**Analogo:** ele mesmo (:19-30). `recortarResposta` hoje devolve `diferenca: recortarDiferenca(resultado.diferenca, depois, membroId, ocultos)`. Acrescentar a retirada de `colecao === "corposDeDoc"` de `diferenca.gravados` (e dos ids de `ordens`) para o corpo nunca voltar ao autor. `updateDoc` devolve `ok(doc)` sem o texto. Mesmo tratamento defensivo em `apps/web/src/dados/fatias.ts` `diferencaDasFatias` (hoje "o resto entra sempre", :90-95).

---

### `packages/dominio/src/derive-visibilidade.ts`, `fatias-do-estado.ts`, `ciclo-de-vida.ts` (recorte e ciclo de vida)

**Analogo:** os próprios arquivos (Pattern 1 do RESEARCH: nove pontos). Excertos reais a imitar:

`visibilidadePara` memoiza o alcance por pai (`alcanceDaLista`, derive-visibilidade.ts:~113) e devolve `{ estado: { ...state, members, ..., lists, tasks, ... }, ocultos }` (:220). Somar `docs`/`corposDeDoc` ao objeto devolvido, calculando-os ANTES de `activity` (que filtra `!ocultos.has(a.objectId)`, :204). Usar `memberReachesContainer(state, memberId, d.parentType, d.parentId)`, NUNCA `alcancados` (RN-ESP-15).

`semInativos` (fatias-do-estado.ts:49-61):
```ts
const ativo = (efetivo: Lifecycle, id: Id): boolean => efetivo === "ativo" || !fora.add(id);
const lists = estado.lists.filter((l) => ativo(ciclo.daLista(l.id), l.id));
...
return { estado: { ...estado, spaces, folders, lists, tasks, activity }, fora };
```
-> `docs = estado.docs.filter((d) => ativo(ciclo.doDoc(d.id), d.id))`, `corposDeDoc: []` (manter a referência quando já está vazio: `fatias-do-estado.test.ts:300-313` compara por `toBe`).

`inativosDe` (:69-82): `conteineres()` e `"tudo"` ganham `docs: estado.docs.filter((d) => ciclo.doDoc(d.id) !== "ativo")`; `"lista"` não. `ColecaoDeFatia` (:31) ganha `"docs"`.

`cicloDeVidaIndexado` (ciclo-de-vida.ts:39-): ao lado de `daLista`, `doDoc(id)` com `subir(doc.lifecycle, doc.parentType, doc.parentId)` e memo próprio.

Testes a estender (todos já existem): `fatias-do-estado.test.ts` (:126-205, :280-313), `derive-visibilidade.test.ts` (:482 mais casos de vazamento), `estado-inativos.test.ts` e `estado-estrutura.test.ts` (banco).

---

### `apps/web/src/dados/docs.ts` (hook, request-response + debounce)

**Analogo parcial:** `apps/web/src/dados/tarefas/contagens.ts` para SWR + `chamarCrm`:
```ts
import useSWR from "swr";
import { chamarCrm, ErroDeApi } from "../crm/cliente-crm";
import { useData, useFatiasCarregadas, useRevisaoDoServidor } from "../store";
function valeRepetir(erro: Error): boolean { return !(erro instanceof ErroDeApi) || erro.status === 0 || erro.status >= 500; }
const { data } = useSWR<Resposta, Error, readonly [string, number] | null>(
  fatiado && !pausado ? [CAMINHO, revisao] : null,
  ([caminho]) => chamarCrm<Resposta>(caminho),
```
**DIFERENÇA CRÍTICA:** a chave do corpo NÃO leva `revisao` (contagens leva): `[\`/docs/${docId}/corpo\`]` apenas, sem `keepPreviousData`, e o editor com `key={docId}`; senão cada gravação alheia releia e apague o que a pessoa digita. Gravação: `useRunConfirmado` (molde `StructureTree.gravar`), single-flight, debounce 2 s por `setTimeout` em handler (regras `react-hooks` 7: nada de `setState` síncrono em `useEffect`; precedente comentado em `dados/inativos.ts`). `baseUpdatedAt` = `updatedAt` devolvido pela leitura do corpo ou por `confirmado.value.updatedAt`, nunca o do store.

Importar operações SÓ do barril `@n1/dominio/operations` (`operacoes-instrumentadas.test.ts` proíbe o módulo); constantes (`LIMITE_DO_CORPO_DO_DOC`) podem vir de `@n1/dominio/operations/docs`? Confirmar: o teste proíbe import de operação por módulo, helpers/constantes podem. `OPERACOES_QUE_ESPERAM` não recebe as operações de Doc.

**`idsNaoConfirmados` (store.ts:~1508-1522)**, acrescentar isenção:
```ts
for (const [colecao, valor] of Object.entries(data)) {
  if (!Array.isArray(valor)) continue;   // + NAO_PENDEM.has(colecao) ||
```
com teste em `store.test.ts` (linha "salvando" fantasma, Pitfall 3).

---

### `apps/web/src/features/documento/markdown.ts(x)`, `barra-do-editor.ts`, `editor.tsx` (utility/component, transform)

**Analogo:** `apps/web/src/features/tarefa/timeline.tsx:60-100`. `partesDoTextoRico` é exportada; `Rico` é PRIVADA e devolve um `<p>`: não "estender", reaproveitar `partesDoTextoRico` para o inline. Nunca `dangerouslySetInnerHTML`:
```ts
for (const achado of texto.matchAll(/\*\*[^*]+\*\*|(?<![\p{L}\p{N}_])_[^_\n]+_(?![\p{L}\p{N}_])/gu)) { ... }
```
```tsx
<p className="app-base mt-1 whitespace-pre-wrap" style={{ color: "var(--texto)", overflowWrap: "anywhere" }}>
  {partesDoTextoRico(texto).map((parte, indice) => {
    if (parte.tipo === "negrito") return <strong key={indice}>{parte.texto}</strong>;
```
Estilos: `.rico` em `estilos/tipografia.css` (:133-190). Link: parser por `indexOf` (linear; a regex ingênua mede 14,6 s em 100k `[`), rótulo <= 500 e URL <= 2.000, `<a href={linkSeguro(href)} rel="noopener noreferrer" target="_blank">`. Barra: funções puras `aplicarFormato(texto, ini, fim, tipo)` testáveis sem DOM. Casos XSS/ReDoS obrigatórios: RESEARCH Q5 (lista de 6 grupos).

### `packages/dominio/src/link-seguro.ts` (utility, transform)

**ARMADILHA:** `url-segura.ts` exporta só `mascararSegredoDeUrl` (:24, mascara segredo de URL para log), NÃO valida link. Analogo da allowlist: `apps/api/src/mensageria/provedores/email/html.ts:14` (`allowedSchemes: ["http", "https", "mailto", "tel"]`). Implementar `linkSeguro(href): string | null`: `new URL(href.trim())` em try/catch, só os 4 esquemas, devolver `url.href`.

---

### `apps/web/src/features/shell/app-shell.tsx` (component, árvore)

**Analogo:** `TreeList` (:972-1035), `useMenuDeOrdem` (:725), `useMenuDeMover` (:748), `visibleList` (:596), `listsUnder` (:607).

`TreeDoc` copia `TreeList`: `salvando = useIdsNaoConfirmados().has(doc.id)`, `href` só se não salvando, `<TreeRow ... label={doc.title} icon={<FileText .../>} archived={doc.lifecycle === "arquivado"} active={pathname === href} menu={...} />`, SEM `creatable` e sem `arrastar` (fora da v1). Menu: `useMenuDeMover` hoje é tipado `"folder" | "list"` e chama `containerAdminRefusal(data, memberId, tipo, id)`; o Doc precisa de variante própria (recusa vem de `mayBuild` do pai) em vez de forçar o tipo. `useMenuDeOrdem(tipo: TipoDoGrupo, ...)` chama `recusaDeReordenar(data, memberId, tipo, pai)` e `ordem.irmaos(tipo, pai)`: para o Doc, ou estender `TipoDoGrupo` com `"doc"` e ramificar para `recusaDeReordenarDocs`/`reorderDocs`, ou criar `useMenuDeOrdemDeDoc`. Subir/Descer têm de usar `docsOrdenados` visíveis.

Filtro de visibilidade (copiar `visibleList`, :596-605): `lifecycle !== "naLixeira"`, `arquivado` só com `showArchived`. Leitura defensiva `data.docs ?? []` (A9: web nova contra api sem `docs`).

Menu "+" do Espaço (:805-812) é um array `creatable`:
```tsx
{ label: "Lista", onSelect: () => openCreate("lista", "space", space.id) },
{ label: "Pasta", onSelect: () => openCreate("pasta", "space", space.id) },
```
-> somar `{ label: "Documento", onSelect: () => openCreate("documento", "space", space.id) }`; idem em `TreeFolder` (:929-943). Ordem de desenho: Pastas, Listas, Documentos.

### `apps/web/src/features/shell/linha-da-arvore.tsx` (component)

**Analogo mais fresco: commit `27407ee`**: o `title` com o nome completo já está em `TreeRow` (`title={label}` :142; inerte `title={\`${label} — nome exibido apenas para navegação.\`}` :157; salvando `title="Salvando…"` :129). A linha do Doc nasce com isso sem tocar o arquivo; só se mudar `TreeRow`, estender `linha-da-arvore.test.tsx` (commit `27407ee` adiciona 81 linhas de teste: copiar a forma). Efeito do commit `4e844be` (alça de largura) em `app-shell.tsx`: o `<aside>` agora tem `id={idDoPainel}` e `relative`; não quebrar ao mexer.

### `apps/web/src/features/estrutura/create-container-dialog.tsx` + novos diálogos (component)

**Analogo:** `create-container-dialog.tsx:40-70`:
```ts
export type ContainerKind = "espaco" | "pasta" | "lista";
const raw = query.get(CREATE_CONTAINER_PARAM);
const [kind, parentType, parentId] = raw.split(":");
if (kind !== "espaco" && kind !== "pasta" && kind !== "lista") return null;
```
Esse diálogo tem 600+ linhas (templates, privacidade, Canais): NÃO o estender (A8). O `?criar=` precisa aceitar `documento:space:<id>` (somar `"documento"` ao tipo e à validação) mas o corpo do diálogo é novo, de uma caixa de texto; navegar para o Doc confirmado com `runConfirmado` e `value.id`, como `confirm` no diálogo existente.

### `apps/web/src/app/(shell)/estrutura/documentos/[documento]/page.tsx` (route)

**Analogo:** `estrutura/tarefas/[tarefa]/page.tsx`: `"use client"`, `export default function TarefaPage({ params }: { params: Promise<{ tarefa: string }> }) { const { tarefa } = use(params);`. Doc inexistente/oculto/ainda não carregado: o mesmo `EmptyState` "não encontrado" das páginas de Espaço/Pasta; caminho por `containerPath(state, doc.parentType, doc.parentId)`. `formaDe` (`features/shell/rotas.ts:17-30`, padrão `"tabela"`): somar `if (/^\/estrutura\/documentos\/[^/]+/.test(pathname)) return "registro";` + caso em `rotas.test.ts`. Antes de codar, ler o guia local do Next em `node_modules/next/dist/docs/` (AGENTS.md), `01-app/03-api-reference/03-file-conventions/dynamic-routes.md`.

### `espacos/[espaco]/page.tsx` e `pastas/[pasta]/page.tsx` (component)

**Analogo:** `<ReguaDeSecao rotulo="Listas" contagem={listas.length + atalhos.length} />` (espaço :139; componente em `design/basicos.tsx:159`). Nova seção "Documentos" com `ReguaDeSecao rotulo="Documentos" contagem={docs.length}`; menu "Criar" ganha o item. Teste: estender `features/estrutura/pagina-do-espaco.test.tsx`.

### `configuracoes/lixeira/page.tsx` (component)

**Analogo:** linhas de Lista (:117-127) e `restoreOf` (:239-247):
```ts
...state.lists.filter((list) => list.lifecycle === "naLixeira").map((list) => ({
  id: list.id, family: "Lista", name: list.name, href: `/estrutura/listas/${list.id}`,
  trashedAt: list.trashedAt, restorable: true,
  restoreHint: "Volta com as Tarefas que ...",
}))
const restoreOf: Record<string, (data: DataState, memberId: string) => OperationResult<unknown>> = {
  Lista: (data, memberId) => restoreList(data, memberId, row.id),
```
-> `family: "Documento"`, `href: /estrutura/documentos/${id}`, `Documento: (data, memberId) => restoreDoc(data, memberId, row.id)` (importar do barril); em `rotuloRestaurado` (:211) somar "Documento" aos masculinos. Usa `useInativos("tudo", undefined, true)`; `docs` precisa estar em `tudo` (ver fatias). Não prometer eliminação por prazo (só Tarefa expurga).

---

## Shared Patterns

### Coleção nova atravessa nove pontos
**Fonte:** 19-RESEARCH.md Pattern 1 e Q1. Compilam sozinhos: `colecoes.ts` `TODAS`, `DataState`, literais em `seed.ts` e `id-sequence.test.ts`. Vazam em silêncio se esquecidos: `visibilidadePara`, `semInativos`, `inativosDe`, `cicloDeVidaIndexado`, `descendantsOf`, `recorteDe`. Cada um precisa de teste de não vazamento.

### Operação nova, ponta a ponta
**Fonte:** commits `4519005` (domínio + teste `renomear-membro.test.ts`), `d092e1c` (registro + barril + esquema + "Quem pode" + `esquemas/membros.test.ts`), `55e1e22` (painel web + `membro-renomear.test.tsx`). Registro, esquema Zod e linha de tabela são um plano só (senão `typecheck` do api e `quem-pode.test.ts` quebram).

### Corpo nunca viaja
**Aplicar a:** `semInativos`, `inativosDe`, `estruturaDoEstado`, `recorteDe`, `recortarResposta`, `diferencaDasFatias`, `idsNaoConfirmados`. São os sete pontos; esquecer um desfaz a Fase 18.

### Recusa de domínio é valor
`fail(mensagem, campo?)` / `ok(valor)` de `../state`; a tela lê `runConfirmado -> { local, confirmado }`; HTTP 200 com `{ ok: false, error }`.

### Camadas
`CONTEXT.md` raiz: nasce em `packages/dominio`, `apps/web` nunca importa `apps/api`. Nunca ler `apps/api/.env`.

## No Analog Found

| Arquivo | Role | Data Flow | Motivo |
|---|---|---|---|
| `link-seguro.ts` | utility | transform | `url-segura.ts` não valida link; só há a allowlist do e-mail em `apps/api` (não importável pelo domínio) |
| parser Markdown de blocos (`markdown.ts`) | utility | transform | só existe o inline (`partesDoTextoRico`); blocos (`#`, listas) e links por varredura linear são novos |
| autosave single-flight com debounce | hook | event-driven | nenhum hook de gravação com debounce; usar SWR de `contagens.ts` só para a leitura e as regras de lint de `dados/inativos.ts` |
| recusa por `baseUpdatedAt` | service | CRUD | nenhuma operação do domínio recebe versão-base; só a forma do teste em `conferencia-desatualizada-recusada.test.ts` |

## Metadata

**Analog search scope:** `packages/dominio/src` (operations, derive*, fatias, ciclo-de-vida), `apps/api/src` (rotas, servicos, persistencia), `apps/web/src` (shell, estrutura, dados, app/(shell)), commits `4519005 d092e1c 55e1e22 4e844be fa37ed1 27407ee`
**Pattern extraction date:** 2026-11-27
