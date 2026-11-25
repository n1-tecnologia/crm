/**
 * AS RESPOSTAS EM TEXTO DO ROBÔ — o que ele "diz" quando a resposta vira texto
 * (silenciado ou com legenda, 2026-09-23: "a opção de silenciar faz com que as
 * respostas do robô se tornem texto… em um balão de chat").
 *
 * Não há modelo por trás (P30). O robô responde com o que o app JÁ SABE — o
 * panorama do Membro, montado na hora a partir do armazém (`panorama-do-robo.ts`):
 * tarefas, notificações, negócios, contatos e conversas — reconhecendo a
 * INTENÇÃO da pergunta por palavras (sem acento, sem maiúscula). O que ele não
 * reconhece, ele diz que não sabe, e diz o que sabe. Uma pergunta que veio pelo
 * MICROFONE (`null`) não tem texto: o robô só reage ao som e diz isso.
 *
 * Puro e testado ao lado. Nada sai do navegador.
 *
 * Segunda passada (U-047): a resposta vem em PARTES (`responderComLigacoes`):
 * as Tarefas citadas e as telas nomeadas ("Minhas Tarefas", "Notificações",
 * "Negócios", "Contatos", "Caixa de Entrada") são links, e as perguntas que o
 * robô sugere viram botões no balão (`sugestoes`). `responderEmTexto` continua
 * devolvendo o texto corrido (o que a voz diz e o que fica guardado). Os
 * exemplos citados dizem que são exemplos ("86 vencidas, entre elas: …"), e as
 * frases não têm travessão.
 *
 * Fechamento · Frente D5 (U-064): o robô fala com as palavras da tela. Os
 * substantivos do domínio vão com maiúscula, como no resto da interface
 * ("3 Tarefas abertas", "Há 2 Negócios abertos", "Nenhuma Conversa aberta na
 * Caixa de Entrada"), inclusive nas perguntas que ele sugere; "notificações",
 * "menções" e "itens" seguem comuns, como na tela de Notificações. A contagem é
 * a da base (`contagem`): o número em pt-BR ("1.234 Tarefas abertas") e a
 * palavra que concorda com ele.
 */

import { contagem } from "@/features/shell/contagem";

/** Uma Tarefa citada pelo robô: o título e, quando se sabe, onde ela abre (o popup na Lista dela). */
export type TarefaCitada = { readonly titulo: string; readonly href?: string };

/** O que o robô sabe do Membro no instante da pergunta. */
export type Panorama = {
  /** O primeiro nome do Membro (vazio se não há sessão). */
  readonly nome: string;
  readonly tarefas: {
    readonly abertas: number;
    readonly vencidas: number;
    /** As vencidas citadas (até três): o título, ou o título com o link. */
    readonly urgentes: readonly (string | TarefaCitada)[];
  };
  readonly notificacoes: {
    readonly total: number;
    readonly mencoes: number;
    readonly aprovacoes: number;
    readonly conversas: number;
    readonly vencidas: number;
  };
  readonly contatos: {
    readonly total: number;
    /** Os nomes dos mais recentes (até três). */
    readonly recentes: readonly string[];
  };
  readonly negocios: {
    readonly abertos: number;
    /** O valor ponderado dos abertos, já formatado — null com mais de uma moeda ou sem valor. */
    readonly valorPonderado: string | null;
  };
  readonly conversas: {
    readonly abertas: number;
    /** As abertas atribuídas ao Membro. */
    readonly minhas: number;
  };
};

/**
 * O ROTEIRO DA CONVERSA SIMULADA (fim de 2026-09-23: "quando o microfone não
 * puder ser conectado, quero que simule a fala e faça uma conversa entre o robô
 * e a fala simulada"): o que a "pessoa" simulada pergunta, em ordem, voltando
 * ao começo. Cada pergunta cai numa intenção que o robô sabe responder — ele
 * responde com o panorama de verdade do Membro.
 */
export const ROTEIRO_SIMULADO: readonly string[] = [
  "Oi, robô! Quem é você?",
  "Quantas Tarefas vencidas eu tenho?",
  "E as notificações, o que espera por mim?",
  "Como está o Funil de vendas?",
  "Quais são os Contatos mais recentes?",
  "Tem Conversa aberta na Caixa de Entrada?",
];

/** A resposta a uma fala pelo microfone: o robô não entende fala, só reage ao som. */
export const FALA_OUVIDA = "Ouvi você, mas ainda não entendo fala: só reajo ao som. Escreva a pergunta que eu respondo em texto.";

/** O que o robô sabe fazer, dito quando ele não reconhece a pergunta. */
const O_QUE_SEI = "Tarefas, notificações, Negócios, Contatos e Conversas";

/** As perguntas que o robô sugere (os botões do balão): uma por assunto que ele sabe ler. */
export const PERGUNTAS_SUGERIDAS: readonly string[] = [
  "Quantas Tarefas vencidas eu tenho?",
  "O que espera por mim?",
  "Tem Conversa aberta na Caixa de Entrada?",
];

/** Onde as telas nomeadas nas respostas abrem. */
export const TELAS_DO_ROBO = {
  vencidas: "/estrutura/tarefas?recorte=vencidas",
  abertas: "/estrutura/tarefas?recorte=abertas",
  notificacoes: "/notificacoes",
  negocios: "/crm/negocios",
  contatos: "/crm/contatos",
  caixa: "/crm/caixa-de-entrada",
} as const;

/** Um pedaço da resposta: texto corrido, ou o nome de uma tela ou de um registro com o link para ele. */
export type ParteDaResposta = { readonly texto: string; readonly href?: string };

/** A resposta do robô: o texto corrido (a voz, o que fica guardado), as partes com os links e as perguntas sugeridas. */
export interface RespostaComLigacoes {
  readonly texto: string;
  readonly partes: readonly ParteDaResposta[];
  readonly sugestoes: readonly string[];
}

/** Monta a resposta das partes: o texto corrido é a soma delas, então os dois nunca divergem. */
function resposta(partes: ReadonlyArray<ParteDaResposta | string>, sugestoes: readonly string[] = []): RespostaComLigacoes {
  const lista = partes.map((parte) => (typeof parte === "string" ? { texto: parte } : parte)).filter((parte) => parte.texto !== "");
  return { texto: lista.map((parte) => parte.texto).join(""), partes: lista, sugestoes };
}

/** Sem acento e sem maiúscula, para comparar palavras. */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** "1 Tarefa aberta" / "3 Tarefas abertas" / "1.234 Tarefas abertas": a contagem da base, em pt-BR. */
function contar(quantidade: number, singular: string, plural: string): string {
  return contagem(quantidade, singular, plural);
}

/** "a, b e c". */
function listar(itens: readonly string[]): string {
  if (itens.length <= 1) return itens.join("");
  return `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`;
}

/** "a, b e c" em partes: cada item é a parte dada (um link, quando há), com as vírgulas e o "e" entre eles. */
function listarPartes(itens: readonly ParteDaResposta[]): ParteDaResposta[] {
  return itens.flatMap((item, indice) => {
    if (indice === 0) return [item];
    return [{ texto: indice === itens.length - 1 ? " e " : ", " }, item];
  });
}

/** A Tarefa citada como parte: o título, com o link quando se sabe. */
function parteDaTarefa(citada: string | TarefaCitada): ParteDaResposta {
  if (typeof citada === "string") return { texto: citada };
  return citada.href ? { texto: citada.titulo, href: citada.href } : { texto: citada.titulo };
}

/**
 * As intenções, na ORDEM em que ganham: as que leem o app primeiro, a saudação
 * e a ajuda por último ("oi, quantas tarefas eu tenho?" pergunta de tarefas).
 * Cada termo é uma expressão regular sobre o texto normalizado: um radical
 * (`\btarefa` pega "tarefas"; `\bvencid`, "vencida" e "vencidas") ou uma
 * palavra inteira (`\boi\b`, para "foi" não cumprimentar).
 */
const INTENCOES: readonly { readonly nome: string; readonly termos: readonly string[]; readonly responder: (p: Panorama) => RespostaComLigacoes }[] = [
  {
    nome: "tarefas",
    termos: ["\\btarefa", "\\bpendencia", "\\bpendente", "\\bvencid", "\\batrasad", "\\bprazo", "\\ba fazer\\b", "\\bto-?do\\b"],
    responder: ({ tarefas }) => {
      if (tarefas.abertas === 0) return resposta(["Você não tem nenhuma Tarefa aberta atribuída a você. Nada pendente por enquanto."]);
      const citadas = tarefas.urgentes.map(parteDaTarefa);
      // Os títulos citados são exemplos quando há mais vencidas do que eles (U-047: pareciam a lista inteira).
      const vencidas: ParteDaResposta[] =
        tarefas.vencidas === 0
          ? [{ texto: "nenhuma vencida" }]
          : [
              { texto: contar(tarefas.vencidas, "vencida", "vencidas") },
              ...(citadas.length === 0 ? [] : [{ texto: citadas.length < tarefas.vencidas ? ", entre elas: " : ": " }, ...listarPartes(citadas)]),
            ];
      return resposta([
        `Você tem ${contar(tarefas.abertas, "Tarefa aberta", "Tarefas abertas")}, `,
        ...vencidas,
        ". Está tudo em ",
        { texto: "Minhas Tarefas", href: tarefas.vencidas > 0 ? TELAS_DO_ROBO.vencidas : TELAS_DO_ROBO.abertas },
        ".",
      ]);
    },
  },
  {
    nome: "notificacoes",
    termos: ["\\bnotifica", "\\baviso", "\\bmenc(ao|oes)\\b", "\\baprovac", "\\bespera por mim\\b", "\\bsino\\b", "\\bo que (eu )?tenho\\b"],
    responder: ({ notificacoes }) => {
      if (notificacoes.total === 0) return resposta(["Nada espera por você agora: sem menções, Aprovações, Conversas ou Tarefas vencidas."]);
      const partes = [
        notificacoes.vencidas ? contar(notificacoes.vencidas, "Tarefa vencida", "Tarefas vencidas") : "",
        notificacoes.mencoes ? contar(notificacoes.mencoes, "menção", "menções") : "",
        notificacoes.aprovacoes ? contar(notificacoes.aprovacoes, "Aprovação", "Aprovações") : "",
        notificacoes.conversas ? contar(notificacoes.conversas, "Conversa com você", "Conversas com você") : "",
      ].filter(Boolean);
      const resto = notificacoes.total - notificacoes.vencidas - notificacoes.mencoes - notificacoes.aprovacoes - notificacoes.conversas;
      if (resto > 0) partes.push(contar(resto, "outro item", "outros itens"));
      return resposta([
        `${contar(notificacoes.total, "coisa espera", "coisas esperam")} por você: ${listar(partes)}. Está tudo no sino, em `,
        { texto: "Notificações", href: TELAS_DO_ROBO.notificacoes },
        ".",
      ]);
    },
  },
  {
    nome: "negocios",
    termos: ["\\bnegocio", "\\bdeal", "\\bfunil", "\\bvenda", "\\bpipeline\\b", "\\bproposta", "\\bfechamento"],
    responder: ({ negocios }) => {
      const emNegocios: readonly ParteDaResposta[] = [{ texto: "Negócios", href: TELAS_DO_ROBO.negocios }, { texto: "." }];
      if (negocios.abertos === 0) return resposta(["Não há Negócio aberto no momento. Os Funis estão em ", ...emNegocios]);
      const valor = negocios.valorPonderado ? `, somando ${negocios.valorPonderado} em valor ponderado` : "";
      return resposta([`Há ${contar(negocios.abertos, "Negócio aberto", "Negócios abertos")}${valor}. Os Funis estão em `, ...emNegocios]);
    },
  },
  {
    nome: "contatos",
    termos: ["\\bcontato", "\\bcliente", "\\blead", "\\bpessoa"],
    responder: ({ contatos }) => {
      const emContatos: ParteDaResposta = { texto: "Contatos", href: TELAS_DO_ROBO.contatos };
      if (contatos.total === 0) {
        return resposta(["Ainda não há Contato cadastrado. Eles nascem na ", { texto: "Caixa de Entrada", href: TELAS_DO_ROBO.caixa }, " ou em ", emContatos, "."]);
      }
      const recentes = contatos.recentes.length ? `; os mais recentes: ${listar(contatos.recentes)}` : "";
      return resposta([`São ${contar(contatos.total, "Contato", "Contatos")} no Espaço de Trabalho${recentes}. Está tudo em `, emContatos, "."]);
    },
  },
  {
    nome: "conversas",
    termos: ["\\bconversa", "\\bcaixa de entrada\\b", "\\bmensage", "\\bwhatsapp\\b", "\\batendimento", "\\bchat\\b"],
    responder: ({ conversas }) => {
      const caixa: ParteDaResposta = { texto: "Caixa de Entrada", href: TELAS_DO_ROBO.caixa };
      if (conversas.abertas === 0) return resposta(["Nenhuma Conversa aberta na ", caixa, ": está tudo resolvido."]);
      const minhas = conversas.minhas ? `, ${contar(conversas.minhas, "delas com você", "delas com você")}` : "";
      return resposta([`Há ${contar(conversas.abertas, "Conversa aberta", "Conversas abertas")} na `, caixa, `${minhas}.`]);
    },
  },
  {
    nome: "ajuda",
    termos: ["\\bquem (e|eh) voce\\b", "\\bo que voce (faz|sabe)\\b", "\\bajuda", "\\bhelp\\b", "\\bcomo funciona\\b", "\\bo que (eu )?posso\\b"],
    responder: () =>
      resposta([`Sou o robô da N1. Sei contar o que espera por você no app: ${O_QUE_SEI}. Pergunte, por exemplo: quantas Tarefas vencidas eu tenho?`], PERGUNTAS_SUGERIDAS),
  },
  {
    nome: "saudacao",
    termos: ["\\boi\\b", "\\bola\\b", "\\bbom dia\\b", "\\bboa tarde\\b", "\\bboa noite\\b", "\\be ai\\b", "\\bhey\\b", "\\bhello\\b", "\\bopa\\b"],
    responder: ({ nome }) => resposta([`Olá${nome ? `, ${nome}` : ""}! Pergunte sobre suas ${O_QUE_SEI}.`], PERGUNTAS_SUGERIDAS),
  },
];

/** A intenção reconhecida numa pergunta, se alguma. */
export function intencaoDe(pergunta: string): string | null {
  const texto = normalizar(pergunta);
  for (const intencao of INTENCOES) {
    if (intencao.termos.some((termo) => new RegExp(termo).test(texto))) return intencao.nome;
  }
  return null;
}

/** A resposta do robô a `pergunta` (null: veio pelo microfone), com os links e as perguntas sugeridas (U-047). */
export function responderComLigacoes(pergunta: string | null, panorama: Panorama): RespostaComLigacoes {
  if (pergunta === null) return resposta([FALA_OUVIDA]);
  const nome = intencaoDe(pergunta);
  const intencao = INTENCOES.find((i) => i.nome === nome);
  if (intencao) return intencao.responder(panorama);
  return resposta(
    [`Ainda não sei responder isso. Por enquanto só conto o que está no app: ${O_QUE_SEI}. Tente: quantas Tarefas vencidas eu tenho?`],
    PERGUNTAS_SUGERIDAS,
  );
}

/** O texto da resposta do robô a `pergunta` (null: veio pelo microfone): o que a voz diz e o que fica guardado. */
export function responderEmTexto(pergunta: string | null, panorama: Panorama): string {
  return responderComLigacoes(pergunta, panorama).texto;
}
