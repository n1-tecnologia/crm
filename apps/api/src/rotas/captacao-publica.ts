/**
 * Sessão 6 (6.6.3) — o endereço público do Link de Captação: `GET /v1/public/captacao/:slug`, sem `Authorization`
 * (`config: { publica: true }`, o mesmo gancho do Formulário e da Tarefa públicos). A pessoa abre o link no celular (a
 * página `/l/<slug>` da web só a manda para cá) e:
 *
 *   1. o Clique é gravado pela regra do domínio (`registrarClique`, dentro de `executar`), que escolhe o Grupo elegível
 *      pelo Critério do Link (por ordem ou pelo que teve menos cliques);
 *   2. a resposta é um 302 para o Link de convite desse Grupo no WhatsApp (só `https://chat.whatsapp.com/<código>`: nenhum
 *      outro endereço vira redirecionamento, mesmo que um dia chegue ao banco).
 *
 * Sem Grupo elegível (cheio, sem convite, Captação desligada), o Clique fica gravado como "sem destino" e a pessoa vê uma
 * página curta pedindo para tentar mais tarde. Endereço que não existe, Link inativo ou na lixeira respondem a MESMA
 * página 404, byte a byte (não enumerar). Limite de taxa por IP, como as outras rotas públicas, e o nginx soma o dele
 * (`location /v1/public/`).
 *
 * Quem clicou e depois entrou no grupo não é casado com o Clique: o WhatsApp não diz por qual convite a pessoa entrou, e
 * a entrada chega pelo aviso de grupo (`servicos/ferramentas/avisos-do-whatsapp.ts`) como um participante novo.
 *
 * Nada aqui loga o endereço, o slug, o convite ou o IP: o log leva só a rota e o status.
 */

import { registrarClique } from "@n1/dominio/operations/ferramentas/captacao";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { executar } from "../persistencia/unidade-de-trabalho";
import { criarLimiteDeTaxa, type LimiteDeTaxa } from "../servicos/limite-de-taxa";

const ROTA = "GET /v1/public/captacao/:slug";

/** O slug como `slugDe` o faz: letras minúsculas e dígitos, separados por hífen. O id do Link (`lnk_…`) não passa. */
const PARAMS = z.object({ slug: z.string().min(1).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) }).strict();

/** Só o convite do WhatsApp vira redirecionamento. */
const CONVITE_DO_WHATSAPP = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{6,64}$/;

export interface OpcoesDaCaptacaoPublica {
  readonly workspaceId: string;
  /** Padrão: 60 por IP a cada minuto. */
  readonly limitePorIp?: LimiteDeTaxa;
}

/** Uma página mínima, sem script nem recurso de fora: quem a vê está num celular, vindo de um link compartilhado. */
function pagina(titulo: string, texto: string): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${titulo}</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f6f6f4;color:#1f1f1d}main{max-width:22rem;padding:2rem;text-align:center}h1{font-size:1.15rem;margin:0 0 .5rem}p{margin:0;line-height:1.5;color:#55554f}</style>
</head>
<body><main><h1>${titulo}</h1><p>${texto}</p></main></body>
</html>
`;
}

const PAGINA_INDISPONIVEL = pagina("Este link não está disponível", "O endereço não existe ou foi desativado. Peça um novo link a quem o enviou.");
const PAGINA_SEM_VAGA = pagina("O grupo não está recebendo pessoas agora", "Nenhum grupo deste link está aberto no momento. Tente de novo mais tarde.");
const PAGINA_MUITAS_TENTATIVAS = pagina("Muitas tentativas", "Aguarde um instante e abra o link de novo.");

function html(reply: FastifyReply, status: number, corpo: string): FastifyReply {
  return reply
    .code(status)
    .header("Cache-Control", "no-store")
    .header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'")
    .header("X-Content-Type-Options", "nosniff")
    .type("text/html; charset=utf-8")
    .send(corpo);
}

function indisponivel(request: FastifyRequest, reply: FastifyReply): FastifyReply {
  request.log.info({ rota: ROTA, status: 404 });
  return html(reply, 404, PAGINA_INDISPONIVEL);
}

export async function rotasDaCaptacaoPublica(app: FastifyInstance, opcoes: OpcoesDaCaptacaoPublica): Promise<void> {
  const limitePorIp = opcoes.limitePorIp ?? criarLimiteDeTaxa({ janelaMs: 60_000, maximo: 60 });

  app.get("/v1/public/captacao/:slug", { config: { publica: true } }, async (request, reply) => {
    const limite = limitePorIp.consumir(request.ip);
    if (!limite.permitido) {
      request.log.info({ rota: ROTA, status: 429 });
      reply.header("Retry-After", String(Math.max(Math.ceil(limite.restanteMs / 1000), 1)));
      return html(reply, 429, PAGINA_MUITAS_TENTATIVAS);
    }
    const params = PARAMS.safeParse(request.params);
    if (!params.success) return indisponivel(request, reply);

    const resultado = await executar(opcoes.workspaceId, (state) => registrarClique(state, params.data.slug));
    if (!resultado.ok) return indisponivel(request, reply);

    const endereco = resultado.value.grupo?.linkDeConvite?.endereco;
    if (endereco === undefined || !CONVITE_DO_WHATSAPP.test(endereco)) {
      request.log.info({ rota: ROTA, status: 404, semDestino: true });
      return html(reply, 404, PAGINA_SEM_VAGA);
    }
    request.log.info({ rota: ROTA, status: 302 });
    return reply.header("Cache-Control", "no-store").redirect(endereco, 302);
  });
}
