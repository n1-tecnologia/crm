"use client";

/**
 * A ficha nova de Empresa (D-04), na página e no popup da lista: dados,
 * Identificadores, Endereços, Campos adicionais, Contatos vinculados (com o
 * admin que ela nunca fica sem, D-08), matriz e filiais — e o ciclo de vida do
 * D-06 (Arquivar, Excluir = Lixeira, Restaurar, Excluir permanentemente) com as
 * recusas de RN-EMP-09/10 visíveis por `MensagemDeRecusa`, links incluídos.
 *
 * O que a 007 NÃO guarda não aparece aqui, nem desabilitado, nem como "em
 * breve" (D-02): Tags, Comentários, Anexos, mesclagem, Sugestões de Vínculo.
 * Os Negócios da Empresa ficam na seção "Negócios" (`NegociosDoRegistro`),
 * de onde também se cria um já com a Empresa como dona.
 *
 * Duas pontas do D-08 moram aqui: Excluir avisa que os vínculos vigentes serão
 * encerrados (e os Contatos continuam existindo), e restaurar da lixeira pede o
 * Contato admin — pré-preenchido com o último admin encerrado.
 *
 * O PENTE FINO (WP5): o cabeçalho é o `AcoesDoCabecalho` com o ciclo de vida
 * (`useCicloDeVidaDoRegistro`): "Restaurar" à vista só fora do `ativo`, e no ⋯
 * "Ações de {nome}" o "Arquivar" e, no fim, em vermelho, "Excluir". Excluir
 * confere antes o que impede (`ConferenciaDaEmpresa`: Negócio aberto e filial,
 * RN-EMP-09/10). No popup a ficha é o único título (`SidePanel bare`) e o
 * cabeçalho traz "Abrir página cheia" e, por último, no canto, "Fechar"
 * (crm-44: eram dois títulos e dois jeitos de ampliar). Cada Identificador tem
 * um ⋯ com Remover no fim, que pede confirmação e guarda a recusa dentro do
 * diálogo; Salvar e Descartar só aparecem com mudança por salvar, e Descartar
 * remonta o editor. As recusas dos Vínculos sobem para o aviso desta ficha.
 *
 * A ficha recebe o `EmpresaDetalhada` pronto (a página lê por `useEmpresa`) e
 * toda gravação passa pelas mutações de `dados/crm/empresas.ts`, que revalidam
 * `/empresas` e `/contatos` — o dado novo volta pela mesma prop. Quem barra de
 * verdade é o backend (D-14): `usePodeNoCrm` só desliga o botão e diz por quê.
 *
 * Todo texto vindo da api é renderizado como texto React (escapado); links
 * saem de rota fixa + id; nada de `dangerouslySetInnerHTML` (T-07-30).
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Maximize2, X } from "lucide-react";
import type { CamposAdicionais, Endereco } from "@n1/dominio/crm/comum";
import {
  FRASE_EMPRESA_SEM_ADMIN,
  nomeDeExibicaoDaEmpresa,
  TIPOS_IDENTIFICADOR_EMPRESA,
  validarEmpresa,
  validarIdentificadorDeEmpresa,
  type EmpresaDetalhada,
  type IdentificadorDeEmpresa,
  type TipoIdentificadorEmpresa,
  type VinculoDaEmpresa,
} from "@n1/dominio/crm/empresas";
import type { ErroDeApi } from "@/dados/crm/cliente-crm";
import {
  adicionarIdentificadorDeEmpresa,
  arquivarEmpresa,
  editarEmpresa,
  editarIdentificadorDeEmpresa,
  enviarEmpresaParaLixeira,
  excluirEmpresaPermanentemente,
  removerIdentificadorDeEmpresa,
  restaurarEmpresa,
} from "@/dados/crm/empresas";
import { useNomeDoMembro, usePodeNoCrm } from "@/dados/crm/sessao";
import { ConfirmacaoComRecusa, MensagemDeRecusa, seloDoEstado, useCicloDeVidaDoRegistro } from "@/features/crm/ciclo-de-vida";
import { ConferenciaDaEmpresa } from "@/features/crm/conferencia-de-exclusao";
import { useDescarteConfirmado } from "@/features/crm/descarte-confirmado";
import { EditorDeCamposAdicionais } from "@/features/crm/editor-de-campos-adicionais";
import { EditorDeEnderecos } from "@/features/crm/editor-de-enderecos";
import { ADMIN_VAZIO, BlocoDoContatoAdmin, MOTIVO_SEM_ADMIN, type ValoresDoAdmin } from "@/features/crm/formulario-de-empresa";
import { comoErroDeApi } from "@/features/crm/formulario-de-contato";
import { FORMULARIO_JA_ABERTO } from "@/features/crm/formulario-embutido";
import { NegociosDoRegistro } from "@/features/crm/negocios-do-registro";
import { SeletorDeProprietario } from "@/features/crm/seletor-de-proprietario";
import { SeletorDeRegistro, type RegistroEscolhido } from "@/features/crm/seletor-de-registro";
import { VinculosDaEmpresa } from "@/features/crm/vinculos-da-empresa";
import { marcarChegada } from "@/features/shell/recente";
import {
  AcoesDoCabecalho,
  ActionMenu,
  AvisosFlutuantes,
  BotaoDeIcone,
  Button,
  ConfirmDialog,
  CorpoDeTela,
  EmptyState,
  Field,
  PageHeader,
  Painel,
  Pilula,
  Section,
  Select,
  SidePanel,
  StateSeal,
  TextArea,
  TextInput,
  Toast,
  limparTextoDoDominio,
  type ItemDeMenu,
} from "@/features/shell/ui";

type Empresa = EmpresaDetalhada["empresa"];

/**
 * Executa uma gravação: limpa os avisos, mostra o sucesso, ou a recusa. Devolve se deu certo.
 * `aoRecusar` pode tomar a recusa para si (devolvendo `true`): a tela não a repete em `Toast`.
 */
type Agir = (acao: () => Promise<unknown>, sucesso?: string, aoRecusar?: (erro: ErroDeApi) => boolean) => Promise<boolean>;

const ROTULO_DO_TIPO: Record<TipoIdentificadorEmpresa, string> = {
  dominio: "Domínio",
  documento_fiscal: "Documento fiscal",
  telefone: "Telefone",
};

const AVISO_DA_LIXEIRA = "Os vínculos vigentes serão encerrados e os Contatos continuam existindo.";

interface ValoresDeEdicao {
  readonly nomeFantasia: string;
  readonly razaoSocial: string;
  readonly descricao: string;
  readonly origem: string;
  readonly proprietarioId: string;
  readonly matriz: RegistroEscolhido | null;
}

function valoresDeEdicao(detalhado: EmpresaDetalhada): ValoresDeEdicao {
  const { empresa, matriz } = detalhado;
  return {
    nomeFantasia: empresa.nomeFantasia ?? "",
    razaoSocial: empresa.razaoSocial ?? "",
    descricao: empresa.descricao ?? "",
    origem: empresa.origem ?? "",
    proprietarioId: empresa.proprietarioId,
    matriz: matriz ? { id: matriz.id, nome: matriz.nome } : null,
  };
}

/**
 * Fechamento · Frente B (U-124): o que o Salvar manda, aparado, com a matriz pelo id. É também a régua do "mudou": o
 * Salvar fica desligado com "Nada para salvar." enquanto isto é igual ao da Empresa (como o Editar cargo… e o Editar
 * Negócio), e fechar só pergunta antes de descartar quando há o que perder. Um espaço a mais no fim não é mudança.
 */
function paraGravar(valores: ValoresDeEdicao) {
  return {
    nomeFantasia: valores.nomeFantasia.trim(),
    razaoSocial: valores.razaoSocial.trim(),
    descricao: valores.descricao.trim(),
    origem: valores.origem.trim(),
    proprietarioId: valores.proprietarioId,
    // "" limpa a matriz (contrato do 07-05).
    matrizId: valores.matriz?.id ?? "",
  };
}

/** O motivo do Salvar desligado enquanto nada mudou (o mesmo texto das seções da ficha e do Editar cargo…). */
export const NADA_PARA_SALVAR_NA_EMPRESA = "Nada para salvar.";

/** "Editar Empresa": nome fantasia, razão social, descrição, origem, Proprietário e matriz. */
function DialogoDeEdicao({
  detalhado,
  onFechar,
  agir,
}: {
  readonly detalhado: EmpresaDetalhada;
  readonly onFechar: () => void;
  readonly agir: Agir;
}) {
  const [inicial] = useState<ValoresDeEdicao>(() => valoresDeEdicao(detalhado));
  const [valores, setValores] = useState<ValoresDeEdicao>(inicial);
  const [erroDeNome, setErroDeNome] = useState<string | undefined>(undefined);
  const [erroDaMatriz, setErroDaMatriz] = useState<string | undefined>(undefined);
  const [salvando, setSalvando] = useState(false);
  const { empresa } = detalhado;
  const mudou = JSON.stringify(paraGravar(valores)) !== JSON.stringify(paraGravar(inicial));
  // U-088: com algo mudado, o Esc, o X, o clique fora e o Cancelar perguntam antes de descartar.
  const descarte = useDescarteConfirmado({
    sujo: mudou,
    fechar: onFechar,
    oQueSePerde: "O que você mudou nesta Empresa ainda não foi salvo e se perde ao fechar.",
  });
  const motivoDoSalvar = salvando ? "Gravando a Empresa…" : mudou ? undefined : NADA_PARA_SALVAR_NA_EMPRESA;

  const salvar = async () => {
    const nome = validarEmpresa({ nomeFantasia: valores.nomeFantasia, razaoSocial: valores.razaoSocial });
    if (!nome.ok) {
      setErroDeNome(limparTextoDoDominio(nome.error));
      return;
    }
    setErroDeNome(undefined);
    setErroDaMatriz(undefined);
    setSalvando(true);
    const deuCerto = await agir(
      () => editarEmpresa(empresa.id, paraGravar(valores)),
      "Alterações salvas.",
      (erro) => {
        if (erro.codigo !== "MATRIZ_INVALIDA") return false;
        setErroDaMatriz(erro.message);
        return true;
      },
    );
    setSalvando(false);
    if (deuCerto) onFechar();
  };

  return (
    <>
      <ConfirmDialog
        modo="formulario"
        open
        wide
        title="Editar Empresa"
        description="Os Identificadores e os Contatos ficam nas seções próprias, logo abaixo."
        confirmLabel="Salvar alterações"
        {...(motivoDoSalvar ? { confirmDisabledReason: motivoDoSalvar } : {})}
        onConfirm={() => void salvar()}
        onCancel={descarte.pedirParaFechar}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome fantasia" {...(erroDeNome ? { error: erroDeNome } : {})}>
            {(id) => (
              <TextInput id={id} value={valores.nomeFantasia} onChange={(nomeFantasia) => setValores({ ...valores, nomeFantasia })} invalid={erroDeNome !== undefined} />
            )}
          </Field>
          <Field label="Razão social">
            {(id) => <TextInput id={id} value={valores.razaoSocial} onChange={(razaoSocial) => setValores({ ...valores, razaoSocial })} />}
          </Field>
          <Field label="Origem">{(id) => <TextInput id={id} value={valores.origem} onChange={(origem) => setValores({ ...valores, origem })} />}</Field>
          <Field label="Proprietário">
            {(id) => (
              <SeletorDeProprietario id={id} valor={valores.proprietarioId} onChange={(proprietarioId) => setValores({ ...valores, proprietarioId })} rotuloVazio={null} />
            )}
          </Field>
          <div className="sm:col-span-2">
            <Field label="Empresa matriz" {...(erroDaMatriz ? { error: erroDaMatriz } : {})}>
              {(id) => (
                <SeletorDeRegistro
                  id={id}
                  recurso="empresas"
                  rotulo="Empresa matriz"
                  valor={valores.matriz}
                  onChange={(matriz) => {
                    setErroDaMatriz(undefined);
                    setValores({ ...valores, matriz });
                  }}
                  excluirIds={[empresa.id]}
                />
              )}
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Descrição">
              {(id) => <TextArea id={id} value={valores.descricao} onChange={(descricao) => setValores({ ...valores, descricao })} />}
            </Field>
          </div>
        </div>
      </ConfirmDialog>
      {/* A pergunta é irmã do diálogo, depois dele (nunca dentro: Lei 2), e é o último aria-modal: o Esc é dela. */}
      {descarte.dialogo}
    </>
  );
}

/** O último Contato que foi admin e foi encerrado: o palpite para quem volta a administrar a Empresa. */
function ultimoAdminEncerrado(vinculos: readonly VinculoDaEmpresa[]): VinculoDaEmpresa | undefined {
  return vinculos
    .filter((vinculo) => vinculo.admin && vinculo.fim !== null && vinculo.contatoEstado !== "na_lixeira")
    .sort((a, b) => (b.fim ?? "").localeCompare(a.fim ?? ""))[0];
}

/** Restaurar da lixeira (D-08): uma Empresa precisa de ao menos um Contato admin, então a restauração o pede. Também serve a lista (Lixeira). */
export function DialogoDeRestauracao({
  detalhado,
  onFechar,
  avisar,
}: {
  readonly detalhado: EmpresaDetalhada;
  readonly onFechar: () => void;
  readonly avisar: (texto: string) => void;
}) {
  const { empresa, vinculos } = detalhado;
  const nome = nomeDeExibicaoDaEmpresa(empresa);
  const anterior = ultimoAdminEncerrado(vinculos);
  const [admin, setAdmin] = useState<ValoresDoAdmin>({
    ...ADMIN_VAZIO,
    existente: anterior ? { id: anterior.contatoId, nome: anterior.contatoNome } : null,
    cargo: anterior?.cargo ?? "",
  });
  const [recusa, setRecusa] = useState<ErroDeApi | null>(null);
  const [enviando, setEnviando] = useState(false);

  const motivo = enviando ? "Restaurando a Empresa…" : admin.existente === null ? MOTIVO_SEM_ADMIN : undefined;

  const restaurar = async () => {
    if (admin.existente === null) return;
    setRecusa(null);
    setEnviando(true);
    try {
      const cargo = admin.cargo.trim();
      await restaurarEmpresa(empresa.id, { admin: { contatoId: admin.existente.id, ...(cargo !== "" ? { cargo } : {}) } });
      avisar(`${nome} restaurada.`);
      onFechar();
    } catch (falha) {
      setRecusa(comoErroDeApi(falha, "Não foi possível restaurar a Empresa. Tente de novo."));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <ConfirmDialog
      modo="formulario"
      open
      wide
      title={`Restaurar ${nome}`}
      description={FRASE_EMPRESA_SEM_ADMIN}
      confirmLabel="Restaurar Empresa"
      {...(motivo ? { confirmDisabledReason: motivo } : {})}
      onConfirm={() => void restaurar()}
      onCancel={onFechar}
    >
      <MensagemDeRecusa erro={recusa} onFechar={() => setRecusa(null)} />
      <BlocoDoContatoAdmin valores={admin} onChange={setAdmin} semNovo />
    </ConfirmDialog>
  );
}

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

function SecaoDeIdentificadores({
  detalhado,
  somenteLeitura,
  motivo,
  agir,
  avisar,
}: {
  readonly detalhado: EmpresaDetalhada;
  readonly somenteLeitura: boolean;
  readonly motivo: string | undefined;
  readonly agir: Agir;
  /** O aviso de sucesso da ficha (a remoção confirmada no diálogo, que guarda a própria recusa). */
  readonly avisar: (texto: string) => void;
}) {
  const { empresa, identificadores } = detalhado;
  const [adicionando, setAdicionando] = useState(false);
  const [tipo, setTipo] = useState<TipoIdentificadorEmpresa>("dominio");
  const [valor, setValor] = useState("");
  const [pais, setPais] = useState("BR");
  const [erro, setErro] = useState<string | undefined>(undefined);
  const [removendo, setRemovendo] = useState<IdentificadorDeEmpresa | null>(null);
  const abrir = useRef<HTMLButtonElement>(null);
  const campo = useRef<HTMLSpanElement>(null);
  const idDoFormulario = useId();
  // Depois de remover, a linha some com o ⋯ que abriu o diálogo: o foco vai ao "Adicionar Identificador" (C7).
  const focarAdicionar = useRef(false);

  // O formulário que abre leva o foco ao valor; fechar devolve o foco a quem o abriu.
  useEffect(() => {
    if (adicionando) campo.current?.querySelector("input")?.focus();
  }, [adicionando]);

  // Roda depois de o diálogo fechar e devolver o foco ao ⋯ (que já saiu da tela).
  useEffect(() => {
    if (removendo !== null || !focarAdicionar.current) return;
    focarAdicionar.current = false;
    abrir.current?.focus();
  }, [removendo]);

  const fecharFormulario = () => {
    setAdicionando(false);
    setValor("");
    setErro(undefined);
    abrir.current?.focus();
  };

  const adicionar = async () => {
    const paisAparado = pais.trim().toUpperCase();
    const entrada = { tipo, valor: valor.trim(), ...(tipo === "documento_fiscal" ? { pais: paisAparado } : {}) };
    const validacao = validarIdentificadorDeEmpresa(entrada);
    if (!validacao.ok) {
      // U-064: a frase do domínio sem o código da regra ("(RN-EMP-05)").
      setErro(limparTextoDoDominio(validacao.error));
      return;
    }
    setErro(undefined);
    // O servidor normaliza e é a autoridade; a tela mandou só o que a pessoa digitou.
    const deuCerto = await agir(() => adicionarIdentificadorDeEmpresa(empresa.id, entrada), "Identificador adicionado.");
    if (deuCerto) fecharFormulario();
  };

  /** Tornar principal e, no fim, separado e em vermelho, Remover (com confirmação). */
  const acoesDe = (identificador: IdentificadorDeEmpresa): ItemDeMenu[] => {
    const comMotivo = motivo ? { disabledReason: motivo } : {};
    return [
      ...(identificador.principal
        ? []
        : [{ label: "Tornar principal", onSelect: () => void agir(() => editarIdentificadorDeEmpresa(empresa.id, identificador.id, { principal: true })), ...comMotivo }]),
      { label: "Remover", destructive: true, separador: true, onSelect: () => setRemovendo(identificador), ...comMotivo },
    ];
  };

  const linha = (identificador: IdentificadorDeEmpresa) => (
    <li key={identificador.id} className="flex flex-wrap items-center gap-2 py-2" style={{ borderBottom: "1px solid var(--linha-sutil)" }}>
      <Pilula>{ROTULO_DO_TIPO[identificador.tipo]}</Pilula>
      <span className="app-base min-w-0 flex-1 break-words">
        {identificador.valor}
        {identificador.pais ? ` (${identificador.pais})` : ""}
      </span>
      {identificador.principal ? <Pilula tom="info">principal</Pilula> : null}
      {identificador.verificado ? <Pilula tom="sucesso">verificado</Pilula> : null}
      {somenteLeitura ? null : <ActionMenu label={`Ações de ${identificador.valor}`} items={acoesDe(identificador)} />}
    </li>
  );

  const motivoDeAdicionar = valor.trim() === "" ? "Digite o valor do Identificador." : undefined;
  // Com o formulário aberto o botão da seção não o fecha (fechava e descartava o que foi digitado): quem fecha é o Cancelar.
  const motivoDoBotao = motivo ?? (adicionando ? FORMULARIO_JA_ABERTO : undefined);

  return (
    <Section
      title="Identificadores"
      count={identificadores.length}
      action={
        somenteLeitura ? undefined : (
          <Button
            ref={abrir}
            size="sm"
            onClick={() => setAdicionando(true)}
            aria-expanded={adicionando}
            {...(adicionando ? { "aria-controls": idDoFormulario } : {})}
            {...(motivoDoBotao ? { disabled: true, disabledReason: motivoDoBotao } : {})}
          >
            Adicionar Identificador
          </Button>
        )
      }
    >
      {adicionando && !somenteLeitura ? (
        <Painel id={idDoFormulario} className="mb-3 grid gap-3 p-4 sm:grid-cols-[12rem_1fr_6rem_auto] sm:items-end">
          <Field label="Tipo">
            {(id) => (
              <Select
                id={id}
                value={tipo}
                options={TIPOS_IDENTIFICADOR_EMPRESA.map((t) => ({ value: t, label: ROTULO_DO_TIPO[t] }))}
                onChange={(proximo) => setTipo(proximo as TipoIdentificadorEmpresa)}
              />
            )}
          </Field>
          <Field label="Valor do Identificador" {...(erro ? { error: erro } : {})}>
            {(id) => (
              <span ref={campo} className="contents">
                <TextInput
                  id={id}
                  value={valor}
                  onChange={(texto) => {
                    setValor(texto);
                    setErro(undefined);
                  }}
                  invalid={erro !== undefined}
                />
              </span>
            )}
          </Field>
          {tipo === "documento_fiscal" ? (
            <Field label="País">{(id) => <TextInput id={id} value={pais} onChange={setPais} />}</Field>
          ) : (
            <span aria-hidden="true" />
          )}
          <span className="flex items-center gap-2">
            <Button variant="ghost" onClick={fecharFormulario}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => void adicionar()} {...(motivoDeAdicionar ? { disabled: true, disabledReason: motivoDeAdicionar } : {})}>
              Adicionar
            </Button>
          </span>
        </Painel>
      ) : null}
      {identificadores.length === 0 ? (
        <EmptyState compact title="Nenhum Identificador." hint="Adicione o domínio, o documento fiscal ou o telefone da Empresa." />
      ) : (
        <Painel className="px-4">
          <ul>{identificadores.map(linha)}</ul>
        </Painel>
      )}
      {removendo ? (
        // A recusa (404 do que outra aba já removeu, 403, rede) fica DENTRO do diálogo, não no aviso atrás do véu.
        <ConfirmacaoComRecusa
          titulo={`Remover ${removendo.valor}?`}
          descricao="O Identificador sai desta Empresa. Dá para adicioná-lo de novo depois."
          rotuloDoConfirmar="Remover Identificador"
          rotuloEmEspera="Removendo…"
          destrutiva
          falhaPadrao="Não foi possível remover o Identificador. Tente de novo."
          executar={() => removerIdentificadorDeEmpresa(empresa.id, removendo.id)}
          aoConcluir={() => {
            focarAdicionar.current = true;
            setRemovendo(null);
            avisar(`${removendo.valor} removido.`);
          }}
          aoFechar={() => setRemovendo(null)}
        />
      ) : null}
    </Section>
  );
}

/** Salvar e Descartar só aparecem quando há o que salvar: seção sem mudança não tem botão solto (escritor-C-22). */
function BarraDeSalvar({
  rotulo,
  motivo,
  onSalvar,
  onDescartar,
}: {
  readonly rotulo: string;
  readonly motivo: string | undefined;
  readonly onSalvar: () => void;
  readonly onDescartar: () => void;
}) {
  return (
    <div className="mt-3 flex items-center gap-2">
      <Button variant="primary" size="sm" onClick={onSalvar} {...(motivo ? { disabled: true, disabledReason: motivo } : {})}>
        {rotulo}
      </Button>
      <Button variant="ghost" size="sm" onClick={onDescartar}>
        Descartar
      </Button>
    </div>
  );
}

function SecaoDeEnderecos({
  empresa,
  somenteLeitura,
  motivo,
  agir,
}: {
  readonly empresa: Empresa;
  readonly somenteLeitura: boolean;
  readonly motivo: string | undefined;
  readonly agir: Agir;
}) {
  const [rascunho, setRascunho] = useState<readonly Endereco[]>(empresa.enderecos);
  const [erro, setErro] = useState<string | undefined>(undefined);
  // Descartar REMONTA o editor (a chave): o erro interno dele sai junto com o rascunho.
  const [versao, setVersao] = useState(0);
  const sujo = JSON.stringify(rascunho) !== JSON.stringify(empresa.enderecos);

  return (
    // A contagem é a do que está salvo (U-121): a linha nova do rascunho não conta antes de "Salvar endereços".
    <Section title="Endereços" count={empresa.enderecos.length}>
      <EditorDeEnderecos
        key={versao}
        tipoPadrao="comercial"
        valor={rascunho}
        onChange={(lista, frase) => {
          setRascunho(lista);
          setErro(frase);
        }}
        disabled={somenteLeitura || motivo !== undefined}
      />
      {!somenteLeitura && sujo ? (
        <BarraDeSalvar
          rotulo="Salvar endereços"
          motivo={motivo ?? erro}
          onSalvar={() => void agir(() => editarEmpresa(empresa.id, { enderecos: [...rascunho] }), "Alterações salvas.")}
          onDescartar={() => {
            setRascunho(empresa.enderecos);
            setErro(undefined);
            setVersao((atual) => atual + 1);
          }}
        />
      ) : null}
    </Section>
  );
}

function SecaoDeCamposAdicionais({
  empresa,
  somenteLeitura,
  motivo,
  agir,
}: {
  readonly empresa: Empresa;
  readonly somenteLeitura: boolean;
  readonly motivo: string | undefined;
  readonly agir: Agir;
}) {
  const [rascunho, setRascunho] = useState<CamposAdicionais>(empresa.camposAdicionais);
  const [erro, setErro] = useState<string | undefined>(undefined);
  // O editor guarda as LINHAS dele (iniciadas uma vez só): Descartar o remonta (a chave), senão o campo
  // continuava mostrando o valor descartado e a próxima edição o devolvia ao rascunho.
  const [versao, setVersao] = useState(0);
  const sujo = JSON.stringify(rascunho) !== JSON.stringify(empresa.camposAdicionais);

  return (
    // A contagem é a do que está salvo (U-121), como a dos Endereços.
    <Section title="Campos adicionais" count={Object.keys(empresa.camposAdicionais).length}>
      <EditorDeCamposAdicionais
        key={versao}
        valor={rascunho}
        onChange={(campos, frase) => {
          setRascunho(campos);
          setErro(frase);
        }}
        disabled={somenteLeitura || motivo !== undefined}
      />
      {!somenteLeitura && sujo ? (
        <BarraDeSalvar
          rotulo="Salvar campos adicionais"
          motivo={motivo ?? erro}
          onSalvar={() => void agir(() => editarEmpresa(empresa.id, { camposAdicionais: rascunho }), "Alterações salvas.")}
          onDescartar={() => {
            setRascunho(empresa.camposAdicionais);
            setErro(undefined);
            setVersao((atual) => atual + 1);
          }}
        />
      ) : null}
    </Section>
  );
}

function SecaoDeMatrizEFiliais({ detalhado }: { readonly detalhado: EmpresaDetalhada }) {
  const { matriz, filiais } = detalhado;
  const link = (item: { readonly id: string; readonly nome: string; readonly estado: "ativo" | "arquivado" | "na_lixeira" }) => (
    <li key={item.id} className="flex items-center gap-2 py-1">
      <Link href={`/crm/empresas/${item.id}`} className="app-base underline" style={{ color: "var(--texto)" }}>
        {item.nome}
      </Link>
      {item.estado !== "ativo" ? <StateSeal state={seloDoEstado(item.estado)} genero="feminino" /> : null}
    </li>
  );
  return (
    <Section title="Matriz e filiais" count={filiais.length}>
      <Painel className="px-4 py-2">
        <p className="app-meta pt-1">Empresa matriz</p>
        {matriz ? <ul>{link(matriz)}</ul> : <p className="app-base py-1">Esta Empresa não tem matriz.</p>}
        <p className="app-meta pt-2">Filiais</p>
        {filiais.length > 0 ? <ul>{filiais.map(link)}</ul> : <p className="app-base py-1">Esta Empresa não tem filiais.</p>}
      </Painel>
    </Section>
  );
}

export function FichaDeEmpresa({
  empresaId,
  detalhado,
  modo,
  onFechar,
  avisarNaLista,
}: {
  readonly empresaId: string;
  readonly detalhado: EmpresaDetalhada;
  /** `popup` é a ficha sobre a lista (`?empresa=<id>`); o rodapé leva à página cheia. */
  readonly modo: "pagina" | "popup";
  /** Fechar o popup (também depois de excluir de vez). */
  readonly onFechar?: () => void;
  /** No popup: o aviso que a lista atrás mostra quando a ficha some (a exclusão permanente). */
  readonly avisarNaLista?: (texto: string) => void;
}) {
  const { empresa } = detalhado;
  const router = useRouter();
  const nomeDoMembro = useNomeDoMembro();
  const motivoDeEscrita = usePodeNoCrm("editar", "empresa");
  const [editando, setEditando] = useState(false);
  const [restaurando, setRestaurando] = useState(false);
  // O aviso da ficha é um só: o das seções (o "Negócio criado." com "Abrir Negócio", os Vínculos) também vem para cá.
  const [aviso, setAviso] = useState<{ readonly texto: string; readonly acao?: ReactNode } | null>(null);
  const [recusa, setRecusa] = useState<ErroDeApi | null>(null);
  // A saída de uma recusa dos Vínculos (o "Trocar admin" do `ULTIMO_ADMIN`), no mesmo aviso da ficha.
  const [acaoDaRecusa, setAcaoDaRecusa] = useState<ReactNode>(null);

  const nome = nomeDeExibicaoDaEmpresa(empresa);
  const ativa = empresa.estado === "ativo";

  const recusar = (erro: ErroDeApi | null, acao?: ReactNode) => {
    setRecusa(erro);
    setAcaoDaRecusa(erro ? (acao ?? null) : null);
  };

  const agir: Agir = async (acao, sucesso, aoRecusar) => {
    recusar(null);
    setAviso(null);
    try {
      await acao();
      if (sucesso) setAviso({ texto: sucesso });
      return true;
    } catch (falha) {
      const erro = comoErroDeApi(falha, "Não foi possível concluir a ação. Tente de novo.");
      if (!aoRecusar?.(erro)) recusar(erro);
      return false;
    }
  };

  const avisar = (texto: string, acao?: ReactNode) => {
    recusar(null);
    setAviso({ texto, ...(acao ? { acao } : {}) });
  };

  const restaurar = () => {
    // Da lixeira a Empresa volta com um admin (D-08); de arquivada volta direto.
    if (empresa.estado === "na_lixeira") {
      setRestaurando(true);
      return;
    }
    void agir(() => restaurarEmpresa(empresaId), `${nome} restaurada.`, (erro) => {
      if (erro.codigo !== "EMPRESA_SEM_ADMIN") return false;
      setRestaurando(true);
      return true;
    });
  };

  const ciclo = useCicloDeVidaDoRegistro({
    tipo: "empresa",
    estado: empresa.estado,
    rotulo: nome,
    motivoSemPermissao: motivoDeEscrita,
    avisoDaLixeira: AVISO_DA_LIXEIRA,
    onArquivar: () => void agir(() => arquivarEmpresa(empresaId), `${nome} arquivada.`),
    onRestaurar: restaurar,
    enviarParaLixeira: () => enviarEmpresaParaLixeira(empresaId),
    aoEnviarParaLixeira: () => avisar(`${nome} foi para a Lixeira.`),
    excluirPermanentemente: () => excluirEmpresaPermanentemente(empresaId),
    aoExcluirPermanentemente: () => {
      // A ficha some e o aviso fica com a lista (escritor-C-14): no popup, a lista atrás o mostra; na página, ele
      // viaja com a navegação até a Lixeira.
      const texto = `${nome} excluída permanentemente.`;
      if (modo === "popup" && onFechar) {
        avisarNaLista?.(texto);
        onFechar();
        return;
      }
      marcarChegada("/crm/empresas", texto);
      router.push("/crm/empresas?estado=na_lixeira");
    },
    conferirLixeira: (aoConferir) => <ConferenciaDaEmpresa empresaId={empresaId} acao="lixeira" aoConferir={aoConferir} />,
    conferirExclusao: (aoConferir) => <ConferenciaDaEmpresa empresaId={empresaId} acao="permanente" aoConferir={aoConferir} />,
  });

  const corpo = (
    <div className="flex h-full flex-col">
      <PageHeader
        title={nome}
        seal={<StateSeal state={seloDoEstado(empresa.estado)} genero="feminino" />}
        meta={`Proprietário: ${nomeDoMembro(empresa.proprietarioId)}`}
        actions={
          <>
            <AcoesDoCabecalho
              // No popup, um título só (o do registro) e um jeito só de ampliar (crm-44): a página cheia.
              atalhos={modo === "popup" ? [{ rotulo: "Abrir página cheia", icone: Maximize2, href: `/crm/empresas/${empresaId}` }] : []}
              // Fechamento · Frente C (U-004): Editar antes do ⋯ (Arquivar e Excluir no fim dele); morava na régua "Dados".
              secundarias={ativa ? [{ rotulo: "Editar", onClick: () => setEditando(true), ...(motivoDeEscrita ? { desligadoPor: motivoDeEscrita } : {}) }] : []}
              {...(ciclo.primaria ? { primaria: ciclo.primaria } : {})}
              menu={ciclo.menu}
              destrutivas={ciclo.destrutivas}
              rotuloDoMenu={`Ações de ${nome}`}
            />
            {/* O Fechar é o ÚLTIMO controle, no canto, como em todo popup: quem vai ao canto para fechar não abre o ⋯. */}
            {modo === "popup" ? <BotaoDeIcone rotulo="Fechar" icone={X} tamanho="sm" onClick={onFechar ?? (() => undefined)} /> : null}
          </>
        }
      />
      {/* Os diálogos do cabeçalho moram fora dele (sticky com z-index, Lei 2). */}
      {ciclo.dialogos}
      {editando ? <DialogoDeEdicao detalhado={detalhado} onFechar={() => setEditando(false)} agir={agir} /> : null}
      {restaurando ? <DialogoDeRestauracao detalhado={detalhado} onFechar={() => setRestaurando(false)} avisar={avisar} /> : null}

      <CorpoDeTela>
        <AvisosFlutuantes>
          {aviso ? (
            <Toast tone="success" onDismiss={() => setAviso(null)} {...(aviso.acao ? { acao: aviso.acao } : {})}>
              {aviso.texto}
            </Toast>
          ) : null}
          <MensagemDeRecusa erro={recusa} onFechar={() => recusar(null)} {...(acaoDaRecusa ? { acao: acaoDaRecusa } : {})} />
        </AvisosFlutuantes>

        {/* O "Editar" destes dados mora no cabeçalho, antes do ⋯ (Fechamento · Frente C). */}
        <Section title="Dados">
          {/* O Proprietário fica no cabeçalho (PADRÕES §1), uma vez só (escritor-C-22). */}
          <Painel className="p-4">
            <dl>
              <LinhaDeDado rotulo="Nome fantasia">{empresa.nomeFantasia ?? "não informado"}</LinhaDeDado>
              <LinhaDeDado rotulo="Razão social">{empresa.razaoSocial ?? "não informado"}</LinhaDeDado>
              <LinhaDeDado rotulo="Origem">{empresa.origem ?? "não informado"}</LinhaDeDado>
              <LinhaDeDado rotulo="Descrição">{empresa.descricao ?? "não informado"}</LinhaDeDado>
            </dl>
          </Painel>
        </Section>

        <SecaoDeIdentificadores detalhado={detalhado} somenteLeitura={!ativa} motivo={motivoDeEscrita} agir={agir} avisar={avisar} />
        <SecaoDeEnderecos
          key={`enderecos-${JSON.stringify(empresa.enderecos)}`}
          empresa={empresa}
          somenteLeitura={!ativa}
          motivo={motivoDeEscrita}
          agir={agir}
        />
        <SecaoDeCamposAdicionais
          key={`campos-${JSON.stringify(empresa.camposAdicionais)}`}
          empresa={empresa}
          somenteLeitura={!ativa}
          motivo={motivoDeEscrita}
          agir={agir}
        />
        <VinculosDaEmpresa detalhado={detalhado} podeEditar={ativa} motivo={motivoDeEscrita} avisar={avisar} recusar={recusar} />
        <SecaoDeMatrizEFiliais detalhado={detalhado} />
        <NegociosDoRegistro empresa={{ id: empresaId, nome }} avisar={avisar} />
      </CorpoDeTela>
    </div>
  );

  if (modo === "pagina") return corpo;

  // O popup sem a barra própria (`bare`): o cabeçalho da ficha é o único título, e traz o Fechar e a página cheia.
  return (
    <SidePanel title={nome} open onClose={onFechar ?? (() => undefined)} semRespiro bare>
      {corpo}
    </SidePanel>
  );
}
