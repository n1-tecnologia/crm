/**
 * A CONTA DE UM CANAL, dita uma vez e do jeito que a pessoa lê (segunda passada, U-128 e U-108).
 *
 * A ficha do WhatsApp oficial mostrava o mesmo número três vezes, em três formatos (o nome do Canal, o
 * identificador canônico "+15552036473" e o número que a Meta devolve), e a do e-mail repetia o endereço. Os
 * cartões das Configurações da Caixa não diziam a conta, e três Canais "Instagram ensaio" ficavam iguais.
 *
 * `contaDoCanal` dá o rótulo e o valor de exibição pelo Tipo de Canal: o número formatado no WhatsApp, o @ no
 * Instagram, o endereço no e-mail. O identificador canônico, como a api o guarda, fica para os "Detalhes técnicos"
 * da ficha.
 */

import type { Canal } from "@n1/dominio/crm/canais";

/**
 * O número E.164 como se lê: "+5511977770001" é "+55 11 97777-0001" e "+15552036473" é "+1 555 203-6473". Outro
 * país (ou um número fora do formato) vai como veio: um agrupamento errado seria pior que nenhum.
 */
export function numeroDeExibicao(identificador: string): string {
  const digitos = identificador.replace(/\D/g, "");
  if (digitos.startsWith("55") && (digitos.length === 12 || digitos.length === 13)) {
    const ddd = digitos.slice(2, 4);
    const resto = digitos.slice(4);
    const corte = resto.length - 4;
    return `+55 ${ddd} ${resto.slice(0, corte)}-${resto.slice(corte)}`;
  }
  if (digitos.startsWith("1") && digitos.length === 11) {
    return `+1 ${digitos.slice(1, 4)} ${digitos.slice(4, 7)}-${digitos.slice(7)}`;
  }
  return identificador;
}

/**
 * O nome do Canal já é o número da conta (os mesmos dígitos, em qualquer formato)? O Canal chamado "+1 555 203-6473"
 * diz o número no título, e a linha da conta o repetia em outro formato (revisão da segunda passada, U-128). Só conta
 * com um número de verdade (8 dígitos ou mais): "Vendas 2" não é o número de ninguém.
 */
export function nomeEhONumero(nome: string, numero: string): boolean {
  const doNome = nome.replace(/\D/g, "");
  return doNome.length >= 8 && doNome === numero.replace(/\D/g, "");
}

export interface ContaDoCanal {
  /** "Número", "Conta" ou "Caixa de e-mail". */
  readonly rotulo: string;
  /** O valor como se lê ("+55 11 97777-0001", "@loja.n1", "vendas@empresa.com.br"). */
  readonly valor: string;
}

export function contaDoCanal(canal: Pick<Canal, "tipo" | "identificadorExterno">): ContaDoCanal {
  const bruto = canal.identificadorExterno.trim();
  switch (canal.tipo) {
    case "whatsapp":
      return { rotulo: "Número", valor: numeroDeExibicao(bruto) };
    case "instagram":
      return { rotulo: "Conta", valor: `@${bruto.replace(/^@/, "")}` };
    case "email":
      return { rotulo: "Caixa de e-mail", valor: bruto };
    default:
      return { rotulo: "Conta", valor: bruto };
  }
}
