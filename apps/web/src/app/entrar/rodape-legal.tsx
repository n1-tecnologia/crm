import Link from "next/link";

/**
 * O link solto (fora de uma frase) com 24 px de alvo, sem mudar o desenho do texto (Segunda passada · G5, U-066): o
 * mesmo em toda tela de entrada.
 */
export const ALVO_DE_LINK = "inline-flex min-h-6 items-center";

/**
 * Terceira passada · P3-6 (U-063): o rodapé legal das telas de entrada, Política de Privacidade · Termos e Condições.
 * Morava só no `/entrar`; o `/entrar/esqueci` não o tinha, e quem vinha pedir o link de senha perdia os dois links.
 * Sem "use client": as duas páginas que o usam já são do navegador, e o rodapé não tem estado.
 */
export function RodapeLegal() {
  return (
    <p className="app-meta mt-2 text-center">
      <Link href="/privacidade" className={`hover:underline ${ALVO_DE_LINK}`}>
        Política de Privacidade
      </Link>
      {" · "}
      <Link href="/termos" className={`hover:underline ${ALVO_DE_LINK}`}>
        Termos e Condições
      </Link>
    </p>
  );
}
