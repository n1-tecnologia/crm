"use client";

/**
 * D4-09 — Empresa é um FILTRO de URL (`?empresa=`), nunca um trocador de
 * tenant. Confirmado pela pesquisa em uma única tela das oito: Plano de
 * contas (`conciliador_contas` filtrada por `metadata @> {empresa, tipo}`),
 * então este componente só é usado lá — não é o `EmpresaSwitcher` de hoje:
 * não muda tema, não muda sessão, não aparece na casca.
 *
 * Os seis valores TÉCNICOS são a allowlist fixa de
 * `EMPRESAS_PERMITIDAS` (`apps/api/src/rotas/financeiro.ts`). Os RÓTULOS são
 * os nomes da Empresa no próprio N1 (U-179): os mesmos do Campo "Empresa" de
 * Contas a pagar ("Tria Company", "Konq Intermediações"…), achados pelo banco
 * de categorias de cada uma no catálogo do domínio
 * (`CATALOGO_CONFIGURACAO_POR_EMPRESA`, `conciliador_contas_pagar_<valor>`).
 * Um valor que o catálogo não conheça fica com o rótulo de antes.
 *
 * Sem "Todas as Empresas" (U-179): o Plano de contas é sempre de uma Empresa,
 * e a opção marcava "todas" com o corpo pedindo para escolher uma.
 *
 * `router.replace` (nunca o outro método de navegação, para não encher o
 * histórico a cada troca de filtro) e nunca o marcador de navegação do shell
 * — filtro não é navegação de tela.
 */

import { useRouter, useSearchParams } from "next/navigation";
import { CATALOGO_CONFIGURACAO_POR_EMPRESA } from "@n1/dominio/configuracao-por-empresa";
import { Select } from "@/features/shell/ui";

const EMPRESAS_DA_API = [
  { value: "tria", label: "Tria" },
  { value: "finq", label: "FINQ / Konq" },
  { value: "pf", label: "Marcos Paulo" },
  { value: "exo_loteamentos", label: "EXO Loteamento" },
  { value: "exo_participacoes", label: "EXO Participações" },
  { value: "oliveira_participacoes", label: "Oliveira Participações" },
] as const;

const PREFIXO_DO_BANCO = "conciliador_contas_pagar_";

/** O nome da Empresa no N1 para um valor técnico da api (o sufixo do banco de categorias dela). */
export function rotuloDaEmpresa(valor: string): string {
  const doCatalogo = CATALOGO_CONFIGURACAO_POR_EMPRESA.find((e) => e.bancoDeCategorias === `${PREFIXO_DO_BANCO}${valor}`);
  return doCatalogo?.empresa ?? EMPRESAS_DA_API.find((e) => e.value === valor)?.label ?? valor;
}

export const EMPRESAS = EMPRESAS_DA_API.map((e) => ({ value: e.value, label: rotuloDaEmpresa(e.value) }));

export function FiltroDeEmpresa({ id }: { readonly id?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const empresa = searchParams.get("empresa") ?? "";

  function mudar(valor: string): void {
    const params = new URLSearchParams(searchParams.toString());
    if (valor) params.set("empresa", valor);
    else params.delete("empresa");
    const texto = params.toString();
    router.replace(texto ? `?${texto}` : "?", { scroll: false });
  }

  return <Select {...(id ? { id } : {})} size="sm" placeholder="Escolher a Empresa" value={empresa} onChange={mudar} options={EMPRESAS} />;
}
