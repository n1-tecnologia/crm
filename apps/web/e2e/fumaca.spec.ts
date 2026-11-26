import { expect, test } from "@playwright/test";

/**
 * Prova do harness, não da tela: um navegador real abre o build de produção
 * e vê o `h1` de `/entrar`. A jornada pública de `/f/[segredo]` nasce no
 * Plan 02-23, quando o transporte público do formulário existir.
 *
 * Terceira passada · P3-6 (U-063): o `h1` diz a tela, "Entrar"; o produto foi
 * para o sobre-título acima dele, e a aba diz "Entrar · N1 Digital".
 */
test("abre /entrar e mostra o título Entrar", async ({ page }) => {
  await page.goto("/entrar");
  await expect(page.locator("h1")).toHaveText("Entrar");
  await expect(page).toHaveTitle("Entrar · N1 Digital");
});
