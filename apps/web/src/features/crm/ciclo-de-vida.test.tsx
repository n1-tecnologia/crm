// @vitest-environment jsdom
/**
 * WP5 do pente fino — as peças do ciclo de vida do CRM: `useCicloDeVidaDoRegistro`
 * (a primária "Restaurar" só fora do `ativo`; "Arquivar" no ⋯; "Excluir" no fim,
 * separado e em vermelho), o diálogo de exclusão (a conferência antes do clique e a
 * recusa da api DENTRO dele, escritor-C-13), o texto da exclusão permanente por tipo
 * (escritor-C-14), os avisos que flutuam (escritor-C-16), a linha de ficha que quebra
 * em vez de cortar e a raiz do CRM que leva à Caixa de Entrada (escritor-C-20).
 */

import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { EstadoCrm } from "@n1/dominio/crm/comum";
import { ErroDeApi } from "@/dados/crm/cliente-crm";
import { AcoesDoCabecalho, AvisosFlutuantes, RecordPanel, RecordRow, Toast } from "@/features/shell/ui";
import {
  AcoesDaLinhaDaLixeira,
  descricaoDaExclusao,
  fraseUmaVezNoMenu,
  oQueSeApagaDoFunil,
  useCicloDeVidaDoRegistro,
  type ConferenciaDaExclusao,
  type OpcoesDoCicloDeVida,
} from "./ciclo-de-vida";

const { redirecionar } = vi.hoisted(() => ({ redirecionar: vi.fn() }));

vi.mock("next/navigation", () => ({
  redirect: redirecionar,
  usePathname: () => "/crm/contatos/c1",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import CrmPage from "@/app/(shell)/crm/page";

afterEach(() => {
  cleanup();
});

type Opcoes = Partial<OpcoesDoCicloDeVida> & { readonly estado: EstadoCrm };

/** O cabeçalho de uma ficha montado com o ciclo de vida, como as fichas o montam. */
function Cabecalho(opcoes: Opcoes) {
  const ciclo = useCicloDeVidaDoRegistro({
    tipo: "contato",
    rotulo: "Ana",
    onRestaurar: vi.fn(),
    onArquivar: vi.fn(),
    enviarParaLixeira: vi.fn(async () => undefined),
    excluirPermanentemente: vi.fn(async () => undefined),
    ...opcoes,
  });
  return (
    <>
      <AcoesDoCabecalho
        {...(ciclo.primaria ? { primaria: ciclo.primaria } : {})}
        menu={[{ label: "Mesclar com…", onSelect: vi.fn() }, ...ciclo.menu]}
        destrutivas={ciclo.destrutivas}
        rotuloDoMenu="Ações de Ana"
      />
      {ciclo.dialogos}
    </>
  );
}

function abrirMenu(): HTMLElement {
  fireEvent.click(screen.getByRole("button", { name: "Ações de Ana" }));
  return screen.getByRole("menu", { name: "Ações de Ana" });
}

describe("useCicloDeVidaDoRegistro — as peças do cabeçalho", () => {
  it("ativo: sem primária; o ⋯ tem os itens da tela, Arquivar e, no fim, separado e em vermelho, Excluir", () => {
    render(<Cabecalho estado="ativo" />);
    expect(screen.queryByRole("button", { name: "Restaurar" })).toBeNull();
    const menu = abrirMenu();
    const itens = within(menu).getAllByRole("menuitem");
    expect(itens.map((item) => item.textContent)).toEqual(["Mesclar com…", "Arquivar", "Excluir"]);
    expect(itens[2]?.getAttribute("data-destrutivo")).toBe("true");
    expect(within(menu).getAllByRole("separator")).toHaveLength(1);
  });

  it("arquivado: Restaurar é a primária, sólida; o ⋯ não tem Arquivar", () => {
    const onRestaurar = vi.fn();
    render(<Cabecalho estado="arquivado" onRestaurar={onRestaurar} />);
    const restaurar = screen.getByRole("button", { name: "Restaurar" });
    expect(restaurar.className).toContain("btn-solido");
    fireEvent.click(restaurar);
    expect(onRestaurar).toHaveBeenCalledTimes(1);
    const menu = abrirMenu();
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Mesclar com…", "Excluir"]);
  });

  it("na Lixeira: Restaurar à vista e Excluir permanentemente no fim do ⋯", () => {
    render(<Cabecalho estado="na_lixeira" />);
    expect(screen.getByRole("button", { name: "Restaurar" })).toBeTruthy();
    const menu = abrirMenu();
    expect(within(menu).getByRole("menuitem", { name: "Excluir permanentemente" }).getAttribute("data-destrutivo")).toBe("true");
    expect(within(menu).queryByRole("menuitem", { name: "Excluir" })).toBeNull();
  });

  it("sem permissão, tudo desligado com o motivo; um impedimento conhecido (§10) desliga só o item dele", () => {
    const motivo = "Peça editar a quem administra o CRM.";
    const { unmount } = render(<Cabecalho estado="arquivado" motivoSemPermissao={motivo} />);
    expect(screen.getByRole("button", { name: "Restaurar" }).getAttribute("title")).toBe(motivo);
    expect(within(abrirMenu()).getByRole("menuitem", { name: "Excluir" }).getAttribute("title")).toBe(motivo);
    unmount();

    render(<Cabecalho estado="ativo" motivoParaNaoArquivar="O Funil padrão não pode ser arquivado." />);
    const menu = abrirMenu();
    expect(within(menu).getByRole("menuitem", { name: "Arquivar" }).getAttribute("title")).toBe("O Funil padrão não pode ser arquivado.");
    expect(within(menu).getByRole("menuitem", { name: "Excluir" }).getAttribute("aria-disabled")).toBeNull();
  });

  it("Terceira passada · P3-3 (r2-crm-2-01): a mesma frase no Arquivar e no Excluir fica à vista uma vez (sob o Excluir); o Arquivar a guarda no title e na descrição", () => {
    const frase = "O Funil padrão não pode ser arquivado nem ir para a lixeira. Defina outro Funil como padrão antes.";
    const aVista = (menu: HTMLElement, texto: string) => within(menu).getAllByText(texto).filter((no) => !no.hasAttribute("hidden"));
    const { unmount } = render(<Cabecalho estado="ativo" motivoParaNaoArquivar={frase} motivoParaNaoEnviarParaLixeira={frase} />);
    const menu = abrirMenu();
    const arquivar = within(menu).getByRole("menuitem", { name: "Arquivar" });
    const excluir = within(menu).getByRole("menuitem", { name: "Excluir" });
    expect(arquivar.getAttribute("title")).toBe(frase);
    expect(excluir.getAttribute("title")).toBe(frase);
    expect(document.getElementById(arquivar.getAttribute("aria-describedby") ?? "")?.textContent).toBe(frase);
    expect(aVista(menu, frase)).toHaveLength(1);
    expect(excluir.contains(aVista(menu, frase)[0] ?? null)).toBe(true);
    unmount();

    // O Papel que não deixa nada: a frase dele também aparece uma vez entre os dois.
    const papel = "Peça editar a quem administra o CRM.";
    const segundo = render(<Cabecalho estado="ativo" motivoSemPermissao={papel} />);
    expect(aVista(abrirMenu(), papel)).toHaveLength(1);
    segundo.unmount();

    // Frases diferentes: cada item diz a sua, à vista.
    render(<Cabecalho estado="ativo" motivoParaNaoArquivar="Há Negócios abertos neste Funil." motivoParaNaoEnviarParaLixeira="Há Negócios neste Funil." />);
    const outro = abrirMenu();
    expect(aVista(outro, "Há Negócios abertos neste Funil.")).toHaveLength(1);
    expect(aVista(outro, "Há Negócios neste Funil.")).toHaveLength(1);
  });

  it("Terceira passada · P3-3 (r2-crm-2-01): fraseUmaVezNoMenu leva à dica a frase de todo item igual à de uma destrutiva (os itens da ficha também), e deixa as outras à vista", () => {
    const papel = "Peça editar a quem administra o CRM.";
    const itens = fraseUmaVezNoMenu(
      [
        { label: "Definir como padrão", onSelect: vi.fn(), disabledReason: papel },
        { label: "Migrar Negócios", onSelect: vi.fn(), disabledReason: "Este Funil não tem Negócios." },
        { label: "Mesclar com…", onSelect: vi.fn() },
        { label: "Arquivar", onSelect: vi.fn(), disabledReason: papel },
      ],
      [{ label: "Excluir", onSelect: vi.fn(), disabledReason: papel }],
    );
    expect(itens.map((item) => [item.label, item.motivoNaDica === true])).toEqual([
      ["Definir como padrão", true],
      ["Migrar Negócios", false],
      ["Mesclar com…", false],
      ["Arquivar", true],
    ]);
    // A destrutiva ligada não tem frase à vista: nenhum item a esconde.
    const soltos = [{ label: "Arquivar", onSelect: vi.fn(), disabledReason: papel }];
    expect(fraseUmaVezNoMenu(soltos, [{ label: "Excluir", onSelect: vi.fn() }])).toEqual(soltos);
  });
});

describe("useCicloDeVidaDoRegistro — o diálogo de exclusão", () => {
  it("escritor-C-13: a recusa 409 da api fica DENTRO do diálogo, com a frase e os links, e trava o confirmar", async () => {
    const frase = "Este Contato não pode ir para a lixeira: é o Contato de 1 Negócio. Antes, troque o Contato do Negócio.";
    const recusa = new ErroDeApi(409, frase, { codigo: "CONTATO_BLOQUEADO", bloqueios: { negocios: { total: 1, itens: [{ id: "n1", titulo: "Contrato" }] } } });
    const aoEnviar = vi.fn();
    render(<Cabecalho estado="ativo" enviarParaLixeira={vi.fn(async () => Promise.reject(recusa))} aoEnviarParaLixeira={aoEnviar} />);

    fireEvent.click(within(abrirMenu()).getByRole("menuitem", { name: "Excluir" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(dialogo.textContent).toContain("Ana vai para a Lixeira.");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Enviar para a Lixeira" }));

    const caixa = await within(dialogo).findByRole("alert");
    expect(within(caixa).getByText(frase)).toBeTruthy();
    expect(within(caixa).getByRole("link", { name: "Contrato" }).getAttribute("href")).toBe("/crm/negocios/n1");
    expect(within(dialogo).getByRole("button", { name: "Enviar para a Lixeira" }).getAttribute("title")).toBe(frase);
    expect(aoEnviar).not.toHaveBeenCalled();
  });

  it("uma falha de rede deixa tentar de novo; o sucesso fecha o diálogo e avisa quem chamou", async () => {
    let tentativa = 0;
    const enviar = vi.fn(async () => {
      tentativa += 1;
      if (tentativa === 1) throw new ErroDeApi(0, "Sem conexão com o servidor.");
    });
    const aoEnviar = vi.fn();
    render(<Cabecalho estado="ativo" enviarParaLixeira={enviar} aoEnviarParaLixeira={aoEnviar} />);

    fireEvent.click(within(abrirMenu()).getByRole("menuitem", { name: "Excluir" }));
    const dialogo = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Enviar para a Lixeira" }));
    expect(await within(dialogo).findByText("Sem conexão com o servidor.")).toBeTruthy();
    const confirmar = within(dialogo).getByRole("button", { name: "Enviar para a Lixeira" });
    expect(confirmar.getAttribute("aria-disabled")).not.toBe("true");
    fireEvent.click(confirmar);
    await waitFor(() => expect(aoEnviar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("escritor-C-13: com a conferência, o confirmar espera a leitura e trava com o impedimento que ela achou", async () => {
    const impedimento = new ErroDeApi(409, "Este Contato tem 2 Negócios.", { codigo: "CONFERENCIA_DA_EXCLUSAO" });
    let responder: ((achou: boolean) => void) | undefined;
    function Conferencia({ aoConferir }: { readonly aoConferir: Parameters<ConferenciaDaExclusao>[0] }): ReactNode {
      responder = (achou) => aoConferir({ conferindo: false, impedimento: achou ? impedimento : null });
      return null;
    }
    const enviar = vi.fn(async () => undefined);
    render(<Cabecalho estado="ativo" enviarParaLixeira={enviar} conferirLixeira={(aoConferir) => <Conferencia aoConferir={aoConferir} />} />);

    fireEvent.click(within(abrirMenu()).getByRole("menuitem", { name: "Excluir" }));
    const dialogo = await screen.findByRole("alertdialog");
    const confirmar = within(dialogo).getByRole("button", { name: "Enviar para a Lixeira" });
    expect(confirmar.getAttribute("title")).toBe("Conferindo o que impede a exclusão…");
    expect(within(dialogo).getByRole("status").textContent).toBe("Conferindo o que impede a exclusão…");

    responder?.(true);
    await waitFor(() => expect(within(dialogo).getByRole("button", { name: "Enviar para a Lixeira" }).getAttribute("title")).toBe("Este Contato tem 2 Negócios."));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Enviar para a Lixeira" }));
    expect(enviar).not.toHaveBeenCalled();
  });

  it("WP5: a conferência mora FORA do corpo do diálogo: quando ela termina sem impedimento e sem nota, não sobra faixa vazia", async () => {
    let responder: (() => void) | undefined;
    function Conferencia({ aoConferir }: { readonly aoConferir: Parameters<ConferenciaDaExclusao>[0] }): ReactNode {
      responder = () => aoConferir({ conferindo: false, impedimento: null });
      return null;
    }
    render(<Cabecalho estado="ativo" conferirLixeira={(aoConferir) => <Conferencia aoConferir={aoConferir} />} />);
    fireEvent.click(within(abrirMenu()).getByRole("menuitem", { name: "Excluir" }));
    const dialogo = await screen.findByRole("alertdialog");
    // Conferindo: o corpo diz que confere.
    expect(dialogo.children.length).toBe(3);
    responder?.();
    // Sem impedimento e sem nota: só o cabeçalho e o rodapé (antes, um `div.grid` vazio abria 32 px entre os dois).
    await waitFor(() => expect(dialogo.children.length).toBe(2));
    expect(within(dialogo).getByRole("button", { name: "Enviar para a Lixeira" }).getAttribute("aria-disabled")).not.toBe("true");
  });

  it("WP5 (§10): um impedimento de restaurar conhecido antes do clique desliga a primária com a frase; o Papel vem antes", () => {
    const onRestaurar = vi.fn();
    const { unmount } = render(<Cabecalho estado="arquivado" onRestaurar={onRestaurar} motivoParaNaoRestaurar="O Funil deste Negócio está arquivado. Restaure o Funil antes." />);
    const restaurar = screen.getByRole("button", { name: "Restaurar" });
    expect(restaurar.getAttribute("aria-disabled")).toBe("true");
    expect(restaurar.getAttribute("title")).toBe("O Funil deste Negócio está arquivado. Restaure o Funil antes.");
    fireEvent.click(restaurar);
    expect(onRestaurar).not.toHaveBeenCalled();
    unmount();

    render(<Cabecalho estado="arquivado" motivoSemPermissao="Peça editar a quem administra o CRM." motivoParaNaoRestaurar="O Funil deste Negócio está arquivado. Restaure o Funil antes." />);
    expect(screen.getByRole("button", { name: "Restaurar" }).getAttribute("title")).toBe("Peça editar a quem administra o CRM.");
  });

  it("escritor-C-14: a exclusão permanente diz o que se apaga pelo tipo, e o Funil conta as Etapas", async () => {
    render(<Cabecalho estado="na_lixeira" tipo="negocio" rotulo="Contrato" />);
    fireEvent.click(screen.getByRole("button", { name: "Ações de Ana" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir permanentemente" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(dialogo.textContent).toContain("Isto não pode ser desfeito. Contrato será apagado de vez, com o valor, a Etapa e o encerramento registrados.");
    expect(dialogo.textContent).not.toMatch(/Identificadores|Endereços/);

    expect(oQueSeApagaDoFunil("Vendas", 1)).toBe("Vendas e a Etapa dele serão apagados de vez.");
    expect(oQueSeApagaDoFunil("Vendas", 3)).toBe("Vendas e as 3 Etapas dele serão apagados de vez.");
  });
});

/** A descrição do diálogo: o texto que o `aria-describedby` dele aponta (o que o leitor de tela ouve com o título). */
function descricaoDo(dialogo: HTMLElement): string | undefined {
  return document.getElementById(dialogo.getAttribute("aria-describedby") ?? "")?.textContent ?? undefined;
}

describe("Terceira passada · P3-8 — a exclusão que não promete e a linha da Lixeira (U-235)", () => {
  it("U-235 (a): com o impedimento da conferência, a descrição diz que não dá; enquanto confere, a frase de sempre", async () => {
    let responder: ((achou: boolean) => void) | undefined;
    function Conferencia({ aoConferir }: { readonly aoConferir: Parameters<ConferenciaDaExclusao>[0] }): ReactNode {
      responder = (achou) =>
        aoConferir({ conferindo: false, impedimento: achou ? new ErroDeApi(409, "Este Contato não pode ir para a lixeira.", { codigo: "CONFERENCIA_DA_EXCLUSAO" }) : null });
      return null;
    }
    render(<Cabecalho estado="ativo" conferirLixeira={(aoConferir) => <Conferencia aoConferir={aoConferir} />} />);
    fireEvent.click(within(abrirMenu()).getByRole("menuitem", { name: "Excluir" }));
    const dialogo = await screen.findByRole("alertdialog");
    // Conferindo: ainda não se sabe, e a frase é a de sempre.
    expect(descricaoDo(dialogo)).toBe("Ana vai para a Lixeira. Dá para restaurar depois, e nada que o referencia é apagado.");

    responder?.(true);
    await waitFor(() => expect(descricaoDo(dialogo)).toBe("Não dá para enviar Ana para a Lixeira."));
    expect(descricaoDo(dialogo)).not.toContain("vai para a Lixeira");
    expect(within(dialogo).getByRole("alert").textContent).toContain("Este Contato não pode ir para a lixeira.");

    // O impedimento que some (a pessoa resolveu em outra aba) devolve a frase de sempre.
    responder?.(false);
    await waitFor(() => expect(descricaoDo(dialogo)).toBe("Ana vai para a Lixeira. Dá para restaurar depois, e nada que o referencia é apagado."));
  });

  it("U-235 (a): a recusa 409 da api troca a descrição; a falha de rede (que deixa tentar de novo) não", async () => {
    const recusa = new ErroDeApi(409, "Este Contato tem 1 Negócio.", { codigo: "CONTATO_COM_NEGOCIOS" });
    let tentativa = 0;
    const excluir = vi.fn(async () => {
      tentativa += 1;
      throw tentativa === 1 ? new ErroDeApi(0, "Sem conexão com o servidor.") : recusa;
    });
    render(<Cabecalho estado="na_lixeira" excluirPermanentemente={excluir} />);
    fireEvent.click(within(abrirMenu()).getByRole("menuitem", { name: "Excluir permanentemente" }));
    const dialogo = await screen.findByRole("alertdialog");
    const deSempre = "Isto não pode ser desfeito. Ana, os Identificadores, os Endereços e os vínculos com Empresas serão apagados de vez.";
    expect(descricaoDo(dialogo)).toBe(deSempre);

    fireEvent.click(within(dialogo).getByRole("button", { name: "Excluir permanentemente" }));
    expect(await within(dialogo).findByText("Sem conexão com o servidor.")).toBeTruthy();
    expect(descricaoDo(dialogo)).toBe(deSempre);

    fireEvent.click(within(dialogo).getByRole("button", { name: "Excluir permanentemente" }));
    await waitFor(() => expect(descricaoDo(dialogo)).toBe("Não dá para excluir Ana de vez."));
    expect(within(dialogo).getByRole("alert").textContent).toContain("Este Contato tem 1 Negócio.");
    expect(descricaoDo(dialogo)).not.toContain("Isto não pode ser desfeito");
  });

  it("U-235 (a): descricaoDaExclusao diz que não dá nos dois modos, e o aviso da Lixeira só acompanha a frase de sempre", () => {
    const base = { tipo: "empresa" as const, rotulo: "Alfa", avisoDaLixeira: "Os Vínculos são encerrados." };
    expect(descricaoDaExclusao({ ...base, modo: "lixeira", travada: false })).toBe(
      "Alfa vai para a Lixeira. Dá para restaurar depois, e nada que o referencia é apagado. Os Vínculos são encerrados.",
    );
    expect(descricaoDaExclusao({ ...base, modo: "lixeira", travada: true })).toBe("Não dá para enviar Alfa para a Lixeira.");
    expect(descricaoDaExclusao({ ...base, modo: "permanente", travada: true })).toBe("Não dá para excluir Alfa de vez.");
    expect(descricaoDaExclusao({ ...base, modo: "permanente", travada: false, oQueSeApaga: "Alfa e tudo dela." })).toBe(
      "Isto não pode ser desfeito. Alfa e tudo dela.",
    );
  });

  it("P3-8: o que não tem volta confirma com o vermelho cheio (U-264); enviar à Lixeira segue o contornado", async () => {
    const { unmount } = render(<Cabecalho estado="na_lixeira" />);
    fireEvent.click(within(abrirMenu()).getByRole("menuitem", { name: "Excluir permanentemente" }));
    const deVez = within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Excluir permanentemente" });
    expect(deVez.classList.contains("btn-perigo-forte")).toBe(true);
    expect(deVez.classList.contains("btn-perigo")).toBe(false);
    unmount();

    render(<Cabecalho estado="ativo" />);
    fireEvent.click(within(abrirMenu()).getByRole("menuitem", { name: "Excluir" }));
    const paraALixeira = within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Enviar para a Lixeira" });
    expect(paraALixeira.classList.contains("btn-perigo")).toBe(true);
    expect(paraALixeira.classList.contains("btn-perigo-forte")).toBe(false);
  });

  it("U-235 (d): AcoesDaLinhaDaLixeira com motivoParaNaoExcluir desliga só o «Excluir permanentemente», com a frase; o Papel vem antes", () => {
    const frase = "Este Contato absorveu outro numa mesclagem e por isso não pode ser excluído de vez.";
    const onRestaurar = vi.fn();
    const onExcluir = vi.fn();
    const { unmount } = render(
      <AcoesDaLinhaDaLixeira rotulo="Ana" motivoParaNaoExcluir={frase} onRestaurar={onRestaurar} onExcluirPermanentemente={onExcluir} />,
    );
    const restaurar = screen.getByRole("button", { name: "Restaurar" });
    expect(restaurar.getAttribute("aria-disabled")).not.toBe("true");
    fireEvent.click(restaurar);
    expect(onRestaurar).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Ações de Ana" }));
    const excluir = screen.getByRole("menuitem", { name: "Excluir permanentemente" });
    expect(excluir.getAttribute("aria-disabled")).toBe("true");
    expect(excluir.getAttribute("title")).toBe(frase);
    fireEvent.click(excluir);
    expect(onExcluir).not.toHaveBeenCalled();
    unmount();

    // O Papel que não deixa diz a frase dele nos dois (como antes); sem motivo nenhum, o item liga.
    const papel = "Peça a quem administra o CRM.";
    const segundo = render(
      <AcoesDaLinhaDaLixeira rotulo="Ana" motivoSemPermissao={papel} motivoParaNaoExcluir={frase} onRestaurar={vi.fn()} onExcluirPermanentemente={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Ações de Ana" }));
    expect(screen.getByRole("menuitem", { name: "Excluir permanentemente" }).getAttribute("title")).toBe(papel);
    segundo.unmount();

    render(<AcoesDaLinhaDaLixeira rotulo="Ana" onRestaurar={vi.fn()} onExcluirPermanentemente={onExcluir} />);
    fireEvent.click(screen.getByRole("button", { name: "Ações de Ana" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir permanentemente" }));
    expect(onExcluir).toHaveBeenCalledTimes(1);
  });
});

describe("as peças de tela do WP5", () => {
  it("escritor-C-16: os avisos moram numa camada que flutua sobre o corpo (sticky de altura zero, pilha por cima)", () => {
    const { container } = render(
      <AvisosFlutuantes>
        <Toast tone="success" onDismiss={vi.fn()}>
          Identificador removido.
        </Toast>
      </AvisosFlutuantes>,
    );
    const camada = container.querySelector(".avisos-flutuantes");
    expect(camada?.firstElementChild?.className).toBe("avisos-flutuantes-pilha");
    expect(within(camada as HTMLElement).getByRole("status").textContent).toContain("Identificador removido.");
  });

  it("a linha de ficha (RecordRow) quebra o valor longo em vez de cortar com reticências", () => {
    render(
      <RecordPanel title="Dados">
        <dl>
          <RecordRow label="E-mail">um.endereco.de.email.bem.comprido@uma-empresa-com-dominio-longo.com.br</RecordRow>
        </dl>
      </RecordPanel>,
    );
    const valor = screen.getByText("um.endereco.de.email.bem.comprido@uma-empresa-com-dominio-longo.com.br");
    expect(valor.className).not.toContain("truncate");
    expect(valor.className).toContain("[overflow-wrap:anywhere]");
  });

  it("escritor-C-20: a raiz do CRM leva à Caixa de Entrada", () => {
    CrmPage();
    expect(redirecionar).toHaveBeenCalledWith("/crm/caixa-de-entrada");
  });
});
