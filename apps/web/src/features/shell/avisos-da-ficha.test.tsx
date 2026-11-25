// @vitest-environment jsdom
/**
 * Fechamento · Frente D (U-064) — o `report` dos avisos das fichas (`useAvisos`, `features/shell/ficha.tsx`) mostra a
 * frase sem o código de regra nem o plural de máquina: a recusa costuma chegar pronta do domínio ou da api, e a
 * frase de sucesso às vezes junta um texto deles. A frase escrita pela tela passa igual.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useAvisos } from "./ficha";

vi.mock("next/navigation", () => ({ usePathname: () => "/ferramentas" }));

afterEach(() => cleanup());

function Ficha({ resultado, mensagem }: { readonly resultado: { ok: boolean; error?: string }; readonly mensagem: string }) {
  const { avisos, report } = useAvisos();
  return (
    <>
      <button type="button" onClick={() => report(resultado, mensagem)}>
        Gravar
      </button>
      {avisos}
    </>
  );
}

describe("useAvisos (Frente D)", () => {
  it("a recusa do domínio aparece sem o código (permissoes.ts:118)", () => {
    const erro = "O Canal é só participante deste Grupo: sem privilégio para administrá-lo (RN-GRP-05).";
    render(<Ficha resultado={{ ok: false, error: erro }} mensagem="Grupo atualizado." />);
    fireEvent.click(screen.getByRole("button", { name: "Gravar" }));
    expect(screen.getByRole("alert").textContent).toBe("O Canal é só participante deste Grupo: sem privilégio para administrá-lo.");
  });

  it("o sucesso que junta um texto do domínio sai com o plural resolvido (structure.ts:1271)", () => {
    render(<Ficha resultado={{ ok: true }} mensagem="1 Pasta(s), 3 Lista(s), 47 Tarefa(s) foram junto." />);
    fireEvent.click(screen.getByRole("button", { name: "Gravar" }));
    expect(screen.getByRole("status").textContent).toBe("1 Pasta, 3 Listas, 47 Tarefas foram junto.");
  });

  it("a recusa sem frase e a frase da tela passam como sempre", () => {
    render(<Ficha resultado={{ ok: false }} mensagem="Grupo atualizado." />);
    fireEvent.click(screen.getByRole("button", { name: "Gravar" }));
    expect(screen.getByRole("alert").textContent).toBe("Não foi possível concluir a operação.");
  });
});
