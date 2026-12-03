"use client";

/**
 * R1 sem Gestão contratual: a série "Entrada + N parcelas" de um cliente,
 * criada de uma vez (seção 5 de contas-a-receber.md). O diálogo só monta o
 * pedido; as regras (RN-CR-01, RN-CR-07, alcance) vivem em
 * `createReceivableSeries`, e a recusa aparece dentro do diálogo.
 *
 * O cliente é um Contato do CRM novo, escolhido num campo só (U-214): o `SeletorDeRegistro`
 * do CRM, que busca na api pelo que se digita (antes eram dois controles, "Buscar cliente" e
 * um seletor com a página de resultados). O servidor confere o Contato na tabela ao gravar
 * (`clientes` que o navegador manda só serve à execução local), e a ficha do escolhido
 * (`useContato`) dá o dono e o estado que essa execução local precisa.
 *
 * Os valores são digitados à brasileira, como o Valor do Negócio (U-014): "1.500" é mil e
 * quinhentos, não 1,5 (o campo numérico do navegador lia o ponto como decimal). A regra é a do
 * Novo Negócio (`valorDigitadoParaDecimal`); embaixo de cada campo, a prévia em reais, e o que
 * a regra recusa vira erro do campo.
 */

import { useState } from "react";
import { CP, CR, createReceivableSeries } from "@n1/dominio/operations";
import { useContato } from "@/dados/crm/contatos";
import { valorDigitadoParaDecimal } from "@/dados/crm/negocios";
import { useData, useRun } from "@/dados/store";
import { SeletorDeRegistro, type RegistroEscolhido } from "@/features/crm/seletor-de-registro";
import { ConfirmDialog, contagem, Field, RecordRow, Select, TextInput } from "@/features/shell/ui";
import type { Task } from "@n1/dominio/types";

const fmtMoeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const fmtDataCurta = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });

/**
 * A MESMA checagem de `parseCivil` em
 * `packages/dominio/src/operations/financeiro.ts`: rejeita um `AAAA-MM-DD`
 * que o calendário não tem (ex.: 2026-02-30), porque o construtor nativo de
 * `Date`/`Date.parse` "resolveria" isso rolando para o mês seguinte — e o
 * preview não pode mostrar uma parcela que `createReceivableSeries` recusaria.
 */
function parseCivilLocal(value: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d) return undefined;
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : undefined;
}

/**
 * O MESMO algoritmo de `addMonths` em
 * `packages/dominio/src/operations/collaboration.ts`, aplicado do jeito que
 * `createReceivableSeries` de fato chama: a partir de uma cópia FRESCA do
 * vencimento da 1ª parcela a cada iteração (`new Date(primeiro.getTime())`
 * seguido de `addMonths(due, n - 1)`), nunca encadeado a partir da parcela
 * anterior. É por isso que o dia 31 VOLTA em março (31/01 → 28/02 → 31/03) —
 * ver 05-12-SUMMARY.md para a leitura completa das duas implementações.
 */
function vencimentoDaParcelaLocal(primeiro: Date, mesesAFrente: number): Date {
  const dia = primeiro.getDate();
  const d = new Date(primeiro.getFullYear(), primeiro.getMonth(), 1);
  d.setMonth(d.getMonth() + mesesAFrente);
  const ultimo = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(dia, ultimo));
  return d;
}

const INICIAL = {
  centroDeCusto: "",
  empresa: "",
  produto: "",
  forma: "Pix",
  valorEntrada: "",
  vencimentoEntrada: "",
  valorParcela: "",
  parcelas: "1",
  primeiroVencimento: "",
};

/** O que a regra do valor recusa (a mesma do Valor do Negócio), dito com o exemplo da ajuda. */
export const MENSAGEM_DO_VALOR_EM_REAIS = "Informe um valor em reais com até 2 casas decimais, como 1.234,50.";

/** "1.500" → 1500, "1.234,50" → 1234.5; vazio é `undefined`, e o que a regra recusa é `null`. */
export function valorEmReais(texto: string): number | null | undefined {
  if (texto.trim() === "") return undefined;
  const decimal = valorDigitadoParaDecimal(texto);
  return decimal === undefined ? null : Number(decimal);
}

/** Um campo de valor em reais: texto com teclado decimal, a prévia embaixo e o erro da regra no lugar da ajuda. */
function CampoDeValor({
  rotulo,
  valor,
  onChange,
  ajuda,
}: {
  readonly rotulo: string;
  readonly valor: string;
  readonly onChange: (texto: string) => void;
  readonly ajuda: string;
}) {
  const lido = valorEmReais(valor);
  return (
    <Field label={rotulo} hint={ajuda} {...(lido === null ? { error: MENSAGEM_DO_VALOR_EM_REAIS } : {})}>
      {(id) => (
        <>
          <input
            id={id}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={valor}
            onChange={(evento) => onChange(evento.target.value)}
            aria-invalid={lido === null}
            {...(typeof lido === "number" ? { "aria-describedby": `${id}-previa` } : {})}
            className="campo alvo-toque app-numero"
          />
          {typeof lido === "number" ? (
            <p id={`${id}-previa`} data-previa-do-valor="" className="app-sm app-numero mt-1" style={{ color: "var(--texto-2)" }}>
              {fmtMoeda.format(lido)}
            </p>
          ) : null}
        </>
      )}
    </Field>
  );
}

export function SerieDeParcelasDialog({
  open,
  onClose,
  onCreated,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  /** As contas nasceram: quem chamou decide como mostrá-las (aviso com link, filtros). */
  readonly onCreated: (tasks: readonly Task[], clientName: string) => void;
}) {
  const run = useRun();
  // O cliente escolhido no seletor (id e nome), e a ficha dele: o dono e o estado que a execução local precisa.
  const [cliente, setCliente] = useState<RegistroEscolhido | null>(null);
  const ficha = useContato(open && cliente ? cliente.id : undefined);
  const contatoDoCliente = cliente && ficha.data?.contato.id === cliente.id ? ficha.data.contato : undefined;
  const opcoes = useData((data) => ({
    centro: data.fieldDefinitions.find((d) => d.id === CP.fields.centroDeCusto)?.options ?? [],
    empresa: data.fieldDefinitions.find((d) => d.id === CP.fields.empresa)?.options ?? [],
    produto: data.fieldDefinitions.find((d) => d.id === CR.fields.produto)?.options ?? [],
    forma: data.fieldDefinitions.find((d) => d.id === CR.fields.forma)?.options ?? [],
  }));
  const [form, setForm] = useState(INICIAL);
  const [erro, setErro] = useState<string | null>(null);
  const set = (patch: Partial<typeof INICIAL>) => {
    setForm((atual) => ({ ...atual, ...patch }));
    setErro(null);
  };
  const fechar = () => {
    setForm(INICIAL);
    setCliente(null);
    setErro(null);
    onClose();
  };

  const parcelas = Number(form.parcelas);
  const valorParcela = valorEmReais(form.valorParcela);
  const valorEntrada = valorEmReais(form.valorEntrada);
  const temEntrada = form.valorEntrada.trim() !== "";
  const hoje = (() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  })();
  const primeiroVencimentoData = form.primeiroVencimento ? parseCivilLocal(form.primeiroVencimento) : undefined;
  const vencimentoEntradaData = form.vencimentoEntrada ? parseCivilLocal(form.vencimentoEntrada) : undefined;
  const primeiroVencimentoInvalido = !!form.primeiroVencimento && (!primeiroVencimentoData || primeiroVencimentoData < hoje);
  const vencimentoEntradaInvalido = temEntrada && !!form.vencimentoEntrada && (!vencimentoEntradaData || vencimentoEntradaData < hoje);
  const vencimentoInvalido = primeiroVencimentoInvalido || vencimentoEntradaInvalido;
  const faltando = !cliente
    ? "Escolha o cliente."
    : !contatoDoCliente
      ? ficha.error
        ? "Não foi possível conferir o cliente escolhido. Troque o cliente ou tente de novo."
        : "Conferindo o cliente escolhido…"
      : !form.centroDeCusto
        ? "Escolha o Centro de Custo."
        : valorParcela === null
          ? `Valor de cada parcela: ${MENSAGEM_DO_VALOR_EM_REAIS}`
          : !(valorParcela !== undefined && valorParcela > 0)
            ? "Informe o valor da parcela."
            : !(Number.isInteger(parcelas) && parcelas >= 1)
              ? "Informe quantas parcelas."
              : !form.primeiroVencimento
                ? "Informe o vencimento da 1ª parcela."
                : valorEntrada === null
                  ? `Valor da entrada: ${MENSAGEM_DO_VALOR_EM_REAIS}`
                  : valorEntrada !== undefined && !(valorEntrada > 0)
                    ? "O valor da entrada precisa ser maior que zero, ou fique em branco."
                    : valorEntrada !== undefined && !form.vencimentoEntrada
                      ? "Informe o vencimento da entrada."
                      : vencimentoInvalido
                        ? "Vencimento inválido: a 1ª parcela precisa vencer numa data real."
                        : undefined;
  const parcela = typeof valorParcela === "number" && valorParcela > 0 ? valorParcela : undefined;
  const entrada = typeof valorEntrada === "number" && valorEntrada > 0 ? valorEntrada : undefined;
  const total = (entrada ?? 0) + (parcela !== undefined && parcelas > 0 ? parcela * parcelas : 0);
  const podeMostrarPreview = parcela !== undefined && Number.isInteger(parcelas) && parcelas >= 1 && !!primeiroVencimentoData;
  const parcelasPreview =
    podeMostrarPreview && primeiroVencimentoData && parcela !== undefined
      ? Array.from({ length: parcelas }, (_, indice) => ({
          numero: indice + 1,
          data: vencimentoDaParcelaLocal(primeiroVencimentoData, indice),
          valor: parcela,
        }))
      : [];
  const entradaPreview = podeMostrarPreview && entrada !== undefined && vencimentoEntradaData ? { data: vencimentoEntradaData, valor: entrada } : undefined;

  return (
    <ConfirmDialog
      modo="formulario"
      open={open}
      title="Nova série de parcelas"
      description="Cria de uma vez a Entrada (se houver) e cada parcela como contas “para receber”, com Vínculo ao cliente e o Financeiro como Responsável. Uma série sobre outra do mesmo cliente é recusada."
      // U-214: o plural certo ("Criar 1 parcela", "Criar 3 parcelas"), pela contagem da casca (U-064: "1.200 parcelas").
      confirmLabel={
        Number.isInteger(parcelas) && parcelas >= 1
          ? `Criar ${temEntrada ? "entrada + " : ""}${contagem(parcelas, "parcela", "parcelas")}`
          : "Criar série"
      }
      {...(faltando ? { confirmDisabledReason: faltando } : {})}
      onConfirm={() => {
        if (!cliente || !contatoDoCliente || parcela === undefined) return;
        const result = run((data, me) =>
          createReceivableSeries(
            data,
            me,
            {
              contactId: cliente.id,
              centroDeCusto: form.centroDeCusto,
              ...(form.empresa ? { empresa: form.empresa } : {}),
              ...(form.produto ? { produto: form.produto } : {}),
              ...(form.forma ? { forma: form.forma } : {}),
              ...(entrada !== undefined ? { valorEntrada: entrada, vencimentoEntrada: form.vencimentoEntrada } : {}),
              valorParcela: parcela,
              parcelas,
              primeiroVencimento: form.primeiroVencimento,
            },
            // Só para a execução local: o servidor descarta isto e confere o Contato em plataforma.contatos.
            { contatos: [{ id: cliente.id, nome: cliente.nome, estado: contatoDoCliente.estado, proprietarioId: contatoDoCliente.proprietarioId }], empresas: [] },
          ),
        );
        if (result.ok) {
          onCreated(result.value, cliente.nome);
          fechar();
        } else {
          setErro(result.error);
        }
      }}
      onCancel={fechar}
      wide
    >
      <div className="grid gap-3">
        {erro ? (
          <p
            role="alert"
            className="app-base rounded-[var(--r-controle)] px-3 py-2"
            style={{ background: "var(--erro-lavado)", color: "var(--erro)" }}
          >
            {erro}
          </p>
        ) : null}
        {/* U-214 — um campo só para o cliente: digita-se o nome e escolhe-se na lista que a api devolve. */}
        <Field label="Cliente" required hint="Um Contato do CRM: digite o nome para buscar.">
          {(id) => (
            <SeletorDeRegistro
              id={id}
              recurso="contatos"
              rotulo="Cliente"
              valor={cliente}
              onChange={(escolhido) => {
                setCliente(escolhido);
                setErro(null);
              }}
            />
          )}
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Centro de Custo">
            {(id) => <Select id={id} value={form.centroDeCusto} onChange={(centroDeCusto) => set({ centroDeCusto })} placeholder="Quem vendeu" options={opcoes.centro.map((o) => ({ value: o, label: o }))} />}
          </Field>
          <Field label="Empresa">
            {(id) => <Select id={id} value={form.empresa} onChange={(empresa) => set({ empresa })} placeholder="Quem fatura" options={opcoes.empresa.map((o) => ({ value: o, label: o }))} />}
          </Field>
          <Field label="Produto">
            {(id) => <Select id={id} value={form.produto} onChange={(produto) => set({ produto })} placeholder="Opcional" options={opcoes.produto.map((o) => ({ value: o, label: o }))} />}
          </Field>
          <Field label="Forma de recebimento">
            {(id) => <Select id={id} value={form.forma} onChange={(forma) => set({ forma })} placeholder="Opcional" options={opcoes.forma.map((o) => ({ value: o, label: o }))} />}
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoDeValor rotulo="Valor da entrada (R$)" valor={form.valorEntrada} onChange={(valorEntrada) => set({ valorEntrada })} ajuda="Em branco: sem entrada. Ex.: 1.234,50" />
          <Field label="Vencimento da entrada">
            {(id) => <input id={id} type="date" value={form.vencimentoEntrada} onChange={(event) => set({ vencimentoEntrada: event.target.value })} className="campo" />}
          </Field>
          <CampoDeValor rotulo="Valor de cada parcela (R$)" valor={form.valorParcela} onChange={(valorParcela) => set({ valorParcela })} ajuda="Ex.: 20.000,00" />
          <Field label="Número de parcelas">
            {(id) => <TextInput id={id} value={form.parcelas} onChange={(parcelas) => set({ parcelas })} type="number" />}
          </Field>
          <Field label="Vencimento da 1ª parcela">
            {(id) => <input id={id} type="date" value={form.primeiroVencimento} onChange={(event) => set({ primeiroVencimento: event.target.value })} className="campo" />}
          </Field>
        </div>
        {/* O total vem antes da prévia (U-214): no pé do corpo ele ficava meio escondido sob o rodapé. */}
        <p className="app-sm" style={{ color: "var(--texto-3)" }}>
          As parcelas seguintes vencem no mesmo dia dos meses seguintes. Total da série:{" "}
          <strong className="app-numero" style={{ color: "var(--texto)", fontWeight: 600 }}>
            {fmtMoeda.format(total)}
          </strong>
          .
        </p>
        {podeMostrarPreview ? (
          <div className="max-h-48 overflow-y-auto rounded-[var(--r-controle)] px-3" style={{ background: "var(--superficie-1)" }}>
            <dl>
              {entradaPreview ? (
                <RecordRow label={`Entrada · ${fmtDataCurta.format(entradaPreview.data)}`}>
                  <span className="app-numero">{fmtMoeda.format(entradaPreview.valor)}</span>
                </RecordRow>
              ) : null}
              {parcelasPreview.map((p) => (
                <RecordRow key={p.numero} label={`${p.numero}ª parcela · ${fmtDataCurta.format(p.data)}`}>
                  <span className="app-numero">{fmtMoeda.format(p.valor)}</span>
                </RecordRow>
              ))}
            </dl>
          </div>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}
