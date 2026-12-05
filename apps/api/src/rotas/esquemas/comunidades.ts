/**
 * A FORMA dos `args` das operações de
 * `packages/dominio/src/operations/ferramentas/comunidades.ts` que seguem em
 * `OPERACOES`: só o ciclo de vida, que não mexe no WhatsApp. As externas
 * (criar, sincronizar, editar, configurações, vincular, desvincular, mensagem
 * e sair) saíram na Sessão 6 (6.3.1): gravam o que o provedor respondeu, e a
 * Evolution 2.4 não tem rota de Comunidade (6.1.2). Ver `../esquemas/CONTEXT.md`
 * para a regra da pasta e `./fragmentos.ts` para o porquê da validação ser de
 * transporte, não de regra de negócio.
 */

import { ID, type Esquemas } from "./fragmentos";
import { z } from "zod";

/**
 * `satisfies` (sobre o tipo `Esquemas` de `./fragmentos`) é o portão de
 * drift: uma entrada cuja aridade ou tipo não bata com `ArgumentosDe<N>` não
 * compila. Se uma entrada não compilar, o erro está na entrada — não relaxar
 * para `z.ZodTypeAny`.
 */
export const COMUNIDADES = {
  arquivarComunidade: z.tuple([ID]),
  restaurarComunidade: z.tuple([ID]),
  enviarComunidadeALixeira: z.tuple([ID]),
  restaurarComunidadeDaLixeira: z.tuple([ID]),
} satisfies Esquemas;
