"use client";

/**
 * A VISÃO GERAL da Estrutura: os Espaços que quem olha alcança.
 *
 * WP4 (trabalho-26): o título é o do item de menu ("Visão geral"), a contagem
 * é só o número, o nome leva a cor do Espaço (a mesma da árvore), o cabeçalho
 * tem "Novo Espaço", e a coluna "Estado" só aparece quando algum Espaço não
 * está ativo: vazia em todas as linhas, ela parecia dado faltando.
 *
 * Terceira passada · P3-5 (r2-crm-2-04): o ponto da cor vem em todo Espaço, com o neutro da árvore quando ele não tem
 * cor, e os nomes ficam alinhados.
 */

import { Plus } from "lucide-react";
import { useData, useSession } from "@/dados/store";
import { memberReachesContainer } from "@n1/dominio/derive";
import type { Space } from "@n1/dominio/types";
import { AcoesDoCabecalho, CorpoDeTela, PageHeader, StateSeal } from "@/features/shell/ui";
import { RecordList, type Column } from "@/features/shell/record-list";
import { useFormat } from "@/features/shell/use-format";
import { useCreateContainerDialog } from "@/features/estrutura/create-container-dialog";

export default function EspacosPage() {
  const state = useData((data) => data);
  const { memberId } = useSession();
  const { openCreate } = useCreateContainerDialog();
  const fmt = useFormat();
  // B38 — um Espaço privado sem concessão não existe para quem não o alcança.
  const items = state.spaces
    .filter((s) => s.lifecycle !== "naLixeira" && memberReachesContainer(state, memberId, "space", s.id))
    .sort((a, b) => a.order - b.order);
  const algumInativo = items.some((s) => s.lifecycle !== "ativo");
  // As recusas de `createSpace` que a tela já sabe, antes do clique (§10): quem não cria Espaço vê o porquê,
  // e o limite do Espaço de Trabalho atingido desliga o botão em vez de errar no diálogo. As frases da pessoa
  // e do Papel são as do domínio, sem o jargão "contêiner"; a do limite é a mesma dele. O domínio continua
  // sendo a barreira (ele não exporta a recusa como derivação: as frases ficam em sincronia à mão).
  const membro = state.members.find((m) => m.id === memberId);
  const limiteDeEspacos = state.workspace.limits.spaces;
  const naoCria =
    !membro || membro.state !== "ativo"
      ? "Só um Membro ativo cria Espaço."
      : state.roles.find((r) => r.id === membro.roleId)?.base === "convidado"
        ? "Um Convidado não cria Espaço: ele vê só o que foi compartilhado com ele."
        : state.spaces.filter((s) => s.lifecycle !== "naLixeira").length >= limiteDeEspacos
          ? `O limite de ${fmt.contagem(limiteDeEspacos, "Espaço", "Espaços")} do Espaço de Trabalho foi atingido.`
          : undefined;

  const colunas: Column<Space>[] = [
    {
      key: "name",
      label: "Nome",
      render: (item) => (
        <span className="inline-flex items-center gap-2">
          {/*
            A cor é dado do Espaço (a mesma da árvore), não do sistema. Terceira passada · P3-5 (r2-crm-2-04): o ponto
            existe sempre; o Espaço sem cor leva o neutro que a árvore já usa (`--cor-dom-estrutura`). Sem ponto, o nome
            dele começava 18 px antes dos outros, e a coluna Nome ficava serrilhada.
          */}
          <span aria-hidden="true" data-ponto-do-espaco="" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color || "var(--cor-dom-estrutura)" }} />
          {item.name}
        </span>
      ),
    },
    { key: "descricao", label: "Descrição", render: (item) => item.description ?? "" },
    { key: "pastas", label: "Pastas", render: (item) => fmt.number(state.folders.filter((f) => f.parentId === item.id && f.lifecycle === "ativo").length) },
    { key: "listas", label: "Listas diretas", render: (item) => fmt.number(state.lists.filter((l) => l.parentId === item.id && l.lifecycle === "ativo").length) },
    { key: "privado", label: "Privado", render: (item) => (item.isPrivate ? "Sim" : "Não") },
    ...(algumInativo ? [{ key: "estado", label: "Estado", render: (item: Space) => <StateSeal state={item.lifecycle} genero="masculino" /> }] : []),
  ];

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Visão geral"
        meta={fmt.contagem(items.length, "Espaço", "Espaços")}
        actions={<AcoesDoCabecalho primaria={{ rotulo: "Novo Espaço", icone: Plus, onClick: () => openCreate("espaco"), ...(naoCria ? { desligadoPor: naoCria } : {}) }} />}
      />
      <CorpoDeTela semRespiro>
        <RecordList
          items={items}
          hrefOf={(item) => `/estrutura/espacos/${item.id}`}
          emptyTitle="Nenhum Espaço ainda."
          emptyHint="Um Espaço delimita uma área de trabalho com Status, Campos e permissões próprios."
          columns={colunas}
        />
      </CorpoDeTela>
    </div>
  );
}
