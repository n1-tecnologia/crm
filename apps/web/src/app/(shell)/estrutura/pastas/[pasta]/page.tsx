"use client";

/**
 * A PASTA — um agrupamento de Listas dentro de um Espaço (A3.4: uma Subpasta
 * contém só Listas; a profundidade abaixo de Espaço é de dois níveis).
 *
 * A tela é o que a Pasta CONTÉM, em primeiro lugar: as Listas, como peças com
 * o que interessa de cada uma (quantas Tarefas abertas, o período planejado).
 * Subpastas vêm depois, como régua — uma seção com zero itens custa uma linha,
 * não uma caixa. Sprints é um modo da Pasta: com ele ligado, a régua das Listas
 * vira a das Sprints (cada sprint UMA vez, com o período, as abertas e o ⋯ para
 * fechar) e o modo mora na coluna lateral; desligado, a coluna não existe e
 * "Habilitar sprints…" mora no ⋯.
 *
 * Criar Lista e Subpasta usa o MESMO diálogo da árvore de navegação: ele vive
 * na casca e é aberto por um parâmetro de URL, então aqui basta pedir. O
 * Documento (19-06, D-19-12) tem o diálogo dele, no mesmo parâmetro, e a seção
 * «Documentos» vem depois das Listas e das Subpastas (D-19-10).
 *
 * O cabeçalho (WP4) é o `AcoesDoCabecalho`: a engrenagem das Configurações como
 * atalho de ícone, o "Criar" sólido e o ⋯ com Acessos, Mover para…, as sprints
 * e o ciclo de vida (Arquivar e, no fim, em vermelho, Enviar à lixeira). Com a
 * Pasta arquivada ou na lixeira, a primária é a volta (Desarquivar ou
 * Restaurar, PADRÕES §1).
 *
 * Os avisos (os das sprints inclusive) flutuam no pé do corpo
 * (`AvisosFlutuantes`, a regra do WP5 para toda tela): não empurram as réguas.
 *
 * Fase 18: o "N abertas" de cada Lista vem do servidor (`useContagensDasListas`), nunca de `state.tasks`, e a Pasta
 * arquivada, na lixeira ou com sprints fechadas (Lista arquivada) vem de `GET /estado/inativos` (`useInativos`).
 */

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarRange, FileText, Folder, FolderInput, KeyRound, List, Plus, Settings } from "lucide-react";
import { useData, useFatiasCarregadas, useSession } from "@/dados/store";
import { useInativos } from "@/dados/inativos";
import { useContagensDasListas } from "@/dados/tarefas/contagens";
import { EsqueletoDeTela } from "@/design/esqueletos";
import { containerAdminRefusal, effectiveLifecycleOfList, irmaosOrdenados, memberReachesContainer } from "@n1/dominio/derive";
import type { Folder as Pasta, List as Lista } from "@n1/dominio/types";
import { useFormat } from "@/features/shell/use-format";
import {
  AcoesDoCabecalho,
  ActionMenu,
  AvisosFlutuantes,
  BotaoLink,
  Button,
  CorpoDeTela,
  EmptyState,
  Icone,
  PageHeader,
  Pilula,
  ReguaDeSecao,
  StateSeal,
  Toast,
  type ItemDeMenu,
} from "@/features/shell/ui";
import { useCreateContainerDialog } from "@/features/estrutura/create-container-dialog";
import { useMoverConteinerDialog } from "@/features/estrutura/mover-conteiner-dialog";
import { HabilitarSprintsDialog, recusaDeSprints, SprintPanel, sprintsVisiveis, useFechamentoDeSprint } from "@/features/estrutura/sprint-panel";
import { AcessosDoConteinerDialog } from "@/features/estrutura/acessos-do-conteiner-dialog";
import { itensNaLixeiraSob, useCicloDeVidaDoConteiner } from "@/features/estrutura/ciclo-de-vida-do-conteiner";
import { NaoEncontrado } from "@/features/estrutura/nao-encontrado";
import { documentosDoPai, LinhaDeDocumento } from "@/features/estrutura/linha-de-documento";

export default function PastaPage({ params }: { params: Promise<{ pasta: string }> }) {
  const { pasta } = use(params);
  const state = useData((data) => data);
  const { memberId } = useSession();
  const record = state.folders.find((f) => f.id === pasta);
  /*
    Fase 18 (D-18-09) — a carga normal do Espaço não traz o que está arquivado ou na lixeira. Esta página mostra
    os dois: a Pasta que ela mesma está arquivada ou na lixeira abre (com a volta como primária), a sprint fechada é
    a Lista arquivada e o link "Ver N itens desta Pasta na lixeira" conta o que saiu. Só os contêineres (Espaço,
    Pasta e Lista, sem Tarefa) e antes do `return` de "não encontrada" (regra dos hooks): enquanto a Pasta não está no
    estado, ela pode ser uma inativa aberta pelo endereço, e a tela espera a resposta em vez de afirmar que não existe.
  */
  const procurandoNosInativos = useInativos("conteineres", undefined, true);

  // B38 — privado sem concessão: não existe para quem não alcança, nem o nome.
  if (!record || !memberReachesContainer(state, memberId, "folder", record.id)) {
    if (!record && procurandoNosInativos.carregando) return <EsqueletoDeTela forma="lista" />;
    return <NaoEncontrado oQue="Pasta" />;
  }
  return <PaginaDaPasta pastaId={record.id} />;
}

/** O id do link de uma sprint na régua: o foco volta a ele quando a sprint fecha (o ⋯ dela sai da tela). */
const idDoLinkDaSprint = (listId: string) => `sprint-${listId}`;

function PaginaDaPasta({ pastaId }: { readonly pastaId: string }) {
  const state = useData((data) => data);
  const { memberId } = useSession();
  const [vendoAcessos, setVendoAcessos] = useState(false);
  const [habilitandoSprints, setHabilitandoSprints] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const fmt = useFormat();
  const { openCreate } = useCreateContainerDialog();
  const { openMover } = useMoverConteinerDialog();
  // D-18-06: o "N abertas" de cada Lista vem do servidor; sem a resposta (ou sem a Lista nela) o número não aparece.
  const contagens = useContagensDasListas();
  const fatiado = useFatiasCarregadas().modo === "fatiado";
  const record = state.folders.find((f) => f.id === pastaId)!;
  const report = (result: { ok: boolean; error?: string }, message: string) => {
    if (result.ok) {
      setErro(null);
      setAviso(message);
    } else {
      setAviso(null);
      setErro(result.error ?? "Não foi possível concluir a operação.");
    }
  };
  // Terceira passada · P3-7 (U-223): o gesto do ciclo de vida que tira o botão da tela (Desarquivar, Restaurar, o Arquivar
  // do ⋯ que some com o menu) leva o foco que caiu ao título da Pasta, como na Lista.
  const ciclo = useCicloDeVidaDoConteiner({ kind: "folder", container: record, report, aoCairOFoco: "titulo" });

  /*
    escritor-B-09 — o gesto que tira da tela o botão que tinha o foco (Desabilitar sprints some com o
    painel; o ⋯ da sprint fechada some com ela) pede aqui para onde o foco vai. O efeito roda depois do
    render com a tela nova, e depois de o diálogo devolver o foco ao abridor que já saiu da página.
    Cada pedido é um objeto novo: dois pedidos iguais seguidos também focam.
  */
  const [pedidoDeFoco, setPedidoDeFoco] = useState<{ readonly seletor: string } | null>(null);
  useEffect(() => {
    if (pedidoDeFoco) document.querySelector<HTMLElement>(pedidoDeFoco.seletor)?.focus();
  }, [pedidoDeFoco]);
  const fechamento = useFechamentoDeSprint({
    folder: record,
    report,
    aoFechada: (listId) => setPedidoDeFoco({ seletor: `[id="${idDoLinkDaSprint(listId)}"]` }),
  });

  const ehPasta = record.parentType === "space";
  const ativa = record.lifecycle === "ativo";
  // F2: a ordem gravada (`order`), a mesma da árvore; o que o Membro não alcança não aparece.
  const pai = { type: "folder", id: record.id } as const;
  const subpastasAlcancaveis = (irmaosOrdenados(state, "folder", pai) as readonly Pasta[]).filter((f) => memberReachesContainer(state, memberId, "folder", f.id));
  const listasAlcancaveis = (irmaosOrdenados(state, "list", pai) as readonly Lista[]).filter((l) => memberReachesContainer(state, memberId, "list", l.id));
  // trabalho-30 — o que foi para a lixeira some daqui e da contagem, como na árvore.
  const subpastas = subpastasAlcancaveis.filter((f) => f.lifecycle !== "naLixeira");
  // escritor-B-08 — com sprints, cada Lista da Pasta é uma sprint: a régua as mostra na ordem do período, uma vez só.
  // Segunda passada (U-252): a Lista sem período não entra na sequência (ela nunca é a sprint seguinte, `proximaSprint`):
  // mora numa régua própria, depois das sprints. Antes ela vinha no topo, acima da Sprint 1, como se fosse a primeira.
  const dasSprints = record.sprint ? sprintsVisiveis(state, memberId, record.id) : [];
  const listas: readonly Lista[] = record.sprint
    ? dasSprints.filter((l) => l.plannedPeriod?.start !== undefined)
    : listasAlcancaveis.filter((l) => l.lifecycle !== "naLixeira");
  const semPeriodo: readonly Lista[] = dasSprints.filter((l) => l.plannedPeriod?.start === undefined);
  // O que a Lixeira mostra desta Pasta, em qualquer nível (a Lista na lixeira dentro de uma Subpasta também).
  const naLixeira = itensNaLixeiraSob(state, memberId, record.id, fatiado ? { contagens } : undefined);
  // Documento (19-06, D-19-10): na ordem gravada, sem os da lixeira e só os que o Membro alcança.
  const documentos = documentosDoPai(state, memberId, pai);
  const recusaDeMover = containerAdminRefusal(state, memberId, "folder", record.id);

  const tipo = ehPasta ? "Pasta" : "Subpasta";
  // trabalho-37 — o subtítulo é a contagem; o "nível 1" era jargão.
  // U-064: o número em pt-BR e a palavra que concorda com ele ("1 Lista · 0 Subpastas").
  // Terceira passada · P3-7 (r2-escritor-a-2-06): com sprints, a contagem é de TODAS as Listas da Pasta, as sprints e as
  // sem período (`dasSprints`, as alcançáveis fora da lixeira, o mesmo recorte de sem sprints); contava só a régua
  // "Sprints" e dizia "0 Listas" com a Lista sem período na tela.
  const totalDeListas = (record.sprint ? dasSprints : listas).length;
  const contagem = ehPasta
    ? `${fmt.contagem(totalDeListas, "Lista", "Listas")} · ${fmt.contagem(subpastas.length, "Subpasta", "Subpastas")}`
    : fmt.contagem(totalDeListas, "Lista", "Listas");
  const recusaDasSprints = recusaDeSprints(state, memberId, record);

  /*
    A peça de uma Lista na régua. Com sprints, a peça não clica por inteiro: o nome é o link, e o ⋯ da ativa fecha
    (escritor-B-09); vale para a régua das Sprints e para a das Listas sem período (revisão do U-252). Sem sprints,
    a peça inteira é o link.
  */
  const linhaDaLista = (list: Lista) => {
    const abertas = contagens?.[list.id]?.abertas;
    const efetivo = effectiveLifecycleOfList(state, list.id);
    const periodo = list.plannedPeriod?.start
      ? `${fmt.civilDate(list.plannedPeriod.start)}${list.plannedPeriod.end ? ` a ${fmt.civilDate(list.plannedPeriod.end)}` : ""}`
      : null;
    const corpo = (
      <>
        <Icone de={List} tamanho="sm" style={{ color: "var(--texto-4)" }} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            {record.sprint ? (
              <Link
                id={idDoLinkDaSprint(list.id)}
                href={`/estrutura/listas/${list.id}`}
                className="app-md min-w-0 truncate hover:underline"
                title={list.name}
                style={{ color: "var(--texto)" }}
              >
                {list.name}
              </Link>
            ) : (
              <span className="app-md min-w-0 truncate" title={list.name} style={{ color: "var(--texto)" }}>
                {list.name}
              </span>
            )}
            {/* C35 — o modelo é da Lista: a Pasta mistura os dois. */}
            {list.modeloDeTarefa === "conversacional" ? <Pilula tom="acento">Conversacional</Pilula> : null}
          </span>
          {periodo ? <span className="app-meta app-numero block">{periodo}</span> : null}
        </span>
        {/* A sprint fechada é a Lista arquivada; com sprints, o termo é o da sprint (U-252: o selo dizia "arquivado", e
            o painel e o aviso, "fechada"). */}
        {efetivo === "arquivado" && record.sprint ? (
          <Pilula tom="neutro">fechada</Pilula>
        ) : efetivo !== "ativo" ? (
          <StateSeal state={efetivo} genero="feminino" />
        ) : null}
        {abertas !== undefined ? (
          <span className="app-sm app-numero shrink-0" style={{ color: abertas > 0 ? "var(--texto-1)" : "var(--texto-4)" }}>
            {fmt.contagem(abertas, "aberta", "abertas")}
          </span>
        ) : null}
      </>
    );
    return (
      <li key={list.id}>
        {record.sprint ? (
          <div className="item-solto" data-estatico="true" data-atenuado={efetivo !== "ativo" ? "true" : undefined}>
            {corpo}
            {list.lifecycle === "ativo" ? <ActionMenu label={`Ações da sprint ${list.name}`} items={[fechamento.itemFechar(list)]} /> : null}
          </div>
        ) : (
          <Link href={`/estrutura/listas/${list.id}`} className="item-solto" data-atenuado={efetivo !== "ativo" ? "true" : undefined}>
            {corpo}
          </Link>
        )}
      </li>
    );
  };

  const itensDoMenu: ItemDeMenu[] = [
    { label: "Acessos", icone: KeyRound, onSelect: () => setVendoAcessos(true) },
    { label: "Mover para…", icone: FolderInput, onSelect: () => openMover(record.id), ...(recusaDeMover ? { disabledReason: recusaDeMover } : {}) },
    // escritor-A-05 — habilitar sprints é raro e estrutural: mora aqui, não num botão sólido largo na lateral.
    ...(record.sprint
      ? []
      : [{ label: "Habilitar sprints…", icone: CalendarRange, onSelect: () => setHabilitandoSprints(true), ...(recusaDasSprints ? { disabledReason: recusaDasSprints } : {}) }]),
    ...ciclo.menu,
  ];

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={record.name}
        seal={<StateSeal state={record.lifecycle} genero="feminino" />}
        meta={contagem}
        actions={
          <>
            {/* Arquivada ou na lixeira, a primária é a volta (Desarquivar ou Restaurar), no lugar do "Criar". */}
            <AcoesDoCabecalho
              atalhos={[{ rotulo: "Configurações", icone: Settings, href: `/estrutura/pastas/${record.id}/configuracoes` }]}
              {...(ciclo.primaria ? { primaria: ciclo.primaria } : {})}
            />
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
                // A Subpasta cria Lista ou Documento (19-06): como são duas coisas, o "Criar" sólido vira menu, igual ao da Pasta.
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
            <AcoesDoCabecalho menu={itensDoMenu} destrutivas={ciclo.destrutivas} />
          </>
        }
      />
      {/* Os diálogos moram FORA do cabeçalho (sticky com z-index prenderia o fixed sob ele). */}
      <AcessosDoConteinerDialog open={vendoAcessos} type="folder" id={record.id} onClose={() => setVendoAcessos(false)} />
      <HabilitarSprintsDialog folder={record} open={habilitandoSprints} onClose={() => setHabilitandoSprints(false)} report={report} />
      {ciclo.dialogos}
      {fechamento.dialogo}

      <CorpoDeTela>
        <AvisosFlutuantes>
          {aviso ? (
            <Toast tone="success" onDismiss={() => setAviso(null)}>
              {aviso}
            </Toast>
          ) : null}
          {erro ? (
            <Toast tone="error" onDismiss={() => setErro(null)}>
              {erro}
            </Toast>
          ) : null}
        </AvisosFlutuantes>
        <div className={record.sprint ? "grid gap-6 xl:grid-cols-[minmax(0,1fr)_var(--coluna-lateral-w)] xl:items-start" : "grid gap-6"}>
          <div className="grid min-w-0 content-start gap-6">
            {/* ------------------------------------------------------ listas
                Com sprints, a régua é a das Sprints: o nome é o link, e o ⋯ da sprint ativa fecha. */}
            <section>
              <ReguaDeSecao rotulo={record.sprint ? "Sprints" : "Listas"} contagem={listas.length} />
              {listas.length === 0 ? (
                record.sprint ? (
                  <EmptyState compact icon={<Icone de={CalendarRange} tamanho="lg" />} title="Nenhuma sprint ainda." hint="Use “Nova sprint”, no painel Sprints, para criar a primeira." />
                ) : (
                  <EmptyState
                    compact
                    icon={<Icone de={List} tamanho="lg" />}
                    title={`Esta ${tipo} está vazia.`}
                    hint={ehPasta ? "Crie uma Lista para começar, ou uma Subpasta para agrupar Listas." : "Crie uma Lista para começar."}
                    action={
                      ativa ? (
                        // escritor-A-04 — um só sólido na tela (o do cabeçalho): aqui, contorno.
                        <span className="flex flex-wrap items-center justify-center gap-2">
                          <Button size="sm" icon={<Icone de={List} tamanho="xs" />} onClick={() => openCreate("lista", "folder", record.id)}>
                            Nova Lista
                          </Button>
                          {ehPasta ? (
                            <Button size="sm" icon={<Icone de={Folder} tamanho="xs" />} onClick={() => openCreate("pasta", "folder", record.id)}>
                              Nova Subpasta
                            </Button>
                          ) : null}
                        </span>
                      ) : undefined
                    }
                  />
                )
              ) : (
                <ul className="pilha-solta">{listas.map(linhaDaLista)}</ul>
              )}
            </section>

            {/* ------------------------------------------- listas sem período
                U-252: com sprints, a Lista sem período fica fora da sequência, numa régua própria. Revisão: a peça
                é a mesma da régua das Sprints, com o ⋯ "Fechar sprint…" na ativa: o domínio fecha a Lista sem
                período como as outras (`closeSprint`), e as abertas dela vão à primeira sprint datada, como a
                confirmação diz (`proximaSprint`). Na régua própria ela tinha ficado sem caminho nenhum para isso. */}
            {record.sprint && semPeriodo.length > 0 ? (
              <section>
                <ReguaDeSecao rotulo="Listas sem período" contagem={semPeriodo.length} />
                <p className="app-meta px-1 pb-2">
                  Fora da sequência das sprints: nenhuma recebe o que fica aberto quando uma sprint fecha. Fechar uma delas leva
                  as abertas para a primeira sprint.
                </p>
                <ul className="pilha-solta">{semPeriodo.map(linhaDaLista)}</ul>
              </section>
            ) : null}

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
                      const listasDela = state.lists.filter((l) => l.parentId === folder.id && l.lifecycle !== "naLixeira").length;
                      return (
                        <li key={folder.id}>
                          <Link
                            href={`/estrutura/pastas/${folder.id}`}
                            className="item-solto"
                            data-atenuado={folder.lifecycle !== "ativo" ? "true" : undefined}
                          >
                            <Icone de={Folder} tamanho="sm" style={{ color: "var(--texto-4)" }} />
                            <span className="app-md min-w-0 flex-1 truncate" title={folder.name} style={{ color: "var(--texto)" }}>
                              {folder.name}
                            </span>
                            {folder.lifecycle !== "ativo" ? <StateSeal state={folder.lifecycle} genero="feminino" /> : null}
                            <span className="app-sm app-numero shrink-0" style={{ color: "var(--texto-4)" }}>
                              {fmt.contagem(listasDela, "Lista", "Listas")}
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

            {naLixeira > 0 ? (
              <p className="px-1">
                {/* A Lixeira abre recortada por esta Pasta (`?origem=`): o link cumpre o "desta Pasta". */}
                <BotaoLink href={`/configuracoes/lixeira?origem=${record.id}`} variant="link" size="sm">
                  {`Ver ${fmt.contagem(naLixeira, "item", "itens")} desta ${tipo} na lixeira`}
                </BotaoLink>
              </p>
            ) : null}
          </div>

          {/* Sprints é um MODO da Pasta, não conteúdo dela: com ele ligado, o modo mora ao lado. */}
          {record.sprint ? (
            <div className="grid content-start gap-3">
              <SprintPanel
                folder={record}
                report={report}
                // O painel sai da tela com o botão que tinha o foco: o foco vai ao ⋯ da Pasta, onde "Habilitar sprints…" volta a morar.
                aoDesabilitado={() => setPedidoDeFoco({ seletor: '.cabecalho-de-tela button[aria-label="Ações"]' })}
              />
            </div>
          ) : null}
        </div>
      </CorpoDeTela>
    </div>
  );
}
