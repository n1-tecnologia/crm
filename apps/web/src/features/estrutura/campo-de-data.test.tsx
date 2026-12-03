// @vitest-environment jsdom
/**
 * Terceira passada · P3-7 (r2-escritor-a-2-02) — o campo de data que não grava a data pela metade.
 *
 * O campo de data da Tarefa (o Início, o Vencimento, na ficha e na célula da Tabela) gravava a cada `onChange`: o
 * Backspace no dia deixava o valor vazio e gravava a Tarefa SEM vencimento ("Vencimento alterado."), e cada ano
 * intermediário (0002, 0020, 0202) também gravava. Agora o campo grava a data inteira depois de uma pausa
 * (`--dur-pausa-da-data`), no blur ou no Enter; o vazio com um pedaço incompleto (`validity.badInput`) nunca grava;
 * o vazio de verdade tira a data só no blur ou no Enter, e diz "Vencimento removido."; o Esc e a desmontagem
 * descartam. O Campo de data (`TaskFieldValueEditor`) segue as mesmas regras.
 *
 * O jsdom não tem os pedaços da data nem o `badInput`: o pedaço incompleto é o valor vazio com o `validity` dublado.
 * A digitação real fica para a r3.
 */

import { useEffect } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { CP } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider, useData } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { dataCompleta, TaskAttributeEditors, TaskFieldValueEditor } from "./task-editors";

const PAUSA_MS = 800;

let state: DataState;
let tarefa: Task;
/** O aviso da tela: o resultado da gravação e a frase. */
type Aviso = (resultado: { readonly ok: boolean; readonly error?: string }, frase: string) => void;
let report: Mock<Aviso>;

const TRANSPORTE: Transporte = {
  gravar: async (pedido) => ({ tipo: "estado", resultado: pedido.resultado, estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" } }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

beforeEach(() => {
  // A pausa do token, como o navegador a lê do `tokens.css` (o jsdom não carrega a folha de estilo).
  document.documentElement.style.setProperty("--dur-pausa-da-data", `${PAUSA_MS}ms`);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  state = buildSeed();
  tarefa = state.tasks.find((t) => t.listId === CP.listId && t.parentTaskId === undefined && t.lifecycle === "ativo" && t.statusId === CP.status.paraPagar)!;
  tarefa.dueDate = { form: "civilDay", value: "2026-12-04" };
  report = vi.fn<Aviso>();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** O Vencimento lido do store a cada desenho: a gravação volta pela leitura, como na ficha e na Tabela. */
function Vencimento() {
  const atual = useData((dados) => dados.tasks.find((t) => t.id === tarefa.id))!;
  return <TaskAttributeEditors task={atual} report={report} features={{ prioridade: true, estimativa: false }} apenas="vencimento" rotulo="Vencimento da conta" />;
}

function DataDeEmissao() {
  const dados = useData((d) => d);
  const atual = dados.tasks.find((t) => t.id === tarefa.id)!;
  const definicao = dados.fieldDefinitions.find((d) => d.id === CP.fields.dataEmissao)!;
  return <TaskFieldValueEditor task={atual} definition={definicao} report={report} soControle />;
}

/** O estado que a tela vê, a cada desenho (para conferir o que a gravação fez). */
let visto: DataState | null = null;

/** Fora do componente: o lint do React Compiler não deixa o desenho reatribuir variável de fora. */
function registrar(dados: DataState) {
  visto = dados;
}

function Sonda() {
  const dados = useData((d) => d);
  useEffect(() => registrar(dados));
  return null;
}

const vencimentoNoStore = (): Task["dueDate"] => {
  if (!visto) throw new Error("a sonda ainda não viu o estado");
  return visto.tasks.find((t) => t.id === tarefa.id)?.dueDate;
};

function montar(no: React.ReactNode) {
  visto = null;
  return render(
    <StoreProvider sessao={{ memberId: state.workspace.ownerMemberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
      <Sonda />
      {no}
    </StoreProvider>,
  );
}

/** O pedaço incompleto: o navegador deixa o valor vazio e marca `validity.badInput`. */
function comPedacoIncompleto(campo: HTMLInputElement, incompleto: boolean) {
  Object.defineProperty(campo, "validity", { configurable: true, get: () => ({ badInput: incompleto }) });
}

const gravacoes = () => report.mock.calls.filter(([resultado, frase]) => resultado.ok && frase !== "");

describe("o campo de data grava só a data inteira (r2-escritor-a-2-02)", () => {
  it("o Backspace no dia (vazio com o pedaço incompleto) não grava nem pela pausa nem no blur, e o campo volta à data gravada", () => {
    montar(<Vencimento />);
    const campo = screen.getByLabelText("Vencimento da conta") as HTMLInputElement;
    act(() => campo.focus());
    comPedacoIncompleto(campo, true);
    fireEvent.change(campo, { target: { value: "" } });
    act(() => {
      vi.advanceTimersByTime(PAUSA_MS * 3);
    });
    expect(report).not.toHaveBeenCalled();
    act(() => campo.blur());
    expect(report).not.toHaveBeenCalled();
    expect(vencimentoNoStore()).toEqual({ form: "civilDay", value: "2026-12-04" });
    expect(campo.value).toBe("2026-12-04");
  });

  it("a data inteira grava UMA vez, ao fim da pausa, mesmo com vários `onChange` no caminho", () => {
    montar(<Vencimento />);
    const campo = screen.getByLabelText("Vencimento da conta") as HTMLInputElement;
    act(() => campo.focus());
    fireEvent.change(campo, { target: { value: "2026-12-05" } });
    fireEvent.change(campo, { target: { value: "2026-12-06" } });
    fireEvent.change(campo, { target: { value: "2026-12-07" } });
    act(() => {
      vi.advanceTimersByTime(PAUSA_MS - 1);
    });
    expect(report).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(gravacoes()).toHaveLength(1);
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ ok: true }), "Vencimento alterado.");
    expect(vencimentoNoStore()).toEqual({ form: "civilDay", value: "2026-12-07" });
    // O blur depois da gravação não grava de novo.
    act(() => campo.blur());
    expect(gravacoes()).toHaveLength(1);
  });

  it("o ano no meio da digitação (0020) não grava nem pela pausa nem no blur", () => {
    montar(<Vencimento />);
    const campo = screen.getByLabelText("Vencimento da conta") as HTMLInputElement;
    act(() => campo.focus());
    fireEvent.change(campo, { target: { value: "0020-12-04" } });
    act(() => {
      vi.advanceTimersByTime(PAUSA_MS * 3);
    });
    act(() => campo.blur());
    expect(report).not.toHaveBeenCalled();
    expect(campo.value).toBe("2026-12-04");
  });

  it("o Enter grava na hora, sem esperar a pausa", () => {
    montar(<Vencimento />);
    const campo = screen.getByLabelText("Vencimento da conta") as HTMLInputElement;
    act(() => campo.focus());
    fireEvent.change(campo, { target: { value: "2026-12-09" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(gravacoes()).toHaveLength(1);
    expect(vencimentoNoStore()).toEqual({ form: "civilDay", value: "2026-12-09" });
    act(() => {
      vi.advanceTimersByTime(PAUSA_MS * 2);
    });
    expect(gravacoes()).toHaveLength(1);
  });

  it("o Esc descarta o rascunho e a pausa", () => {
    montar(<Vencimento />);
    const campo = screen.getByLabelText("Vencimento da conta") as HTMLInputElement;
    act(() => campo.focus());
    fireEvent.change(campo, { target: { value: "2026-12-09" } });
    fireEvent.keyDown(campo, { key: "Escape" });
    act(() => {
      vi.advanceTimersByTime(PAUSA_MS * 2);
    });
    act(() => campo.blur());
    expect(report).not.toHaveBeenCalled();
    expect(campo.value).toBe("2026-12-04");
  });

  it("os três pedaços limpos tiram a data só no blur (nunca pela pausa), com «Vencimento removido.»", () => {
    montar(<Vencimento />);
    const campo = screen.getByLabelText("Vencimento da conta") as HTMLInputElement;
    act(() => campo.focus());
    comPedacoIncompleto(campo, false);
    fireEvent.change(campo, { target: { value: "" } });
    act(() => {
      vi.advanceTimersByTime(PAUSA_MS * 3);
    });
    expect(report).not.toHaveBeenCalled();
    act(() => campo.blur());
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ ok: true }), "Vencimento removido.");
    expect(vencimentoNoStore()).toBeUndefined();
  });

  it("desmontar com a pausa a correr não grava", () => {
    const { unmount } = montar(<Vencimento />);
    const campo = screen.getByLabelText("Vencimento da conta") as HTMLInputElement;
    act(() => campo.focus());
    fireEvent.change(campo, { target: { value: "2026-12-09" } });
    unmount();
    act(() => {
      vi.advanceTimersByTime(PAUSA_MS * 3);
    });
    expect(report).not.toHaveBeenCalled();
  });
});

describe("o Campo de data segue as mesmas regras (r2-escritor-a-2-02)", () => {
  it("o pedaço incompleto não grava, a data inteira grava depois da pausa, e o vazio de verdade tira no blur", () => {
    montar(<DataDeEmissao />);
    const campo = screen.getByLabelText("Data de Emissão") as HTMLInputElement;
    const gravado = campo.value;
    act(() => campo.focus());
    comPedacoIncompleto(campo, true);
    fireEvent.change(campo, { target: { value: "" } });
    act(() => {
      vi.advanceTimersByTime(PAUSA_MS * 2);
    });
    act(() => campo.blur());
    expect(report).not.toHaveBeenCalled();
    expect(campo.value).toBe(gravado);

    act(() => campo.focus());
    fireEvent.change(campo, { target: { value: "2026-11-20" } });
    expect(report).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(PAUSA_MS);
    });
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ ok: true }), "Campo “Data de Emissão” gravado.");
    act(() => campo.blur());
    expect(report).toHaveBeenCalledTimes(1);

    act(() => campo.focus());
    comPedacoIncompleto(campo, false);
    fireEvent.change(campo, { target: { value: "" } });
    act(() => {
      vi.advanceTimersByTime(PAUSA_MS * 2);
    });
    expect(report).toHaveBeenCalledTimes(1);
    act(() => campo.blur());
    expect(report).toHaveBeenCalledTimes(2);
    expect(campo.value).toBe("");
  });
});

describe("a regra da data inteira e o token da pausa", () => {
  it("só a data com o ano de quatro algarismos a partir de 1000 vale, no `date` e no `datetime-local`", () => {
    expect(dataCompleta("2026-12-04", "date")).toBe(true);
    expect(dataCompleta("0020-12-04", "date")).toBe(false);
    expect(dataCompleta("0202-12-04", "date")).toBe(false);
    expect(dataCompleta("", "date")).toBe(false);
    expect(dataCompleta("2026-12-04T14:30", "datetime-local")).toBe(true);
    expect(dataCompleta("2026-12-04", "datetime-local")).toBe(false);
    expect(dataCompleta("0002-12-04T14:30", "datetime-local")).toBe(false);
  });

  it("a pausa é um token de tempo do `tokens.css` (a sentinela barra a duração crua no componente)", () => {
    const tokens = readFileSync(join(__dirname, "..", "..", "estilos", "tokens.css"), "utf8");
    expect(tokens).toMatch(/--dur-pausa-da-data:\s*800ms;/);
    const fonte = readFileSync(join(__dirname, "task-editors.tsx"), "utf8");
    expect(fonte).toContain('lerDuracao("--dur-pausa-da-data", { medidor: true })');
  });
});
