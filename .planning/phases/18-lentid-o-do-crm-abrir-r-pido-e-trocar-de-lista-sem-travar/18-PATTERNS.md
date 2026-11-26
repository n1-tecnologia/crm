# Phase 18: Lentidão do CRM - Pattern Map

**Mapped:** 2026-11-26
**Files analyzed:** 22 (novos/modificados)
**Analogs found:** 20 / 22 (todos os caminhos abaixo são rastreados no git; nenhum espelho `.gsd`)

A pesquisa (18-RESEARCH.md, "Tabela: arquivo -> escopo", "Padrões de arquitetura", "Exemplos de código") já traz o desenho. Este mapa liga cada arquivo ao molde REAL do código. Excertos têm linhas aproximadas; o executor deve reabrir o arquivo antes de editar.

## File Classification

| Arquivo novo/modificado | Papel | Fluxo | Molde mais próximo | Qualidade |
|---|---|---|---|---|
| `apps/api/src/persistencia/cache-do-espaco.ts` (novo) | service/cache | request-response | `persistencia/repositorio.ts` (`estadoDasLinhas`, `Original`, `Ordem`) | role-match |
| `apps/api/src/persistencia/leitura-do-espaco.ts` (novo) | service | request-response | `repositorio.ts` `hidratar()` | exact |
| `apps/api/src/persistencia/repositorio.ts` (mod: `sqlDeHidratarSeMudou`) | repositório | CRUD | o próprio `sqlDeHidratar` (l. 93-99) | exact |
| `apps/api/src/persistencia/unidade-de-trabalho.ts` (mod: `abrirTravado`) | unidade de trabalho | CRUD | o próprio `abrirTravado` (l. 436-470) | exact |
| `apps/api/src/rotas/estado.ts` (mod: `/estado/estrutura`, `/estado/inativos`) | route | request-response | o próprio `GET /estado` (l. 34-54) | exact |
| `apps/api/src/rotas/tarefas.ts` (novo) | route | request-response | `rotas/crm/atividades.ts` | exact |
| `apps/api/src/servicos/tarefas/leitura.ts` (novo) | service | transform | `rotas/resposta-recortada.ts` + `derive-visibilidade.ts` | role-match |
| `apps/api/src/rotas/resposta-recortada.ts` (mod/reuso) | utility | transform | ele mesmo | exact |
| `apps/api/src/observabilidade/medir-gravacao.ts` + CLI `espaco:tamanho` (novo) | utility/CLI | batch | `medirTamanho` (l. 304-340) | exact |
| `apps/api/src/testes/espaco-grande.ts` (novo) | test util | batch | `testes/espaco-de-vazamento.ts` | role-match |
| `apps/api/src/rotas/estado-estrutura.test.ts`, `tarefas-*.test.ts`, `estado-inativos.test.ts`, `cache-do-espaco.test.ts`, `unidade-de-trabalho-cache.test.ts` (novos) | test | request-response | `rotas/estado.test.ts` | exact |
| `packages/dominio/src/derive-visibilidade.ts` (mod: variante O(N)) | domínio | transform | `visibilidadePara` (l. 108-) | exact |
| `packages/dominio/src/derive.ts` (mod: `memberSeesTaskRecord`) | domínio | transform | `memberSeesTask` (l. ~1221) | exact |
| `apps/web/src/dados/store.ts` (mod: fatias, filtro do diff) | store | event-driven | ele mesmo (`enviar()` ~l. 405) | exact |
| `apps/web/src/dados/store-parcial.test.ts`, `escala.test.ts` (novos) | test | event-driven | `dados/store.test.ts` | exact |
| `apps/web/src/dados/tarefas/*.ts` (novos hooks SWR) | hook | request-response | `dados/crm/negocios.ts` + `useBuscaNoCrm` (`buscar/page.tsx:104`) | exact |
| `apps/web/src/dados/estado-inicial.ts` (mod: `/estado/estrutura`) | service | request-response | ele mesmo (l. 36-70) | exact |
| `apps/web/src/dados/sessao-provider.tsx` (mod: `use(promise)`) | provider | request-response | ele mesmo | exact |
| `apps/web/src/app/(shell)/layout.tsx` (mod) | layout | request-response | ele mesmo + docs Next | exact |
| telas da tabela (listas/pastas/espacos, buscar, lixeira, tags, campos, compartilhadas, notificações, etc.) | component | request-response | `buscar/page.tsx` (`useBuscaNoCrm`) + `design/esqueletos.tsx` | role-match |

## Pattern Assignments

### `apps/api/src/rotas/tarefas.ts` (route, request-response)

**Analog:** `apps/api/src/rotas/crm/atividades.ts`

**Imports + query estrita** (l. 18-34):
```typescript
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
const QUERY_DE_ATIVIDADES = z
  .object({
    objetoId: z.string().min(1).max(64).optional(),
    limite: z.coerce.number().int().min(1).max(LIMITES_DE_ATIVIDADE.paginaMaxima).default(LIMITES_DE_ATIVIDADE.paginaPadrao),
  })
  .strict();
```
**Rota magra** (l. 36-60): `const rotas = app.withTypeProvider<ZodTypeProvider>(); rotas.get("/atividades", { schema: { querystring } }, async (request, reply) => { ... servico.listar(request.membro, filtro) ... reply.status(200).send({ ok: true, itens }) })`. Erros por `responder(reply, recusa(400, msg, { codigo }))` (`rotas/crm/comum`). Sem SQL nem regra na rota. Espaço e Membro SÓ de `request.membro` (T-15-12). Tetos: `limite` <= 200, `ids` <= 200, `q` <= 100, `MIN_QUERY = 2`. 404 uniforme para Tarefa oculta/inexistente. Registrar a rota nova onde `rotasDeEstado` é registrada em `app.ts`; `seguranca/inventario-de-rotas.test.ts` cobre rota sem JWT.

---

### `apps/api/src/rotas/estado.ts` (route; `/estado/estrutura`, `/estado/inativos`)

**Analog:** o `GET /estado` atual (l. 34-54) — copiar o corpo e trocar a fonte e o recorte:
```typescript
const cliente = await pool().connect();
try {
  const { state, revisao, ordem } = await hidratar(cliente, request.membro.workspaceId);
  const { estado, ocultos } = visibilidadePara(state, request.membro.id);
  return {
    data: estado, revisao,
    ordens: filtrarOrdens(ordensComoObjeto(ordem), ocultos),
    sequencia: maiorIdDe(state),
    sessao: { memberId: request.membro.id },
  };
} finally { cliente.release(); }
```
Para a estrutura: `visibilidadePara(estadoINTEIRO)` e só DEPOIS fatiar (sem `tasks`, sem `activity`/`files`/`links` de Tarefa; com Tarefas compartilhadas; `contagens`). Nunca rodar `visibilidadePara` em estado parcial (anti-padrão da pesquisa). `GET /estado` continua válido (Degrau 1 e 2 publicáveis sozinhos). `/estado/revisao` (l. 60-65) permanece como gatilho.

---

### `apps/api/src/persistencia/repositorio.ts` + `unidade-de-trabalho.ts` + `cache-do-espaco.ts` + `leitura-do-espaco.ts`

**Analog:** `sqlDeHidratar` (l. 93-99) e `abrirTravado` (l. 436-470).

Leitura atual a variar (condicional por revisão):
```typescript
export function sqlDeHidratar(workspaceId: string): string {
  return `select r.colecao, r.id, r.dados, r.ordem, w.revisao
       from plataforma.workspaces w
       left join plataforma.registros r on r.workspace_id = w.workspace_id
      where w.workspace_id = ${workspaceId}
      order by r.colecao, r.ordem`;
}
```
Lote de entrada a manter em 2 idas (trocar só o 3º item por `sqlDeHidratarSeMudou(espaco, revisaoEmCache)`):
```typescript
resultados = await emLote(cliente, [inicioDaTransacaoTravada(), sqlDaTrava(espaco), sqlDeHidratar(espaco)]);
const daLeitura = resultados.at(-1)!; const daTrava = resultados.at(-2)!;
if (daTrava.rowCount === 0) throw new Error(`Espaço de Trabalho "${workspaceId}" não existe.`);
const antes = estadoDasLinhas(workspaceId, daLeitura as unknown as Parameters<typeof estadoDasLinhas>[1]);
```
Regras: `estadoDasLinhas` lança se `rowCount === 0` — com leitura condicional, 0 linhas + trava achada = "usar cache capturado no envio" (ver Exemplos de código na pesquisa). Literal do Espaço via `literalEntreDolares`; revisão interpolada só como número (`Math.trunc`). `hidratar(cliente, ws)` (l. 101-104) é o molde de `lerEspaco`. Conflito de trava `55P03` continua tratado como hoje. Operação recebe `structuredClone(entrada.state)`; recusa ou exceção não toca o cache. Teste-guarda: ninguém fora de `repositorio.ts`/`unidade-de-trabalho.ts`/`referencias.ts` escreve em `plataforma.registros` sem `avancarRevisaoDoEspaco` (molde `regime-dos-chamadores.test.ts`).

---

### `apps/api/src/servicos/tarefas/leitura.ts` (service, transform)

**Analog:** `rotas/resposta-recortada.ts` (l. 17-37) e `derive-visibilidade.ts`:
```typescript
export function recortarResposta<T>(resultado, depois: DataState, membroId: Id) {
  const { ocultos } = visibilidadePara(depois, membroId);
  return { ...resultado, diferenca: recortarDiferenca(resultado.diferenca, depois, membroId, ocultos),
    ...(resultado.ok ? { value: recortarValor(resultado.value, depois, membroId, ocultos) } : {}),
    sequencia: maiorIdDe(depois) };
}
```
Cada Tarefa devolvida passa por `memberSeesTask` + `recortarRegistro("tasks", ...)` (zera `publicShare.secret`, derive-visibilidade.ts ~l. 94-99). `ordens` por `filtrarOrdens`. Contagem `abertas` = conta literal de `abertasEm` (`espacos/[espaco]/page.tsx:71-75`).

---

### `packages/dominio` (variantes O(N), D-DEC-06: sem mudar `DataState`/operações)

**Analog:** `visibilidadePara` (derive-visibilidade.ts l. 108-): `state.tasks.filter((t) => memberSeesTask(state, memberId, t.id))` e `memberSeesTask` (derive.ts ~l. 1221) que faz `state.tasks.find(...)` por Tarefa (O(N²)). Criar `memberSeesTaskRecord(state, memberId, task)` (recebe a Tarefa) e fazer o `filter` usá-la; `effectiveLifecycleOfTask` (derive.ts l. 143-145) devolve `"naLixeira"` para Tarefa ausente — não chamar sobre fora da fatia. Teste por razão de tempo (2N <= ~3x N), não ms.

---

### `apps/web/src/dados/store.ts` (store, event-driven)

**Analog:** o ponto de aplicação do diff (~l. 405):
```typescript
aplicarDiferenca(get().confirmado, get().ordens, resposta.diferenca);
set((estado) => ({
  revisaoDoServidor: resposta.revisao,
  sequenciaDoServidor: Math.max(estado.sequenciaDoServidor, resposta.sequencia ?? 0),
  revision: estado.revision + 1,
}));
```
Inserir `diferencaDasFatias(...)` ANTES (esboço na pesquisa). Alvo é sempre `confirmado`. Manter `syncIdSequence(copia, sequenciaDoServidor)` (l. 568/282). Novos: `listasCarregadas`, `avulsas`, `carregarEstrutura/carregarLista/garantirTarefa/mesclarRegistros/rehidratarRecortado`; `INTERVALO_DA_REVISAO_MS = 5_000` e gatilho inalterados; teto LRU = aberta + 2, <= 4.000 Tarefas, constante exportada.

**Teste:** `store-parcial.test.ts` no molde de `store.test.ts` (`criarStore`, `Transporte` falso, `buildSeed`, `ordensDeTodasAsColecoes`, `DIFERENCA_VAZIA`, `PedidoDeGravacao`/`RespostaDeGravacao`).

---

### `apps/web/src/dados/tarefas/*.ts` (hook, request-response)

**Analog:** `apps/web/src/dados/crm/negocios.ts`: `chaveDeNegocios(filtro)` (l. 53), `useNegocios(filtro, {pausado})` (l. 69), `chaveDoNegocio`/`useNegocio(id)` (l. 78-88), mutações com `chamarCrm`/`invalidarCrm`. Chave SWR = caminho (`/listas/<id>/tarefas?...`), `keepPreviousData`, `shouldRetryOnError: valeRepetir`. Busca: molde `useBuscaNoCrm(termo, pronta, comInativos)` em `buscar/page.tsx:104` (`POR_GRUPO = 10`, `MIN_QUERY = 2`, l. 68-70); `comInativos` vira "incluir arquivadas".

---

### `apps/web/src/app/(shell)/layout.tsx` + `sessao-provider.tsx` + `estado-inicial.ts`

**Analog:** o próprio layout (l. 30-69): hoje `const inicial = await carregarEstadoInicial();` antes do `<Suspense fallback={<EsqueletoDaCasca />}>`. Mudar para iniciar sem `await`, passar a `Promise` ao `SessaoProvider` e `use()` dentro dele; os ramos `semSessao` (redirect) e `indisponivel` (Painel "Servidor indisponível") migram para dentro do filho cliente. `usuarioAtual()` continua aguardado. `carregarEstadoInicial` (estado-inicial.ts, `cache()` + `fetch(\`${apiUrl}/estado\`, { headers: { authorization }, cache: "no-store" })`) passa a chamar `/estado/estrutura`; manter o `cache: "no-store"`. CONFIRMAR em `node_modules/next/dist/docs/01-app/02-guides/{streaming,single-page-applications}.md` antes de escrever.

---

### `apps/api/src/testes/espaco-grande.ts` (test util, batch)

**Analog:** `testes/espaco-de-vazamento.ts` (importa `buildSeed`, `buildApp`, `semear`, `pool`, `limparEspaco`, `novoEspacoDeTeste` de `./banco-crm`; `TOKENS_DE_VAZAMENTO`, `montarEspacoDeVazamento`, `semearEspacoDeVazamento`, `appDoEspaco`, `limparEspacoDeVazamento`). Testes de banco usam `describeComBanco`/`prepararBancoCrm` (`testes/banco-crm`), nunca o `.env` de produção. Os scripts `18-RESEARCH-medidas/01..05` já existem para promover. Paridade de acesso: usar os perfis do espaço de vazamento (Proprietário, Administrador, Membro, Convidado, concessão direta, Campo `person`).

---

### `apps/api` CLI `espaco:tamanho` (batch, só leitura)

**Analog:** `medirTamanho(workspaceId)` em `observabilidade/medir-gravacao.ts:304-340` (transação read only). Acrescentar os 3 SQLs de leitura da pesquisa (Risco 2). Registrar em `package.json` do api como `espaco:tamanho`.

---

### Telas (web) com esqueleto

**Analog:** `design/esqueletos.tsx` — `EsqueletoDeTela({ forma })` (l. ~238; formas `"lista" | "quadro" | "tabela"`) e `EsqueletoDaCasca`; precedente `(shell)/financeiro/loading.tsx`. Páginas da Lista são `"use client"`: esqueleto DENTRO da página (D-18-02). Cada tela mapeada pela tabela da pesquisa (escopo L/T/C/B/D/A) usa os hooks de `dados/tarefas/`.

## Shared Patterns

### Regra de acesso (todas as rotas novas)
**Fonte:** `derive-visibilidade.ts` (`visibilidadePara`, `memberSeesTask`, `recortarRegistro`, `filtrarOrdens`, `membroVeArquivo`) e `estado.ts:43-47`. **Aplicar a:** estrutura, inativos, lista, tarefa, busca, por-ids, digestos. 404 uniforme; `publicShare.secret` zerado.

### Validação de entrada
**Fonte:** `rotas/crm/atividades.ts` (zod `.strict()`, `z.coerce.number().int().min(1).max(N)`). **Aplicar a:** toda rota nova.

### Idas ao banco e medição (D-18-13)
**Fonte:** `unidade-de-trabalho.ts` (`emLote`, `acc.inicioMs`, `hidratarMs`, `idasEVoltas`) e `medir-gravacao.ts`. Acrescentar `cache hit/miss/ttl`, `visibilidadeMs`, `serializarMs`, bytes ao log "gravacao medida".

### Camadas
`apps/web` e `apps/api` nunca se importam; contrato é JSON + tipos de `@n1/dominio`. Sem migração, sem mudar `DataState`/operações.

## No Analog Found

| Arquivo | Papel | Motivo |
|---|---|---|
| `apps/api/src/persistencia/cache-do-espaco.ts` | cache LRU/TTL/single-flight | Não há cache em processo no api; usar o desenho da pesquisa (Padrão 1) |
| Janela/virtualização de linhas (OQ-1) | component | Não existe no web; só se a medida pedir; nova biblioteca exige gate de legitimidade |

## Metadata

**Escopo de busca:** `apps/api/src/{rotas,persistencia,testes,observabilidade}`, `apps/web/src/{dados,app/(shell),design}`, `packages/dominio/src`.
**Arquivos lidos nesta passada:** atividades.ts, estado.ts, layout.tsx, repositorio.ts (trecho), unidade-de-trabalho.ts (trecho), resposta-recortada.ts, espaco-de-vazamento.ts (cabeçalho), sessao-provider.tsx, estado-inicial.ts, store.ts (trecho), derive*.ts (trechos), testes (cabeçalhos). Linhas de `store.ts`, `negocios.ts` e `esqueletos.tsx` vêm da pesquisa e devem ser conferidas.
**Data:** 2026-11-26
