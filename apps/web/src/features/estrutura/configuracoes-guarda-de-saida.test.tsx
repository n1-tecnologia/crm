// @vitest-environment jsdom
/**
 * Terceira passada · P3-7 (U-225) — as Configurações de Espaço, Pasta e Lista seguram a saída da página com a edição
 * não salva. A aba Geral fica montada nas outras abas (trocar de aba não perdia nada), mas um link da árvore ou da trilha
 * levava a outra página e o rascunho de Nome, Descrição, cor e privacidade sumia sem pergunta. Agora a saída pergunta
 * "Descartar as alterações?" (o mesmo gesto e os mesmos nomes do descarte dos formulários do CRM); continuar editando
 * fica, descartar navega para onde a pessoa ia. Trocar de aba não pergunta.
 *
 * Revisão do P3-7: o contêiner que deixa de ser alcançável com a edição a meio leva as Configurações ao "não
 * encontrado", sem o diálogo que responde à guarda; o formulário avisa o fim da pendência ao desmontar, e a guarda solta.
 */

import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider, useRehidratar } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { useNavegar } from "@/features/shell/navegacao";
import { ContainerSettings } from "./container-settings";

const navegacao = vi.hoisted(() => ({ params: new URLSearchParams(), replace: vi.fn(), push: vi.fn() }));

vi.mock("@/dados/crm/canais", () => ({
  useCanais: () => ({ data: { ok: true, itens: [], total: 0 } }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/listas/lst_prospeccao/configuracoes",
  useRouter: () => ({ replace: navegacao.replace, push: navegacao.push }),
  useSearchParams: () => navegacao.params,
}));

const TRANSPORTE: Transporte = {
  gravar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

let estado: DataState;

beforeEach(() => {
  navegacao.params = new URLSearchParams();
  navegacao.replace.mockReset();
  navegacao.push.mockReset();
  window.history.replaceState(null, "", "/estrutura/listas/lst_prospeccao/configuracoes");
  estado = buildSeed();
});

afterEach(() => cleanup());

/** O botão do trilho da casca: chama `navegar`, não é um `<a>`. */
function BotaoDoTrilho() {
  const [navegar] = useNavegar();
  return (
    <button type="button" onClick={() => navegar("/crm")}>
      Trilho do CRM
    </button>
  );
}

/** A releitura do servidor (`GET /estado`), a mesma que a revisão pede quando outro Membro grava. */
function BotaoDeReler() {
  const reler = useRehidratar();
  return (
    <button type="button" onClick={() => void reler()}>
      Reler o estado
    </button>
  );
}

function Tela({ children, transporte = TRANSPORTE }: { readonly children: ReactNode; readonly transporte?: Transporte }) {
  return (
    <StoreProvider sessao={{ memberId: estado.workspace.ownerMemberId }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporte}>
      {/* Um item da árvore: um link do app para outra página. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/estrutura/listas/lst_outra">Outra Lista</a>
      <BotaoDoTrilho />
      <BotaoDeReler />
      {children}
    </StoreProvider>
  );
}

function montar(kind: "space" | "folder" | "list" = "list", id = "lst_prospeccao") {
  return render(
    <Tela>
      <ContainerSettings kind={kind} id={id} />
    </Tela>,
  );
}

/** Clica num link e diz se o navegador seguiria (o padrão não foi cancelado por ninguém antes da borbulha). */
function clicarNoLink(link: HTMLElement): boolean {
  let seguiria = false;
  const depois = (evento: MouseEvent) => {
    seguiria = !evento.defaultPrevented;
    evento.preventDefault();
  };
  window.addEventListener("click", depois);
  fireEvent.click(link);
  window.removeEventListener("click", depois);
  return seguiria;
}

const descricao = () => screen.getByLabelText("Descrição", { exact: false }) as HTMLTextAreaElement;

describe("Configurações: sair com a edição não salva pergunta antes (U-225)", () => {
  it("a Descrição mudada e o clique num link de outra página abrem «Descartar as alterações?» sem navegar", () => {
    montar();
    fireEvent.change(descricao(), { target: { value: "Rascunho que não salvei" } });
    expect(clicarNoLink(screen.getByRole("link", { name: "Outra Lista" }))).toBe(false);
    const pergunta = screen.getByRole("alertdialog", { name: "Descartar as alterações?" });
    expect(pergunta.textContent).toContain("O que você mudou nesta Lista ainda não foi salvo e se perde ao sair.");
    expect(navegacao.push).not.toHaveBeenCalled();
  });

  it("«Continuar editando» fecha a pergunta e a Descrição continua lá; «Descartar alterações» navega para onde a pessoa ia", () => {
    montar();
    fireEvent.change(descricao(), { target: { value: "Rascunho que não salvei" } });
    fireEvent.click(screen.getByRole("link", { name: "Outra Lista" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Continuar editando" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(descricao().value).toBe("Rascunho que não salvei");
    expect(navegacao.push).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("link", { name: "Outra Lista" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Descartar alterações" }));
    expect(navegacao.push).toHaveBeenCalledWith("/estrutura/listas/lst_outra");
  });

  it("o trilho da casca (`navegar`) também pergunta, e a trilha do cabeçalho também", () => {
    montar();
    fireEvent.change(descricao(), { target: { value: "Rascunho" } });
    fireEvent.click(screen.getByRole("button", { name: "Trilho do CRM" }));
    expect(navegacao.push).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "Descartar as alterações?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar editando" }));

    const trilha = screen.getByRole("heading", { level: 1 }).closest("header") as HTMLElement;
    const linkDaTrilha = within(trilha).getAllByRole("link")[0]!;
    expect(clicarNoLink(linkDaTrilha)).toBe(false);
    expect(screen.getByRole("alertdialog", { name: "Descartar as alterações?" })).toBeTruthy();
  });

  it("trocar de aba não pergunta, e a pergunta aparece também com outra aba à vista (a Geral escondida guarda a edição)", () => {
    const { rerender } = montar();
    fireEvent.change(descricao(), { target: { value: "Rascunho" } });
    fireEvent.click(screen.getByRole("tab", { name: "Status" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(navegacao.replace).toHaveBeenCalled();

    navegacao.params = new URLSearchParams({ aba: "status" });
    rerender(
      <Tela>
        <ContainerSettings kind="list" id="lst_prospeccao" />
      </Tela>,
    );
    expect(screen.getByRole("tab", { selected: true }).textContent).toBe("Status");
    fireEvent.click(screen.getByRole("link", { name: "Outra Lista" }));
    const pergunta = screen.getByRole("alertdialog", { name: "Descartar as alterações?" });
    // A pergunta está à vista: fora do painel da aba Geral, que está escondido.
    expect(pergunta.closest("[hidden]")).toBeNull();
  });

  it("sem mudança, o link navega sem perguntar, e desfeita a mudança também", () => {
    montar();
    expect(clicarNoLink(screen.getByRole("link", { name: "Outra Lista" }))).toBe(true);
    expect(screen.queryByRole("alertdialog")).toBeNull();

    const original = descricao().value;
    fireEvent.change(descricao(), { target: { value: `${original} e mais` } });
    fireEvent.change(descricao(), { target: { value: original } });
    expect(clicarNoLink(screen.getByRole("link", { name: "Outra Lista" }))).toBe(true);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("no Espaço e na Pasta a pergunta diz o nível", () => {
    montar("space", estado.spaces[0]!.id);
    fireEvent.change(descricao(), { target: { value: "Rascunho do Espaço" } });
    fireEvent.click(screen.getByRole("link", { name: "Outra Lista" }));
    expect(screen.getByRole("alertdialog").textContent).toContain("O que você mudou neste Espaço ainda não foi salvo");
    cleanup();

    const pasta = estado.folders.find((f) => f.parentType === "space" && f.lifecycle === "ativo")!;
    montar("folder", pasta.id);
    fireEvent.change(descricao(), { target: { value: "Rascunho da Pasta" } });
    fireEvent.click(screen.getByRole("link", { name: "Outra Lista" }));
    expect(screen.getByRole("alertdialog").textContent).toContain("O que você mudou nesta Pasta ainda não foi salvo");
  });

  it("a Lista que deixa de ser alcançável com a Descrição mudada solta a guarda: no «não encontrado», o link e o trilho voltam a navegar", async () => {
    // O `GET /estado` chega recortado pelo que o Membro alcança (PRIV-03): a Lista que outro Membro tornou privada, sem
    // incluir quem edita, some da releitura.
    const doServidor = buildSeed();
    const semALista: DataState = { ...doServidor, lists: doServidor.lists.filter((lista) => lista.id !== "lst_prospeccao") };
    const transporte: Transporte = {
      ...TRANSPORTE,
      hidratar: async () => ({ data: semALista, revisao: 2, ordens: {}, memberId: estado.workspace.ownerMemberId }),
    };
    render(
      <Tela transporte={transporte}>
        <ContainerSettings kind="list" id="lst_prospeccao" />
      </Tela>,
    );
    fireEvent.change(descricao(), { target: { value: "Rascunho que não salvei" } });
    // Com a Lista à vista, a guarda segura (e a pergunta responde).
    expect(clicarNoLink(screen.getByRole("link", { name: "Outra Lista" }))).toBe(false);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Continuar editando" }));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reler o estado" }));
    });
    expect(screen.getByText("Lista não encontrada.")).toBeTruthy();
    // Sem a Lista não há diálogo nenhum para responder: a guarda não segura mais nada.
    expect(clicarNoLink(screen.getByRole("link", { name: "Outra Lista" }))).toBe(true);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Trilho do CRM" }));
    expect(navegacao.push).toHaveBeenCalledWith("/crm");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
