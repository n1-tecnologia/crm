"use client";

/**
 * T43 — Papéis.
 *
 * A9.4 — four system roles, immutable. B30 — a custom role declares one of them
 * as its base, and that base is a CEILING: the custom role never grants more
 * than it. The screen shows the ceiling next to every permission so the reading
 * is not "what I picked" but "what I am allowed to pick".
 *
 * 12.4.4 — Papéis personalizados se criam e editam aqui: nome, base e os seis
 * módulos (decisões 12.1.3 A e 12.1.4 B). A lista de permissões por ação não
 * é oferecida; a que já existe aparece só para leitura.
 *
 * Pente fino de 2026-11-24 (U-182, U-185, U-222): os módulos aparecem pelo que
 * FALTA ("Todos os módulos", ou "Sem: IA, Financeiro"), com o aviso de que ainda
 * não restringem o acesso dito uma vez, no topo; "imutável" é dito uma vez, na
 * seção dos Papéis de sistema; a tabela de permissões fala português; Editar e
 * Excluir de um Papel personalizado moram no ⋯ dele, com o nome do Papel; e o
 * Papel recém-criado rola à vista e acende.
 */

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Role } from "@n1/dominio";
import { MODULOS, ROTULO_DO_MODULO, modulosDoPapel } from "@n1/dominio/derive-modulos";
import { useData, useSession } from "@/dados/store";
import { DeleteRoleDialog, useDeleteRoleDialog } from "@/features/configuracoes/delete-role-dialog";
import { tetoDoPapel } from "@/features/configuracoes/nome-da-base";
import { PapelDialog } from "@/features/configuracoes/papel-dialog";
import { RESOURCE_TYPE_LABEL } from "@/features/shell/format";
import { useRecente } from "@/features/shell/recente";
import { useFormat } from "@/features/shell/use-format";
import { ActionMenu, Button, CorpoDeTela, EmptyState, PageHeader, Painel, Pilula, Section, Toast } from "@/features/shell/ui";

const ACTION_LABEL: Record<string, string> = {
  ver: "ver",
  comentar: "comentar",
  criar: "criar",
  editar: "editar",
  excluir: "excluir",
  administrar: "administrar",
  executar: "executar",
};

/** O alcance em palavras (U-182): "subárvore" e "próprios" eram vocabulário de quem escreveu a regra. */
const SCOPE_LABEL: Record<string, string> = {
  registro: "só o registro",
  subarvore: "o registro e tudo dentro dele",
  proprios: "só os seus",
};

const BASE_DESCRIPTION: Record<string, string> = {
  proprietario:
    "Um por Espaço de Trabalho, derivado de quem detém o Papel. Muda apenas por transferência de propriedade.",
  administrador: "Governa o Espaço de Trabalho: Membros, Papéis, Integrações e a lixeira.",
  membro: "Trabalha no que lhe é dado ver, cria dentro do que lhe é permitido.",
  convidado: "Acesso restrito ao que foi compartilhado com ele; não pode ser Proprietário de nada.",
};

const NAO_GOVERNA_EDITAR = "Só um Administrador ou o Proprietário edita um Papel.";
const NAO_GOVERNA_EXCLUIR = "Só um Administrador ou o Proprietário exclui um Papel.";

/** Os módulos pelo que falta: os seis viram "Todos os módulos", e os selos repetidos somem (U-182). */
function ModulosDoPapel({ role }: { readonly role: Role }) {
  const liberados = modulosDoPapel(role);
  const faltam = MODULOS.filter((m) => !liberados.includes(m));
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-1">
      <span className="app-meta">Módulos:</span>
      {faltam.length === 0 ? (
        <Pilula tom="neutro">Todos os módulos</Pilula>
      ) : liberados.length === 0 ? (
        <Pilula tom="neutro">Nenhum módulo</Pilula>
      ) : (
        <>
          <span className="app-meta">todos, menos</span>
          {faltam.map((modulo) => (
            <Pilula key={modulo} tom="neutro" contorno>
              {ROTULO_DO_MODULO[modulo]}
            </Pilula>
          ))}
        </>
      )}
    </div>
  );
}

export default function PapeisPage() {
  const state = useData((data) => data);
  const fmt = useFormat();
  const { deletingRoleId, openDeleteRole, closeDeleteRole } = useDeleteRoleDialog();
  const [notice, setNotice] = useState<string | null>(null);
  /** O Papel em edição; `"novo"` abre o diálogo vazio. `aberturas` remonta o diálogo a cada abertura. */
  const [emEdicao, setEmEdicao] = useState<Role | "novo" | null>(null);
  const [aberturas, setAberturas] = useState(0);
  const recente = useRecente();
  const abrir = (alvo: Role | "novo") => {
    setAberturas((n) => n + 1);
    setEmEdicao(alvo);
  };
  const { memberId } = useSession();
  const actingRole = state.roles.find((r) => r.id === state.members.find((m) => m.id === memberId)?.roleId);
  const mayGovern = (actingRole?.base === "administrador" || actingRole?.base === "proprietario") && state.members.find((m) => m.id === memberId)?.state === "ativo";
  const system = state.roles.filter((role) => role.system);
  const custom = state.roles.filter((role) => !role.system);

  // O Papel que acabou de nascer (ou mudar) rola à vista: ele nasce no fim da página (U-182).
  useEffect(() => {
    if (!recente) return;
    document.getElementById(`papel-${recente}`)?.scrollIntoView({ block: "nearest" });
  }, [recente]);

  const holdersOf = (roleId: string): number =>
    state.members.filter((member) => member.roleId === roleId && member.state !== "removido").length;

  const renderRole = (role: (typeof state.roles)[number]) => {
    const titulares = holdersOf(role.id);
    return (
      <li key={role.id} id={`papel-${role.id}`}>
        <Painel data-recente={role.id === recente ? "true" : undefined}>
          {/* O cabeçalho do painel é composto à mão porque carrega o selo do teto
              ao lado do nome — o CabecalhoDePainel só aceita título em texto. */}
          <div
            className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
            style={{ borderBottom: "1px solid var(--linha)" }}
          >
            <div className="min-w-0">
              {/* Terceira passada · P3-6 (U-182): o nome do Papel é o título do cartão, no nível logo abaixo do h1 da tela
                  (a régua da seção não é título), como o `CabecalhoDePainel` dos cartões de Equipe: era um h3 depois do
                  h1, e o axe acusava a ordem. */}
              <h2 className="app-md flex flex-wrap items-center gap-2" style={{ color: "var(--texto)" }}>
                {role.name}
                {role.system ? <Pilula tom="neutro">sistema</Pilula> : <Pilula tom="info">{tetoDoPapel(role.base)}</Pilula>}
              </h2>
              {/* A descrição só no Papel de sistema. No personalizado, "Nunca pode mais do que o Papel Membro, que é a
                  base dele." repetia o selo "teto Membro" ao lado do nome, em todo cartão: a regra do teto é dita uma
                  vez, no alto da seção (U-182). */}
              {role.system ? (
                <p className="app-base mt-0.5" style={{ color: "var(--texto-3)" }}>
                  {BASE_DESCRIPTION[role.base] ?? ""}
                </p>
              ) : null}
            </div>
            <span className="flex shrink-0 items-center gap-3">
              <span className="app-meta app-numero">{`${fmt.contagem(titulares, "Membro", "Membros")} com este Papel`}</span>
              {!role.system ? (
                <ActionMenu
                  label={`Ações do Papel ${role.name}`}
                  items={[
                    { label: "Editar", onSelect: () => abrir(role), ...(mayGovern ? {} : { disabledReason: NAO_GOVERNA_EDITAR }) },
                    {
                      label: "Excluir…",
                      destructive: true,
                      separador: true,
                      onSelect: () => openDeleteRole(role.id),
                      ...(mayGovern ? {} : { disabledReason: NAO_GOVERNA_EXCLUIR }),
                    },
                  ]}
                />
              ) : null}
            </span>
          </div>

          <div className="p-3">
            <ModulosDoPapel role={role} />
            {role.permissions.length === 0 ? null : (
              <>
              <p className="app-meta mt-3 px-1">Permissões por ação, só para leitura:</p>
              <table className="tabela">
                <thead>
                  <tr>
                    <th className="app-coluna">Ação</th>
                    <th className="app-coluna">Sobre</th>
                    <th className="app-coluna">Alcance</th>
                  </tr>
                </thead>
                <tbody>
                  {role.permissions.map((permission, index) => (
                    <tr key={`${permission.action}-${permission.resourceType}-${index}`}>
                      <td>{ACTION_LABEL[permission.action] ?? permission.action}</td>
                      <td>{RESOURCE_TYPE_LABEL[permission.resourceType] ?? permission.resourceType}</td>
                      <td>{SCOPE_LABEL[permission.scope] ?? permission.scope}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </>
            )}
          </div>
        </Painel>
      </li>
    );
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        path={
          <Link href="/configuracoes" className="hover:underline">
            Configurações
          </Link>
        }
        title="Papéis"
        meta={`${fmt.number(system.length)} de sistema · ${fmt.contagem(custom.length, "personalizado", "personalizados")}`}
        actions={
          <Button variant="primary" onClick={() => abrir("novo")} disabled={!mayGovern} disabledReason="Só um Administrador ou o Proprietário cria um Papel.">
            Novo Papel
          </Button>
        }
      />

      {emEdicao !== null ? (
        <PapelDialog
          key={aberturas}
          {...(emEdicao === "novo" ? {} : { papel: emEdicao })}
          onClose={() => setEmEdicao(null)}
          onDone={(frase) => setNotice(frase)}
        />
      ) : null}

      <DeleteRoleDialog roleId={deletingRoleId} onClose={closeDeleteRole} onDone={setNotice} />

      <CorpoDeTela>
        {notice ? (
          <Toast tone="success" onDismiss={() => setNotice(null)}>
            {notice}
          </Toast>
        ) : null}

        {/* U-222: dito uma vez, onde se lê os módulos de todos os Papéis. */}
        <p role="note" className="app-sm mb-4 rounded-[var(--r-controle)] px-3 py-2" style={{ background: "var(--aviso-lavado)", color: "var(--aviso)" }}>
          Os módulos dos Papéis ainda não restringem o acesso: quem tem um Papel sem um módulo continua vendo esse módulo no menu
          e nas páginas.
        </p>

        <Section title="Papéis de sistema" count={system.length}>
          <p className="app-meta mb-2 px-1">Vêm com o Espaço de Trabalho e não se editam.</p>
          <ul className="grid gap-3">{system.map(renderRole)}</ul>
        </Section>

        <Section title="Papéis personalizados" count={custom.length}>
          {custom.length === 0 ? (
            <EmptyState
              title="Nenhum Papel personalizado."
              hint="Um Papel personalizado declara um Papel de sistema como base e nunca ultrapassa o que essa base permite."
            />
          ) : (
            <>
              {/* Terceira passada · P3-6 (U-182): a regra do teto uma vez, no molde da linha dos Papéis de sistema. */}
              <p className="app-meta mb-2 px-1">
                Cada um tem como base um Papel de sistema e nunca pode mais do que ele: o teto, no selo ao lado do nome.
              </p>
              <ul className="grid gap-3">{custom.map(renderRole)}</ul>
            </>
          )}
        </Section>
      </CorpoDeTela>
    </div>
  );
}
