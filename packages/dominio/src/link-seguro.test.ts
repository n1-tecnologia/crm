import { describe, expect, it } from "vitest";
import { ESQUEMAS_DE_LINK_PERMITIDOS, LIMITE_DA_URL_DO_LINK, linkSeguro } from "./link-seguro";

describe("linkSeguro — o que um link do corpo de um Documento pode ser", () => {
  it("aceita http, https, mailto e tel e devolve o href já validado", () => {
    expect(linkSeguro("https://exemplo.com")).toBe("https://exemplo.com/");
    expect(linkSeguro("http://exemplo.com/a?b=1")).toBe("http://exemplo.com/a?b=1");
    expect(linkSeguro("mailto:a@b.com")).toBe("mailto:a@b.com");
    expect(linkSeguro("tel:+5511999999999")).toBe("tel:+5511999999999");
  });

  it("a lista de esquemas e o teto são os do contrato", () => {
    expect([...ESQUEMAS_DE_LINK_PERMITIDOS]).toEqual(["http:", "https:", "mailto:", "tel:"]);
    expect(LIMITE_DA_URL_DO_LINK).toBe(2000);
  });

  it.each([
    ["javascript:alert(1)"],
    ["JaVaScRiPt:alert(1)"],
    ["  javascript:alert(1)"],
    ["data:text/html;base64,PHNjcmlwdD4="],
    ["vbscript:msgbox(1)"],
    ["//evil.com"],
    ["/relativo"],
    ["relativo/sem-barra"],
    ["&#106;avascript:alert(1)"],
    ["https://"],
    ["http://"],
    ["https://a.com/\u0000x"],
    ["https://a.com/\tx"],
    ["https://a.com/\nx"],
    ["https://a.com/\u007fx"],
    [""],
  ])("recusa %j", (entrada) => {
    expect(linkSeguro(entrada)).toBeNull();
  });

  it("recusa URL acima de 2.000 caracteres e aceita a de 2.000", () => {
    const base = "https://a.com/";
    expect(linkSeguro(base + "x".repeat(LIMITE_DA_URL_DO_LINK - base.length + 1))).toBeNull();
    expect(linkSeguro(base + "x".repeat(LIMITE_DA_URL_DO_LINK - base.length))).not.toBeNull();
  });
});
