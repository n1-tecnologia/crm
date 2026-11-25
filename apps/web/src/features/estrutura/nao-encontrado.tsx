"use client";

/**
 * O "NÃO ENCONTRADO" da Estrutura, um só (WP4): o Espaço, a Pasta, a Lista, as
 * Configurações delas e a Tarefa falavam cada um de um jeito ("Registro não
 * encontrado", "Contêiner não encontrado") e nenhum oferecia saída. Agora o
 * título diz o que faltou, a frase é a mesma ("pode ter sido eliminado de vez,
 * depois do prazo da lixeira, ou você não tem acesso": a tela não distingue os
 * dois, de propósito — B38, um contêiner privado não revela que existe) e há
 * dois caminhos de volta. O que está NA lixeira não chega aqui: ele abre, com o
 * selo e a faixa "na lixeira", então a frase não manda procurar na Lixeira.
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

export function NaoEncontrado({ oQue, popup = false }: { readonly oQue: OQueFaltou; readonly popup?: boolean }) {
  const titulo = tituloDeNaoEncontrado(oQue);
  const vazio = (
    <EmptyState
      title={`${titulo}.`}
      hint={`${FEMININO.has(oQue) ? "Ela pode ter sido eliminada" : "Ele pode ter sido eliminado"} de vez, depois do prazo da lixeira, ou você não tem acesso.`}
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
