/**
 * Sessão 6 (6.4.1): o que o serviço de Grupos pede ao WhatsApp, na forma do domínio. O serviço nunca fala com a Evolution
 * direto: pede um `ProvedorDeGrupos` para o Canal (`ObterProvedorDeGrupos`) e trabalha com `GrupoDoProvedor`.
 *
 * Duas implementações:
 *   - a da Evolution (`mensageria/provedores/evolution/grupos.ts`), com o token da instância do Canal tirado do cofre;
 *   - a simulada (abaixo), SÓ para Canal com `conexaoSimulada = true` (a mesma regra do provedor de teste da mensageria,
 *     D-16-03): grava os grupos na memória do processo, para a tela ser exercitada sem um celular. Um Canal real nunca
 *     cai nela.
 *
 * Toda chamada pode lançar: quem traduz a falha em resposta HTTP é o serviço (`grupos.ts`), que sabe se o gesto é
 * ambíguo (criar: o grupo pode existir) ou não.
 */

import { randomBytes } from "node:crypto";
import type { Canal } from "@n1/dominio/crm/canais";
import type { ConfiguracoesDoGrupo, GrupoDoProvedor, ParticipanteDoProvedor } from "@n1/dominio";
import { gruposDoDemoNoProvedor } from "@n1/dominio/operations/ferramentas/provedor-simulado";
import { mesmoNumero } from "@n1/dominio/operations/ferramentas/participantes-do-provedor";
import type { ResultadoCrm } from "../crm/resultado";

export type AcaoSobreParticipante = "adicionar" | "remover" | "promover" | "rebaixar";

/** O desfecho de um participante numa ação: `alvo` é o número (ou o identificador `@lid`) que o serviço pediu. */
export interface DesfechoDoParticipante {
  readonly alvo: string;
  readonly ok: boolean;
  /** Na recusa, a frase para a pessoa (a privacidade exige convite, já está no grupo…). */
  readonly motivo?: string;
  /** Remover quem o WhatsApp já não mostra no grupo: não é erro, a Participação pode ser encerrada. */
  readonly jaNaoEstava?: boolean;
}

export interface PedidoDeGrupoAoProvedor {
  readonly nome: string;
  readonly descricao: string;
  /** Os números dos participantes (o Canal não entra: é quem cria). */
  readonly participantes: readonly string[];
  /** Os que, além de entrar, administram (o WhatsApp cria todos como membros: o provedor promove depois). */
  readonly administradores: readonly string[];
  readonly configuracoes: ConfiguracoesDoGrupo;
  /** A foto, como data URL de imagem. */
  readonly foto?: string;
}

export interface GrupoNovoNoProvedor {
  readonly grupo: GrupoDoProvedor;
  /** Os números pedidos como administradores que o WhatsApp de fato promoveu. */
  readonly administradores: readonly string[];
  /** Os passos depois de criar que não deram certo (promover, configurações, foto, link). O grupo existe mesmo assim. */
  readonly avisos: readonly string[];
}

export interface ProvedorDeGrupos {
  /** Os grupos do número que podem entrar na plataforma: Comunidades e Grupos de avisos ficam de fora (6.1.2, opção A). */
  listar(): Promise<GrupoDoProvedor[]>;
  /** Um grupo; `null` quando o WhatsApp não o mostra mais ao número. */
  ler(identificador: string): Promise<GrupoDoProvedor | null>;
  /** Cria o grupo. Lança se a criação falhou ou ficou ambígua; os passos seguintes viram `avisos`. */
  criar(pedido: PedidoDeGrupoAoProvedor): Promise<GrupoNovoNoProvedor>;
  /** Um desfecho por alvo, na ordem pedida. */
  participantes(identificador: string, acao: AcaoSobreParticipante, alvos: readonly string[]): Promise<DesfechoDoParticipante[]>;
  mudarNome(identificador: string, nome: string): Promise<void>;
  mudarDescricao(identificador: string, descricao: string): Promise<void>;
  mudarConfiguracao(identificador: string, chave: keyof ConfiguracoesDoGrupo, valor: boolean): Promise<void>;
  /** O endereço atual do convite; `undefined` quando o número não o vê. */
  linkDeConvite(identificador: string): Promise<string | undefined>;
  /** Invalida o convite e devolve o novo endereço. */
  regenerarLink(identificador: string): Promise<string>;
  sair(identificador: string): Promise<void>;
}

/** O WhatsApp não mostra mais o grupo ao número (saiu, foi removido, o grupo acabou): a plataforma precisa sincronizá-lo. */
export class GrupoInacessivelNoProvedor extends Error {
  constructor() {
    super("O WhatsApp não mostra mais este grupo ao número.");
    this.name = "GrupoInacessivelNoProvedor";
  }
}

/** O provedor de Grupos de um Canal, ou a recusa (integração não configurada, Canal sem credencial…). */
export type ObterProvedorDeGrupos = (workspaceId: string, canal: Canal) => Promise<ResultadoCrm<ProvedorDeGrupos>>;

/** O número de um participante, só dígitos com `+`, a partir do JID (`5511…@s.whatsapp.net`). `@lid` não é número. */
export function numeroDoJid(jid: string | undefined): string | undefined {
  if (jid === undefined || !jid.endsWith("@s.whatsapp.net")) return undefined;
  const digitos = (jid.split("@")[0] ?? "").split(":")[0]!.replace(/\D/g, "");
  return digitos === "" ? undefined : `+${digitos}`;
}

// ── O simulado (só Canal com `conexaoSimulada`) ─────────────────────────────

interface GrupoSimulado {
  identificadorExterno: string;
  nome: string;
  descricao: string;
  configuracoes: ConfiguracoesDoGrupo;
  participantes: ParticipanteDoProvedor[];
  link: string;
  noGrupo: boolean;
}

/** Por Canal: os grupos que o simulado conhece. Começa com os do demo (os mesmos dos testes do domínio). */
const SIMULADOS = new Map<string, Map<string, GrupoSimulado>>();

const codigo = () => randomBytes(12).toString("base64url").replace(/[^A-Za-z0-9]/g, "").slice(0, 16).padEnd(16, "x");

function gruposDoCanalSimulado(canal: Pick<Canal, "id" | "identificadorExterno">): Map<string, GrupoSimulado> {
  let grupos = SIMULADOS.get(canal.id);
  if (!grupos) {
    grupos = new Map();
    for (const g of gruposDoDemoNoProvedor(canal)) {
      grupos.set(g.identificadorExterno, {
        identificadorExterno: g.identificadorExterno,
        nome: g.nome,
        descricao: g.descricao,
        configuracoes: { somenteAdministradoresEnviam: false, somenteAdministradoresEditamDados: true, administradoresAprovamEntrada: false, somenteAdministradoresAdicionamParticipantes: false, ...g.configuracoes },
        participantes: [...g.participantes],
        link: g.linkDeConvite ?? `https://chat.whatsapp.com/${codigo()}`,
        noGrupo: true,
      });
    }
    SIMULADOS.set(canal.id, grupos);
  }
  return grupos;
}

/** Esquece os grupos simulados (testes). */
export function reiniciarGruposSimulados(): void {
  SIMULADOS.clear();
}

export function criarProvedorDeGruposSimulado(canal: Pick<Canal, "id" | "identificadorExterno">): ProvedorDeGrupos {
  const grupos = () => gruposDoCanalSimulado(canal);
  const doCanal = (p: ParticipanteDoProvedor) => p.numero !== undefined && mesmoNumero(p.numero, canal.identificadorExterno);
  const comoDoProvedor = (g: GrupoSimulado): GrupoDoProvedor => {
    const administra = g.participantes.some((p) => doCanal(p) && p.papel === "administrador");
    return {
      identificadorExterno: g.identificadorExterno,
      nome: g.nome,
      descricao: g.descricao,
      configuracoes: { ...g.configuracoes },
      participantes: g.participantes.map((p) => ({ ...p })),
      papelDoCanal: !g.noGrupo ? "ausente" : administra ? "administrador" : "participante",
      ...(administra ? { linkDeConvite: g.link } : {}),
    };
  };
  const exigir = (identificador: string): GrupoSimulado => {
    const g = grupos().get(identificador);
    if (!g || !g.noGrupo) throw new GrupoInacessivelNoProvedor();
    return g;
  };

  return {
    async listar() {
      return [...grupos().values()].filter((g) => g.noGrupo).map(comoDoProvedor);
    },
    async ler(identificador) {
      const g = grupos().get(identificador);
      return g && g.noGrupo ? comoDoProvedor(g) : null;
    },
    async criar(pedido) {
      const identificadorExterno = `120363${String(Date.now()).slice(-9)}${String(grupos().size).padStart(3, "0")}@g.us`;
      const g: GrupoSimulado = {
        identificadorExterno,
        nome: pedido.nome,
        descricao: pedido.descricao,
        configuracoes: { ...pedido.configuracoes },
        participantes: [
          { identificador: `${canal.identificadorExterno.replace(/\D/g, "")}@s.whatsapp.net`, numero: canal.identificadorExterno, papel: "administrador" },
          ...pedido.participantes.map((n) => ({
            identificador: `${n.replace(/\D/g, "")}@s.whatsapp.net`,
            numero: n,
            papel: pedido.administradores.some((a) => mesmoNumero(a, n)) ? ("administrador" as const) : ("membro" as const),
          })),
        ],
        link: `https://chat.whatsapp.com/${codigo()}`,
        noGrupo: true,
      };
      grupos().set(identificadorExterno, g);
      return { grupo: comoDoProvedor(g), administradores: [...pedido.administradores], avisos: [] };
    },
    async participantes(identificador, acao, alvos) {
      const g = exigir(identificador);
      return alvos.map((alvo): DesfechoDoParticipante => {
        const achado = g.participantes.find((p) => p.identificador === alvo || (p.numero !== undefined && mesmoNumero(p.numero, alvo)));
        if (acao === "adicionar") {
          if (achado) return { alvo, ok: false, motivo: "Já está no grupo." };
          g.participantes.push({ identificador: `${alvo.replace(/\D/g, "")}@s.whatsapp.net`, numero: alvo, papel: "membro" });
          return { alvo, ok: true };
        }
        if (!achado) return { alvo, ok: acao === "remover", jaNaoEstava: true, ...(acao === "remover" ? {} : { motivo: "Não está no grupo." }) };
        g.participantes =
          acao === "remover"
            ? g.participantes.filter((p) => p !== achado)
            : g.participantes.map((p) => (p === achado ? { ...p, papel: acao === "promover" ? ("administrador" as const) : ("membro" as const) } : p));
        return { alvo, ok: true };
      });
    },
    async mudarNome(identificador, nome) {
      exigir(identificador).nome = nome;
    },
    async mudarDescricao(identificador, descricao) {
      exigir(identificador).descricao = descricao;
    },
    async mudarConfiguracao(identificador, chave, valor) {
      exigir(identificador).configuracoes[chave] = valor;
    },
    async linkDeConvite(identificador) {
      return exigir(identificador).link;
    },
    async regenerarLink(identificador) {
      const g = exigir(identificador);
      g.link = `https://chat.whatsapp.com/${codigo()}`;
      return g.link;
    },
    async sair(identificador) {
      exigir(identificador).noGrupo = false;
    },
  };
}
