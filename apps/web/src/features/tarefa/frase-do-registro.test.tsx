// @vitest-environment jsdom
/**
 * Segunda passada do pente fino (U-184, U-069) — o Registro de Atividade da Tarefa e da conta em palavras de quem
 * usa: as datas em dd/mm/aaaa, a Prioridade como a ficha a mostra, "Importada do ClickUp" sem o código da origem, o
 * Status inicial numa frase só, o Ator sistema sem o e-mail técnico de quem rodou a importação, e "quem · o quê".
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { CP } from "@n1/dominio/operations";
import type { ActivityRecord, ActorRef } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { makeFormatters } from "@/features/shell/format";
import { DETALHE_DA_LACUNA, detalheDaLacuna, FeedDeAtividade, fraseDoRegistro } from "./feed-de-atividade";
import { Timeline } from "./timeline";

afterEach(() => cleanup());

const FUSO = "America/Sao_Paulo";
const IMPORTACAO: ActorRef = { kind: "system", id: "importacao:clickup:901107637383" };
const QUEM_RODOU: ActorRef = { kind: "member", id: "mem_ferramentas" };

function registro(parcial: Partial<ActivityRecord> & Pick<ActivityRecord, "action">): ActivityRecord {
  return {
    id: `atv_${parcial.action}`,
    workspaceId: "ws",
    actor: { kind: "member", id: "mem_thiago" },
    objectType: "task",
    objectId: "tsk_1",
    objectName: "Conta",
    result: "ok",
    at: "2026-11-20T10:00:00.000Z",
    ...parcial,
  } as ActivityRecord;
}

describe("fraseDoRegistro (U-184)", () => {
  it("«Tarefa importada · clickup:<id>» vira «Importada do ClickUp», sem o código, e o Ator sistema não leva o «em nome de»", () => {
    const frase = fraseDoRegistro(registro({ action: "Tarefa importada", actor: IMPORTACAO, delegate: QUEM_RODOU, detail: "clickup:901107637383" }), FUSO);
    expect(frase.acao).toBe("Importada do ClickUp");
    expect(frase.detalhe).toBeUndefined();
    expect(frase.mostraDelegado).toBe(false);
    // A importação genérica grava só "clickup" no detalhe.
    expect(fraseDoRegistro(registro({ action: "Tarefa importada", actor: IMPORTACAO, detail: "clickup" }), FUSO).acao).toBe("Importada do ClickUp");
  });

  it("o primeiro «Status alterado» (sem antes) é «Status definido como …», sem repetir o Status no detalhe", () => {
    const frase = fraseDoRegistro(registro({ action: "Status alterado", actor: IMPORTACAO, after: "para pagar", detail: "PARA PAGAR" }), FUSO);
    expect(frase.acao).toBe("Status definido como para pagar");
    expect(frase.antesDepois).toBe("");
    expect(frase.detalhe).toBeUndefined();
    // Uma troca de verdade continua "(antes → depois)", e o detalhe que diz algo fica.
    const troca = fraseDoRegistro(registro({ action: "Status alterado", before: "para pagar", after: "pago", detail: "baixa manual" }), FUSO);
    expect(troca.acao).toBe("Status alterado");
    expect(troca.antesDepois).toBe(" (para pagar → pago)");
    expect(troca.detalhe).toBe("baixa manual");
  });

  it("a Prioridade sai como a ficha a mostra, e as datas em dd/mm/aaaa (o vazio é «vazio», nunca travessão)", () => {
    expect(fraseDoRegistro(registro({ action: "Prioridade alterada", before: "sem prioridade", after: "alta" }), FUSO).antesDepois).toBe(" (Sem prioridade → Alta)");
    expect(fraseDoRegistro(registro({ action: "Vencimento alterado", after: "2026-11-28" }), FUSO).antesDepois).toBe(" (vazio → 28/11/2026)");
    expect(fraseDoRegistro(registro({ action: "Vencimento alterado", before: "2026-11-28", after: "2026-11-27" }), FUSO).antesDepois).toBe(" (28/11/2026 → 27/11/2026)");
  });

  it("do Ator de integração, só o rótulo da ação: nem antes, nem depois, nem detalhe (T-02-10)", () => {
    const frase = fraseDoRegistro(
      registro({ action: "Webhook processado", actor: { kind: "integration", id: "itg_omie" }, before: "pendente", after: "confirmado", detail: "cliente 12.345.678/0001-95" }),
      FUSO,
    );
    expect(frase).toEqual({ acao: "Webhook processado", antesDepois: "", mostraDelegado: true });
  });

  it("o Membro que age em nome de outro continua dizendo em nome de quem (só o sistema perde o «em nome de»)", () => {
    expect(fraseDoRegistro(registro({ action: "Comentário resolvido", delegate: QUEM_RODOU }), FUSO).mostraDelegado).toBe(true);
    expect(fraseDoRegistro(registro({ action: "Comentário resolvido", actor: { kind: "agent", id: "agt_1" }, delegate: QUEM_RODOU }), FUSO).mostraDelegado).toBe(true);
  });

  it("Terceira passada · P3-5 (U-011): «Lacuna de importação» vira «Dados incompletos na importação», com o que faltou em palavras", () => {
    const frase = fraseDoRegistro(registro({ action: "Lacuna de importação", actor: IMPORTACAO, delegate: QUEM_RODOU, detail: "sem-cliente" }), FUSO);
    expect(frase.acao).toBe("Dados incompletos na importação");
    expect(frase.detalhe).toBe("sem cliente");
    expect(frase.antesDepois).toBe("");
    // O Ator sistema continua sem o "em nome de" (a conta técnica que rodou a importação).
    expect(frase.mostraDelegado).toBe(false);
    // Sem detalhe gravado, nenhum detalhe inventado.
    expect(fraseDoRegistro(registro({ action: "Lacuna de importação", actor: IMPORTACAO }), FUSO).detalhe).toBeUndefined();
  });

  it("Terceira passada · P3-5 (U-011): a categoria crua da importação nunca chega à linha; a que tem id legado se lê sem ele", () => {
    const detalhe = (categoria: string) => fraseDoRegistro(registro({ action: "Lacuna de importação", actor: IMPORTACAO, detail: categoria }), FUSO).detalhe;
    expect(detalhe("data_de_criacao_ausente")).toBe("sem a data de criação");
    expect(detalhe("centro_de_custo_ausente")).toBe("sem Centro de Custo");
    expect(detalhe("anexo_nao_importado")).toBe("anexo não importado");
    expect(detalhe("campo_sem_destino")).toBe("Campo do ClickUp sem lugar aqui");
    expect(detalhe("vencimento_l_diverge_do_nativo")).toBe("vencimento do Campo diferente do da conta");
    expect(detalhe("responsavel_nao_resolvido")).toBe("Responsável sem Membro correspondente");
    // O id legado depois de ":" não diz nada a ninguém (como o número da Lista de origem do "Importada do ClickUp").
    expect(detalhe("parcela-duplicada:868cpdawp")).toBe("parcela duplicada no ClickUp");
    expect(detalhe("subtarefa-desamarrada:868cpdaaa")).toBe("era Subtarefa no ClickUp");
  });

  it("Terceira passada · P3-5 (U-011): a categoria desconhecida não vai à tela: a linha fica só com a ação", () => {
    for (const categoria of ["categoria_que_ninguem_grava", "constructor", "toString", "", "   "]) {
      const frase = fraseDoRegistro(registro({ action: "Lacuna de importação", actor: IMPORTACAO, detail: categoria }), FUSO);
      expect(frase.acao, categoria).toBe("Dados incompletos na importação");
      expect(frase.detalhe, categoria).toBeUndefined();
    }
    expect(detalheDaLacuna(undefined)).toBeUndefined();
    // Do Ator de integração, nem a categoria conhecida (T-02-10).
    expect(fraseDoRegistro(registro({ action: "Lacuna de importação", actor: { kind: "integration", id: "itg_omie" }, detail: "valor_ausente" }), FUSO).detalhe).toBeUndefined();
  });

  it("Terceira passada · P3-5 (U-011): toda frase do mapa é texto de tela, nunca código: sem sublinhado, travessão nem caixa alta", () => {
    expect(DETALHE_DA_LACUNA.size).toBeGreaterThan(30);
    for (const [categoria, frase] of DETALHE_DA_LACUNA) {
      expect(categoria, categoria).toMatch(/^[a-z]+(?:[_-][a-z]+)*$/);
      expect(frase, categoria).not.toBe(categoria);
      expect(frase, categoria).not.toMatch(/[_—]/);
      expect(frase, categoria).not.toBe(frase.toLocaleUpperCase("pt-BR"));
      expect(frase.trim(), categoria).toBe(frase);
    }
  });
});

describe("Terceira passada · P3-5 — a lacuna na Timeline e no Feed (U-011)", () => {
  it("a Timeline da conta diz «Sistema · Dados incompletos na importação · <detalhe>», sem o jargão «Lacuna»", () => {
    const state = buildSeed();
    const conta = state.tasks.find((t) => t.listId === CP.listId && t.lifecycle === "ativo")!;
    state.activity.push(
      registro({ id: "atv_lacuna", action: "Lacuna de importação", actor: IMPORTACAO, detail: "data_de_criacao_ausente", objectId: conta.id, at: "2020-01-01T10:00:00.000Z" }),
    );
    const transporte: Transporte = {
      gravar: vi.fn(),
      hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    };
    const { container } = render(
      <StoreProvider sessao={{ memberId: state.workspace.ownerMemberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
        <Timeline task={conta} fmt={makeFormatters(state.workspace.locale)} readOnly />
      </StoreProvider>,
    );
    const texto = container.textContent ?? "";
    expect(texto).toContain("Sistema · Dados incompletos na importação · sem a data de criação");
    expect(texto).not.toContain("Lacuna de importação");
    // A categoria crua que a importação grava não chega à tela.
    expect(texto).not.toContain("data_de_criacao_ausente");
  });

  it("o Feed da Tarefa diz a frase nova", () => {
    const nomes = (actor: ActorRef) => (actor.kind === "system" ? "Sistema" : "Thiago");
    render(<FeedDeAtividade registros={[registro({ id: "atv_l", action: "Lacuna de importação", actor: IMPORTACAO, detail: "sem-cliente" })]} authorLabel={nomes} timeZone={FUSO} busca="" />);
    const feed = screen.getByRole("list", { name: "Registro de Atividade" });
    expect(feed.textContent).toContain("Sistema · Dados incompletos na importação");
    expect(feed.textContent).not.toContain("Lacuna");
  });
});

describe("Timeline da conta — a mesma frase (U-184, U-069)", () => {
  it("a conta importada diz «Sistema · Importada do ClickUp» e «Status definido como …», sem código nem e-mail", () => {
    const state = buildSeed();
    const conta = state.tasks.find((t) => t.listId === CP.listId && t.lifecycle === "ativo")!;
    state.activity.push(
      registro({ id: "atv_imp", action: "Tarefa importada", actor: IMPORTACAO, delegate: { kind: "member", id: state.workspace.ownerMemberId }, detail: "clickup:901107637383", objectId: conta.id, at: "2020-01-01T10:00:00.000Z" }),
      registro({ id: "atv_st", action: "Status alterado", actor: IMPORTACAO, after: "para pagar", detail: "para pagar", objectId: conta.id, at: "2020-01-01T10:01:00.000Z" }),
    );
    const transporte: Transporte = {
      gravar: vi.fn(),
      hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    };
    const { container } = render(
      <StoreProvider sessao={{ memberId: state.workspace.ownerMemberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
        <Timeline task={conta} fmt={makeFormatters(state.workspace.locale)} readOnly />
      </StoreProvider>,
    );
    const texto = container.textContent ?? "";
    expect(texto).toContain("Sistema · Importada do ClickUp");
    expect(texto).toContain("Sistema · Status definido como para pagar");
    expect(texto).not.toContain("clickup:901107637383");
    expect(texto).not.toMatch(/\(— →|→ —\)/);
    // A linha da importação não leva o "em nome de" (a conta técnica que rodou a ferramenta).
    const linhaDaImportacao = [...container.querySelectorAll("li")].find((li) => li.textContent?.includes("Importada do ClickUp"));
    expect(linhaDaImportacao?.textContent).not.toContain("em nome de");
  });
});

describe("FeedDeAtividade — a linha (U-069, U-184)", () => {
  const nomes = (actor: ActorRef) => (actor.kind === "system" ? "Sistema" : actor.id === "mem_ferramentas" ? "ferramentas@triacompany.com.br" : "Thiago");

  it("«quem · o quê», e a importação sem o e-mail técnico nem o código da origem", () => {
    const registros = [
      registro({ id: "atv_1", action: "Tarefa importada", actor: IMPORTACAO, delegate: QUEM_RODOU, detail: "clickup:901107637383", at: "2026-11-20T10:00:00.000Z" }),
      registro({ id: "atv_2", action: "Status alterado", actor: IMPORTACAO, delegate: QUEM_RODOU, after: "para pagar", detail: "para pagar", at: "2026-11-20T10:01:00.000Z" }),
      registro({ id: "atv_3", action: "Tarefa criada", at: "2026-11-20T10:02:00.000Z" }),
    ];
    render(<FeedDeAtividade registros={registros} authorLabel={nomes} timeZone={FUSO} busca="" />);
    const feed = screen.getByRole("list", { name: "Registro de Atividade" });
    expect(feed.textContent).toContain("Sistema · Importada do ClickUp");
    expect(feed.textContent).toContain("Sistema · Status definido como para pagar");
    expect(feed.textContent).toContain("Thiago · Tarefa criada");
    expect(feed.textContent).not.toContain("clickup:");
    expect(feed.textContent).not.toContain("@triacompany");
    expect(feed.textContent).not.toContain("—");
  });
});

describe("Timeline da conta — o texto do domínio no Registro (U-064)", () => {
  it("a ação e o detalhe saem sem o código de regra e com o plural resolvido; o antes e o depois ficam como foram gravados", () => {
    const state = buildSeed();
    const conta = state.tasks.find((t) => t.listId === CP.listId && t.lifecycle === "ativo")!;
    state.activity.push(
      registro({
        id: "atv_dominio",
        action: "Lista restaurada (RN-EST-09)",
        detail: "2 Tarefa(s) voltaram com ela.",
        objectId: conta.id,
        at: "2020-01-01T10:00:00.000Z",
      }),
    );
    const transporte: Transporte = {
      gravar: vi.fn(),
      hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    };
    const { container } = render(
      <StoreProvider sessao={{ memberId: state.workspace.ownerMemberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
        <Timeline task={conta} fmt={makeFormatters(state.workspace.locale)} readOnly />
      </StoreProvider>,
    );
    const texto = container.textContent ?? "";
    expect(texto).toContain("Lista restaurada");
    expect(texto).toContain("2 Tarefas voltaram com ela.");
    expect(texto).not.toContain("(RN-EST-09)");
    expect(texto).not.toContain("Tarefa(s)");
  });
});
