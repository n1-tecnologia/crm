"use client";

/**
 * 12.4.4 — quem tem acesso a um Espaço, Pasta ou Lista: as Concessões deste
 * contêiner, revogar uma, e conceder acesso a um Membro, a uma Equipe ou a um
 * Papel. Aberto pelo botão "Acessos" do cabeçalho das três páginas.
 *
 * Quem decide é o domínio (`concederAcesso`, `revogarAcesso`): só quem
 * administra o contêiner concede ou revoga, e a última concessão `administrar`
 * de um contêiner privado não se revoga. A tela mostra o motivo no botão
 * desligado, nunca decide sozinha.
 *
 * WP4 (escritor-A-38, trabalho-32): o diálogo diz QUEM vê hoje (os Membros que
 * alcançam o contêiner, pelo Papel, pela herança ou por acesso direto) antes de
 * oferecer dar acesso, e fala sem "Concessão" nem "contêiner". A pergunta é a
 * mesma do domínio (`memberReachesContainer`): a tela não deriva acesso à mão.
 */

import { useRef, useState } from "react";
import type { Grant } from "@n1/dominio";
import { containerAdminRefusal, containerPath, memberReachesContainer, type PathNode } from "@n1/dominio/derive";
import { ACOES_DE_ACESSO, type AcaoDeAcesso, type SujeitoDeAcesso } from "@n1/dominio/operations/acessos";
import { concederAcesso, revogarAcesso } from "@n1/dominio/operations";
import { useData, useRun, useSession } from "@/dados/store";
import { ActionMenu, Button, ConfirmDialog, EmptyState, Field, Pilula, Segmentos, Select, SidePanel, TextoTruncado, Toast } from "@/features/shell/ui";
import type { DataState } from "@n1/dominio/state";
import { useFormat } from "@/features/shell/use-format";

const ROTULO_DO_TIPO: Readonly<Record<PathNode["type"], string>> = { space: "Espaço", folder: "Pasta", list: "Lista" };
const NESTE: Readonly<Record<PathNode["type"], string>> = { space: "neste Espaço", folder: "nesta Pasta", list: "nesta Lista" };
const ESTE: Readonly<Record<PathNode["type"], string>> = { space: "este Espaço", folder: "esta Pasta", list: "esta Lista" };
const ROTULO_DO_SUJEITO: Readonly<Record<SujeitoDeAcesso, string>> = { member: "Membro", team: "Equipe", role: "Papel" };
const ROTULO_DA_ACAO: Readonly<Record<string, string>> = {
  ver: "Ver",
  comentar: "Comentar",
  editar: "Editar",
  administrar: "Administrar",
  criar: "Criar",
  excluir: "Excluir",
  executar: "Executar",
};

/**
 * "Equipe Suporte", "Papel Vendas": o tipo antes do nome, para não confundir um com o outro. Segunda passada · G5
 * (U-213): quando o nome já começa pelo tipo ("Agente de lançamento"), o tipo não se repete ("Agente Agente de
 * lançamento").
 */
function comOTipo(tipo: string, nome: string | undefined): string {
  const limpo = (nome ?? "").trim();
  if (limpo === "") return tipo;
  // A palavra inteira: "Papelaria" não começa pelo tipo "Papel".
  const comecaPeloTipo =
    limpo.slice(0, tipo.length).toLocaleLowerCase("pt-BR") === tipo.toLocaleLowerCase("pt-BR") && /^(\s|$)/.test(limpo.slice(tipo.length));
  return comecaPeloTipo ? limpo : `${tipo} ${limpo}`;
}

function nomeDoSujeito(state: DataState, grant: Pick<Grant, "subjectKind" | "subjectId">): string {
  switch (grant.subjectKind) {
    case "member":
      return state.members.find((m) => m.id === grant.subjectId)?.displayName ?? "Membro";
    case "team":
      return comOTipo("Equipe", state.teams.find((t) => t.id === grant.subjectId)?.name);
    case "role":
      return comOTipo("Papel", state.roles.find((r) => r.id === grant.subjectId)?.name);
    case "agent":
      return comOTipo("Agente", state.agents.find((a) => a.id === grant.subjectId)?.name);
    case "automation":
      return comOTipo("Automação", state.automations.find((a) => a.id === grant.subjectId)?.name);
  }
}

export function AcessosDoConteinerDialog({
  open,
  type,
  id,
  onClose,
}: {
  readonly open: boolean;
  readonly type: PathNode["type"];
  readonly id: string;
  readonly onClose: () => void;
}) {
  const state = useData((data) => data);
  const run = useRun();
  const { memberId } = useSession();
  const fmt = useFormat();
  const [sujeito, setSujeito] = useState<SujeitoDeAcesso>("member");
  const [quem, setQuem] = useState("");
  const [acao, setAcao] = useState<AcaoDeAcesso>("ver");
  const [aviso, setAviso] = useState<{ readonly tom: "success" | "error"; readonly frase: string } | null>(null);
  // Segunda passada · G5 (U-213): o acesso que o ⋯ da linha pediu para revogar, à espera da confirmação.
  const [revogando, setRevogando] = useState<Grant | null>(null);
  // Revogado, a linha some com o ⋯ que abriu a confirmação: o foco vai ao ⋯ que sobrou ou ao começo de "Dar acesso".
  const listaDeAcessos = useRef<HTMLUListElement>(null);
  const darAcesso = useRef<HTMLElement>(null);

  const conteiner = containerPath(state, type, id).at(-1);
  const recusa = memberId ? containerAdminRefusal(state, memberId, type, id) : "Sem sessão.";
  const concessoes = state.grants.filter((g) => g.resourceId === id && g.resourceType === type);
  const papelDe = (roleId: string) => state.roles.find((r) => r.id === roleId)?.name;
  // Quem vê hoje: a mesma pergunta que toda tela faz antes de desenhar (memberReachesContainer).
  const quemVe = state.members
    .filter((m) => m.state === "ativo" && memberReachesContainer(state, m.id, type, id))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, "pt-BR"));
  const temAcessoDireto = (membroId: string) => concessoes.some((g) => g.subjectKind === "member" && g.subjectId === membroId);
  /*
   * Terceira passada · P3-6 (U-031, decisão do plano, para o dono vetar): na escolha do Membro, quem já vê (os mesmos do
   * "Quem vê" acima, pela `memberReachesContainer`) ganha "já vê" no detalhe e vai para o fim da lista. Ninguém some:
   * no privado, o Proprietário e os Administradores sem acesso direto NÃO veem e aparecem sem "já vê"; fora dele, o
   * acesso direto dado aqui é o que sobrevive se o nível virar privado. O Membro de serviço segue sem marca: o domínio
   * ainda não o distingue.
   *
   * Revisão do P3-6: a pessoa da sessão também fica, no fim, com "você · já vê". Quem pode conceder sempre já vê
   * (`containerAdminRefusal` exige alcançar o contêiner), e dar a si mesma o acesso direto ANTES de tornar o nível
   * privado é o jeito direto de continuar nele: o privado corta o Papel (`memberReachesContainer`) e `updateContainer`
   * não concede nada a quem o fecha. Tirá-la da lista deixava o Proprietário e o Administrador só com os desvios que
   * abrem o nível para mais gente (dar o acesso à Equipe ou ao Papel deles).
   */
  const jaVe = new Set(quemVe.map((m) => m.id));

  const opcoes =
    sujeito === "member"
      ? state.members
          .filter((m) => m.state !== "removido")
          // Estável: dentro de cada grupo, a ordem de sempre.
          .sort((a, b) => Number(jaVe.has(a.id)) - Number(jaVe.has(b.id)))
          .map((m) => {
            const papel = papelDe(m.roleId);
            // O Papel ao lado do nome: dois Membros de nome parecido (ou só o e-mail) se distinguem.
            const detalhe = [papel, m.id === memberId ? "você" : undefined, jaVe.has(m.id) ? "já vê" : undefined].filter(Boolean).join(" · ");
            return { value: m.id, label: m.displayName, ...(detalhe ? { detail: detalhe } : {}) };
          })
      : sujeito === "team"
        ? state.teams.map((t) => ({ value: t.id, label: t.name }))
        : state.roles.map((r) => ({ value: r.id, label: r.name }));

  const conceder = () => {
    const r = run((data, me) => concederAcesso(data, me, { subjectKind: sujeito, subjectId: quem, action: acao, resourceType: type, resourceId: id }));
    if (r.ok) {
      setAviso({ tom: "success", frase: `${nomeDoSujeito(state, { subjectKind: sujeito, subjectId: quem })} pode ${ROTULO_DA_ACAO[acao]?.toLowerCase()} aqui.` });
      setQuem("");
    } else setAviso({ tom: "error", frase: r.error });
  };

  const revogar = (grant: Grant) => {
    const r = run((data, me) => revogarAcesso(data, me, grant.id));
    setAviso(r.ok ? { tom: "success", frase: `Acesso de ${nomeDoSujeito(state, grant)} revogado.` } : { tom: "error", frase: r.error });
  };

  return (
    <SidePanel open={open} onClose={onClose} title={`Acessos · ${ROTULO_DO_TIPO[type]} ${conteiner?.name ?? ""}`.trim()}>
      <div className="grid gap-5">
        {aviso ? (
          <Toast tone={aviso.tom} onDismiss={() => setAviso(null)}>
            {aviso.frase}
          </Toast>
        ) : null}

        <section>
          <h3 className="rotulo">
            Quem vê {ESTE[type]} · {fmt.number(quemVe.length)}
          </h3>
          {quemVe.length === 0 ? (
            <p className="app-meta mt-2">Nenhum Membro ativo vê {ESTE[type]} agora.</p>
          ) : (
            <ul className="pilha-solta mt-2" aria-label={`Quem vê ${ESTE[type]}`}>
              {quemVe.map((membro) => (
                <li key={membro.id} className="item-solto" data-estatico="true">
                  <span className="app-base min-w-0 flex-1 truncate" title={membro.displayName} style={{ color: "var(--texto)" }}>
                    {membro.displayName}
                  </span>
                  {temAcessoDireto(membro.id) ? <Pilula tom="acento">acesso direto</Pilula> : null}
                  <span className="app-meta shrink-0">{papelDe(membro.roleId) ?? "Sem Papel"}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3 className="rotulo">Acessos dados {NESTE[type]}</h3>
          {concessoes.length === 0 ? (
            <EmptyState compact title="Ninguém recebeu acesso direto aqui." hint="Quem vê, vê pelo Papel ou por um acesso dado num nível de cima." />
          ) : (
            <ul ref={listaDeAcessos} className="pilha-solta mt-2">
              {concessoes.map((grant) => {
                const nome = nomeDoSujeito(state, grant);
                return (
                  <li key={grant.id} className="item-solto" data-estatico="true">
                    {/* O nome que corta leva o texto inteiro no title (o "Quem vê" acima já tinha). */}
                    <TextoTruncado className="app-base min-w-0 flex-1" style={{ color: "var(--texto)" }}>
                      {nome}
                    </TextoTruncado>
                    <span className="app-meta shrink-0">{ROTULO_DA_ACAO[grant.action] ?? grant.action}</span>
                    {/* U-213: "Revogar" ficava à vista em toda linha, sem a cor de destrutivo. Mora no ⋯ da linha, em
                        vermelho, e confirma antes (tirar o acesso de alguém não se vê na hora). */}
                    <ActionMenu
                      label={`Ações do acesso de ${nome}`}
                      items={[{ label: "Revogar acesso…", destructive: true, onSelect: () => setRevogando(grant), ...(recusa ? { disabledReason: recusa } : {}) }]}
                    />
                  </li>
                );
              })}
            </ul>
          )}
          <p className="app-meta mt-2">Um acesso dado aqui vale também para tudo o que está dentro.</p>
        </section>

        <section ref={darAcesso} className="grid gap-3">
          <h3 className="rotulo">Dar acesso</h3>
          <Segmentos
            rotulo="Conceder a"
            opcoes={(["member", "team", "role"] as const).map((valor) => ({ valor, rotulo: ROTULO_DO_SUJEITO[valor] }))}
            valor={sujeito}
            aoTrocar={(valor) => {
              setSujeito(valor);
              setQuem("");
            }}
          />
          <Field label={ROTULO_DO_SUJEITO[sujeito]}>
            {(campo) => (
              <Select
                id={campo}
                value={quem}
                onChange={setQuem}
                options={opcoes}
                searchable
                placeholder={`Escolher ${ROTULO_DO_SUJEITO[sujeito]}`}
                disabled={Boolean(recusa)}
                {...(recusa ? { disabledReason: recusa } : {})}
              />
            )}
          </Field>
          <Field label="Pode">
            {(campo) => (
              <Select
                id={campo}
                value={acao}
                onChange={(valor) => setAcao(valor as AcaoDeAcesso)}
                options={ACOES_DE_ACESSO.map((a) => ({ value: a, label: ROTULO_DA_ACAO[a] ?? a }))}
                disabled={Boolean(recusa)}
                {...(recusa ? { disabledReason: recusa } : {})}
              />
            )}
          </Field>
          <div>
            <Button
              variant="primary"
              onClick={conceder}
              disabled={Boolean(recusa) || !quem}
              disabledReason={recusa ?? `Escolha ${sujeito === "team" ? "a Equipe" : sujeito === "role" ? "o Papel" : "o Membro"}.`}
            >
              Conceder
            </Button>
          </div>
        </section>
      </div>

      {revogando ? (
        <ConfirmDialog
          open
          title={`Revogar o acesso de ${nomeDoSujeito(state, revogando)}?`}
          description={`${nomeDoSujeito(state, revogando)} deixa de poder ${(ROTULO_DA_ACAO[revogando.action] ?? revogando.action).toLocaleLowerCase("pt-BR")} ${NESTE[type]} por este acesso. Quem vê pelo Papel ou por um acesso dado num nível de cima continua vendo.`}
          confirmLabel="Revogar"
          destructive
          onConfirm={() => {
            const grant = revogando;
            setRevogando(null);
            revogar(grant);
            // Depois de a confirmação devolver o foco (ao ⋯ que já não existe).
            setTimeout(() => {
              const destino =
                listaDeAcessos.current?.querySelector<HTMLElement>('button[aria-haspopup="menu"]') ?? darAcesso.current?.querySelector<HTMLElement>("button");
              destino?.focus();
            }, 0);
          }}
          onCancel={() => setRevogando(null)}
        />
      ) : null}
    </SidePanel>
  );
}
