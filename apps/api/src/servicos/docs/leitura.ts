/**
 * A leitura do corpo do Documento por recurso (Fase 19, 19-04, D-19-03/D-19-09): o texto de um Doc sai só por
 * `GET /docs/:docId/corpo`, nunca na carga do Espaço, na estrutura nem na resposta de uma gravação.
 *
 * Um caminho só, no molde de `servicos/tarefas/leitura.ts`: a leitura parte de `lerEspacoParaMembro` (o MESMO cache por
 * revisão de `GET /estado`) e o acesso fica onde sempre esteve, no recorte de `visibilidadePara` que já produziu
 * `leitura.visivel`. Este serviço não recorta nem filtra nada por conta própria e não tem SQL.
 *
 * Doc que o Membro não alcança e Doc inexistente respondem o MESMO 404 (a resposta não é um oráculo de existência). O recorte
 * `visivel` guarda os inativos: abrir um Doc arquivado ou na lixeira vale para quem o alcança.
 */

import { pool } from "../../persistencia/conexao";
import { lerEspacoParaMembro } from "../../persistencia/leitura-do-espaco";
import { recusa, sucesso, type ResultadoCrm } from "../crm/resultado";
import type { DependenciasDaLeitura, LeituraMedida, MembroQueLe } from "../tarefas/leitura";

/** O que a rota envia: os metadados do Doc (a linha de base de quem edita) e o texto. */
export interface CorpoDoDoc {
  readonly ok: true;
  readonly revisao: number;
  readonly doc: {
    readonly id: string;
    readonly updatedAt: string;
    readonly updatedByMemberId: string;
  };
  readonly texto: string;
}

export function criarLeituraDeDocs(deps: DependenciasDaLeitura = { conectar: () => pool().connect() }) {
  return {
    /** O corpo do Doc que o Membro alcança. Oculto e inexistente: o mesmo 404. Sem corpo gravado: `texto: ""`. */
    async corpo(membro: MembroQueLe, docId: string): Promise<ResultadoCrm<LeituraMedida<CorpoDoDoc>>> {
      const cliente = await deps.conectar();
      try {
        const leitura = await lerEspacoParaMembro(cliente, membro.workspaceId, membro.id);
        const doc = leitura.visivel.docs.find((d) => d.id === docId);
        if (!doc) return recusa(404, "Documento não encontrado.", { codigo: "NAO_ENCONTRADO" });
        const texto = leitura.visivel.corposDeDoc.find((c) => c.id === docId)?.text ?? "";
        return sucesso({
          corpo: {
            ok: true,
            revisao: leitura.revisao,
            doc: { id: doc.id, updatedAt: doc.updatedAt, updatedByMemberId: doc.updatedByMemberId },
            texto,
          },
          medicao: leitura.medicao,
        });
      } finally {
        cliente.release();
      }
    },
  };
}

export type LeituraDeDocs = ReturnType<typeof criarLeituraDeDocs>;
