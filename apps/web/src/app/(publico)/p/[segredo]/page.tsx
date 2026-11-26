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
 *
 * Terceira passada · P3-1 (r2-trabalho-1-2-01): o título de cada estado é o `h1`
 * da página e vai à aba ("Link indisponível · N1 Digital"), pelas mesmas
 * constantes de `frases-publicas.ts`.
 */

import type { Metadata } from "next";
import { transportePublico } from "@/dados/transporte-publico";
import { TarefaPublicaView } from "@/features/tarefa-publica/tarefa-publica";
import { EstadoPublico } from "../../estado-publico";
import { FRASE_DA_FALHA, FRASE_DO_LINK_INDISPONIVEL, TITULO_DA_FALHA_DA_TAREFA, TITULO_DO_LINK_INDISPONIVEL, tituloDaAbaPublica } from "../../frases-publicas";

/** O título da aba é o nome da Tarefa; sem ela, o título do estado (o mesmo do `h1`) com a marca, e na falha "Tarefa · N1 Digital". */
export async function generateMetadata({ params }: { params: Promise<{ segredo: string }> }): Promise<Metadata> {
  const { segredo } = await params;
  const resultado = await transportePublico.obterTarefaPublica(segredo);
  if (resultado.tipo === "ok") return { title: resultado.tarefa.title };
  return { title: tituloDaAbaPublica(resultado.tipo === "indisponivel" ? TITULO_DO_LINK_INDISPONIVEL : "Tarefa") };
}

export default async function TarefaPublicaPage({ params }: { params: Promise<{ segredo: string }> }) {
  const { segredo } = await params;
  const resultado = await transportePublico.obterTarefaPublica(segredo);

  if (resultado.tipo === "indisponivel") {
    return <EstadoPublico icone="link-indisponivel" titulo={TITULO_DO_LINK_INDISPONIVEL} dica={FRASE_DO_LINK_INDISPONIVEL} />;
  }

  if (resultado.tipo === "falha") {
    return (
      <EstadoPublico
        icone="sem-conexao"
        titulo={TITULO_DA_FALHA_DA_TAREFA}
        dica={FRASE_DA_FALHA}
        tentarDeNovoEm={`/p/${segredo}`}
      />
    );
  }

  return <TarefaPublicaView tarefa={resultado.tarefa} />;
}
