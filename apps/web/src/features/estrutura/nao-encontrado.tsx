"use client";

/**
 * O "NÃO ENCONTRADO" da Estrutura, um só (WP4): o Espaço, a Pasta, a Lista, as
 * Configurações delas e a Tarefa falavam cada um de um jeito ("Registro não
 * encontrado", "Contêiner não encontrado") e nenhum oferecia saída. Agora o
 * título diz o que faltou, a frase não distingue "não existe" de "você não tem
 * acesso" (de propósito — B38, um contêiner privado não revela que existe) e há
 * dois caminhos de volta. O que está NA lixeira não chega aqui: ele abre, com o
 * selo e a faixa "na lixeira", então a frase não manda procurar na Lixeira.
 *
 * Fechamento · Frente B: a frase segue o domínio. Só a Tarefa sai de vez (pela
 * lixeira: o prazo ou o "Eliminar agora", e a Subtarefa junto com a mãe); o
 * Espaço, a Pasta e a Lista nunca são eliminados, então para eles a frase não
 * fala em eliminação, e sim no endereço ou no acesso.
 *
 * Em `popup`, só o corpo: o popup já tem título e o botão de fechar.
 *
 * O "Minhas Tarefas" da Tarefa leva ao mesmo endereço do painel e da barra
 * global (`MINHAS_TAREFAS_HREF`, o recorte "Abertas"): o mesmo destino, e o
 * mesmo item aceso quando a pessoa chega lá.
 */

import { MINHAS_TAREFAS_HREF } from "@/features/shell/barra-global";
import { CorpoDeTela, BotaoLink, EmptyState, PageHeader } from "@/features/shell/ui";

export type OQueFaltou = "Espaço" | "Pasta" | "Subpasta" | "Lista" | "Tarefa";

const FEMININO: ReadonlySet<OQueFaltou> = new Set(["Pasta", "Subpasta", "Lista", "Tarefa"]);

export function tituloDeNaoEncontrado(oQue: OQueFaltou): string {
  return `${oQue} não ${FEMININO.has(oQue) ? "encontrada" : "encontrado"}`;
}

/** Fechamento · Frente B: a explicação do "não encontrado", fiel ao que o domínio faz com cada um (ver o topo). */
export function fraseDeNaoEncontrado(oQue: OQueFaltou): string {
  if (oQue === "Tarefa") return "Ela pode ter sido eliminada de vez, ou você não tem acesso.";
  return "O endereço pode estar errado, ou você não tem acesso.";
}

export function NaoEncontrado({ oQue, popup = false }: { readonly oQue: OQueFaltou; readonly popup?: boolean }) {
  const titulo = tituloDeNaoEncontrado(oQue);
  const vazio = (
    <EmptyState
      title={`${titulo}.`}
      hint={fraseDeNaoEncontrado(oQue)}
      action={
        popup ? undefined : (
          <span className="flex flex-wrap items-center justify-center gap-2">
            {oQue === "Tarefa" ? (
              <BotaoLink href={MINHAS_TAREFAS_HREF} size="sm">
                Minhas Tarefas
              </BotaoLink>
            ) : (
              <BotaoLink href="/estrutura" size="sm">
                Visão geral
              </BotaoLink>
            )}
            <BotaoLink href="/buscar" size="sm" variant="ghost">
              Buscar
            </BotaoLink>
          </span>
        )
      }
    />
  );
  if (popup) return <div className="p-6">{vazio}</div>;
  return (
    <div className="flex h-full flex-col">
      <PageHeader title={titulo} />
      <CorpoDeTela>{vazio}</CorpoDeTela>
    </div>
  );
}
