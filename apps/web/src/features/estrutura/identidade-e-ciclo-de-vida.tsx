"use client";

/**
 * POSC-09 — o que um contêiner é depois de criado (nome, descrição, cor,
 * privacidade) e o estado próprio dele (arquivar, desarquivar, lixeira,
 * restaurar). Dois painéis para as Configurações de Espaço, Pasta e Lista;
 * as regras moram em `packages/dominio/src/operations/structure.ts`, e a
 * tela só repete a recusa como motivo do controle desligado.
 *
 * O ciclo de vida saiu daqui para `useCicloDeVidaDoConteiner` (WP4): o mesmo
 * gancho dá ao ⋯ do cabeçalho do Espaço e da Pasta os mesmos gestos, com as
 * mesmas confirmações. Este painel só desenha os botões.
 */

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Archive, ArchiveRestore, Check, Trash2, Undo2 } from "lucide-react";
import { useData, useRun, useSession } from "@/dados/store";
import { containerAdminRefusal, effectiveLifecycleOfContainer } from "@n1/dominio/derive";
import { updateContainer } from "@n1/dominio/operations";
import type { TipoDeConteiner } from "@n1/dominio/operations/structure";
import type { Folder, List, Space } from "@n1/dominio/types";
import { SPACE_COLORS } from "@/features/estrutura/create-container-dialog";
import { useCicloDeVidaDoConteiner } from "@/features/estrutura/ciclo-de-vida-do-conteiner";
import { Button, CabecalhoDePainel, contagem, Field, Icone, Painel, TextArea, TextInput, Toggle } from "@/features/shell/ui";

/** O aviso do gesto; o terceiro argumento é o "Desfazer" (Terceira passada · P3-7, U-223: o de Arquivar). */
type Report = (result: { ok: boolean; error?: string }, message: string, desfazer?: () => void) => void;

const ROTULO: Record<TipoDeConteiner, { readonly nome: string; readonly a: "o" | "a" }> = {
  space: { nome: "Espaço", a: "o" },
  folder: { nome: "Pasta", a: "a" },
  list: { nome: "Lista", a: "a" },
};

/** O que o formulário edita, tirado do contêiner: a base contra a qual "mudou" é medido. */
export interface Rascunho {
  readonly name: string;
  readonly description: string;
  readonly color: string;
  readonly isPrivate: boolean;
}

const doConteiner = (container: Space | Folder | List): Rascunho => ({
  name: container.name,
  description: container.description ?? "",
  color: container.color ?? SPACE_COLORS[0]?.value ?? "",
  isPrivate: container.isPrivate,
});

const CAMPOS: readonly (keyof Rascunho)[] = ["name", "description", "color", "isPrivate"];

const iguais = (a: Rascunho, b: Rascunho) => CAMPOS.every((campo) => a[campo] === b[campo]);

/**
 * O registro mudou por fora (outra gravação, outro Membro, a releitura da revisão): CAMPO A CAMPO, o
 * que ninguém mexeu aqui segue o registro, e o que está a meio fica. `conflito` diz se algum campo
 * mexido aqui também mudou lá, para outro valor.
 */
export function rebasearRascunho(rascunho: Rascunho, base: Rascunho, atual: Rascunho): { readonly rascunho: Rascunho; readonly conflito: boolean } {
  const seguir = <K extends keyof Rascunho>(campo: K): Rascunho[K] => (rascunho[campo] === base[campo] ? atual[campo] : rascunho[campo]);
  return {
    rascunho: { name: seguir("name"), description: seguir("description"), color: seguir("color"), isPrivate: seguir("isPrivate") },
    conflito: CAMPOS.some((campo) => base[campo] !== atual[campo] && rascunho[campo] !== base[campo] && rascunho[campo] !== atual[campo]),
  };
}

/**
 * Nome, descrição, cor (só o Espaço) e privacidade — gravados num "Salvar", nunca a cada tecla.
 *
 * O formulário NÃO remonta quando o contêiner muda (a remontagem tirava o foco do Salvar e o
 * jogava no `<body>`): ele segue o registro campo a campo (`rebasearRascunho`) e guarda o rascunho
 * de quem está editando. O Salvar manda SÓ o que difere do registro: um campo que ninguém mexeu aqui
 * nunca regrava o valor velho por cima do que outro Membro acabou de gravar. Trocar de aba nas
 * Configurações também não perde a edição: a aba Geral fica montada.
 */
export function IdentidadeDoConteiner({
  kind,
  container,
  report,
  aoMudarPendencia,
}: {
  readonly kind: TipoDeConteiner;
  readonly container: Space | Folder | List;
  readonly report: Report;
  /**
   * Terceira passada · P3-7 (U-225): avisa quando passa a haver (ou deixa de haver) alteração não salva que dá para
   * salvar, para as Configurações segurarem a saída da página (`useGuardaDeSaida`) e perguntarem antes de descartar.
   */
  readonly aoMudarPendencia?: (pendente: boolean) => void;
}) {
  const state = useData((data) => data);
  const { memberId } = useSession();
  const run = useRun();
  const privacyLabelId = useId();
  const privacyHintId = useId();
  const pendenteId = useId();
  const atual = doConteiner(container);
  const [base, setBase] = useState<Rascunho>(atual);
  const [rascunho, setRascunho] = useState<Rascunho>(atual);
  // Um campo mexido aqui que também mudou por fora: o aviso pede para conferir antes de salvar.
  const [mudouPorFora, setMudouPorFora] = useState(false);
  if (!iguais(base, atual)) {
    const rebaseado = rebasearRascunho(rascunho, base, atual);
    setBase(atual);
    setRascunho(rebaseado.rascunho);
    if (rebaseado.conflito) setMudouPorFora(true);
  }
  const { name, description, color, isPrivate } = rascunho;
  const setName = (valor: string) => setRascunho((r) => ({ ...r, name: valor }));
  const setDescription = (valor: string) => setRascunho((r) => ({ ...r, description: valor }));
  const setColor = (valor: string) => setRascunho((r) => ({ ...r, color: valor }));
  const setIsPrivate = (valor: boolean) => setRascunho((r) => ({ ...r, isPrivate: valor }));

  const rotulo = ROTULO[kind];
  const efetivo = effectiveLifecycleOfContainer(state, kind, container.id);
  const motivo =
    containerAdminRefusal(state, memberId, kind, container.id) ??
    (efetivo === "arquivado"
      ? `${rotulo.nome} ${kind === "space" ? "arquivado" : "arquivada"}: desarquive antes de editar.`
      : efetivo === "naLixeira"
        ? `${rotulo.nome} na lixeira: restaure antes de editar.`
        : undefined);

  // Medido contra a MESMA base do rascunho (`doConteiner`): um Espaço sem cor nasce com a primeira da
  // paleta no rascunho, e isso não é uma alteração de ninguém.
  const diferencas = {
    name: name.trim() !== atual.name,
    description: description.trim() !== atual.description,
    color: kind === "space" && color !== atual.color,
    isPrivate: isPrivate !== atual.isPrivate,
  };
  const mudou = diferencas.name || diferencas.description || diferencas.color || diferencas.isPrivate;
  if (mudouPorFora && !mudou) setMudouPorFora(false);
  const semNome = name.trim() === "";
  // U-225: a pendência é a mesma do "Alterações não salvas." ao lado do Salvar (o que não se edita não pende).
  const pendente = mudou && motivo === undefined;
  const avisarPendencia = useRef(aoMudarPendencia);
  useEffect(() => {
    avisarPendencia.current = aoMudarPendencia;
  });
  // Na montagem também (o formulário de outro contêiner, pela `key`, começa sem pendência).
  useEffect(() => {
    avisarPendencia.current?.(pendente);
  }, [pendente]);
  /*
    Revisão do P3-7 (U-225): e ao desmontar, a pendência acaba. O contêiner que deixa de ser alcançável com a edição a
    meio (outro Membro tornou a Lista privada sem incluir quem edita) leva as Configurações ao "não encontrado", que não
    tem o diálogo que responde à guarda: sem este aviso, ela ficava ligada e segurava todo link e todo `navegar` do app,
    e a pessoa só saía pela barra de endereço ou pelo Voltar.
  */
  useEffect(() => () => avisarPendencia.current?.(false), []);

  const salvar = () => {
    // Só o que difere do registro: o campo que ninguém mexeu aqui não regrava o valor de antes.
    const result = run((data, me) =>
      updateContainer(data, me, kind, container.id, {
        ...(diferencas.name ? { name } : {}),
        ...(diferencas.description ? { description } : {}),
        ...(diferencas.color ? { color } : {}),
        ...(diferencas.isPrivate ? { isPrivate } : {}),
      }),
    );
    report(result, `${rotulo.nome} ${kind === "space" ? "alterado" : "alterada"}.`);
    if (result.ok) {
      setRascunho((r) => ({ ...r, name: result.value.name, description: result.value.description ?? "" }));
      setMudouPorFora(false);
    }
  };

  return (
    <Painel className="mb-3">
      <CabecalhoDePainel titulo="Identidade" />
      <div className="grid gap-3 p-3">
        {motivo ? (
          <p role="status" className="app-sm rounded-[var(--r-controle)] px-3 py-2" style={{ background: "var(--superficie-2)", color: "var(--texto-3)" }}>
            {motivo}
          </p>
        ) : null}
        <Field label="Nome" required {...(semNome ? { error: `Dê um nome ${rotulo.a === "o" ? "ao" : "à"} ${rotulo.nome}.` } : {})}>
          {(id) => <TextInput id={id} value={name} onChange={setName} invalid={semNome} disabled={motivo !== undefined} {...(motivo ? { disabledReason: motivo } : {})} />}
        </Field>
        <Field label="Descrição" hint="Vazio apaga a descrição.">
          {(id) => <TextArea id={id} value={description} onChange={setDescription} rows={2} placeholder="Opcional" disabled={motivo !== undefined} {...(motivo ? { disabledReason: motivo } : {})} />}
        </Field>
        {kind === "space" ? (
          <Field label="Cor" hint="A cor marca o Espaço na árvore e nos cartões.">
            {(id) => (
              <div id={id} role="radiogroup" aria-label="Cor do Espaço" className="flex flex-wrap items-center gap-3">
                <span className="flex items-center gap-2">
                  {SPACE_COLORS.map((option) => {
                    const escolhida = color === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={escolhida}
                        aria-label={option.label}
                        title={option.label}
                        disabled={motivo !== undefined}
                        onClick={() => setColor(option.value)}
                        className="rotacao grid size-7 place-items-center rounded-full hover:scale-110"
                        style={{
                          backgroundColor: option.value,
                          boxShadow: escolhida ? "0 0 0 2px var(--card), 0 0 0 4px var(--acento)" : "inset 0 0 0 1px var(--linha-forte)",
                        }}
                      >
                        {escolhida ? <Icone de={Check} tamanho="xs" style={{ color: "var(--sobre-acento)" }} /> : null}
                      </button>
                    );
                  })}
                </span>
                <span className="app-sm" style={{ color: "var(--texto-3)" }}>
                  {SPACE_COLORS.find((option) => option.value === color)?.label ?? color}
                </span>
              </div>
            )}
          </Field>
        ) : null}
        <div className="flex items-center gap-3 rounded-[var(--r-controle)] px-3 py-2.5" style={{ border: "1px solid var(--linha)" }}>
          <span className="min-w-0 flex-1">
            <span id={privacyLabelId} className="app-base block" style={{ color: "var(--texto)" }}>
              {kind === "space" ? "Espaço privado" : `${rotulo.nome} privada`}
            </span>
            <span id={privacyHintId} className="app-sm block" style={{ color: "var(--texto-3)" }}>
              {isPrivate
                ? "Só vê quem recebeu acesso direto aqui, em Acessos, ou um link compartilhado. O Papel de cada pessoa e o acesso dos níveis de cima deixam de valer."
                : `Quem tem acesso pelo Papel ou por um nível de cima também vê ${rotulo.a === "o" ? "este" : "esta"} ${rotulo.nome}.`}
            </span>
          </span>
          <Toggle checked={isPrivate} onChange={setIsPrivate} labelledBy={privacyLabelId} describedBy={privacyHintId} disabled={motivo !== undefined} />
        </div>
        <div className="flex items-center justify-end gap-3">
          {/* A edição a meio fica à vista: trocar de aba não a perde, mas só o Salvar a grava. */}
          {mudou && !motivo ? (
            <span id={pendenteId} role="status" className="app-meta" style={{ color: "var(--aviso)" }}>
              {mudouPorFora
                ? `${kind === "space" ? "Este" : "Esta"} ${rotulo.nome} mudou enquanto você editava: confira antes de salvar.`
                : "Alterações não salvas."}
            </span>
          ) : null}
          <Button
            size="sm"
            variant="primary"
            onClick={salvar}
            disabled={motivo !== undefined || !mudou || semNome}
            disabledReason={motivo ?? (semNome ? `Dê um nome ${rotulo.a === "o" ? "ao" : "à"} ${rotulo.nome}.` : "Nada mudou.")}
          >
            Salvar
          </Button>
        </div>
      </div>
    </Painel>
  );
}

/** Arquivar/desarquivar e lixeira/restaurar — o estado PRÓPRIO; o efetivo continua derivado dos ancestrais (B36). */
export function CicloDeVidaDoConteiner({
  kind,
  container,
  report,
}: {
  readonly kind: TipoDeConteiner;
  readonly container: Space | Folder | List;
  readonly report: Report;
}) {
  /*
    Terceira passada · P3-7 (U-223): o botão clicado (Arquivar, Desarquivar, Enviar à lixeira) sai no mesmo gesto e o
    par dele nasce em outro nó; o foco caía no `<body>`. Depois de um gesto que deu certo, e só se o foco caiu, ele vai
    ao primeiro botão desta fileira: Desarquivar depois de Arquivar, Arquivar depois de Desarquivar e do Desfazer do
    aviso, Restaurar depois de Enviar à lixeira.
  */
  const fileira = useRef<HTMLDivElement>(null);
  const ciclo = useCicloDeVidaDoConteiner({
    kind,
    container,
    report,
    aoCairOFoco: () => fileira.current?.querySelector<HTMLElement>("button"),
  });
  const { proprio, efetivo, palavra, motivoDeAdmin, motivoDeLixeira, retencao } = ciclo;
  const { nome, feminino } = palavra;

  const estadoProprio =
    proprio === "ativo" ? (feminino ? "ativa" : "ativo") : proprio === "arquivado" ? (feminino ? "arquivada" : "arquivado") : "na lixeira";
  const efetivoDiferente =
    efetivo !== proprio ? ` Na prática, ${efetivo === "arquivado" ? (feminino ? "arquivada" : "arquivado") : "na lixeira"}, porque um nível de cima está assim.` : "";

  return (
    <Painel>
      <CabecalhoDePainel titulo="Ciclo de vida" />
      <div className="grid gap-3 p-3">
        <p className="app-base" style={{ color: "var(--texto)" }}>
          {nome} {estadoProprio}.{efetivoDiferente}
        </p>
        {/* Fechamento · Frente B: a lixeira não elimina o contêiner (só as Tarefas, `purgeExpiredTasks`): ele fica até alguém
            restaurar, e o prazo é o das Tarefas que foram junto. */}
        <p className="app-meta">
          Arquivar tira da operação e dá para desarquivar. A lixeira leva junto o que está dentro e guarda até alguém restaurar; só as Tarefas
          têm prazo: são eliminadas depois de {contagem(retencao, "dia", "dias")} na lixeira. Restaurar devolve o que ainda estiver lá como
          estava, e o que estava arquivado volta arquivado.
        </p>
        <div ref={fileira} className="flex flex-wrap items-center gap-2">
          {proprio === "ativo" ? (
            <Button size="sm" icon={<Icone de={Archive} tamanho="xs" />} onClick={ciclo.arquivar} disabled={motivoDeAdmin !== undefined} disabledReason={motivoDeAdmin ?? ""}>
              Arquivar
            </Button>
          ) : null}
          {proprio === "arquivado" ? (
            <Button size="sm" icon={<Icone de={ArchiveRestore} tamanho="xs" />} onClick={ciclo.desarquivar} disabled={motivoDeAdmin !== undefined} disabledReason={motivoDeAdmin ?? ""}>
              Desarquivar
            </Button>
          ) : null}
          {proprio !== "naLixeira" ? (
            <Button
              size="sm"
              variant="danger"
              icon={<Icone de={Trash2} tamanho="xs" />}
              onClick={ciclo.pedirLixeira}
              disabled={motivoDeLixeira !== undefined}
              disabledReason={motivoDeLixeira ?? ""}
            >
              Enviar à lixeira
            </Button>
          ) : (
            <>
              <Button
                size="sm"
                variant="primary"
                icon={<Icone de={Undo2} tamanho="xs" />}
                onClick={ciclo.restaurar}
                disabled={motivoDeLixeira !== undefined}
                disabledReason={motivoDeLixeira ?? ""}
              >
                Restaurar
              </Button>
              <Link href="/configuracoes/lixeira" className="btn btn-fantasma btn-sm">
                Abrir a Lixeira
              </Link>
            </>
          )}
        </div>
      </div>
      {ciclo.dialogos}
    </Painel>
  );
}
