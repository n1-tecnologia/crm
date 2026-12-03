"use client";

/**
 * T03 — Minha Conta.
 *
 * A1.4 — Usuário and Membro are different things. This screen shows the Membro
 * da sessão; a senha da conta (o Usuário que autentica) se troca aqui mesmo, em
 * `TrocaDeSenha`.
 *
 * B86 — the Memória do Usuário is internal to the Member: it never retains
 * third-party data, and disabling it stops new items without erasing history.
 *
 * WP2 — saiu o que era do protótipo: o botão "Trocar de Membro" (um link para
 * `/entrar`, que com login de verdade não troca nada) e a frase "a identidade
 * que autentica não faz parte deste protótipo". O selo do Proprietário não
 * repete o do Papel quando os dois dizem a mesma coisa.
 */

import Link from "next/link";
import { useData, useSession } from "@/dados/store";
import { tetoDoPapel } from "@/features/configuracoes/nome-da-base";
import { rotuloDoFuso, rotuloDoIdioma } from "@/features/crm/idiomas-e-fusos";
import { AVAILABILITY_LABEL } from "@/features/shell/format";
import { useFormat } from "@/features/shell/use-format";
import { TrocaDeSenha } from "@/features/conta/troca-de-senha";
import {
  BotaoLink,
  CabecalhoDePainel,
  CorpoDeTela,
  EmptyState,
  PageHeader,
  Painel,
  Pilula,
  RecordPanel,
  RecordRow,
  StateSeal,
  TextoTruncado,
} from "@/features/shell/ui";

const AVAILABILITY_ORIGIN_LABEL: Record<string, string> = {
  membro: "definida pelo Membro",
  automacao: "definida por Automação",
  horarioDeAtendimento: "definida pelo horário de atendimento",
};

/** O rótulo do Proprietário do Espaço de Trabalho, o mesmo do Papel de sistema dele. */
const PROPRIETARIO = "Proprietário do Espaço de Trabalho";

/** Dois rótulos que dizem a mesma coisa, sem olhar maiúsculas, acentos nem espaços nas pontas. */
function mesmoRotulo(a: string, b: string): boolean {
  const normal = (texto: string) => texto.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
  return normal(a) === normal(b);
}

export default function MinhaContaPage() {
  const state = useData((data) => data);
  const fmt = useFormat();
  const { memberId } = useSession();
  const member = state.members.find((m) => m.id === memberId);

  if (!member) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader title="Membro não encontrado" />
        <CorpoDeTela>
          <EmptyState
            title="Sua conta não está ligada a um Membro deste Espaço de Trabalho."
            hint="Peça a quem administra o Espaço de Trabalho para conferir o seu convite."
            action={<BotaoLink href="/" size="sm">Voltar ao Início</BotaoLink>}
          />
        </CorpoDeTela>
      </div>
    );
  }

  const role = state.roles.find((r) => r.id === member.roleId);
  const teams = state.teams.filter((team) => team.memberIds.includes(member.id));
  const queues = state.queues.filter(
    (queue) =>
      queue.eligibleMemberIds.includes(member.id) ||
      queue.eligibleTeamIds.some((teamId) => teams.some((team) => team.id === teamId)),
  );
  const activeItems = member.userMemory.items.filter((item) => item.state === "ativo");
  const isOwner = state.workspace.ownerMemberId === member.id;
  const rotuloDoPapel = role?.name ?? "Papel não encontrado";
  // O Proprietário com o Papel de sistema de mesmo nome via o mesmo selo duas vezes seguidas.
  const seloDeProprietario = isOwner && !mesmoRotulo(rotuloDoPapel, PROPRIETARIO);

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={member.displayName}
        seal={<StateSeal state={member.state} genero="masculino" />}
        details={
          <>
            <Pilula tom={isOwner && !seloDeProprietario ? "acento" : "neutro"}>{rotuloDoPapel}</Pilula>
            {seloDeProprietario ? <Pilula tom="acento">{PROPRIETARIO}</Pilula> : null}
            <Pilula tom="neutro">
              {AVAILABILITY_LABEL[member.availability.value] ?? member.availability.value}
            </Pilula>
          </>
        }
      />

      <CorpoDeTela>
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="grid min-w-0 content-start gap-3">
            <Painel>
              {/* Fechamento · Frente D5 (U-064): o termo do glossário, "Memória do Usuário" (era "de Usuário"). */}
              <CabecalhoDePainel titulo="Memória do Usuário" contagem={activeItems.length} />
              <div className="p-3">
                <p className="app-sm mb-2 text-[var(--texto-3)]">
                  {member.userMemory.enabled
                    ? "Ativa: o que você conta ao Chat pode virar um item aqui. Nada de terceiros é guardado."
                    : "Desativada: nenhum item novo é criado. Os existentes continuam registrados."}
                </p>
                {member.userMemory.items.length === 0 ? (
                  <EmptyState
                    compact
                    title="Nenhum Item de Memória."
                    hint="Um item nasce de uma Sessão de Chat ou de algo que você registra diretamente."
                  />
                ) : (
                  <ul className="pilha-solta">
                    {member.userMemory.items.map((item) => (
                      <li
                        key={item.id}
                        className="item-solto"
                        data-bloco="true"
                        data-estatico="true"
                        data-atenuado={item.state === "ativo" ? undefined : "true"}
                      >
                        <p
                          className={`app-base ${item.state === "ativo" ? "text-[var(--texto)]" : "text-[var(--texto-3)] line-through"}`}
                        >
                          {item.content}
                        </p>
                        <p className="app-sm mt-0.5 text-[var(--texto-3)]">
                          {item.origin.kind === "sessao" ? "de uma Sessão de Chat" : "registrado por você"} ·{" "}
                          {fmt.instant(item.createdAt)}
                          {item.state === "desativado" ? " · desativado" : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Painel>

            <TrocaDeSenha />

            <Painel>
              <CabecalhoDePainel titulo="Equipes" contagem={teams.length} />
              <div className="p-3">
                {teams.length === 0 ? (
                  <EmptyState
                    compact
                    title="Você não está em nenhuma Equipe."
                    hint="A Equipe agrupa Membros para conceder permissão de uma vez; não substitui o Papel."
                  />
                ) : (
                  <ul className="pilha-solta">
                    {teams.map((team) => (
                      <li key={team.id}>
                        <Link href="/configuracoes/equipes" className="item-solto">
                          <TextoTruncado className="app-base min-w-0 flex-1 text-[var(--texto)]">{team.name}</TextoTruncado>
                          <span className="app-sm app-numero shrink-0 text-[var(--texto-3)]">{fmt.contagem(team.memberIds.length, "Membro", "Membros")}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Painel>

            <Painel>
              <CabecalhoDePainel titulo="Filas em que você é elegível" contagem={queues.length} />
              <div className="p-3">
                {queues.length === 0 ? (
                  <EmptyState
                    compact
                    title="Você não é elegível em nenhuma Fila."
                    hint="Ser elegível numa Fila deixa ver as Conversas que passam por ela, e nada além."
                  />
                ) : (
                  <ul className="pilha-solta">
                    {queues.map((queue) => (
                      <li key={queue.id}>
                        <Link href={`/crm/caixa-de-entrada/configuracoes/filas/${queue.id}`} className="item-solto">
                          <TextoTruncado className="app-base min-w-0 flex-1 text-[var(--texto)]">{queue.name}</TextoTruncado>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Painel>
          </div>

          <aside className="grid min-w-0 content-start gap-3">
            <RecordPanel title="Participação">
              <dl>
                {/* WP2: o vazio é dito em palavras, não com o travessão. */}
                <RecordRow label="Papel">{role?.name ?? "não informado"}</RecordRow>
                <RecordRow label="Papel de sistema">
                  {/* Fechamento · Frente D5 (U-064): o teto pelo nome do Papel de sistema ("teto Membro"), o mesmo par de Papéis,
                      Membros e dos diálogos (`nome-da-base.ts`), e não pela chave crua ("teto membro"). */}
                  {role ? (role.system ? "sim, não pode ser editado" : `não · ${tetoDoPapel(role.base)}`) : "não informado"}
                </RecordRow>
                <RecordRow label="Entrou em">{member.joinedAt ? fmt.instant(member.joinedAt) : "não informado"}</RecordRow>
                <RecordRow label="Convidado por">
                  {/* Sem quem convidou (o Proprietário que criou o Espaço), "não informado"; com um id que o estado não
                      conhece, a frase única do id que não se resolve (Frente D, portão). */}
                  {member.invitedBy
                    ? (state.members.find((m) => m.id === member.invitedBy)?.displayName ?? "Membro não encontrado")
                    : "não informado"}
                </RecordRow>
                <RecordRow label="Disponibilidade">
                  {AVAILABILITY_LABEL[member.availability.value] ?? member.availability.value}
                  <span className="app-meta block">
                    {AVAILABILITY_ORIGIN_LABEL[member.availability.origin] ?? member.availability.origin}
                  </span>
                </RecordRow>
              </dl>
            </RecordPanel>

            <RecordPanel title="Espaço de Trabalho">
              <dl>
                <RecordRow label="Nome">{state.workspace.name}</RecordRow>
                {/* Fechamento · Frente D5 (U-064, revisão): o fuso e o idioma em palavras, como a ficha do Contato diz o mesmo
                    dado ("Brasília (UTC-3)", "Português (Brasil)"), e não o código ("America/Sao_Paulo", "pt-BR"). A moeda
                    fica na sigla. */}
                <RecordRow label="Fuso horário">{rotuloDoFuso(state.workspace.locale.timezone)}</RecordRow>
                <RecordRow label="Moeda">{state.workspace.locale.currency}</RecordRow>
                <RecordRow label="Idioma">{rotuloDoIdioma(state.workspace.locale.language)}</RecordRow>
              </dl>
            </RecordPanel>
          </aside>
        </div>
      </CorpoDeTela>
    </div>
  );
}
