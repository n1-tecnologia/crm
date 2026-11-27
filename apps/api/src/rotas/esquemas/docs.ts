/**
 * A FORMA dos `args` das operações de
 * `packages/dominio/src/operations/docs.ts` — 7 operações (Fase 19). Ver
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
const DESTINO_DE_DOC = z.object({ parentType: PARENT_TYPE, parentId: ID }).strict();
// O pai do grupo que se reordena. Vazio, repetido e fora do grupo são recusas do domínio: a lista de ids não tem `.min()`.
const PAI_DE_DOCS = z.object({ type: PARENT_TYPE, id: ID }).strict();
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
  moveDoc: z.tuple([ID, DESTINO_DE_DOC]),
  reorderDocs: z.tuple([PAI_DE_DOCS, z.array(ID)]),
  archiveDoc: z.tuple([ID]),
  trashDoc: z.tuple([ID]),
  restoreDoc: z.tuple([ID]),
} satisfies Esquemas;
