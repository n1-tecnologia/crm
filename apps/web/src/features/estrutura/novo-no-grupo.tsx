"use client";

import { Plus, X } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button, Icone } from "@/features/shell/ui";

/**
 * CRIAR DENTRO DO GRUPO. Cada grupo de uma Lista (um Status, uma coluna do
 * Quadro, um grupo do Financeiro) tem o seu "+" na régua; ele abre um
 * compositor de uma linha ali mesmo, e a Tarefa nasce já naquele grupo — sem
 * ir ao campo do topo e depois arrastar.
 *
 * O estado de "qual grupo está compondo" é de quem lista os grupos; estas duas
 * peças só desenham o botão e a linha.
 */

/** O "+" de um grupo, para quem devolve o foco a ele: pelo atributo, não pelo nome (que muda com a lente). */
export const SELETOR_DO_MAIS = "button[data-mais-do-grupo]";

/** O "+" da régua do grupo. Quando não pode criar, continua visível e diz por quê (§11). */
export function BotaoDeMais({
  rotulo,
  oQue = "Nova Tarefa",
  onClick,
  motivo,
  onBloqueado,
  aberto = false,
}: {
  /** O nome do grupo (o Status, a Etapa, o grupo do Financeiro). */
  readonly rotulo: string;
  /**
   * O que nasce ali, no começo do nome: "Nova Tarefa" (o padrão), "Nova conta" na lente financeira,
   * "Nova solicitação". O nome inteiro diz a ação e o lugar: "Nova Tarefa em “em revisão”" (U-049; era
   * "Nova em em revisão").
   */
  readonly oQue?: string;
  readonly onClick: () => void;
  /** Por que não cria aqui — vira o `title` e desabilita. */
  readonly motivo?: string;
  /**
   * O clique no "+" bloqueado. O `title` só fala com o mouse parado; quem
   * clica quer criar, e merece a resposta na tela (o motivo, e o caminho).
   */
  readonly onBloqueado?: (motivo: string) => void;
  readonly aberto?: boolean;
}) {
  const bloqueado = motivo !== undefined;
  const nome = `${oQue} em “${rotulo}”`;
  return (
    <button
      type="button"
      onClick={bloqueado ? () => onBloqueado?.(motivo) : onClick}
      aria-disabled={bloqueado}
      aria-expanded={aberto}
      aria-label={nome}
      title={motivo ?? nome}
      data-mais-do-grupo=""
      className={`btn-icone btn-icone-nu shrink-0 ${bloqueado ? "opacity-40" : ""}`}
    >
      <Icone de={Plus} tamanho="xs" />
    </button>
  );
}

/** O motivo do "Criar" desligado quando o campo está vazio; a lente financeira passa o dela ("Escreva o nome da conta."). */
export const MOTIVO_SEM_TITULO = "Escreva o título da Tarefa.";

/** A linha de composição: Tipo (quando há o que escolher), título, Criar, e Esc/✕ para desistir. */
export function CompositorNoGrupo({
  placeholder,
  onCreate,
  onCancel,
  className,
  seletor,
  motivoSemTitulo = MOTIVO_SEM_TITULO,
}: {
  readonly placeholder: string;
  /** Devolve `true` quando criou — a linha se limpa e fecha. */
  readonly onCreate: (title: string, taskTypeId?: string) => boolean;
  readonly onCancel: () => void;
  readonly className?: string;
  /**
   * O seletor de Tipo da Tarefa: quem lista os grupos sabe a Lista e desenha a
   * peça, mas o ESTADO é daqui — como esta linha desmonta ao fechar, desistir
   * apaga a escolha junto com o título, e o que se escolhe num grupo não
   * governa a barra do topo nem o "+" do grupo vizinho. Vem `undefined`
   * quando a Lista enxerga um Tipo só.
   */
  readonly seletor?: (valor: string | undefined, aoEscolher: (taskTypeId: string) => void) => ReactNode;
  /**
   * U-191: o motivo do "Criar" desligado, o mesmo da barra do topo. Eram dois ("Escreva o título da
   * Tarefa." na barra, "Escreva o título." aqui), com "Tarefa" numa Lista de contas.
   */
  readonly motivoSemTitulo?: string;
}) {
  const [titulo, setTitulo] = useState("");
  const [tipo, setTipo] = useState<string | undefined>(undefined);
  const enviar = (event?: FormEvent) => {
    event?.preventDefault();
    const texto = titulo.trim();
    if (!texto) return;
    if (onCreate(texto, tipo)) {
      setTitulo("");
      onCancel();
    }
  };
  return (
    <form onSubmit={enviar} className={`flex flex-wrap items-center gap-2 ${className ?? ""}`}>
      {seletor?.(tipo, setTipo)}
      <input
        value={titulo}
        onChange={(event) => setTitulo(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") onCancel();
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        autoFocus
        className="campo min-w-0 flex-1"
        style={{ height: "var(--controle-h-sm)" }}
      />
      <Button type="submit" size="sm" variant="primary" disabled={!titulo.trim()} disabledReason={motivoSemTitulo}>
        Criar
      </Button>
      <button type="button" onClick={onCancel} aria-label="Cancelar" title="Cancelar (Esc)" className="btn-icone btn-icone-nu shrink-0">
        <Icone de={X} tamanho="xs" />
      </button>
    </form>
  );
}
