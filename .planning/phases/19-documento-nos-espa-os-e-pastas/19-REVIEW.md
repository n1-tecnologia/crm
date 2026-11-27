---
phase: 19-documento-nos-espa-os-e-pastas
reviewed: 2026-11-27T21:00:00Z
depth: deep
files_reviewed: 44
files_reviewed_list:
  - apps/api/src/app.ts
  - apps/api/src/persistencia/leitura-do-espaco.ts
  - apps/api/src/rotas/docs.ts
  - apps/api/src/rotas/esquemas-de-argumentos.ts
  - apps/api/src/rotas/esquemas/docs.ts
  - apps/api/src/rotas/esquemas/membros.ts
  - apps/api/src/rotas/resposta-recortada.ts
  - apps/api/src/servicos/docs/leitura.ts
  - apps/web/src/app/(shell)/configuracoes/lixeira/page.tsx
  - apps/web/src/app/(shell)/configuracoes/membros/[membro]/page.tsx
  - apps/web/src/app/(shell)/estrutura/documentos/[documento]/page.tsx
  - apps/web/src/app/(shell)/estrutura/espacos/[espaco]/page.tsx
  - apps/web/src/app/(shell)/estrutura/pastas/[pasta]/page.tsx
  - apps/web/src/dados/docs.ts
  - apps/web/src/dados/fatias.ts
  - apps/web/src/dados/store.ts
  - apps/web/src/design/tela.tsx
  - apps/web/src/estilos/tipografia.css
  - apps/web/src/features/documento/barra-do-editor.tsx
  - apps/web/src/features/documento/editor-do-documento.tsx
  - apps/web/src/features/documento/formatar.ts
  - apps/web/src/features/documento/leitura-do-markdown.tsx
  - apps/web/src/features/documento/markdown.ts
  - apps/web/src/features/documento/pagina-do-documento.tsx
  - apps/web/src/features/estrutura/create-container-dialog.tsx
  - apps/web/src/features/estrutura/documento-dialogs.tsx
  - apps/web/src/features/estrutura/linha-de-documento.tsx
  - apps/web/src/features/shell/app-shell.tsx
  - apps/web/src/features/shell/rotas.ts
  - packages/dominio/src/ciclo-de-vida.ts
  - packages/dominio/src/colecoes.ts
  - packages/dominio/src/derive-visibilidade.ts
  - packages/dominio/src/derive.ts
  - packages/dominio/src/fatias-do-estado.ts
  - packages/dominio/src/link-seguro.ts
  - packages/dominio/src/operations/ciclo-do-membro.ts
  - packages/dominio/src/operations/docs.ts
  - packages/dominio/src/operations/index.ts
  - packages/dominio/src/operations/members.ts
  - packages/dominio/src/operations/registro.ts
  - packages/dominio/src/operations/structure.ts
  - packages/dominio/src/rotulos.ts
  - packages/dominio/src/seed.ts
  - packages/dominio/src/state.ts
  - packages/dominio/src/types/structure.ts
findings:
  critical: 0
  warning: 5
  info: 7
  total: 12
status: issues_found
---

# Phase 19: Code Review Report

**Reviewed:** 2026-11-27
**Depth:** deep
**Files Reviewed:** 44
**Status:** issues_found

## Summary

Revisei o Documento (`Doc`) de ponta a ponta: domínio, recorte de visibilidade, rota do corpo, cache/leitura, store otimista, autosave, parser/renderer de Markdown, validador de link, ciclo de vida em cascata, `renomearMembro` e as telas.

As prioridades do pedido se sustentam. Não encontrei BLOCKER.

- **Vazamento de acesso:** `visibilidadePara` decide o Doc pelo alcance do PAI com `memberReachesContainer`, e não por `alcancados`. Por isso um Espaço exposto só pelo nome (RN-ESP-15) não expõe o Doc dele. O corpo sai junto com o Doc, inclusive o corpo órfão.
  - `recortarResposta` aplica `recortarDiferenca` (por `ocultos`) e depois `semCorposDeDoc`. O `value` de `updateDoc` é o `Doc`, sem texto.
  - `GET /estado`, `/estado/estrutura` e `/estado/inativos` zeram `corposDeDoc`, e as `ordens` perdem a chave.
  - Doc oculto e Doc inexistente caem no mesmo ramo (`find` em `visivel.docs`), com o mesmo 404.
  - A rota fica na região com JWT.
  - O Sentry já descarta corpo de requisição.
- **XSS e ReDoS:** `href` é o único atributo que sai do texto, e vem de `linkSeguro` (allowlist http/https/mailto/tel, rejeita controle, devolve `url.href`). O renderer só emite nós de texto do React.
  - O parser de link é uma varredura única, sem regex. `partesDoTextoRico` é linear nos casos adversariais.
  - Medi com sondas em 100 mil caracteres: 25 mil `[a](`, 40 URLs de 2.000 caracteres não fechadas, 25 mil `_a_` e 25 mil `**a ` rodaram em ≤ 2,2 ms cada.
  - `javascript:`, `//x`, `data:` e controles viram `null`.
- **Autosave:** voo único, versão-base vinda da rota, conflito sem regravar sozinho, flush no blur, desmontagem e fechamento de aba, e chave de SWR sem revisão. A lógica é sólida. Os achados abaixo são bordas.
- **Ciclo de vida:** a cascata de Lixeira e restauração por marca (`trashedAt`) funciona para Docs de Espaço e de Pasta/Subpasta. Um Doc já na lixeira não é tocado.

Os achados são de robustez e consistência, não de segurança.

## Warnings

### WR-01: `descendantsOf` lê `state.docs` sem guarda e quebra arquivar, enviar à lixeira e restaurar contêiner contra uma api sem `docs`

**File:** `packages/dominio/src/operations/structure.ts:606-609` (chamada por `archiveContainer` na linha 1208, `trashContainer` e `restoreContainer`)
**Issue:** A fase documenta a leitura defensiva A9 (web nova contra api sem a coleção `docs`). `ciclo-de-vida.ts`, a árvore, as páginas e a Lixeira usam `data.docs ?? []`.

Mas `descendantsOf` faz `state.docs.filter(...)` sem guarda, e roda na cópia local da web em TODA operação de arquivar, lixeira e restaurar Espaço ou Pasta. Confirmei com uma sonda: `archiveContainer` sobre um estado sem `docs` lança `Cannot read properties of undefined (reading 'filter')`.

O efeito é a exceção subir do `run()`/`runConfirmado()` para o handler da tela, em vez de uma recusa do domínio. A ordem de publicação (api primeiro) mitiga, mas a fase escolheu proteger exatamente esse cenário e deixou este ponto de fora.
**Fix:**
```ts
const todosOsDocs = state.docs ?? [];
const docs =
  type === "list"
    ? []
    : todosOsDocs.filter((d) => (d.parentType === type && d.parentId === id) || (d.parentType === "folder" && pastaIds.has(d.parentId)));
```
Alternativa mais robusta: normalizar as coleções ausentes uma vez na hidratação da web (`docs ?? []`, `corposDeDoc ?? []`) e tirar as guardas espalhadas.

### WR-02: Autosave fica preso para sempre se `runConfirmado` lançar, e a gravação em voo não tem `catch`

**File:** `apps/web/src/dados/docs.ts:189-211`
**Issue:** `emVoo.current = true` e `mostrar("salvando")` são gravados ANTES de `runConfirmado(...)`, que clona o estado e roda a operação. Se ele lançar de forma síncrona (clone, operação), `emVoo` nunca volta a `false`. A partir daí `salvar()` retorna em `if (emVoo.current) return;`, a tela fica em "Salvando…" e nada mais grava, sem aviso. O texto da pessoa se perde em silêncio.

O `confirmado.then(...)` também não tem `.catch`. Uma exceção dentro do handler vira rejeição não tratada, sem passar por `recusada`. Um exemplo é `resposta.value` nulo, quando o recorte troca por `null` um registro que ficou oculto.
**Fix:**
```ts
let execucao;
try {
  execucao = runConfirmado((dados, quem) => updateDoc(dados, quem, docId, { body: texto, baseUpdatedAt }));
} catch {
  emVoo.current = false;
  recusada("Não foi possível salvar o Documento. Tente de novo.", true);
  return;
}
const { local, confirmado } = execucao;
// ...
void confirmado
  .then((resposta) => { /* igual */ })
  .catch(() => { emVoo.current = false; recusada("Não foi possível confirmar a gravação.", false); });
```
Dentro do `then`, leia `resposta.value?.updatedAt` e trate `undefined` como erro.

### WR-03: Navegar dentro do app com o autosave em `erro` ou `conflito` descarta o rascunho sem aviso

**File:** `apps/web/src/dados/docs.ts:181, 221-228`
**Issue:** O flush da desmontagem chama `salvarRef.current()`, que retorna cedo quando `parado.current !== null`. Em `erro` (rede, 5xx, "passa de 100.000 caracteres") ou `conflito`, o texto não gravado nunca sai.

O único aviso é `beforeunload`, que só dispara ao fechar a aba ou recarregar. Clicar em outro item da árvore desmonta o editor e perde o texto. Em `conflito` há "Copiar meu texto", mas em `erro` não há saída além de digitar de novo.

O comentário do módulo promete "a tela guarda o rascunho e avisa", e isso só vale enquanto a pessoa fica na página.
**Fix:** Enquanto `digitado !== salvo` e `parado !== null`, bloqueie a navegação interna com `confirm` (guarda de rota) ou guarde o rascunho em `sessionStorage` por `docId` e restaure-o na abertura seguinte, com um aviso "Rascunho não salvo recuperado".

### WR-04: `GET /docs/:docId/corpo` não manda `Cache-Control: no-store`, ao contrário da rota de mensagens do CRM

**File:** `apps/api/src/rotas/docs.ts:35` (via `responderComMedida`, `apps/api/src/rotas/leitura-medida.ts`)
**Issue:** É a única porta do texto privado do Documento, por Membro. A rota de corpo de Mensagem (`apps/api/src/rotas/crm/mensagens.ts:120`) define `Cache-Control: no-store`. Esta não define.

Sem o cabeçalho, o navegador e proxies podem reaproveitar a resposta por Membro. No cliente isso pesa contra a versão-base do autosave: a leitura precisa ser sempre fresca, e o hook só contorna isso pelo SWR.
**Fix:** Em `rotasDeDocs`, antes do `return responderComMedida(...)`, chame `reply.header("Cache-Control", "no-store")`. O `responderComMedida` já usa `reply.header(...)` e preserva o cabeçalho.

### WR-05: O filtro que tira `corposDeDoc` das respostas está duplicado em camadas diferentes, com o nome da coleção escrito à mão

**File:** `apps/api/src/rotas/resposta-recortada.ts:28-41`, `apps/api/src/persistencia/leitura-do-espaco.ts:125-128`, `apps/web/src/dados/fatias.ts:84-94` (mais `packages/dominio/src/fatias-do-estado.ts:60,159`)
**Issue:** É a regra de segurança central da fase (o corpo nunca viaja). Existem três implementações de `semCorposDeDoc`, com o mesmo nome e a string literal `"corposDeDoc"`, além dos dois `corposDeDoc: []` do domínio. A regra do projeto é que o que precisa valer nos dois lados mora no domínio.

Se uma coleção `corposDeOutraCoisa` ou um renome ocorrer, uma cópia envelhece e o corpo vaza por aquele canal. Hoje o teste cobre cada uma separadamente.
**Fix:** Exporte de `packages/dominio/src/diferenca.ts` (ou `colecoes.ts`) `COLECAO_DO_CORPO_DO_DOC` e `semCorposDeDoc(diferenca)`. Use a mesma função na api (`recortarResposta`) e na web (`fatias.ts`/`store.ts`). Para `ordens`, exporte também `semCorposDeDocNasOrdens`.

## Info

### IN-01: `markdown.ts` se diz "puro e sem React", mas importa um módulo de componente de outra feature

**File:** `apps/web/src/features/documento/markdown.ts:14`
**Issue:** `partesDoTextoRico` vem de `@/features/tarefa/timeline` (`.tsx`), que importa `shell/ui`, `format` e tipos do store. O parser de Documento passa a depender da Tarefa: uma mudança na regex do timeline muda como todo Documento é lido, e o teste do parser carrega a timeline inteira.
**Fix:** Extraia `partesDoTextoRico` para um módulo puro, por exemplo `apps/web/src/features/texto-rico.ts`. Tarefa e Documento importam dele.

### IN-02: Recusas de Documento usam frases de contêiner

**File:** `packages/dominio/src/operations/structure.ts:25-36` (usadas por `packages/dominio/src/operations/docs.ts` em `recusaDoCicloDoDoc` e `recusaDeEditarDoc`)
**Issue:** `mayBuild` devolve "Só um Membro ativo cria contêiner." e "Um Convidado não cria contêiner…". O autosave mostra essa frase literal na linha de situação ao salvar, renomear ou enviar um Documento à lixeira. A mensagem fala de uma ação que a pessoa não fez.
**Fix:** Dê a `mayBuild` um parâmetro `oQue` (como `recusaDeGovernanca`) ou um mapa de frases por tipo, e passe "edita Documentos" a partir de `docs.ts`.

### IN-03: "Documento movido" grava o nome do pai antigo na Atividade

**File:** `packages/dominio/src/operations/docs.ts:251-264`
**Issue:** O Registro de Atividade segue o alcance do pai ATUAL do Doc (`ocultos`/`objectId`). `before` leva o nome do pai de origem. Quem alcança só o destino lê o nome de um contêiner de origem que ele talvez não alcance (privado). É um vazamento pequeno de nome, na mesma classe que RN-ESP-15 protege.
**Fix:** Registre `before` como o nome só se o pai antigo for de alcance amplo, ou grave só o destino em `after` e o id/papel de origem fora de `before`.

### IN-04: `visibilidadePara` decide as Execuções antes de os Docs entrarem em `ocultos`

**File:** `packages/dominio/src/derive-visibilidade.ts:170-188` e `207-218`
**Issue:** As Execuções de agente e de Automação consultam `ocultos` (`ancoraOculta`, `objectId`) antes do bloco que oculta os Docs. Hoje nenhuma Execução ancora em Doc, então não há vazamento. Se um Agente ou uma Automação passar a ancorar em Doc, a Execução (`input`/`output`/`steps`, que carregam conteúdo) sairia para quem não alcança o Doc.
**Fix:** Mova o bloco dos Docs (linhas 207-218) para antes de `agentExecutions`, ou registre a dependência de ordem num comentário e num teste.

### IN-05: `linkSeguro` aceita credenciais na URL

**File:** `packages/dominio/src/link-seguro.ts:31-44`
**Issue:** `http://usuario:senha@host` passa na allowlist e vira link. Com rótulo enganoso (`[https://banco.com](https://banco.com@mal.com)`), é um vetor de phishing dentro de um Documento da equipe. Não é XSS.
**Fix:** Rejeite `url.username !== "" || url.password !== ""` para http e https.

### IN-06: Linhas de Documento que foram à lixeira junto com o contêiner ficam com "Restaurar" ligado e recusa garantida; as dicas de Espaço e Pasta não citam Documentos

**File:** `apps/web/src/app/(shell)/configuracoes/lixeira/page.tsx:102-116` e `131-141`
**Issue:** Um Doc levado pela cascata aparece como linha própria com `restorable: true`. `restoreDoc` sempre responde "<contêiner> está na lixeira. Restaure o contêiner antes." para ele. As dicas de Espaço e Pasta ("Volta com as Pastas, Listas e Tarefas…") não mencionam que os Documentos voltam junto.
**Fix:** Desligue "Restaurar" da linha de Documento cujo pai está na lixeira, com a frase do domínio. Inclua "Documentos" nas duas dicas de contêiner.

### IN-07: Renomear título na página: Enter e Escape também passam por `onBlur` (não verificado em navegador)

**File:** `apps/web/src/features/documento/pagina-do-documento.tsx:109-127`
**Issue:** `gravarTitulo` roda no Enter, no `onBlur` e (indiretamente) quando o `<input>` focado é desmontado por `setRenomeando(false)`. Em navegadores que disparam `blur` na remoção de um nó focado, o Enter pode gravar duas vezes e o Escape pode confirmar a renomeação cancelada, porque o fechamento usa o `rascunhoDoTitulo` do closure. Não há teste do Escape. Não consegui provar o comportamento sem navegador.
**Fix:** Guarde um `useRef` "cancelado" ligado no Escape e consulte-o no início de `gravarTitulo`, ou chame `gravarTitulo` só em `onBlur`/Enter depois de checar `renomeando`.

---

_Reviewed: 2026-11-27_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: deep_
