/**
 * (22, 7.2) — o que cada Canal admite em Ativos de Canal. Os LIMITES (Capacidade do Grupo, tamanho do nome) são do Tipo
 * de Canal; o que o Canal FAZ depende do provedor dele (Sessão 6, 6.2.1), no mesmo molde de `capacidadesDoCanal`
 * (`crm/capacidades.ts`): parte do Tipo e sobrepõe pelo provedor.
 *
 *   - `whatsapp-nao-oficial` (Evolution): administra Grupos. Comunidades e Pedidos de Entrada existem no protocolo do
 *     WhatsApp e ficam previstos aqui, mas a Evolution 2.4.0 não tem rota para eles: a api não os liga e a tela os
 *     esconde (decisão 6.1.2, opção A). Não publica Flows (recurso da Cloud API).
 *   - `whatsapp-cloud` (API oficial): publica Flows; não administra Grupos nem Comunidades. A Groups API da Meta (até 8
 *     participantes, só por convite) não serve aos Grupos das Ferramentas.
 */

import type { ChannelType, ProvedorDeCanal } from "../../types";

export interface CapacidadesDeAtivos {
  readonly gruposAdministraveis: boolean;
  readonly comunidades: boolean;
  readonly formulariosInterativos: boolean;
  /** Limite de participantes do provedor (24, 6). */
  readonly capacidadeDoGrupo: number;
  /** Incluindo o Grupo de avisos (25, 6). */
  readonly limiteDeGruposPorComunidade: number;
  readonly limiteDoNome: number;
  readonly limiteDaDescricao: number;
  /** Versão de esquema do provedor que o catálogo de Componentes segue (23, 6.2). */
  readonly versaoDeEsquemaDoFlow: string;
}

const NENHUMA: CapacidadesDeAtivos = {
  gruposAdministraveis: false,
  comunidades: false,
  formulariosInterativos: false,
  capacidadeDoGrupo: 0,
  limiteDeGruposPorComunidade: 0,
  limiteDoNome: 100,
  limiteDaDescricao: 2048,
  versaoDeEsquemaDoFlow: "",
};

/** Os limites e o máximo que o Tipo admite. O que o Canal faz de fato sai de `capacidadesDeAtivosDoCanal`. */
export const CAPACIDADES_DE_ATIVOS: Record<ChannelType, CapacidadesDeAtivos> = {
  whatsapp: {
    gruposAdministraveis: true,
    comunidades: true,
    formulariosInterativos: true,
    capacidadeDoGrupo: 1024,
    limiteDeGruposPorComunidade: 100,
    limiteDoNome: 100,
    limiteDaDescricao: 2048,
    versaoDeEsquemaDoFlow: "7.3",
  },
  instagram: NENHUMA,
  linkedin: NENHUMA,
  email: NENHUMA,
  chatDoSite: NENHUMA,
};

/** O que cada provedor de WhatsApp tira do máximo do Tipo. */
const SOBREPOSICAO_DO_PROVEDOR: Partial<Record<ProvedorDeCanal, Partial<CapacidadesDeAtivos>>> = {
  "whatsapp-nao-oficial": { formulariosInterativos: false },
  "whatsapp-cloud": { gruposAdministraveis: false, comunidades: false },
};

/** O Canal como esta regra o enxerga: o Tipo e, quando há, o provedor. */
export interface CanalComProvedor {
  readonly tipo: ChannelType;
  readonly provedor?: ProvedorDeCanal | null;
}

/** 6.2.1 — o que ESTE Canal admite: o Tipo, sobreposto pelo provedor. Sem provedor, vale o Tipo. */
export function capacidadesDeAtivosDoCanal(canal: CanalComProvedor): CapacidadesDeAtivos {
  const doTipo = CAPACIDADES_DE_ATIVOS[canal.tipo];
  const sobreposicao = canal.provedor ? SOBREPOSICAO_DO_PROVEDOR[canal.provedor] : undefined;
  return sobreposicao ? { ...doTipo, ...sobreposicao } : doTipo;
}

/** C33 — Limite imposto de Grupos por Espaço de Trabalho; verificado ANTES de criar ou importar. */
export const LIMITE_DE_GRUPOS_POR_ESPACO = 200;

/** O esquema que a plataforma constrói hoje; um Flow novo nasce nele. */
export const VERSAO_DE_ESQUEMA_CORRENTE = "7.3";
