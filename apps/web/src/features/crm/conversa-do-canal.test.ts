/**
 * WP3 — a Conversa que a aba de um Canal mostra, e para onde a página da Caixa
 * navega quando a pessoa troca de Canal: a ainda não resolvida do par, senão a
 * mais recente (a primeira da lista da api), nunca a da lixeira nem a de outro
 * Canal do mesmo tipo.
 */

import { describe, expect, it } from "vitest";
import { conversaDoCanal } from "./conversa-do-canal";

const conversa = (id: string, canalId: string, situacao: "aberta" | "pendente" | "resolvida", estado: "ativo" | "na_lixeira" = "ativo") => ({
  id,
  canalId,
  situacao,
  estado,
});

describe("conversaDoCanal", () => {
  it("a não resolvida do Canal ganha da resolvida, mesmo vindo depois na lista", () => {
    const lista = [conversa("velha", "k1", "resolvida"), conversa("viva", "k1", "pendente"), conversa("outra", "k2", "aberta")];
    expect(conversaDoCanal(lista, "k1")?.id).toBe("viva");
  });

  it("sem uma viva, a mais recente (a primeira da lista); a da lixeira e a de outro Canal não contam", () => {
    const lista = [conversa("lixo", "k1", "aberta", "na_lixeira"), conversa("recente", "k1", "resolvida"), conversa("antiga", "k1", "resolvida")];
    expect(conversaDoCanal(lista, "k1")?.id).toBe("recente");
    expect(conversaDoCanal(lista, "k9")).toBeUndefined();
  });

  it("sem lista (ainda carregando), nenhuma", () => {
    expect(conversaDoCanal(undefined, "k1")).toBeUndefined();
  });
});
