/**
 * A FORMA dos `args` das operações de
 * `packages/dominio/src/operations/ferramentas/grupos.ts` que seguem em
 * `OPERACOES`: as que não saem da plataforma (Captação, Canal administrador,
 * ciclo de vida) e a Mensagem ao Grupo, que ainda grava em `state.conversations`
 * até a Conversa de Grupo passar às tabelas (6.6). As que mexem no WhatsApp
 * (criar, importar, sincronizar, editar, Link de convite, Participantes, sair)
 * saíram na Sessão 6 (6.3.1) e têm rota própria em `../ferramentas.ts`; os
 * Pedidos de Entrada saíram junto (a Evolution 2.4 não os tem, 6.1.2).
 * `receberPedidoDeEntrada`, `registrarEntradaNoGrupo` e `registrarSaidaDoGrupo`
 * nunca entraram (Eventos do provedor, sem `actingMemberId`). Ver
 * `../esquemas/CONTEXT.md` para a regra da pasta e `./fragmentos.ts` para o
 * porquê da validação ser de transporte, não de regra de negócio.
 */

import { ACTOR_REF, CRM_DO_NAVEGADOR, ID, opcional, type Esquemas } from "./fragmentos";
import { z } from "zod";

/** Re-exportado aqui por ser o `crm` do módulo de Grupos; o fragmento vive em `fragmentos.ts` (usado também por Flows). */
export { CRM_DO_NAVEGADOR } from "./fragmentos";

const CAPTACAO = z
  .object({
    estado: z.enum(["ativa", "inativa"]).optional(),
    limiteDeCliques: z.number().optional(),
    tetoDeCaptacao: z.number().optional(),
    cliquesZeradosEm: z.string().optional(),
  })
  .strict();

const ENVIAR_MENSAGEM_AO_GRUPO_INPUT = z
  .object({
    content: z.string(),
    templateProviderId: z.string().optional(),
    actor: ACTOR_REF.optional(),
    delegate: ACTOR_REF.optional(),
  })
  .strict();

/**
 * `satisfies` (sobre o tipo `Esquemas` de `./fragmentos`) é o portão de
 * drift: uma entrada cuja aridade ou tipo não bata com `ArgumentosDe<N>` não
 * compila. Se uma entrada não compilar, o erro está na entrada — não relaxar
 * para `z.ZodTypeAny`.
 */
export const GRUPOS = {
  definirCanalDoGrupo: z.tuple([ID, ID, opcional(CRM_DO_NAVEGADOR)]),
  // Partial<Captacao> é posicional obrigatório (sem `?`), mas todos os seus campos são opcionais.
  editarCaptacaoDoGrupo: z.tuple([ID, CAPTACAO]),
  ativarCaptacao: z.tuple([ID]),
  inativarCaptacao: z.tuple([ID]),
  zerarCliques: z.tuple([ID]),
  arquivarGrupo: z.tuple([ID]),
  restaurarGrupo: z.tuple([ID]),
  enviarGrupoALixeira: z.tuple([ID]),
  restaurarGrupoDaLixeira: z.tuple([ID]),
  enviarMensagemAoGrupo: z.tuple([ID, ENVIAR_MENSAGEM_AO_GRUPO_INPUT, opcional(CRM_DO_NAVEGADOR)]),
} satisfies Esquemas;
