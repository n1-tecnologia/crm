/**
 * `/p/<segredo>` — a Tarefa por link público (PARA-05). Server Component,
 * como `/f/<segredo>`: busca a projeção no `apps/api`
 * (`transportePublico.obterTarefaPublica`, `GET /v1/public/tasks/:secret`)
 * e entrega ao Client Component só esse DTO. O antigo caminho em memória
 * (seed do produto montado na hora) não existe mais: um link gerado numa aba
 * abre em qualquer lugar, e revogar fecha na hora.
 *
 * Segredo inexistente, revogado e Tarefa fora do ativo mostram a MESMA copy:
 * o `apps/api` responde 404 uniforme para os três.
 *
 * Segunda passada · G5 (U-012): os dois estados sem Tarefa são o
 * `EstadoPublico`, que recebe o NOME do ícone (uma função não atravessa a
 * fronteira para o componente cliente). E a Tarefa em si (U-220) não lê mais o
 * store, que não existe fora da casca.
 */

import type { Metadata } from "next";
import { transportePublico } from "@/dados/transporte-publico";
import { TarefaPublicaView } from "@/features/tarefa-publica/tarefa-publica";
import { EstadoPublico } from "../../estado-publico";
import { FRASE_DA_FALHA, FRASE_DO_LINK_INDISPONIVEL } from "../../frases-publicas";

export async function generateMetadata({ params }: { params: Promise<{ segredo: string }> }): Promise<Metadata> {
  const { segredo } = await params;
  const resultado = await transportePublico.obterTarefaPublica(segredo);
  return { title: resultado.tipo === "ok" ? resultado.tarefa.title : "Tarefa" };
}

export default async function TarefaPublicaPage({ params }: { params: Promise<{ segredo: string }> }) {
  const { segredo } = await params;
  const resultado = await transportePublico.obterTarefaPublica(segredo);

  if (resultado.tipo === "indisponivel") {
    return <EstadoPublico icone="link-indisponivel" titulo="Link indisponível" dica={FRASE_DO_LINK_INDISPONIVEL} />;
  }

  if (resultado.tipo === "falha") {
    return (
      <EstadoPublico
        icone="sem-conexao"
        titulo="Não foi possível carregar a Tarefa."
        dica={FRASE_DA_FALHA}
        tentarDeNovoEm={`/p/${segredo}`}
      />
    );
  }

  return <TarefaPublicaView tarefa={resultado.tarefa} />;
}
