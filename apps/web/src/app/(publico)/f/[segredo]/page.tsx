/**
 * `/f/<segredo>` — o Formulário público (Plan 02-20, D-02). Server Component:
 * busca o DTO sanitizado no `apps/api` (`transportePublico.obterFormulario`,
 * `GET /v1/public/forms/:secret`) com `await params` e entrega ao Client
 * Component (`FormularioPublico`) SÓ esse DTO — nenhuma entidade completa,
 * segredo interno, configuração da Lista ou credencial atravessa a fronteira.
 * O antigo caminho em memória (seed do produto montado na hora + operação de
 * domínio chamada localmente) não participa mais daqui: quem responde fala
 * direto com o Fastify (D-02).
 *
 * Segredo inexistente e Formulário pausado mostram a MESMA copy — o
 * `apps/api` já responde 404 uniforme para os dois (T-02-03); esta página só
 * troca o rótulo do estado, nunca o motivo.
 *
 * Segunda passada · G5 (U-012): os três estados sem Formulário (indisponível,
 * em revisão, falha) são o `EstadoPublico`, um componente cliente que recebe o
 * NOME do ícone. Antes a página passava o componente do ícone ao `Icone`
 * cliente, e uma função não atravessa a fronteira: o link revogado caía em
 * "Algo deu errado". A frase do indisponível não manda mais ao Financeiro: o
 * link pode ser de qualquer Formulário.
 *
 * Terceira passada · P3-1 (r2-trabalho-1-2-01): o título de cada estado é o `h1`
 * da página e vai à aba ("Formulário indisponível · N1 Digital"), pelas mesmas
 * constantes de `frases-publicas.ts`.
 */

import type { Metadata } from "next";
import { transportePublico } from "@/dados/transporte-publico";
import { FormularioPublico } from "@/features/formulario-publico/formulario";
import { EstadoPublico } from "../../estado-publico";
import {
  FRASE_DA_FALHA,
  FRASE_DO_LINK_INDISPONIVEL,
  TITULO_DA_FALHA_DO_FORMULARIO,
  TITULO_DO_FORMULARIO_EM_REVISAO,
  TITULO_DO_FORMULARIO_INDISPONIVEL,
  tituloDaAbaPublica,
} from "../../frases-publicas";

/**
 * Checklist 1.4 — o título da aba é o nome do Formulário (o `fetch` sem cache do mesmo GET da página). Sem o
 * Formulário, o título do estado (o mesmo do `h1`) com a marca; na falha, "Formulário · N1 Digital".
 */
export async function generateMetadata({ params }: { params: Promise<{ segredo: string }> }): Promise<Metadata> {
  const { segredo } = await params;
  const resultado = await transportePublico.obterFormulario(segredo);
  switch (resultado.tipo) {
    case "ok":
      return { title: resultado.formulario.title };
    case "indisponivel":
      return { title: tituloDaAbaPublica(TITULO_DO_FORMULARIO_INDISPONIVEL) };
    case "desatualizado":
      return { title: tituloDaAbaPublica(TITULO_DO_FORMULARIO_EM_REVISAO) };
    default:
      return { title: tituloDaAbaPublica("Formulário") };
  }
}

export default async function FormularioPublicoPage({ params }: { params: Promise<{ segredo: string }> }) {
  const { segredo } = await params;
  const resultado = await transportePublico.obterFormulario(segredo);

  if (resultado.tipo === "indisponivel") {
    return <EstadoPublico icone="formulario-indisponivel" titulo={TITULO_DO_FORMULARIO_INDISPONIVEL} dica={FRASE_DO_LINK_INDISPONIVEL} />;
  }

  // Checklist 1.5 — o link existe, mas o Formulário precisa de revisão: dizer já, antes de alguém preencher tudo.
  if (resultado.tipo === "desatualizado") {
    return <EstadoPublico icone="formulario-em-revisao" titulo={TITULO_DO_FORMULARIO_EM_REVISAO} dica={resultado.erro} />;
  }

  if (resultado.tipo === "falha") {
    // Quem não recebeu a resposta foi o servidor desta página, não o aparelho de quem abriu o link: a frase não
    // manda conferir a internet. Navegar de novo para a mesma URL refaz o `GET` no servidor.
    return (
      <EstadoPublico
        icone="sem-conexao"
        titulo={TITULO_DA_FALHA_DO_FORMULARIO}
        dica={FRASE_DA_FALHA}
        tentarDeNovoEm={`/f/${segredo}`}
      />
    );
  }

  return (
    <main className="grade-pontos flex min-h-screen justify-center p-6 md:p-16">
      <div className="grid w-full content-start gap-4" style={{ maxWidth: "48rem" }}>
        <FormularioPublico secret={segredo} formulario={resultado.formulario} />
      </div>
    </main>
  );
}
