/**
 * WP6a (U-142) — o 404 do endereço que não casa com rota nenhuma. Fica fora da
 * casca (a casca exige sessão e o estado do servidor), então é uma folha só:
 * as classes do sistema, em português, nas cores do tema, com o caminho de
 * volta. A marcação repete a do `global-error.tsx`, sem o barril nem o store.
 */

import Link from "next/link";

export default function NaoEncontrado() {
  return (
    <main className="grade-pontos flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-lg">
        <div className="painel-solido p-6">
          <div className="estado-vazio flex flex-col items-center justify-center gap-2 py-12 text-center">
            <h1 className="app-md" style={{ color: "var(--texto-1)" }}>
              Esta página não existe.
            </h1>
            <p className="app-meta" style={{ maxWidth: "28rem" }}>
              O endereço pode estar errado ou ter mudado.
            </p>
            <div className="mt-2">
              <Link href="/" className="btn alvo-toque">
                Ir para o Início
              </Link>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
