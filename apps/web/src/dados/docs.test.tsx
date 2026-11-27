// @vitest-environment jsdom
/**
 * 19-05 (D-19-06, D-19-07, T-19-21, T-19-22, T-19-24): o autosave do corpo do Documento.
 *
 * Store de verdade, timers falsos e um Transporte cujo `gravar` roda `updateDoc` sobre o estado do servidor (as recusas por
 * versão e por tamanho são as do domínio). As gravações podem ser seguradas pelo teste para provar "uma em voo por vez".
 * O conflito de tela (frase, rascunho, "Copiar meu texto", "Recarregar") é provado no `EditorDoDocumento`.
 */

import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FRASE_DE_CONFLITO_DO_DOC, LIMITE_DO_CORPO_DO_DOC } from "@n1/dominio/operations";
import { EditorDoDocumento } from "@/features/documento/editor-do-documento";
import { ESPERA_DO_AUTOSAVE_MS, TENTATIVAS_COM_ESTADO_ATRASADO, useAutosaveDoDoc, type SalvamentoDoDoc } from "./docs";
import { criarServidorDeDoc } from "./servidor-de-doc-de-teste";

/**
 * O desvio do `runConfirmado` (WR-02): o teste pede UMA falha (lançar na hora, ou devolver uma confirmação rejeitada) e a
 * gravação seguinte volta ao store de verdade. Sem o pedido, é o `runConfirmado` do store, intacto.
 */
const desvio = vi.hoisted(() => ({ proximo: null as null | "lancar" | "rejeitar" }));
vi.mock("./store", async (importarOriginal) => {
  const real = await importarOriginal<typeof import("./store")>();
  return {
    ...real,
    useRunConfirmado: () => {
      const run = real.useRunConfirmado();
      return ((operacao: Parameters<typeof run>[0]) => {
        const pedido = desvio.proximo;
        desvio.proximo = null;
        if (pedido === "lancar") throw new Error("o clone do estado falhou");
        if (pedido === "rejeitar") return { local: { ok: true, value: undefined }, confirmado: Promise.reject(new Error("a confirmação caiu")) };
        return run(operacao);
      }) as typeof run;
    },
  };
});

let alvo: ReturnType<typeof criarServidorDeDoc>;
/** O que a sonda devolve do hook: o teste chama `aoDigitar` e `salvarAgora` por aqui. */
let api: SalvamentoDoDoc;

beforeEach(() => {
  desvio.proximo = null;
  vi.useFakeTimers();
  alvo = criarServidorDeDoc("texto salvo");
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function Sonda({ base }: { readonly base: { readonly texto: string; readonly updatedAt: string } }) {
  const salvamento = useAutosaveDoDoc(alvo.docId, base);
  // Atribuição no efeito (não no render), como pedem as regras do `react-hooks`.
  useEffect(() => {
    api = salvamento;
  });
  return (
    <p role="status">
      {salvamento.situacao}|{salvamento.mensagem ?? ""}
    </p>
  );
}

async function montarSonda(base = { texto: "texto salvo", updatedAt: alvo.noServidor().updatedAt }) {
  let resultado!: ReturnType<typeof render>;
  await act(async () => {
    resultado = render(
      <alvo.Raiz>
        <Sonda base={base} />
      </alvo.Raiz>,
    );
  });
  return resultado;
}

/** Deixa as promessas do store (fila de gravação, `then` do autosave) correrem. */
async function passar(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function digitar(texto: string) {
  await act(async () => {
    api.aoDigitar(texto);
  });
}

const situacao = () => screen.getByRole("status").textContent;

describe("a espera de 2 s (D-19-06)", () => {
  it("a espera é de 2.000 ms: aos 1.999 não grava, aos 2.000 grava uma vez", async () => {
    expect(ESPERA_DO_AUTOSAVE_MS).toBe(2000);
    await montarSonda();
    await digitar("texto salvo, mais um pouco");
    expect(situacao()).toBe("alterado|");

    await passar(1999);
    expect(alvo.gravar).not.toHaveBeenCalled();

    await passar(1);
    expect(alvo.gravar).toHaveBeenCalledTimes(1);
    expect(situacao()).toBe("salvo|");
    expect(alvo.servidor.corposDeDoc.find((c) => c.id === alvo.docId)?.text).toBe("texto salvo, mais um pouco");
  });

  it("digitar de novo antes dos 2 s reinicia a espera", async () => {
    await montarSonda();
    await digitar("a");
    await passar(1500);
    await digitar("ab");
    await passar(1500); // 3 s desde a primeira tecla, 1,5 s desde a última
    expect(alvo.gravar).not.toHaveBeenCalled();

    await passar(500);
    expect(alvo.gravar).toHaveBeenCalledTimes(1);
    expect(alvo.gravados[0]!.chamadas[0]!.args[1]).toMatchObject({ body: "ab" });
  });

  it("voltar ao texto já salvo não grava nada", async () => {
    await montarSonda();
    await digitar("outro");
    await digitar("texto salvo");
    expect(situacao()).toBe("salvo|");
    await passar(5000);
    expect(alvo.gravar).not.toHaveBeenCalled();
  });
});

describe("sair do campo, da página e da aba (T-19-24)", () => {
  it("sair do campo grava na hora e cancela a espera pendente (uma gravação só)", async () => {
    await montarSonda();
    await digitar("rascunho");
    await act(async () => {
      api.salvarAgora();
    });
    await passar(0);
    expect(alvo.gravar).toHaveBeenCalledTimes(1);

    await passar(5000);
    expect(alvo.gravar).toHaveBeenCalledTimes(1);
  });

  it("desmontar com texto não salvo grava uma vez, sem aviso de estado depois de desmontado", async () => {
    const erros = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { unmount } = await montarSonda();
    await digitar("saiu da página");

    await act(async () => {
      unmount();
    });
    await passar(0);

    expect(alvo.gravar).toHaveBeenCalledTimes(1);
    expect(alvo.gravados[0]!.chamadas[0]!.args[1]).toMatchObject({ body: "saiu da página" });
    expect(erros).not.toHaveBeenCalled();
    await passar(5000);
    expect(alvo.gravar).toHaveBeenCalledTimes(1);
  });

  it("desmontar sem nada pendente não grava", async () => {
    const { unmount } = await montarSonda();
    await act(async () => {
      unmount();
    });
    await passar(0);
    expect(alvo.gravar).not.toHaveBeenCalled();
  });

  it("beforeunload com texto não salvo pede a gravação e chama preventDefault; sem nada pendente, não faz nada", async () => {
    await montarSonda();

    const semNada = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(semNada);
    expect(semNada.defaultPrevented).toBe(false);
    expect(alvo.gravar).not.toHaveBeenCalled();

    await digitar("ainda não salvo");
    const comTexto = new Event("beforeunload", { cancelable: true });
    await act(async () => {
      window.dispatchEvent(comTexto);
    });
    await passar(0);
    expect(comTexto.defaultPrevented).toBe(true);
    expect(alvo.gravar).toHaveBeenCalledTimes(1);
  });
});

describe("uma gravação em voo por vez (Pitfall 6, T-19-21)", () => {
  it("novas mudanças esperam a primeira; ela confirma e sai UMA com o texto mais novo e a versão que a primeira devolveu", async () => {
    await montarSonda();
    alvo.segurarGravacoes();

    await digitar("um");
    await act(async () => {
      api.salvarAgora();
    });
    await passar(0);
    expect(alvo.gravar).toHaveBeenCalledTimes(1);
    expect(situacao()).toBe("salvando|");

    await digitar("um dois");
    await act(async () => {
      api.salvarAgora();
    });
    await digitar("um dois três");
    await act(async () => {
      api.salvarAgora();
    });
    await passar(5000);
    expect(alvo.gravar).toHaveBeenCalledTimes(1); // nada novo saiu enquanto a primeira não voltou

    await act(async () => {
      alvo.liberarGravacao();
    });
    await passar(0);
    const versaoDaPrimeira = alvo.noServidor().updatedAt;
    expect(alvo.gravar).toHaveBeenCalledTimes(2);
    const [primeira, segunda] = alvo.gravar.mock.calls.map((c) => c[0].chamadas[0]!.args[1]);
    expect(primeira).toMatchObject({ body: "um" });
    expect(segunda).toEqual({ body: "um dois três", baseUpdatedAt: versaoDaPrimeira });

    await act(async () => {
      alvo.liberarGravacao();
    });
    await passar(0);
    expect(alvo.gravar).toHaveBeenCalledTimes(2);
    expect(situacao()).toBe("salvo|");
    expect(alvo.servidor.corposDeDoc.find((c) => c.id === alvo.docId)?.text).toBe("um dois três");
  });
});

describe("o conflito por versão (D-19-07)", () => {
  it("recusa do servidor com a frase de conflito: situação «conflito», rascunho no campo, sem regravar sozinho", async () => {
    await montarSonda();
    alvo.outraPessoaGrava("texto da outra pessoa"); // o servidor está à frente; a tela ainda não sabe
    await digitar("meu texto");
    await act(async () => {
      api.salvarAgora();
    });
    await passar(0);

    expect(alvo.gravar).toHaveBeenCalledTimes(1);
    expect(situacao()).toBe(`conflito|${FRASE_DE_CONFLITO_DO_DOC}`);
    expect(alvo.servidor.corposDeDoc.find((c) => c.id === alvo.docId)?.text).toBe("texto da outra pessoa");

    // Nem a espera nem digitar mais regravam: o conflito só sai recarregando.
    await passar(10_000);
    await digitar("meu texto, com mais");
    await passar(10_000);
    expect(alvo.gravar).toHaveBeenCalledTimes(1);
    expect(situacao()).toBe(`conflito|${FRASE_DE_CONFLITO_DO_DOC}`);
  });

  it("o editor mostra a frase, guarda o rascunho, copia o texto e recarrega", async () => {
    const escrever = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText: escrever }, configurable: true });
    const recarregar = vi.fn();
    await act(async () => {
      render(
        <alvo.Raiz>
          <EditorDoDocumento
            docId={alvo.docId}
            corpo={{ texto: "texto salvo", updatedAt: alvo.noServidor().updatedAt, updatedByMemberId: "mem_thiago" }}
            podeEditar
            onRecarregar={recarregar}
          />
        </alvo.Raiz>,
      );
    });
    fireEvent.click(screen.getByRole("button", { name: "Escrever" }));
    alvo.outraPessoaGrava("texto da outra pessoa");

    const campo = screen.getByLabelText("Texto do Documento") as HTMLTextAreaElement;
    fireEvent.change(campo, { target: { value: "meu rascunho" } });
    await act(async () => {
      fireEvent.blur(campo);
    });
    await passar(0);

    expect(screen.getByText(FRASE_DE_CONFLITO_DO_DOC)).toBeTruthy();
    expect((screen.getByLabelText("Texto do Documento") as HTMLTextAreaElement).value).toBe("meu rascunho");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copiar meu texto" }));
    });
    expect(escrever).toHaveBeenCalledWith("meu rascunho");

    fireEvent.click(screen.getByRole("button", { name: "Recarregar" }));
    expect(recarregar).toHaveBeenCalledTimes(1);
  });
});

describe("o estado da tela atrasado em relação à rota", () => {
  it("a cópia local recusa porque a tela ainda está antes da versão da rota: reagenda em 2 s, até 3 vezes, e na quarta é «conflito»", async () => {
    expect(TENTATIVAS_COM_ESTADO_ATRASADO).toBe(3);
    const versaoDaTela = alvo.noServidor().updatedAt;
    const versaoDaRota = new Date(Date.parse(versaoDaTela) + 60_000).toISOString(); // a rota viu uma gravação que a tela não releu
    await montarSonda({ texto: "texto salvo", updatedAt: versaoDaRota });

    await digitar("meu texto");
    await passar(2000); // 1ª tentativa
    expect(situacao()).toBe("alterado|");
    await passar(2000); // 2ª
    expect(situacao()).toBe("alterado|");
    await passar(2000); // 3ª
    expect(situacao()).toBe("alterado|");
    await passar(2000); // 4ª: acabou o prazo
    expect(situacao()).toBe(`conflito|${FRASE_DE_CONFLITO_DO_DOC}`);

    // Recusa local: nada chegou ao servidor, e depois do conflito nada regrava sozinho.
    expect(alvo.gravar).not.toHaveBeenCalled();
    await passar(10_000);
    expect(alvo.gravar).not.toHaveBeenCalled();
  });
});

describe("o teto do corpo (D-19-04)", () => {
  it("acima de 100.000 caracteres a gravação não sai e a mensagem é a recusa do domínio", async () => {
    await montarSonda();
    await digitar("x".repeat(LIMITE_DO_CORPO_DO_DOC + 1));
    await act(async () => {
      api.salvarAgora();
    });
    await passar(0);

    expect(alvo.gravar).not.toHaveBeenCalled();
    expect(situacao()).toBe("erro|O Documento passa de 100.000 caracteres.");
  });
});

describe("a gravação que falha por dentro (WR-02)", () => {
  it("um `runConfirmado` que lança não deixa o autosave preso em «Salvando…»: mostra a recusa e a próxima edição grava", async () => {
    await montarSonda();
    desvio.proximo = "lancar";
    await digitar("primeira tentativa");
    await passar(2000);

    expect(alvo.gravar).not.toHaveBeenCalled();
    expect(situacao()).toBe("erro|Não foi possível salvar o Documento. Tente de novo.");

    await digitar("segunda tentativa");
    await passar(2000);
    expect(alvo.gravar).toHaveBeenCalledTimes(1);
    expect(alvo.gravados[0]!.chamadas[0]!.args[1]).toMatchObject({ body: "segunda tentativa" });
    expect(situacao()).toBe("salvo|");
    expect(alvo.servidor.corposDeDoc.find((c) => c.id === alvo.docId)?.text).toBe("segunda tentativa");
  });

  it("uma confirmação rejeitada mostra o erro, solta a gravação em voo e a próxima edição grava", async () => {
    await montarSonda();
    desvio.proximo = "rejeitar";
    await digitar("a confirmação cai");
    await passar(2000);
    expect(situacao()).toBe("erro|Não foi possível confirmar a gravação do Documento. Recarregue a página.");

    await digitar("de novo");
    await passar(2000);
    expect(alvo.gravar).toHaveBeenCalledTimes(1);
    expect(situacao()).toBe("salvo|");
  });

  it("uma confirmação sem o Documento (recorte trocou o valor por null) é erro, não um TypeError solto, e não deixa o voo preso", async () => {
    await montarSonda();
    alvo.gravar.mockImplementationOnce(async (pedido) => [
      {
        tipo: "diferenca",
        resultado: { ok: true, value: null as never },
        diferenca: { gravados: [], removidos: [] },
        revisao: pedido.revisao,
        revisaoAnterior: pedido.revisao,
      },
    ]);
    await digitar("sem valor na resposta");
    await passar(2000);
    expect(alvo.gravar).toHaveBeenCalledTimes(1);
    expect(situacao()).toBe("erro|Não foi possível confirmar a gravação do Documento. Recarregue a página.");

    await digitar("depois da resposta torta");
    await passar(2000);
    expect(alvo.gravar).toHaveBeenCalledTimes(2);
  });
});
