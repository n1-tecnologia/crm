// @vitest-environment node
/**
 * Sessão 6 (6.6.3): `/l/<slug>` só manda o navegador ao endereço público da api, que grava o clique e redireciona ao
 * convite. Nada é gravado aqui, e o proxy de sessão não roda neste caminho.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { config } from "@/proxy";
import { GET } from "./route";

const pedir = (slug: string) => GET(new Request(`https://crm.exemplo.test/l/${slug}`), { params: Promise.resolve({ slug }) });

describe("/l/<slug> (Link de Captação)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("redireciona (307, sem cache) ao endereço público da api, com o slug codificado", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.exemplo.test/");
    const resposta = await pedir("turma-de-verao");
    expect(resposta.status).toBe(307);
    expect(resposta.headers.get("location")).toBe("https://api.exemplo.test/v1/public/captacao/turma-de-verao");
    expect(resposta.headers.get("cache-control")).toBe("no-store");
    expect((await pedir("a/../b")).headers.get("location")).toBe("https://api.exemplo.test/v1/public/captacao/a%2F..%2Fb");
  });

  it("sem o endereço da api configurado, não inventa destino", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "");
    const resposta = await pedir("turma-de-verao");
    expect(resposta.status).toBe(503);
    expect(resposta.headers.get("location")).toBeNull();
  });

  it("o proxy de sessão não roda em /l/ (o matcher o deixa de fora), mas continua rodando em /listas", () => {
    const [matcher] = config.matcher;
    const casa = (caminho: string) => new RegExp(`^${matcher}$`).test(caminho);
    expect(casa("/l/turma-de-verao")).toBe(false);
    expect(casa("/listas")).toBe(true);
    expect(casa("/lixeira")).toBe(true);
  });
});
