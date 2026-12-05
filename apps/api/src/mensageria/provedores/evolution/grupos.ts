/**
 * Os Grupos do WhatsApp não oficial pela Evolution (Sessão 6, 6.4.1): o `ProvedorDeGrupos` de um Canal, com o token da
 * instância dele (o mesmo `{ instancia, apikey }` do cofre que a mensageria usa). Traduz o que a Evolution 2.4 devolve
 * (o `groupMetadata` do Baileys 7) para o `GrupoDoProvedor` do domínio, e nada mais: quem decide é o domínio, quem
 * transforma a falha em resposta é o serviço (`servicos/ferramentas/grupos.ts`).
 *
 * O que vale saber da Evolution 2.4.0-rc2 (pesquisa da 6.1):
 *   - `create` devolve o grupo cru, com todos como membros; um 500 pode vir DEPOIS de o grupo existir. Nunca se repete.
 *   - `updateParticipant` devolve um status por participante: `200` entrou; `403` a privacidade da pessoa só aceita
 *     convite (`add_request`); `409` já estava; `408` saiu há pouco.
 *   - Nos grupos novos o participante vem como `…@lid`, com o telefone em `phoneNumber` quando o WhatsApp o revela. Para
 *     remover, promover e rebaixar, o provedor relê o grupo e usa o `id` EXATO do participante: montar o JID a partir do
 *     número erraria o nono dígito ou o `@lid`.
 *   - Comunidade (`isCommunity`) e Grupo de avisos (`isCommunityAnnounce`) ficam fora da lista (6.1.2, opção A).
 *
 * Nada aqui loga número, nome de grupo, token nem corpo de resposta.
 */

import type { Pool } from "pg";
import type { ConfiguracoesDoGrupo, GrupoDoProvedor, PapelDoCanal, ParticipanteDoProvedor } from "@n1/dominio";
import { mesmoNumero } from "@n1/dominio/operations/ferramentas/participantes-do-provedor";
import { lerChavesDoCofre, type ChavesDoCofre } from "../../../servicos/cofre";
import { recusa, sucesso } from "../../../servicos/crm/resultado";
import {
  criarProvedorDeGruposSimulado,
  GrupoInacessivelNoProvedor,
  numeroDoJid,
  type DesfechoDoParticipante,
  type ObterProvedorDeGrupos,
  type ProvedorDeGrupos,
} from "../../../servicos/ferramentas/provedor-de-grupos";
import { canalParaProvedor } from "../../registro";
import { lerConfiguracaoDaEvolution, type ConfiguracaoDaEvolution, type LeituraDaConfiguracao } from "./ambiente";
import { criarClienteDaEvolution, type AcaoSobreParticipantes, type ClienteDaEvolution, type GrupoDaEvolution, type ParticipanteDaEvolution } from "./cliente";
import { lerCredencialDaEvolution } from "./provedor";

/** O participante da Evolution no formato do domínio: o número quando o WhatsApp o revela (no `id` ou em `phoneNumber`). */
export function participanteDoProvedorDe(p: ParticipanteDaEvolution): ParticipanteDoProvedor {
  const numero = numeroDoJid(p.id) ?? numeroDoJid(p.phoneNumber);
  return { identificador: p.id, ...(numero === undefined ? {} : { numero }), papel: p.admin === null ? "membro" : "administrador" };
}

/** As Configurações que a resposta traz (os quatro campos nem sempre vêm: `fetchAllGroups` não traz `memberAddMode`). */
export function configuracoesDe(g: GrupoDaEvolution): Partial<ConfiguracoesDoGrupo> {
  return {
    ...(g.announce === undefined ? {} : { somenteAdministradoresEnviam: g.announce }),
    ...(g.restrict === undefined ? {} : { somenteAdministradoresEditamDados: g.restrict }),
    ...(g.joinApprovalMode === undefined ? {} : { administradoresAprovamEntrada: g.joinApprovalMode }),
    ...(g.memberAddMode === undefined ? {} : { somenteAdministradoresAdicionamParticipantes: !g.memberAddMode }),
  };
}

/** Um grupo que pode entrar na plataforma: nem a Comunidade nem o Grupo de avisos dela. */
export const ehGrupoComum = (g: GrupoDaEvolution): boolean => g.isCommunity !== true && g.isCommunityAnnounce !== true;

/** O grupo da Evolution como o domínio o grava. `papelDoCanal` só quando quem chama sabe (ao criar, o Canal administra). */
export function grupoDoProvedorDe(
  g: GrupoDaEvolution,
  extras: { readonly linkDeConvite?: string; readonly papelDoCanal?: PapelDoCanal; readonly configuracoes?: Partial<ConfiguracoesDoGrupo>; readonly criadoPeloCanal?: boolean } = {},
): GrupoDoProvedor {
  return {
    identificadorExterno: g.id,
    nome: g.subject,
    descricao: g.desc ?? "",
    configuracoes: { ...configuracoesDe(g), ...extras.configuracoes },
    participantes: (g.participants ?? []).map(participanteDoProvedorDe),
    ...(extras.papelDoCanal === undefined ? {} : { papelDoCanal: extras.papelDoCanal }),
    ...(extras.linkDeConvite === undefined ? {} : { linkDeConvite: extras.linkDeConvite }),
    ...(extras.criadoPeloCanal === true ? { criadoPeloCanal: true } : {}),
  };
}

/** A frase de um status de `updateParticipant` que não é `200`. */
export function motivoDoStatus(status: string): string {
  switch (status) {
    case "403":
      return "A privacidade da pessoa só aceita entrar por convite.";
    case "409":
      return "Já está no grupo.";
    case "408":
      return "Saiu do grupo há pouco: o WhatsApp só aceita de volta por convite.";
    case "401":
      return "O número não administra o grupo.";
    case "404":
      return "O número não está no WhatsApp.";
    default:
      return `O WhatsApp recusou (código ${status}).`;
  }
}

const ACAO: Record<"adicionar" | "remover" | "promover" | "rebaixar", AcaoSobreParticipantes> = {
  adicionar: "add",
  remover: "remove",
  promover: "promote",
  rebaixar: "demote",
};

/** O participante do grupo que é o `alvo` (o número, com ou sem o nono dígito, ou o identificador `@lid`). */
function participanteDoAlvo(g: GrupoDaEvolution, alvo: string): ParticipanteDaEvolution | undefined {
  return (g.participants ?? []).find((p) => {
    if (p.id === alvo || p.lid === alvo) return true;
    const numero = numeroDoJid(p.id) ?? numeroDoJid(p.phoneNumber);
    return numero !== undefined && mesmoNumero(numero, alvo);
  });
}

/** O status que o WhatsApp devolveu para um JID pedido (ele pode devolver o `@lid` de quem pedimos pelo número). */
function statusDe(resultado: readonly { readonly jid: string; readonly status: string }[], pedido: string, indice: number, total: number): string | undefined {
  const exato = resultado.find((r) => r.jid === pedido || (numeroDoJid(r.jid) !== undefined && numeroDoJid(pedido) !== undefined && mesmoNumero(numeroDoJid(r.jid)!, numeroDoJid(pedido)!)));
  if (exato) return exato.status;
  // Um pedido só e uma resposta só: é a dele, mesmo que o WhatsApp tenha trocado o número pelo `@lid`.
  if (total === 1 && resultado.length === 1) return resultado[0]!.status;
  return resultado.length === total ? resultado[indice]?.status : undefined;
}

const soDigitos = (numero: string) => numero.replace(/\D/g, "");

/** A imagem de uma data URL, em base64 puro (o que `updateGroupPicture` aceita). */
function base64DaImagem(dataUrl: string): string | undefined {
  const achado = /^data:image\/(?:png|jpeg|jpg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl.replace(/\s+/g, ""));
  return achado?.[1];
}

export interface CredencialDosGrupos {
  readonly instancia: string;
  readonly apikey: string;
}

export function criarProvedorDeGruposDaEvolution(cliente: ClienteDaEvolution, credencial: CredencialDosGrupos, canal: { readonly identificadorExterno: string }): ProvedorDeGrupos {
  const { instancia, apikey } = credencial;
  const doCanal = (p: ParticipanteDaEvolution) => {
    const numero = numeroDoJid(p.id) ?? numeroDoJid(p.phoneNumber);
    return numero !== undefined && mesmoNumero(numero, canal.identificadorExterno);
  };

  /**
   * O Papel do Canal num grupo que o WhatsApp MOSTROU ao número (a Evolution só lê grupo de que o número participa: fora
   * dele é 404). Pelo número quando o participante dele o revela; senão (só `@lid`), participante.
   */
  const papelPeloNumero = (g: GrupoDaEvolution): PapelDoCanal => {
    const dele = (g.participants ?? []).find(doCanal);
    return dele?.admin === "admin" || dele?.admin === "superadmin" ? "administrador" : "participante";
  };

  /**
   * 6.6.1: o número do Canal criou o grupo. O dono (`ownerPn`, ou o `owner` quando é número) decide quando o WhatsApp o
   * revela; quando o dono vem só como `@lid`, vale o participante do número ser o superadministrador (o criador). Sem
   * nenhum dos dois, não: o grupo espera alguém escolhê-lo em "Importar".
   */
  const criadoPeloCanal = (g: GrupoDaEvolution): boolean => {
    const dono = numeroDoJid(g.ownerPn) ?? numeroDoJid(g.owner);
    if (dono !== undefined) return mesmoNumero(dono, canal.identificadorExterno);
    return (g.participants ?? []).some((p) => doCanal(p) && p.admin === "superadmin");
  };

  /**
   * O grupo com o Papel do Canal e o link. `inviteCode` só responde a quem administra: quando o participante do número
   * vem só como `@lid`, a resposta dele é o que prova o Papel.
   */
  async function comPapelELink(g: GrupoDaEvolution): Promise<GrupoDoProvedor> {
    const dele = (g.participants ?? []).find(doCanal);
    const criado = criadoPeloCanal(g);
    if (dele && dele.admin === null) return grupoDoProvedorDe(g, { papelDoCanal: "participante", criadoPeloCanal: criado });
    const link = await cliente.linkDeConvite(apikey, instancia, g.id).catch(() => undefined);
    const papelDoCanal: PapelDoCanal = dele ? "administrador" : link === undefined ? "participante" : "administrador";
    return grupoDoProvedorDe(g, { papelDoCanal, criadoPeloCanal: criado, ...(link === undefined ? {} : { linkDeConvite: link }) });
  }

  return {
    async listar() {
      const grupos = await cliente.listarGrupos(apikey, instancia);
      // Sem link aqui: um `inviteCode` por grupo multiplicaria as chamadas de uma lista que só serve para escolher. A
      // importação relê cada grupo escolhido (`ler`), com o Papel provado e o link.
      return grupos.filter(ehGrupoComum).map((g) => grupoDoProvedorDe(g, { papelDoCanal: papelPeloNumero(g) }));
    },

    async ler(identificador) {
      const g = await cliente.lerGrupo(apikey, instancia, identificador);
      // A Comunidade e o Grupo de avisos dela não entram (6.1.2): para a plataforma, é como se o número não os visse.
      return g && ehGrupoComum(g) ? comPapelELink(g) : null;
    },

    async criar(pedido) {
      const criado = await cliente.criarGrupo(apikey, instancia, {
        nome: pedido.nome,
        descricao: pedido.descricao,
        participantes: pedido.participantes.map(soDigitos),
      });
      const avisos: string[] = [];
      const jid = criado.id;

      // 1. Os administradores pedidos: o WhatsApp cria todos como membros.
      const promovidos: string[] = [];
      const aPromover = pedido.administradores.map((numero) => ({ numero, participante: participanteDoAlvo(criado, numero) })).filter((x) => x.participante !== undefined);
      if (aPromover.length > 0) {
        try {
          const ids = aPromover.map((x) => x.participante!.id);
          const resultado = await cliente.atualizarParticipantes(apikey, instancia, jid, "promote", ids);
          aPromover.forEach((x, i) => {
            if (statusDe(resultado, x.participante!.id, i, ids.length) === "200") promovidos.push(x.numero);
          });
        } catch {
          // segue: o aviso abaixo diz quem não virou administrador
        }
        if (promovidos.length < aPromover.length) avisos.push("Nem todos os administradores escolhidos foram promovidos no WhatsApp.");
      }

      // 2. As Configurações que diferem do que o WhatsApp pôs ao criar. A aprovação de entrada não tem rota na Evolution.
      const aplicadas: Partial<ConfiguracoesDoGrupo> = {};
      const atuais = configuracoesDe(criado);
      const pedidas: Array<[keyof ConfiguracoesDoGrupo, () => Promise<void>]> = [
        ["somenteAdministradoresEnviam", () => cliente.mudarConfiguracaoDoGrupo(apikey, instancia, jid, pedido.configuracoes.somenteAdministradoresEnviam ? "announcement" : "not_announcement")],
        ["somenteAdministradoresEditamDados", () => cliente.mudarConfiguracaoDoGrupo(apikey, instancia, jid, pedido.configuracoes.somenteAdministradoresEditamDados ? "locked" : "unlocked")],
        ["somenteAdministradoresAdicionamParticipantes", () => cliente.mudarModoDeAdicionar(apikey, instancia, jid, pedido.configuracoes.somenteAdministradoresAdicionamParticipantes ? "admin_add" : "all_member_add")],
      ];
      for (const [chave, aplicar] of pedidas) {
        if (atuais[chave] === pedido.configuracoes[chave]) continue;
        try {
          await aplicar();
          aplicadas[chave] = pedido.configuracoes[chave];
        } catch {
          avisos.push("Uma das configurações do grupo não foi aplicada no WhatsApp.");
        }
      }

      // 3. A foto.
      if (pedido.foto !== undefined) {
        const base64 = base64DaImagem(pedido.foto);
        try {
          if (base64 === undefined) throw new Error("imagem");
          await cliente.mudarFotoDoGrupo(apikey, instancia, jid, base64);
        } catch {
          avisos.push("A foto não foi aplicada no WhatsApp.");
        }
      }

      // 4. O link de convite e o grupo como ficou (os Papéis depois de promover).
      const link = await cliente.linkDeConvite(apikey, instancia, jid).catch(() => undefined);
      if (link === undefined) avisos.push("O WhatsApp não devolveu o link de convite: sincronize o Grupo para buscá-lo.");
      const relido = await cliente.lerGrupo(apikey, instancia, jid).catch(() => undefined);
      const base: GrupoDaEvolution = relido ?? {
        ...criado,
        participants: (criado.participants ?? []).map((p) => (promovidos.some((n) => participanteDoAlvo({ ...criado, participants: [p] }, n)) ? { ...p, admin: "admin" as const } : p)),
      };
      const grupo = grupoDoProvedorDe(base, {
        papelDoCanal: "administrador",
        configuracoes: { ...configuracoesDe(criado), ...aplicadas },
        ...(link === undefined ? {} : { linkDeConvite: link }),
      });
      return { grupo, administradores: promovidos, avisos: [...new Set(avisos)] };
    },

    async participantes(identificador, acao, alvos) {
      if (acao === "adicionar") {
        const pedidos = alvos.map(soDigitos);
        const resultado = await cliente.atualizarParticipantes(apikey, instancia, identificador, "add", pedidos);
        return alvos.map((alvo, i): DesfechoDoParticipante => {
          const status = statusDe(resultado, `${pedidos[i]}@s.whatsapp.net`, i, pedidos.length);
          if (status === "200") return { alvo, ok: true };
          return { alvo, ok: false, motivo: status === undefined ? "O WhatsApp não confirmou a entrada." : motivoDoStatus(status) };
        });
      }
      // Remover, promover e rebaixar: pelo `id` exato que o grupo usa.
      const grupo = await cliente.lerGrupo(apikey, instancia, identificador);
      if (!grupo) throw new GrupoInacessivelNoProvedor();
      const encontrados = alvos.map((alvo) => ({ alvo, participante: participanteDoAlvo(grupo, alvo) }));
      const presentes = encontrados.filter((x) => x.participante !== undefined);
      const ids = presentes.map((x) => x.participante!.id);
      const resultado = ids.length > 0 ? await cliente.atualizarParticipantes(apikey, instancia, identificador, ACAO[acao], ids) : [];
      return encontrados.map(({ alvo, participante }): DesfechoDoParticipante => {
        if (!participante) {
          return acao === "remover" ? { alvo, ok: true, jaNaoEstava: true } : { alvo, ok: false, jaNaoEstava: true, motivo: "Não está mais no grupo do WhatsApp." };
        }
        const status = statusDe(resultado, participante.id, ids.indexOf(participante.id), ids.length);
        if (status === "200") return { alvo, ok: true };
        return { alvo, ok: false, motivo: status === undefined ? "O WhatsApp não confirmou." : motivoDoStatus(status) };
      });
    },

    mudarNome: (identificador, nome) => cliente.mudarNomeDoGrupo(apikey, instancia, identificador, nome),
    mudarDescricao: (identificador, descricao) => cliente.mudarDescricaoDoGrupo(apikey, instancia, identificador, descricao),

    async mudarConfiguracao(identificador, chave, valor) {
      if (chave === "somenteAdministradoresEnviam") return cliente.mudarConfiguracaoDoGrupo(apikey, instancia, identificador, valor ? "announcement" : "not_announcement");
      if (chave === "somenteAdministradoresEditamDados") return cliente.mudarConfiguracaoDoGrupo(apikey, instancia, identificador, valor ? "locked" : "unlocked");
      if (chave === "somenteAdministradoresAdicionamParticipantes") return cliente.mudarModoDeAdicionar(apikey, instancia, identificador, valor ? "admin_add" : "all_member_add");
      throw new Error("A aprovação de entrada não se muda pela Evolution.");
    },

    linkDeConvite: (identificador) => cliente.linkDeConvite(apikey, instancia, identificador),
    regenerarLink: (identificador) => cliente.revogarLinkDeConvite(apikey, instancia, identificador),
    sair: (identificador) => cliente.sairDoGrupo(apikey, instancia, identificador),
  };
}

// ── Qual provedor atende um Canal ───────────────────────────────────────────

export interface DependenciasDosGruposDoCanal {
  readonly pool: () => Pool;
  /** Padrão: `lerConfiguracaoDaEvolution()`, lido a cada chamada. */
  readonly configuracao?: () => LeituraDaConfiguracao;
  /** Padrão: `lerChavesDoCofre()`. Lançar aqui é "cofre não configurado". */
  readonly chaves?: () => ChavesDoCofre;
  /** Os testes apontam para o servidor falso. */
  readonly cliente?: (configuracao: Pick<ConfiguracaoDaEvolution, "url">) => ClienteDaEvolution;
}

/**
 * O `ProvedorDeGrupos` de um Canal: o simulado para o Canal com `conexaoSimulada` (ele só existe onde a simulação é
 * permitida), a Evolution para o WhatsApp não oficial com a credencial da instância no cofre, e a recusa para o resto.
 */
export function criarObterProvedorDeGrupos(deps: DependenciasDosGruposDoCanal): ObterProvedorDeGrupos {
  const configuracao = deps.configuracao ?? (() => lerConfiguracaoDaEvolution());
  const chaves = deps.chaves ?? (() => lerChavesDoCofre());
  const clienteDe = deps.cliente ?? ((config: Pick<ConfiguracaoDaEvolution, "url">) => criarClienteDaEvolution({ url: config.url }));

  return async (workspaceId, canal) => {
    if (canal.conexaoSimulada) return sucesso(criarProvedorDeGruposSimulado(canal));
    if (canal.provedor !== "whatsapp-nao-oficial") return recusa(409, "Este número não administra grupos.", { codigo: "SEM_GRUPOS" });
    const leitura = configuracao();
    if (!leitura.ok) return recusa(503, "A integração com o WhatsApp não está configurada neste ambiente.", { codigo: "EVOLUTION_NAO_CONFIGURADA" });
    let cofre: ChavesDoCofre;
    try {
      cofre = chaves();
    } catch {
      return recusa(503, "O cofre de credenciais não está configurado neste ambiente (COFRE_CHAVE).", { codigo: "COFRE_NAO_CONFIGURADO" });
    }
    const credencial = lerCredencialDaEvolution(await canalParaProvedor(deps.pool(), cofre, workspaceId, canal));
    if (!credencial) {
      return recusa(409, "Este número não está ligado ao WhatsApp da plataforma: conecte-o de novo em Canais.", { codigo: "CANAL_SEM_CREDENCIAL" });
    }
    return sucesso(criarProvedorDeGruposDaEvolution(clienteDe(leitura.configuracao), credencial, canal));
  };
}
