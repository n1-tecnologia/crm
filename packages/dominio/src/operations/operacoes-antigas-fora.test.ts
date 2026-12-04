/**
 * 15-32, UCR-12 — o registro de operações (`OPERACOES`, a allowlist de `POST /operacoes/:nome`)
 * não tem mais as operações do CRM antigo. O CRM novo grava por rotas REST por recurso. As cinco
 * que a Conversa de grupo antiga ainda usava, e o envio ao Grupo, saíram na Sessão 6 (6.6.6), quando a
 * Conversa de grupo passou a `plataforma.conversas`.
 */

import { describe, expect, it } from "vitest";
import * as barril from "./index";
import { OPERACOES, ehNomeDeOperacao } from "./registro";

/** As 40 operações do CRM antigo que saíram (deals 12, conversas 6, contatos 19, iniciar conversa 1, Canal 2). */
const SAIRAM = [
  "moveDealToStage",
  "winDeal",
  "loseDeal",
  "reopenDeal",
  "linkContactToDeal",
  "removeStage",
  "migrateDealsToFunnel",
  "restoreDeal",
  "moveDealToFunnel",
  "createDeal",
  "unlinkContactFromDeal",
  "setDealFieldValue",
  "sendMessage",
  "moveConversationToContact",
  "discardDraft",
  "restoreConversation",
  "startConversation",
  "markConversationRead",
  "addContactIdentifier",
  "transferContactIdentifier",
  "mergeContacts",
  "endContactCompanyLink",
  "trashContact",
  "trashCompany",
  "restoreMergedCopy",
  "importContacts",
  "restoreContact",
  "restoreCompany",
  "markContactsAsDistinct",
  "addContactNote",
  "createContact",
  "createCompany",
  "linkContactToCompany",
  "addCompanyIdentifier",
  "setContactCatalogValue",
  "updateCompany",
  "addCompanyNote",
  "iniciarConversa",
  "criarCanal",
  "configurarCanal",
] as const;

/**
 * Sessão 6 (6.6.6): a Conversa de grupo passou a `plataforma.conversas` e se resolve, reabre, atribui, marca e
 * vai à lixeira pelas rotas da Caixa; a Mensagem ao Grupo sai por `POST /ferramentas/grupos/:id/mensagens`.
 * Estas seis saíram do registro com ela.
 */
const SAIRAM_COM_O_GRUPO = ["resolveConversation", "reopenConversation", "assignConversation", "trashConversation", "toggleConversationStar", "enviarMensagemAoGrupo"] as const;

describe("OPERACOES sem o CRM antigo (15-32, UCR-12)", () => {
  it.each(SAIRAM)("ehNomeDeOperacao(%s) é falso", (nome) => {
    expect(ehNomeDeOperacao(nome)).toBe(false);
  });

  it.each(SAIRAM)("%s não é exportada instrumentada pelo barril de operações", (nome) => {
    expect(Object.hasOwn(barril, nome)).toBe(false);
  });

  it.each(SAIRAM_COM_O_GRUPO)("%s saiu do registro e do barril com a Conversa de grupo antiga (6.6.6)", (nome) => {
    expect(ehNomeDeOperacao(nome)).toBe(false);
    expect(Object.hasOwn(barril, nome)).toBe(false);
  });

  it("as operações de Grupo, Flow e Automações seguem no registro", () => {
    // Sessão 6 (6.3.1): as de Grupo que mexem no WhatsApp (criar, convite…) saíram para as rotas da api; as da plataforma ficam.
    for (const nome of ["arquivarGrupo", "ativarCaptacao", "criarFlow", "enviarFlow", "criarAutomacao"]) {
      expect(ehNomeDeOperacao(nome)).toBe(true);
    }
  });

  it("nenhuma das 40 operações que saíram continua no registro (o total não é fixado: cada operação nova o muda)", () => {
    expect(SAIRAM).toHaveLength(40);
    expect(SAIRAM.filter((nome) => Object.hasOwn(OPERACOES, nome))).toEqual([]);
  });
});
