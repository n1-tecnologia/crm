/**
 * Valida o link que alguém escreveu no corpo de um Documento (D-19-05).
 *
 * O corpo é texto de um Membro lido por outros Membros: o `href` é o único atributo que sai desse texto e vai ao
 * navegador, e `javascript:`, `data:` e `vbscript:` num `href` são XSS armazenado. Por isso todo link passa por aqui,
 * na tela e em qualquer outro lugar que renderize o corpo, e o que o navegador recebe é o `url.href` que foi validado,
 * nunca a string crua.
 *
 * Não é `url-segura.ts`: aquele arquivo tira segredo de URL antes de ela ir para um log, e não valida link.
 *
 * Função pura, sem import. A lista de esquemas repete a do HTML de e-mail da api (`email/html.ts`): o domínio não
 * importa `apps/api`.
 */

/** Os únicos esquemas que um link do corpo pode ter. */
export const ESQUEMAS_DE_LINK_PERMITIDOS = ["http:", "https:", "mailto:", "tel:"] as const;

/** Teto da URL, em caracteres. Acima disso o link vira texto. */
export const LIMITE_DA_URL_DO_LINK = 2000;

/** U+0000 a U+001F e U+007F: o navegador as descarta dentro do esquema (`java\tscript:`), então nem entram. */
function temCaractereDeControle(texto: string): boolean {
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    if (c <= 0x1f || c === 0x7f) return true;
  }
  return false;
}

/** O `href` validado, ou `null` quando o texto não deve virar link. */
export function linkSeguro(href: string): string | null {
  if (href.length > LIMITE_DA_URL_DO_LINK) return null;
  if (temCaractereDeControle(href)) return null;
  let url: URL;
  try {
    // Sem base: um endereço relativo ou `//host` lança e vira `null`.
    url = new URL(href.trim());
  } catch {
    return null;
  }
  if (!(ESQUEMAS_DE_LINK_PERMITIDOS as readonly string[]).includes(url.protocol)) return null;
  if ((url.protocol === "http:" || url.protocol === "https:") && url.hostname === "") return null;
  return url.href;
}
