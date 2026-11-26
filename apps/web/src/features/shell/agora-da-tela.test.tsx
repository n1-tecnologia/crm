// @vitest-environment jsdom
/**
 * Terceira passada · P3-2 (r2-trabalho-1-1-01) — o relógio da tela: um instante só para quem conta pelo dia, que se
 * renova na virada do minuto (e na volta à aba e no foco da janela, só quando o minuto já virou), e que não deixa timer
 * nem ouvinte sem quem o leia. Relógio falso (só `Date` e o `setTimeout`): o teste anda o tempo à mão, e
 * `vi.setSystemTime` muda a hora sem disparar o timer (a aba escondida, a máquina que dormiu).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { useAgoraDaTela } from "./agora-da-tela";

/** Quem lê o relógio: mostra o instante e guarda cada objeto que recebeu. */
const vistos: Date[] = [];
function Leitor({ nome }: { readonly nome: string }) {
  const agora = useAgoraDaTela();
  vistos.push(agora);
  return <output aria-label={nome}>{agora.toISOString()}</output>;
}

const lido = (nome = "relógio") => screen.getByRole("status", { name: nome }).textContent;

/** A aba visível ou escondida: o jsdom diz sempre "visible". */
function definirVisibilidade(estado: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => estado });
}

beforeEach(() => {
  vistos.length = 0;
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date("2026-11-26T10:00:30.000Z"));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Reflect.deleteProperty(document, "visibilityState");
});

describe("useAgoraDaTela", () => {
  it("quem monta sem ninguém lendo vê o agora, não o instante guardado no módulo (ele sobrevive entre uma casca e outra)", () => {
    render(<Leitor nome="relógio" />);
    expect(lido()).toBe("2026-11-26T10:00:30.000Z");
    cleanup();
    // Horas depois, sem ninguém lendo: quem monta de novo vê o agora, não o de antes.
    vi.setSystemTime(new Date("2026-11-26T15:42:10.000Z"));
    render(<Leitor nome="relógio" />);
    expect(lido()).toBe("2026-11-26T15:42:10.000Z");
  });

  it("o primeiro desenho já sai com o agora: a inscrição não redesenha quem lê (a casca inteira, na montagem)", () => {
    vi.setSystemTime(new Date("2026-11-26T18:20:05.000Z"));
    render(<Leitor nome="relógio" />);
    expect(lido()).toBe("2026-11-26T18:20:05.000Z");
    // Um desenho só: a leitura renovou o instante velho, e a inscrição, no mesmo minuto, não o trocou de novo.
    expect(vistos).toHaveLength(1);
  });

  it("vira na virada do minuto do relógio, e não antes; depois, a cada minuto", () => {
    render(<Leitor nome="relógio" />);
    act(() => {
      vi.advanceTimersByTime(29_999);
    });
    expect(lido()).toBe("2026-11-26T10:00:30.000Z");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(lido()).toBe("2026-11-26T10:01:00.000Z");
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(lido()).toBe("2026-11-26T10:02:00.000Z");
  });

  it("a meia-noite vira o dia de quem lê, sem remontar", () => {
    vi.setSystemTime(new Date(2026, 10, 26, 23, 59, 30));
    render(<Leitor nome="relógio" />);
    expect(new Date(lido() ?? "").getDate()).toBe(26);
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(new Date(lido() ?? "").getDate()).toBe(27);
  });

  it("a aba que volta à vista num minuto novo renova (o timer atrasou com ela escondida); a que sai de vista, não", () => {
    render(<Leitor nome="relógio" />);
    // A aba ficou escondida e o timer não disparou: o relógio passou da virada.
    vi.setSystemTime(new Date("2026-11-26T10:01:15.000Z"));
    definirVisibilidade("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(lido()).toBe("2026-11-26T10:00:30.000Z");
    definirVisibilidade("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(lido()).toBe("2026-11-26T10:01:15.000Z");
  });

  it("a janela que ganha o foco num minuto novo renova, e reagenda a virada do minuto pelo relógio de agora", () => {
    render(<Leitor nome="relógio" />);
    // A máquina dormiu: o timer de 30 s, agendado às 10:00:30, ainda não disparou, e o relógio já está em 10:01:10.
    vi.setSystemTime(new Date("2026-11-26T10:01:10.000Z"));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(lido()).toBe("2026-11-26T10:01:10.000Z");
    // O timer velho disparava 30 s depois, às 10:01:40, no meio do minuto; o novo vira só às 10:02:00.
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(lido()).toBe("2026-11-26T10:01:10.000Z");
    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    expect(lido()).toBe("2026-11-26T10:02:00.000Z");
    expect(vi.getTimerCount()).toBe(1);
  });

  it("no mesmo minuto, o foco da janela e a volta à aba não redesenham quem lê (cada alt+tab redesenhava a casca)", () => {
    render(<Leitor nome="relógio" />);
    // 10:00:52, no mesmo minuto do instante guardado (10:00:30), e antes da virada.
    act(() => {
      vi.advanceTimersByTime(22_000);
    });
    const desenhos = vistos.length;
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(vistos).toHaveLength(desenhos);
    expect(lido()).toBe("2026-11-26T10:00:30.000Z");
    // A virada do minuto continua: às 10:01:00, quem lê vê o minuto novo.
    act(() => {
      vi.advanceTimersByTime(8_000);
    });
    expect(lido()).toBe("2026-11-26T10:01:00.000Z");
  });

  it("quem lê ao mesmo tempo recebe o MESMO objeto, e entre uma renovação e outra ele não muda", () => {
    render(
      <>
        <Leitor nome="barra" />
        <Leitor nome="painel" />
      </>,
    );
    expect(lido("barra")).toBe(lido("painel"));
    const ultimos = vistos.slice(-2);
    expect(ultimos[0]).toBe(ultimos[1]);
  });

  it("sem ninguém lendo não sobra timer, e o foco da janela não acha ouvinte", () => {
    const { unmount } = render(<Leitor nome="relógio" />);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    const antes = vistos.length;
    // Num minuto novo, um ouvinte que sobrasse renovaria e agendaria a virada de novo.
    vi.setSystemTime(new Date("2026-11-26T10:03:10.000Z"));
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(vi.getTimerCount()).toBe(0);
    expect(vistos.length).toBe(antes);
  });

  it("com dois leitores, o timer é um só e só some quando o último sai", () => {
    const um = render(<Leitor nome="barra" />);
    const outro = render(<Leitor nome="painel" />);
    expect(vi.getTimerCount()).toBe(1);
    um.unmount();
    expect(vi.getTimerCount()).toBe(1);
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(lido("painel")).toBe("2026-11-26T10:01:00.000Z");
    outro.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
