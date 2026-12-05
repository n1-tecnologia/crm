/**
 * A Mensagem ao Grupo (Sessão 6, 6.6.5): o que a pessoa escreve na aba de conversa do Grupo (ou no aviso de uma Comunidade)
 * sai pelo WhatsApp do Canal do Grupo, pela mesma fila de saída de toda Mensagem do CRM.
 *
 *   1. CONFERE fora de transação a regra do Grupo (`conferirEnvioAoGrupo`: Membro ativo, Grupo fora da lixeira, Canal ainda no
 *      grupo, "só administradores enviam") e a permissão de enviar Mensagem do CRM;
 *   2. numa transação: acha a Conversa do (Grupo, Canal), travada, ou abre uma (aberta quando o Canal atende Grupos na Caixa,
 *      resolvida quando não); grava a Mensagem `enviada` com o status inicial de sempre (`pendente`, B69); grava
 *      `mensagem.enviar.v1` no outbox (o Canal fora do ar deixa a Mensagem guardada, sem evento) e avisa as abas.
 *
 * A entrega manda ao identificador do grupo (`entregar-mensagem.ts`, destino `grupo`), e só a Evolution o aceita. Nesta passada
 * só texto: anexo, citação e modelo continuam fora do Grupo.
 *
 * Nada aqui loga o texto nem o identificador do grupo.
 */

import type { Pool, PoolClient } from "pg";
import { situacaoDaConversaDeGrupoNova, type Conversa } from "@n1/dominio/crm/conversas";
import { statusInicialDeEnvio, type Mensagem } from "@n1/dominio/crm/mensagens";
import { conferirEnvioAoGrupo } from "@n1/dominio/operations/ferramentas/grupos";
import { avisarCrm } from "../../mensageria/avisar";
import { enfileirarEnvio } from "../../mensageria/fila-de-saida";
import type { MembroDaSessao } from "../../plugins/autenticacao";
import { criarRepositorioDeCanaisPg } from "../../repositorios/crm/canais";
import { criarRepositorioDeConversasPg } from "../../repositorios/crm/conversas";
import { criarRepositorioDeMensagensPg } from "../../repositorios/crm/mensagens";
import { exigir, type AcessoAoCrm } from "../crm/acesso";
import { FRASES_DE_CONVERSAS } from "../crm/conversas";
import { recusa, sucesso, type ResultadoCrm } from "../crm/resultado";
import { comTransacao } from "../crm/transacao";
import { lerParaConferir, recusaDoDominio } from "./grupos";

export interface MensagemAoGrupoEnviada {
  readonly conversa: Conversa;
  readonly mensagem: Mensagem;
}

export interface ServicoDeMensagemAoGrupo {
  enviar(membro: MembroDaSessao, grupoId: string, entrada: { readonly conteudo: string }): Promise<ResultadoCrm<MensagemAoGrupoEnviada>>;
}

export interface DependenciasDaMensagemAoGrupo {
  readonly pool: () => Pool;
  readonly acesso: AcessoAoCrm;
  /** Injeção só para teste. */
  readonly enfileirar?: typeof enfileirarEnvio;
}

export function criarServicoDeMensagemAoGrupo(deps: DependenciasDaMensagemAoGrupo): ServicoDeMensagemAoGrupo {
  const enfileirar = deps.enfileirar ?? enfileirarEnvio;
  return {
    async enviar(membro, grupoId, entrada) {
      const negado = await exigir(deps.acesso, membro, "enviar", "mensagem");
      if (negado) return { ok: false, ...negado };

      const { state, crm } = await lerParaConferir(deps.pool, membro.workspaceId);
      const conferido = conferirEnvioAoGrupo(state, membro.id, grupoId, entrada, crm);
      if (!conferido.ok) return recusaDoDominio(conferido);
      const { grupo, canalId } = conferido.value;

      return comTransacao(
        deps.pool,
        async (cliente: PoolClient) => {
          const workspaceId = membro.workspaceId;
          const canal = await criarRepositorioDeCanaisPg(cliente).obter(workspaceId, canalId);
          if (!canal || canal.estado === "arquivado") {
            return recusa<never>(409, "O Canal do Grupo está arquivado.", { codigo: "CANAL_ARQUIVADO" });
          }

          const conversas = criarRepositorioDeConversasPg(cliente);
          const conversa =
            (await conversas.doGrupo(workspaceId, grupo.id, canal.id, { travar: true })) ??
            (await conversas.inserir(workspaceId, {
              canalId: canal.id,
              contatoId: null,
              grupoId: grupo.id,
              situacao: situacaoDaConversaDeGrupoNova(canal.gruposHabilitados),
              titulo: grupo.nome,
              filaId: canal.filaPadraoId,
              atribuido: null,
              participantes: [],
              criadoPor: { tipo: "member", id: membro.id },
            }));

          const mensagem = await criarRepositorioDeMensagensPg(cliente).inserir(workspaceId, {
            conversaId: conversa.id,
            canalId: canal.id,
            direcao: "enviada",
            ator: { tipo: "member", id: membro.id },
            conteudo: entrada.conteudo,
            statusEntrega: statusInicialDeEnvio(canal.conexao),
          });
          // 3.7.1: o evento nasce no mesmo cliente; se a transação desfizer, a Mensagem e o evento vão embora juntos.
          await enfileirar(cliente, workspaceId, mensagem, canal);
          await avisarCrm(cliente, { workspaceId, tipo: "mensagem.nova", conversaId: conversa.id, mensagemId: mensagem.id });
          return sucesso({ conversa, mensagem });
        },
        FRASES_DE_CONVERSAS,
      );
    },
  };
}
