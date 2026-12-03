"use client";

/**
 * "Responder por" (Fase 8, D-15): o seletor do Canal pelo qual a próxima
 * Mensagem sai. As opções são só os Canais `conectada` que alcançam o Contato
 * (`canaisDeRespostaNasTabelas`, no domínio, sobre os Canais de `GET /canais` e
 * os Identificadores de `GET /contatos/:id`); escolher um NÃO muda o Canal de
 * nenhuma Conversa — quem usa o seletor só troca a aba do fio (INV-CXE-04).
 * Na ficha da Tarefa (5.2.1) `apenas` limita as opções aos Canais da Lista e o fio
 * decide o que escolher outro Canal significa.
 *
 * WP3 do pente fino: compacto, numa linha (o rótulo ao lado, a largura do token
 * `--caixa-responder-por-w`, que não chega ao canto do robô), e ESCONDIDO quando
 * não há escolha: com uma opção só, e ela já é o Canal da aba, o seletor só
 * repetia a aba (crm-18). Sem opção nenhuma ele fica, desligado, dizendo por quê.
 * `motivoDoCanal` desliga, com o motivo, o Canal que existe mas não serve agora
 * (o Instagram em que o Contato nunca escreveu: só ele começa a conversa), em vez
 * de levar a pessoa a um compositor que não envia.
 */

import { useId } from "react";
import type { Canal } from "@n1/dominio/crm/canais";
import { canaisDeRespostaNasTabelas, rotuloDoCanalNasTabelas } from "@n1/dominio/crm/canais-de-resposta";
import type { IdentificadorDeContato } from "@n1/dominio/crm/contatos";
import { Select, cn } from "@/features/shell/ui";

export const SEM_CANAL_DE_RESPOSTA = "Nenhum Canal conectado alcança este Contato.";

export function SeletorDeCanalDeResposta({
  canais,
  identificadores,
  canalId,
  onTrocar,
  apenas,
  motivoDoCanal,
  className,
}: {
  /** Os Canais do Espaço (`useCanais`); a regra filtra os ativos e conectados. */
  readonly canais: readonly Canal[];
  /** Os Identificadores do Contato (`useContato`): é por eles que um Canal o alcança. */
  readonly identificadores: readonly Pick<IdentificadorDeContato, "tipo">[];
  readonly canalId: string | null;
  readonly onTrocar: (canalId: string) => void;
  /** 5.2.1: restringe as opções a estes ids (os Canais da Lista da Tarefa); a regra de alcance e de conexão continua valendo. */
  readonly apenas?: readonly string[];
  /** O motivo de um Canal da lista não servir agora (a opção fica, desligada, dizendo por quê, §10). */
  readonly motivoDoCanal?: (canal: Canal) => string | undefined;
  readonly className?: string;
}) {
  const id = useId();
  const opcoes = canaisDeRespostaNasTabelas(canais, identificadores)
    .filter((canal) => apenas === undefined || apenas.includes(canal.id))
    .map((canal) => {
      const motivo = canal.id === canalId ? undefined : motivoDoCanal?.(canal);
      return {
        value: canal.id,
        label: rotuloDoCanalNasTabelas(canal),
        ...(motivo !== undefined ? { disabledReason: motivo } : {}),
      };
    });
  const semOpcao = opcoes.length === 0;
  const valor = canalId !== null && opcoes.some((opcao) => opcao.value === canalId) ? canalId : "";

  // Nada a escolher: a única opção é o Canal em que a aba já está.
  if (opcoes.length === 1 && opcoes[0]?.value === canalId) return null;

  return (
    <div className={cn("flex min-w-0 items-center gap-2", className)} data-responder-por="">
      <label htmlFor={id} className="app-sm shrink-0" style={{ color: "var(--texto-3)" }}>
        Responder por
      </label>
      <div className="min-w-0 flex-1" style={{ maxWidth: "var(--caixa-responder-por-w)" }}>
        <Select
          id={id}
          size="sm"
          value={valor}
          placeholder="Escolha o Canal"
          options={opcoes}
          disabled={semOpcao}
          {...(semOpcao ? { disabledReason: SEM_CANAL_DE_RESPOSTA } : {})}
          onChange={(escolhido) => {
            if (opcoes.some((opcao) => opcao.value === escolhido)) onTrocar(escolhido);
          }}
        />
      </div>
    </div>
  );
}
