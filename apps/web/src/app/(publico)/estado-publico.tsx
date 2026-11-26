"use client";

/**
 * O ESTADO de uma página pública que não mostra o conteúdo: o link indisponível,
 * o Formulário em revisão e a falha ao carregar, de `/f/<segredo>` e de
 * `/p/<segredo>`.
 *
 * Segunda passada · G5 (U-012): as duas páginas são Server Components e
 * passavam o componente do ícone (`de={FileX}`) ao `Icone`, que é cliente: uma
 * função não atravessa a fronteira ("Functions cannot be passed directly to
 * Client Components"), e quem abria um link revogado via "Algo deu errado".
 * Agora a página manda só o NOME do ícone (texto), e o desenho mora aqui, do
 * lado do cliente.
 *
 * Terceira passada · P3-1 (r2-trabalho-1-2-01): o estado É a página, e o título
 * dele é o `h1` (`EmptyState nivelDoTitulo={1}`): o leitor de tela que anda por
 * cabeçalhos achava nada. O texto do título é o mesmo da aba (`frases-publicas.ts`).
 */

import { FilePen, FileX, Link2Off, WifiOff } from "lucide-react";
import { EmptyState, Icone, Painel } from "@/features/shell/ui";

const ICONES = {
  "formulario-indisponivel": FileX,
  "formulario-em-revisao": FilePen,
  "link-indisponivel": Link2Off,
  "sem-conexao": WifiOff,
} as const;

export type IconeDoEstadoPublico = keyof typeof ICONES;

export function EstadoPublico({
  icone,
  titulo,
  dica,
  tentarDeNovoEm,
}: {
  readonly icone: IconeDoEstadoPublico;
  readonly titulo: string;
  readonly dica: string;
  /** O endereço da própria página: navegar de novo refaz a leitura no servidor (uma âncora simples, sem JavaScript). */
  readonly tentarDeNovoEm?: string;
}) {
  return (
    <main className="grade-pontos flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-lg">
        <Painel solido className="p-6">
          <EmptyState
            nivelDoTitulo={1}
            icon={<Icone de={ICONES[icone]} tamanho="lg" />}
            title={titulo}
            hint={dica}
            {...(tentarDeNovoEm
              ? {
                  action: (
                    <a href={tentarDeNovoEm} className="btn alvo-toque">
                      Tentar de novo
                    </a>
                  ),
                }
              : {})}
          />
        </Painel>
      </div>
    </main>
  );
}
