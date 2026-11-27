"use client";

/**
 * A PASTA — um agrupamento de Listas dentro de um Espaço (A3.4: uma Subpasta
 * contém só Listas; a profundidade abaixo de Espaço é de dois níveis).
 *
 * A tela é o que a Pasta CONTÉM, em primeiro lugar: as Listas, como peças com
 * o que interessa de cada uma (quantas Tarefas abertas, o período planejado).
 * Subpastas vêm depois, como régua — uma seção com zero itens custa uma linha,
 * não uma caixa. Sprints é um modo da Pasta, então mora na coluna lateral, com
 * o formulário empilhado. Tipo e nível são a contagem do cabeçalho.
 *
 * Criar Lista e Subpasta usa o MESMO diálogo da árvore de navegação: ele vive
 * na casca e é aberto por um parâmetro de URL, então aqui basta pedir. O
 * Documento (19-06, D-19-12) tem o diálogo dele, no mesmo parâmetro, e a seção
 * «Documentos» vem depois das Listas e das Subpastas (D-19-10).
 */

import { use, useState } from "react";
import Link from "next/link";
import { FileText, Folder, List, Plus, Settings } from "lucide-react";
import { useData, useSession } from "@/dados/store";
import { useContagensDasListas } from "@/dados/tarefas/contagens";
import { containerAdminRefusal, effectiveLifecycleOfList, irmaosOrdenados, memberReachesContainer } from "@n1/dominio/derive";
import type { Folder as Pasta, List as Lista } from "@n1/dominio/types";
import { useFormat } from "@/features/shell/use-format";
import {
  ActionMenu,
  Button,
  CorpoDeTela,
  EmptyState,
  Icone,
  PageHeader,
  Pilula,
  ReguaDeSecao,
  StateSeal,
} from "@/features/shell/ui";
import { useCreateContainerDialog } from "@/features/estrutura/create-container-dialog";
import { useMoverConteinerDialog } from "@/features/estrutura/mover-conteiner-dialog";
import { SprintPanel } from "@/features/estrutura/sprint-panel";
import { AcessosDoConteinerDialog } from "@/features/estrutura/acessos-do-conteiner-dialog";
import { documentosDoPai, LinhaDeDocumento } from "@/features/estrutura/linha-de-documento";

export default function PastaPage({ params }: { params: Promise<{ pasta: string }> }) {
  const { pasta } = use(params);
  const state = useData((data) => data);
  const { memberId } = useSession();
  const [vendoAcessos, setVendoAcessos] = useState(false);
  const fmt = useFormat();
  const { openCreate } = useCreateContainerDialog();
  const { openMover } = useMoverConteinerDialog();
  // D-18-06: o "N abertas" de cada Lista vem do servidor; sem a resposta (ou sem a Lista nela) o número não aparece.
  const contagens = useContagensDasListas();
  const record = state.folders.find((f) => f.id === pasta);

  // B38 — privado sem concessão: não existe para quem não alcança, nem o nome.
  if (!record || !memberReachesContainer(state, memberId, "folder", record.id)) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader title="Registro não encontrado" />
        <CorpoDeTela>
          <EmptyState title="Pasta não encontrada." hint="Ele pode ter sido eliminado, ou você não tem permissão para vê-lo." />
        </CorpoDeTela>
      </div>
    );
  }

  const ehPasta = record.parentType === "space";
  const ativa = record.lifecycle === "ativo";
  // F2: a ordem gravada (`order`), a mesma da árvore; o que o Membro não alcança não aparece.
  const pai = { type: "folder", id: record.id } as const;
  const subpastas = (irmaosOrdenados(state, "folder", pai) as readonly Pasta[]).filter((f) => memberReachesContainer(state, memberId, "folder", f.id));
  const listas = (irmaosOrdenados(state, "list", pai) as readonly Lista[]).filter((l) => memberReachesContainer(state, memberId, "list", l.id));
  const documentos = documentosDoPai(state, memberId, pai);
  const recusaDeMover = containerAdminRefusal(state, memberId, "folder", record.id);

  const tipo = ehPasta ? "Pasta" : "Subpasta";
  const contagem = `${tipo} de nível ${ehPasta ? 1 : 2} · ${listas.length} ${listas.length === 1 ? "Lista" : "Listas"}`;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={record.name}
        seal={<StateSeal state={record.lifecycle} />}
        meta={contagem}
        actions={
          <>
            <Link href={`/estrutura/pastas/${record.id}/configuracoes`} className="btn btn-fantasma btn-sm">
              <Icone de={Settings} tamanho="xs" />
              Configurações
            </Link>
            {/* 12.4.4 — quem tem acesso a este contêiner: conceder e revogar. */}
            <button type="button" className="btn btn-fantasma btn-sm" onClick={() => setVendoAcessos(true)}>
              Acessos
            </button>
            <AcessosDoConteinerDialog open={vendoAcessos} type="folder" id={record.id} onClose={() => setVendoAcessos(false)} />
            {ativa ? (
              ehPasta ? (
                // A Pasta cria Lista, Subpasta ou Documento; a Subpasta, Lista ou Documento (A3.4).
                <ActionMenu
                  label="Criar nesta Pasta"
                  trigger={
                    <span className="btn btn-solido btn-sm">
                      <Icone de={Plus} tamanho="xs" />
                      Criar
                    </span>
                  }
                  items={[
                    { label: "Lista", onSelect: () => openCreate("lista", "folder", record.id) },
                    { label: "Subpasta", onSelect: () => openCreate("pasta", "folder", record.id) },
                    { label: "Documento", onSelect: () => openCreate("documento", "folder", record.id) },
                  ]}
                />
              ) : (
                <ActionMenu
                  label="Criar nesta Subpasta"
                  trigger={
                    <span className="btn btn-solido btn-sm">
                      <Icone de={Plus} tamanho="xs" />
                      Criar
                    </span>
                  }
                  items={[
                    { label: "Lista", onSelect: () => openCreate("lista", "folder", record.id) },
                    { label: "Documento", onSelect: () => openCreate("documento", "folder", record.id) },
                  ]}
                />
              )
            ) : null}
            {/* A8-bis: a casa das próximas ações da Pasta; hoje só «Mover para…» (D-10). */}
            <ActionMenu
              label="Mais ações"
              gatilhoClassName="btn-icone"
              items={[{ label: "Mover para…", onSelect: () => openMover(record.id), ...(recusaDeMover ? { disabledReason: recusaDeMover } : {}) }]}
            />
          </>
        }
      />

      <CorpoDeTela>
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
          <div className="grid min-w-0 content-start gap-6">
            {/* ------------------------------------------------------ listas */}
            <section>
              <ReguaDeSecao rotulo="Listas" contagem={listas.length} />
              {listas.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Icone de={List} tamanho="lg" />}
                  title={ehPasta ? "Esta Pasta está vazia." : "Esta Subpasta está vazia."}
                  hint={ehPasta ? "Crie uma Lista ou uma Subpasta pelo botão Criar." : "Crie uma Lista ou um Documento pelo botão Criar."}
                  action={
                    ativa ? (
                      <Button size="sm" variant="primary" icon={<Icone de={Plus} tamanho="xs" />} onClick={() => openCreate("lista", "folder", record.id)}>
                        Nova Lista
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <ul className="pilha-solta">
                  {listas.map((list) => {
                    const abertas = contagens?.[list.id]?.abertas;
                    const efetivo = effectiveLifecycleOfList(state, list.id);
                    const periodo = list.plannedPeriod?.start
                      ? `${fmt.civilDate(list.plannedPeriod.start)}${list.plannedPeriod.end ? ` a ${fmt.civilDate(list.plannedPeriod.end)}` : ""}`
                      : null;
                    return (
                      <li key={list.id}>
                        <Link
                          href={`/estrutura/listas/${list.id}`}
                          className="item-solto"
                          data-atenuado={efetivo !== "ativo" ? "true" : undefined}
                        >
                          <Icone de={List} tamanho="sm" style={{ color: "var(--texto-4)" }} />
                          <span className="min-w-0 flex-1">
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="app-md min-w-0 truncate" style={{ color: "var(--texto)" }}>
                                {list.name}
                              </span>
                              {/* C35 — o modelo é da Lista: a Pasta mistura os dois. */}
                              {list.modeloDeTarefa === "conversacional" ? <Pilula tom="acento">Conversacional</Pilula> : null}
                            </span>
                            {periodo ? <span className="app-meta app-numero block">{periodo}</span> : null}
                          </span>
                          {efetivo !== "ativo" ? <StateSeal state={efetivo} /> : null}
                          {abertas !== undefined ? (
                            <span className="app-sm app-numero shrink-0" style={{ color: abertas > 0 ? "var(--texto-1)" : "var(--texto-4)" }}>
                              {abertas} {abertas === 1 ? "aberta" : "abertas"}
                            </span>
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* --------------------------------------------------- subpastas
                Só a Pasta de nível 1 tem Subpastas (A3.4). Zero itens custa uma
                régua e uma linha — não uma caixa vazia. */}
            {ehPasta ? (
              <section>
                <ReguaDeSecao rotulo="Subpastas" contagem={subpastas.length} />
                {subpastas.length === 0 ? (
                  <p className="app-meta px-1">Nenhuma Subpasta.</p>
                ) : (
                  <ul className="pilha-solta">
                    {subpastas.map((folder) => {
                      const listasDela = state.lists.filter((l) => l.parentId === folder.id).length;
                      return (
                        <li key={folder.id}>
                          <Link
                            href={`/estrutura/pastas/${folder.id}`}
                            className="item-solto"
                            data-atenuado={folder.lifecycle !== "ativo" ? "true" : undefined}
                          >
                            <Icone de={Folder} tamanho="sm" style={{ color: "var(--texto-4)" }} />
                            <span className="app-md min-w-0 flex-1 truncate" style={{ color: "var(--texto)" }}>
                              {folder.name}
                            </span>
                            {folder.lifecycle !== "ativo" ? <StateSeal state={folder.lifecycle} /> : null}
                            <span className="app-sm app-numero shrink-0" style={{ color: "var(--texto-4)" }}>
                              {listasDela} {listasDela === 1 ? "Lista" : "Listas"}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            ) : null}

            {/* ------------------------------------------------- documentos
                Depois das Subpastas e das Listas, na ordem gravada (D-19-10). */}
            <section>
              <ReguaDeSecao rotulo="Documentos" contagem={documentos.length} />
              {documentos.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Icone de={FileText} tamanho="lg" />}
                  title="Nenhum Documento aqui."
                  hint={ativa ? "Crie um Documento pelo botão Criar." : undefined}
                />
              ) : (
                <ul className="pilha-solta">
                  {documentos.map((doc) => (
                    <LinhaDeDocumento key={doc.id} estado={state} doc={doc} />
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Sprints é um MODO da Pasta, não conteúdo dela: mora ao lado. */}
          <div className="grid content-start gap-3">
            <SprintPanel folder={record} />
          </div>
        </div>
      </CorpoDeTela>
    </div>
  );
}
