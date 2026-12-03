"use client";

/**
 * A ficha nova de Contato (D-04): enxuta, sobre o que o CRM novo guarda — dados,
 * Identificadores, Endereços, Campos adicionais, Empresas vinculadas, os
 * Negócios do Contato (`NegociosDoRegistro`, de onde também se cria um já com
 * o dono preenchido), as Notas (3.2.7) e os Consentimentos (3.2.4) — e com o
 * ciclo de vida do D-06 (Arquivar, Excluir = Lixeira, Restaurar, Excluir
 * permanentemente) e as recusas do D-09 visíveis por `MensagemDeRecusa`.
 *
 * O CABEÇALHO (WP5 do pente fino, PADRÕES §1): a primária "Restaurar" só fora
 * do `ativo`; o resto no ⋯ "Ações de {nome}": "Mesclar com…", "Arquivar" e, no
 * fim, separado e em vermelho, "Excluir" (`useCicloDeVidaDoRegistro`). Os
 * diálogos moram FORA do `PageHeader`. Excluir confere antes do clique o que
 * impediria a exclusão (`ConferenciaDoContato`, escritor-C-13) e a recusa da
 * api fica dentro do diálogo, com os links. Terceira passada · P3-8 (U-235): o
 * único admin de uma Empresa troca o admin ali mesmo ("Trocar o admin de
 * {Empresa}", o diálogo da ficha da Empresa; com ela fora do `ativo`, o diálogo
 * manda restaurá-la antes, com o link da ficha dela), e quem absorveu outro numa
 * mesclagem tem o "Excluir permanentemente" desligado com a frase.
 *
 * A LINHA DO IDENTIFICADOR: os pills e um ⋯ "Ações de {valor}" com Tornar
 * principal, Marcar como verificado, Transferir… e, no fim, Remover, que pede
 * confirmação (escritor-C-05: o Remover apagava no primeiro clique). A recusa
 * do Remover fica DENTRO do diálogo (`ConfirmacaoComRecusa`), e o último
 * Identificador de um Contato sem Nome nem sai nem é transferido: os dois itens
 * nascem desligados com a frase de `validarContato` (INV-CON-01, §10). Depois
 * de remover, o foco vai ao "Adicionar Identificador" (a linha some com o ⋯).
 * Os avisos flutuam no pé do corpo e não empurram a tela (`AvisosFlutuantes`):
 * nenhum botão muda de lugar sob o ponteiro, e nenhum fica coberto no topo.
 *
 * Também daqui saem "Mesclar com…" (o Contato da ficha é o sobrevivente,
 * `mesclar-contato-dialog.tsx`, 3.2.2), "Transferir…" por Identificador
 * (`transferir-identificador-dialog.tsx`, 3.2.3) e "Vincular a uma Empresa"
 * (`POST /empresas/:id/contatos`, a mesma rota da ficha da Empresa,
 * escritor-C-07). Quem chega pelo endereço de um Contato absorvido (`?mesclado=`)
 * vê o aviso de para onde ele foi (escritor-C-06).
 *
 * Notas e Consentimentos vêm de `notas-do-contato.tsx` e
 * `consentimentos-do-contato.tsx`, cada um lendo e gravando pela própria rota
 * (`GET`/`POST /contatos/:id/notas` e `/consentimentos`); as finalidades e as
 * Qualificações do Catálogo ainda saem do store (OQ7).
 *
 * O que continua FORA, sem aparecer nem desabilitado nem como "em breve" (D-02,
 * D-04): Tags, Comentários, Anexos, Conversas e temperatura. As Notas daqui são
 * só texto: os anexos e menções da nota antiga ficam no modelo antigo.
 *
 * A ficha recebe o `ContatoDetalhado` pronto (a página lê por `useContato`) e
 * toda gravação passa pelas mutações de `dados/crm/contatos.ts`, que revalidam
 * `/contatos` — o dado novo volta pela mesma prop. Quem barra de verdade é o
 * backend (D-14): `usePodeNoCrm` só desliga o botão e diz por quê.
 *
 * Todo texto vindo da api é renderizado como texto React (escapado); nada de
 * `dangerouslySetInnerHTML` (T-07-21).
 */

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Endereco, CamposAdicionais } from "@n1/dominio/crm/comum";
import {
  nomeDeExibicaoDoContato,
  ROTULO_DO_TIPO_DE_IDENTIFICADOR,
  TIPOS_IDENTIFICADOR_CONTATO,
  validarContato,
  validarIdentificadorDeContato,
  type ContatoDetalhado,
  type IdentificadorDeContato,
  type TipoIdentificadorContato,
} from "@n1/dominio/crm/contatos";
import { nomeDeExibicaoDaEmpresa, validarRetiradaDeAdmin } from "@n1/dominio/crm/empresas";
import { validarMesclagem } from "@n1/dominio/crm/mesclagem";
import type { ErroDeApi } from "@/dados/crm/cliente-crm";
import {
  adicionarIdentificador,
  arquivarContato,
  editarContato,
  editarIdentificador,
  enviarContatoParaLixeira,
  excluirContatoPermanentemente,
  removerIdentificador,
  restaurarContato,
  useContato,
} from "@/dados/crm/contatos";
import { encerrarVinculo, useEmpresa, vincularContatoAEmpresa } from "@/dados/crm/empresas";
import { useNomeDoMembro, usePodeNoCrm } from "@/dados/crm/sessao";
import { useData } from "@/dados/store";
import { ConfirmacaoComRecusa, fraseUmaVezNoMenu, MensagemDeRecusa, seloDoEstado, useCicloDeVidaDoRegistro } from "@/features/crm/ciclo-de-vida";
import { ConferenciaDoContato, FRASE_DO_CONTATO_QUE_ABSORVEU, useAbsorveuNaMesclagem } from "@/features/crm/conferencia-de-exclusao";
import { civilParaDataDigitada } from "@/features/crm/data-digitada";
import { useDescarteConfirmado } from "@/features/crm/descarte-confirmado";
import { EditorDeCamposAdicionais } from "@/features/crm/editor-de-campos-adicionais";
import { EditorDeEnderecos } from "@/features/crm/editor-de-enderecos";
import {
  comoErroDeApi,
  edicaoDeContatoMudou,
  errosSemOQueMudou,
  FormularioDeContato,
  montarEdicaoDeContato,
  nomeDaQualificacao,
  type ErrosDoContato,
  type ValoresDoContato,
} from "@/features/crm/formulario-de-contato";
import { FORMULARIO_JA_ABERTO } from "@/features/crm/formulario-embutido";
import { rotuloDoFuso, rotuloDoIdioma } from "@/features/crm/idiomas-e-fusos";
import { ConsentimentosDoContato } from "@/features/crm/consentimentos-do-contato";
import { MesclarContatoDialog } from "@/features/crm/mesclar-contato-dialog";
import { NegociosDoRegistro } from "@/features/crm/negocios-do-registro";
import { NotasDoContato } from "@/features/crm/notas-do-contato";
import { SeletorDeRegistro, type RegistroEscolhido } from "@/features/crm/seletor-de-registro";
import { TransferirIdentificadorDialog } from "@/features/crm/transferir-identificador-dialog";
import { DialogoDeCargo, DialogoTrocarAdmin } from "@/features/crm/vinculos-da-empresa";
import { marcarChegada } from "@/features/shell/recente";
import {
  AcoesDoCabecalho,
  ActionMenu,
  AvisosFlutuantes,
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
  StateSeal,
  TextInput,
  Toast,
  Toggle,
  formatarNumero,
  limparTextoDoDominio,
  type ItemDeMenu,
} from "@/features/shell/ui";
import { useFormat } from "@/features/shell/use-format";

type Contato = ContatoDetalhado["contato"];

/** Executa uma gravação: limpa os avisos, mostra o sucesso, ou a recusa. Devolve se deu certo. */
type Agir = (acao: () => Promise<unknown>, sucesso?: string) => Promise<boolean>;

/** O parâmetro que a página põe ao trazer quem abriu o endereço de um Contato absorvido (escritor-C-06). */
export const PARAMETRO_MESCLADO = "mesclado";

/** O motivo do Salvar desligado enquanto o Editar Contato não mudou nada (o mesmo texto do Editar Empresa). */
export const NADA_PARA_SALVAR_NO_CONTATO = "Nada para salvar.";

function valoresDoContato(contato: Contato): ValoresDoContato {
  return {
    nome: contato.nome ?? "",
    sobrenome: contato.sobrenome ?? "",
    email: "",
    telefone: "",
    whatsapp: "",
    instagram: "",
    // O formulário abre a data como se digita (DD/MM/AAAA, U-111).
    dataNascimento: contato.dataNascimento ? civilParaDataDigitada(contato.dataNascimento) : "",
    idioma: contato.idioma ?? "",
    fusoHorario: contato.fusoHorario ?? "",
    descricao: contato.descricao ?? "",
    origem: contato.origem ?? "",
    qualificacao: contato.qualificacao ?? "",
    proprietarioId: contato.proprietarioId,
  };
}

/** "Editar Contato": o mesmo corpo da criação, sem os Identificadores (que têm seção própria). */
function DialogoDeEdicao({
  detalhado,
  onFechar,
  agir,
}: {
  readonly detalhado: ContatoDetalhado;
  readonly onFechar: () => void;
  readonly agir: Agir;
}) {
  const [inicial] = useState<ValoresDoContato>(() => valoresDoContato(detalhado.contato));
  const [valores, setValores] = useState<ValoresDoContato>(inicial);
  const [erros, setErros] = useState<ErrosDoContato>({});
  const [salvando, setSalvando] = useState(false);
  // Fechamento · Frente B (U-124, revisão): a régua do Editar Empresa. "Mudou" é o que o PATCH levaria de diferente
  // (`edicaoDeContatoMudou`); enquanto nada mudou, o Salvar fica desligado com "Nada para salvar.".
  const mudou = edicaoDeContatoMudou(inicial, valores);
  // U-088: com algo mudado, o Esc, o X, o clique fora e o Cancelar perguntam antes de descartar (como no Editar Empresa).
  const descarte = useDescarteConfirmado({
    sujo: mudou,
    fechar: onFechar,
    oQueSePerde: "O que você mudou neste Contato ainda não foi salvo e se perde ao fechar.",
  });
  const motivoDoSalvar = salvando ? "Gravando o Contato…" : mudou ? undefined : NADA_PARA_SALVAR_NO_CONTATO;

  const salvar = async () => {
    const montado = montarEdicaoDeContato(valores, detalhado.identificadores.length);
    if (!montado.ok) {
      setErros(montado.erros);
      return;
    }
    setErros({});
    setSalvando(true);
    const deuCerto = await agir(() => editarContato(detalhado.contato.id, montado.corpo), "Alterações salvas.");
    setSalvando(false);
    if (deuCerto) onFechar();
  };

  return (
    <>
      <ConfirmDialog
        modo="formulario"
        open
        wide
        title="Editar Contato"
        description="Os Identificadores ficam na seção própria, logo abaixo."
        confirmLabel="Salvar alterações"
        {...(motivoDoSalvar ? { confirmDisabledReason: motivoDoSalvar } : {})}
        onConfirm={() => void salvar()}
        onCancel={descarte.pedirParaFechar}
      >
        <FormularioDeContato
          valores={valores}
          onChange={(proximo) => {
            // Só o erro do campo que mudou some: o outro campo inválido continua marcado até o próximo envio.
            setErros(errosSemOQueMudou(erros, valores, proximo));
            setValores(proximo);
          }}
          erros={erros}
          comIdentificadores={false}
        />
      </ConfirmDialog>
      {/* A pergunta é irmã do diálogo, depois dele (nunca dentro: Lei 2), e é o último aria-modal: o Esc é dela. */}
      {descarte.dialogo}
    </>
  );
}

function LinhaDeDado({ rotulo, children }: { readonly rotulo: string; readonly children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <dt className="app-meta shrink-0">{rotulo}</dt>
      <dd className="app-base min-w-0 break-words text-right" style={{ color: "var(--texto)" }}>
        {children}
      </dd>
    </div>
  );
}

/** O texto que se vê de um Identificador: o que a pessoa digitou, ou o canônico. */
const valorDoIdentificador = (identificador: IdentificadorDeContato): string => identificador.valorExibido ?? identificador.valor;

function SecaoDeIdentificadores({
  detalhado,
  nome,
  somenteLeitura,
  motivo,
  agir,
  avisar,
  onTransferir,
}: {
  readonly detalhado: ContatoDetalhado;
  readonly nome: string;
  readonly somenteLeitura: boolean;
  readonly motivo: string | undefined;
  readonly agir: Agir;
  /** O aviso de sucesso da ficha (a remoção confirmada no diálogo, que guarda a própria recusa). */
  readonly avisar: (texto: string) => void;
  /** Abre o diálogo de transferência para esse Identificador. */
  readonly onTransferir: (identificador: IdentificadorDeContato) => void;
}) {
  const { contato, identificadores } = detalhado;
  const [adicionando, setAdicionando] = useState(false);
  const [tipo, setTipo] = useState<TipoIdentificadorContato>("email");
  const [valor, setValor] = useState("");
  const [erro, setErro] = useState<string | undefined>(undefined);
  const [removendo, setRemovendo] = useState<IdentificadorDeContato | null>(null);
  const abrir = useRef<HTMLButtonElement>(null);
  const campo = useRef<HTMLSpanElement>(null);
  const idDoFormulario = useId();
  // Depois de remover, a linha some com o ⋯ que abriu o diálogo: o foco vai ao "Adicionar Identificador" (C7).
  const focarAdicionar = useRef(false);

  // O formulário que abre leva o foco ao valor (crm-43: o foco ficava no botão de origem).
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
    const validacao = validarIdentificadorDeContato({ tipo, valor: valor.trim() });
    if (!validacao.ok) {
      setErro(limparTextoDoDominio(validacao.error));
      return;
    }
    setErro(undefined);
    // O servidor normaliza e é a autoridade; a tela mandou só o que a pessoa digitou.
    const deuCerto = await agir(() => adicionarIdentificador(contato.id, { tipo, valor: valor.trim() }), "Identificador adicionado.");
    if (deuCerto) fecharFormulario();
  };

  /**
   * INV-CON-01 antes do clique (§10): sem Nome, o último Identificador não sai
   * nem é transferido (a api recusaria os dois com 409). A frase é a do domínio,
   * a mesma `validarContato` que a api aplica aos Identificadores que sobram.
   */
  const motivoDeTirar = (identificador: IdentificadorDeContato): string | undefined => {
    const regra = validarContato({ nome: contato.nome, identificadores: identificadores.filter((outro) => outro.id !== identificador.id) });
    return regra.ok ? undefined : limparTextoDoDominio(regra.error);
  };

  const acoesDe = (identificador: IdentificadorDeContato): ItemDeMenu[] => {
    const comMotivo = motivo ? { disabledReason: motivo } : {};
    const tirar = motivo ?? motivoDeTirar(identificador);
    const semTirar = tirar !== undefined ? { disabledReason: tirar } : {};
    const itens: ItemDeMenu[] = [];
    if (!identificador.principal) {
      itens.push({ label: "Tornar principal", onSelect: () => void agir(() => editarIdentificador(contato.id, identificador.id, { principal: true })), ...comMotivo });
    }
    if (!identificador.verificado) {
      itens.push({ label: "Marcar como verificado", onSelect: () => void agir(() => editarIdentificador(contato.id, identificador.id, { verificado: true })), ...comMotivo });
    }
    itens.push({ label: "Transferir…", onSelect: () => onTransferir(identificador), ...semTirar });
    itens.push({ label: "Remover", destructive: true, separador: true, onSelect: () => setRemovendo(identificador), ...semTirar });
    return itens;
  };

  const linha = (identificador: IdentificadorDeContato) => (
    <li key={identificador.id} className="flex flex-wrap items-center gap-2 py-2" style={{ borderBottom: "1px solid var(--linha-sutil)" }}>
      <Pilula>{ROTULO_DO_TIPO_DE_IDENTIFICADOR[identificador.tipo]}</Pilula>
      <span className="app-base min-w-0 flex-1 break-words">{valorDoIdentificador(identificador)}</span>
      {identificador.principal ? <Pilula tom="info">principal</Pilula> : null}
      {identificador.verificado ? <Pilula tom="sucesso">verificado</Pilula> : null}
      {somenteLeitura ? null : <ActionMenu label={`Ações de ${valorDoIdentificador(identificador)}`} items={acoesDe(identificador)} />}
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
        <Painel id={idDoFormulario} className="mb-3 grid gap-3 p-4 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
          <Field label="Tipo">
            {(id) => (
              <Select
                id={id}
                value={tipo}
                options={TIPOS_IDENTIFICADOR_CONTATO.map((t) => ({ value: t, label: ROTULO_DO_TIPO_DE_IDENTIFICADOR[t] }))}
                onChange={(proximo) => setTipo(proximo as TipoIdentificadorContato)}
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
        <EmptyState compact title="Nenhum Identificador." hint="Adicione um e-mail, telefone, WhatsApp ou Instagram." />
      ) : (
        <Painel className="px-4">
          <ul>{identificadores.map(linha)}</ul>
        </Painel>
      )}
      {removendo ? (
        // A recusa (404 do que outra aba já removeu, 403, rede) fica DENTRO do diálogo, não no aviso atrás do véu.
        <ConfirmacaoComRecusa
          titulo={`Remover ${valorDoIdentificador(removendo)}?`}
          descricao={`As próximas Mensagens que chegarem por ele não vão mais para ${nome}. As Conversas já trocadas continuam com este Contato.`}
          rotuloDoConfirmar="Remover Identificador"
          rotuloEmEspera="Removendo…"
          destrutiva
          falhaPadrao="Não foi possível remover o Identificador. Tente de novo."
          executar={() => removerIdentificador(contato.id, removendo.id)}
          aoConcluir={() => {
            focarAdicionar.current = true;
            setRemovendo(null);
            avisar(`${valorDoIdentificador(removendo)} removido.`);
          }}
          aoFechar={() => setRemovendo(null)}
        />
      ) : null}
    </Section>
  );
}

/** Salvar e Descartar só aparecem quando há o que salvar: seção sem mudança não tem botão solto (crm-42). */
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
  contato,
  somenteLeitura,
  motivo,
  agir,
}: {
  readonly contato: Contato;
  readonly somenteLeitura: boolean;
  readonly motivo: string | undefined;
  readonly agir: Agir;
}) {
  const [rascunho, setRascunho] = useState<readonly Endereco[]>(contato.enderecos);
  const [erro, setErro] = useState<string | undefined>(undefined);
  // Descartar REMONTA o editor (a chave): o erro interno dele sai junto com o rascunho.
  const [versao, setVersao] = useState(0);
  const sujo = JSON.stringify(rascunho) !== JSON.stringify(contato.enderecos);

  return (
    // A contagem é a do que está salvo (U-121): a linha nova do rascunho não conta antes de "Salvar endereços".
    <Section title="Endereços" count={contato.enderecos.length}>
      <EditorDeEnderecos
        key={versao}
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
          onSalvar={() => void agir(() => editarContato(contato.id, { enderecos: [...rascunho] }), "Alterações salvas.")}
          onDescartar={() => {
            setRascunho(contato.enderecos);
            setErro(undefined);
            setVersao((atual) => atual + 1);
          }}
        />
      ) : null}
    </Section>
  );
}

function SecaoDeCamposAdicionais({
  contato,
  somenteLeitura,
  motivo,
  agir,
}: {
  readonly contato: Contato;
  readonly somenteLeitura: boolean;
  readonly motivo: string | undefined;
  readonly agir: Agir;
}) {
  const [rascunho, setRascunho] = useState<CamposAdicionais>(contato.camposAdicionais);
  const [erro, setErro] = useState<string | undefined>(undefined);
  // O editor guarda as LINHAS dele (iniciadas uma vez só): Descartar o remonta (a chave), senão o campo
  // continuava mostrando o valor descartado e a próxima edição o devolvia ao rascunho.
  const [versao, setVersao] = useState(0);
  const sujo = JSON.stringify(rascunho) !== JSON.stringify(contato.camposAdicionais);

  return (
    // A contagem é a do que está salvo (U-121), como a dos Endereços.
    <Section title="Campos adicionais" count={Object.keys(contato.camposAdicionais).length}>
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
          onSalvar={() => void agir(() => editarContato(contato.id, { camposAdicionais: rascunho }), "Alterações salvas.")}
          onDescartar={() => {
            setRascunho(contato.camposAdicionais);
            setErro(undefined);
            setVersao((atual) => atual + 1);
          }}
        />
      ) : null}
    </Section>
  );
}

/**
 * "Vincular a uma Empresa" (escritor-C-07): a mesma rota da ficha da Empresa
 * (`POST /empresas/:id/contatos`), daqui. A Empresa sai da busca (sem as que já
 * têm vínculo vigente); a recusa da api fica no diálogo.
 */
function DialogoDeVincularEmpresa({
  contatoId,
  nome,
  jaVinculadas,
  onFechar,
  avisar,
}: {
  readonly contatoId: string;
  readonly nome: string;
  readonly jaVinculadas: readonly string[];
  readonly onFechar: () => void;
  readonly avisar: (texto: string) => void;
}) {
  const [empresa, setEmpresa] = useState<RegistroEscolhido | null>(null);
  const [cargo, setCargo] = useState("");
  const [admin, setAdmin] = useState(false);
  const [recusa, setRecusa] = useState<ErroDeApi | null>(null);
  const [enviando, setEnviando] = useState(false);
  const motivo = enviando ? "Vinculando…" : empresa === null ? "Escolha a Empresa." : undefined;

  const vincular = async () => {
    if (empresa === null) return;
    setRecusa(null);
    setEnviando(true);
    try {
      await vincularContatoAEmpresa(empresa.id, { contatoId, ...(cargo.trim() !== "" ? { cargo: cargo.trim() } : {}), admin });
      avisar(`${nome} vinculado a ${empresa.nome}.`);
      onFechar();
    } catch (falha) {
      setRecusa(comoErroDeApi(falha, "Não foi possível vincular o Contato. Tente de novo."));
      setEnviando(false);
    }
  };

  return (
    <ConfirmDialog
      modo="formulario"
      open
      wide
      title="Vincular a uma Empresa"
      description={`${nome} passa a constar entre os Contatos da Empresa escolhida.`}
      confirmLabel="Vincular"
      {...(motivo ? { confirmDisabledReason: motivo } : {})}
      confirmCarregando={enviando}
      onConfirm={() => void vincular()}
      onCancel={onFechar}
    >
      <div className="grid gap-3">
        <MensagemDeRecusa erro={recusa} onFechar={() => setRecusa(null)} />
        <Field label="Empresa">
          {(id) => (
            <SeletorDeRegistro id={id} recurso="empresas" rotulo="Buscar Empresa" valor={empresa} onChange={setEmpresa} excluirIds={jaVinculadas} />
          )}
        </Field>
        <Field label="Cargo">{(id) => <TextInput id={id} value={cargo} onChange={setCargo} />}</Field>
        <CampoDeAdmin ligado={admin} onChange={setAdmin} />
      </div>
    </ConfirmDialog>
  );
}

function CampoDeAdmin({ ligado, onChange }: { readonly ligado: boolean; readonly onChange: (ligado: boolean) => void }) {
  const idDoRotulo = useId();
  return (
    <span className="flex items-center gap-2">
      <span id={idDoRotulo} className="app-base">
        Admin da Empresa
      </span>
      <Toggle checked={ligado} onChange={onChange} labelledBy={idDoRotulo} />
    </span>
  );
}

type VinculoDoContato = ContatoDetalhado["vinculos"][number];

/**
 * "Encerrar vínculo" pela ficha do Contato (U-257): a mesma rota e a mesma confirmação da ficha da Empresa. O
 * admin a ficha do Contato não enxerga inteiro (ela traz só os vínculos DESTE Contato), então, para um vínculo de
 * admin, a confirmação lê a Empresa e confere a MESMA `validarRetiradaDeAdmin` antes do clique: o último admin trava
 * o confirmar com a frase do domínio e leva à ficha da Empresa, onde mora o "Trocar admin…". Enquanto lê, espera;
 * a leitura que falha não trava (decide a api, cuja recusa fica dentro do diálogo).
 */
function EncerrarVinculoDoContato({
  vinculo,
  contatoNome,
  aoConcluir,
  aoFechar,
}: {
  readonly vinculo: VinculoDoContato;
  readonly contatoNome: string;
  readonly aoConcluir: () => void;
  readonly aoFechar: () => void;
}) {
  const empresa = useEmpresa(vinculo.admin ? vinculo.empresaId : undefined);
  const retirada = empresa.data ? validarRetiradaDeAdmin(empresa.data.vinculos, vinculo.id) : undefined;
  const impedimento = !vinculo.admin
    ? undefined
    : empresa.data === undefined
      ? empresa.error
        ? undefined
        : { frase: "Conferindo os admins da Empresa…", corpo: null }
      : retirada && !retirada.ok
        ? {
            frase: limparTextoDoDominio(retirada.error),
            corpo: (
              <p role="note" className="app-base">
                {limparTextoDoDominio(retirada.error)}{" "}
                <Link href={`/crm/empresas/${vinculo.empresaId}`} className="underline" style={{ color: "var(--texto)" }}>
                  {`Trocar o admin em ${vinculo.empresaNome}`}
                </Link>
              </p>
            ),
          }
        : undefined;

  return (
    <ConfirmacaoComRecusa
      titulo={`Encerrar o vínculo com ${vinculo.empresaNome}?`}
      descricao={`${contatoNome} deixa de constar entre os Contatos de ${vinculo.empresaNome}. A Empresa continua existindo, e o vínculo fica em “Vínculos encerrados”.`}
      rotuloDoConfirmar="Encerrar vínculo"
      rotuloEmEspera="Encerrando…"
      destrutiva
      falhaPadrao="Não foi possível encerrar o vínculo. Tente de novo."
      executar={() => encerrarVinculo(vinculo.empresaId, vinculo.id)}
      aoConcluir={aoConcluir}
      aoFechar={aoFechar}
      impedimento={impedimento}
    />
  );
}

function SecaoDeEmpresas({
  contatoNome,
  vinculos,
  podeVincular,
  motivoDeVincular,
  onVincular,
  avisar,
}: {
  readonly contatoNome: string;
  readonly vinculos: ContatoDetalhado["vinculos"];
  readonly podeVincular: boolean;
  readonly motivoDeVincular: string | undefined;
  readonly onVincular: () => void;
  /** O aviso de sucesso da ficha (o cargo salvo, o vínculo encerrado). */
  readonly avisar: (texto: string) => void;
}) {
  const fmt = useFormat();
  const vigentes = vinculos.filter((vinculo) => vinculo.fim === null);
  const encerrados = vinculos.filter((vinculo) => vinculo.fim !== null);
  const [editandoCargo, setEditandoCargo] = useState<VinculoDoContato | null>(null);
  const [encerrando, setEncerrando] = useState<VinculoDoContato | null>(null);
  const vincular = useRef<HTMLButtonElement>(null);
  // Encerrado o vínculo, a linha vai para "Vínculos encerrados" com o ⋯ que tinha o foco: ele vai ao "Vincular a uma Empresa".
  const focarVincular = useRef(false);

  // Roda depois de o diálogo fechar e devolver o foco ao ⋯ (que já saiu da lista dos vigentes).
  useEffect(() => {
    if (encerrando !== null || !focarVincular.current) return;
    focarVincular.current = false;
    vincular.current?.focus();
  }, [encerrando]);

  /** U-257: o ⋯ da Empresa vigente, com o que a ficha da Empresa oferece para o vínculo (o admin se troca lá). */
  const acoesDe = (vinculo: VinculoDoContato): ItemDeMenu[] => {
    const comMotivo = motivoDeVincular ? { disabledReason: motivoDeVincular } : {};
    return [
      { label: "Editar cargo…", onSelect: () => setEditandoCargo(vinculo), ...comMotivo },
      { label: "Encerrar vínculo", destructive: true, separador: true, onSelect: () => setEncerrando(vinculo), ...comMotivo },
    ];
  };

  const linha = (vinculo: VinculoDoContato) => (
    <li key={vinculo.id} className="flex flex-wrap items-center gap-2 py-2" style={{ borderBottom: "1px solid var(--linha-sutil)" }}>
      <Link href={`/crm/empresas/${vinculo.empresaId}`} className="app-base underline" style={{ color: "var(--texto)" }}>
        {vinculo.empresaNome}
      </Link>
      {vinculo.cargo ? <span className="app-base">{vinculo.cargo}</span> : null}
      {vinculo.admin ? <Pilula tom="info">admin</Pilula> : null}
      <span className="app-meta min-w-0 flex-1">
        {vinculo.fim !== null
          ? `encerrado em ${fmt.civilDate(vinculo.fim)}`
          : vinculo.inicio !== null
            ? `desde ${fmt.civilDate(vinculo.inicio)}`
            : null}
      </span>
      {podeVincular && vinculo.fim === null ? <ActionMenu label={`Ações de ${vinculo.empresaNome}`} items={acoesDe(vinculo)} /> : null}
    </li>
  );

  return (
    <Section
      title="Empresas"
      count={vigentes.length}
      action={
        podeVincular ? (
          <Button ref={vincular} size="sm" onClick={onVincular} {...(motivoDeVincular ? { disabled: true, disabledReason: motivoDeVincular } : {})}>
            Vincular a uma Empresa
          </Button>
        ) : undefined
      }
    >
      {vinculos.length === 0 ? (
        <EmptyState
          compact
          title="Este Contato não está vinculado a nenhuma Empresa."
          {...(podeVincular ? { hint: "Vincule com “Vincular a uma Empresa”. O cargo e o vínculo se editam aqui; o admin se troca na ficha da Empresa." } : {})}
        />
      ) : (
        <Painel className="px-4">
          <ul>{vigentes.map(linha)}</ul>
          {encerrados.length > 0 ? (
            <details className="py-2">
              <summary className="app-meta cursor-pointer">{`Vínculos encerrados (${formatarNumero(encerrados.length)})`}</summary>
              <ul>{encerrados.map(linha)}</ul>
            </details>
          ) : null}
        </Painel>
      )}
      {editandoCargo !== null ? (
        <DialogoDeCargo
          empresaId={editandoCargo.empresaId}
          vinculoId={editandoCargo.id}
          cargoAtual={editandoCargo.cargo}
          titulo={`Cargo em ${editandoCargo.empresaNome}`}
          onFechar={() => setEditandoCargo(null)}
          avisar={avisar}
        />
      ) : null}
      {encerrando !== null ? (
        <EncerrarVinculoDoContato
          vinculo={encerrando}
          contatoNome={contatoNome}
          aoConcluir={() => {
            focarVincular.current = true;
            setEncerrando(null);
            avisar(`Vínculo com ${encerrando.empresaNome} encerrado.`);
          }}
          aoFechar={() => setEncerrando(null)}
        />
      ) : null}
    </Section>
  );
}

/** O alvo do "Trocar o admin de {Empresa}" que a recusa da exclusão oferece (Terceira passada · P3-8, U-235 b). */
interface AlvoDaTrocaDeAdmin {
  readonly empresaId: string;
  /** O vínculo de admin DESTE Contato na Empresa: é ele que sai. */
  readonly vinculoId: string;
  readonly nome: string;
}

/**
 * P3-8 (revisão do U-235 b): o confirmar da troca quando a Empresa não está ativa. A api só troca o admin de Empresa
 * `ativo` (a `edicao` recusa com `EMPRESA_INATIVA`, "Restaure a Empresa antes de editar.").
 */
const RESTAURE_A_EMPRESA_ANTES_DA_TROCA = "Restaure a Empresa antes de trocar o admin.";

/**
 * U-235 (b): o "Trocar admin" aberto da ficha do Contato, pela saída da recusa da exclusão. Lê a Empresa (o diálogo
 * precisa dos admins dela) e desenha o MESMO `DialogoTrocarAdmin` da ficha da Empresa; enquanto lê, o diálogo de espera
 * no molde da restauração da Lixeira das Empresas. O sucesso vai ao aviso da ficha, e o gravar das Empresas já revalida
 * `/contatos`: o vínculo deste Contato deixa de ser admin, e o Excluir aberto de novo confere sem o bloqueio.
 *
 * A Empresa fora do `ativo` (revisão da P3-8): a arquivada também bloqueia a exclusão (a conferência e a api só deixam
 * de fora a da lixeira), mas a api não troca o admin dela. Então não há formulário para preencher e só depois ser
 * recusado: o diálogo diz o estado, leva à ficha da Empresa (onde ela se restaura) e o confirmar fica desligado com a
 * frase. A própria ficha da Empresa já não oferece "Trocar admin…" fora do `ativo` (`VinculosDaEmpresa podeEditar`). A
 * `key` troca o diálogo de espera por este, em vez de só mudar a descrição dele: o foco entra de novo e o leitor de
 * tela ouve o diálogo com a frase nova, como na troca da espera pelo formulário.
 */
function TrocaDeAdminDaFicha({
  alvo,
  onFechar,
  avisar,
}: {
  readonly alvo: AlvoDaTrocaDeAdmin;
  readonly onFechar: () => void;
  readonly avisar: (texto: string) => void;
}) {
  const { data, error } = useEmpresa(alvo.empresaId);
  if (data && data.empresa.estado === "ativo") {
    return <DialogoTrocarAdmin detalhado={data} vinculoAtualId={alvo.vinculoId} onFechar={onFechar} avisar={avisar} />;
  }
  if (data) {
    const nomeDaEmpresa = nomeDeExibicaoDaEmpresa(data.empresa);
    return (
      <ConfirmDialog
        key="empresa-fora-do-ativo"
        modo="formulario"
        open
        title={`Trocar o admin de ${nomeDaEmpresa}`}
        description={`${nomeDaEmpresa} está ${data.empresa.estado === "arquivado" ? "arquivada" : "na lixeira"}. ${RESTAURE_A_EMPRESA_ANTES_DA_TROCA}`}
        confirmLabel="Trocar admin"
        confirmDisabledReason={RESTAURE_A_EMPRESA_ANTES_DA_TROCA}
        onConfirm={() => undefined}
        onCancel={onFechar}
      >
        <p className="app-base">
          <Link href={`/crm/empresas/${alvo.empresaId}`} className="underline" style={{ color: "var(--texto)" }}>
            {`Abrir a ficha de ${nomeDaEmpresa}`}
          </Link>
        </p>
      </ConfirmDialog>
    );
  }
  return (
    <ConfirmDialog
      modo="formulario"
      open
      title={`Trocar o admin de ${alvo.nome}`}
      description={error ? "Não foi possível abrir a Empresa. Tente de novo." : "Carregando a Empresa…"}
      confirmLabel="Trocar admin"
      confirmDisabledReason={error ? "Não foi possível carregar a Empresa." : "Carregando a Empresa…"}
      onConfirm={() => undefined}
      onCancel={onFechar}
    />
  );
}

/**
 * O aviso de quem chegou pelo endereço de um Contato absorvido (escritor-C-06):
 * a página o traz com `?mesclado=<absorvido>`, e o aviso diz quem foi mesclado
 * aqui e quando, em vez de abrir outro Contato calado.
 */
function useAvisoDeMesclagem(contatoId: string, nome: string): { readonly texto: string | null; readonly dispensar: () => void } {
  const parametros = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const fmt = useFormat();
  const mescladoId = parametros.get(PARAMETRO_MESCLADO);
  const absorvido = useContato(mescladoId ?? undefined);
  const dele = absorvido.data?.contato;
  const texto =
    dele && dele.estado === "mesclado" && dele.mescladoEmId === contatoId
      ? `${nomeDeExibicaoDoContato(dele)} foi mesclado em ${nome}${dele.mescladoEm ? ` em ${fmt.instant(dele.mescladoEm)}` : ""}. O endereço antigo leva para cá.`
      : null;
  const dispensar = () => {
    const seguinte = new URLSearchParams(parametros.toString());
    seguinte.delete(PARAMETRO_MESCLADO);
    router.replace(seguinte.size > 0 ? `${pathname}?${seguinte}` : pathname, { scroll: false });
  };
  return { texto, dispensar };
}

export function FichaDeContato({ contatoId, detalhado }: { readonly contatoId: string; readonly detalhado: ContatoDetalhado }) {
  const { contato, identificadores, vinculos } = detalhado;
  const router = useRouter();
  const fmt = useFormat();
  const nomeDoMembro = useNomeDoMembro();
  const catalogo = useData((data) => data.catalog);
  const motivoDeEscrita = usePodeNoCrm("editar", "contato");
  const motivoDeVincular = usePodeNoCrm("editar", "empresa");
  const [editando, setEditando] = useState(false);
  const [mesclando, setMesclando] = useState(false);
  const [vinculando, setVinculando] = useState(false);
  const [transferindo, setTransferindo] = useState<IdentificadorDeContato | null>(null);
  // P3-8 (U-235 b): a Empresa cujo admin se troca daqui, pela saída da recusa da exclusão.
  const [trocandoAdmin, setTrocandoAdmin] = useState<AlvoDaTrocaDeAdmin | null>(null);
  // O aviso da ficha é um só: o das seções (o "Negócio criado." com "Abrir Negócio", o consentimento) também vem para cá.
  const [aviso, setAviso] = useState<{ readonly texto: string; readonly acao?: ReactNode } | null>(null);
  const [recusa, setRecusa] = useState<ErroDeApi | null>(null);

  const principal = identificadores.find((identificador) => identificador.principal);
  const nome = nomeDeExibicaoDoContato(contato, principal ? (principal.valorExibido ?? principal.valor) : null);
  const ativo = contato.estado === "ativo";
  const mesclagem = useAvisoDeMesclagem(contatoId, nome);
  // P3-8 (U-235 d, §10): quem absorveu outro numa mesclagem nunca sai de vez; o item fica desligado com a frase.
  const absorveu = useAbsorveuNaMesclagem(contatoId);

  const avisar = (texto: string, acao?: ReactNode) => {
    setRecusa(null);
    setAviso({ texto, ...(acao ? { acao } : {}) });
  };

  const agir: Agir = async (acao, sucesso) => {
    setRecusa(null);
    setAviso(null);
    try {
      await acao();
      if (sucesso) setAviso({ texto: sucesso });
      return true;
    } catch (falha) {
      setRecusa(comoErroDeApi(falha, "Não foi possível concluir a ação. Tente de novo."));
      return false;
    }
  };

  /**
   * P3-8 (U-235 b): a saída da recusa da exclusão quando este Contato é o único admin de uma Empresa (o impedimento da
   * conferência ou o 409 da api, com `bloqueios.empresas`). Para cada Empresa do bloqueio em que ele tem o vínculo de
   * admin vigente, "Trocar o admin de {Empresa}" fecha a exclusão e abre aqui o diálogo da ficha da Empresa (o molde do
   * "Migrar Negócios" do Funil), desligado com a frase do Papel que não edita Empresa.
   */
  const saidaDaRecusa = (erro: ErroDeApi, fechar: () => void): ReactNode => {
    const alvos = (erro.bloqueios?.empresas ?? []).flatMap((empresa) => {
      const vinculo = vinculos.find((outro) => outro.empresaId === empresa.id && outro.admin && outro.fim === null);
      return vinculo ? [{ empresaId: empresa.id, vinculoId: vinculo.id, nome: empresa.nome }] : [];
    });
    if (alvos.length === 0) return null;
    return (
      <span className="flex flex-wrap items-center gap-2">
        {alvos.map((alvo) => (
          <Button
            key={alvo.empresaId}
            size="sm"
            onClick={() => {
              fechar();
              setTrocandoAdmin(alvo);
            }}
            {...(motivoDeVincular ? { disabled: true, disabledReason: motivoDeVincular } : {})}
          >
            {`Trocar o admin de ${alvo.nome}`}
          </Button>
        ))}
      </span>
    );
  };

  const ciclo = useCicloDeVidaDoRegistro({
    tipo: "contato",
    // Um Contato `mesclado` nunca chega a ser desenhado (o retorno abaixo); para o ciclo, ele não tem ações.
    estado: contato.estado === "mesclado" ? "arquivado" : contato.estado,
    rotulo: nome,
    motivoSemPermissao: motivoDeEscrita,
    onArquivar: () => void agir(() => arquivarContato(contatoId), `${nome} arquivado.`),
    onRestaurar: () => void agir(() => restaurarContato(contatoId), `${nome} restaurado.`),
    enviarParaLixeira: () => enviarContatoParaLixeira(contatoId),
    aoEnviarParaLixeira: () => avisar(`${nome} foi para a Lixeira.`),
    excluirPermanentemente: () => excluirContatoPermanentemente(contatoId),
    aoExcluirPermanentemente: () => {
      // A ficha some: o aviso viaja com a navegação até a Lixeira da lista.
      marcarChegada("/crm/contatos", `${nome} excluído permanentemente.`);
      router.push("/crm/contatos?estado=na_lixeira");
    },
    motivoParaNaoExcluirPermanentemente: absorveu ? FRASE_DO_CONTATO_QUE_ABSORVEU : undefined,
    conferirLixeira: (aoConferir) => <ConferenciaDoContato contatoId={contatoId} acao="lixeira" aoConferir={aoConferir} />,
    conferirExclusao: (aoConferir) => <ConferenciaDoContato contatoId={contatoId} acao="permanente" aoConferir={aoConferir} />,
    saidaDaRecusa,
  });

  // Um Contato `mesclado` é terminal e somente leitura (RN-CON-14): a página redireciona para o
  // sobrevivente antes de chegar aqui, então a ficha nunca desenha um. O retorno vem DEPOIS dos
  // hooks (regra dos hooks) e estreita o estado para os componentes de ciclo de vida, que só
  // conhecem os três estados comuns do CRM.
  if (contato.estado === "mesclado") return null;

  // Só se mescla Contato ativo ou arquivado (RN-CON-14): a frase é a da MESMA regra que a api aplica.
  const doEstado = validarMesclagem({ id: contatoId, estado: contato.estado }, { id: "outro", estado: "ativo" });
  const motivoDeMesclar = motivoDeEscrita ?? (doEstado.ok ? undefined : limparTextoDoDominio(doEstado.error));

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        // Terceira passada · P3-3 (U-004, parte b): a trilha de volta à lista, no molde do Negócio.
        path={
          <Link href="/crm/contatos" className="hover:underline">
            Contatos
          </Link>
        }
        title={nome}
        seal={<StateSeal state={seloDoEstado(contato.estado)} genero="masculino" />}
        meta={`Proprietário: ${nomeDoMembro(contato.proprietarioId)}`}
        actions={
          <AcoesDoCabecalho
            // Fechamento · Frente C (U-004): Editar é a primeira parada da ficha, antes do ⋯, que guarda o raro e o
            // destrutivo (Mesclar, e no fim Arquivar e Excluir). Morava na régua "Dados", depois do ⋯ na ordem do Tab.
            secundarias={ativo ? [{ rotulo: "Editar", onClick: () => setEditando(true), ...(motivoDeEscrita ? { desligadoPor: motivoDeEscrita } : {}) }] : []}
            {...(ciclo.primaria ? { primaria: ciclo.primaria } : {})}
            // Terceira passada · P3-3 (r2-crm-2-01): a frase do Papel, que também desliga o Excluir, fica à vista uma vez,
            // sob ele; "Mesclar com…" e "Arquivar" a guardam na dica.
            menu={fraseUmaVezNoMenu(
              [{ label: "Mesclar com…", onSelect: () => setMesclando(true), ...(motivoDeMesclar ? { disabledReason: motivoDeMesclar } : {}) }, ...ciclo.menu],
              ciclo.destrutivas,
            )}
            destrutivas={ciclo.destrutivas}
            rotuloDoMenu={`Ações de ${nome}`}
          />
        }
      />
      {/* Os diálogos do cabeçalho moram fora dele (sticky com z-index, Lei 2). */}
      {ciclo.dialogos}
      {trocandoAdmin ? <TrocaDeAdminDaFicha alvo={trocandoAdmin} onFechar={() => setTrocandoAdmin(null)} avisar={avisar} /> : null}
      {mesclando ? <MesclarContatoDialog contatoId={contatoId} nome={nome} onFechar={() => setMesclando(false)} onMesclado={avisar} /> : null}

      <CorpoDeTela>
        <AvisosFlutuantes>
          {mesclagem.texto ? (
            <Toast tone="neutral" onDismiss={mesclagem.dispensar}>
              {mesclagem.texto}
            </Toast>
          ) : null}
          {aviso ? (
            <Toast tone="success" onDismiss={() => setAviso(null)} {...(aviso.acao ? { acao: aviso.acao } : {})}>
              {aviso.texto}
            </Toast>
          ) : null}
          <MensagemDeRecusa erro={recusa} onFechar={() => setRecusa(null)} />
        </AvisosFlutuantes>

        {/* O "Editar" destes dados mora no cabeçalho, antes do ⋯ (Fechamento · Frente C). */}
        <Section title="Dados">
          {/* O Proprietário fica no cabeçalho (PADRÕES §1), uma vez só (escritor-C-22). */}
          <Painel className="p-4">
            <dl>
              <LinhaDeDado rotulo="Nome">{contato.nome ?? "não informado"}</LinhaDeDado>
              <LinhaDeDado rotulo="Sobrenome">{contato.sobrenome ?? "não informado"}</LinhaDeDado>
              <LinhaDeDado rotulo="Data de nascimento">{contato.dataNascimento ? fmt.civilDate(contato.dataNascimento) : "não informado"}</LinhaDeDado>
              <LinhaDeDado rotulo="Idioma">{contato.idioma ? rotuloDoIdioma(contato.idioma) : "não informado"}</LinhaDeDado>
              <LinhaDeDado rotulo="Fuso horário">{contato.fusoHorario ? rotuloDoFuso(contato.fusoHorario) : "não informado"}</LinhaDeDado>
              <LinhaDeDado rotulo="Origem">{contato.origem ?? "não informado"}</LinhaDeDado>
              <LinhaDeDado rotulo="Qualificação">{contato.qualificacao ? nomeDaQualificacao(catalogo, contato.qualificacao) : "não informado"}</LinhaDeDado>
              <LinhaDeDado rotulo="Descrição">{contato.descricao ?? "não informado"}</LinhaDeDado>
            </dl>
          </Painel>
        </Section>
        {editando ? <DialogoDeEdicao detalhado={detalhado} onFechar={() => setEditando(false)} agir={agir} /> : null}

        <SecaoDeIdentificadores
          detalhado={detalhado}
          nome={nome}
          somenteLeitura={!ativo}
          motivo={motivoDeEscrita}
          agir={agir}
          avisar={avisar}
          onTransferir={setTransferindo}
        />
        <SecaoDeEnderecos
          key={`enderecos-${JSON.stringify(contato.enderecos)}`}
          contato={contato}
          somenteLeitura={!ativo}
          motivo={motivoDeEscrita}
          agir={agir}
        />
        <SecaoDeCamposAdicionais
          key={`campos-${JSON.stringify(contato.camposAdicionais)}`}
          contato={contato}
          somenteLeitura={!ativo}
          motivo={motivoDeEscrita}
          agir={agir}
        />
        <SecaoDeEmpresas
          contatoNome={nome}
          vinculos={vinculos}
          podeVincular={ativo}
          motivoDeVincular={motivoDeVincular}
          onVincular={() => setVinculando(true)}
          avisar={avisar}
        />
        <NegociosDoRegistro contato={{ id: contatoId, nome }} avisar={avisar} />
        <NotasDoContato contatoId={contatoId} estado={contato.estado} motivo={motivoDeEscrita} />
        <ConsentimentosDoContato contatoId={contatoId} estado={contato.estado} motivo={motivoDeEscrita} avisar={avisar} />

        {transferindo ? (
          <TransferirIdentificadorDialog
            contatoId={contatoId}
            nome={nome}
            identificador={transferindo}
            onFechar={() => setTransferindo(null)}
            onTransferido={avisar}
          />
        ) : null}
        {vinculando ? (
          <DialogoDeVincularEmpresa
            contatoId={contatoId}
            nome={nome}
            jaVinculadas={vinculos.filter((vinculo) => vinculo.fim === null).map((vinculo) => vinculo.empresaId)}
            onFechar={() => setVinculando(false)}
            avisar={avisar}
          />
        ) : null}
      </CorpoDeTela>
    </div>
  );
}
