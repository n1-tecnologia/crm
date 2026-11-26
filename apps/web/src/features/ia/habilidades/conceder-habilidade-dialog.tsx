"use client";

/**
 * CONCEDER UMA HABILIDADE A UM AGENTE (RN-HAB-12) — o diálogo que a ficha da
 * Habilidade e a ficha do Agente compartilham. Um dos dois lados vem fixo:
 * daqui, a Habilidade; de lá, o Agente.
 *
 * A Concessão é a única origem de `executar` e não amplia permissão alguma
 * (INV-HAB-06): a Disponibilidade é recalculada a cada leitura, e o diálogo
 * antecipa os motivos (Ferramenta obrigatória não permitida, Integração
 * desconectada…) sem bloquear — a pessoa concede e permite depois. Mostra o
 * Efeito declarado e avisa quando é externo ou irreversível num Agente
 * autônomo (RN-HAB-11). Conceder cria a Versão seguinte do Agente (D8).
 */

import { useState } from "react";
import type { DataState } from "@n1/dominio/state";
import { useData, useRun, useSession } from "@/dados/store";
import { concederHabilidade, recusaDeConvidado, recusaDeGovernarAgente } from "@n1/dominio/operations";
import { agentesGovernaveisPor, disponibilidadeDaConcessao, efeitoDeclarado, versaoCorrenteDaHabilidade, versaoCorrenteDoAgente } from "@n1/dominio/derive-ia";
import type { Id } from "@n1/dominio/types";
import { AUTONOMY_LABEL, LIFECYCLE_LABEL } from "@/features/shell/format";
import { ConfirmDialog, Field, Pilula, Select } from "@/features/shell/ui";
import { EFEITO_LABEL, EFEITO_TOM } from "../rotulos";
import { semCodigoDeRegra } from "@/features/shell/sem-codigo";

const SEM_AGENTE_AO_ALCANCE = "Você não governa nenhum Agente que possa receber Concessões.";

/**
 * Sem Agente ao alcance não há a quem conceder: a recusa que a ficha e o
 * catálogo mostram ANTES de abrir o diálogo (§11), composta como o Catálogo
 * de Plugins faz — o Convidado com a frase do domínio, o Membro sem Agente
 * próprio com a desta tela.
 */
export function recusaDeConcederAAlgumAgente(state: DataState, memberId: Id): string | undefined {
  return recusaDeConvidado(state, memberId, "edita Agente") ?? (agentesGovernaveisPor(state, memberId).length === 0 ? SEM_AGENTE_AO_ALCANCE : undefined);
}

/** WP6a (U-139): a lista do diálogo, aberto pela ficha do Agente, nasce vazia — sem Habilidade publicada, ou com todas já concedidas. */
const SEM_HABILIDADE_PARA_CONCEDER = "Nenhuma Habilidade publicada para conceder. Publique uma em Personalizar › Habilidades.";

/**
 * O botão "Conceder Habilidade" da ficha do Agente desliga ANTES de abrir uma
 * lista vazia, com o caminho para resolver (publicar uma Habilidade).
 */
export function recusaDeConcederAoAgente(state: DataState, agentId: Id): string | undefined {
  const concediveis = state.skills.filter(
    (s) => s.lifecycle === "ativo" && versaoCorrenteDaHabilidade(s) !== undefined && !state.skillGrants.some((g) => g.agentId === agentId && g.skillId === s.id),
  );
  if (concediveis.length > 0) return undefined;
  const publicadas = state.skills.some((s) => s.lifecycle === "ativo" && versaoCorrenteDaHabilidade(s) !== undefined);
  return publicadas ? "Todas as Habilidades publicadas já estão concedidas a este Agente." : SEM_HABILIDADE_PARA_CONCEDER;
}

/**
 * O lado que o diálogo recebe fixo, como texto: o rótulo, o nome e o detalhe (U-025). Não se escolhe, então não tem
 * borda, seta nem parada de Tab.
 */
function LadoFixo({ rotulo, valor, detalhe }: { readonly rotulo: string; readonly valor: string; readonly detalhe?: string }) {
  return (
    <dl data-lado-fixo="">
      <dt className="rotulo">{rotulo}</dt>
      <dd className="app-base" style={{ color: "var(--texto)" }}>
        {valor}
      </dd>
      {detalhe ? <dd className="app-meta">{detalhe}</dd> : null}
    </dl>
  );
}

export function ConcederHabilidadeDialog({
  skillId: habilidadeFixa,
  agentId: agenteFixo,
  open,
  onClose,
  onDone,
}: {
  readonly skillId?: string;
  readonly agentId?: string;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onDone: (message: string, id: string) => void;
}) {
  const state = useData((data) => data);
  const run = useRun();
  const { memberId } = useSession();
  const [agentId, setAgentId] = useState(agenteFixo ?? "");
  const [skillId, setSkillId] = useState(habilidadeFixa ?? "");
  const [versao, setVersao] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  // Os governáveis que ainda recebem Concessões, e os arquivados que a pessoa governa — desligados, com o porquê (§11).
  const governaveis = agentesGovernaveisPor(state, memberId);
  const arquivados = state.agents.filter((a) => a.lifecycle === "arquivado" && recusaDeGovernarAgente(state, memberId, a, "editar") === undefined);
  // Nenhum Agente a escolher: o Select desliga e diz por quê, em vez de abrir uma lista vazia.
  const semAgente = agenteFixo === undefined ? recusaDeConcederAAlgumAgente(state, memberId) : undefined;
  const agente = state.agents.find((a) => a.id === agentId);
  const skill = state.skills.find((s) => s.id === skillId);
  const corrente = skill ? versaoCorrenteDaHabilidade(skill) : undefined;
  const publicadas = skill ? skill.versions.filter((v) => v.state === "publicada").sort((a, b) => b.number - a.number) : [];
  const pinnedVersion = versao ? Number(versao) : undefined;
  const exercida = pinnedVersion !== undefined ? skill?.versions.find((v) => v.number === pinnedVersion) : corrente;
  const efeito = exercida ? efeitoDeclarado(state, exercida) : undefined;
  const versaoDoAgente = agente ? versaoCorrenteDoAgente(agente) : undefined;
  const autonomo = versaoDoAgente?.autonomy === "autonomo";
  const jaConcedida = agente !== undefined && skill !== undefined && state.skillGrants.some((g) => g.agentId === agente.id && g.skillId === skill.id);
  const disponibilidade = agente && skill ? disponibilidadeDaConcessao(state, { agentId: agente.id, skillId: skill.id, ...(pinnedVersion !== undefined ? { pinnedVersion } : {}) }) : undefined;

  const motivo = !agentId
    ? (semAgente ?? "Escolha o Agente.")
    : !skillId
      ? "Escolha a Habilidade."
      : agente && (agente.lifecycle === "arquivado" || agente.lifecycle === "naLixeira")
        ? "Um Agente arquivado ou na lixeira não recebe Concessões."
        : skill && skill.lifecycle !== "ativo"
          ? "Só uma Habilidade ativa é concedida."
          : jaConcedida
            ? "Esta Habilidade já está concedida a este Agente."
            : (agente ? recusaDeGovernarAgente(state, memberId, agente, "editar") : undefined);

  const reset = () => {
    setAgentId(agenteFixo ?? "");
    setSkillId(habilidadeFixa ?? "");
    setVersao("");
    setErro(null);
  };

  const confirmar = () => {
    const r = run((data, me) => concederHabilidade(data, me, { agentId, skillId, ...(pinnedVersion !== undefined ? { pinnedVersion } : {}) }));
    if (!r.ok) {
      setErro(semCodigoDeRegra(r.error));
      return;
    }
    reset();
    onDone(`Habilidade “${skill?.name ?? skillId}” concedida a ${agente?.name ?? agentId}${pinnedVersion !== undefined ? `, fixada na v${pinnedVersion}` : ""}.`, r.value.id);
  };

  return (
    <ConfirmDialog
      modo="formulario"
      open={open}
      // WP6a (U-141): o título diz o que vai acontecer com o lado que já está escolhido; o verbo é o mesmo do botão e da confirmação.
      title={
        agenteFixo !== undefined
          ? `Conceder uma Habilidade a ${agente?.name ?? "este Agente"}`
          : habilidadeFixa !== undefined
            ? `Conceder “${skill?.name ?? "esta Habilidade"}” a um Agente`
            : "Conceder uma Habilidade a um Agente"
      }
      description="O Agente passa a usar a Habilidade na próxima vez que rodar. Conceder não libera Ferramenta nenhuma: as que a Habilidade exige precisam estar permitidas ao Agente. Isto cria a Versão seguinte do Agente."
      confirmLabel="Conceder"
      {...(motivo ? { confirmDisabledReason: motivo } : {})}
      onConfirm={confirmar}
      onCancel={() => {
        reset();
        onClose();
      }}
    >
      <div className="grid gap-5">
        {/*
          U-025 — o lado que vem fixo (o Agente da ficha dele, a Habilidade da ficha dela) é texto, não um seletor
          desligado igual aos que se escolhem; e o motivo de um seletor desligado é ajuda à vista, embaixo dele.
        */}
        {agenteFixo !== undefined ? (
          <LadoFixo
            rotulo="Agente"
            valor={agente?.name ?? "Agente não encontrado"}
            {...(agente
              ? { detalhe: `${LIFECYCLE_LABEL[agente.lifecycle] ?? agente.lifecycle}${versaoDoAgente ? ` · ${AUTONOMY_LABEL[versaoDoAgente.autonomy] ?? versaoDoAgente.autonomy}` : ""}` }
              : {})}
          />
        ) : (
          <Field label="Agente" required {...(semAgente ? { hint: semAgente } : {})}>
            {(id) => (
              <Select
                id={id}
                value={agentId}
                onChange={setAgentId}
                searchable
                placeholder={semAgente ? "Nenhum Agente ao seu alcance" : "Escolher o Agente"}
                disabled={semAgente !== undefined}
                disabledReason={semAgente ?? ""}
                options={[
                  ...governaveis.map((a) => {
                    const v = versaoCorrenteDoAgente(a);
                    return { value: a.id, label: a.name, detail: `${LIFECYCLE_LABEL[a.lifecycle] ?? a.lifecycle}${v ? ` · ${AUTONOMY_LABEL[v.autonomy] ?? v.autonomy}` : ""}` };
                  }),
                  ...arquivados.map((a) => ({ value: a.id, label: a.name, detail: LIFECYCLE_LABEL[a.lifecycle] ?? a.lifecycle, disabledReason: "Um Agente arquivado ou na lixeira não recebe Concessões." })),
                ]}
              />
            )}
          </Field>
        )}
        {habilidadeFixa !== undefined ? (
          <LadoFixo
            rotulo="Habilidade"
            valor={skill?.name ?? "Habilidade não encontrada"}
            {...(skill
              ? {
                  detalhe: corrente
                    ? `v${corrente.number} · ${EFEITO_LABEL[efeitoDeclarado(state, corrente)]}${skill.ownership === "plataforma" ? " · da plataforma" : ""}`
                    : "sem Versão publicada",
                }
              : {})}
          />
        ) : (
          <Field label="Habilidade" required hint="Só aparece a Habilidade ativa com Versão publicada.">
            {(id) => (
              <Select
                id={id}
                value={skillId}
                onChange={(v) => {
                  setSkillId(v);
                  setVersao("");
                }}
                searchable
                placeholder="Escolher a Habilidade"
                semOpcoes={SEM_HABILIDADE_PARA_CONCEDER}
                options={state.skills
                  .filter((s) => s.lifecycle === "ativo")
                  .flatMap((s) => {
                    const c = versaoCorrenteDaHabilidade(s);
                    if (!c) return [];
                    const concedida = agente !== undefined && state.skillGrants.some((g) => g.agentId === agente.id && g.skillId === s.id);
                    return [
                      {
                        value: s.id,
                        label: s.name,
                        detail: `v${c.number} · ${EFEITO_LABEL[efeitoDeclarado(state, c)]}${s.ownership === "plataforma" ? " · da plataforma" : ""}`,
                        ...(concedida ? { disabledReason: "Esta Habilidade já está concedida a este Agente." } : {}),
                      },
                    ];
                  })}
              />
            )}
          </Field>
        )}
        {/* U-025 — sem Habilidade escolhida, o porquê de a Versão estar desligada é a ajuda à vista do campo (era só a dica do ponteiro). */}
        <Field
          label="Versão"
          // Terceira passada · P3-1 (U-138): o efeito para o Agente, sem a Concessão no meio da explicação.
          hint={skill ? "Seguir a corrente usa sempre a Versão publicada mais nova; fixar mantém o Agente numa Versão publicada." : "Escolha a Habilidade antes: as Versões são as dela."}
        >
          {(id) => (
            <Select
              id={id}
              value={versao}
              onChange={setVersao}
              placeholder="Seguir a corrente"
              disabled={!skill}
              disabledReason="Escolha a Habilidade antes."
              options={[
                { value: "", label: "Seguir a corrente", detail: corrente ? `hoje, a v${corrente.number}` : "sem Versão publicada" },
                ...publicadas.map((v) => ({ value: String(v.number), label: `Fixar na Versão ${v.number}`, detail: v.number === corrente?.number ? "corrente" : "publicada" })),
              ]}
            />
          )}
        </Field>

        {efeito ? (
          <p className="app-base flex flex-wrap items-center gap-2" style={{ color: "var(--texto-2)" }}>
            Efeito declarado
            <Pilula tom={EFEITO_TOM[efeito]}>{EFEITO_LABEL[efeito]}</Pilula>
          </p>
        ) : null}
        {efeito && autonomo && (efeito === "externa" || efeito === "irreversivel") ? (
          <p className="app-sm rounded-[var(--r-controle)] px-3 py-2" style={{ background: "var(--aviso-lavado)", color: "var(--aviso)" }}>
            Este Agente é autônomo e a Habilidade declara {EFEITO_LABEL[efeito]}: um Administrador pode precisar aprovar esta Concessão. A aprovação de cada uso continua definida por Ferramenta.
          </p>
        ) : null}
        {disponibilidade && !disponibilidade.disponivel && !jaConcedida ? (
          <p className="app-sm rounded-[var(--r-controle)] px-3 py-2" style={{ background: "var(--aviso-lavado)", color: "var(--aviso)" }}>
            A Concessão nascerá indisponível até resolver: {disponibilidade.motivos.map(semCodigoDeRegra).join(" · ")}.
          </p>
        ) : null}
        {erro ? (
          <p role="alert" className="app-base" style={{ color: "var(--erro)" }}>
            {erro}
          </p>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}
