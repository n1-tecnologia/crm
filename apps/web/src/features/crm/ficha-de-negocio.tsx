"use client";

/**
 * A ficha nova de Negócio (D-04): enxuta, sobre o que a 007 guarda — os dados
 * do Negócio, o dono (Empresa OU Contato), a Etapa e o Funil, o encerramento —
 * e o ciclo de vida do D-06 (Arquivar, Excluir = Lixeira, Restaurar, Excluir
 * permanentemente) com as recusas visíveis por `MensagemDeRecusa`.
 *
 * O que a 007 NÃO guarda não aparece aqui, nem desabilitado, nem como "em
 * breve" (D-02): Vínculos Contato-Negócio N:N e papéis, Tags, Comentários,
 * Anexos, Notas, Requisitos de entrada e temperatura. O Negócio mostra a sua
 * Empresa ou o seu Contato, um só. Desde a segunda passada (U-115) a ficha tem
 * a seção Atividades, a linha do tempo do Negócio (`useAtividades`): o que o
 * modelo antigo registrou, inclusive as mudanças de Etapa, e o que o novo
 * registrar.
 *
 * Cada gesto é uma rota: editar é `PATCH /negocios/:id` só com o que mudou
 * (`validarEdicao` antes, a mesma função do serviço); trocar a Etapa ou o
 * Funil é `POST …/mover` (`validarMovimento` antes — trocar de Funil exige a
 * Etapa do Funil novo, RN-FUN-15); ganhar, perder e reabrir passam pelo
 * `DialogoDeEncerramento`, que aplica as Regras do Funil (D-05). Só um Negócio
 * `ativo` se edita, move ou encerra (RN-NEG-16): arquivado ou na lixeira a
 * ficha é só leitura e o cabeçalho só restaura ou exclui. Reabrir um `ganho` é
 * de quem administra (RN-NEG-10, D-14): a tela desliga o botão com a frase e
 * quem barra de verdade é o backend.
 *
 * O CABEÇALHO (WP5 do pente fino, escritor-C-10): "Marcar como ganho" é a
 * primária e "Marcar como perdido" a secundária, sempre à vista (eram o fim da
 * ficha, abaixo da dobra); encerrado, "Reabrir"; fora do `ativo`, "Restaurar".
 * Arquivar e, no fim, em vermelho, Excluir moram no ⋯ "Ações de {título}"
 * (`useCicloDeVidaDoRegistro`). "Trocar cliente" e "Mudar de Funil" abrem
 * diálogos (crm-48: os formulários abriam fora da vista). "Cliente", não
 * "Dono": a ficha já tem o Proprietário, e "dono" é sinônimo proibido (§21). Na
 * Lixeira só o selo dela aparece, sem a situação (escritor-C-15).
 *
 * A ficha recebe o `NegocioDetalhado` pronto (a página lê por `useNegocio`) e
 * toda gravação passa pelas mutações de `dados/crm/negocios.ts`, que revalidam
 * `/negocios`, `/funis`, `/contatos` e `/empresas` — o dado novo volta pela
 * mesma prop. O Toast "Negócio criado." viaja com a navegação (`marcarChegada`
 * em quem cria) e esta ficha o acende ao chegar.
 *
 * Todo texto vindo da api é renderizado como texto React (escapado); links
 * saem de rota fixa + id; nada de `dangerouslySetInnerHTML` (T-07-34).
 */

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import type { SituacaoNegocio } from "@n1/dominio/crm/comum";
import {
  probabilidadeEfetiva,
  validarEdicao,
  validarMovimento,
  type EdicaoDeNegocio,
  type NegocioDetalhado,
} from "@n1/dominio/crm/negocios";
import { actorLabel } from "@n1/dominio/derive";
import { useAtividades } from "@/dados/crm/atividades";
import type { ErroDeApi } from "@/dados/crm/cliente-crm";
import { useFunil, useFunis } from "@/dados/crm/funis";
import {
  arquivarNegocio,
  editarNegocio,
  enviarNegocioParaLixeira,
  excluirNegocioPermanentemente,
  moverNegocio,
  restaurarNegocio,
  valorDigitadoParaDecimal,
} from "@/dados/crm/negocios";
import { useNomeDoMembro, usePodeNoCrm } from "@/dados/crm/sessao";
import { useData } from "@/dados/store";
import { MensagemDeRecusa, seloDoEstado, useCicloDeVidaDoRegistro } from "@/features/crm/ciclo-de-vida";
import { civilParaDataDigitada } from "@/features/crm/data-digitada";
import { DialogoDeEncerramento, type ModoDeEncerramento } from "@/features/crm/dialogo-de-encerramento";
import { comoErroDeApi } from "@/features/crm/formulario-de-contato";
import {
  dataDigitadaParaCivil,
  FUNIS_ATIVOS,
  MENSAGEM_DA_DATA,
  MENSAGEM_DA_PROBABILIDADE,
  MENSAGEM_DO_VALOR,
  type DonoDoNegocio,
} from "@/features/crm/formulario-de-negocio";
import { SeletorDeProprietario } from "@/features/crm/seletor-de-proprietario";
import { SeletorDeRegistro, type RegistroEscolhido } from "@/features/crm/seletor-de-registro";
import { consumirChegada, lerChegada, marcarChegada } from "@/features/shell/recente";
import {
  AcoesDoCabecalho,
  ActivityTimeline,
  atividadesSemCodigo,
  AvisosFlutuantes,
  Button,
  ConfirmDialog,
  CorpoDeTela,
  EmptyState,
  EsqueletoDeLinhas,
  Field,
  motivoSemCodigo,
  PageHeader,
  Painel,
  Pilula,
  Section,
  Segmentos,
  Select,
  StateSeal,
  TextArea,
  TextInput,
  Toast,
  limparTextoDoDominio,
  type AcaoDoCabecalho,
} from "@/features/shell/ui";
import { useFormat } from "@/features/shell/use-format";

type Negocio = NegocioDetalhado["negocio"];

/**
 * Executa uma gravação: limpa os avisos, mostra o sucesso, ou a recusa. Devolve se deu certo.
 * `aoRecusar` pode tomar a recusa para si (devolvendo `true`): a tela não a repete em `Toast`.
 */
type Agir = (acao: () => Promise<unknown>, sucesso?: string, aoRecusar?: (erro: ErroDeApi) => boolean) => Promise<boolean>;

/** A situação do Negócio no vocabulário de cor do sistema: `perdido` não é vermelho. */
const PILULA_DA_SITUACAO: Record<SituacaoNegocio, { readonly rotulo: string; readonly cor: string }> = {
  aberto: { rotulo: "Aberto", cor: "var(--cor-neg-aberto)" },
  ganho: { rotulo: "Ganho", cor: "var(--cor-neg-ganho)" },
  perdido: { rotulo: "Perdido", cor: "var(--cor-neg-perdido)" },
};

/** O Toast de sucesso de cada encerramento (UI-SPEC, "Mensagens de sucesso"). */
const AVISO_DO_MODO: Record<ModoDeEncerramento, string> = {
  ganhar: "Negócio marcado como ganho.",
  perder: "Negócio marcado como perdido.",
  reabrir: "Negócio reaberto.",
};

const MOTIVO_SEM_TITULO = "Informe o título do Negócio.";
const NADA_PARA_SALVAR = "Nada para salvar.";

function LinhaDeDado({ rotulo, children }: { readonly rotulo: string; readonly children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <dt className="app-meta shrink-0">{rotulo}</dt>
      <dd className="app-base min-w-0 break-words text-right" style={{ color: "var(--texto)" }}>
        {children}
      </dd>
    </div>
  );
}

// ── Edição (PATCH só com o que mudou) ───────────────────────────────────────

interface ValoresDeEdicao {
  readonly titulo: string;
  readonly objeto: string;
  readonly descricao: string;
  readonly valor: string;
  readonly moeda: string;
  readonly probabilidade: string;
  readonly dataPrevista: string;
  readonly origem: string;
  readonly proprietarioId: string;
}

type ErrosDeEdicao = Partial<Record<"titulo" | "valor" | "moeda" | "probabilidade" | "dataPrevistaFechamento" | "geral", string>>;

type ResultadoDaEdicao = { readonly ok: true; readonly edicao: EdicaoDeNegocio } | { readonly ok: false; readonly erros: ErrosDeEdicao };

function valoresDeEdicao(negocio: Negocio): ValoresDeEdicao {
  return {
    titulo: negocio.titulo,
    objeto: negocio.objeto ?? "",
    descricao: negocio.descricao ?? "",
    valor: negocio.valor === null ? "" : negocio.valor.replace(".", ","),
    moeda: negocio.moeda,
    probabilidade: negocio.probabilidade === null ? "" : String(negocio.probabilidade),
    dataPrevista: negocio.dataPrevistaFechamento ? civilParaDataDigitada(negocio.dataPrevistaFechamento) : "",
    origem: negocio.origem ?? "",
    proprietarioId: negocio.proprietarioId,
  };
}

/** O campo do `OperationResult` do domínio → o campo da tela. */
function campoDe(campo: string | undefined): keyof ErrosDeEdicao {
  if (campo === "titulo" || campo === "valor" || campo === "moeda" || campo === "probabilidade" || campo === "dataPrevistaFechamento") return campo;
  return "geral";
}

/**
 * O corpo de `PATCH /negocios/:id`: só o que mudou em relação ao Negócio, com
 * `null` para o que foi apagado. Valor à brasileira vira texto decimal; a
 * pré-validação é a do domínio (`validarEdicao`), a mesma que o endpoint aplica.
 */
export function montarEdicaoDeNegocio(negocio: Negocio, valores: ValoresDeEdicao): ResultadoDaEdicao {
  const erros: ErrosDeEdicao = {};
  const edicao: { -readonly [K in keyof EdicaoDeNegocio]?: EdicaoDeNegocio[K] } = {};

  const titulo = valores.titulo.trim();
  if (titulo === "") erros.titulo = MOTIVO_SEM_TITULO;
  else if (titulo !== negocio.titulo) edicao.titulo = titulo;

  for (const chave of ["objeto", "descricao", "origem"] as const) {
    const texto = valores[chave].trim();
    if (texto !== (negocio[chave] ?? "")) edicao[chave] = texto === "" ? null : texto;
  }

  const valorTexto = valores.valor.trim();
  if (valorTexto === "") {
    if (negocio.valor !== null) edicao.valor = null;
  } else {
    const decimal = valorDigitadoParaDecimal(valorTexto);
    if (decimal === undefined) erros.valor = MENSAGEM_DO_VALOR;
    else if (decimal !== negocio.valor) edicao.valor = decimal;
  }

  const moeda = valores.moeda.trim().toUpperCase();
  if (moeda !== negocio.moeda) edicao.moeda = moeda;

  const probabilidadeTexto = valores.probabilidade.trim();
  if (probabilidadeTexto === "") {
    if (negocio.probabilidade !== null) edicao.probabilidade = null;
  } else {
    const numero = Number(probabilidadeTexto);
    if (!Number.isInteger(numero) || numero < 0 || numero > 100) erros.probabilidade = MENSAGEM_DA_PROBABILIDADE;
    else if (numero !== negocio.probabilidade) edicao.probabilidade = numero;
  }

  const dataTexto = valores.dataPrevista.trim();
  if (dataTexto === "") {
    if (negocio.dataPrevistaFechamento !== null) edicao.dataPrevistaFechamento = null;
  } else {
    const civil = dataDigitadaParaCivil(dataTexto);
    if (civil === undefined) erros.dataPrevistaFechamento = MENSAGEM_DA_DATA;
    else if (civil !== negocio.dataPrevistaFechamento) edicao.dataPrevistaFechamento = civil;
  }

  if (valores.proprietarioId !== "" && valores.proprietarioId !== negocio.proprietarioId) edicao.proprietarioId = valores.proprietarioId;

  if (Object.keys(erros).length > 0) return { ok: false, erros };

  const validacao = validarEdicao(negocio, edicao);
  if (!validacao.ok) {
    const errosDoDominio: ErrosDeEdicao = {};
    // U-064: a frase do domínio sem o código da regra ("(RN-NEG-16)").
    errosDoDominio[campoDe(validacao.field)] = limparTextoDoDominio(validacao.error);
    return { ok: false, erros: errosDoDominio };
  }
  return { ok: true, edicao };
}

const ORDEM_DOS_MOTIVOS: readonly (keyof ErrosDeEdicao)[] = ["titulo", "valor", "moeda", "probabilidade", "dataPrevistaFechamento", "geral"];

function motivoParaNaoSalvar(montado: ResultadoDaEdicao): string | undefined {
  if (montado.ok) return Object.keys(montado.edicao).length === 0 ? NADA_PARA_SALVAR : undefined;
  for (const campo of ORDEM_DOS_MOTIVOS) {
    const motivo = montado.erros[campo];
    if (motivo !== undefined) return motivo;
  }
  return undefined;
}

function CampoDeTexto({
  rotulo,
  valor,
  onChange,
  erro,
  placeholder,
  required = false,
}: {
  readonly rotulo: string;
  readonly valor: string;
  readonly onChange: (texto: string) => void;
  readonly erro?: string | undefined;
  readonly placeholder?: string;
  readonly required?: boolean;
}) {
  return (
    <Field label={rotulo} required={required} {...(erro ? { error: erro } : {})}>
      {(id) => (
        <TextInput id={id} value={valor} onChange={onChange} invalid={erro !== undefined} required={required} {...(placeholder ? { placeholder } : {})} />
      )}
    </Field>
  );
}

/** "Editar Negócio": os escalares. O cliente, a Etapa, o Funil e o encerramento ficam nas seções próprias. */
function DialogoDeEdicao({ negocio, onFechar, agir }: { readonly negocio: Negocio; readonly onFechar: () => void; readonly agir: Agir }) {
  const [valores, setValores] = useState<ValoresDeEdicao>(() => valoresDeEdicao(negocio));
  const [salvando, setSalvando] = useState(false);

  const montado = montarEdicaoDeNegocio(negocio, valores);
  const erros: ErrosDeEdicao = montado.ok ? {} : montado.erros;
  const motivo = salvando ? "Gravando o Negócio…" : motivoParaNaoSalvar(montado);

  const salvar = async () => {
    if (!montado.ok || Object.keys(montado.edicao).length === 0) return;
    setSalvando(true);
    const deuCerto = await agir(() => editarNegocio(negocio.id, montado.edicao), "Alterações salvas.");
    setSalvando(false);
    if (deuCerto) onFechar();
  };

  const mudar = (parte: Partial<ValoresDeEdicao>) => setValores((atual) => ({ ...atual, ...parte }));

  return (
    <ConfirmDialog
      modo="formulario"
      open
      wide
      title="Editar Negócio"
      description="O cliente, a Etapa e o Funil ficam nas seções próprias; ganhar, perder e reabrir, no cabeçalho."
      confirmLabel="Salvar alterações"
      {...(motivo ? { confirmDisabledReason: motivo } : {})}
      onConfirm={() => void salvar()}
      onCancel={onFechar}
    >
      {erros.geral ? (
        <p role="alert" className="app-base mb-3 rounded-[var(--r-controle)] px-3 py-2" style={{ background: "var(--erro-lavado)", color: "var(--erro)" }}>
          {erros.geral}
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <CampoDeTexto rotulo="Título" valor={valores.titulo} onChange={(titulo) => mudar({ titulo })} erro={erros.titulo} required />
        </div>
        <CampoDeTexto rotulo="Objeto" valor={valores.objeto} onChange={(objeto) => mudar({ objeto })} placeholder="O que está sendo vendido" />
        <CampoDeTexto rotulo="Origem" valor={valores.origem} onChange={(origem) => mudar({ origem })} />
        <CampoDeTexto rotulo="Valor" valor={valores.valor} onChange={(valor) => mudar({ valor })} erro={erros.valor} placeholder="0,00" />
        <CampoDeTexto rotulo="Moeda" valor={valores.moeda} onChange={(moeda) => mudar({ moeda })} erro={erros.moeda} placeholder="BRL" />
        <CampoDeTexto
          rotulo="Probabilidade (%)"
          valor={valores.probabilidade}
          onChange={(probabilidade) => mudar({ probabilidade })}
          erro={erros.probabilidade}
          placeholder="A da Etapa, se vazio"
        />
        <CampoDeTexto
          rotulo="Data prevista de fechamento"
          valor={valores.dataPrevista}
          onChange={(dataPrevista) => mudar({ dataPrevista })}
          erro={erros.dataPrevistaFechamento}
          placeholder="DD/MM/AAAA"
        />
        <Field label="Proprietário">
          {(id) => <SeletorDeProprietario id={id} valor={valores.proprietarioId} onChange={(proprietarioId) => mudar({ proprietarioId })} rotuloVazio={null} />}
        </Field>
        <div className="sm:col-span-2">
          <Field label="Descrição">{(id) => <TextArea id={id} value={valores.descricao} onChange={(descricao) => mudar({ descricao })} />}</Field>
        </div>
      </div>
    </ConfirmDialog>
  );
}

// ── Cliente: Empresa OU Contato ─────────────────────────────────────────────

/**
 * "Trocar o cliente" num diálogo (crm-48): o formulário abria embaixo da seção,
 * com o rótulo do botão virando "Cancelar". A recusa da api fica no diálogo.
 * "Cliente" e não "Dono": a ficha já tem o Proprietário (o Membro), e "dono" é
 * um sinônimo proibido pelo glossário (PADRÕES §21).
 */
function DialogoDeCliente({ detalhado, onFechar, agir }: { readonly detalhado: NegocioDetalhado; readonly onFechar: () => void; readonly agir: Agir }) {
  const { negocio, empresa, contato } = detalhado;
  const [tipo, setTipo] = useState<DonoDoNegocio>(empresa ? "empresa" : "contato");
  const [escolhido, setEscolhido] = useState<RegistroEscolhido | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [recusa, setRecusa] = useState<ErroDeApi | Error | null>(null);

  const salvar = async () => {
    if (escolhido === null) return;
    // Trocar o cliente manda os dois: o novo e o outro como `null` (`negocios_dono_ck`).
    const edicao: EdicaoDeNegocio = tipo === "empresa" ? { empresaId: escolhido.id, contatoId: null } : { contatoId: escolhido.id, empresaId: null };
    const validacao = validarEdicao(negocio, edicao);
    if (!validacao.ok) {
      setRecusa(new Error(limparTextoDoDominio(validacao.error)));
      return;
    }
    setRecusa(null);
    setSalvando(true);
    const deuCerto = await agir(() => editarNegocio(negocio.id, edicao), "Cliente salvo.", (erro) => {
      setRecusa(erro);
      return true;
    });
    setSalvando(false);
    if (deuCerto) onFechar();
  };

  const rotuloDaBusca = tipo === "empresa" ? "Buscar Empresa" : "Buscar Contato";
  const motivo = salvando ? "Gravando o Negócio…" : escolhido === null ? (tipo === "empresa" ? "Escolha a Empresa." : "Escolha o Contato.") : undefined;

  return (
    <ConfirmDialog
      modo="formulario"
      open
      wide
      title="Trocar o cliente"
      description={`O cliente de “${negocio.titulo}” é uma Empresa ou um Contato, um só.`}
      confirmLabel="Salvar cliente"
      {...(motivo ? { confirmDisabledReason: motivo } : {})}
      confirmCarregando={salvando}
      onConfirm={() => void salvar()}
      onCancel={onFechar}
    >
      <div className="grid gap-3">
        <MensagemDeRecusa erro={recusa} onFechar={() => setRecusa(null)} />
        <Segmentos
          rotulo="Tipo do cliente"
          opcoes={[
            { valor: "empresa", rotulo: "Empresa" },
            { valor: "contato", rotulo: "Contato" },
          ]}
          valor={tipo}
          aoTrocar={(novo) => {
            setTipo(novo);
            setEscolhido(null);
          }}
        />
        <Field label={rotuloDaBusca}>
          {(id) =>
            tipo === "empresa" ? (
              <SeletorDeRegistro id={id} recurso="empresas" rotulo={rotuloDaBusca} valor={escolhido} onChange={setEscolhido} {...(empresa ? { excluirIds: [empresa.id] } : {})} />
            ) : (
              <SeletorDeRegistro id={id} recurso="contatos" rotulo={rotuloDaBusca} valor={escolhido} onChange={setEscolhido} {...(contato ? { excluirIds: [contato.id] } : {})} />
            )
          }
        </Field>
      </div>
    </ConfirmDialog>
  );
}

function SecaoDoCliente({
  detalhado,
  podeEditar,
  motivo,
  onTrocar,
}: {
  readonly detalhado: NegocioDetalhado;
  readonly podeEditar: boolean;
  readonly motivo: string | undefined;
  readonly onTrocar: () => void;
}) {
  const { empresa, contato } = detalhado;
  // Fechamento · Frente B (U-272): o selo concorda com quem é o cliente ("Empresa arquivada", "Contato arquivado").
  const cliente = empresa
    ? { rotulo: "Empresa", href: `/crm/empresas/${empresa.id}`, nome: empresa.nome, estado: empresa.estado, genero: "feminino" as const }
    : contato
      ? { rotulo: "Contato", href: `/crm/contatos/${contato.id}`, nome: contato.nome, estado: contato.estado, genero: "masculino" as const }
      : null;

  return (
    <Section
      title="Cliente"
      action={
        podeEditar ? (
          <Button size="sm" onClick={onTrocar} {...(motivo ? { disabled: true, disabledReason: motivo } : {})}>
            Trocar cliente
          </Button>
        ) : undefined
      }
    >
      <Painel className="px-4 py-2">
        {cliente ? (
          <>
            <p className="app-meta pt-1">{cliente.rotulo}</p>
            <p className="flex items-center gap-2 py-1">
              <Link href={cliente.href} className="app-base underline" style={{ color: "var(--texto)" }}>
                {cliente.nome}
              </Link>
              {cliente.estado !== "ativo" ? <StateSeal state={seloDoEstado(cliente.estado)} genero={cliente.genero} /> : null}
            </p>
          </>
        ) : (
          <p className="app-base py-1">Este Negócio está sem cliente.</p>
        )}
      </Painel>
    </Section>
  );
}

// ── Etapa e Funil (POST …/mover) ────────────────────────────────────────────

/** "Mudar de Funil" num diálogo (crm-48): o formulário abria abaixo da dobra, sem rolar até ele. */
function DialogoDeMudarDeFunil({
  detalhado,
  motivo,
  onFechar,
  agir,
}: {
  readonly detalhado: NegocioDetalhado;
  readonly motivo: string | undefined;
  readonly onFechar: () => void;
  readonly agir: Agir;
}) {
  const { negocio, funil } = detalhado;
  const [funilDestinoId, setFunilDestinoId] = useState("");
  const [etapaDestinoId, setEtapaDestinoId] = useState("");
  const [movendo, setMovendo] = useState(false);
  const [recusa, setRecusa] = useState<ErroDeApi | null>(null);

  // Os Funis ativos (menos este) e as Etapas do escolhido; montado só com o diálogo aberto.
  const funis = useFunis(FUNIS_ATIVOS);
  const funilDestino = useFunil(funilDestinoId !== "" ? funilDestinoId : undefined);
  const destinos = (funis.data?.itens ?? []).filter((item) => item.funil.estado === "ativo" && item.funil.id !== funil.id);
  const etapasDoDestino = funilDestino.data?.funil.id === funilDestinoId ? [...funilDestino.data.etapas].sort((a, b) => a.ordem - b.ordem) : [];

  // Trocar de Funil exige a Etapa do Funil novo (RN-FUN-15): sem ela, o botão diz o porquê.
  const validacaoDaTroca =
    funilDestinoId === ""
      ? { ok: false as const, error: "Escolha o Funil de destino." }
      : validarMovimento({
          negocio,
          funilDestino: { id: funilDestinoId, estado: "ativo" },
          ...(etapaDestinoId !== "" ? { etapaDestino: { id: etapaDestinoId, funilId: funilDestinoId } } : {}),
        });
  // U-064: a frase de `validarMovimento` sem o código da regra (era "(RN-FUN-15)" no motivo do botão).
  const motivoParaNaoTrocar = movendo ? "Movendo o Negócio…" : (motivo ?? (validacaoDaTroca.ok ? undefined : limparTextoDoDominio(validacaoDaTroca.error)));

  const moverParaFunil = async () => {
    if (!validacaoDaTroca.ok) return;
    setRecusa(null);
    setMovendo(true);
    const deuCerto = await agir(() => moverNegocio(negocio.id, { funilId: funilDestinoId, etapaId: etapaDestinoId }), undefined, (erro) => {
      setRecusa(erro);
      return true;
    });
    setMovendo(false);
    if (deuCerto) onFechar();
  };

  return (
    <ConfirmDialog
      modo="formulario"
      open
      wide
      title="Mudar de Funil"
      description="O Negócio sai deste Funil e entra na Etapa escolhida do outro."
      confirmLabel="Mover para o Funil"
      {...(motivoParaNaoTrocar ? { confirmDisabledReason: motivoParaNaoTrocar } : {})}
      confirmCarregando={movendo}
      onConfirm={() => void moverParaFunil()}
      onCancel={onFechar}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <MensagemDeRecusa erro={recusa} onFechar={() => setRecusa(null)} />
        </div>
        <Field label="Funil de destino" required>
          {(id) => (
            <Select
              id={id}
              value={funilDestinoId}
              placeholder={funis.data === undefined && !funis.error ? "Carregando…" : "Escolher o Funil"}
              options={destinos.map((item) => ({ value: item.funil.id, label: item.funil.nome, ...(item.funil.padrao ? { detail: "padrão" } : {}) }))}
              onChange={(valor) => {
                setFunilDestinoId(valor);
                setEtapaDestinoId("");
              }}
            />
          )}
        </Field>
        <Field label="Etapa de destino" required>
          {(id) => (
            <Select
              id={id}
              value={etapaDestinoId}
              placeholder="Escolher a Etapa"
              options={etapasDoDestino.map((item) => ({ value: item.id, label: item.nome, detail: `${item.probabilidadePadrao}%` }))}
              onChange={setEtapaDestinoId}
              disabled={funilDestinoId === "" || etapasDoDestino.length === 0}
              disabledReason={funilDestinoId === "" ? "Escolha o Funil de destino antes." : "Carregando as Etapas…"}
            />
          )}
        </Field>
      </div>
    </ConfirmDialog>
  );
}

function SecaoDeEtapa({
  detalhado,
  podeMover,
  motivo,
  agir,
  recusar,
  onMudarDeFunil,
}: {
  readonly detalhado: NegocioDetalhado;
  /** Negócio `aberto` e `ativo` (RN-NEG-04/16): fora disso a Etapa só se lê. */
  readonly podeMover: boolean;
  readonly motivo: string | undefined;
  readonly agir: Agir;
  /** Uma recusa do domínio, antes da api, no mesmo lugar das recusas da api. */
  readonly recusar: (frase: string) => void;
  readonly onMudarDeFunil: () => void;
}) {
  const { negocio, funil, etapa } = detalhado;
  const etapas = [...detalhado.etapasDoFunil].sort((a, b) => a.ordem - b.ordem);
  const [movendo, setMovendo] = useState(false);
  const desligado = motivo ? { disabled: true, disabledReason: motivo } : {};

  /** Trocar a Etapa dentro do Funil: a mesma `validarMovimento` do serviço, e depois `POST …/mover`. */
  const moverParaEtapa = async (etapaId: string) => {
    if (etapaId === negocio.etapaId) return;
    const validacao = validarMovimento({ negocio, funilDestino: { id: funil.id, estado: funil.estado }, etapaDestino: { id: etapaId, funilId: funil.id } });
    if (!validacao.ok) {
      recusar(limparTextoDoDominio(validacao.error));
      return;
    }
    setMovendo(true);
    await agir(() => moverNegocio(negocio.id, { etapaId }));
    setMovendo(false);
  };

  return (
    <Section
      title="Etapa"
      action={
        podeMover ? (
          <Button size="sm" onClick={onMudarDeFunil} {...desligado}>
            Mudar de Funil
          </Button>
        ) : undefined
      }
    >
      <Painel className="p-4">
        {podeMover ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Funil">{(id) => <p id={id} className="app-base py-2">{funil.nome}</p>}</Field>
            <Field label="Etapa">
              {(id) => (
                <Select
                  id={id}
                  value={negocio.etapaId}
                  options={etapas.map((item) => ({ value: item.id, label: item.nome }))}
                  onChange={(etapaId) => void moverParaEtapa(etapaId)}
                  disabled={motivo !== undefined || movendo}
                  {...(motivo ? { disabledReason: motivo } : movendo ? { disabledReason: "Movendo o Negócio…" } : {})}
                />
              )}
            </Field>
          </div>
        ) : (
          <dl>
            <LinhaDeDado rotulo="Funil">{funil.nome}</LinhaDeDado>
            <LinhaDeDado rotulo={negocio.situacao === "aberto" ? "Etapa" : "Última Etapa"}>{etapa.nome}</LinhaDeDado>
          </dl>
        )}
      </Painel>
    </Section>
  );
}

// ── Encerramento (o registro; os gestos moram no cabeçalho) ─────────────────

/** O que o encerramento registrou. Ganhar, Perder e Reabrir estão no cabeçalho, sempre à vista (escritor-C-10). */
function SecaoDeEncerramento({ detalhado }: { readonly detalhado: NegocioDetalhado }) {
  const fmt = useFormat();
  const { negocio } = detalhado;
  if (negocio.situacao === "aberto") return null;
  const motivo = negocio.situacao === "ganho" ? negocio.motivoGanho : negocio.motivoPerda;
  return (
    <Section title="Encerramento">
      <Painel className="p-4">
        <dl>
          <LinhaDeDado rotulo={negocio.situacao === "ganho" ? "Motivo do ganho" : "Motivo da perda"}>{motivo ?? "não informado"}</LinhaDeDado>
          <LinhaDeDado rotulo="Nota de encerramento">{negocio.notaEncerramento ?? "não informado"}</LinhaDeDado>
          <LinhaDeDado rotulo="Encerrado em">{negocio.encerradoEm ? fmt.instant(negocio.encerradoEm) : "não informado"}</LinhaDeDado>
        </dl>
      </Painel>
    </Section>
  );
}

// ── Atividades (segunda passada, U-115) ─────────────────────────────────────

const ATIVIDADES_POR_VEZ = 10;

/**
 * O que já aconteceu com o Negócio (U-115: a ficha não tinha histórico nenhum). É a linha do tempo de
 * `useAtividades({ tipo: "deal", id })`, as duas fontes de Atividade (o modelo antigo, já hidratado, e
 * `GET /atividades`, que filtra pelo objeto), a mais recente primeiro, de 10 em 10. As mudanças de Etapa que o
 * modelo antigo registrou aparecem aqui; as do modelo novo, quando a api passar a registrá-las (as Notas do
 * Negócio também dependem dela). O detalhe sai sem o código de regra que o domínio grava nele.
 */
function SecaoDeAtividades({ negocioId }: { readonly negocioId: string }) {
  const fmt = useFormat();
  const state = useData((data) => data);
  const { atividades, carregando, erro, tentarDeNovo } = useAtividades({ tipo: "deal", id: negocioId });
  const [visiveis, setVisiveis] = useState(ATIVIDADES_POR_VEZ);
  const registros = atividadesSemCodigo(atividades);

  const corpo = () => {
    if (registros.length === 0) {
      if (carregando) return <EsqueletoDeLinhas quantidade={2} />;
      // A leitura falhou e não há nada do modelo antigo: não se sabe se há Atividade, então a seção não diz que não há
      // (afirmava "Nenhuma Atividade" ao lado do aviso de falha). Só o aviso, com o "Tentar de novo".
      if (erro) {
        return (
          <EmptyState
            compact
            title="Não foi possível carregar o histórico agora."
            hint="Pode ser o servidor ou a conexão."
            action={
              <Button size="sm" onClick={tentarDeNovo}>
                Tentar de novo
              </Button>
            }
          />
        );
      }
      return <EmptyState compact title="Nenhuma Atividade registrada neste Negócio." />;
    }
    return (
      <>
        <ActivityTimeline
          entries={registros.slice(0, visiveis).map((registro) => ({
            id: registro.id,
            at: fmt.instant(registro.at),
            actorName: actorLabel(state, registro.actor),
            actorKind: registro.actor.kind,
            ...(registro.delegate ? { delegateName: actorLabel(state, registro.delegate) } : {}),
            action: registro.action,
            ...(registro.before ? { before: registro.before } : {}),
            ...(registro.after ? { after: registro.after } : {}),
            ...(registro.detail ? { detail: registro.detail } : {}),
          }))}
        />
        {visiveis < registros.length ? (
          <div className="mt-3">
            <Button variant="ghost" size="sm" onClick={() => setVisiveis((quantas) => quantas + ATIVIDADES_POR_VEZ)}>
              {`Mostrar mais ${Math.min(ATIVIDADES_POR_VEZ, registros.length - visiveis)}`}
            </Button>
          </div>
        ) : null}
      </>
    );
  };

  return (
    <Section title="Atividades" {...(registros.length > 0 ? { count: registros.length } : {})}>
      {/* Com parte do histórico à vista (o modelo antigo), a falha da leitura diz que ele está incompleto. */}
      {erro && registros.length > 0 ? (
        <p className="app-meta mb-2 flex flex-wrap items-center gap-2" role="status">
          <span>Não foi possível carregar todo o histórico agora.</span>
          <Button variant="link" size="sm" onClick={tentarDeNovo}>
            Tentar de novo
          </Button>
        </p>
      ) : null}
      {corpo()}
    </Section>
  );
}

// ── A ficha ─────────────────────────────────────────────────────────────────

/**
 * Por que este Negócio não pode ser restaurado, conhecido antes do clique
 * (§10): as duas regras que a api aplica ao Negócio ABERTO (RN-NEG-18, a
 * Empresa na Lixeira; INV-NEG-03, o Funil fora do ativo), na ordem dela e com
 * a frase dela. A ficha já tem o estado dos dois; um encerrado restaura sempre.
 * A Empresa só se restaura pela ficha dela: o Negócio fora do ativo não troca de
 * cliente, então a frase não oferece a troca.
 */
export function motivoParaNaoRestaurarONegocio(detalhado: NegocioDetalhado): string | undefined {
  const { negocio, empresa, funil } = detalhado;
  if (negocio.estado === "ativo" || negocio.situacao !== "aberto") return undefined;
  // U-064: "está na lixeira" em minúscula, como em toda a interface (o Contato, a Conversa, o domínio das notas).
  if (empresa?.estado === "na_lixeira") return "A Empresa deste Negócio está na lixeira. Restaure a Empresa antes.";
  if (funil.estado === "na_lixeira") return "O Funil deste Negócio está na lixeira. Restaure o Funil antes.";
  if (funil.estado !== "ativo") return "O Funil deste Negócio está arquivado. Restaure o Funil antes.";
  return undefined;
}

export function FichaDeNegocio({ negocioId, detalhado }: { readonly negocioId: string; readonly detalhado: NegocioDetalhado }) {
  const { negocio, funil, etapa } = detalhado;
  const router = useRouter();
  const pathname = usePathname();
  const fmt = useFormat();
  const nomeDoMembro = useNomeDoMembro();
  const [editando, setEditando] = useState(false);
  const [trocandoCliente, setTrocandoCliente] = useState(false);
  const [mudandoDeFunil, setMudandoDeFunil] = useState(false);
  const [dialogo, setDialogo] = useState<ModoDeEncerramento | null>(null);
  // "Criar e abrir": o Toast "Negócio criado." viaja com a navegação e esta ficha o acende ao chegar.
  const [aviso, setAviso] = useState<string | null>(() => lerChegada(pathname));
  const [recusa, setRecusa] = useState<ErroDeApi | Error | null>(null);
  useEffect(() => {
    consumirChegada(pathname);
  }, [pathname]);

  // D-14: o que o Papel não alcança fica desligado com o motivo; quem barra de verdade é o backend.
  const semEditar = usePodeNoCrm("editar", "negocio");
  const semMover = usePodeNoCrm("mover", "negocio");
  const semGanhar = usePodeNoCrm("ganhar", "negocio");
  const semPerder = usePodeNoCrm("perder", "negocio");
  // O motivo do Papel sem o código da regra ("(RN-NEG-10)").
  const semReabrir = motivoSemCodigo(usePodeNoCrm("reabrir", "negocio", { situacao: negocio.situacao }));

  const ativo = negocio.estado === "ativo";
  const aberto = negocio.situacao === "aberto";
  const pilula = PILULA_DA_SITUACAO[negocio.situacao];
  const probabilidade = probabilidadeEfetiva(negocio, etapa);
  const ajustada = aberto && negocio.probabilidade !== null;
  // A volta ao quadro leva o Funil deste Negócio (escritor-C-11): o quadro não cai no Funil padrão.
  const quadroDoFunil = `/crm/negocios?funil=${encodeURIComponent(funil.id)}`;

  const agir: Agir = async (acao, sucesso, aoRecusar) => {
    setRecusa(null);
    setAviso(null);
    try {
      await acao();
      if (sucesso) setAviso(sucesso);
      return true;
    } catch (falha) {
      const erro = comoErroDeApi(falha, "Não foi possível concluir a ação. Tente de novo.");
      if (!aoRecusar?.(erro)) setRecusa(erro);
      return false;
    }
  };

  const concluirDialogo = (modo: ModoDeEncerramento) => {
    setDialogo(null);
    setRecusa(null);
    setAviso(AVISO_DO_MODO[modo]);
  };

  const ciclo = useCicloDeVidaDoRegistro({
    tipo: "negocio",
    estado: negocio.estado,
    rotulo: negocio.titulo,
    motivoSemPermissao: semEditar,
    motivoParaNaoRestaurar: motivoParaNaoRestaurarONegocio(detalhado),
    onArquivar: () => void agir(() => arquivarNegocio(negocioId), `${negocio.titulo} arquivado.`),
    onRestaurar: () => void agir(() => restaurarNegocio(negocioId), `${negocio.titulo} restaurado.`),
    enviarParaLixeira: () => enviarNegocioParaLixeira(negocioId),
    aoEnviarParaLixeira: () => {
      setRecusa(null);
      setAviso(`${negocio.titulo} foi para a Lixeira.`);
    },
    excluirPermanentemente: () => excluirNegocioPermanentemente(negocioId),
    aoExcluirPermanentemente: () => {
      // A ficha some: o aviso viaja com a navegação até a Lixeira do quadro (escritor-C-14).
      marcarChegada("/crm/negocios", `${negocio.titulo} excluído permanentemente.`);
      router.push(`${quadroDoFunil}&estado=na_lixeira`);
    },
  });

  // Ganhar e Perder no cabeçalho, sempre à vista (escritor-C-10): eram o fim da ficha, abaixo da dobra.
  const desligadoPor = (frase: string | undefined) => (frase ? { desligadoPor: frase } : {});
  const encerramento: { readonly primaria?: AcaoDoCabecalho; readonly secundarias: readonly AcaoDoCabecalho[] } = !ativo
    ? { secundarias: [] }
    : aberto
      ? {
          primaria: { rotulo: "Marcar como ganho", onClick: () => setDialogo("ganhar"), ...desligadoPor(semGanhar) },
          secundarias: [{ rotulo: "Marcar como perdido", onClick: () => setDialogo("perder"), ...desligadoPor(semPerder) }],
        }
      : { secundarias: [{ rotulo: "Reabrir", onClick: () => setDialogo("reabrir"), ...desligadoPor(semReabrir) }] };
  const primaria = ciclo.primaria ?? encerramento.primaria;
  // Fechamento · Frente C (U-004): Editar é a primeira ação, antes do encerramento e do ⋯ (que guarda o raro e, no fim,
  // Arquivar e Excluir). Morava na régua "Dados", depois do ⋯ na ordem do Tab.
  const editar: readonly AcaoDoCabecalho[] = ativo ? [{ rotulo: "Editar", onClick: () => setEditando(true), ...desligadoPor(semEditar) }] : [];

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        path={
          <>
            <Link href={quadroDoFunil} className="hover:underline">
              Negócios
            </Link>
            {" › "}
            <Link href={`/crm/funis/${funil.id}`} className="hover:underline">
              {funil.nome}
            </Link>
          </>
        }
        title={negocio.titulo}
        seal={
          <>
            <StateSeal state={seloDoEstado(negocio.estado)} genero="masculino" />
            {/* Na Lixeira, só o selo dela (escritor-C-15): "na lixeira" e "Aberto" juntos se contradiziam. */}
            {negocio.estado !== "na_lixeira" ? <Pilula cor={pilula.cor}>{pilula.rotulo}</Pilula> : null}
          </>
        }
        // O Proprietário uma vez só, no cabeçalho, como no Contato e na Empresa (PADRÕES §1). O Funil já está na
        // trilha e a Etapa na seção dela: repetir os dois aqui era a terceira vez do Funil no topo.
        meta={`Proprietário: ${nomeDoMembro(negocio.proprietarioId)}`}
        actions={
          <AcoesDoCabecalho
            secundarias={[...editar, ...encerramento.secundarias]}
            {...(primaria ? { primaria } : {})}
            menu={ciclo.menu}
            destrutivas={ciclo.destrutivas}
            rotuloDoMenu={`Ações de ${negocio.titulo}`}
          />
        }
      />
      {/* Os diálogos do cabeçalho moram fora dele (sticky com z-index, Lei 2). */}
      {ciclo.dialogos}
      {dialogo ? (
        <DialogoDeEncerramento
          modo={dialogo}
          negocio={{ id: negocio.id, titulo: negocio.titulo, valor: negocio.valor, situacao: negocio.situacao, estado: negocio.estado }}
          funil={{ estado: funil.estado, exigeMotivoPerda: funil.exigeMotivoPerda, exigeValorGanho: funil.exigeValorGanho }}
          etapas={[...detalhado.etapasDoFunil].sort((a, b) => a.ordem - b.ordem).map((item) => ({ id: item.id, nome: item.nome }))}
          onClose={() => setDialogo(null)}
          onConcluido={() => concluirDialogo(dialogo)}
        />
      ) : null}
      {editando ? <DialogoDeEdicao negocio={negocio} onFechar={() => setEditando(false)} agir={agir} /> : null}
      {trocandoCliente ? <DialogoDeCliente detalhado={detalhado} onFechar={() => setTrocandoCliente(false)} agir={agir} /> : null}
      {mudandoDeFunil ? <DialogoDeMudarDeFunil detalhado={detalhado} motivo={semMover} onFechar={() => setMudandoDeFunil(false)} agir={agir} /> : null}

      <CorpoDeTela>
        <AvisosFlutuantes>
          {aviso ? (
            <Toast tone="success" onDismiss={() => setAviso(null)}>
              {aviso}
            </Toast>
          ) : null}
          <MensagemDeRecusa erro={recusa} onFechar={() => setRecusa(null)} />
        </AvisosFlutuantes>

        {/* O "Editar" destes dados mora no cabeçalho, antes do ⋯ (Fechamento · Frente C). */}
        <Section title="Dados">
          <Painel className="p-4">
            <dl>
              <LinhaDeDado rotulo="Título">{negocio.titulo}</LinhaDeDado>
              <LinhaDeDado rotulo="Objeto">{negocio.objeto ?? "não informado"}</LinhaDeDado>
              <LinhaDeDado rotulo="Valor">
                <span className="app-numero">{negocio.valor === null ? "sem valor declarado" : fmt.money({ amount: Number(negocio.valor), currency: negocio.moeda })}</span>
              </LinhaDeDado>
              <LinhaDeDado rotulo="Probabilidade">
                <span className="app-numero">{probabilidade}%</span>
                {ajustada ? (
                  <Pilula tom="info" className="ml-2">
                    ajustada
                  </Pilula>
                ) : null}
              </LinhaDeDado>
              <LinhaDeDado rotulo="Data prevista de fechamento">{negocio.dataPrevistaFechamento ? fmt.civilDate(negocio.dataPrevistaFechamento) : "não informado"}</LinhaDeDado>
              <LinhaDeDado rotulo="Origem">{negocio.origem ?? "não informado"}</LinhaDeDado>
              <LinhaDeDado rotulo="Descrição">{negocio.descricao ?? "não informado"}</LinhaDeDado>
            </dl>
          </Painel>
        </Section>

        <SecaoDoCliente detalhado={detalhado} podeEditar={ativo} motivo={semEditar} onTrocar={() => setTrocandoCliente(true)} />
        <SecaoDeEtapa
          key={`etapa-${negocio.funilId}-${negocio.etapaId}`}
          detalhado={detalhado}
          podeMover={ativo && aberto}
          motivo={semMover}
          agir={agir}
          recusar={(frase) => setRecusa(new Error(frase))}
          onMudarDeFunil={() => setMudandoDeFunil(true)}
        />
        <SecaoDeEncerramento detalhado={detalhado} />
        <SecaoDeAtividades negocioId={negocioId} />
      </CorpoDeTela>
    </div>
  );
}
