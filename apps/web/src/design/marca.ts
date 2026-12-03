/**
 * O monograma da N1 Digital (viewBox 0 0 100 100), a fonte única da forma da
 * marca: o `BrandMark` (features/shell/brand.tsx) desenha a partir daqui, o
 * carregador do design também, e quem precisar da mesma forma fora de um SVG
 * (uma máscara de canvas, o selo do robô) lê daqui.
 *
 * Mora no design, e não na casca, porque o design não importa de features/:
 * o `brand.tsx` reexporta o mesmo valor para quem já o lia de lá.
 *
 * A arte é mais larga que alta (291 × 255), e a caixa aqui é quadrada porque é
 * assim que o tamanho é usado no app: a marca ocupa a largura inteira e fica
 * centrada na vertical, com 6,19 de folga em cima e embaixo. A forma foi medida
 * da arte (2026-09-22): ver o comentário de features/shell/brand.tsx.
 */
export const MONOGRAMA = [
  "M0 6.19L12.37 6.19Q25.09 6.19 35.74 17.18L77.32 60.14L77.32 27.15L54.3 27.15L71.48 6.19L100 6.19L100 93.81Q78.69 93.81 70.79 85.91L24.05 38.49L24.05 93.81L0 93.81Z",
] as const;
