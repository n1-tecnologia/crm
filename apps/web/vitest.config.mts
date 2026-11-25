import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  test: {
    // Padrão para o resto do workspace (lógica de domínio/store, `*.test.ts`):
    // `node`, mais rápido e sem depender de um DOM que não usa. Um componente
    // síncrono/cliente que precisa de DOM real (`*.test.tsx`) declara
    // `// @vitest-environment jsdom` na primeira linha do próprio arquivo —
    // o Vitest lê esse comentário por arquivo, sem precisar de outra opção
    // global aqui.
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    // Metade dos núcleos lógicos, não o padrão do `vitest run` (todos menos um). Com
    // hyperthreading, o padrão põe dois arquivos jsdom por núcleo físico, e os casos que
    // montam a casca inteira passavam de 0,3 s sozinhos a 5-6 s na suíte cheia: com os
    // testes de volume do Financeiro (WP6b) rodando junto, estouravam os 5 s do limite. Com a
    // metade, a suíte leva o mesmo tempo (66 s contra 60-65 s, 191 arquivos, 10 núcleos
    // físicos) e o mais lento fora os de volume fica perto de 2 s. `VITEST_MAX_WORKERS`
    // ainda manda, para medir outra divisão.
    maxWorkers: "50%",
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
