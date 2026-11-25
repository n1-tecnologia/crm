// @vitest-environment jsdom
/**
 * Fechamento · Frente B (U-124): o `ConfirmDialog` tem modo.
 *
 * O padrão continua a confirmação, `alertdialog`: o papel do aviso que interrompe para pedir uma decisão
 * (enviar à lixeira, eliminar, mudar o Status). O formulário (criar, editar, mover, conectar) e o guia não são
 * alerta: `modo="formulario"` e `modo="informativo"` dão o `dialog` comum, com o mesmo foco, o mesmo Esc, o mesmo
 * Tab preso e o mesmo rodapé.
 *
 * A sentinela, no fim, varre os `.tsx` do app: um `ConfirmDialog` cujo corpo tem campo (Field, TextInput,
 * Select, um SeletorDe…) declara o modo. Um formulário novo que esquecer a prop cai aqui, em vez de se anunciar
 * como alerta; uma confirmação com campo (o motivo de uma recusa, o nome digitado para confirmar) declara
 * `modo="confirmacao"` e deixa a escolha escrita.
 */

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ConfirmDialog, type ModoDoDialogo } from "./components";

afterEach(() => cleanup());

function Formulario({ modo, aoCancelar = () => {} }: { readonly modo?: ModoDoDialogo; readonly aoCancelar?: () => void }) {
  const [nome, setNome] = useState("");
  return (
    <ConfirmDialog
      {...(modo ? { modo } : {})}
      open
      title="Nova Coleção"
      description="O nome aparece para quem tem acesso."
      confirmLabel="Criar"
      {...(nome.trim() === "" ? { confirmDisabledReason: "Dê um nome à Coleção." } : {})}
      onConfirm={() => {}}
      onCancel={aoCancelar}
    >
      <label htmlFor="nome-da-colecao">Nome</label>
      <input id="nome-da-colecao" value={nome} onChange={(evento) => setNome(evento.target.value)} />
    </ConfirmDialog>
  );
}

describe("ConfirmDialog, o modo (U-124)", () => {
  it("MD1. sem modo, é a confirmação de sempre: alertdialog, modal, com o título no nome e a descrição", () => {
    render(<ConfirmDialog open title="Enviar à lixeira?" description="Dá para restaurar." confirmLabel="Enviar à lixeira" destructive onConfirm={() => {}} onCancel={() => {}} />);
    const alerta = screen.getByRole("alertdialog", { name: "Enviar à lixeira?" });
    expect(alerta.getAttribute("aria-modal")).toBe("true");
    expect(document.getElementById(alerta.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Dá para restaurar.");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("MD2. modo=\"confirmacao\" escrito é o mesmo alertdialog", () => {
    render(<Formulario modo="confirmacao" />);
    expect(screen.getByRole("alertdialog", { name: "Nova Coleção" })).toBeTruthy();
  });

  it("MD3. modo=\"formulario\": dialog (não alerta), modal, o mesmo nome e a mesma descrição", () => {
    render(<Formulario modo="formulario" />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    const dialogo = screen.getByRole("dialog", { name: "Nova Coleção" });
    expect(dialogo.getAttribute("aria-modal")).toBe("true");
    expect(document.getElementById(dialogo.getAttribute("aria-describedby") ?? "")?.textContent).toBe("O nome aparece para quem tem acesso.");
  });

  it("MD4. no formulário o resto é igual: o foco no primeiro campo, o rodapé com Cancelar e o confirmar desligado com o motivo", () => {
    render(<Formulario modo="formulario" />);
    const dialogo = screen.getByRole("dialog", { name: "Nova Coleção" });
    expect(document.activeElement).toBe(within(dialogo).getByRole("textbox", { name: "Nome" }));
    expect(within(dialogo).getByRole("button", { name: "Cancelar" })).toBeTruthy();
    const criar = within(dialogo).getByRole("button", { name: "Criar" });
    expect(criar.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById((criar.getAttribute("aria-describedby") ?? "").split(" ").at(-1) ?? "")?.textContent).toBe("Dê um nome à Coleção.");
    fireEvent.change(within(dialogo).getByRole("textbox", { name: "Nome" }), { target: { value: "Contratos" } });
    expect(criar.getAttribute("aria-disabled")).toBe("false");
  });

  it("MD5. no formulário o Esc fecha e o Tab fica preso no diálogo, como na confirmação", () => {
    const aoCancelar = vi.fn();
    render(<Formulario modo="formulario" aoCancelar={aoCancelar} />);
    const dialogo = screen.getByRole("dialog", { name: "Nova Coleção" });
    // Do último focável (o Criar, desligado mas focável), o Tab volta ao primeiro (o Fechar do canto).
    const criar = within(dialogo).getByRole("button", { name: "Criar" });
    criar.focus();
    fireEvent.keyDown(criar, { key: "Tab" });
    expect(document.activeElement).toBe(within(dialogo).getByRole("button", { name: "Fechar" }));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(aoCancelar).toHaveBeenCalledTimes(1);
  });

  it("MD6. modo=\"informativo\" (um guia): dialog, e o focoInicial continua valendo", () => {
    render(
      <ConfirmDialog modo="informativo" open title="Como funciona o Financeiro" description="Uma demonstração." confirmLabel="Ver o passo a passo" cancelLabel="Fechar" focoInicial="confirmar" onConfirm={() => {}} onCancel={() => {}}>
        <p>Do pedido de pagamento ao Omie.</p>
      </ConfirmDialog>,
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();
    const guia = screen.getByRole("dialog", { name: "Como funciona o Financeiro" });
    expect(document.activeElement).toBe(within(guia).getByRole("button", { name: "Ver o passo a passo" }));
  });
});

/* ── A sentinela: todo ConfirmDialog com campo declara o modo ───────────────────────────────────────── */

// `src/`: a pasta acima desta. No jsdom o `URL` global é o do jsdom, então o caminho sai do `import.meta.url` em texto.
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");

function arquivosTsx(pasta: string): string[] {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((entrada) => {
    const caminho = join(pasta, entrada.name);
    if (entrada.isDirectory()) return arquivosTsx(caminho);
    return entrada.name.endsWith(".tsx") && !entrada.name.includes(".test.") ? [caminho] : [];
  });
}

/** O fim da tag de abertura que começa em `inicio` ("<ConfirmDialog"): pula `{…}` e textos entre aspas. */
function fimDaAbertura(fonte: string, inicio: number): { readonly fim: number; readonly autoFechada: boolean } | null {
  let profundidade = 0;
  let aspas: string | null = null;
  for (let i = inicio + 1; i < fonte.length; i += 1) {
    const c = fonte[i];
    if (aspas) {
      if (c === "\\") i += 1;
      else if (c === aspas) aspas = null;
      continue;
    }
    if (c === '"' || ((c === "'" || c === "`") && profundidade > 0)) aspas = c;
    else if (c === "{") profundidade += 1;
    else if (c === "}") profundidade -= 1;
    else if (c === ">" && profundidade === 0) return { fim: i, autoFechada: fonte[i - 1] === "/" };
  }
  return null;
}

/** Os controles de formulário que denunciam um corpo com campo. Um componente próprio que os embrulha escapa (é uma sentinela, não uma prova). */
const CAMPO = /<(Field|TextInput|TextArea|Select|MultiSelect|input|textarea|select|SeletorDe\w+|CampoDe\w+)\b/;

interface DialogoComCampo {
  readonly onde: string;
  readonly temModo: boolean;
}

function dialogosComCampo(): DialogoComCampo[] {
  const achados: DialogoComCampo[] = [];
  for (const arquivo of arquivosTsx(RAIZ)) {
    const fonte = readFileSync(arquivo, "utf8");
    let i = fonte.indexOf("<ConfirmDialog");
    while (i !== -1) {
      const depois = fonte[i + "<ConfirmDialog".length] ?? "";
      const abertura = /[\s/>]/.test(depois) ? fimDaAbertura(fonte, i) : null;
      if (abertura) {
        const tag = fonte.slice(i, abertura.fim + 1);
        const corpo = abertura.autoFechada ? "" : fonte.slice(abertura.fim + 1, Math.max(abertura.fim + 1, fonte.indexOf("</ConfirmDialog>", abertura.fim)));
        if (CAMPO.test(corpo)) {
          const linha = fonte.slice(0, i).split("\n").length;
          achados.push({ onde: `${relative(RAIZ, arquivo).split("\\").join("/")}:${linha}`, temModo: /\bmodo=/.test(tag) });
        }
      }
      i = fonte.indexOf("<ConfirmDialog", i + 1);
    }
  }
  return achados;
}

describe("a sentinela do modo", () => {
  it("MD7. todo ConfirmDialog com campo no corpo declara o modo (formulário ou confirmação)", () => {
    const achados = dialogosComCampo();
    // A varredura acha os formulários de hoje: sem isso, um regex quebrado passaria sempre.
    expect(achados.length).toBeGreaterThan(50);
    expect(achados.filter((d) => !d.temModo).map((d) => d.onde)).toEqual([]);
  });
});
