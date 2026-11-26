// @vitest-environment jsdom
/** 15-06 Task 2 — o avatar do modelo novo desenha as iniciais como `ContactAvatar`, sem ler o store. */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ActorAvatar } from "@/features/shell/ui";
import { AvatarDoContato, iniciaisDoNome } from "./avatar-do-contato";

afterEach(cleanup);

describe("AvatarDoContato", () => {
  it("mostra as duas primeiras iniciais em maiúscula e o nome para leitor de tela", () => {
    render(<AvatarDoContato nome="ana" sobrenome="souza lima" />);
    expect(screen.getByText("AS")).toBeTruthy();
    expect(screen.getByText("ana souza lima")).toBeTruthy();
  });

  it("sem sobrenome usa só o nome; sem nada cai em 'Contato sem nome' com as iniciais dele", () => {
    const { unmount } = render(<AvatarDoContato nome="Bia" />);
    expect(screen.getByText("B")).toBeTruthy();
    unmount();
    render(<AvatarDoContato nome={null} sobrenome={null} />);
    expect(screen.getByText("Contato sem nome")).toBeTruthy();
  });

  it("o tamanho grande usa o lado de 64px do ContactAvatar", () => {
    const { container } = render(<AvatarDoContato nome="Ana" tamanho="grande" />);
    expect(container.querySelector("span")?.className).toContain("size-16");
  });

  it("WP3 (crm-17): pontuação não é inicial — “Demo (acesso de teste)” é DA, nunca D(", () => {
    expect(iniciaisDoNome("Demo (acesso de teste)")).toBe("DA");
    expect(iniciaisDoNome("  ana   souza ")).toBe("AS");
    expect(iniciaisDoNome("(sem) — nome")).toBe("SN");
    expect(iniciaisDoNome("Élida Ünal")).toBe("ÉÜ");
    expect(iniciaisDoNome("— ()")).toBe("");
    render(<AvatarDoContato nome="Demo" sobrenome="(acesso de teste)" />);
    expect(screen.getByText("DA")).toBeTruthy();
  });

  it("Terceira passada · P3-3 (U-125): decorativo sai inteiro do leitor de tela (aria-hidden), sem o nome em sr-only nem o title", () => {
    const decorativo = render(<AvatarDoContato nome="Ana" sobrenome="Souza" decorativo />).container.firstElementChild as HTMLElement;
    expect(decorativo.getAttribute("aria-hidden")).toBe("true");
    expect(decorativo.hasAttribute("title")).toBe(false);
    expect(decorativo.querySelector(".sr-only")).toBeNull();
    expect(decorativo.textContent).toBe("AS");
    cleanup();
    // Sem a prop, o de sempre: o title e o nome para o leitor de tela.
    const comNome = render(<AvatarDoContato nome="Ana" sobrenome="Souza" />).container.firstElementChild as HTMLElement;
    expect(comNome.getAttribute("title")).toBe("Ana Souza");
    expect(comNome.querySelector(".sr-only")?.textContent).toBe("Ana Souza");
    expect(comNome.hasAttribute("aria-hidden")).toBe(false);
  });

  it("WP3 (crm-17): o avatar do Ator (quem respondeu no fio) segue a mesma regra e diz o nome no title", () => {
    render(<ActorAvatar kind="member" name="Demo (acesso de teste)" />);
    expect(screen.getByText("DA")).toBeTruthy();
    expect(screen.queryByText("D(")).toBeNull();
    expect(screen.getByTitle("Demo (acesso de teste) · Membro")).toBeTruthy();
  });
});
