import type { CSSProperties } from "react";

/**
 * Ícones de marca, desenhados aqui.
 *
 * O lucide removeu os ícones de marca das versões recentes, e o substituto
 * óbvio engana: a arroba não é o Instagram, é o símbolo de menção que qualquer
 * rede usa. Um ícone errado na aba faz a pessoa clicar no Canal errado.
 *
 * Os dois seguem o traço do sistema: `viewBox` de 24 e contorno de 1,5 no que é
 * contorno (o mesmo do `<Icone>`, WP3 do pente fino), para não destoarem dos
 * ícones ao lado. A medida vem de quem chama: a classe ou o `style` com o token.
 */

interface PropsDaMarca {
  readonly className?: string;
  readonly style?: CSSProperties;
}

export function InstagramIcon({ className, style }: PropsDaMarca) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden="true"
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

/**
 * O balão do WhatsApp com o fone dentro (pedido do dono, 2026-12-04: o balão comum do Lucide parecia "um chat
 * qualquer" e não dizia qual Canal era). Contorno de 1,5 como os outros. O fone é o `phone` do Lucide reduzido a
 * 0,4 dentro do balão, com o traço compensado (3,75 × 0,4 = 1,5) para sair na mesma espessura do balão.
 */
export function WhatsappIcon({ className, style }: PropsDaMarca) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden="true"
    >
      <path d="M4.64 15.75A8.5 8.5 0 1 1 8.41 19.2L3 21Z" />
      <path
        transform="translate(7.2 6.7) scale(0.4)"
        strokeWidth={3.75}
        d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384"
      />
    </svg>
  );
}

/** O "in" é maciço na marca, então este é preenchido e não contornado. */
export function LinkedinIcon({ className, style }: PropsDaMarca) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} style={style} aria-hidden="true">
      <path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM3 9.5h4v11H3v-11Zm6.5 0h3.8v1.5h.06c.53-.95 1.82-1.95 3.74-1.95 4 0 4.74 2.5 4.74 5.76v5.69h-4v-5.05c0-1.2-.02-2.75-1.7-2.75-1.7 0-1.96 1.31-1.96 2.66v5.14h-3.98v-11Z" />
    </svg>
  );
}

/** A nota musical do TikTok, maciça como a marca. */
export function TikTokIcon({ className, style }: PropsDaMarca) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} style={style} aria-hidden="true">
      <path d="M16.5 2h-3v13.2a2.7 2.7 0 1 1-2.2-2.65V9.5a5.8 5.8 0 1 0 5.2 5.77V8.9a6.6 6.6 0 0 0 3.8 1.2V7.05a3.8 3.8 0 0 1-3.8-3.8V2Z" />
    </svg>
  );
}
