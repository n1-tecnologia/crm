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
 * Três jeitos de gravar viraram um modelo só, à vista (crm-45, escritor-C-03):
 * Nome e Descrição mostram Salvar e Descartar só quando mudaram; a Etapa grava
 * ao sair do campo e diz "Salvo" na própria linha; as chaves gravam no clique
 * e avisam. "Privado" não esconde nada ainda (D-10): a chave não nasce no Novo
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

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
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
import { MensagemDeRecusa, oQueSeApagaDoFunil, seloDoEstado, useCicloDeVidaDoRegistro } from "@/features/crm/ciclo-de-vida";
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

/** Nome e Descrição: rascunho local, gravado por "Salvar alterações". Remonta quando o dado do servidor muda. */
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
  const [nome, setNome] = useState(funil.nome);
  const [descricao, setDescricao] = useState(funil.descricao ?? "");
  const [erro, setErro] = useState<string | undefined>(undefined);
  const sujo = nome.trim() !== funil.nome || descricao.trim() !== (funil.descricao ?? "");
  const invalido = validarNomeDeFunil(nome);
  const porQueNao = motivo ?? (invalido.ok ? undefined : limparTextoDoDominio(invalido.error));
  const privadoTravado = funil.padrao && !funil.privado;
  const desligado = !podeEditar ? { disabled: true, ...(motivo ? { disabledReason: motivo } : {}) } : {};

  const salvar = async () => {
    setErro(undefined);
    // Só o que mudou: a api edita por campo presente.
    const edicao = {
      ...(nome.trim() !== funil.nome ? { nome: nome.trim() } : {}),
      ...(descricao.trim() !== (funil.descricao ?? "") ? { descricao: descricao.trim() } : {}),
    };
    await agir(() => editarFunil(funil.id, edicao), "Alterações salvas.", (recusa) => {
      // Nome repetido é erro do campo; o resto segue para o aviso de recusa.
      if (recusa.codigo !== "FUNIL_NOME_EM_USO") return false;
      setErro(recusa.message);
      return true;
    });
  };

  return (
    <RecordPanel title="Funil">
      <div className="grid gap-3">
        <Field label="Nome" {...(erro ? { error: erro } : {})}>
          {(id) => (
            <TextInput
              id={id}
              value={nome}
              onChange={(texto) => {
                setNome(texto);
                setErro(undefined);
              }}
              invalid={erro !== undefined}
              {...desligado}
            />
          )}
        </Field>
        <Field label="Descrição">
          {(id) => <TextArea id={id} value={descricao} onChange={setDescricao} {...desligado} />}
        </Field>
        {/* Salvar e Descartar só com mudança por salvar: sem botão sólido desligado à toa (crm-45). */}
        {podeEditar && sujo ? (
          <div className="flex items-center gap-2">
            <Button variant="primary" size="sm" onClick={() => void salvar()} {...(porQueNao ? { disabled: true, disabledReason: porQueNao } : {})}>
              Salvar alterações
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setNome(funil.nome);
                setDescricao(funil.descricao ?? "");
                setErro(undefined);
              }}
            >
              Descartar
            </Button>
          </div>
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
  const menu: ItemDeMenu[] = [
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
  ];

  return (
    <div className="flex h-full flex-col">
      <PageHeader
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
            <PainelDoFunil
              key={`funil-${funil.nome}|${funil.descricao ?? ""}`}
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
