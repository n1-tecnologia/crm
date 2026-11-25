"use client";

/**
 * WP6a — `useAvisos` da ficha com a frase do domínio sem o código de regra
 * (`features/shell/sem-codigo.ts`): a recusa de uma operação da IA ou das Ferramentas chega com
 * "(RN-AGE-07)", "(B94)" e afins, e o Toast mostrava o código. O aviso de
 * sucesso escrito pela tela passa pelo mesmo filtro, por garantia.
 */

import type { ReactNode } from "react";
import { useAvisos, type Report } from "@/features/shell/ficha";
import { semCodigoDeRegra } from "@/features/shell/sem-codigo";

export function useAvisosSemCodigo(): { readonly avisos: ReactNode; readonly report: Report } {
  const { avisos, report } = useAvisos();
  const reportar: Report = (result, message) =>
    report(
      result.ok || result.error === undefined ? result : { ok: result.ok, error: semCodigoDeRegra(result.error) },
      semCodigoDeRegra(message),
    );
  return { avisos, report: reportar };
}
