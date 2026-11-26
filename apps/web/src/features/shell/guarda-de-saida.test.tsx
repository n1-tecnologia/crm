// @vitest-environment jsdom
/**
 * Terceira passada · P3-7 (U-225) — a guarda de saída da casca (`features/shell/guarda-de-saida.ts`): o destino de um
 * clique que deixaria a página e o gancho que segura as três portas de saída (o `beforeunload`, o clique num link de
 * outra página do app e todo `navegar` da casca). Nasceu no Construtor de Agentes (WP6a) e veio para a casca quando as
 * Configurações de Espaço, Pasta e Lista precisaram dela.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { destinoDoClique, outraPagina, useGuardaDeSaida } from "./guarda-de-saida";
import { useNavegar } from "./navegacao";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/estrutura/listas/lst_x/configuracoes",
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  push.mockReset();
  window.history.replaceState(null, "", "/estrutura/listas/lst_x/configuracoes?aba=geral");
});

afterEach(() => cleanup());

/** Um clique de verdade num nó (o evento sai do nó e sobe), com as teclas pedidas. */
function cliqueEm(alvo: Element, extra: MouseEventInit = {}): MouseEvent {
  const evento = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...extra });
  Object.defineProperty(evento, "target", { value: alvo });
  return evento;
}

describe("o destino de um clique (U-225)", () => {
  it("outra página do app conta; a mesma página com outra busca, outro site e o mesmo endereço, não", () => {
    expect(outraPagina("/estrutura/listas/lst_y")).toBe("/estrutura/listas/lst_y");
    expect(outraPagina("/estrutura/pastas/fld_a?aba=status#topo")).toBe("/estrutura/pastas/fld_a?aba=status#topo");
    expect(outraPagina("/estrutura/listas/lst_x/configuracoes?aba=status")).toBeNull();
    expect(outraPagina("https://exemplo.com/estrutura")).toBeNull();
  });

  it("o link de outra aba, de download, com tecla modificadora ou já cancelado não conta", () => {
    document.body.innerHTML = `
      <a id="comum" href="/estrutura/listas/lst_y">comum</a>
      <a id="aba" href="/estrutura/listas/lst_y" target="_blank">aba</a>
      <a id="baixar" href="/estrutura/listas/lst_y" download>baixar</a>
      <a id="busca" href="?aba=campos">busca</a>
      <a id="filho" href="/estrutura/pastas/fld_a"><span>dentro</span></a>`;
    const no = (id: string) => document.getElementById(id) as Element;
    expect(destinoDoClique(cliqueEm(no("comum")))).toBe("/estrutura/listas/lst_y");
    expect(destinoDoClique(cliqueEm(no("filho").firstElementChild as Element))).toBe("/estrutura/pastas/fld_a");
    expect(destinoDoClique(cliqueEm(no("aba")))).toBeNull();
    expect(destinoDoClique(cliqueEm(no("baixar")))).toBeNull();
    expect(destinoDoClique(cliqueEm(no("busca")))).toBeNull();
    expect(destinoDoClique(cliqueEm(no("comum"), { ctrlKey: true }))).toBeNull();
    expect(destinoDoClique(cliqueEm(no("comum"), { metaKey: true }))).toBeNull();
    expect(destinoDoClique(cliqueEm(no("comum"), { button: 1 }))).toBeNull();
    const cancelado = cliqueEm(no("comum"));
    cancelado.preventDefault();
    expect(destinoDoClique(cancelado)).toBeNull();
    document.body.innerHTML = "";
  });
});

function Tela({ ativa, aoSegurar }: { readonly ativa: boolean; readonly aoSegurar: (destino: string) => void }) {
  useGuardaDeSaida(ativa, aoSegurar);
  const [navegar] = useNavegar();
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/estrutura/pastas/fld_a">Pasta A</a>
      <button type="button" onClick={() => navegar("/crm")}>
        CRM
      </button>
    </>
  );
}

describe("o gancho da guarda de saída (U-225)", () => {
  it("ligado, o clique num link de outra página e o `navegar` da casca são segurados e entregam o destino", () => {
    const aoSegurar = vi.fn();
    render(<Tela ativa aoSegurar={aoSegurar} />);
    // O jsdom não navega entre documentos: o que prova é o padrão cancelado pela guarda, na captura (o `fireEvent`
    // devolve `false` quando alguém cancelou o evento), e a borbulha que não chega a quem viria depois.
    let chegouDepois = false;
    const depois = () => {
      chegouDepois = true;
    };
    window.addEventListener("click", depois);
    expect(fireEvent.click(screen.getByRole("link", { name: "Pasta A" }))).toBe(false);
    window.removeEventListener("click", depois);
    expect(chegouDepois).toBe(false);
    expect(aoSegurar).toHaveBeenLastCalledWith("/estrutura/pastas/fld_a");

    fireEvent.click(screen.getByRole("button", { name: "CRM" }));
    expect(push).not.toHaveBeenCalled();
    expect(aoSegurar).toHaveBeenLastCalledWith("/crm");
  });

  it("ligado, recarregar ou fechar a aba pede a confirmação do navegador", () => {
    render(<Tela ativa aoSegurar={vi.fn()} />);
    const evento = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(true);
  });

  it("desligado, nada é segurado: o link segue, o `navegar` navega e o `beforeunload` passa", () => {
    const aoSegurar = vi.fn();
    render(<Tela ativa={false} aoSegurar={aoSegurar} />);
    let navegou = false;
    const depois = (evento: MouseEvent) => {
      navegou = !evento.defaultPrevented;
      evento.preventDefault();
    };
    window.addEventListener("click", depois);
    fireEvent.click(screen.getByRole("link", { name: "Pasta A" }));
    window.removeEventListener("click", depois);
    expect(navegou).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "CRM" }));
    expect(push).toHaveBeenCalledWith("/crm");
    const evento = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(false);
    expect(aoSegurar).not.toHaveBeenCalled();
  });

  it("desmontada, a guarda solta as três portas", () => {
    const aoSegurar = vi.fn();
    const { unmount } = render(<Tela ativa aoSegurar={aoSegurar} />);
    unmount();
    const evento = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(false);
    render(<Tela ativa={false} aoSegurar={aoSegurar} />);
    fireEvent.click(screen.getByRole("button", { name: "CRM" }));
    expect(push).toHaveBeenCalledWith("/crm");
    expect(aoSegurar).not.toHaveBeenCalled();
  });
});
