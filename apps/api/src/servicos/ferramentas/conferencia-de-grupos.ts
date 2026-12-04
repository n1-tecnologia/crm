/**
 * A conferência diária dos Grupos (Sessão 6, 6.6.2): a rede para o aviso de grupo que se perdeu. Um webhook que não chegou
 * (a api fora do ar, a Evolution reiniciando) deixaria o Grupo dizendo o contrário do WhatsApp até o próximo aviso dele.
 *
 * De hora em hora, cada Grupo ATIVO de um número não oficial real, ativo e conectado, que não foi conferido nas últimas 24 h, é
 * relido na fonte e espelhado pelo MESMO caminho do aviso (`AvisosDeGrupo.aplicar`, como um `mudou`): o mais antigo primeiro, um
 * por vez e com uma pausa entre eles, para não dar rajada na Evolution. Assim cada Grupo é conferido uma vez por dia, sem que um
 * Espaço com muitos grupos faça tudo na mesma hora.
 *
 * A Evolution que não responde não muda nada no Grupo: ele fica para a próxima rodada. Um erro que não é dela (banco, defeito
 * nosso) encerra a rodada e é registrado. Só uma instância roda por vez (`pg_try_advisory_lock`), como a conferência da
 * conexão; só sobe em `index.ts` com `GRUPOS_CONFERENCIA_ATIVA=true`.
 *
 * Nada aqui loga Espaço, Canal, grupo, número nem token: o registro leva só as contagens.
 */

import type { Pool } from "pg";
import { ErroDeProvedor } from "../../mensageria/provedor";
import { ErroDaEvolution } from "../../mensageria/provedores/evolution/cliente";
import { criarObterProvedorDeGrupos } from "../../mensageria/provedores/evolution/grupos";
import { pool as poolPadrao } from "../../persistencia/conexao";
import { criarAvisosDeGrupo, type AvisosDeGrupo } from "./avisos-do-whatsapp";

/** O número da trava consultiva: uma só conferência de Grupos por vez no banco, seja qual for a instância da api. */
const CHAVE_DA_TRAVA = "n1:conferencia-de-grupos";

/** O Grupo conferido há menos que isto fica para a próxima rodada. */
export const IDADE_PARA_CONFERIR_MS = 24 * 60 * 60 * 1000;

export interface OpcoesDaConferenciaDeGrupos {
  readonly pool?: () => Pool;
  /** Padrão: os avisos reais, com o provedor de Grupos da Evolution. */
  readonly avisos?: AvisosDeGrupo;
  readonly agora?: () => Date;
  /** Padrão 1 h. */
  readonly intervaloMs?: number;
  /** Padrão 2 min: a primeira rodada depois de `iniciar()`. */
  readonly primeiraRodadaEmMs?: number;
  /** Padrão 200: quantos Grupos por rodada. */
  readonly limite?: number;
  /** Padrão 1 s entre um Grupo e o seguinte. */
  readonly pausaEntreGruposMs?: number;
  /** Só para teste: confere apenas os Grupos deste Espaço (o banco dos testes é compartilhado entre arquivos). */
  readonly somenteDoEspaco?: string;
  /** Só contagens: nunca Espaço, Canal, grupo, número nem token. */
  readonly registrar?: (nivel: "info" | "warn" | "error", mensagem: string, dados?: Record<string, unknown>) => void;
}

export interface ResultadoDaConferenciaDeGrupos {
  /** `false` quando outra instância tinha a trava: nada foi feito. */
  readonly rodou: boolean;
  /** Grupos relidos e espelhados (inclusive os que o número não vê mais e ficaram inacessíveis). */
  readonly conferidos: number;
  /** Grupos em que o WhatsApp não respondeu: nada mudou neles. */
  readonly semResposta: number;
  /** Grupos em que a regra recusou gravar ou que o caminho do aviso deixou de lado (Canal sem provedor, por exemplo). */
  readonly naoGravados: number;
}

export interface ConferenciaDeGrupos {
  /** Agenda a conferência: a primeira em `primeiraRodadaEmMs`, depois a cada `intervaloMs`. Chamar duas vezes é no-op. */
  iniciar(): void;
  /** Para o agendamento e espera a rodada em voo (que para no próximo Grupo). */
  parar(): Promise<void>;
  rodarUmaVez(): Promise<ResultadoDaConferenciaDeGrupos>;
}

const NADA: ResultadoDaConferenciaDeGrupos = { rodou: false, conferidos: 0, semResposta: 0, naoGravados: 0 };

const esperar = (ms: number) => (ms <= 0 ? Promise.resolve() : new Promise<void>((resolver) => setTimeout(resolver, ms).unref()));

export function criarConferenciaDeGrupos(opcoes: OpcoesDaConferenciaDeGrupos = {}): ConferenciaDeGrupos {
  const pool = opcoes.pool ?? poolPadrao;
  const avisos = opcoes.avisos ?? criarAvisosDeGrupo({ pool, provedorDoCanal: criarObterProvedorDeGrupos({ pool }) });
  const agora = opcoes.agora ?? (() => new Date());
  const intervaloMs = opcoes.intervaloMs ?? 3_600_000;
  const primeiraRodadaEmMs = opcoes.primeiraRodadaEmMs ?? 120_000;
  const limite = opcoes.limite ?? 200;
  const pausaEntreGruposMs = opcoes.pausaEntreGruposMs ?? 1_000;
  const registrar = opcoes.registrar ?? (() => undefined);
  let parando = false;

  /** Os Grupos ativos de números não oficiais reais e conectados, não conferidos nas últimas 24 h, o mais antigo primeiro. */
  async function gruposParaConferir(): Promise<{ workspace_id: string; canal_id: string; identificador: string }[]> {
    const corte = new Date(agora().getTime() - IDADE_PARA_CONFERIR_MS).toISOString();
    const { rows } = await pool().query<{ workspace_id: string; canal_id: string; identificador: string }>(
      `select r.workspace_id, r.dados->>'canalId' as canal_id, r.dados->>'identificadorExterno' as identificador
         from plataforma.registros r
         join plataforma.canais c on c.workspace_id = r.workspace_id and c.id::text = r.dados->>'canalId'
        where r.colecao = 'grupos'
          and coalesce(r.dados->>'lifecycle', 'ativo') = 'ativo'
          and coalesce(r.dados->>'identificadorExterno', '') <> ''
          and c.provedor = 'whatsapp-nao-oficial' and c.estado = 'ativo' and c.conexao = 'conectada' and not c.conexao_simulada
          and ($3::text is null or r.workspace_id = $3)
          and (r.dados->'sincronizacao'->>'conferidoEm' is null or (r.dados->'sincronizacao'->>'conferidoEm')::timestamptz < $2::timestamptz)
        order by (r.dados->'sincronizacao'->>'conferidoEm')::timestamptz asc nulls first, r.workspace_id, r.id
        limit $1`,
      [limite, corte, opcoes.somenteDoEspaco ?? null],
    );
    return rows;
  }

  async function rodar(): Promise<ResultadoDaConferenciaDeGrupos> {
    let conferidos = 0;
    let semResposta = 0;
    let naoGravados = 0;
    const grupos = await gruposParaConferir();
    for (const [i, linha] of grupos.entries()) {
      if (parando) break;
      if (i > 0) await esperar(pausaEntreGruposMs);
      try {
        const resultado = await avisos.aplicar({ workspaceId: linha.workspace_id, canalId: linha.canal_id, identificadorExterno: linha.identificador, aviso: "mudou" });
        if (resultado === "grupo:conferido" || resultado === "grupo:inacessivel") conferidos += 1;
        else naoGravados += 1;
      } catch (erro) {
        // O WhatsApp não respondeu: o Grupo fica como estava e volta na próxima rodada. Outro erro é defeito nosso e sobe.
        if (erro instanceof ErroDaEvolution || erro instanceof ErroDeProvedor) {
          semResposta += 1;
          continue;
        }
        throw erro;
      }
    }
    return { rodou: true, conferidos, semResposta, naoGravados };
  }

  async function rodarUmaVez(): Promise<ResultadoDaConferenciaDeGrupos> {
    const cliente = await pool().connect();
    try {
      const { rows } = await cliente.query<{ ok: boolean }>("select pg_try_advisory_lock(hashtext($1)) as ok", [CHAVE_DA_TRAVA]);
      if (!rows[0]?.ok) return NADA;
      try {
        const resultado = await rodar();
        if (resultado.conferidos + resultado.semResposta + resultado.naoGravados > 0) {
          registrar("info", "conferência dos Grupos concluída", {
            conferidos: resultado.conferidos,
            semResposta: resultado.semResposta,
            naoGravados: resultado.naoGravados,
          });
        }
        return resultado;
      } finally {
        await cliente.query("select pg_advisory_unlock(hashtext($1))", [CHAVE_DA_TRAVA]);
      }
    } finally {
      cliente.release();
    }
  }

  let temporizador: ReturnType<typeof setInterval> | undefined;
  let primeira: ReturnType<typeof setTimeout> | undefined;
  let emVoo: Promise<void> | undefined;

  function dispararRodada(): void {
    if (emVoo) return;
    emVoo = rodarUmaVez()
      .then(() => undefined)
      .catch((erro: unknown) => {
        registrar("error", "conferência dos Grupos falhou", { erro: erro instanceof Error ? erro.name : "erro" });
      })
      .finally(() => {
        emVoo = undefined;
      });
  }

  return {
    iniciar() {
      if (temporizador) return;
      parando = false;
      temporizador = setInterval(dispararRodada, intervaloMs);
      temporizador.unref();
      primeira = setTimeout(dispararRodada, primeiraRodadaEmMs);
      primeira.unref();
    },
    async parar() {
      parando = true;
      if (temporizador) clearInterval(temporizador);
      if (primeira) clearTimeout(primeira);
      temporizador = undefined;
      primeira = undefined;
      await emVoo;
    },
    rodarUmaVez,
  };
}
