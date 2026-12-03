"use client";

/**
 * O DIÁLOGO DA ÂNCORA (B83) — escolher o registro que dá o contexto inicial da
 * Sessão. Um só para a home (a Âncora vai na criação) e para a Sessão ainda
 * sem Mensagens (a Âncora ainda pode mudar); com Mensagens ela se fixa, e quem
 * chama não oferece mais o diálogo.
 *
 * O diálogo edita um RASCUNHO: Cancelar não mexe na Âncora que já existia (a
 * versão anterior, na home, apagava a Âncora ao cancelar).
 *
 * Negócio, Contato e Conversa vivem nas tabelas do CRM novo (Fase 15, 3.4.9, UCR-08): o
 * diálogo os lista pelas rotas de lista, com a busca indo à api como `q`, e o nome de uma
 * Âncora no CRM vem de `POST /crm/nomes` (`useNomesDoCrm`). Nada disso sai do store. A
 * operação (`createChatSession`, `configureChatSession`) leva o nome que a tela tem em `nomes`
 * (último argumento): o servidor o descarta e relê das tabelas, e o navegador só o usa para
 * aplicar na hora. Documento de Conhecimento continua do store.
 *
 * Fase 18 (D-18-05, H1): a Tarefa também se procura no servidor (`GET /tarefas?q=`, `dados/tarefas/busca.ts`, a partir de 2
 * letras): o navegador não tem as Tarefas de todas as Listas, e quem recorta o que o Membro vê é o servidor. Escolher uma
 * Tarefa a garante no store (`useGarantirTarefa`) e o botão só habilita com ela lá, porque a cópia local recusaria a
 * Âncora numa Tarefa que não conhece. O nome da Âncora numa Tarefa vem do store depois de garantida.
 */

import { useMemo, useState } from "react";
import { useData } from "@/dados/store";
import { useBuscaDeTarefas } from "@/dados/tarefas/busca";
import { useGarantirTarefa } from "@/dados/tarefas/fatias";
import { useContatos } from "@/dados/crm/contatos";
import { useConversas } from "@/dados/crm/conversas";
import { useNegocios } from "@/dados/crm/negocios";
import { nomeDe, useNomesDoCrm } from "@/dados/crm/nomes";
import type { AlvoDoCrm } from "@n1/dominio/crm/nomes";
import type { DataState } from "@n1/dominio/state";
import type { ChatAnchor, NomesDasAncoras } from "@n1/dominio/types";
import { LIMITES_DA_BUSCA } from "@n1/dominio/consultas-de-tarefas";
import { ConfirmDialog, Field, formatarNumero, Select, TextInput, type Option } from "@/features/shell/ui";

/** B83 — as famílias que o Chat oferece para ancorar uma Sessão. */
export const TIPOS_DE_ANCORA = [
  { value: "deal", label: "Negócio" },
  { value: "task", label: "Tarefa" },
  { value: "contact", label: "Contato" },
  { value: "conversation", label: "Conversa" },
  { value: "knowledgeDocument", label: "Documento de Conhecimento" },
] as const satisfies ReadonlyArray<{ readonly value: ChatAnchor["type"]; readonly label: string }>;

type TipoOferecido = (typeof TIPOS_DE_ANCORA)[number]["value"];

/** O texto de uma Âncora no CRM cuja api não devolveu nome (sem permissão, de outro Espaço ou inexistente). */
export const NOME_INDISPONIVEL = "Registro indisponível";

/** Quantos registros a lista do diálogo traz por busca: o resto se acha digitando. */
const REGISTROS_POR_BUSCA = 30;

export interface EscolhaDeAncora {
  readonly type: ChatAnchor["type"];
  readonly id: string;
  /** O nome que a tela tem do registro do CRM; vai em `nomes` na operação e nunca no pedido da Âncora. */
  readonly nome?: string;
}

/** As famílias da Âncora que moram no CRM novo (a api dá a lista e o nome). */
const TIPOS_NO_CRM: ReadonlySet<string> = new Set<ChatAnchor["type"]>(["deal", "contact", "company", "conversation"]);

function alvoDoCrm(escolha: Pick<EscolhaDeAncora, "type" | "id">): AlvoDoCrm | undefined {
  return TIPOS_NO_CRM.has(escolha.type) ? { tipo: escolha.type as AlvoDoCrm["tipo"], id: escolha.id } : undefined;
}

/** A Âncora como a operação a recebe: só o tipo e o id (o nome da tela não é parte dela). */
export function ancoraDaEscolha(escolha: EscolhaDeAncora): { readonly type: ChatAnchor["type"]; readonly id: string } {
  return { type: escolha.type, id: escolha.id };
}

/**
 * O `nomes` que a operação leva: o nome do registro do CRM que a tela escolheu. Vazio para
 * Tarefa e Documento (o domínio os lê do estado) e para uma escolha sem nome.
 */
export function nomesDaEscolha(escolha: EscolhaDeAncora): NomesDasAncoras {
  return alvoDoCrm(escolha) && escolha.nome !== undefined ? { [escolha.id]: escolha.nome } : {};
}

/**
 * Os registros ativos de uma família que ficam no store, como opções de escolha. O CRM novo e a
 * Tarefa (que o servidor recorta por Membro, RN-CHT-03) não passam por aqui.
 *
 * WP6a (U-135): a lista não monta tudo de uma vez: a busca filtra no navegador e o diálogo mostra
 * as primeiras `REGISTROS_POR_BUSCA`, dizendo quantas há (busque para achar as outras); o
 * Documento diz em que Coleção está.
 */
function registrosDoStore(state: DataState, tipo: string, busca: string): { readonly opcoes: Option[]; readonly total: number } {
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const casa = (texto: string): boolean => termo === "" || texto.toLocaleLowerCase("pt-BR").includes(termo);
  switch (tipo as TipoOferecido) {
    case "knowledgeDocument": {
      const colecoes = new Map(state.collections.map((c) => [c.id, c.name]));
      const todos = state.documents.filter((d) => d.lifecycle === "ativo" && casa(d.title));
      return {
        total: todos.length,
        opcoes: todos.slice(0, REGISTROS_POR_BUSCA).map((d) => {
          const colecao = colecoes.get(d.collectionId);
          return { value: d.id, label: d.title, ...(colecao ? { detail: colecao } : {}) };
        }),
      };
    }
    default:
      return { opcoes: [], total: 0 };
  }
}

/** O nome de uma Âncora do store (Tarefa já garantida ou Documento), ou `undefined` se o registro não está lá. */
function nomeNoStore(state: DataState, escolha: EscolhaDeAncora): string | undefined {
  if (escolha.type === "task") return state.tasks.find((t) => t.id === escolha.id)?.title;
  if (escolha.type === "knowledgeDocument") return state.documents.find((d) => d.id === escolha.id)?.title;
  return undefined;
}

/**
 * O nome que a tela mostra para a Âncora escolhida (a home, antes de a Sessão existir).
 * No CRM novo vem de `POST /crm/nomes`: `null` da api é "Registro indisponível" (UCR-08: a
 * tela nunca mostra o nome que a api não devolveu); enquanto a resposta não chega vale o nome
 * da escolha. Tarefa (já garantida) e Documento vêm do store.
 */
export function useNomeDaEscolha(escolha: EscolhaDeAncora | null): string | undefined {
  const state = useData((data) => data);
  const alvo = escolha ? alvoDoCrm(escolha) : undefined;
  const nomes = useNomesDoCrm(alvo ? [alvo] : []);
  // A Tarefa pode não estar no store (modo fatiado): garante-a por id e mostra "Tarefa" até ela chegar.
  const garantia = useGarantirTarefa(escolha?.type === "task" ? escolha.id : undefined);
  if (!escolha) return undefined;
  if (escolha.type === "task") {
    return nomeNoStore(state, escolha) ?? (garantia.situacao === "naoEncontrada" ? NOME_INDISPONIVEL : "Tarefa");
  }
  if (!alvo) return nomeNoStore(state, escolha) ?? "Registro";
  const nome = nomeDe(nomes, alvo.tipo, alvo.id);
  if (nome === null) return NOME_INDISPONIVEL;
  return nome ?? escolha.nome ?? "Registro";
}

/**
 * O que a lista de registros diz quando não tem opção: a leitura em curso, a busca sem resultado ou, na Tarefa, que ela só
 * se procura pelo nome (o servidor não lista as Tarefas sem um termo).
 */
function textoSemOpcoes(tipo: string, busca: string, carregando: boolean): string {
  const termo = busca.trim();
  if (carregando) return "Carregando…";
  if (tipo === "task" && termo.length < LIMITES_DA_BUSCA.termoMinimo) return `Busque a Tarefa pelo nome, com ao menos ${LIMITES_DA_BUSCA.termoMinimo} letras.`;
  return termo ? `Nada encontrado para “${termo}”.` : "Nenhum registro deste tipo.";
}

/**
 * As opções de registro da família escolhida: a lista do CRM novo (com a busca indo à api) ou
 * o store. Só a família escolhida, com o diálogo aberto, vai à rede (`pausado` nas outras).
 */
function useOpcoesDeRegistro(tipo: string, busca: string, aberto: boolean): { readonly opcoes: Option[]; readonly carregando: boolean; readonly total?: number } {
  const state = useData((data) => data);
  const filtro = { q: busca, limite: REGISTROS_POR_BUSCA };
  const negocios = useNegocios(filtro, { pausado: !aberto || tipo !== "deal" });
  const contatos = useContatos(filtro, { pausado: !aberto || tipo !== "contact" });
  const conversas = useConversas(filtro, { pausado: !aberto || tipo !== "conversation" });
  const tarefas = useBuscaDeTarefas(busca, { limite: REGISTROS_POR_BUSCA, pausado: !aberto || tipo !== "task" });

  const itensDeNegocio = negocios.data?.itens;
  const itensDeContato = contatos.data?.itens;
  const itensDeConversa = conversas.data?.itens;
  const itensDeTarefa = tarefas.data?.itens;
  const doStore = useMemo(() => registrosDoStore(state, tipo, busca), [state, tipo, busca]);
  const opcoes = useMemo((): Option[] => {
    switch (tipo as TipoOferecido) {
      case "deal":
        return (itensDeNegocio ?? []).map((n) => ({ value: n.id, label: n.titulo }));
      case "contact":
        return (itensDeContato ?? []).map((c) => ({ value: c.id, label: c.nomeDeExibicao }));
      case "conversation":
        return (itensDeConversa ?? []).map((c) => ({ value: c.id, label: c.titulo, ...(c.contatoNome ? { detail: c.contatoNome } : {}) }));
      case "task": {
        // U-135: a Tarefa diz ONDE está (a Lista, e o identificador quando o Espaço o usa): oito "Danielle Pereira de Alencar" eram indistinguíveis.
        const listas = new Map(state.lists.map((l) => [l.id, l.name]));
        return (itensDeTarefa ?? []).map((t) => {
          const onde = [t.readableId, listas.get(t.listId)].filter(Boolean).join(" · ");
          return { value: t.id, label: t.title, ...(onde ? { detail: onde } : {}) };
        });
      }
      default:
        return doStore.opcoes;
    }
  }, [tipo, itensDeNegocio, itensDeContato, itensDeConversa, itensDeTarefa, doStore, state]);

  const carregando =
    tipo === "deal"
      ? negocios.isLoading
      : tipo === "contact"
        ? contatos.isLoading
        : tipo === "conversation"
          ? conversas.isLoading
          : tipo === "task"
            ? tarefas.isLoading
            : false;
  // Quantos há ao todo: o servidor diz na Tarefa, o store no Documento; a lista do CRM não conta.
  const total = tipo === "task" ? tarefas.data?.total : TIPOS_NO_CRM.has(tipo) ? undefined : doStore.total;
  return { opcoes, carregando, ...(total !== undefined ? { total } : {}) };
}

export function useDialogoDeAncora(aoConfirmar: (escolha: EscolhaDeAncora) => void) {
  const [aberto, setAberto] = useState(false);
  const [tipo, setTipo] = useState("");
  const [registro, setRegistro] = useState("");
  // O nome do registro escolhido fica à parte da lista: a busca muda a página de resultados.
  const [nomeEscolhido, setNomeEscolhido] = useState<string | undefined>(undefined);
  const [busca, setBusca] = useState("");
  const noCrm = tipo !== "" && TIPOS_NO_CRM.has(tipo);
  const { opcoes: daLista, carregando, total } = useOpcoesDeRegistro(tipo, busca, aberto);
  // H1: a Tarefa escolhida entra no store antes de o botão habilitar (a operação local recusaria a que ela não conhece).
  const garantia = useGarantirTarefa(aberto && tipo === "task" && registro !== "" ? registro : undefined);
  const opcoes = useMemo(() => {
    if (registro !== "" && nomeEscolhido !== undefined && !daLista.some((o) => o.value === registro)) {
      return [{ value: registro, label: nomeEscolhido }, ...daLista];
    }
    return daLista;
  }, [daLista, registro, nomeEscolhido]);
  const motivo =
    tipo === ""
      ? "Escolha o tipo de registro."
      : registro === ""
        ? "Escolha o registro."
        : tipo === "task" && garantia.situacao === "carregando"
          ? "Conferindo a Tarefa…"
          : tipo === "task" && garantia.situacao === "naoEncontrada"
            ? "A Tarefa não foi encontrada: escolha outra."
            : tipo === "task" && garantia.situacao === "erro"
              ? "Não foi possível ler a Tarefa. Escolha de novo."
              : undefined;

  const dialogo = (
    <ConfirmDialog
      modo="formulario"
      open={aberto}
      title="Ancorar a Sessão"
      description="A Âncora dá contexto à Sessão e se fixa com a primeira Mensagem: ela guarda o nome que o registro tem agora."
      confirmLabel="Usar esta Âncora"
      {...(motivo ? { confirmDisabledReason: motivo } : {})}
      onConfirm={() => {
        if (motivo) return;
        const nome = opcoes.find((o) => o.value === registro)?.label ?? nomeEscolhido;
        aoConfirmar({ type: tipo as TipoOferecido, id: registro, ...(noCrm && nome !== undefined ? { nome } : {}) });
        setAberto(false);
      }}
      onCancel={() => setAberto(false)}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Ancorar em">
          {(id) => (
            <Select
              id={id}
              value={tipo}
              onChange={(valor) => {
                setTipo(valor);
                setRegistro("");
                setNomeEscolhido(undefined);
                setBusca("");
              }}
              placeholder="Escolher o tipo"
              options={TIPOS_DE_ANCORA.map((t) => ({ value: t.value, label: t.label }))}
            />
          )}
        </Field>
        {tipo ? (
          <Field
            label="Buscar registro"
            hint={
              noCrm
                ? "A busca vai à lista do CRM; escolha em seguida."
                : total !== undefined && total > daLista.length
                  ? `Mostrando ${formatarNumero(daLista.length)} de ${formatarNumero(total)}: busque para achar outro.`
                  : tipo === "task"
                    ? `A busca vai ao servidor, a partir de ${LIMITES_DA_BUSCA.termoMinimo} letras; escolha em seguida.`
                    : "Parte do nome; escolha em seguida."
            }
          >
            {(id) => <TextInput id={id} value={busca} onChange={setBusca} placeholder="Parte do nome" />}
          </Field>
        ) : null}
        {tipo ? (
          // Terceira passada · P3-1 (U-135): o Registro ocupa a linha inteira do diálogo. Na grade de duas colunas ele
          // caía sozinho na primeira coluna da segunda fileira (uns 164 px, com a da direita vazia), e a lista, que tem
          // a largura do gatilho, cortava os nomes; o código e a Lista da Tarefa descem para baixo do nome quando não
          // cabem ao lado (a `TextoDaOpcao` do `Select`).
          <div className="sm:col-span-2">
            <Field label="Registro">
              {(id) => (
                <Select
                  id={id}
                  value={registro}
                  onChange={(valor) => {
                    setRegistro(valor);
                    setNomeEscolhido(opcoes.find((o) => o.value === valor)?.label);
                  }}
                  placeholder={carregando ? "Carregando…" : "Escolher"}
                  semOpcoes={textoSemOpcoes(tipo, busca, carregando)}
                  options={opcoes}
                />
              )}
            </Field>
          </div>
        ) : null}
      </div>
    </ConfirmDialog>
  );

  return {
    dialogo,
    /** Abre com a Âncora atual (se houver) no rascunho. */
    abrir: (atual?: EscolhaDeAncora) => {
      const oferecido = atual && TIPOS_DE_ANCORA.some((t) => t.value === atual.type) ? atual : undefined;
      setTipo(oferecido?.type ?? "");
      setRegistro(oferecido?.id ?? "");
      setNomeEscolhido(oferecido?.nome);
      setBusca("");
      setAberto(true);
    },
  };
}
