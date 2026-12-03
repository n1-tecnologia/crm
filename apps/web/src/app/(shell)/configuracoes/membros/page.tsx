"use client";

/**
 * T40 — Membros.
 *
 * A6.4 — a Member is never deleted: removal ends participation and preserves
 * historical authorship. B28 — removal IS a succession, so the dialog shows
 * everything that will be transferred and everything that will be released
 * BEFORE the act, and demands a successor who is active and not a Convidado.
 */

import Link from "next/link";
import { UserMinus } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { invalidarCrmDaSucessao, useSucessaoNoCrm } from "@/dados/crm/sucessao";
import { useData, useRun, useSession } from "@/dados/store";
import { useSucessaoNasTarefas } from "@/dados/tarefas/consultas-raras";
import { AVAILABILITY_LABEL } from "@/features/shell/format";
import { inviteMember, removeMember } from "@n1/dominio/operations";
import { useFormat } from "@/features/shell/use-format";
import {
  AcoesDoCabecalho,
  ActionMenu,
  Button,
  CabecalhoDePainel,
  concordar,
  ConfirmDialog,
  CorpoDeTela,
  EmptyState,
  Field,
  PageHeader,
  Painel,
  Section,
  Segmentos,
  Select,
  StateSeal,
  TextInput,
  Toast,
} from "@/features/shell/ui";
import { tetoDoPapel } from "@/features/configuracoes/nome-da-base";
import {
  TransferOwnershipDialog,
  useTransferOwnershipDialog,
} from "@/features/configuracoes/transfer-ownership-dialog";


/**
 * Contatos, Empresas e Negócios do CRM NÃO estão aqui: a prévia deles vem das
 * tabelas (`useSucessaoNoCrm`, 14-10), não do estado em memória. O que sobra da prévia
 * (`useSucessaoNasTarefas`, 18-18) são os donos de Agentes, Automações, Painéis, Coleções e Formulários.
 */
const TRANSFER_LABEL: Record<string, string> = {
  agent: "Agente",
  automation: "Automação",
  panel: "Painel",
  collection: "Coleção",
  form: "Formulário",
};

/** 12.5.1 — o filtro por estado da participação, guardado no endereço (`?estado=`). */
type FiltroDeEstado = "todos" | "pendente" | "ativo" | "suspenso" | "removido";
const FILTROS: readonly FiltroDeEstado[] = ["todos", "pendente", "ativo", "suspenso", "removido"];
const ROTULO_DO_FILTRO: Readonly<Record<FiltroDeEstado, string>> = {
  todos: "Todos",
  pendente: "Pendentes",
  ativo: "Ativos",
  suspenso: "Suspensos",
  removido: "Encerrados",
};

/** O estado no singular, para o vazio concordar (U-201), e o termo como o glossário o escreve: "Nenhum Membro pendente.". */
const VAZIO_DO_FILTRO: Readonly<Record<FiltroDeEstado, string>> = {
  todos: "Nenhum Membro.",
  pendente: "Nenhum Membro pendente.",
  ativo: "Nenhum Membro ativo.",
  suspenso: "Nenhum Membro suspenso.",
  removido: "Nenhuma participação encerrada.",
};

/** As Conversas não são liberadas: passam ao Sucessor e vêm das tabelas. Aqui, só o que o estado em memória ainda libera. */
const RELEASE_LABEL: Record<string, string> = {
  task: "Tarefa",
  checklistItem: "Item de Checklist",
};

/** O que a prévia da sucessão conta e que agora é lido nas tabelas do CRM. */
const TIPOS_DO_CRM_NAS_TABELAS = new Set(["contact", "company", "deal", "conversation"]);

export default function MembrosPage() {
  const state = useData((data) => data);
  const fmt = useFormat();
  const { memberId } = useSession();
  const run = useRun();
  const router = useRouter();
  const query = useSearchParams();
  /**
   * D04 — a sucessão vive no endereço (`?remover-membro=<membro>`): é o ato de
   * governança mais consequente do produto, e um recarregamento não pode
   * apagar o que já foi lido na prévia.
   */
  const removing = query.get("remover-membro");
  const setRemoving = (value: string | null) => {
    const next = new URLSearchParams(query.toString());
    if (value === null) next.delete("remover-membro");
    else next.set("remover-membro", value);
    router.replace(next.size > 0 ? `?${next}` : "?", { scroll: false });
  };
  const estadoNaUrl = query.get("estado");
  const filtro: FiltroDeEstado = FILTROS.includes(estadoNaUrl as FiltroDeEstado) ? (estadoNaUrl as FiltroDeEstado) : "todos";
  const setFiltro = (valor: FiltroDeEstado) => {
    const next = new URLSearchParams(query.toString());
    if (valor === "todos") next.delete("estado");
    else next.set("estado", valor);
    router.replace(next.size > 0 ? `?${next}` : "?", { scroll: false });
  };
  const [successorId, setSuccessorId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRoleId, setInviteRoleId] = useState("");
  const { transferring, openTransfer, closeTransfer } = useTransferOwnershipDialog();

  const acting = state.members.find((m) => m.id === memberId);
  const actingRole = state.roles.find((r) => r.id === acting?.roleId);
  const mayGovern = actingRole?.base === "administrador" || actingRole?.base === "proprietario";

  const active = state.members.filter((m) => m.state !== "removido");
  const removed = state.members.filter((m) => m.state === "removido");
  const naTabela = filtro === "todos" ? active : active.filter((m) => m.state === filtro);
  const quantosNoFiltro = (valor: FiltroDeEstado) =>
    valor === "todos" ? state.members.length : state.members.filter((m) => m.state === valor).length;
  const limit = state.workspace.limits.members;
  const atLimit = active.length >= limit;

  const target = removing ? state.members.find((m) => m.id === removing) : undefined;
  // 18-18 (D-18-07, T-18-55): a prévia vem do servidor (`GET /tarefas/sucessao`), porque as Tarefas do Membro não estão todas
  // na memória. O diálogo só abre com ela carregada: sem a prévia não se afirma o que passa ao Sucessor nem o que se libera.
  const { previa: previaDoServidor, erro: erroDaPrevia } = useSucessaoNasTarefas(target?.id);
  const preview = target ? (previaDoServidor ?? null) : null;
  // 14-16 (3.2.8): Contatos, Empresas, Negócios e Conversas (D-15-08: passam ao Sucessor) vêm das tabelas pela api; o resto, do estado.
  const sucessaoNoCrm = useSucessaoNoCrm(target?.id);
  const aTransferir = preview?.transfers.filter((item) => !TIPOS_DO_CRM_NAS_TABELAS.has(item.type)) ?? [];
  const aLiberar = preview?.releases.filter((item) => !TIPOS_DO_CRM_NAS_TABELAS.has(item.type)) ?? [];
  const noCrm = sucessaoNoCrm.data;
  const totalAPassar = aTransferir.length + (noCrm ? noCrm.contatos + noCrm.empresas + noCrm.negocios + noCrm.conversasPassadas : 0);
  const totalALiberar = aLiberar.length;
  /** Uma linha por tipo do CRM com algo a mover; sem a resposta da api, a linha diz o que falta em vez de mostrar zero. */
  const linhasDoCrm = (itens: ReadonlyArray<readonly [string, number | undefined]>) => {
    if (sucessaoNoCrm.error) {
      return (
        <li role="alert" style={{ color: "var(--erro)" }}>
          Não foi possível contar o CRM: {sucessaoNoCrm.error.message}
        </li>
      );
    }
    if (!noCrm) return <li>Contando o que está no CRM…</li>;
    return itens
      .filter(([, quantos]) => (quantos ?? 0) > 0)
      .map(([rotulo, quantos]) => (
        <li key={rotulo}>
          {rotulo}: {fmt.number(quantos ?? 0)}
        </li>
      ));
  };

  const eligibleSuccessors = state.members.filter((member) => {
    if (member.state !== "ativo") return false;
    if (member.id === removing) return false;
    const role = state.roles.find((r) => r.id === member.roleId);
    return role?.base !== "convidado";
  });

  const invitableRoles = state.roles.filter((role) => role.base !== "proprietario");
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail.trim());

  const confirmInvite = () => {
    const result = run((data, actingId) =>
      inviteMember(data, actingId, { email: inviteEmail, roleId: inviteRoleId || (invitableRoles[0]?.id ?? "") }),
    );
    if (result.ok) {
      setError(null);
      setNotice(
        `Convite feito para ${result.value.invitedIdentity?.value}. Se o e-mail ainda não tinha conta, a pessoa recebe um link para criar a senha; se já tinha, aceita no primeiro acesso.`,
      );
      setInviting(false);
      setInviteEmail("");
      setInviteRoleId("");
    } else {
      setNotice(null);
      setError(result.error);
    }
  };

  const confirmRemoval = () => {
    if (!target) return;
    const result = run((data, actingId) => removeMember(data, actingId, target.id, successorId));
    if (result.ok) {
      setError(null);
      setNotice(`Participação de ${target.displayName} encerrada; a autoria histórica permanece.`);
      setRemoving(null);
      setSuccessorId("");
      // O servidor passou os registros do CRM ao Sucessor: as listas em cache mostram o dono antigo até reler.
      void invalidarCrmDaSucessao();
    } else {
      setNotice(null);
      setError(result.error);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        path={
          <Link href="/configuracoes" className="hover:underline">
            Configurações
          </Link>
        }
        title="Membros"
        // U-218: quantos Membros e o limite do plano, ditos por extenso; os encerrados só quando há.
        meta={`${fmt.contagem(active.length, "Membro", "Membros")} · limite do plano: ${fmt.number(limit)}${
          removed.length > 0 ? ` · ${fmt.contagem(removed.length, "encerrado", "encerrados")}` : ""
        }`}
        actions={
          // U-201: Convidar é a ação da tela; transferir a propriedade, rara e sem volta, fica no fim do ⋯, em vermelho.
          <AcoesDoCabecalho
            primaria={{
              rotulo: "Convidar Membro",
              onClick: () => {
                setInviting(true);
                setError(null);
              },
              ...(!mayGovern || atLimit
                ? {
                    desligadoPor: !mayGovern
                      ? "Só um Administrador ou o Proprietário convida um Membro."
                      : `O limite de ${fmt.contagem(limit, "Membro", "Membros")} do Espaço de Trabalho foi atingido.`,
                  }
                : {}),
            }}
            destrutivas={[
              {
                label: "Transferir propriedade…",
                onSelect: openTransfer,
                ...(state.workspace.ownerMemberId !== memberId
                  ? { disabledReason: "Só o Proprietário do Espaço de Trabalho transfere a propriedade." }
                  : {}),
              },
            ]}
          />
        }
      />

      <TransferOwnershipDialog open={transferring} onClose={closeTransfer} onDone={setNotice} />

      <CorpoDeTela>
        {notice ? (
          <Toast tone="success" onDismiss={() => setNotice(null)}>
            {notice}
          </Toast>
        ) : null}
        {error ? (
          <Toast tone="error" onDismiss={() => setError(null)}>
            {error}
          </Toast>
        ) : null}

        {inviting ? (
          <Painel className="mb-6">
            <CabecalhoDePainel titulo="Convidar Membro" />
            <div className="p-4">
              <p className="app-base" style={{ color: "var(--texto-3)" }}>
                O convite é dirigido a um e-mail, e a pessoa recebe um link para criar a senha. Se o e-mail
                já tiver conta, nenhum e-mail sai: ela entra com a senha que já tem e aceita no primeiro
                acesso. O Membro entra como <em>pendente</em>, já conta para o limite do Espaço de Trabalho e
                só age depois de aceitar.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="E-mail">
                  {(id) => (
                    <TextInput
                      id={id}
                      type="email"
                      value={inviteEmail}
                      onChange={setInviteEmail}
                      placeholder="pessoa@empresa.com.br"
                    />
                  )}
                </Field>
                <Field
                  label="Papel"
                  hint="O Papel de Proprietário não se concede por convite: muda por transferência de propriedade."
                >
                  {(id) => (
                    <Select
                      id={id}
                      value={inviteRoleId || (invitableRoles[0]?.id ?? "")}
                      onChange={setInviteRoleId}
                      options={invitableRoles.map((role) => ({
                        value: role.id,
                        label: role.system ? `${role.name} (sistema)` : `${role.name} (${tetoDoPapel(role.base)})`,
                      }))}
                    />
                  )}
                </Field>
              </div>
              <div className="mt-3 flex gap-2">
                <Button
                  variant="primary"
                  onClick={confirmInvite}
                  disabled={!emailValid}
                  disabledReason="Informe um e-mail válido antes de enviar o convite."
                >
                  Enviar convite
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setInviting(false);
                    setInviteEmail("");
                  }}
                >
                  Cancelar
                </Button>
              </div>
            </div>
          </Painel>
        ) : null}
        {target && !preview ? (
          erroDaPrevia ? (
            <Toast tone="error" onDismiss={() => setRemoving(null)}>
              Não foi possível conferir o que passa ao Sucessor: {erroDaPrevia.message}
            </Toast>
          ) : (
            <p role="status" className="app-base mb-3 px-1" style={{ color: "var(--texto-3)" }}>
              Conferindo o que passa ao Sucessor…
            </p>
          )
        ) : null}
        {target && preview ? (
          <ConfirmDialog
            modo="confirmacao"
            open={target !== undefined && preview !== null}
            title={`Remover ${target?.displayName ?? "Membro"}`}
            description="O Membro não é apagado: a autoria de tudo o que ele fez continua registrada. O que ele possuía e as Conversas que ele atendia passam ao Sucessor; as Tarefas e os itens de Checklist que ele apenas executava ficam sem Responsável."
            confirmLabel="Remover Membro"
            destructive
            {...(successorId === ""
              ? { confirmDisabledReason: "Escolha o Sucessor antes de remover o Membro." }
              : {})}
            onConfirm={confirmRemoval}
            onCancel={() => {
              setRemoving(null);
              setSuccessorId("");
            }}
          >
            <div className="grid gap-3">
              <h2 className="app-md" style={{ color: "var(--texto)" }}>
                Encerrar a participação de {target.displayName}
              </h2>
              <p className="app-base" style={{ color: "var(--texto-3)" }}>
                O Membro não é apagado: a autoria de tudo o que ele fez continua registrada. O que ele
                possuía e as Conversas que ele atendia passam ao Sucessor; as Tarefas e os itens de
                Checklist que ele apenas executava ficam sem Responsável.
              </p>

              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="app-coluna">
                    Passa ao Sucessor ({fmt.number(totalAPassar)})
                  </p>
                  {noCrm && totalAPassar === 0 ? (
                    <p className="app-base mt-1" style={{ color: "var(--texto-3)" }}>Nada a transferir.</p>
                  ) : (
                    <ul className="app-base relative mt-1 max-h-40 space-y-0.5 overflow-y-auto" style={{ color: "var(--texto-3)" }}>
                      {linhasDoCrm([
                        ["Contatos", noCrm?.contatos],
                        ["Empresas", noCrm?.empresas],
                        ["Negócios", noCrm?.negocios],
                        ["Conversas", noCrm?.conversasPassadas],
                      ])}
                      {aTransferir.map((item) => (
                        <li key={`${item.type}-${item.id}`}>
                          {TRANSFER_LABEL[item.type] ?? item.type}: {item.name}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <p className="app-coluna">
                    Fica sem Responsável ({fmt.number(totalALiberar)})
                  </p>
                  {totalALiberar === 0 ? (
                    <p className="app-base mt-1" style={{ color: "var(--texto-3)" }}>Nada a liberar.</p>
                  ) : (
                    <ul className="app-base relative mt-1 max-h-40 space-y-0.5 overflow-y-auto" style={{ color: "var(--texto-3)" }}>
                      {aLiberar.map((item) => (
                        <li key={`${item.type}-${item.id}`}>
                          {RELEASE_LABEL[item.type] ?? item.type}: {item.name}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <ul className="app-base mt-3 space-y-0.5" style={{ color: "var(--texto-3)" }}>
                <li>
                  {`${fmt.contagem(preview.pendingApprovals, "Solicitação de Aprovação", "Solicitações de Aprovação")} ${concordar(preview.pendingApprovals, "passa", "passam")} ao Sucessor.`}
                </li>
                <li>
                  {`${fmt.contagem(preview.privateContainerGrants, "Concessão", "Concessões")} sobre ${concordar(
                    preview.privateContainerGrants,
                    "um Espaço, Pasta ou Lista privada",
                    "Espaços, Pastas ou Listas privadas",
                  )} ${concordar(preview.privateContainerGrants, "passa", "passam")} ao Sucessor.`}
                </li>
                {/* Sem número: o servidor não manda a Sessão de Chat de outro Membro (DO-CHT-09, D-01), então a contagem daqui seria zero. */}
                <li>As Sessões de Chat deste Membro deixam de ser acessíveis.</li>
              </ul>

              <div className="mt-3 max-w-sm">
                <Field label="Sucessor" hint="Precisa ser um Membro ativo e não pode ter Papel de base Convidado.">
                  {(id) => (
                    <Select
                      id={id}
                      value={successorId}
                      onChange={setSuccessorId}
                      placeholder="Escolher Sucessor"
                      options={eligibleSuccessors.map((member) => {
                        // Sem Papel achado, só o nome: antes a opção dizia "Fulano · undefined".
                        const papel = state.roles.find((r) => r.id === member.roleId)?.name;
                        return { value: member.id, label: papel ? `${member.displayName} · ${papel}` : member.displayName };
                      })}
                    />
                  )}
                </Field>
              </div>
            </div>
          </ConfirmDialog>
        ) : null}

        <Segmentos
          rotulo="Filtrar por estado"
          className="mb-3"
          opcoes={FILTROS.map((valor) => ({ valor, rotulo: `${ROTULO_DO_FILTRO[valor]} (${fmt.number(quantosNoFiltro(valor))})` }))}
          valor={filtro}
          aoTrocar={setFiltro}
        />

        {filtro !== "removido" ? (
        <Section title="Participações" count={naTabela.length}>
          {naTabela.length === 0 ? (
            <EmptyState title={VAZIO_DO_FILTRO[filtro]} />
          ) : (
          <table className="tabela">
            <thead>
              <tr>
                <th className="app-coluna">Membro</th>
                <th className="app-coluna">Papel</th>
                <th className="app-coluna">Estado</th>
                <th className="app-coluna">Disponibilidade</th>
                <th className="app-coluna">Entrou</th>
                <th className="app-coluna" />
              </tr>
            </thead>
            <tbody>
              {naTabela.map((member) => {
                const role = state.roles.find((r) => r.id === member.roleId);
                const isOwner = state.workspace.ownerMemberId === member.id;
                return (
                  <tr key={member.id}>
                    <td>
                      <Link
                        href={`/configuracoes/membros/${member.id}`}
                        className="app-md hover:underline"
                        style={{ color: "var(--texto)" }}
                      >
                        {member.displayName}
                      </Link>
                      {member.invitedIdentity ? (
                        <span className="app-meta block">
                          {member.invitedIdentity.value}
                        </span>
                      ) : null}
                    </td>
                    <td>
                      {/* A célula vazia não escreve travessão (U-064): nada à vista, e a frase para o leitor de tela. */}
                      {role?.name ?? <span className="sr-only">Sem Papel</span>}
                      {isOwner ? <span className="app-meta block">Proprietário</span> : null}
                    </td>
                    <td>
                      <StateSeal state={member.state} genero="masculino" />
                      {member.state === "ativo" ? (
                        <span className="app-meta">ativo</span>
                      ) : null}
                    </td>
                    <td>
                      {AVAILABILITY_LABEL[member.availability.value] ?? member.availability.value}
                    </td>
                    <td>
                      {member.joinedAt ? (
                        <span className="app-meta app-numero">{fmt.instant(member.joinedAt)}</span>
                      ) : (
                        <span className="sr-only">Ainda não entrou</span>
                      )}
                    </td>
                    <td className="text-right">
                      {/* Terceira passada · P3-6 (U-201, decisão do plano, para o dono vetar): o encerramento sai da vista e
                          mora no ⋯ da linha, "Ações de {nome}", em vermelho, no padrão de Papéis, Equipes, Lixeira e
                          Acessos. O WP6b o tinha deixado como ícone à vista em toda linha. O nome do ⋯ diz de quem é
                          (U-185); desligado, o item diz por quê. O diálogo de sucessão e o ?remover-membro= não mudam. */}
                      <ActionMenu
                        label={`Ações de ${member.displayName}`}
                        items={[
                          {
                            label: "Encerrar a participação…",
                            icone: UserMinus,
                            destructive: true,
                            onSelect: () => {
                              setRemoving(member.id);
                              setSuccessorId("");
                              setError(null);
                            },
                            ...(!mayGovern || isOwner || member.id === memberId
                              ? {
                                  disabledReason: isOwner
                                    ? "Transfira a propriedade do Espaço de Trabalho antes de encerrar esta participação: use “Transferir propriedade” no menu do cabeçalho."
                                    : member.id === memberId
                                      ? "Você não encerra a própria participação por aqui."
                                      : "Só um Administrador ou o Proprietário encerra uma participação.",
                                }
                              : {}),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          )}
        </Section>
        ) : null}

        {/* Na aba Todos, a seção só aparece quando há o que mostrar (U-201): vazia, repetia a aba Encerrados. */}
        {(filtro === "todos" && removed.length > 0) || filtro === "removido" ? (
        <Section title="Participações encerradas" count={removed.length}>
          {removed.length === 0 ? (
            <EmptyState title={VAZIO_DO_FILTRO.removido} />
          ) : (
            <ul className="pilha-solta">
              {removed.map((member) => {
                const successor = state.members.find((m) => m.id === member.successorId);
                return (
                  <li key={member.id}>
                    <Link href={`/configuracoes/membros/${member.id}`} className="item-solto" data-atenuado="true">
                      <span className="app-base min-w-0 flex-1 truncate" style={{ color: "var(--texto)" }}>
                        {member.displayName}
                      </span>
                      <span className="app-meta app-numero shrink-0">
                        {member.removedAt ? fmt.instant(member.removedAt) : ""}
                        {successor ? ` · sucedido por ${successor.displayName}` : ""}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="app-meta mt-2 px-1">
            A autoria histórica permanece: quem foi removido continua aparecendo em todo Registro de
            Atividade que criou.
          </p>
        </Section>
        ) : null}
      </CorpoDeTela>
    </div>
  );
}
