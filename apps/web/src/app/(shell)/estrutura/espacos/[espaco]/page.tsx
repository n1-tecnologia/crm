"use client";

/**
 * O ESPAÇO — o ponto mais alto da Estrutura, no mesmo formato da página da
 * Pasta (2.1.9, D-17): o que ele CONTÉM, em réguas — as Listas diretas (com os
 * atalhos da Caixa de Entrada), as Pastas e os Documentos (19-06, D-19-10).
 * Uma coluna só: os atributos
 * que moravam num painel ao lado agora são o selo «Privado» no título e a aba
 * Geral das Configurações.
 *
 * Cada grupo vem de `irmaosOrdenados`, a mesma ordenação da árvore, para o
 * arrastar de lá aparecer aqui. Criar Lista e Pasta usa o MESMO diálogo da
 * árvore: ele vive na casca e abre por parâmetro de URL, então aqui basta pedir;
 * o Documento tem o diálogo dele (`documento-dialogs.tsx`), no mesmo parâmetro.
 *
 * O cabeçalho (WP4) é o `AcoesDoCabecalho`: a engrenagem das Configurações como
 * atalho de ícone, o "Criar" sólido e o ⋯ com Acessos e o ciclo de vida
 * (Arquivar e, no fim, em vermelho, Enviar à lixeira, com confirmação). Com o
 * Espaço arquivado ou na lixeira, a primária é a volta (Desarquivar ou
 * Restaurar, PADRÕES §1). O que está na lixeira não aparece entre as Listas e
 * Pastas nem na contagem, como na árvore; um link no fim leva à Lixeira já
 * recortada por este Espaço (`?origem=`).
 *
 * Os avisos flutuam no pé do corpo (`AvisosFlutuantes`, a regra do WP5 para
 * toda tela): não empurram as réguas.
 *
 * Fase 18: o "N abertas" de cada Lista vem do servidor (`useContagensDasListas`), nunca de `state.tasks`, e o Espaço
 * arquivado ou na lixeira (e o que está arquivado dentro dele) vem de `GET /estado/inativos` (`useInativos`).
 */

import { use, useState } from "react";
import Link from "next/link";
import { ExternalLink, FileText, Folder, KeyRound, LayoutDashboard, List, Lock, Plus, Settings } from "lucide-react";
import { useData, useFatiasCarregadas, useSession } from "@/dados/store";
import { useInativos } from "@/dados/inativos";
import { useContagensDasListas } from "@/dados/tarefas/contagens";
import { EsqueletoDeTela } from "@/design/esqueletos";
import { effectiveLifecycleOfList, irmaosOrdenados, memberReachesContainer } from "@n1/dominio/derive";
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
} from "@/features/shell/ui";
import { shortcutHref } from "@/features/estrutura/shortcuts";
import { useCreateContainerDialog } from "@/features/estrutura/create-container-dialog";
import { AcessosDoConteinerDialog } from "@/features/estrutura/acessos-do-conteiner-dialog";
import { itensNaLixeiraSob, useCicloDeVidaDoConteiner } from "@/features/estrutura/ciclo-de-vida-do-conteiner";
import { NaoEncontrado } from "@/features/estrutura/nao-encontrado";
import { documentosDoPai, LinhaDeDocumento } from "@/features/estrutura/linha-de-documento";

export default function EspacoPage({ params }: { params: Promise<{ espaco: string }> }) {
  const { espaco } = use(params);
  const state = useData((data) => data);
  const { memberId } = useSession();
  /*
    Fase 18 (D-18-09) — a carga normal do Espaço não traz o que está arquivado ou na lixeira. Esta página mostra os
    dois: o Espaço que ele mesmo está arquivado ou na lixeira abre (com a volta como primária) e o link "Ver N itens
    deste Espaço na lixeira" conta o que saiu. Só os contêineres (sem Tarefa) e antes do `return` de "não encontrado"
    (regra dos hooks): enquanto o Espaço não está no estado, ele pode ser um inativo aberto pelo endereço, e a tela
    espera a resposta em vez de afirmar que não existe.
  */
  const procurandoNosInativos = useInativos("conteineres", undefined, true);
  const record = state.spaces.find((s) => s.id === espaco);

  // B38 — privado sem concessão: não existe para quem não alcança, nem o nome.
  if (!record || !memberReachesContainer(state, memberId, "space", record.id)) {
    if (!record && procurandoNosInativos.carregando) return <EsqueletoDeTela forma="lista" />;
    return <NaoEncontrado oQue="Espaço" />;
  }
  return <PaginaDoEspaco espacoId={record.id} />;
}

function PaginaDoEspaco({ espacoId }: { readonly espacoId: string }) {
  const state = useData((data) => data);
  const { memberId } = useSession();
  const [vendoAcessos, setVendoAcessos] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const fmt = useFormat();
  const { openCreate } = useCreateContainerDialog();
  // D-18-06: o "N abertas" de cada Lista vem do servidor; sem a resposta (ou sem a Lista nela) o número não aparece.
  const contagens = useContagensDasListas();
  const fatiado = useFatiasCarregadas().modo === "fatiado";
  const record = state.spaces.find((s) => s.id === espacoId)!;
  const report = (result: { ok: boolean; error?: string }, message: string) => {
    if (result.ok) {
      setErro(null);
      setAviso(message);
    } else {
      setAviso(null);
      setErro(result.error ?? "Não foi possível concluir a operação.");
    }
  };
  const ciclo = useCicloDeVidaDoConteiner({ kind: "space", container: record, report });

  const ativo = record.lifecycle === "ativo";
  const pai = { type: "space", id: record.id } as const;
  const alcancaveis = {
    listas: irmaosOrdenados(state, "list", pai).filter((l) => memberReachesContainer(state, memberId, "list", l.id)) as Lista[],
    pastas: irmaosOrdenados(state, "folder", pai).filter((f) => memberReachesContainer(state, memberId, "folder", f.id)) as Pasta[],
  };
  // trabalho-30 — o que foi para a lixeira some daqui e da contagem, como na árvore.
  const listas = alcancaveis.listas.filter((l) => l.lifecycle !== "naLixeira");
  const pastas = alcancaveis.pastas.filter((f) => f.lifecycle !== "naLixeira");
  // O que a Lixeira mostra deste Espaço, em qualquer nível (a Lista na lixeira dentro de uma Pasta também).
  const naLixeira = itensNaLixeiraSob(state, memberId, record.id, fatiado ? { contagens } : undefined);
  // Documento (19-06, D-19-10): na ordem gravada, sem os da lixeira e só os que o Membro alcança.
  const documentos = documentosDoPai(state, memberId, pai);
  const atalhos = record.shortcuts ?? [];
  const paineis = state.panels.filter((p) => p.anchor?.id === record.id);

  // A22 — sem Lista, Pasta nem Documento: um só estado vazio no lugar das três seções.
  const vazio = listas.length + atalhos.length === 0 && pastas.length === 0 && documentos.length === 0;
  // U-064: o número em pt-BR e a palavra que concorda com ele ("1 Lista · 0 Pastas", "1.234 Listas").
  const contagem = `${fmt.contagem(listas.length, "Lista", "Listas")} · ${fmt.contagem(pastas.length, "Pasta", "Pastas")}`;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={record.name}
        seal={
          <>
            <StateSeal state={record.lifecycle} genero="masculino" />
            {record.isPrivate ? (
              <Pilula tom="neutro">
                <Icone de={Lock} tamanho="xs" />
                Privado
              </Pilula>
            ) : null}
          </>
        }
        meta={contagem}
        actions={
          <>
            {/* Arquivado ou na lixeira, a primária é a volta (Desarquivar ou Restaurar), no lugar do "Criar". */}
            <AcoesDoCabecalho
              atalhos={[{ rotulo: "Configurações", icone: Settings, href: `/estrutura/espacos/${record.id}/configuracoes` }]}
              {...(ciclo.primaria ? { primaria: ciclo.primaria } : {})}
            />
            {ativo ? (
              <ActionMenu
                label="Criar neste Espaço"
                trigger={
                  <span className="btn btn-solido btn-sm">
                    <Icone de={Plus} tamanho="xs" />
                    Criar
                  </span>
                }
                items={[
                  { label: "Lista", onSelect: () => openCreate("lista", "space", record.id) },
                  { label: "Pasta", onSelect: () => openCreate("pasta", "space", record.id) },
                  { label: "Documento", onSelect: () => openCreate("documento", "space", record.id) },
                ]}
              />
            ) : null}
            {/* 12.4.4 — quem tem acesso a este contêiner: conceder e revogar, agora no ⋯. */}
            <AcoesDoCabecalho
              menu={[{ label: "Acessos", icone: KeyRound, onSelect: () => setVendoAcessos(true) }, ...ciclo.menu]}
              destrutivas={ciclo.destrutivas}
            />
          </>
        }
      />
      {/* Os diálogos moram FORA do cabeçalho (sticky com z-index prenderia o fixed sob ele). */}
      <AcessosDoConteinerDialog open={vendoAcessos} type="space" id={record.id} onClose={() => setVendoAcessos(false)} />
      {ciclo.dialogos}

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
        <div className="grid min-w-0 content-start gap-6">
          {/* ------------------------------------------------------ listas
              As Listas diretas e, depois delas, os atalhos: contam juntos. */}
          {vazio ? (
            <EmptyState
              compact
              icon={<Icone de={List} tamanho="lg" />}
              title="Este Espaço está vazio."
              hint="Crie uma Lista para começar, uma Pasta para agrupar Listas ou um Documento."
              action={
                ativo ? (
                  // escritor-A-04 — um só sólido na tela (o "Criar" do cabeçalho): aqui, contorno.
                  <span className="flex flex-wrap items-center justify-center gap-2">
                    <Button size="sm" icon={<Icone de={List} tamanho="xs" />} onClick={() => openCreate("lista", "space", record.id)}>
                      Nova Lista
                    </Button>
                    <Button size="sm" icon={<Icone de={Folder} tamanho="xs" />} onClick={() => openCreate("pasta", "space", record.id)}>
                      Nova Pasta
                    </Button>
                  </span>
                ) : undefined
              }
            />
          ) : (
            <>
              <section>
                <ReguaDeSecao rotulo="Listas" contagem={listas.length + atalhos.length} />
                {listas.length + atalhos.length === 0 ? (
                  <p className="app-meta px-1">Nenhuma Lista.</p>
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
                                <span className="app-md min-w-0 truncate" title={list.name} style={{ color: "var(--texto)" }}>
                                  {list.name}
                                </span>
                                {/* C35 — o modelo é da Lista, não do Espaço. */}
                                {list.modeloDeTarefa === "conversacional" ? <Pilula tom="acento">Conversacional</Pilula> : null}
                              </span>
                              {periodo ? <span className="app-meta app-numero block">{periodo}</span> : null}
                            </span>
                            {efetivo !== "ativo" ? <StateSeal state={efetivo} genero="feminino" /> : null}
                            {abertas !== undefined ? (
                              <span className="app-sm app-numero shrink-0" style={{ color: abertas > 0 ? "var(--texto-1)" : "var(--texto-4)" }}>
                                {fmt.contagem(abertas, "aberta", "abertas")}
                              </span>
                            ) : null}
                          </Link>
                        </li>
                      );
                    })}
                    {atalhos.map((shortcut) => (
                      <li key={shortcut.id}>
                        <Link href={shortcutHref(shortcut)} className="item-solto flex-wrap">
                          <Icone de={ExternalLink} tamanho="sm" style={{ color: "var(--texto-4)" }} />
                          <span className="app-md min-w-0 flex-1 truncate" title={shortcut.name} style={{ color: "var(--texto)" }}>
                            {shortcut.name}
                          </span>
                          <span className="app-meta shrink-0">
                            Caixa de Entrada do CRM{shortcut.scope === "minhas" ? ", só as suas Conversas" : ""}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* ------------------------------------------------------ pastas */}
              <section>
                <ReguaDeSecao rotulo="Pastas" contagem={pastas.length} />
                {pastas.length === 0 ? (
                  <p className="app-meta px-1">Nenhuma Pasta.</p>
                ) : (
                  <ul className="pilha-solta">
                    {pastas.map((folder) => {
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

              {/* ------------------------------------------------------ documentos
                  A mesma régua das Listas; a ordem é a gravada (D-19-10). */}
              <section>
                <ReguaDeSecao rotulo="Documentos" contagem={documentos.length} />
                {documentos.length === 0 ? (
                  <EmptyState
                    compact
                    icon={<Icone de={FileText} tamanho="lg" />}
                    title="Nenhum Documento aqui."
                    hint={ativo ? "Crie um Documento pelo botão Criar." : undefined}
                  />
                ) : (
                  <ul className="pilha-solta">
                    {documentos.map((doc) => (
                      <LinhaDeDocumento key={doc.id} estado={state} doc={doc} />
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}

          {naLixeira > 0 ? (
            <p className="px-1">
              {/* A Lixeira abre recortada por este Espaço (`?origem=`): o link cumpre o "deste Espaço". */}
              <BotaoLink href={`/configuracoes/lixeira?origem=${record.id}`} variant="link" size="sm">
                {`Ver ${fmt.contagem(naLixeira, "item", "itens")} deste Espaço na lixeira`}
              </BotaoLink>
            </p>
          ) : null}

          {/* ------------------------------------------------------ painéis
              Só existe quando há Painel ancorado aqui: sem Painel, nem a régua
              nem a dica de como criar um Painel aparecem (S8). */}
          {paineis.length > 0 ? (
            <section>
              <ReguaDeSecao rotulo="Painéis" contagem={paineis.length} />
              <ul className="pilha-solta">
                {paineis.map((panel) => (
                  <li key={panel.id}>
                    <Link href={`/paineis/${panel.id}`} className="item-solto">
                      <Icone de={LayoutDashboard} tamanho="sm" style={{ color: "var(--texto-4)" }} />
                      <span className="app-md min-w-0 flex-1 truncate" title={panel.name} style={{ color: "var(--texto)" }}>
                        {panel.name}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </CorpoDeTela>
    </div>
  );
}
