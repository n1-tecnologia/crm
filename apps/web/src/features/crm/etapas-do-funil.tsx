"use client";

/**
 * O editor de Etapas da ficha de Funil (D-04): uma linha por Etapa na `ordem`,
 * com nome e probabilidade editáveis no lugar, as contagens de Negócios por
 * situação, subir/descer e um ⋯ com Remover, mais "Adicionar Etapa" no fim.
 *
 * Doutrina:
 *   - reordenar manda a permutação COMPLETA das Etapas (a api recusa uma parcial
 *     e grava tudo num comando só);
 *   - Remover mora no ⋯ da linha, em vermelho (crm-45: um Remover vermelho em
 *     toda Etapa) e passa SEMPRE pelo diálogo (`?remapear-etapa=`, D-07): com
 *     Negócios ele pede o destino, sem Negócios ele confirma. Se a api recusar
 *     mesmo assim (corrida), a recusa aparece no próprio diálogo, aberto;
 *   - nome e probabilidade gravam ao sair do campo (ou no Enter), e a linha diz
 *     "Salvo" quando gravou (escritor-C-03: gravava calada), por `--dur-aviso`
 *     (depois some: um "Salvo" em toda linha editada era status velho). A linha
 *     não é remontada pela gravação (a chave é o id): o Tab segue para o
 *     próximo campo em vez de o foco cair no `<body>`;
 *   - as frases de nome e probabilidade são as do domínio, as mesmas que a api
 *     aplica, e caem no campo CERTO antes de qualquer ida ao servidor: cada
 *     campo tem o seu erro (o da probabilidade deixava vermelho o nome), ligado
 *     a ele por `aria-describedby`, começando pela Etapa ("Etapa “Novo”: …");
 *   - a recusa da api sobe para o aviso da ficha (`onRecusa`), que flutua e não
 *     empurra as linhas;
 *   - "Adicionar Etapa" abre o formulário com o foco no nome, e não o fecha
 *     mais (`aria-expanded`): quem fecha é o Cancelar, que devolve o foco;
 *   - Requisitos de Etapa e Transições permitidas não aparecem (D-02): a 007
 *     não os guarda.
 *
 * Sem permissão (D-14) ou com o Funil fora de `ativo`, a lista é só leitura e
 * os botões ficam desabilitados com o motivo — quem barra de verdade é a api.
 */

import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { ArrowDown, ArrowUp, Check } from "lucide-react";
import {
  LIMITE_DE_ETAPAS_POR_FUNIL,
  validarNomeDeEtapa,
  validarProbabilidadeDeEtapa,
  validarRemocaoDeEtapa,
  type EtapaDetalhada,
  type FunilDetalhado,
} from "@n1/dominio/crm/funis";
import type { ErroDeApi } from "@/dados/crm/cliente-crm";
import { adicionarEtapa, editarEtapa, reordenarEtapas } from "@/dados/crm/funis";
import { comoErroDeApi } from "@/features/crm/formulario-de-contato";
import { FORMULARIO_JA_ABERTO } from "@/features/crm/formulario-embutido";
import { ActionMenu, BotaoDeIcone, Button, CabecalhoDePainel, Field, Icone, lerDuracao, Painel, TextInput, contagem, formatarNumero, limparTextoDoDominio } from "@/features/shell/ui";

type Agir = (acao: () => Promise<unknown>, sucesso?: string) => Promise<boolean>;

/**
 * `{abertos} abertos · {ganhos} ganhos · {perdidos} perdidos`, e os extras só quando passam de zero. U-064: a contagem
 * pt-BR ("1 ganho", "1 arquivado", "1.234 abertos"; era "1 ganhos" e o número sem o milhar).
 */
function contagens(etapa: EtapaDetalhada): string {
  const { abertos, ganhos, perdidos, arquivados, naLixeira } = etapa.negocios;
  const partes = [contagem(abertos, "aberto", "abertos"), contagem(ganhos, "ganho", "ganhos"), contagem(perdidos, "perdido", "perdidos")];
  if (arquivados > 0) partes.push(contagem(arquivados, "arquivado", "arquivados"));
  if (naLixeira > 0) partes.push(`${formatarNumero(naLixeira)} na Lixeira`);
  return partes.join(" · ");
}

function LinhaDeEtapa({
  etapa,
  irmas,
  indice,
  total,
  podeEditar,
  motivo,
  agir,
  onMover,
  onRemover,
}: {
  readonly etapa: EtapaDetalhada;
  readonly irmas: readonly string[];
  readonly indice: number;
  readonly total: number;
  readonly podeEditar: boolean;
  readonly motivo: string | undefined;
  readonly agir: Agir;
  readonly onMover: (passo: -1 | 1) => void;
  readonly onRemover: () => void;
}) {
  const idDoNome = useId();
  const idDaProbabilidade = useId();
  const idDoErroDoNome = useId();
  const idDoErroDaProbabilidade = useId();
  const [nome, setNome] = useState(etapa.nome);
  const [probabilidade, setProbabilidade] = useState(String(etapa.probabilidadePadrao));
  // Um erro por campo: o da probabilidade não deixa vermelho o nome, e cada um fala do campo dele.
  const [erroDoNome, setErroDoNome] = useState<string | undefined>(undefined);
  const [erroDaProbabilidade, setErroDaProbabilidade] = useState<string | undefined>(undefined);
  const [salvo, setSalvo] = useState(false);
  // O valor do servidor mudou (a gravação voltou, outra aba editou): o campo acompanha, SEM remontar a linha.
  const [doServidor, setDoServidor] = useState({ nome: etapa.nome, probabilidade: etapa.probabilidadePadrao });
  if (doServidor.nome !== etapa.nome || doServidor.probabilidade !== etapa.probabilidadePadrao) {
    setDoServidor({ nome: etapa.nome, probabilidade: etapa.probabilidadePadrao });
    if (doServidor.nome !== etapa.nome) setNome(etapa.nome);
    if (doServidor.probabilidade !== etapa.probabilidadePadrao) setProbabilidade(String(etapa.probabilidadePadrao));
  }

  // O "Salvo" é o retorno da gravação, não um estado da linha: some depois do prazo de leitura de um aviso.
  // Sem o token resolvido (o servidor, o jsdom), o prazo é 0 e o status fica: melhor que sumir antes de ser lido.
  useEffect(() => {
    if (!salvo) return;
    const prazo = lerDuracao("--dur-aviso", { medidor: true });
    if (prazo <= 0) return;
    const relogio = setTimeout(() => setSalvo(false), prazo);
    return () => clearTimeout(relogio);
  }, [salvo]);

  /** A frase começa pela Etapa: o leitor de tela a ouve sem ver a linha. */
  const daEtapa = (frase: string) => `Etapa “${etapa.nome}”: ${frase}`;

  const gravar = async (acao: () => Promise<unknown>) => {
    setSalvo(false);
    if (await agir(acao)) setSalvo(true);
  };

  const salvarNome = async () => {
    const novo = nome.trim();
    if (novo === etapa.nome) {
      setNome(etapa.nome);
      setErroDoNome(undefined);
      return;
    }
    const validacao = validarNomeDeEtapa(novo, irmas);
    if (!validacao.ok) {
      setErroDoNome(daEtapa(limparTextoDoDominio(validacao.error)));
      return;
    }
    setErroDoNome(undefined);
    await gravar(() => editarEtapa(etapa.id, { nome: novo }));
  };

  const salvarProbabilidade = async () => {
    const texto = probabilidade.trim();
    if (texto === "" || Number(texto) === etapa.probabilidadePadrao) {
      setProbabilidade(String(etapa.probabilidadePadrao));
      setErroDaProbabilidade(undefined);
      return;
    }
    const valor = Number(texto);
    const validacao = validarProbabilidadeDeEtapa(valor);
    if (!validacao.ok) {
      setErroDaProbabilidade(daEtapa(limparTextoDoDominio(validacao.error)));
      return;
    }
    setErroDaProbabilidade(undefined);
    await gravar(() => editarEtapa(etapa.id, { probabilidadePadrao: valor }));
  };

  const confirmarComEnter = (acao: () => Promise<void>) => (evento: React.KeyboardEvent<HTMLElement>) => {
    if (evento.key === "Enter") {
      evento.preventDefault();
      void acao();
    }
  };

  const motivoDeRemover = motivo ?? (validarRemocaoDeEtapa(total).ok ? undefined : "Um Funil precisa de ao menos uma Etapa.");
  const motivoDeSubir = motivo ?? (indice === 0 ? "Já é a primeira Etapa." : undefined);
  const motivoDeDescer = motivo ?? (indice === total - 1 ? "Já é a última Etapa." : undefined);

  return (
    <li className="item-solto" data-bloco="true" data-estatico="true">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {podeEditar ? (
          <span className="min-w-0 flex-1">
            <label htmlFor={idDoNome} className="sr-only">
              {`Nome da Etapa ${etapa.nome}`}
            </label>
            <span onBlur={() => void salvarNome()} onKeyDown={confirmarComEnter(salvarNome)}>
              <TextInput
                id={idDoNome}
                value={nome}
                onChange={(texto) => {
                  setNome(texto);
                  setSalvo(false);
                  // O erro some assim que o campo muda (escritor-C-02); a frase volta, se for o caso, ao sair dele.
                  setErroDoNome(undefined);
                }}
                invalid={erroDoNome !== undefined}
                {...(erroDoNome ? { "aria-describedby": idDoErroDoNome } : {})}
                size="sm"
              />
            </span>
          </span>
        ) : (
          <span className="app-md min-w-0 flex-1 truncate" style={{ color: "var(--texto)" }}>
            {etapa.nome}
          </span>
        )}
        <span className="flex shrink-0 items-center gap-3">
          {podeEditar ? (
            <span className="app-meta app-numero flex items-center gap-1">
              Probabilidade padrão
              <label htmlFor={idDaProbabilidade} className="sr-only">
                {`Probabilidade padrão da Etapa ${etapa.nome} (%)`}
              </label>
              <span onBlur={() => void salvarProbabilidade()} onKeyDown={confirmarComEnter(salvarProbabilidade)} className="w-20">
                <TextInput
                  id={idDaProbabilidade}
                  type="number"
                  value={probabilidade}
                  onChange={(texto) => {
                    setProbabilidade(texto);
                    setSalvo(false);
                    setErroDaProbabilidade(undefined);
                  }}
                  invalid={erroDaProbabilidade !== undefined}
                  {...(erroDaProbabilidade ? { "aria-describedby": idDoErroDaProbabilidade } : {})}
                  size="sm"
                />
              </span>
              %
            </span>
          ) : (
            <span className="app-meta app-numero">Probabilidade padrão {etapa.probabilidadePadrao}%</span>
          )}
          {/* U-185: as setas dizem de qual Etapa são (eram dez "Subir" e "Descer" iguais pela lista de botões). */}
          <BotaoDeIcone
            rotulo={`Subir a Etapa ${etapa.nome}`}
            icone={ArrowUp}
            onClick={() => onMover(-1)}
            {...(motivoDeSubir ? { desligadoPor: motivoDeSubir } : {})}
          />
          <BotaoDeIcone
            rotulo={`Descer a Etapa ${etapa.nome}`}
            icone={ArrowDown}
            onClick={() => onMover(1)}
            {...(motivoDeDescer ? { desligadoPor: motivoDeDescer } : {})}
          />
          <ActionMenu
            label={`Ações da Etapa ${etapa.nome}`}
            items={[{ label: "Remover", destructive: true, onSelect: onRemover, ...(motivoDeRemover ? { disabledReason: motivoDeRemover } : {}) }]}
          />
        </span>
      </div>
      {erroDoNome ? (
        <p id={idDoErroDoNome} role="alert" className="ajuda" data-erro="true">
          {erroDoNome}
        </p>
      ) : null}
      {erroDaProbabilidade ? (
        <p id={idDoErroDaProbabilidade} role="alert" className="ajuda" data-erro="true">
          {erroDaProbabilidade}
        </p>
      ) : null}
      <p className="app-sm app-numero mt-2 flex flex-wrap items-center gap-2" style={{ color: "var(--texto-3)" }}>
        <span>{contagens(etapa)}</span>
        {salvo ? (
          <span role="status" className="etapa-salva app-meta">
            <Icone de={Check} tamanho="xs" />
            Salvo
          </span>
        ) : null}
      </p>
    </li>
  );
}

function FormularioDeNovaEtapa({
  id,
  funilId,
  existentes,
  agir,
  onFechar,
}: {
  readonly id: string;
  readonly funilId: string;
  readonly existentes: readonly string[];
  readonly agir: Agir;
  readonly onFechar: () => void;
}) {
  const [nome, setNome] = useState("");
  const [probabilidade, setProbabilidade] = useState("");
  const [posicao, setPosicao] = useState("");
  const [erros, setErros] = useState<{ nome?: string; probabilidade?: string; posicao?: string }>({});
  const campoDoNome = useRef<HTMLSpanElement>(null);

  // O formulário abre com o foco no nome (o foco ficava no botão de origem).
  useEffect(() => {
    campoDoNome.current?.querySelector("input")?.focus();
  }, []);

  const adicionar = async () => {
    const proximos: { nome?: string; probabilidade?: string; posicao?: string } = {};
    const validacaoDoNome = validarNomeDeEtapa(nome, existentes);
    if (!validacaoDoNome.ok) proximos.nome = limparTextoDoDominio(validacaoDoNome.error);
    const textoDaProbabilidade = probabilidade.trim();
    const valorDaProbabilidade = textoDaProbabilidade === "" ? undefined : Number(textoDaProbabilidade);
    const validacaoDaProbabilidade = validarProbabilidadeDeEtapa(valorDaProbabilidade);
    if (!validacaoDaProbabilidade.ok) proximos.probabilidade = limparTextoDoDominio(validacaoDaProbabilidade.error);
    const textoDaPosicao = posicao.trim();
    const valorDaPosicao = textoDaPosicao === "" ? undefined : Number(textoDaPosicao);
    if (valorDaPosicao !== undefined && (!Number.isInteger(valorDaPosicao) || valorDaPosicao < 1 || valorDaPosicao > existentes.length + 1)) {
      proximos.posicao = `A posição vai de 1 a ${existentes.length + 1}.`;
    }
    setErros(proximos);
    if (Object.keys(proximos).length > 0) return;

    const deuCerto = await agir(
      () =>
        adicionarEtapa(funilId, {
          nome: nome.trim(),
          ...(valorDaProbabilidade !== undefined ? { probabilidadePadrao: valorDaProbabilidade } : {}),
          ...(valorDaPosicao !== undefined ? { posicao: valorDaPosicao } : {}),
        }),
      "Etapa adicionada.",
    );
    if (deuCerto) onFechar();
  };

  return (
    <div id={id} className="mt-3 grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_9rem_9rem_auto]">
      <Field label="Nome da nova Etapa" {...(erros.nome ? { error: erros.nome } : {})}>
        {(idDoCampo) => (
          <span ref={campoDoNome} className="contents">
            <TextInput id={idDoCampo} value={nome} onChange={setNome} invalid={erros.nome !== undefined} />
          </span>
        )}
      </Field>
      <Field label="Probabilidade padrão (%)" {...(erros.probabilidade ? { error: erros.probabilidade } : {})}>
        {(idDoCampo) => (
          <TextInput id={idDoCampo} type="number" value={probabilidade} onChange={setProbabilidade} invalid={erros.probabilidade !== undefined} />
        )}
      </Field>
      <Field label="Posição (opcional)" {...(erros.posicao ? { error: erros.posicao } : {})}>
        {(idDoCampo) => <TextInput id={idDoCampo} type="number" value={posicao} onChange={setPosicao} invalid={erros.posicao !== undefined} />}
      </Field>
      <span className="flex items-center gap-2 pb-1">
        <Button variant="ghost" onClick={onFechar}>
          Cancelar
        </Button>
        <Button variant="primary" onClick={() => void adicionar()}>
          Adicionar
        </Button>
      </span>
    </div>
  );
}

export function EtapasDoFunil({
  detalhado,
  podeEditar,
  motivo,
  onRemover,
  onAviso,
  onRecusa,
  adicionarRef,
}: {
  readonly detalhado: FunilDetalhado;
  readonly podeEditar: boolean;
  /** Por que não dá para editar (a frase de `podeNoCrm` ou a do estado); `undefined` quando `podeEditar`. */
  readonly motivo: string | undefined;
  /** Remover uma Etapa: abre o diálogo (`?remapear-etapa=`), que remapeia os Negócios quando há (D-07). */
  readonly onRemover: (etapaId: string) => void;
  readonly onAviso?: (texto: string) => void;
  /** A recusa da api vai para o aviso da ficha (que flutua; no topo do painel ela empurrava as linhas); `null` a tira. */
  readonly onRecusa: (erro: ErroDeApi | null) => void;
  /** O "Adicionar Etapa", para a ficha levar o foco a ele quando uma Etapa sai (a linha some com o ⋯ que tinha o foco). */
  readonly adicionarRef?: RefObject<HTMLButtonElement | null>;
}) {
  const { funil } = detalhado;
  const etapas = [...detalhado.etapas].sort((a, b) => a.ordem - b.ordem);
  const [adicionando, setAdicionando] = useState(false);
  const proprio = useRef<HTMLButtonElement>(null);
  const abrir = adicionarRef ?? proprio;
  const idDoFormulario = useId();

  const agir: Agir = async (acao, sucesso) => {
    onRecusa(null);
    try {
      await acao();
      if (sucesso) onAviso?.(sucesso);
      return true;
    } catch (falha) {
      onRecusa(comoErroDeApi(falha, "Não foi possível concluir a ação. Tente de novo."));
      return false;
    }
  };

  const mover = (indice: number, passo: -1 | 1) => {
    const ids = etapas.map((etapa) => etapa.id);
    const [movida] = ids.splice(indice, 1);
    if (movida === undefined) return;
    ids.splice(indice + passo, 0, movida);
    void agir(() => reordenarEtapas(funil.id, ids));
  };

  /** Cancelar (ou depois de adicionar) fecha o formulário e devolve o foco ao "Adicionar Etapa". */
  const fecharFormulario = () => {
    setAdicionando(false);
    abrir.current?.focus();
  };

  const cheio = etapas.length >= LIMITE_DE_ETAPAS_POR_FUNIL;
  const motivoDeAdicionar =
    motivo ?? (cheio ? `Um Funil tem no máximo ${LIMITE_DE_ETAPAS_POR_FUNIL} Etapas.` : adicionando ? FORMULARIO_JA_ABERTO : undefined);

  return (
    <Painel className="min-w-0">
      <CabecalhoDePainel titulo="Etapas" contagem={etapas.length} />
      <div className="p-3">
        <ol className="pilha-solta" aria-label="Etapas do Funil">
          {etapas.map((etapa, indice) => (
            <LinhaDeEtapa
              key={etapa.id}
              etapa={etapa}
              irmas={etapas.filter((outra) => outra.id !== etapa.id).map((outra) => outra.nome)}
              indice={indice}
              total={etapas.length}
              podeEditar={podeEditar}
              motivo={motivo}
              agir={agir}
              onMover={(passo) => mover(indice, passo)}
              onRemover={() => onRemover(etapa.id)}
            />
          ))}
        </ol>
        <div className="mt-3">
          <Button
            ref={abrir}
            onClick={() => setAdicionando(true)}
            aria-expanded={adicionando}
            {...(adicionando ? { "aria-controls": idDoFormulario } : {})}
            {...(motivoDeAdicionar ? { disabled: true, disabledReason: motivoDeAdicionar } : {})}
          >
            Adicionar Etapa
          </Button>
        </div>
        {adicionando && podeEditar ? (
          <FormularioDeNovaEtapa
            id={idDoFormulario}
            funilId={funil.id}
            existentes={etapas.map((etapa) => etapa.nome)}
            agir={agir}
            onFechar={fecharFormulario}
          />
        ) : null}
      </div>
    </Painel>
  );
}
