"use client";

/**
 * Segunda passada · G5 (U-044): o e-mail (e o nome, quando a conta tem um) da
 * conta da SESSÃO deste navegador, para a tela de senha e a de aceitar o
 * convite dizerem de quem é a conta que vão mudar. É o Usuário que autentica,
 * não o Membro (o `DataState` não guarda e-mail de Membro).
 *
 * Lê a sessão já guardada no navegador (`getSession`, sem ida ao servidor): é
 * só para mostrar, quem decide continua sendo o servidor. Enquanto lê, e sem
 * sessão ou sem o cliente configurado, devolve vazio: a tela não mostra a linha.
 */

import { useEffect, useState } from "react";
import { clienteDoNavegador } from "@/autenticacao/cliente-navegador";

export interface ContaDaSessao {
  readonly email?: string;
  readonly nome?: string;
}

function nomeDosMetadados(metadados: unknown): string | undefined {
  if (!metadados || typeof metadados !== "object") return undefined;
  for (const chave of ["nome", "name", "full_name"] as const) {
    const valor = (metadados as Record<string, unknown>)[chave];
    if (typeof valor === "string" && valor.trim() !== "") return valor.trim();
  }
  return undefined;
}

export function useContaDaSessao(): ContaDaSessao {
  const [conta, setConta] = useState<ContaDaSessao>({});
  useEffect(() => {
    let viva = true;
    const ler = async (): Promise<void> => {
      // Sem as variáveis do Supabase (um teste, um ambiente sem configurar) o cliente lança: vira a promessa
      // recusada abaixo, e a linha da conta não aparece.
      const { data } = await clienteDoNavegador().auth.getSession();
      const usuario = data.session?.user;
      if (!viva || !usuario) return;
      const nome = nomeDosMetadados(usuario.user_metadata);
      setConta({ ...(usuario.email ? { email: usuario.email } : {}), ...(nome ? { nome } : {}) });
    };
    ler().catch(() => undefined);
    return () => {
      viva = false;
    };
  }, []);
  return conta;
}
