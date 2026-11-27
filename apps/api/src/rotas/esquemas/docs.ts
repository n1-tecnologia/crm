/**
 * A FORMA dos `args` das operações de
 * `packages/dominio/src/operations/docs.ts` — 2 operações (Fase 19; as outras cinco entram na tarefa seguinte). Ver
 * `../esquemas/CONTEXT.md` para a regra da pasta e `./fragmentos.ts` para o
 * porquê da validação ser de transporte, não de regra de negócio.
 */

import { z } from "zod";
import { ID, type Esquemas } from "./fragmentos";

const PARENT_TYPE = z.enum(["space", "folder"]);

/**
 * Sem `.max()` no corpo nem no título: o teto (100.000 e 120 caracteres) e o "não vazio" são regra do domínio
 * (D-19-04, D-19-02), que recusa com a frase certa e sem efeito. O teto de TRANSPORTE é o `bodyLimit` de 1 MiB do
 * Fastify, que corta antes deste esquema.
 */
const CREATE_DOC_INPUT = z.object({ title: z.string(), parentType: PARENT_TYPE, parentId: ID }).strict();
const UPDATE_DOC_INPUT = z.object({ title: z.string().optional(), body: z.string().optional(), baseUpdatedAt: z.string().optional() }).strict();

/**
 * `satisfies` (sobre o tipo `Esquemas` de `./fragmentos`) é o portão de
 * drift: uma entrada cuja aridade ou tipo não bata com `ArgumentosDe<N>` não
 * compila. Se uma entrada não compilar, o erro está na entrada — não relaxar
 * para `z.ZodTypeAny`.
 */
export const DOCS = {
  createDoc: z.tuple([CREATE_DOC_INPUT]),
  updateDoc: z.tuple([ID, UPDATE_DOC_INPUT]),
} satisfies Esquemas;
