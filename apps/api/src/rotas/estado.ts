/**
 * `GET /estado` — a carga inicial do Espaço de Trabalho (D-04): decorre de
 * D-DEC-01 (hidratar o `DataState` inteiro) e não foi rediscutido. Reaproveita
 * `hidratar()` (`../persistencia/repositorio.ts`), já testado contra o banco
 * real (PERS-01) — esta rota só traduz `EstadoHidratado` para o corpo HTTP
 * que `apps/web/src/dados/transporte.ts` espera.
 *
 * Sem schema de resposta zod: o `DataState` inteiro chega a ~475 KB — validar
 * isso contra um schema custaria mais do que protege; o `JSON.stringify`
 * padrão do Fastify basta.
 *
 * `GET /anexos/:fileId/url` — Plan 02-19: o navegador autenticado do
 * `apps/web` não recebia caminho para baixar um Arquivo por URL assinada
 * (`urlDeDownload`, `servicos/storage-uploads.ts`, só chamado hoje pelo
 * contrato `automation/` do Plan 02-13). Vive neste mesmo módulo — não em
 * `app.ts` nem em arquivo próprio — porque `rotasDeEstado` já está
 * registrada na raiz e já herda `registrarAutenticacao`: nenhum outro
 * plano da mesma onda precisa tocar `app.ts` por causa desta rota. Sempre
 * gera uma URL nova (nunca reaproveita); nunca devolve o caminho do
 * objeto no Storage — só `{ url, expiresAt }`, e `expiresAt` não é lido
 * de volta por nenhuma tela hoje (T-02-14).
 */

import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { WorkspaceFile } from "@n1/dominio";
import { membroVeArquivo } from "@n1/dominio/derive-visibilidade";
import { inativosDe, ordensDaFatia } from "@n1/dominio/fatias-do-estado";
import { arquivoSemConteudo } from "@n1/dominio/operations/anexos-enviados";
import { pool } from "../persistencia/conexao";
import { lerEspaco, lerEspacoParaMembro } from "../persistencia/leitura-do-espaco";
import { responderComMedida } from "./leitura-medida";
import { criarLeituraDeTarefas } from "../servicos/tarefas/leitura";
import { urlDeDownload } from "../servicos/storage-uploads";

/**
 * `parte` diz o que pedir do que saiu da carga normal (D-18-09): os contêineres (a árvore da Lixeira e do Arquivo), as
 * Tarefas de UMA Lista (abrir uma Lista com arquivadas) ou tudo. `.strict()`: qualquer outra chave é 400 antes do serviço.
 */
const QUERY_DE_INATIVOS = z
  .object({
    parte: z.enum(["conteineres", "lista", "tudo"]).default("tudo"),
    lista: z.string().min(1).max(64).optional(),
  })
  .strict();

export async function rotasDeEstado(app: FastifyInstance): Promise<void> {
  app.get("/estado", async (request, reply) => {
    const inicio = performance.now();
    const cliente = await pool().connect();
    try {
      // Fase 18 (D-18-11): a leitura vai ao banco UMA vez e, com a revisão do Espaço igual à guardada no processo, usa o
      // estado guardado (`CACHE_DO_ESPACO=off` volta à leitura direta). O corpo é o mesmo nos dois caminhos.
      const leitura = await lerEspacoParaMembro(cliente, request.membro.workspaceId, request.membro.id);
      // O Canal não vem aqui (15-33): ele só existe em `plataforma.canais` e a tela o lê por `GET /canais`.
      // PRIV-03 — o Membro recebe só o que alcança (B38): contêiner privado
      // sem concessão, e as Tarefas dele, não saem do servidor. `sequencia` é
      // o contador de ids do estado INTEIRO, para a cópia local gerar os
      // mesmos ids que o servidor vai gerar (ver `maiorIdDe`).
      // D-18-13: a linha `"leitura medida"` sai no log do servidor (nunca no corpo nem em cabeçalho).
      return responderComMedida(
        request,
        reply,
        "GET /estado",
        {
          // Fase 18, D-18-09: sem o que está arquivado ou na lixeira (pelo ciclo EFETIVO); quem precisa disso pede a
          // `GET /estado/inativos`. `sequencia` segue sendo a do Espaço INTEIRO.
          data: leitura.ativo.estado,
          revisao: leitura.revisao,
          ordens: leitura.ativo.ordens,
          sequencia: leitura.sequencia,
          sessao: { memberId: request.membro.id },
        },
        leitura.medicao,
        inicio,
      );
    } finally {
      cliente.release();
    }
  });

  // Fase 18 (D-18-01, Degrau 2) — a estrutura do Espaço: o estado ativo SEM Tarefas (só as compartilhadas com o Membro,
  // D-18-07) e sem Atividade de Tarefa; as Tarefas vêm por `GET /listas/:listId/tarefas`. O recorte sai do MESMO cache de
  // `GET /estado` e da MESMA `visibilidadePara`; `GET /estado` segue no ar (sem os inativos) para o modo inteiro (D-18-11); a api sobe antes da web.
  const tarefas = criarLeituraDeTarefas();
  const rotas = app.withTypeProvider<ZodTypeProvider>();
  rotas.get("/estado/estrutura", { schema: { querystring: z.object({}).strict() } }, async (request, reply) => {
    const inicio = performance.now();
    const { corpo, medicao } = await tarefas.estrutura(request.membro);
    return responderComMedida(request, reply, "GET /estado/estrutura", corpo, medicao, inicio);
  });

  // Fase 18 (D-18-09) — o que saiu de `GET /estado`, sob demanda. O corte de ciclo de vida roda sobre o estado que o
  // Membro já alcança (`leitura.visivel`), nunca sobre o inteiro: o acesso vem antes. Sem SQL e sem regra aqui.
  rotas.get("/estado/inativos", { schema: { querystring: QUERY_DE_INATIVOS } }, async (request, reply) => {
    const inicio = performance.now();
    const { parte, lista } = request.query;
    if (parte === "lista" && lista === undefined) {
      return reply.status(400).send({ ok: false, error: "Diga qual Lista.", codigo: "VALOR_INVALIDO" });
    }
    const cliente = await pool().connect();
    try {
      const leitura = await lerEspacoParaMembro(cliente, request.membro.workspaceId, request.membro.id);
      // Lista oculta e Lista inexistente respondem o MESMO 404: a resposta não é um oráculo de existência (T-18-15).
      if (parte === "lista" && !leitura.visivel.lists.some((l) => l.id === lista)) {
        return reply.status(404).send({ ok: false, error: "Lista não encontrada.", codigo: "NAO_ENCONTRADO" });
      }
      const colecoes = inativosDe(leitura.visivel, parte, lista);
      return responderComMedida(
        request,
        reply,
        "GET /estado/inativos",
        {
          ok: true,
          revisao: leitura.revisao,
          sequencia: leitura.sequencia,
          fatia: { colecoes, ordens: ordensDaFatia(leitura.ordens, colecoes) },
        },
        leitura.medicao,
        inicio,
      );
    } finally {
      cliente.release();
    }
  });

  // Checklist E2 — a tela não via sozinha o que a ponte e o `automation/`
  // gravam. Ela pergunta só a revisão do Espaço (um número, uma linha) e, se
  // o servidor está à frente, recarrega o `/estado` inteiro. Sem Espaço
  // gravado, revisão 0: não há o que recarregar.
  app.get("/estado/revisao", async (request) => {
    const { rows } = await pool().query<{ revisao: string }>("select revisao from plataforma.workspaces where workspace_id = $1", [
      request.membro.workspaceId,
    ]);
    return { revisao: Number(rows[0]?.revisao ?? 0) };
  });

  app.get<{ Params: { fileId: string } }>("/anexos/:fileId/url", async (request, reply) => {
    const cliente = await pool().connect();
    try {
      // POSC-08 — autorização por Tarefa: quem vê alguma Tarefa que carrega o
      // Arquivo baixa; quem não vê nenhuma recebe 404, como se ele não
      // existisse (a mesma leitura que recorta `GET /estado`). Um Arquivo que
      // nenhuma Tarefa carrega continua aberto a quem tem sessão no Espaço.
      const { estado: { state } } = await lerEspaco(cliente, request.membro.workspaceId);
      const arquivo: WorkspaceFile | undefined = state.files.find((f) => f.id === request.params.fileId);
      if (!arquivo || !membroVeArquivo(state, request.membro.id, arquivo.id)) {
        reply.code(404);
        return { error: "Anexo não encontrado." };
      }
      // FUND-07 — anexo de protótipo (`legado/<id>`): nada subiu, não há URL a assinar.
      if (arquivoSemConteudo(arquivo)) {
        reply.code(409);
        return { error: "Este anexo foi gravado sem conteúdo, antes do envio real: não há o que baixar." };
      }
      const gerado = await urlDeDownload(arquivo.objectKey);
      return { url: gerado.downloadUrl, expiresAt: gerado.expiresAt.toISOString() };
    } finally {
      cliente.release();
    }
  });
}
