"use client";

/**
 * A ficha de Funil (D-04): as Etapas à esquerda, os atributos à direita, e o
 * ciclo de vida de D-06 com as recusas de D-07 visíveis.
 *
 * Recebe o `FunilDetalhado` pronto (a página lê por `useFunil`) e toda
 * gravação passa pelas mutações de `dados/crm/funis.ts`, que revalidam
 * `/funis` — o dado novo volta pela mesma prop.
 *
 * O CABEÇALHO (WP5 do pente fino, PADRÕES §1): "Restaurar" à vista só fora do
 * `ativo`; no ⋯ "Ações de {nome}": Definir como padrão, Migrar Negócios,
 * Arquivar e, no fim, separado e em vermelho, Excluir (`useCicloDeVidaDoRegistro`).
 * O que impede é conhecido antes do clique (§10) e o item fica desligado com a
 * frase do domínio: o Funil padrão não sai (`validarMudancaDeEstado`), Negócio
 * aberto segura o arquivamento e qualquer Negócio segura a Lixeira (D-07), e
 * "Migrar Negócios" está no mesmo menu. A recusa da api que ainda vier (uma
 * corrida) fica no diálogo, com "Migrar Negócios" como saída. Remover uma Etapa
 * passa sempre pelo diálogo (`?remapear-etapa=`), com ou sem Negócios.
 *
 * Um modelo de gravação só na página (Terceira passada · P3-3, U-089, a escolha (a)):
 * tudo grava no gesto. Nome e Descrição gravam ao sair do campo (o Nome também no
 * Enter) e dizem "Nome salvo" ou "Descrição salva"; a Etapa grava ao sair do campo
 * e diz "Salvo" na própria linha; as chaves gravam no clique e avisam. Antes o card
 * Funil pedia Salvar alterações e Descartar ao lado das Etapas que gravavam sozinhas.
 * "Privado" não esconde nada ainda (D-10): a chave não nasce no Novo
 * Funil e, aqui, só aparece num Funil já privado, para desligar (escritor-C-04).
 *
 * D-14: tudo que escreve só fica habilitado para Administrador e Proprietário
 * (`usePodeNoCrm(…, "funil")`); os outros Papéis leem a configuração inteira,
 * com os botões desabilitados e a linha de apoio sob o cabeçalho. Quem barra de
 * verdade é a api.
 *
 * D-02: Requisitos de Etapa e Transições permitidas não aparecem — a 007 não os
 * guarda. Todo texto vindo da api é renderizado como texto React (escapado).
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check } from "lucide-react";
import {
  fraseFunilComNegocios,
  fraseFunilComNegociosAbertos,
  validarMudancaDeEstado,
  validarNomeDeFunil,
  validarNovoPadrao,
  validarPrivacidade,
  type FunilDetalhado,
} from "@n1/dominio/crm/funis";
import type { ErroDeApi } from "@/dados/crm/cliente-crm";
import {
  arquivarFunil,
  definirFunilPadrao,
  editarFunil,
  enviarFunilParaLixeira,
  excluirFunilPermanentemente,
  restaurarFunil,
} from "@/dados/crm/funis";
import { usePodeNoCrm } from "@/dados/crm/sessao";
import { fraseUmaVezNoMenu, MensagemDeRecusa, oQueSeApagaDoFunil, seloDoEstado, useCicloDeVidaDoRegistro } from "@/features/crm/ciclo-de-vida";
import { EtapasDoFunil } from "@/features/crm/etapas-do-funil";
import { comoErroDeApi } from "@/features/crm/formulario-de-contato";
import { InterruptorRotulado, NOTA_DE_PRIVADO } from "@/features/crm/formulario-de-funil";
import { MigrateFunnelDialog, useMigrateFunnelDialog } from "@/features/crm/migrate-funnel-dialog";
import { RemoveStageDialog, useRemoveStageDialog } from "@/features/crm/remove-stage-dialog";
import { marcarChegada } from "@/features/shell/recente";
import {
  AcoesDoCabecalho,
  AvisosFlutuantes,
  Button,
  CorpoDeTela,
  Field,
  Icone,
  lerDuracao,
  motivoSemCodigo,
  PageHeader,
  Pilula,
  RecordPanel,
  StateSeal,
  TextArea,
  TextInput,
  Toast,
  contagem,
  limparTextoDoDominio,
  type ItemDeMenu,
} from "@/features/shell/ui";

/**
 * Executa uma gravação: limpa os avisos, mostra o sucesso, ou a recusa. Devolve se deu certo.
 * `tratar` pode assumir a recusa (devolvendo `true`) para mostrá-la num campo em vez do aviso de erro.
 */
type Agir = (acao: () => Promise<unknown>, sucesso?: string, tratar?: (erro: ErroDeApi) => boolean) => Promise<boolean>;

const MOTIVO_DE_FUNIL_INATIVO = "Restaure o Funil antes de editar.";
const NOTA_DE_PADRAO_PRIVADO = "O Funil padrão não pode ser privado. Defina outro Funil como padrão antes.";

type CampoDoPainel = "nome" | "descricao";

/**
 * Nome e Descrição gravam no gesto, como as Etapas e as chaves da mesma página (Terceira passada · P3-3, U-089, a
 * escolha (a) do plano): o Nome ao sair do campo e no Enter, a Descrição ao sair; só o que mudou, e o Nome só se o
 * domínio o aceita (`validarNomeDeFunil`; o nome em uso volta da api como erro do campo). Esc volta ao valor salvo sem
 * gravar e sem sair do campo. O que gravou diz "Nome salvo" ou "Descrição salva" por `--dur-aviso`, numa linha sob a
 * Descrição (sob o Nome, a linha empurraria a Descrição no instante em que o Tab chega nela). Sem Salvar e Descartar, e
 * sem a `key` que remontava o painel a cada gravação: o foco fica no campo (r2-crm-2-02; o Descartar que sumia com o
 * foco dentro o jogava no `<body>`).
 */
function PainelDoFunil({
  detalhado,
  podeEditar,
  motivo,
  agir,
}: {
  readonly detalhado: FunilDetalhado;
  readonly podeEditar: boolean;
  readonly motivo: string | undefined;
  readonly agir: Agir;
}) {
  const { funil } = detalhado;
  const descricaoDoServidor = funil.descricao ?? "";
  const [nome, setNome] = useState(funil.nome);
  const [descricao, setDescricao] = useState(descricaoDoServidor);
  const [erro, setErro] = useState<string | undefined>(undefined);
  const [salvo, setSalvo] = useState<CampoDoPainel | null>(null);
  /*
    A base do "mudou?" e do Esc: o que o servidor tem, ou o que este painel acabou de gravar enquanto a leitura nova não
    chega (o blur que segue um Enter não manda de novo o mesmo nome). Quando o servidor muda (a gravação voltou, outra
    aba editou), os campos acompanham SEM remontar, como a linha de Etapa.
  */
  const [gravado, setGravado] = useState({ nome: funil.nome, descricao: descricaoDoServidor });
  const [doServidor, setDoServidor] = useState({ nome: funil.nome, descricao: descricaoDoServidor });
  if (doServidor.nome !== funil.nome || doServidor.descricao !== descricaoDoServidor) {
    setDoServidor({ nome: funil.nome, descricao: descricaoDoServidor });
    setGravado({ nome: funil.nome, descricao: descricaoDoServidor });
    if (doServidor.nome !== funil.nome) setNome(funil.nome);
    if (doServidor.descricao !== descricaoDoServidor) setDescricao(descricaoDoServidor);
  }
  // O valor de cada campo que está indo à api: o mesmo valor não sai duas vezes enquanto a primeira não voltou.
  const emVoo = useRef<{ nome?: string; descricao?: string }>({});
  const privadoTravado = funil.padrao && !funil.privado;
  const desligado = !podeEditar ? { disabled: true, ...(motivo ? { disabledReason: motivo } : {}) } : {};

  // O "Salvo" é o retorno da gravação, não um estado do painel: some depois do prazo de leitura de um aviso (sem o
  // token resolvido, o jsdom e o servidor, o prazo é 0 e o status fica: melhor que sumir antes de ser lido).
  useEffect(() => {
    if (salvo === null) return;
    const prazo = lerDuracao("--dur-aviso", { medidor: true });
    if (prazo <= 0) return;
    const relogio = setTimeout(() => setSalvo(null), prazo);
    return () => clearTimeout(relogio);
  }, [salvo]);

  const gravar = async (campo: CampoDoPainel, valor: string) => {
    if (emVoo.current[campo] === valor) return;
    emVoo.current[campo] = valor;
    setSalvo(null);
    try {
      const gravou = await agir(
        () => editarFunil(funil.id, campo === "nome" ? { nome: valor } : { descricao: valor }),
        undefined,
        campo === "nome"
          ? (recusa) => {
              // Nome repetido é erro do campo; o resto segue para o aviso de recusa da ficha.
              if (recusa.codigo !== "FUNIL_NOME_EM_USO") return false;
              setErro(recusa.message);
              return true;
            }
          : undefined,
      );
      if (gravou) {
        setGravado((atual) => (campo === "nome" ? { ...atual, nome: valor } : { ...atual, descricao: valor }));
        setSalvo(campo);
      }
    } finally {
      if (emVoo.current[campo] === valor) delete emVoo.current[campo];
    }
  };

  const salvarNome = () => {
    if (!podeEditar) return;
    const novo = nome.trim();
    if (novo === gravado.nome) {
      // Nada mudou (ou só os espaços): o campo volta ao salvo, sem ir à api.
      if (nome !== gravado.nome) setNome(gravado.nome);
      return;
    }
    // A recusa que está no campo (do domínio ou da api) fica até a pessoa mudar o nome: repetir daria a mesma.
    if (erro !== undefined) return;
    const validacao = validarNomeDeFunil(novo);
    if (!validacao.ok) {
      setErro(limparTextoDoDominio(validacao.error));
      return;
    }
    void gravar("nome", novo);
  };

  const salvarDescricao = () => {
    if (!podeEditar) return;
    const nova = descricao.trim();
    if (nova === gravado.descricao) {
      if (descricao !== gravado.descricao) setDescricao(gravado.descricao);
      return;
    }
    void gravar("descricao", nova);
  };

  /** Esc desiste da edição: o campo volta ao salvo e o blur seguinte não grava. Sem o que desistir, o Esc segue. */
  const desistir = (campo: CampoDoPainel, evento: KeyboardEvent<HTMLElement>) => {
    const atual = campo === "nome" ? nome : descricao;
    if (atual === gravado[campo] && (campo !== "nome" || erro === undefined)) return;
    evento.preventDefault();
    evento.stopPropagation();
    if (campo === "nome") {
      setNome(gravado.nome);
      setErro(undefined);
    } else {
      setDescricao(gravado.descricao);
    }
  };

  return (
    <RecordPanel title="Funil">
      <div className="grid gap-3">
        <Field label="Nome" {...(erro ? { error: erro } : {})}>
          {(id) => (
            <span
              className="block"
              onBlur={salvarNome}
              onKeyDown={(evento) => {
                if (evento.key === "Enter") {
                  evento.preventDefault();
                  salvarNome();
                } else if (evento.key === "Escape") {
                  desistir("nome", evento);
                }
              }}
            >
              <TextInput
                id={id}
                value={nome}
                onChange={(texto) => {
                  setNome(texto);
                  setSalvo(null);
                  setErro(undefined);
                }}
                invalid={erro !== undefined}
                {...desligado}
              />
            </span>
          )}
        </Field>
        <Field label="Descrição">
          {(id) => (
            <span
              className="block"
              onBlur={salvarDescricao}
              onKeyDown={(evento) => {
                if (evento.key === "Escape") desistir("descricao", evento);
              }}
            >
              <TextArea
                id={id}
                value={descricao}
                onChange={(texto) => {
                  setDescricao(texto);
                  setSalvo(null);
                }}
                {...desligado}
              />
            </span>
          )}
        </Field>
        {salvo !== null ? (
          <p className="app-meta">
            <span role="status" className="etapa-salva">
              <Icone de={Check} tamanho="xs" />
              {salvo === "nome" ? "Nome salvo" : "Descrição salva"}
            </span>
          </p>
        ) : null}
        {/* "Privado" ainda não esconde nada (D-10): a chave só existe para desligar o que já está privado. */}
        {funil.privado ? (
          <InterruptorRotulado
            rotulo="Privado"
            nota={privadoTravado ? NOTA_DE_PADRAO_PRIVADO : NOTA_DE_PRIVADO}
            checked={funil.privado}
            disabled={!podeEditar || privadoTravado}
            onChange={(privado) => {
              const regra = validarPrivacidade(funil, privado);
              if (!regra.ok) return;
              void agir(() => editarFunil(funil.id, { privado }), privado ? "Funil marcado como privado." : "Funil não é mais privado.");
            }}
          />
        ) : null}
      </div>
    </RecordPanel>
  );
}

/** A soma das contagens das Etapas: o que o Funil sabe dos Negócios sem ir à api. */
function negociosDoFunil(etapas: FunilDetalhado["etapas"]): { readonly total: number; readonly abertos: number } {
  return etapas.reduce(
    (soma, etapa) => ({ total: soma.total + etapa.negocios.total, abertos: soma.abertos + etapa.negocios.abertos }),
    { total: 0, abertos: 0 },
  );
}

export function FichaDeFunil({ funilId, detalhado }: { readonly funilId: string; readonly detalhado: FunilDetalhado }) {
  const { funil, etapas } = detalhado;
  const router = useRouter();
  const { removingStageId, openRemoveStage, closeRemoveStage } = useRemoveStageDialog();
  const { migrating, openMigrate, closeMigrate } = useMigrateFunnelDialog();
  // O motivo do Papel sem o código da regra ("(RN-FUN-17)").
  const motivoDePapel = motivoSemCodigo(usePodeNoCrm("editar", "funil"));
  const [aviso, setAviso] = useState<string | null>(null);
  const [recusa, setRecusa] = useState<ErroDeApi | null>(null);
  // O "Adicionar Etapa": para onde vai o foco quando uma Etapa sai (a linha some com o ⋯ que abriu o diálogo).
  const adicionarEtapa = useRef<HTMLButtonElement>(null);

  const avisar = (texto: string) => {
    setRecusa(null);
    setAviso(texto);
  };

  const ativo = funil.estado === "ativo";
  const somenteLeitura = motivoDePapel !== undefined;
  const motivoDeEdicao = motivoDePapel ?? (ativo ? undefined : MOTIVO_DE_FUNIL_INATIVO);
  const negocios = negociosDoFunil(etapas);
  const totalDeNegocios = negocios.total;

  const agir: Agir = async (acao, sucesso, tratar) => {
    setRecusa(null);
    setAviso(null);
    try {
      await acao();
      if (sucesso) setAviso(sucesso);
      return true;
    } catch (falha) {
      const erro = comoErroDeApi(falha, "Não foi possível concluir a ação. Tente de novo.");
      if (!tratar?.(erro)) setRecusa(erro);
      return false;
    }
  };

  const recusaDeNegocios = (erro: ErroDeApi | null) => erro?.codigo === "FUNIL_COM_NEGOCIOS" || erro?.codigo === "FUNIL_COM_NEGOCIOS_ABERTOS";

  const saidaDaRecusa = recusaDeNegocios(recusa) ? (
    <Button size="sm" onClick={openMigrate}>
      Migrar Negócios
    </Button>
  ) : undefined;

  // D-07 e o Funil padrão antes do clique (§10): o item do ⋯ fica desligado com a frase do domínio.
  const doEstado = (alvo: "arquivado" | "na_lixeira"): string | undefined => {
    const regra = validarMudancaDeEstado(funil, alvo);
    return regra.ok ? undefined : limparTextoDoDominio(regra.error);
  };
  const motivoParaNaoArquivar = doEstado("arquivado") ?? (negocios.abertos > 0 ? fraseFunilComNegociosAbertos(negocios.abertos) : undefined);
  const motivoParaNaoEnviarParaLixeira = doEstado("na_lixeira") ?? (totalDeNegocios > 0 ? fraseFunilComNegocios(totalDeNegocios) : undefined);

  const ciclo = useCicloDeVidaDoRegistro({
    tipo: "funil",
    estado: funil.estado,
    rotulo: funil.nome,
    motivoSemPermissao: motivoDePapel,
    onArquivar: () => void agir(() => arquivarFunil(funilId), `${funil.nome} arquivado.`),
    motivoParaNaoArquivar,
    onRestaurar: () => void agir(() => restaurarFunil(funilId), `${funil.nome} restaurado.`),
    enviarParaLixeira: () => enviarFunilParaLixeira(funilId),
    aoEnviarParaLixeira: () => {
      setRecusa(null);
      setAviso(`${funil.nome} foi para a Lixeira.`);
    },
    motivoParaNaoEnviarParaLixeira,
    excluirPermanentemente: () => excluirFunilPermanentemente(funilId),
    aoExcluirPermanentemente: () => {
      // A ficha some: o aviso viaja com a navegação até a Lixeira da lista (escritor-C-14).
      marcarChegada("/crm/funis", `${funil.nome} excluído permanentemente.`);
      router.push("/crm/funis?estado=na_lixeira");
    },
    motivoParaNaoExcluirPermanentemente: totalDeNegocios > 0 ? fraseFunilComNegocios(totalDeNegocios) : undefined,
    oQueSeApaga: oQueSeApagaDoFunil(funil.nome, etapas.length),
    saidaDaRecusa: (erro, fechar) =>
      recusaDeNegocios(erro) ? (
        <Button
          size="sm"
          onClick={() => {
            fechar();
            openMigrate();
          }}
        >
          Migrar Negócios
        </Button>
      ) : null,
  });

  const motivoDeMigrar = motivoDePapel ?? (totalDeNegocios === 0 ? "Este Funil não tem Negócios." : undefined);
  // "Definir como padrão": só quem ainda não é o padrão; ativo e não privado (a frase do domínio).
  const doPadrao = validarNovoPadrao(funil);
  const motivoDePadrao = motivoDePapel ?? (doPadrao.ok ? undefined : limparTextoDoDominio(doPadrao.error));
  // Terceira passada · P3-3 (r2-crm-2-01): a frase que também desliga a destrutiva (a do Papel, que desliga tudo) fica à
  // vista uma vez, sob ela; os itens de cima a guardam na dica.
  const menu: ItemDeMenu[] = fraseUmaVezNoMenu(
    [
      ...(funil.padrao
        ? []
        : [
            {
              label: "Definir como padrão",
              onSelect: () => void agir(() => definirFunilPadrao(funilId), `${funil.nome} é o Funil padrão.`),
              ...(motivoDePadrao ? { disabledReason: motivoDePadrao } : {}),
            },
          ]),
      { label: "Migrar Negócios", onSelect: openMigrate, ...(motivoDeMigrar ? { disabledReason: motivoDeMigrar } : {}) },
      ...ciclo.menu,
    ],
    ciclo.destrutivas,
  );

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        // Terceira passada · P3-3 (U-004, parte b): a trilha de volta à lista, no molde do Negócio.
        path={
          <Link href="/crm/funis" className="hover:underline">
            Funis
          </Link>
        }
        title={funil.nome}
        seal={
          <span className="flex items-center gap-2">
            <StateSeal state={seloDoEstado(funil.estado)} genero="masculino" />
            {funil.padrao ? <Pilula tom="info">Funil padrão</Pilula> : null}
          </span>
        }
        meta={`${contagem(etapas.length, "Etapa", "Etapas")} · ${contagem(totalDeNegocios, "Negócio", "Negócios")}`}
        details={
          somenteLeitura ? <span className="app-meta">Só Administrador e Proprietário alteram Funis e Etapas.</span> : undefined
        }
        actions={
          <AcoesDoCabecalho
            {...(ciclo.primaria ? { primaria: ciclo.primaria } : {})}
            menu={menu}
            destrutivas={ciclo.destrutivas}
            rotuloDoMenu={`Ações de ${funil.nome}`}
          />
        }
      />
      {/* Os diálogos do cabeçalho moram fora dele (sticky com z-index, Lei 2). */}
      {ciclo.dialogos}

      <RemoveStageDialog
        funilId={funil.id}
        etapaId={removingStageId}
        onClose={closeRemoveStage}
        onDone={avisar}
        focoAoConcluir={adicionarEtapa}
      />
      <MigrateFunnelDialog funilId={funil.id} open={migrating} onClose={closeMigrate} onDone={avisar} />

      <CorpoDeTela>
        <AvisosFlutuantes>
          {aviso ? (
            <Toast tone="success" onDismiss={() => setAviso(null)}>
              {aviso}
            </Toast>
          ) : null}
          <MensagemDeRecusa erro={recusa} onFechar={() => setRecusa(null)} {...(saidaDaRecusa ? { acao: saidaDaRecusa } : {})} />
        </AvisosFlutuantes>

        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <EtapasDoFunil
            detalhado={detalhado}
            podeEditar={motivoDeEdicao === undefined}
            motivo={motivoDeEdicao}
            onRemover={openRemoveStage}
            onAviso={avisar}
            onRecusa={setRecusa}
            adicionarRef={adicionarEtapa}
          />

          <div className="grid min-w-0 content-start gap-3">
            {/* U-089, r2-crm-2-02: sem a `key` que remontava o painel a cada gravação (o foco caía no `<body>`). */}
            <PainelDoFunil
              detalhado={detalhado}
              podeEditar={motivoDeEdicao === undefined}
              motivo={motivoDeEdicao}
              agir={agir}
            />
            <RecordPanel title="Regras de encerramento">
              <div className="grid gap-1">
                <InterruptorRotulado
                  rotulo="Exigir Motivo de Perda ao marcar como perdido"
                  checked={funil.exigeMotivoPerda}
                  disabled={motivoDeEdicao !== undefined}
                  onChange={(exigeMotivoPerda) => void agir(() => editarFunil(funilId, { exigeMotivoPerda }), "Regra de encerramento salva.")}
                />
                <InterruptorRotulado
                  rotulo="Exigir valor ao marcar como ganho"
                  checked={funil.exigeValorGanho}
                  disabled={motivoDeEdicao !== undefined}
                  onChange={(exigeValorGanho) => void agir(() => editarFunil(funilId, { exigeValorGanho }), "Regra de encerramento salva.")}
                />
              </div>
            </RecordPanel>
          </div>
        </div>
      </CorpoDeTela>
    </div>
  );
}
