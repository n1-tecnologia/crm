"use client";

/**
 * A Conversa de GRUPO aberta na Caixa de Entrada. Desde a Sessão 6 (6.6.5) ela mora em `plataforma.conversas`, com
 * `grupoId` e sem Contato, e chega pelo mesmo `GET /conversas/:id` da Conversa com Contato: a página `[conversa]` a
 * desenha aqui quando `grupoId` vem preenchido.
 *
 * Sem Contato, não há Negócio, Tarefa conversacional nem "Mover": quem fala é o Grupo (`ConversaDoGrupo`). Resolver,
 * reabrir, atribuir e a lixeira são as rotas de `/conversas/:id/*`, como na Conversa com Contato, e a mesma regra de
 * Papel (`usePodeNoCrm`) desliga o que a api recusaria. O Grupo vem do estado (`state.grupos`); o Canal, do CRM novo.
 */

import Link from "next/link";
import { CircleCheck, MessageSquare, PanelRight, Radio, RotateCcw, Users } from "lucide-react";
import { useRef, useState } from "react";
import { invalidarCrm } from "@/dados/crm/cliente-crm";
import { atribuirConversa, conversaParaLixeira, reabrirConversa, resolverConversa } from "@/dados/crm/conversas";
import { usePodeNoCrm } from "@/dados/crm/sessao";
import { useData } from "@/dados/store";
import { ConversaDoGrupo } from "@/features/ferramentas/conversa-do-grupo";
import { NINGUEM_ATRIBUIDO } from "@/features/crm/ninguem-atribuido";
import { CONVERSATION_STATE_LABEL } from "@/features/shell/format";
import {
  AcoesDoCabecalho,
  ConditionMarker,
  ConfirmDialog,
  EmptyState,
  Icone,
  PageHeader,
  Pilula,
  RecordPanel,
  RecordRow,
  Select,
  StateSeal,
  Toast,
  contagem,
  formatarNumero,
  type AcaoDoCabecalho,
  type Option,
} from "@/features/shell/ui";
import { capacidadesDoCanal } from "@n1/dominio/crm/capacidades";
import type { Atribuicao, ConversaDetalhada } from "@n1/dominio/crm/conversas";
import { membrosDoGrupo } from "@n1/dominio/derive-ferramentas";

/** "1 membro", "12 membros", "1.234 membros": a contagem pt-BR (era "membro(s)", segunda passada; o milhar, U-064). */
const contagemDeMembros = (n: number): string => contagem(n, "membro", "membros");

const NA_LIXEIRA = "Esta Conversa está na lixeira.";

export function ConversaDeGrupoNaCaixa({ detalhe }: { readonly detalhe: ConversaDetalhada }) {
  const { conversa, canal } = detalhe;
  const members = useData((data) => data.members);
  const agents = useData((data) => data.agents);
  const queues = useData((data) => data.queues);
  const grupo = useData((data) => data.grupos.find((g) => g.id === conversa.grupoId));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmingTrash, setConfirmingTrash] = useState(false);
  const [showingPanel, setShowingPanel] = useState(false);
  // Um gesto por vez: o segundo clique, antes da resposta do primeiro, não grava de novo.
  const gravando = useRef(false);

  const semEditar = usePodeNoCrm("editar", "conversa");
  const semResolver = usePodeNoCrm("resolver", "conversa");
  const semReabrir = usePodeNoCrm("reabrir", "conversa");
  const semLixeira = usePodeNoCrm("enviar_para_lixeira", "conversa");

  const queue = queues.find((q) => q.id === conversa.filaId);
  const inTrash = conversa.estado === "na_lixeira";
  const canalQuebrado = canal.conexao !== "conectada";
  const nome = grupo?.nome ?? conversa.titulo;

  const report = (result: { ok: boolean; error?: string }, message: string) => {
    if (result.ok) {
      setError(null);
      setNotice(message);
    } else {
      setNotice(null);
      setError(result.error ?? "Não foi possível concluir a operação.");
    }
  };

  /* A recusa da api vira o aviso de erro e a Conversa é lida de novo (o menu e o Atribuído voltam ao estado real). */
  const agir = async (gesto: () => Promise<unknown>, sucesso: string) => {
    if (gravando.current) return;
    gravando.current = true;
    try {
      await gesto();
      report({ ok: true }, sucesso);
    } catch (falha) {
      report({ ok: false, error: falha instanceof Error ? falha.message : "Não foi possível concluir a operação." }, "");
      void invalidarCrm("/conversas");
    } finally {
      gravando.current = false;
    }
  };

  const assignTo = (value: string) => {
    const atribuido: Atribuicao = value === "" ? null : { tipo: members.some((m) => m.id === value) ? "membro" : "agente", id: value };
    void agir(() => atribuirConversa(conversa.id, atribuido), atribuido ? "Conversa atribuída." : "Atribuição removida.");
  };

  const resolverOuReabrir: AcaoDoCabecalho =
    conversa.situacao === "resolvida"
      ? {
          chave: "situacao",
          rotulo: "Reabrir",
          icone: RotateCcw,
          onClick: () => void agir(() => reabrirConversa(conversa.id), "Conversa reaberta."),
          ...(inTrash ? { desligadoPor: NA_LIXEIRA } : semReabrir ? { desligadoPor: semReabrir } : {}),
        }
      : {
          chave: "situacao",
          rotulo: "Resolver",
          icone: CircleCheck,
          onClick: () => void agir(() => resolverConversa(conversa.id), "Conversa resolvida."),
          ...(inTrash ? { desligadoPor: NA_LIXEIRA } : semResolver ? { desligadoPor: semResolver } : {}),
        };

  const opcoesDoAtribuido: Option[] = [
    { value: "", label: NINGUEM_ATRIBUIDO },
    ...members.filter((member) => member.state === "ativo").map((member) => ({ value: member.id, label: member.displayName })),
    ...agents.filter((agent) => agent.lifecycle === "ativo").map((agent) => ({ value: agent.id, label: agent.name, detail: "Agente" })),
  ];
  const atual = conversa.atribuido;
  if (atual && !opcoesDoAtribuido.some((opcao) => opcao.value === atual.id)) {
    const rotulo = atual.tipo === "agente" ? agents.find((a) => a.id === atual.id)?.name : members.find((m) => m.id === atual.id)?.displayName;
    opcoesDoAtribuido.push({
      value: atual.id,
      label: rotulo ?? (atual.tipo === "agente" ? "Agente não encontrado" : "Membro não encontrado"),
      disabledReason: "Não recebe Conversa nova. Esta continua com ele até outra atribuição.",
    });
  }

  const capabilities = capacidadesDoCanal({ channelType: canal.tipo, provider: canal.provedor });

  return (
    <>
      <PageHeader
        title={nome}
        seal={
          <>
            <StateSeal state={inTrash ? "naLixeira" : conversa.estado} genero="feminino" />
            {conversa.situacao !== "aberta" ? (
              <Pilula cor={conversa.situacao === "pendente" ? "var(--cor-cxe-pendente)" : "var(--cor-cxe-resolvida)"}>
                {CONVERSATION_STATE_LABEL[conversa.situacao] ?? conversa.situacao}
              </Pilula>
            ) : null}
          </>
        }
        {...(canalQuebrado
          ? {
              meta: (
                <ConditionMarker tone={canal.conexao === "com_erro" ? "danger" : "warning"}>
                  Canal {canal.conexao === "com_erro" ? "com erro" : "desconectado"}
                </ConditionMarker>
              ),
            }
          : {})}
        details={
          grupo ? (
            <p className="app-meta">
              Conversa de grupo ·{" "}
              <Link href={`/ferramentas/grupos?grupo=${grupo.id}`} className="underline" style={{ color: "var(--acento)" }}>
                {grupo.nome}
              </Link>{" "}
              · {contagemDeMembros(membrosDoGrupo(grupo).length)}
              {grupo.papelNaComunidade === "avisos" ? " · Grupo de avisos" : ""}
            </p>
          ) : (
            <p className="app-meta">Conversa de grupo · o Grupo não está mais na plataforma.</p>
          )
        }
        actions={
          <>
            <span className="flex items-center gap-1.5">
              <label className="app-meta shrink-0" htmlFor="atribuido-da-conversa">
                Atribuído
              </label>
              <span className="min-w-0" style={{ width: "var(--caixa-atribuido-w)" }}>
                <Select
                  id="atribuido-da-conversa"
                  size="sm"
                  value={conversa.atribuido?.id ?? ""}
                  onChange={assignTo}
                  disabled={inTrash || semEditar !== undefined}
                  disabledReason={inTrash ? NA_LIXEIRA : semEditar}
                  options={opcoesDoAtribuido}
                  larguraDaLista="var(--caixa-atribuido-lista-w)"
                />
              </span>
            </span>
            <AcoesDoCabecalho
              atalhos={[
                {
                  rotulo: "Dados do Grupo",
                  icone: PanelRight,
                  onClick: () => setShowingPanel((aberto) => !aberto),
                  pressionado: showingPanel,
                },
              ]}
              secundarias={[resolverOuReabrir]}
              destrutivas={[
                {
                  label: "Enviar à lixeira",
                  onSelect: () => setConfirmingTrash(true),
                  ...(conversa.situacao !== "resolvida" || inTrash
                    ? { disabledReason: inTrash ? "Já está na lixeira." : "Só uma Conversa resolvida pode ir para a lixeira." }
                    : semLixeira
                      ? { disabledReason: semLixeira }
                      : {}),
                },
              ]}
              rotuloDoMenu="Ações da Conversa"
              menuClassName="min-w-60"
            />
          </>
        }
      />

      <ConfirmDialog
        open={confirmingTrash}
        title="Enviar esta Conversa à lixeira?"
        description="As Mensagens continuam existindo e a Conversa pode ser restaurada enquanto estiver lá. A próxima Mensagem do grupo abre uma Conversa nova."
        confirmLabel="Enviar à lixeira"
        destructive
        onConfirm={() => {
          void agir(() => conversaParaLixeira(conversa.id), "Conversa enviada à lixeira.");
          setConfirmingTrash(false);
        }}
        onCancel={() => setConfirmingTrash(false)}
      />

      <div className="flex min-h-0 flex-1">
        <div key={conversa.id} className="aparecer flex min-h-0 min-w-0 flex-1 flex-col">
          {notice ? (
            <div className="shrink-0 px-4 pt-3">
              <Toast tone="success" onDismiss={() => setNotice(null)}>
                {notice}
              </Toast>
            </div>
          ) : null}
          {error ? (
            <div className="shrink-0 px-4 pt-3">
              <Toast tone="error" onDismiss={() => setError(null)}>
                {error}
              </Toast>
            </div>
          ) : null}
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            <ConversaDoGrupo
              grupoId={conversa.grupoId ?? ""}
              conversaId={conversa.id}
              report={report}
              dentroDaCaixa
              {...(inTrash
                ? { recusaPorFora: NA_LIXEIRA }
                : grupo && grupo.canalId !== conversa.canalId
                  ? { recusaPorFora: "O Grupo mudou de Canal: a Conversa dele agora é outra." }
                  : {})}
            />
          </div>
        </div>

        <aside hidden={!showingPanel} className="relative w-[22rem] shrink-0 overflow-y-auto p-3" style={{ borderLeft: "1px solid var(--linha)" }}>
          <div className="grid content-start gap-3">
            <RecordPanel title="Grupo" icon={<Icone de={Users} tamanho="sm" />}>
              {grupo ? (
                <p className="app-base" style={{ color: "var(--texto)" }}>
                  <Link href={`/ferramentas/grupos?grupo=${grupo.id}`} className="hover:underline">
                    {grupo.nome}
                  </Link>
                  <span className="app-meta block">{contagemDeMembros(membrosDoGrupo(grupo).length)}</span>
                </p>
              ) : (
                <EmptyState compact title="O Grupo não está mais na plataforma." />
              )}
            </RecordPanel>

            <RecordPanel title="Conversa" icon={<Icone de={MessageSquare} tamanho="sm" />}>
              <dl>
                {[
                  { rotulo: "Canal", valor: canal.nome },
                  { rotulo: "Fila", valor: queue?.name ?? "Sem Fila" },
                  ...(conversa.reaberturas > 0 ? [{ rotulo: "Reaberturas", valor: `${formatarNumero(conversa.reaberturas)}×` }] : []),
                ].map(({ rotulo, valor }) => (
                  <RecordRow key={rotulo} label={rotulo}>
                    {valor}
                  </RecordRow>
                ))}
              </dl>
              <p className="ajuda">Ser Atribuído não concede permissão de ver: o acesso vem do Papel e da Fila.</p>
            </RecordPanel>

            <RecordPanel title="Capacidades do Canal" icon={<Icone de={Radio} tamanho="sm" />}>
              <dl>
                <RecordRow label="Janela de resposta">
                  {capabilities.responseWindowHours === undefined ? "sem janela" : `${capabilities.responseWindowHours} h`}
                </RecordRow>
                <RecordRow label="Reações">{capabilities.reactions ? "sim" : "não"}</RecordRow>
                <RecordRow label="Grupos">{capabilities.groups ? "sim" : "não"}</RecordRow>
              </dl>
              <p className="ajuda">As capacidades são do tipo de Canal, não deste Canal nem desta Conversa.</p>
            </RecordPanel>
          </div>
        </aside>
      </div>
    </>
  );
}
