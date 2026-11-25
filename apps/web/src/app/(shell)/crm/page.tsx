import { redirect } from "next/navigation";

/**
 * O CRM abre na Caixa de Entrada, a primeira tela do assunto (escritor-C-20:
 * `/crm` caía no 404 padrão do Next, em inglês, sem casca nem saída).
 */
export default function CrmPage() {
  redirect("/crm/caixa-de-entrada");
}
