/**
 * O gesto misto das Ferramentas do Canal (Grupo, Comunidade, Flow): as
 * operações que conferem Canal e Contato contra as tabelas do CRM novo
 * (`plataforma.canais`, `plataforma.contatos`), não contra a projeção antiga do
 * estado, que some na 3.5.4. Fase 15, 3.4.8 (UCR-08).
 *
 * O `crm` que o navegador mandou (último argumento, só para a execução local)
 * é DESCARTADO: a posição é sobrescrita com o que o servidor leu, deste Espaço,
 * em qualquer estado (T-15-20). Quem decide é o domínio, com esse conjunto.
 *
 * `posicao` é o índice do `crm` em `args` (o argumento depois dos que a
 * operação recebe do navegador). Grupo e Flow CONTINUAM gravando a Conversa de
 * Grupo e o envio de Flow em `state.conversations` (F14-D-05): só a conferência
 * de Canal e de Contato vem das tabelas.
 *
 * O Contato do Participante (15-17, 3.4.8): quando um gesto precisa do Contato
 * de um número de WhatsApp (importar ou sincronizar Grupo), a LEITURA procura o Contato
 * por Identificador `whatsapp` em `plataforma.contato_identificadores` (mesclado
 * resolve ao sobrevivente) e GERA o id dos que faltam (`contatosACriar`, `randomUUID`
 * — nunca vem do navegador, T-15-42). A operação pura usa esse id; o `aoConfirmar`
 * insere, no mesmo commit, só os Contatos que ela de fato usou. Os eventos do
 * provedor (entrada no Grupo, clique de Captação) e, desde a Sessão 6, os gestos
 * de Grupo que mexem no WhatsApp não são operações de `POST /operacoes`: o serviço
 * de Grupos da api (`servicos/ferramentas/grupos.ts`) usa as mesmas duas funções,
 * `lerContatosDosParticipantes` e `confirmarContatosDosParticipantes`.
 *
 * Fica num arquivo próprio para que os planos paralelos não disputem o mesmo
 * arquivo; `index.ts` compõe.
 */

import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import type { DataState } from "@n1/dominio";
import type { Canal } from "@n1/dominio/crm/canais";
import { numeroExibido, padroesDoContatoCriado } from "@n1/dominio/operations/ferramentas/participacoes";
import { criarRepositorioDeCanaisPg } from "../../repositorios/crm/canais";
import { criarRepositorioDeContatosPg } from "../../repositorios/crm/contatos";
import { inserirContatosDeParticipantes, resolverContatosPorWhatsapp } from "../../repositorios/crm/contatos-de-participantes";
import type { ContatoACriar, ContatoResumido, LeituraDoCrm, LidoDoCrm, TabelaDeConfirmacoes, TabelaDeLeituras } from "./tipos";

/** Os ids de Contato que a operação cita; só o que for texto entra (o esquema já fixou a forma dos `args`). */
type IdsDeContato = (args: readonly unknown[], state: DataState) => readonly unknown[];

/**
 * O que a leitura devolve para a operação que precisa do Contato de números de WhatsApp: os Contatos
 * que a tabela já tem (mesclado → sobrevivente) e, para cada número sem Contato, um `ContatoACriar`
 * com id novo. O número fica no `whatsapp` do item, nunca em log (T-15-44).
 */
export async function lerContatosDosParticipantes(
  cliente: PoolClient,
  workspaceId: string,
  numeros: readonly string[],
): Promise<{ readonly contatos: readonly ContatoResumido[]; readonly contatosACriar: readonly ContatoACriar[] }> {
  const contatos = await resolverContatosPorWhatsapp(cliente, workspaceId, numeros);
  const resolvidos = new Set(contatos.map((c) => (c.whatsapp ?? "").replace(/\D/g, "")));
  const contatosACriar = numeros
    .filter((n) => !resolvidos.has(n.replace(/\D/g, "")))
    .map((n) => ({ id: randomUUID(), nome: numeroExibido(n), whatsapp: n }));
  return { contatos, contatosACriar };
}

/** Os ids de Contato que algum Grupo do estado usa em Participação ou Pedido de Entrada. */
function contatosUsadosNosGrupos(state: DataState): Set<string> {
  const usados = new Set<string>();
  for (const grupo of state.grupos) {
    for (const p of grupo.participacoes) if (p.contactId !== undefined) usados.add(p.contactId);
    for (const p of grupo.pedidosDeEntrada) usados.add(p.contactId);
  }
  return usados;
}

/**
 * Insere, no mesmo commit da operação, só os `contatosACriar` que a operação usou (o id aparece em
 * Participação ou Pedido de Entrada do estado de DEPOIS): Proprietário pela cadeia do Canal
 * (DO-CXE-05) e Origem padrão do Canal, como o Contato criado por Grupo sempre teve.
 */
/**
 * `autor` é o Membro que fez o gesto, ou só o Espaço quando quem grava é o Sistema (o aviso do WhatsApp, Sessão 6): sem
 * `id`, o Contato criado tem o Proprietário padrão do Canal como autor, como o da Mensagem recebida.
 */
export async function confirmarContatosDosParticipantes(
  cliente: PoolClient,
  autor: { readonly workspaceId: string; readonly id?: string },
  state: DataState,
  canal: Canal | undefined,
  lido: LidoDoCrm | undefined,
): Promise<number> {
  const aCriar = lido?.contatosACriar ?? [];
  if (aCriar.length === 0) return 0;
  const usados = contatosUsadosNosGrupos(state);
  const doUso = aCriar.filter((c) => usados.has(c.id));
  if (doUso.length === 0) return 0;
  if (!canal) throw new Error("confirmarContatosDosParticipantes: o Canal da operação não está no que a leitura trouxe.");
  const { proprietarioId, origem } = padroesDoContatoCriado(state, canal);
  return inserirContatosDeParticipantes(
    cliente,
    autor.workspaceId,
    autor.id ?? proprietarioId,
    doUso.map((c) => ({ id: c.id, numero: c.whatsapp, valorExibido: c.nome, proprietarioId, origem })),
  );
}

/**
 * A leitura de uma operação de Ferramenta: os Canais do Espaço e os Contatos
 * citados (`resumidosPorIds`, do Espaço da sessão, teto de 500). `posicao` é o
 * índice do `crm` em `args`; sem `idsDeContato` a operação não confere Contato.
 */
const leituraDasFerramentas = (posicao: number, idsDeContato?: IdsDeContato): LeituraDoCrm => ({
  posicao,
  ler: async (cliente, workspaceId, args, state) => ({
    canais: await criarRepositorioDeCanaisPg(cliente).todos(workspaceId),
    contatos: idsDeContato
      ? await criarRepositorioDeContatosPg(cliente).resumidosPorIds(
          workspaceId,
          idsDeContato(args, state).filter((id): id is string => typeof id === "string"),
        )
      : [],
  }),
  argumento: (lido) => ({ canais: lido.canais ?? [], contatos: lido.contatos ?? [] }),
});

export const LER_DO_CRM_FERRAMENTAS: TabelaDeLeituras = {
  // Grupo — `[..., crm]`: a posição é o índice logo depois dos argumentos da operação. Só as que não mexem no WhatsApp:
  // as outras (criar, importar, sincronizar, editar, convite, Participantes, sair) são rotas de `rotas/ferramentas.ts`
  // desde a Sessão 6 (6.4.1), e as externas da Comunidade saíram de `OPERACOES` (6.1.2).
  definirCanalDoGrupo: leituraDasFerramentas(2),
  enviarMensagemAoGrupo: leituraDasFerramentas(2),
  // Flow
  criarFlow: leituraDasFerramentas(1),
  editarFlow: leituraDasFerramentas(2),
  publicarVersao: leituraDasFerramentas(2),
  sincronizarFlow: leituraDasFerramentas(1),
  enviarFlow: leituraDasFerramentas(1),
};

/** Nenhuma operação de Ferramenta que sobrou em `OPERACOES` cria Contato: quem cria é o serviço de Grupos da api. */
export const AO_CONFIRMAR_FERRAMENTAS: TabelaDeConfirmacoes = {};
