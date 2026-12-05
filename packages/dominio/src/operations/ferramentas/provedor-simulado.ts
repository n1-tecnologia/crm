/**
 * O provedor simulado que sobrou. Desde a Sessão 6 (6.3.1) Grupos e Comunidades não inventam mais o identificador nem
 * o Link de convite: gravam o que a Evolution respondeu, pela api. Ficam aqui os grupos do demo (para os testes e o
 * demo de desenvolvimento) e os geradores dos Flows, que só passam ao provedor real na Sessão 7.4.
 */

import type { ConfiguracoesDoGrupo, GrupoDoProvedor, PapelDoCanal } from "../../types";

export interface GrupoNoProvedor {
  readonly jid: string;
  readonly nome: string;
  readonly descricao: string;
  readonly papelDoCanal: PapelDoCanal;
  readonly configuracoes: ConfiguracoesDoGrupo;
  /** Números dos participantes; o do Canal não vem (o provedor não lista o próprio). */
  readonly participantes: readonly string[];
  readonly administradores: readonly string[];
  readonly linkDeConvite?: string;
}

const CONFIGURACOES_PADRAO: ConfiguracoesDoGrupo = {
  somenteAdministradoresEnviam: false,
  somenteAdministradoresEditamDados: true,
  administradoresAprovamEntrada: false,
  somenteAdministradoresAdicionamParticipantes: false,
};

/** O que `importar Grupos do Canal` encontra, por Identificador externo do Canal. */
export const GRUPOS_NO_PROVEDOR: Record<string, readonly GrupoNoProvedor[]> = {
  "+5511987654321": [
    {
      jid: "120363301111111111@g.us",
      nome: "Fornecedores Full Face",
      descricao: "Representantes de insumos e equipamentos.",
      papelDoCanal: "administrador",
      configuracoes: { ...CONFIGURACOES_PADRAO, somenteAdministradoresAdicionamParticipantes: true },
      participantes: ["5511970002474", "5511970003711", "5511970004948", "5511999001122", "5511999003344"],
      administradores: ["5511970002474"],
      linkDeConvite: "https://chat.whatsapp.com/Forn3c3dor3sFF",
    },
    {
      jid: "120363302222222222@g.us",
      nome: "Ex-alunos 2024",
      descricao: "",
      papelDoCanal: "participante",
      configuracoes: CONFIGURACOES_PADRAO,
      participantes: ["5511970006185", "5511970007422", "5511970008659", "5511999005566"],
      administradores: ["5511999005566"],
    },
  ],
};

/**
 * Um grupo do demo como a api o entregaria às operações depois de ler a Evolution (`GrupoDoProvedor`): o próprio Canal
 * entra na lista com o Papel dele. Só para testes e para o demo; o que a importação traz de verdade vem da api.
 */
export function comoGrupoDoProvedor(g: GrupoNoProvedor, canal: { readonly identificadorExterno: string }): GrupoDoProvedor {
  const admins = new Set(g.administradores);
  return {
    identificadorExterno: g.jid,
    nome: g.nome,
    descricao: g.descricao,
    configuracoes: g.configuracoes,
    papelDoCanal: g.papelDoCanal,
    participantes: [
      ...(g.papelDoCanal === "ausente" ? [] : [{ identificador: canal.identificadorExterno, numero: canal.identificadorExterno, papel: g.papelDoCanal === "administrador" ? ("administrador" as const) : ("membro" as const) }]),
      ...g.participantes.map((n) => ({ identificador: `${n}@s.whatsapp.net`, numero: n, papel: admins.has(n) ? ("administrador" as const) : ("membro" as const) })),
    ],
    ...(g.linkDeConvite ? { linkDeConvite: g.linkDeConvite } : {}),
  };
}

/** Os grupos do demo que o número `canal` mostraria (todos, os já importados inclusive: quem filtra é a operação). */
export function gruposDoDemoNoProvedor(canal: { readonly identificadorExterno: string }): GrupoDoProvedor[] {
  return (GRUPOS_NO_PROVEDOR[canal.identificadorExterno] ?? []).map((g) => comoGrupoDoProvedor(g, canal));
}

let sequencia = 0;

/** Identificador externo de um Flow publicado no provedor. */
export function gerarIdentificadorDeFlow(): string {
  sequencia += 1;
  return `${1_000_000_000_000_000 + sequencia * 7_919}`;
}

/** Identificador de resposta do provedor (7.6). */
export function gerarIdentificadorDeResposta(): string {
  sequencia += 1;
  return `resp_${sequencia.toString(36).padStart(8, "0")}`;
}

/** Par de chaves do Ponto de troca de dados: só a pública volta (INV-FLW-09). */
export function gerarChavePublica(): string {
  sequencia += 1;
  const corpo = Array.from({ length: 6 }, (_, i) => ((sequencia * 31 + i * 17) % 4096).toString(16).padStart(3, "0")).join("");
  return `-----BEGIN PUBLIC KEY-----${corpo.toUpperCase()}-----END PUBLIC KEY-----`;
}

export function reiniciarProvedorSimulado(): void {
  sequencia = 0;
}
