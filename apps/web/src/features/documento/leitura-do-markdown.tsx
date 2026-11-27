"use client";

/**
 * O corpo de um Documento, em leitura (D-19-05).
 *
 * Só nós de texto do React: nunca a prop de HTML bruto, então `<script>` e `<img onerror>` digitados aparecem como
 * texto. O único atributo que sai do texto é o `href`, e ele chega aqui já validado por `linkSeguro` (em `markdown.ts`).
 */

import type { ReactNode } from "react";
import { blocosDoMarkdown, type Inline } from "./markdown";

function Partes({ partes }: { readonly partes: readonly Inline[] }): ReactNode {
  return partes.map((parte, indice) => {
    if (parte.tipo === "negrito") return <strong key={indice}>{parte.texto}</strong>;
    if (parte.tipo === "italico") return <em key={indice}>{parte.texto}</em>;
    if (parte.tipo === "link") {
      return (
        <a key={indice} href={parte.href} rel="noopener noreferrer" target="_blank">
          {parte.texto}
        </a>
      );
    }
    return <span key={indice}>{parte.texto}</span>;
  });
}

export function LeituraDoMarkdown({ texto }: { readonly texto: string }) {
  const blocos = blocosDoMarkdown(texto);
  return (
    // `overflow-wrap: anywhere` quebra também o que não tem espaço (e-mail, URL longa); sem ele o texto mais largo
    // que o painel o empurra para fora.
    <div className="rico" style={{ overflowWrap: "anywhere" }}>
      {blocos.map((bloco, indice) => {
        if (bloco.tipo === "titulo") {
          const Titulo = bloco.nivel === 1 ? "h2" : bloco.nivel === 2 ? "h3" : "h4";
          return (
            <Titulo key={indice}>
              <Partes partes={bloco.partes} />
            </Titulo>
          );
        }
        if (bloco.tipo === "lista") {
          const Lista = bloco.ordenada ? "ol" : "ul";
          return (
            <Lista key={indice}>
              {bloco.itens.map((partes, i) => (
                <li key={i}>
                  <Partes partes={partes} />
                </li>
              ))}
            </Lista>
          );
        }
        return (
          <p key={indice}>
            {bloco.linhas.map((partes, i) => (
              <span key={i}>
                {i > 0 ? <br /> : null}
                <Partes partes={partes} />
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}
