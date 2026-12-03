// @vitest-environment jsdom
/**
 * Pente fino de 2026-11-24 — Extratos de Marcos Paulo (era "Extratos do Marcos" até a Terceira passada, U-189).
 *
 * U-172: escolher o arquivo NÃO envia; a tela mostra Origem, nome e tamanho e
 * só "Enviar extrato" sobe; dá para cancelar durante o envio; o aviso de
 * sucesso fica, com a Origem e o nome. U-178: o campo de arquivo escondido não
 * é parada de Tab. U-210: a ajuda só pede a Origem enquanto ela falta.
 *
 * O cancelamento só vale enquanto o arquivo sobe: pedido antes de a sessão ser
 * lida, o envio nem abre; chegado o arquivo, "Cancelar envio" vira "Processando
 * no servidor…"; a conexão que cai depois de o arquivo chegar é desfecho
 * incerto, não "cancelado" (reenviar duplicaria a importação). A falha diz a
 * frase do servidor.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

type Sessao = { data: { session: { access_token: string } | null } };
const sessao = vi.hoisted(() => ({
  ler: (async () => ({ data: { session: { access_token: "tok" } } })) as () => Promise<Sessao>,
}));
vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: () => sessao.ler() } }),
}));

/** O XHR falso: guarda o pedido e deixa o teste dizer como ele termina. */
class XhrFalso {
  static ultimo: XhrFalso | undefined;
  url = "";
  enviado = false;
  status = 0;
  responseText = "";
  upload: {
    onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null;
    onload: (() => void) | null;
  } = { onprogress: null, onload: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  constructor() {
    XhrFalso.ultimo = this;
  }
  open(_metodo: string, url: string) {
    this.url = url;
  }
  setRequestHeader() {}
  send() {
    this.enviado = true;
  }
  abort() {
    this.onabort?.();
  }
  /** O arquivo terminou de subir; a resposta ainda não veio. */
  chegou() {
    this.upload.onload?.();
  }
  responder(status: number, corpo = "") {
    this.status = status;
    this.responseText = corpo;
    this.onload?.();
  }
  cair() {
    this.onerror?.();
  }
}

import { FormularioDeExtrato, motivoDaRecusa } from "./formulario-de-extrato";

beforeEach(() => {
  XhrFalso.ultimo = undefined;
  sessao.ler = async () => ({ data: { session: { access_token: "tok" } } });
  vi.stubGlobal("XMLHttpRequest", XhrFalso);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function escolherOrigemEArquivo(container: HTMLElement, nome = "extrato-novembro.csv") {
  fireEvent.click(screen.getByRole("combobox", { name: "Origem" }));
  fireEvent.click(screen.getByRole("option", { name: "Nubank" }));
  const campo = container.querySelector('input[type="file"]') as HTMLInputElement;
  const arquivo = new File(["data;valor\n01/11;10,00"], nome, { type: "text/csv" });
  await act(async () => {
    fireEvent.change(campo, { target: { files: [arquivo] } });
  });
}

async function enviar() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Enviar extrato" }));
  });
}

describe("FormularioDeExtrato", () => {
  it("o campo de arquivo escondido não é parada de Tab, e a ajuda pede a Origem só enquanto ela falta", () => {
    const { container } = render(<FormularioDeExtrato />);
    const campo = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(campo.tabIndex).toBe(-1);
    expect(campo.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByText("PDF, CSV, XLSX/XLS ou OFX do extrato. Escolha a Origem antes de anexar.")).toBeTruthy();
    fireEvent.click(screen.getByRole("combobox", { name: "Origem" }));
    fireEvent.click(screen.getByRole("option", { name: "Nubank" }));
    expect(screen.getByText("PDF, CSV, XLSX/XLS ou OFX do extrato.")).toBeTruthy();
    expect(screen.queryByText("PDF, CSV, XLSX/XLS ou OFX do extrato. Escolha a Origem antes de anexar.")).toBeNull();
  });

  it("escolher o arquivo não envia: a tela mostra para onde vai e o que vai, e só Enviar sobe", async () => {
    const { container } = render(<FormularioDeExtrato />);
    await escolherOrigemEArquivo(container);
    expect(XhrFalso.ultimo).toBeUndefined();
    expect(screen.getByText("extrato-novembro.csv")).toBeTruthy();
    expect(screen.getAllByText("Nubank").length).toBeGreaterThan(0);

    await enviar();
    expect(XhrFalso.ultimo?.enviado).toBe(true);
    expect(XhrFalso.ultimo?.url).toMatch(/\/financeiro\/extratos\/nubank$/);

    await act(async () => {
      XhrFalso.ultimo?.chegou();
      XhrFalso.ultimo?.responder(200);
    });
    // O aviso fica, com o nome e a Origem, até a próxima escolha.
    expect(screen.getByRole("status").textContent).toBe("Extrato enviado: extrato-novembro.csv, em Nubank.");
  });

  it("dá para cancelar enquanto o arquivo sobe, e o arquivo continua escolhido", async () => {
    const { container } = render(<FormularioDeExtrato />);
    await escolherOrigemEArquivo(container);
    await enviar();
    expect(screen.getByRole("progressbar")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Cancelar envio" }));
    });
    expect(screen.getByText("Envio cancelado. O arquivo continua escolhido.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Enviar extrato" })).toBeTruthy();
  });

  it("cancelar enquanto a sessão ainda é lida não deixa o envio sair", async () => {
    let soltar: () => void = () => undefined;
    sessao.ler = () =>
      new Promise<Sessao>((resolver) => {
        soltar = () => resolver({ data: { session: { access_token: "tok" } } });
      });
    const { container } = render(<FormularioDeExtrato />);
    await escolherOrigemEArquivo(container);
    await enviar();
    // O botão já está à vista, antes de o pedido existir.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Cancelar envio" }));
    });
    await act(async () => {
      soltar();
    });
    expect(XhrFalso.ultimo).toBeUndefined();
    expect(screen.getByText("Envio cancelado. O arquivo continua escolhido.")).toBeTruthy();
  });

  it("chegado o arquivo, não há mais o que cancelar: a tela diz que o servidor está processando", async () => {
    const { container } = render(<FormularioDeExtrato />);
    await escolherOrigemEArquivo(container);
    await enviar();
    await act(async () => {
      XhrFalso.ultimo?.chegou();
    });
    expect(screen.getByText("Processando no servidor…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancelar envio" })).toBeNull();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
  });

  it("a conexão que cai depois de o arquivo chegar é resultado incerto: pede para conferir e não oferece reenviar", async () => {
    const { container } = render(<FormularioDeExtrato />);
    await escolherOrigemEArquivo(container);
    await enviar();
    await act(async () => {
      XhrFalso.ultimo?.chegou();
      XhrFalso.ultimo?.cair();
    });
    expect(screen.getByRole("alert").textContent).toMatch(/resultado é incerto/);
    expect(screen.getByRole("alert").textContent).toMatch(/Confira na conciliação antes de enviar de novo/);
    expect(screen.queryByText(/Envio cancelado/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Enviar extrato" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
  });

  it("a recusa diz a frase do servidor", async () => {
    const { container } = render(<FormularioDeExtrato />);
    await escolherOrigemEArquivo(container);
    await enviar();
    await act(async () => {
      XhrFalso.ultimo?.chegou();
      XhrFalso.ultimo?.responder(400, JSON.stringify({ error: "Arquivo vazio." }));
    });
    expect(screen.getByRole("alert").textContent).toBe("Não foi possível enviar este extrato. Arquivo vazio.");
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
  });

  it("sem sessão, o envio nem sai e a tela diz por quê", async () => {
    sessao.ler = async () => ({ data: { session: null } });
    const { container } = render(<FormularioDeExtrato />);
    await escolherOrigemEArquivo(container);
    await enviar();
    expect(XhrFalso.ultimo).toBeUndefined();
    expect(screen.getByRole("alert").textContent).toMatch(/Sua sessão expirou/);
  });
});

describe("motivoDaRecusa", () => {
  it("400 e 403 trazem a frase da api; o resto tem a sua, em pt-BR, sem o corpo em inglês nem 'backend'", () => {
    expect(motivoDaRecusa(403, JSON.stringify({ error: "Sem acesso ao Financeiro." }))).toBe("Sem acesso ao Financeiro.");
    expect(motivoDaRecusa(413, JSON.stringify({ error: "Payload Too Large", message: "Request body is too large" }))).toBe(
      "O arquivo passa de 25 MB, o limite do envio.",
    );
    expect(motivoDaRecusa(502, JSON.stringify({ error: "O backend financeiro não respondeu." }))).not.toMatch(/backend/i);
    expect(motivoDaRecusa(401, "")).toMatch(/sessão expirou/);
    expect(motivoDaRecusa(500, "não é json")).toMatch(/código 500/);
  });
});
