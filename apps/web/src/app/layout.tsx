import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Inter, JetBrains_Mono } from "next/font/google";
import { SCRIPT_DA_LARGURA_DO_PAINEL } from "@/features/shell/largura-do-painel";
import "./globals.css";

/**
 * SF Pro Display é a tipografia da marca e vem do sistema nos aparelhos Apple.
 * Fora deles a Inter assume — mesma métrica geométrica, mesmo peso visual — e é
 * ela que `next/font` carrega aqui, exposta como `--font-sans` para a pilha em
 * `estilos/tokens.css`. A monoespaçada é para o Identificador legível.
 */
const sans = Inter({ variable: "--font-sans", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-mono", subsets: ["latin"] });

/**
 * A descrição é a que o navegador e quem recebe o link leem: o que o produto
 * faz, sem a linguagem de especificação de antes ("protótipo navegável",
 * "ontologia v1.0") nem travessão (segunda passada · G5).
 */
export const metadata: Metadata = {
  title: "N1 Digital",
  description: "Tarefas, CRM, Caixa de Entrada, Financeiro e IA da sua empresa, num Espaço de Trabalho só.",
};

/**
 * `themeColor` é metadado lido antes de qualquer CSS: `var(--page)` não resolve
 * aqui. É o único valor de cor mantido à mão fora de `tokens.css` — se `--page`
 * mudar lá, muda aqui.
 */
export const viewport: Viewport = {
  themeColor: "#0f0f10",
};

/**
 * The explicit prop type is written by hand on purpose: `LayoutProps<'/'>` only
 * exists after `next typegen`, and the root layout must typecheck on a clean
 * checkout, before any build has run.
 */
export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="pt-BR" className={`${sans.variable} ${mono.variable} h-full antialiased`} suppressHydrationWarning>
      {/*
        A largura da barra lateral que a pessoa escolheu (`localStorage`) tem de valer antes da
        primeira pintura: o esqueleto da casca é o HTML que o servidor entrega e o servidor não sabe
        da escolha. Este script roda enquanto o navegador ainda lê o HTML e escreve `--painel-nav-w`
        no `style` do `<html>` (padrão "Themes" do guia preventing-flash-before-hydration do Next).
        `suppressHydrationWarning` cobre só os atributos do próprio `<html>` (um nível), que mudam
        antes de o React hidratar; os filhos seguem conferidos. O texto é uma constante montada só
        de números e da chave fixa: nenhum dado de pedido, sessão ou pessoa entra nele. Um CSP futuro
        sem 'unsafe-inline' vai pedir nonce ou hash para ele.
      */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_DA_LARGURA_DO_PAINEL }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
