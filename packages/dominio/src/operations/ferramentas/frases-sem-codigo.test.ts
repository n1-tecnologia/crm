/**
 * Sessão 6 (6.7.2): as frases que as Ferramentas mostram (a recusa de uma operação, o motivo de um controle desligado, o
 * detalhe do Registro de Atividade e da sincronização) não levam o código interno da regra ("(RN-FLW-01)", "(INV-COM-02)",
 * "(DO-FLW-03)") nem a referência de seção ("(20.3)"). Nos comentários eles ficam: é onde quem mantém a regra os procura.
 *
 * A tela também limpa o que chega (`limparTextoDoDominio`, em `apps/web`), mas a frase nasce aqui e vai também a quem não
 * passa pela tela (a resposta da api, o log da Auditoria). Este teste lê as linhas de código (não as de comentário) de cada
 * arquivo de `operations/ferramentas/` e de `derive-ferramentas.ts`.
 */

import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";

const PASTA = fileURLToPath(new URL(".", import.meta.url));
const DERIVE = fileURLToPath(new URL("../../derive-ferramentas.ts", import.meta.url));

/** O código de regra entre parênteses, ou a seção ("(7.5.6)", "(20.3)"). */
const CODIGO = /\((RN|INV|DO)-[A-Z]+-[0-9]+|\([0-9]{1,2}(\.[0-9]{1,2})+\)/;
/** A linha que só é comentário: `//`, ` * ` de um bloco, ou a abertura `/*`. */
const COMENTARIO = /^\s*(\/\/|\*|\/\*)/;

const arquivos = [
  ...readdirSync(PASTA)
    .filter((nome) => nome.endsWith(".ts") && !nome.endsWith(".test.ts"))
    .map((nome) => ({ nome, caminho: `${PASTA}${nome}` })),
  { nome: "derive-ferramentas.ts", caminho: DERIVE },
];

describe("as frases das Ferramentas sem código de regra (6.7.2)", () => {
  it("a pasta tem os arquivos de sempre (o teste não passa por não ler nada)", () => {
    expect(arquivos.map((a) => a.nome)).toEqual(expect.arrayContaining(["comunidades.ts", "flows.ts", "grupos.ts", "permissoes.ts", "derive-ferramentas.ts"]));
  });

  it("nenhuma linha de código de operations/ferramentas/ nem de derive-ferramentas.ts leva (RN-…), (INV-…), (DO-…) ou (12.3)", () => {
    const achados = arquivos.flatMap(({ nome, caminho }) =>
      readFileSync(caminho, "utf8")
        .split("\n")
        .map((linha, i) => ({ linha, i }))
        .filter(({ linha }) => !COMENTARIO.test(linha) && CODIGO.test(linha))
        .map(({ linha, i }) => `${nome}:${i + 1}: ${linha.trim().slice(0, 120)}`),
    );
    expect(achados, "Tire o código da frase que a pessoa lê (no comentário ele pode ficar).").toEqual([]);
  });
});
