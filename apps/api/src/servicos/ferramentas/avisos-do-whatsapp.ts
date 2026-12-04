/**
 * Os avisos de grupo do WhatsApp (Sessão 6, 6.6.1): o processador de entrada recebe da Evolution que um grupo do número
 * mudou (`groups.upsert`, `groups.update`, `group-participants.update`) e chama `aplicar`. O aviso é só um aviso: como a
 * conexão da Sessão 4, nada do corpo do webhook vira dado. O grupo é RELIDO na fonte (`ProvedorDeGrupos.ler`, com o token
 * da instância do Canal) e só o que o WhatsApp mostra é gravado, pelo Sistema:
 *
 *   - o grupo que já está na plataforma, no mesmo número, é espelhado (`espelharGrupoPeloProvedor`): nome, descrição,
 *     configurações, participantes, Papel do número e link. O grupo que o número não vê mais fica inacessível;
 *   - o grupo novo só entra sozinho quando o aviso é `entrou` e o WhatsApp mostra que o número o criou
 *     (`importarGrupoPeloProvedor`). O grupo em que outra pessoa pôs o número espera alguém escolhê-lo em "Importar";
 *   - `lista` (o WhatsApp releu todos os grupos, a cada "Importar grupos") não diz que algo mudou: o grupo conferido na
 *     última hora não é relido, e o resto fica para a conferência diária.
 *
 * O resultado é uma etiqueta curta para `webhooks_recebidos.resultado` (sem nome, número nem identificador). Uma exceção
 * do WhatsApp (rede, tempo esgotado) sobe: a linha da fila volta a `pendente` e é tentada de novo, e reaplicar é inofensivo
 * (espelhar é idempotente e importar não duplica).
 */

import type { Pool } from "pg";
import { espelharGrupoPeloProvedor, grupoPeloIdentificador, importarGrupoPeloProvedor } from "@n1/dominio/operations/ferramentas/grupos";
import { numerosAResolver } from "@n1/dominio/operations/ferramentas/participacoes";
import type { AvisoDeGrupo } from "../../mensageria/provedor";
import { gravarGestoDeGrupo, lerParaConferir } from "./grupos";
import type { ObterProvedorDeGrupos } from "./provedor-de-grupos";

/** O grupo conferido há menos que isto não é relido por um aviso `lista`. */
export const INTERVALO_MINIMO_DA_LISTA_MS = 60 * 60 * 1000;

export interface AvisoDeGrupoRecebido {
  readonly workspaceId: string;
  readonly canalId: string;
  readonly identificadorExterno: string;
  readonly aviso: AvisoDeGrupo;
}

export interface AvisosDeGrupo {
  /** Aplica o aviso e devolve a etiqueta do que aconteceu (`grupo:conferido`, `grupo:importado`, `ignorado:…`). */
  aplicar(aviso: AvisoDeGrupoRecebido): Promise<string>;
}

export interface DependenciasDosAvisosDeGrupo {
  readonly pool: () => Pool;
  readonly provedorDoCanal: ObterProvedorDeGrupos;
  readonly agora?: () => Date;
}

export function criarAvisosDeGrupo(deps: DependenciasDosAvisosDeGrupo): AvisosDeGrupo {
  const agora = deps.agora ?? (() => new Date());

  return {
    async aplicar({ workspaceId, canalId, identificadorExterno, aviso }) {
      const { state, crm } = await lerParaConferir(deps.pool, workspaceId);
      const canal = crm.canais.find((c) => c.id === canalId);
      if (!canal || canal.estado !== "ativo") return "ignorado:grupo_sem_canal_ativo";
      const grupo = grupoPeloIdentificador(state, identificadorExterno);
      // O mesmo grupo pode ter dois números do Espaço: quem o administra na plataforma é o número dele, e só o aviso
      // desse número o relê (o do outro chegaria duas vezes).
      if (grupo && grupo.canalId !== canalId) return "ignorado:grupo_de_outro_numero";
      if (grupo?.lifecycle === "naLixeira") return "ignorado:grupo_na_lixeira";
      if (!grupo && aviso !== "entrou") return "ignorado:grupo_nao_importado";
      if (grupo && aviso === "lista") {
        const conferidoEm = grupo.sincronizacao.conferidoEm ? Date.parse(grupo.sincronizacao.conferidoEm) : Number.NaN;
        if (Number.isFinite(conferidoEm) && agora().getTime() - conferidoEm < INTERVALO_MINIMO_DA_LISTA_MS) return "ignorado:grupo_conferido_ha_pouco";
      }

      const provedor = await deps.provedorDoCanal(workspaceId, canal);
      if (!provedor.ok) return `ignorado:grupo_sem_provedor:${provedor.codigo ?? provedor.status}`;
      const remoto = await provedor.valor.ler(identificadorExterno);

      if (grupo) {
        const grupoId = grupo.id;
        const r = await gravarGestoDeGrupo({ workspaceId }, {
          numeros: (s, c) => numerosAResolver("espelharGrupoPeloProvedor", s, [grupoId, remoto], c),
          canalId,
          operacao: (s, c) => espelharGrupoPeloProvedor(s, grupoId, remoto, c),
        });
        if (!r.ok) return `grupo:recusado:${r.codigo ?? r.status}`;
        return remoto ? "grupo:conferido" : "grupo:inacessivel";
      }

      if (!remoto) return "ignorado:grupo_inacessivel";
      if (remoto.criadoPeloCanal !== true) return "ignorado:grupo_de_outra_pessoa";
      const r = await gravarGestoDeGrupo({ workspaceId }, {
        numeros: (s, c) => numerosAResolver("importarGrupoPeloProvedor", s, [canalId, remoto], c),
        canalId,
        operacao: (s, c) => importarGrupoPeloProvedor(s, canalId, remoto, c),
      });
      if (!r.ok) return `grupo:recusado:${r.codigo ?? r.status}`;
      return r.valor.valor === undefined ? "ignorado:grupo_ja_existia" : "grupo:importado";
    },
  };
}
