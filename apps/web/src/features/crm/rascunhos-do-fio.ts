/**
 * O que se escreveu no fio e ainda não saiu, guardado FORA do componente (WP3
 * do pente fino, revisão). Na Caixa de Entrada trocar de Canal pela aba, pelo
 * "Responder por" ou pela ação rápida do painel NAVEGA até a Conversa daquele
 * Canal, e a página é chaveada pela Conversa: o fio remonta. Sem isto, a
 * resposta pela metade, a nota, o Assunto editado e as cópias do e-mail sumiam
 * sem aviso ao olhar outra aba e voltar (C7, texto digitado perdido).
 *
 * Memória da aba do navegador, num `Map` de módulo: sobrevive à navegação do App
 * Router e a qualquer remontagem, não a um recarregar. Só é escrito em
 * manipulador de evento (digitar, enviar, trocar de Canal), nunca no render; no
 * servidor ninguém escreve, então o HTML do servidor e a hidratação não divergem.
 * Nada daqui vai à api, ao armazenamento do navegador nem a log.
 *
 * As chaves:
 * - a resposta é do par Contato × Canal (a do Canal sem Conversa também, a
 *   "Primeira Mensagem"): é a próxima Mensagem àquele Contato por aquele Canal;
 * - a nota, o Assunto e as cópias são da Conversa (a nota é uma Mensagem interna
 *   DELA; o Assunto e as cópias, da resposta àquele fio de e-mail).
 */

const textos = new Map<string, string>();

export type CampoDeEndereco = "para" | "copia" | "copiaOculta";

export const chaveDaResposta = (contatoId: string, canalId: string): string => `resposta:${contatoId}:${canalId}`;
export const chaveDaNota = (conversaId: string): string => `nota:${conversaId}`;
export const chaveDoAssunto = (conversaId: string): string => `assunto:${conversaId}`;
export const chaveDoEndereco = (conversaId: string, campo: CampoDeEndereco): string => `${campo}:${conversaId}`;

/** O texto guardado, ou `undefined` quando nada foi escrito ali (ou já saiu). */
export function lerTexto(chave: string): string | undefined {
  return textos.get(chave);
}

/** Guarda o texto; o vazio apaga a entrada (enviou, limpou o campo). */
export function guardarTexto(chave: string, texto: string): void {
  if (texto === "") textos.delete(chave);
  else textos.set(chave, texto);
}

/** Esquece tudo (só os testes: cada caso parte do fio sem rascunho). */
export function esquecerRascunhos(): void {
  textos.clear();
  pedidoDeFoco = null;
}

/*
 * O FOCO DEPOIS DA TROCA DE CANAL. Ativar a aba de outro Canal pelo teclado
 * (Enter, a ativação é manual), escolher no "Responder por" ou na ação rápida do
 * painel navega e remonta o fio: o foco cairia no <body>, e quem usa teclado
 * percorreria a tela inteira para voltar. Quem troca pede o foco antes de a tela
 * navegar ("aba": a aba ativa, o padrão das abas; "compositor": o campo de
 * escrever), e o fio que fica pronto no Canal pedido o põe lá. Sem navegação, o
 * mesmo fio o toma ao trocar de Canal. Um pedido vale por pouco tempo: uma
 * navegação que não aconteceu não rouba o foco minutos depois, quando a mesma
 * Conversa for aberta por outro caminho.
 */
export type AlvoDoFoco = "aba" | "compositor";

let pedidoDeFoco: { readonly contatoId: string; readonly canalId: string; readonly alvo: AlvoDoFoco; readonly em: number } | null = null;
const VALIDADE_DO_PEDIDO_DE_FOCO_MS = 5_000;

/** Pede o foco para o fio do Canal `canalId` (manipulador de evento, antes de a tela navegar). */
export function pedirFocoNoFio(contatoId: string, canalId: string, alvo: AlvoDoFoco): void {
  pedidoDeFoco = { contatoId, canalId, alvo, em: performance.now() };
}

/**
 * O fio pronto no Canal `canalId` toma o pedido (efeito) e diz onde pôr o foco. O
 * pedido de outro Contato, ou vencido, é descartado; o do mesmo Contato para outro
 * Canal espera o fio daquele Canal (o fio de antes ainda está montado enquanto a
 * tela navega).
 */
export function tomarFocoNoFio(contatoId: string, canalId: string): AlvoDoFoco | undefined {
  const pedido = pedidoDeFoco;
  if (pedido === null) return undefined;
  if (pedido.contatoId !== contatoId || performance.now() - pedido.em > VALIDADE_DO_PEDIDO_DE_FOCO_MS) {
    pedidoDeFoco = null;
    return undefined;
  }
  if (pedido.canalId !== canalId) return undefined;
  pedidoDeFoco = null;
  return pedido.alvo;
}
