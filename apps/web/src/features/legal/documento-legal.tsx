/**
 * A moldura dos documentos legais públicos (`/privacidade`, `/termos`).
 *
 * Server Component, sem store e sem sessão: o documento se alcança sem login
 * (a Meta e o titular precisam abri-lo antes de ter conta). Os documentos
 * escrevem só o texto — título, seções e listas; a marca, o sumário, a
 * identificação da controladora e a ponte para o outro documento são daqui.
 *
 * Segunda passada · G5:
 *  - U-039: o sumário tem a cor de link (era cinza, igual a uma lista comum) e
 *    cada seção termina em "Voltar ao sumário"; o link dentro do texto fica
 *    SEMPRE sublinhado (`LinkNoTexto`): a cor sozinha dava 2,1:1 contra o texto.
 *  - U-066 e U-061: os links soltos (o "Entrar" do topo, o sumário, o rodapé,
 *    o "Voltar ao sumário") têm 24 px de altura de alvo, com o mesmo desenho; o
 *    logo, que leva ao mesmo /entrar do "Entrar" ao lado, sai do Tab.
 *  - U-015: "escreva para nós" só com o e-mail de privacidade preenchido
 *    (`dados-da-empresa.ts`); sem ele, cada seção diz como pedir hoje.
 *  - U-073: sem travessão, e a linha da empresa pode se chamar "Empresa
 *    responsável" (os Termos), sem o rótulo de controladora que a seção 6 dos
 *    mesmos Termos contradiz.
 */

import Link from "next/link";
import type { ReactNode } from "react";
import { Painel } from "@/design/basicos";
import { BrandLockup } from "@/features/shell/brand";
import { EMPRESA, VIGENTE_DESDE } from "./dados-da-empresa";

export type SecaoLegal = {
  readonly id: string;
  readonly titulo: string;
  readonly conteudo: ReactNode;
};

/** O id do sumário: a âncora do "Voltar ao sumário" de cada seção. */
const ID_DO_SUMARIO = "sumario";

/** O link solto (fora de uma frase) com 24 px de alvo, sem mudar o desenho do texto. */
const ALVO_DE_LINK = "inline-flex min-h-6 items-center";

export function DocumentoLegal({
  titulo,
  resumo,
  secoes,
  outro,
}: {
  readonly titulo: string;
  readonly resumo: string;
  readonly secoes: readonly SecaoLegal[];
  /** O documento irmão, para a ponte no fim da página. */
  readonly outro: { readonly href: string; readonly rotulo: string };
}) {
  return (
    <main className="grade-pontos min-h-screen px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-3xl">
        <header className="mb-6 flex items-center justify-between gap-4">
          {/* O logo leva ao mesmo /entrar do "Entrar" ao lado: fica para o ponteiro, fora do Tab e do leitor de tela
              (eram duas paradas seguidas para o mesmo lugar). */}
          <Link href="/entrar" tabIndex={-1} aria-hidden="true">
            <BrandLockup size={28} tone="gradiente" orientacao="horizontal" />
          </Link>
          <Link href="/entrar" className={`app-sm hover:underline ${ALVO_DE_LINK}`} style={{ color: "var(--acento)" }}>
            Entrar
          </Link>
        </header>

        <Painel solido className="p-6 sm:p-10">
          <p className="ed-eyebrow">{EMPRESA.produto}</p>
          <h1 className="ed-titulo mt-1" style={{ color: "var(--texto)" }}>
            {titulo}
          </h1>
          <p className="app-meta mt-2">Vigente desde {VIGENTE_DESDE}</p>
          <p className="app-base mt-4" style={{ color: "var(--texto-2)" }}>
            {resumo}
          </p>

          <nav id={ID_DO_SUMARIO} aria-label="Neste documento" className="mt-6 scroll-mt-6 rounded-md p-4" style={{ border: "1px solid var(--linha-sutil)" }}>
            <p className="app-coluna">Neste documento</p>
            <ol className="app-sm mt-2 grid gap-x-6 sm:grid-cols-2">
              {secoes.map((secao, i) => (
                <li key={secao.id}>
                  <a href={`#${secao.id}`} className={`hover:underline ${ALVO_DE_LINK}`} style={{ color: "var(--acento)" }}>
                    {i + 1}. {secao.titulo}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <div className="mt-8 flex flex-col gap-8">
            {secoes.map((secao, i) => (
              <section key={secao.id} id={secao.id} aria-labelledby={`${secao.id}-titulo`} className="scroll-mt-6">
                <h2 id={`${secao.id}-titulo`} className="ed-subtitulo" style={{ color: "var(--texto)" }}>
                  {i + 1}. {secao.titulo}
                </h2>
                <div className="app-base mt-3 flex flex-col gap-3" style={{ color: "var(--texto-1)" }}>
                  {secao.conteudo}
                </div>
                <p className="app-sm mt-3">
                  <a href={`#${ID_DO_SUMARIO}`} className={`hover:underline ${ALVO_DE_LINK}`} style={{ color: "var(--acento)" }}>
                    Voltar ao sumário
                  </a>
                </p>
              </section>
            ))}
          </div>
        </Painel>

        <footer className="app-sm mt-6 flex flex-wrap items-center justify-between gap-2" style={{ color: "var(--texto-3)" }}>
          <span>
            © {EMPRESA.nome}. {EMPRESA.produto}.
          </span>
          <Link href={outro.href} className={`hover:underline ${ALVO_DE_LINK}`} style={{ color: "var(--acento)" }}>
            {outro.rotulo}
          </Link>
        </footer>
      </div>
    </main>
  );
}

/** Lista de marcadores dentro de uma seção. */
export function Itens({ children }: { readonly children: ReactNode }) {
  return <ul className="ml-5 flex list-disc flex-col gap-1.5">{children}</ul>;
}

/**
 * O link DENTRO de uma frase: sempre sublinhado, com folga entre o traço e as
 * letras. Só a cor (o acento contra o texto em volta) ficava em 2,1:1, abaixo
 * dos 3:1 que separam um link do texto (WCAG 1.4.1).
 */
export function LinkNoTexto({ href, children }: { readonly href: string; readonly children: ReactNode }) {
  const classe = "underline underline-offset-2";
  const estilo = { color: "var(--acento)" } as const;
  return href.startsWith("/") ? (
    <Link href={href} className={classe} style={estilo}>
      {children}
    </Link>
  ) : (
    <a href={href} className={classe} style={estilo}>
      {children}
    </a>
  );
}

/** O e-mail de privacidade como link `mailto:`, quando ele existe. */
function EmailDePrivacidade({ email }: { readonly email: string }) {
  return <LinkNoTexto href={`mailto:${email}`}>{email}</LinkNoTexto>;
}

/**
 * Linha de identificação da empresa; some o campo que não foi preenchido. O
 * rótulo da empresa é "Controladora" na Política (que explica em seguida que o
 * papel muda conforme o dado) e "Empresa responsável" nos Termos.
 */
export function Identificacao({ rotuloDaEmpresa = "Controladora" }: { readonly rotuloDaEmpresa?: string }) {
  const linhas: readonly (readonly [string, string | null])[] = [
    [rotuloDaEmpresa, EMPRESA.razaoSocial ?? EMPRESA.nome],
    ["CNPJ", EMPRESA.cnpj],
    ["Endereço", EMPRESA.endereco],
    ["Encarregado pelo tratamento de dados", EMPRESA.encarregado],
    ["Contato", EMPRESA.emailPrivacidade],
  ];
  return (
    <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_1fr]">
      {linhas.map(([rotulo, valor]) =>
        valor ? (
          <div key={rotulo} className="contents">
            <dt style={{ color: "var(--texto-3)" }}>{rotulo}</dt>
            <dd>{rotulo === "Contato" ? <EmailDePrivacidade email={valor} /> : valor}</dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}

/**
 * Como falar com a empresa: o e-mail quando existe; sem ele, os caminhos que
 * existem HOJE, para quem tem conta e para quem só conversou com uma empresa
 * que usa o produto (esse não tem Espaço nem atendimento conosco).
 */
export function ComoFalarConosco() {
  return EMPRESA.emailPrivacidade ? (
    <>
      Escreva para <EmailDePrivacidade email={EMPRESA.emailPrivacidade} />.
    </>
  ) : (
    <>
      Fale com o responsável pelo seu Espaço de Trabalho ou pelo atendimento que você já usa com a {EMPRESA.nome}. Se você só conversou com uma
      empresa que usa o {EMPRESA.produto}, faça o pedido a ela, pelo mesmo Canal da conversa.
    </>
  );
}

/**
 * A seção "Como pedir a exclusão dos seus dados", para quem TEM conta: "escreva
 * para nós" só com o endereço; sem ele, o atendimento que a pessoa já usa.
 */
export function PedidoDeQuemTemConta() {
  return EMPRESA.emailPrivacidade ? (
    <>
      peça o encerramento ao responsável pelo Espaço de Trabalho ou escreva para <EmailDePrivacidade email={EMPRESA.emailPrivacidade} />.
    </>
  ) : (
    <>peça o encerramento ao responsável pelo Espaço de Trabalho ou ao atendimento que você já usa com a {EMPRESA.nome}.</>
  );
}

/** A mesma seção, para quem é Contato de uma empresa e não sabe qual é. */
export function PedidoDeQuemNaoSabeAEmpresa() {
  return EMPRESA.emailPrivacidade ? (
    <>
      Se não souber qual é, escreva para <EmailDePrivacidade email={EMPRESA.emailPrivacidade} />, informando o telefone, o e-mail ou o perfil pelo
      qual você conversou.
    </>
  ) : (
    <>
      Se não souber qual é, responda pelo mesmo Canal em que conversou (o WhatsApp, o Instagram ou o e-mail) pedindo a exclusão: o pedido chega à
      empresa que atende por ele.
    </>
  );
}
