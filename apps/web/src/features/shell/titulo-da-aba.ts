/**
 * WP2 — O TÍTULO DA ABA por rota ("Contas a pagar · N1 Digital").
 *
 * Antes, toda tela da casca deixava a aba em "N1 Digital": várias abas abertas
 * ficavam iguais e o histórico do navegador era uma fila de entradas idênticas.
 * O título é derivado do endereço e do estado, numa conta pura (testada em
 * node); quem o desenha é a casca (`AppShell`), num `<title>` do React, o único
 * dono do título nas telas da casca (Terceira passada · P3-2, U-063: o metadata
 * do grupo `(shell)` não tem título, e o efeito que escrevia `document.title`
 * saiu).
 *
 * Os nomes que moram no store entram no título: Espaço, Pasta, Lista, Tarefa e
 * Sessão de Chat. Os do CRM novo (Contato, Empresa, Negócio, Conversa) vêm da
 * api e ficam no nome da tela ("Contatos"): a aba não espera uma leitura.
 */

import type { DataState } from "@n1/dominio/state";

/** O nome do produto, o fim de todo título (e o título inteiro fora de qualquer tela conhecida). */
export const MARCA = "N1 Digital";

/** O mínimo de uma tela do painel que o título precisa: onde ela mora e como se chama. */
export interface TelaDoTitulo {
  readonly href: string;
  readonly rotulo: string;
}

const REGISTRO_DA_ESTRUTURA = /^\/estrutura\/(espacos|pastas|listas|tarefas)\/([^/]+)(\/configuracoes)?\/?$/;
const SESSAO_DE_CHAT = /^\/ia\/chat\/([^/]+)\/?$/;

const GENERICO: Readonly<Record<string, string>> = {
  espacos: "Espaço",
  pastas: "Pasta",
  listas: "Lista",
  tarefas: "Tarefa",
};

/** O segmento do endereço como id; um `%` solto (endereço digitado à mão) fica como veio. */
function idDoSegmento(segmento: string): string {
  try {
    return decodeURIComponent(segmento);
  } catch {
    return segmento;
  }
}

/** O nome do registro da Estrutura que o endereço abre, ou o nome genérico do tipo quando ele não está no estado. */
function nomeDoRegistro(estado: DataState, tipo: string, id: string): string {
  const nome =
    tipo === "espacos"
      ? estado.spaces.find((s) => s.id === id)?.name
      : tipo === "pastas"
        ? estado.folders.find((f) => f.id === id)?.name
        : tipo === "listas"
          ? estado.lists.find((l) => l.id === id)?.name
          : estado.tasks.find((t) => t.id === id)?.title;
  const limpo = nome?.trim();
  return limpo ? limpo : (GENERICO[tipo] ?? "");
}

/** A tela do painel que casa com o endereço: a de caminho mais longo (a ficha casa a lista dela; "/" só casa a si). */
function telaQueCasa(pathname: string, telas: ReadonlyArray<TelaDoTitulo>): TelaDoTitulo | undefined {
  let melhor: TelaDoTitulo | undefined;
  let tamanho = -1;
  for (const tela of telas) {
    const caminho = tela.href.split("?")[0] ?? tela.href;
    const casa = pathname === caminho || (caminho !== "/" && pathname.startsWith(`${caminho}/`));
    if (casa && caminho.length > tamanho) {
      melhor = tela;
      tamanho = caminho.length;
    }
  }
  return melhor;
}

/**
 * O que vem antes da marca: o nome do registro, o da tela, ou o do assunto.
 * Vazio quando nada casa (a aba fica só com a marca).
 */
export function nomeDaRota(pathname: string, estado: DataState, telas: ReadonlyArray<TelaDoTitulo>, assunto?: string): string {
  const registro = REGISTRO_DA_ESTRUTURA.exec(pathname);
  if (registro) {
    const [, tipo = "", id = "", configuracoes] = registro;
    const nome = nomeDoRegistro(estado, tipo, idDoSegmento(id));
    return configuracoes ? `Configurações de ${nome}` : nome;
  }
  const sessao = SESSAO_DE_CHAT.exec(pathname);
  if (sessao) {
    const titulo = estado.chatSessions.find((s) => s.id === idDoSegmento(sessao[1] ?? ""))?.title?.trim();
    return titulo ? `${titulo} · Chat` : "Chat";
  }
  return telaQueCasa(pathname, telas)?.rotulo ?? assunto ?? "";
}

/** O título inteiro da aba: "<nome> · N1 Digital", ou só a marca. */
export function tituloDaRota(pathname: string, estado: DataState, telas: ReadonlyArray<TelaDoTitulo>, assunto?: string): string {
  const nome = nomeDaRota(pathname, estado, telas, assunto);
  return nome ? `${nome} · ${MARCA}` : MARCA;
}
