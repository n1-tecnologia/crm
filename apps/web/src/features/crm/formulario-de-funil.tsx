"use client";

/**
 * O diálogo "Novo Funil" (D-04, D-13): Nome, Descrição, Cor, Privado, as duas
 * Regras de encerramento e a lista de Etapas (mínimo uma).
 *
 * A pré-validação é a do domínio (`validarNovoFunil`), a mesma que o endpoint
 * aplica: a frase cai no `Field` certo antes de qualquer ida ao servidor. O
 * primeiro Funil do Espaço de Trabalho vira o Funil padrão no servidor (D-13) —
 * a tela só avisa, não decide.
 *
 * O PENTE FINO (WP5): o erro de uma Etapa cai NA LINHA dela, no campo certo,
 * dizendo qual Etapa, e o foco vai até ele (escritor-C-01: nascia abaixo da
 * lista, por baixo do rodapé do diálogo); o erro de um campo some assim que ele
 * muda (escritor-C-02); os rótulos das colunas das Etapas aparecem uma vez, no
 * alto, e cada campo guarda o seu nome acessível (escritor-C-22). "Privado" não
 * esconde nada nesta versão (D-10) e por isso não está aqui (escritor-C-04): a
 * chave só aparece na ficha de um Funil que já é privado, para desligar.
 *
 * Em erro o diálogo fica aberto com os campos preservados; `FUNIL_NOME_EM_USO`
 * cai inline no campo Nome e as demais recusas aparecem por `MensagemDeRecusa`.
 */

import { useId, useRef, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import {
  LIMITE_DE_ETAPAS_POR_FUNIL,
  validarNomeDeEtapa,
  validarNovoFunil,
  validarProbabilidadeDeEtapa,
  type FunilDetalhado,
  type NovoFunil,
} from "@n1/dominio/crm/funis";
import type { ErroDeApi } from "@/dados/crm/cliente-crm";
import { criarFunil } from "@/dados/crm/funis";
import { MensagemDeRecusa } from "@/features/crm/ciclo-de-vida";
import { comoErroDeApi } from "@/features/crm/formulario-de-contato";
import { BotaoDeIcone, Button, ConfirmDialog, Field, Select, TextArea, TextInput, Toggle, limparTextoDoDominio } from "@/features/shell/ui";

/** As cores de um Funil são tokens do sistema (a cor é dado do registro, mas nunca um hex escrito no TSX). */
export const CORES_DE_FUNIL: ReadonlyArray<{ readonly value: string; readonly label: string; readonly color?: string }> = [
  { value: "", label: "Sem cor" },
  { value: "var(--texto-3)", label: "Neutra", color: "var(--texto-3)" },
  { value: "var(--info)", label: "Azul", color: "var(--info)" },
  { value: "var(--sucesso)", label: "Verde", color: "var(--sucesso)" },
  { value: "var(--aviso)", label: "Amarela", color: "var(--aviso)" },
  { value: "var(--erro)", label: "Vermelha", color: "var(--erro)" },
  { value: "var(--acento)", label: "Roxa", color: "var(--acento)" },
];

/** A verdade sobre "Privado" (escritor-C-04): marca o Funil, mas não muda quem o vê. Sem cronograma interno na tela. */
export const NOTA_DE_PRIVADO = "Marcar como privado não esconde o Funil: todos que acessam o CRM continuam vendo o Funil e os Negócios dele.";

/** Um interruptor com o rótulo visível ao lado (o `Toggle` pede `labelledBy`). */
export function InterruptorRotulado({
  rotulo,
  nota,
  checked,
  onChange,
  disabled = false,
}: {
  readonly rotulo: string;
  readonly nota?: string;
  readonly checked: boolean;
  readonly onChange: (proximo: boolean) => void;
  readonly disabled?: boolean;
}) {
  const idDoRotulo = useId();
  const idDaNota = useId();
  return (
    <div className="flex items-start justify-between gap-3 py-1">
      <div className="min-w-0">
        <span id={idDoRotulo} className="app-base" style={{ color: "var(--texto)" }}>
          {rotulo}
        </span>
        {nota ? (
          <p id={idDaNota} className="app-meta">
            {nota}
          </p>
        ) : null}
      </div>
      <Toggle checked={checked} onChange={onChange} labelledBy={idDoRotulo} disabled={disabled} {...(nota ? { describedBy: idDaNota } : {})} />
    </div>
  );
}

export interface EtapaDoFormulario {
  /** Identidade da linha na tela (as Etapas ainda não têm id). */
  readonly chave: number;
  readonly nome: string;
  /** Texto digitado; vazio = a api usa o padrão dela. */
  readonly probabilidade: string;
}

export interface ValoresDoFunil {
  readonly nome: string;
  readonly descricao: string;
  readonly cor: string;
  readonly privado: boolean;
  readonly exigeMotivoPerda: boolean;
  readonly exigeValorGanho: boolean;
  readonly etapas: readonly EtapaDoFormulario[];
}

export interface ErrosDoFunil {
  readonly nome?: string;
  readonly etapas?: string;
}

/**
 * O erro de cada Etapa, na linha dela, por `chave` (escritor-C-01): só a frase do domínio. O "Etapa N:" é montado
 * na hora de desenhar, com a posição ATUAL da linha: mover ou remover uma Etapa não deixa o número velho na frase.
 */
export type ErrosDasEtapas = Readonly<Record<number, { readonly nome?: string; readonly probabilidade?: string }>>;

/**
 * Cada Etapa com as regras do domínio (`validarNomeDeEtapa`, `validarProbabilidadeDeEtapa`), na ordem: o nome
 * repetido cai na SEGUNDA, como em `validarNovoFunil`. A linha diz qual Etapa (`naEtapa`), porque o leitor de tela
 * ouve a frase sem ver a linha.
 */
export function errosDasEtapas(etapas: readonly EtapaDoFormulario[]): ErrosDasEtapas {
  const erros: Record<number, { nome?: string; probabilidade?: string }> = {};
  const vistos: string[] = [];
  for (const etapa of etapas) {
    const daLinha: { nome?: string; probabilidade?: string } = {};
    const nome = validarNomeDeEtapa(etapa.nome, vistos);
    if (!nome.ok) daLinha.nome = limparTextoDoDominio(nome.error);
    vistos.push(etapa.nome);
    const texto = etapa.probabilidade.trim();
    const probabilidade = validarProbabilidadeDeEtapa(texto === "" ? undefined : Number(texto));
    if (!probabilidade.ok) daLinha.probabilidade = limparTextoDoDominio(probabilidade.error);
    if (daLinha.nome || daLinha.probabilidade) erros[etapa.chave] = daLinha;
  }
  return erros;
}

/** "Etapa 2: …", com a posição em que a linha está AGORA. */
export function naEtapa(posicao: number, frase: string): string {
  return `Etapa ${posicao}: ${frase}`;
}

/** Os ids dos campos de uma Etapa no formulário: o envio leva o foco ao primeiro campo com erro. */
const idDoNomeDaEtapa = (prefixo: string, chave: number): string => `${prefixo}-etapa-${chave}-nome`;
const idDaProbabilidadeDaEtapa = (prefixo: string, chave: number): string => `${prefixo}-etapa-${chave}-probabilidade`;

export function valoresIniciaisDoFunil(): ValoresDoFunil {
  return {
    nome: "",
    descricao: "",
    cor: "",
    privado: false,
    exigeMotivoPerda: false,
    exigeValorGanho: false,
    etapas: [{ chave: 1, nome: "Novo", probabilidade: "" }],
  };
}

export type ResultadoDoFormularioDeFunil =
  | { readonly ok: true; readonly corpo: NovoFunil }
  | { readonly ok: false; readonly erros: ErrosDoFunil };

/** O corpo de `POST /funis`: vazios ficam de fora; a regra é a de `validarNovoFunil`. */
export function montarNovoFunil(valores: ValoresDoFunil): ResultadoDoFormularioDeFunil {
  const etapas = valores.etapas.map((etapa) => {
    const texto = etapa.probabilidade.trim();
    return {
      nome: etapa.nome.trim(),
      ...(texto !== "" ? { probabilidadePadrao: Number(texto) } : {}),
    };
  });
  const corpo: NovoFunil = {
    nome: valores.nome.trim(),
    ...(valores.descricao.trim() !== "" ? { descricao: valores.descricao.trim() } : {}),
    ...(valores.cor !== "" ? { cor: valores.cor } : {}),
    privado: valores.privado,
    exigeMotivoPerda: valores.exigeMotivoPerda,
    exigeValorGanho: valores.exigeValorGanho,
    etapas,
  };
  const validacao = validarNovoFunil(corpo);
  if (!validacao.ok) {
    const frase = limparTextoDoDominio(validacao.error);
    return { ok: false, erros: validacao.field === "nome" ? { nome: frase } : { etapas: frase } };
  }
  return { ok: true, corpo };
}

function ListaDeEtapas({
  etapas,
  onChange,
  erro,
  errosDasLinhas,
  prefixo,
}: {
  readonly etapas: readonly EtapaDoFormulario[];
  readonly onChange: (proximas: readonly EtapaDoFormulario[]) => void;
  readonly erro: string | undefined;
  /** O erro de cada Etapa, na linha dela (escritor-C-01). */
  readonly errosDasLinhas: ErrosDasEtapas;
  /** O prefixo dos ids dos campos: o envio leva o foco ao primeiro com erro. */
  readonly prefixo: string;
}) {
  const trocar = (chave: number, mudanca: Partial<EtapaDoFormulario>) =>
    onChange(etapas.map((etapa) => (etapa.chave === chave ? { ...etapa, ...mudanca } : etapa)));
  const mover = (indice: number, passo: -1 | 1) => {
    const proximas = [...etapas];
    const [movida] = proximas.splice(indice, 1);
    if (movida) proximas.splice(indice + passo, 0, movida);
    onChange(proximas);
  };
  const proximaChave = etapas.reduce((maior, etapa) => Math.max(maior, etapa.chave), 0) + 1;
  const cheio = etapas.length >= LIMITE_DE_ETAPAS_POR_FUNIL;
  // Terceira passada · P3-8 (r2-escritor-c-1-01): as três trilhas moram SÓ no invólucro; o cabeçalho, a lista e cada
  // linha as herdam por subgrid. Com uma grade por linha e outra no cabeçalho, a trilha `auto` do cabeçalho (sem item)
  // valia 0, o `1fr` crescia e o rótulo da probabilidade caía sobre as setas e o Remover das linhas.
  const colunas = "grid gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_auto]";
  const daGrade = "sm:col-span-full sm:grid-cols-subgrid";

  return (
    <fieldset className="grid gap-2">
      <legend className="rotulo">Etapas</legend>
      <div className={colunas} data-grade-das-etapas="">
        {/* Os rótulos das colunas uma vez só (escritor-C-22): por linha, o segundo quebrava e desalinhava o primeiro. */}
        <div aria-hidden="true" className={`app-meta hidden sm:grid ${daGrade}`}>
          <span>Nome</span>
          <span>Probabilidade padrão (%)</span>
        </div>
        <ol className={`grid gap-2 ${daGrade}`}>
          {etapas.map((etapa, indice) => {
            const daLinha = errosDasLinhas[etapa.chave];
            const idDoNome = idDoNomeDaEtapa(prefixo, etapa.chave);
            const idDaProbabilidade = idDaProbabilidadeDaEtapa(prefixo, etapa.chave);
            return (
              <li key={etapa.chave} className={`grid items-start gap-2 ${daGrade}`}>
                <div className="min-w-0">
                  <label htmlFor={idDoNome} className="sr-only">{`Nome da Etapa ${indice + 1}`}</label>
                  <TextInput id={idDoNome} value={etapa.nome} invalid={daLinha?.nome !== undefined} onChange={(nome) => trocar(etapa.chave, { nome })} />
                  {daLinha?.nome ? (
                    <p role="alert" className="ajuda" data-erro="true">
                      {naEtapa(indice + 1, daLinha.nome)}
                    </p>
                  ) : null}
                </div>
                <div className="min-w-0">
                  <label htmlFor={idDaProbabilidade} className="sr-only">{`Probabilidade padrão da Etapa ${indice + 1} (%)`}</label>
                  <TextInput
                    id={idDaProbabilidade}
                    type="number"
                    value={etapa.probabilidade}
                    placeholder="0 a 100"
                    invalid={daLinha?.probabilidade !== undefined}
                    onChange={(probabilidade) => trocar(etapa.chave, { probabilidade })}
                  />
                  {daLinha?.probabilidade ? (
                    <p role="alert" className="ajuda" data-erro="true">
                      {naEtapa(indice + 1, daLinha.probabilidade)}
                    </p>
                  ) : null}
                </div>
                <span className="flex items-center gap-1">
                  {/* U-185: as setas e o Remover dizem de qual Etapa são, pela posição (como os campos da linha). */}
                  <BotaoDeIcone
                    rotulo={`Subir a Etapa ${indice + 1}`}
                    icone={ArrowUp}
                    onClick={() => mover(indice, -1)}
                    {...(indice === 0 ? { desligadoPor: "Já é a primeira Etapa." } : {})}
                  />
                  <BotaoDeIcone
                    rotulo={`Descer a Etapa ${indice + 1}`}
                    icone={ArrowDown}
                    onClick={() => mover(indice, 1)}
                    {...(indice === etapas.length - 1 ? { desligadoPor: "Já é a última Etapa." } : {})}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onChange(etapas.filter((outra) => outra.chave !== etapa.chave))}
                    {...(etapas.length <= 1 ? { disabled: true, disabledReason: "Um Funil precisa de ao menos uma Etapa." } : {})}
                  >
                    {"Remover "}
                    <span className="sr-only">{`a Etapa ${indice + 1}`}</span>
                  </Button>
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      {erro ? (
        <p role="alert" className="ajuda" data-erro="true">
          {erro}
        </p>
      ) : null}
      <div>
        <Button
          size="sm"
          onClick={() => onChange([...etapas, { chave: proximaChave, nome: "", probabilidade: "" }])}
          {...(cheio ? { disabled: true, disabledReason: `Um Funil tem no máximo ${LIMITE_DE_ETAPAS_POR_FUNIL} Etapas.` } : {})}
        >
          Adicionar Etapa
        </Button>
      </div>
    </fieldset>
  );
}

/**
 * "Novo Funil" (CTA "Criar Funil"). Sucesso devolve o `FunilDetalhado` para
 * quem chama navegar até a ficha; recusa deixa o diálogo aberto.
 */
export function DialogoNovoFunil({
  open,
  onClose,
  onCriado,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onCriado: (detalhado: FunilDetalhado) => void;
}) {
  const [valores, setValores] = useState<ValoresDoFunil>(valoresIniciaisDoFunil);
  const [erros, setErros] = useState<ErrosDoFunil>({});
  const [errosDasLinhas, setErrosDasLinhas] = useState<ErrosDasEtapas>({});
  const [recusa, setRecusa] = useState<ErroDeApi | null>(null);
  const [enviando, setEnviando] = useState(false);
  const prefixo = useId();
  const campoDoNome = useRef<HTMLSpanElement>(null);

  const limpar = () => {
    setValores(valoresIniciaisDoFunil());
    setErros({});
    setErrosDasLinhas({});
    setRecusa(null);
  };

  const cancelar = () => {
    limpar();
    onClose();
  };

  /** O foco vai ao campo errado e o traz à vista (escritor-C-01: o erro nascia fora da vista, e o foco ficava no botão). */
  const focar = (campo: HTMLElement | null | undefined) => {
    campo?.focus();
    campo?.scrollIntoView?.({ block: "nearest" });
  };

  const enviar = async () => {
    const montado = montarNovoFunil(valores);
    const linhas = errosDasEtapas(valores.etapas);
    const primeiraComErro = valores.etapas.find((etapa) => linhas[etapa.chave] !== undefined);
    if (!montado.ok || primeiraComErro) {
      const doNome = montado.ok ? undefined : montado.erros.nome;
      // O erro geral das Etapas só quando nenhuma linha o explica (o limite de Etapas, por exemplo).
      const geral = montado.ok || primeiraComErro ? undefined : montado.erros.etapas;
      setErros({ ...(doNome ? { nome: doNome } : {}), ...(geral ? { etapas: geral } : {}) });
      setErrosDasLinhas(linhas);
      if (doNome) focar(campoDoNome.current?.querySelector("input"));
      else if (primeiraComErro) {
        const daLinha = linhas[primeiraComErro.chave];
        focar(
          document.getElementById(
            daLinha?.nome ? idDoNomeDaEtapa(prefixo, primeiraComErro.chave) : idDaProbabilidadeDaEtapa(prefixo, primeiraComErro.chave),
          ),
        );
      }
      return;
    }
    setErros({});
    setErrosDasLinhas({});
    setRecusa(null);
    setEnviando(true);
    try {
      const detalhado = await criarFunil(montado.corpo);
      limpar();
      onCriado(detalhado);
    } catch (falha) {
      const erro = comoErroDeApi(falha, "Não foi possível criar o Funil. Tente de novo.");
      // Nome repetido é erro do campo; o resto é recusa do servidor, com o diálogo aberto e os campos preservados.
      if (erro.codigo === "FUNIL_NOME_EM_USO") setErros({ nome: erro.message });
      else setRecusa(erro);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <ConfirmDialog
      modo="formulario"
      open={open}
      wide
      title="Novo Funil"
      description="Um Funil precisa de ao menos uma Etapa. O primeiro Funil do Espaço de Trabalho vira o Funil padrão."
      confirmLabel="Criar Funil"
      {...(enviando ? { confirmDisabledReason: "Gravando o Funil…" } : {})}
      onConfirm={() => void enviar()}
      onCancel={cancelar}
    >
      <MensagemDeRecusa erro={recusa} onFechar={() => setRecusa(null)} />
      <div className="grid gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome" required {...(erros.nome ? { error: erros.nome } : {})}>
            {(id) => (
              <span ref={campoDoNome} className="contents">
                <TextInput
                  id={id}
                  value={valores.nome}
                  invalid={erros.nome !== undefined}
                  onChange={(nome) => {
                    setValores({ ...valores, nome });
                    // O erro some assim que o campo muda (escritor-C-02): não fica vermelho o que já foi corrigido.
                    if (erros.nome) setErros(erros.etapas ? { etapas: erros.etapas } : {});
                  }}
                />
              </span>
            )}
          </Field>
          <Field label="Cor">
            {(id) => (
              <Select
                id={id}
                value={valores.cor}
                options={CORES_DE_FUNIL}
                onChange={(cor) => setValores({ ...valores, cor })}
              />
            )}
          </Field>
        </div>
        <Field label="Descrição">
          {(id) => <TextArea id={id} value={valores.descricao} onChange={(descricao) => setValores({ ...valores, descricao })} />}
        </Field>
        <div className="grid gap-1">
          <InterruptorRotulado
            rotulo="Exigir Motivo de Perda ao marcar como perdido"
            checked={valores.exigeMotivoPerda}
            onChange={(exigeMotivoPerda) => setValores({ ...valores, exigeMotivoPerda })}
          />
          <InterruptorRotulado
            rotulo="Exigir valor ao marcar como ganho"
            checked={valores.exigeValorGanho}
            onChange={(exigeValorGanho) => setValores({ ...valores, exigeValorGanho })}
          />
        </div>
        <ListaDeEtapas
          etapas={valores.etapas}
          onChange={(etapas) => {
            setValores({ ...valores, etapas });
            // A linha que mudou perde o erro (escritor-C-02); as outras guardam o delas até o próximo envio.
            const mudadas = new Set(etapas.filter((etapa) => valores.etapas.find((antes) => antes.chave === etapa.chave) !== etapa).map((etapa) => etapa.chave));
            if (mudadas.size > 0 && Object.keys(errosDasLinhas).length > 0) {
              setErrosDasLinhas(Object.fromEntries(Object.entries(errosDasLinhas).filter(([chave]) => !mudadas.has(Number(chave)))));
            }
            if (erros.etapas) setErros(erros.nome ? { nome: erros.nome } : {});
          }}
          erro={erros.etapas}
          errosDasLinhas={errosDasLinhas}
          prefixo={prefixo}
        />
      </div>
    </ConfirmDialog>
  );
}
