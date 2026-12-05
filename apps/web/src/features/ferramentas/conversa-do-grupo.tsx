"use client";

/**
 * A CONVERSA DE GRUPO dentro da ficha do Grupo (e da Comunidade, pelo Grupo de avisos) e na Caixa de Entrada: os balões
 * no desenho do fio, sem Contato — quem fala é o Canal (à direita) ou um participante (à esquerda).
 *
 * Sessão 6 (6.6.5): a Conversa mora em `plataforma.conversas` e chega por `GET /conversas?grupoId=` e `GET /mensagens`,
 * como qualquer Conversa do CRM. O compositor manda por `POST /ferramentas/grupos/:id/mensagens`
 * (`enviarMensagemAoGrupo`), que confere a regra do Grupo, grava a Mensagem pendente e a põe na fila de saída: a primeira
 * Mensagem cria a Conversa. O botão desligado diz por quê, na frase da regra (`recusaDeEnvioAoGrupo`). Quem escreveu no
 * grupo aparece pelo nome do Contato da Participação que tem o número, ou pelo número.
 *
 * Na Caixa, a Conversa é a da URL (`conversaId`), e não a viva do Grupo: a da lixeira continua legível. Como o fio do
 * Contato, ler é abrir: com a aba à vista e a última página carregada, a Conversa fica lida até a recebida mais recente.
 */

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { ErroDeApi } from "@/dados/crm/cliente-crm";
import { useConversas, useMarcarComoLida } from "@/dados/crm/conversas";
import { useMensagens } from "@/dados/crm/mensagens";
import { nomeDe, useNomesDoCrm } from "@/dados/crm/nomes";
import { enviarMensagemAoGrupo } from "@/dados/ferramentas";
import { useData } from "@/dados/store";
import { ultimaRecebidaDoFio, useAbaVisivel } from "@/features/crm/ler-e-abrir";
import { EstadoDaEntrega } from "@/features/crm/estado-da-entrega";
import type { Report } from "@/features/shell/ficha";
import { CONVERSATION_STATE_LABEL } from "@/features/shell/format";
import { useFormat } from "@/features/shell/use-format";
import { EmptyState, Icone, cn } from "@/features/shell/ui";
import { LIMITES_CRM } from "@n1/dominio/crm/comum";
import type { Mensagem } from "@n1/dominio/crm/mensagens";
import { recusaDeEnvioAoGrupo } from "@n1/dominio/operations";
import { mesmoNumero } from "@n1/dominio/operations/ferramentas/participantes-do-provedor";
import { recusaSePronta, useCanaisDasFerramentas, useCrmDasFerramentas } from "./crm-das-ferramentas";

export function ConversaDoGrupo({
  grupoId,
  report,
  nota,
  dentroDaCaixa = false,
  conversaId: conversaFixa,
  recusaPorFora,
}: {
  readonly grupoId: string;
  readonly report: Report;
  readonly nota?: string;
  /** Já está na Caixa de Entrada: o link para ela não faz sentido. */
  readonly dentroDaCaixa?: boolean;
  /** A Conversa aberta na Caixa (a da URL). Sem ela, a Conversa viva do Grupo no Canal dele. */
  readonly conversaId?: string;
  /** Uma recusa de quem fala pelo Grupo (a Comunidade na lixeira, a Conversa na lixeira), antes da recusa do Grupo. */
  readonly recusaPorFora?: string;
}) {
  const state = useData((data) => data);
  // O Canal do Grupo vem do CRM novo (GET /canais); a regra de envio é a do domínio, a mesma que a api confere.
  const canaisDoCrm = useCanaisDasFerramentas();
  const crm = useCrmDasFerramentas(canaisDoCrm);
  const fmt = useFormat();
  const marcarComoLida = useMarcarComoLida();
  const abaVisivel = useAbaVisivel();
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [recente, setRecente] = useState<string | null>(null);
  const rolagem = useRef<HTMLDivElement>(null);
  const marcadaAte = useRef<string | null>(null);

  const grupo = state.grupos.find((g) => g.id === grupoId);
  // Uma Conversa por (Grupo, Canal) fora da lixeira: a do Canal atual do Grupo, se ele trocou de Canal.
  const lista = useConversas(
    { grupoId, estado: "ativo", ...(grupo?.canalId ? { canalId: grupo.canalId } : {}), limite: 1 },
    { pausado: conversaFixa !== undefined },
  );
  const daLista = lista.data?.itens.find((c) => c.grupoId === grupoId);
  const conversaId = conversaFixa ?? daLista?.id;

  // A conta do fio (`conversation-thread.tsx`): a primeira página diz o total; acima de 200, as 200 últimas.
  const [posicao, setPosicao] = useState<{ readonly conversaId: string; readonly deslocamento: number } | null>(null);
  const deslocamento = posicao !== null && posicao.conversaId === conversaId ? posicao.deslocamento : 0;
  const pagina = useMensagens(conversaId, { limite: LIMITES_CRM.paginaMaxima, deslocamento });
  // `keepPreviousData` mostra a página da Conversa anterior enquanto a nova chega: só vale a desta.
  const daConversa = (pagina.data?.itens ?? []).filter((m) => m.conversaId === conversaId);
  const ultimaPagina = pagina.data ? Math.max(0, pagina.data.total - LIMITES_CRM.paginaMaxima) : 0;
  if (conversaId !== undefined && pagina.data && daConversa.length > 0 && ultimaPagina !== deslocamento) {
    setPosicao({ conversaId, deslocamento: ultimaPagina });
  }
  const mensagens = daConversa.filter((m) => m.direcao !== "interna");

  // Ler é abrir (o fio do Contato faz o mesmo): uma vez por recebida nova, em silêncio, só com a página certa.
  const lidaAte = conversaId !== undefined && pagina.data && !pagina.isLoading && ultimaPagina === deslocamento ? ultimaRecebidaDoFio(daConversa) : undefined;
  const deveMarcarLida = conversaId !== undefined && lidaAte !== undefined && abaVisivel && (daLista === undefined || daLista.naoLidas > 0);
  useEffect(() => {
    if (!deveMarcarLida || conversaId === undefined || lidaAte === undefined) return;
    const chave = `${conversaId}:${lidaAte}`;
    if (marcadaAte.current === chave) return;
    marcadaAte.current = chave;
    marcarComoLida(conversaId, lidaAte).catch(() => {
      if (marcadaAte.current === chave) marcadaAte.current = null;
    });
  }, [deveMarcarLida, conversaId, lidaAte, marcarComoLida]);

  // O nome de quem escreveu: o Contato da Participação que tem o número (o fio não guarda o nome do participante).
  const participacaoDe = (numero: string | null) =>
    numero === null || grupo === undefined
      ? undefined
      : grupo.participacoes.find((p) => p.contactId !== undefined && mesmoNumero(p.identificadorExternoDoParticipante, numero));
  const contatosQueFalaram = [
    ...new Set(mensagens.map((m) => participacaoDe(m.remetenteExterno)?.contactId).filter((id): id is string => id !== undefined)),
  ];
  const nomes = useNomesDoCrm(contatosQueFalaram.map((id) => ({ tipo: "contact" as const, id })));

  const recusa =
    recusaPorFora ?? (grupo ? recusaSePronta(canaisDoCrm, () => recusaDeEnvioAoGrupo(state, grupo, crm)) : "O Grupo não está mais na plataforma.");

  const contagemAnterior = useRef(mensagens.length);
  useEffect(() => {
    const el = rolagem.current;
    if (el && mensagens.length > contagemAnterior.current) el.scrollTop = el.scrollHeight;
    contagemAnterior.current = mensagens.length;
  }, [mensagens.length]);

  const quemFalou = (m: Mensagem): string => {
    if (m.direcao === "enviada") {
      if (m.ator.tipo === "member") return state.members.find((x) => x.id === m.ator.id)?.displayName ?? "Membro";
      if (m.ator.tipo === "automation") return state.automations.find((x) => x.id === m.ator.id)?.name ?? "Automação";
      // A digitada no celular do Canal (o Ator é o Canal).
      return canaisDoCrm.nomeDoCanal(m.canalId) ?? "Canal";
    }
    const contactId = participacaoDe(m.remetenteExterno)?.contactId;
    const nome = contactId === undefined ? undefined : nomeDe(nomes, "contact", contactId);
    return nome ?? m.remetenteExterno ?? "Participante";
  };

  const enviar = async () => {
    if (!grupo || !texto.trim() || recusa !== undefined || enviando) return;
    setEnviando(true);
    try {
      const { mensagem } = await enviarMensagemAoGrupo(grupo.id, texto);
      setRecente(mensagem.id);
      setTexto("");
      report({ ok: true }, conversaId !== undefined ? "Mensagem enviada ao Grupo." : "Conversa de grupo criada e Mensagem enviada.");
    } catch (erro) {
      report({ ok: false, error: erro instanceof ErroDeApi ? erro.message : "Não foi possível enviar a Mensagem. Tente de novo." }, "");
    } finally {
      setEnviando(false);
    }
  };

  const erroDaLeitura = lista.error ?? pagina.error;
  const semConversa = conversaFixa === undefined && lista.data !== undefined && daLista === undefined;
  const carregando = (conversaFixa === undefined && lista.data === undefined) || (conversaId !== undefined && pagina.data === undefined);

  return (
    <div className="painel flex min-h-0 flex-col" style={{ maxHeight: "var(--conversa-empilhada-h)" }}>
      {nota ? (
        <p className="app-sm px-3 py-2" style={{ color: "var(--texto-3)", borderBottom: "1px solid var(--linha)" }}>
          {nota}
        </p>
      ) : null}
      <div ref={rolagem} className="min-h-0 flex-1 overflow-y-auto p-3" style={{ minHeight: "12rem" }}>
        {erroDaLeitura !== undefined ? (
          <EmptyState compact title="Não foi possível carregar a Conversa do Grupo." hint={erroDaLeitura.message} />
        ) : mensagens.length === 0 ? (
          <EmptyState
            compact
            title={semConversa ? "Este Grupo ainda não tem Conversa de grupo." : carregando ? "Carregando a Conversa…" : "Nenhuma Mensagem ainda."}
            {...(semConversa ? { hint: "A primeira Mensagem enviada a cria, e as que chegam do WhatsApp também." } : {})}
          />
        ) : (
          <ol className="grid gap-2">
            {mensagens.map((m) => {
              const saiu = m.direcao === "enviada";
              const apagada = m.marcacaoExclusao !== null;
              return (
                <li key={m.id} className={`flex ${saiu ? "justify-end" : "justify-start"}${m.id === recente ? " surgir" : ""}`}>
                  <div
                    className={cn("app-base max-w-[80%] rounded-[var(--r-painel)] px-3 py-2", saiu ? "rounded-br-md" : "rounded-bl-md")}
                    style={saiu ? { background: "var(--acento)", color: "var(--sobre-acento)" } : { background: "var(--superficie-2)", color: "var(--texto)" }}
                  >
                    <p className="whitespace-pre-wrap break-words">
                      {apagada ? "Mensagem apagada" : (m.conteudo ?? (m.anexos.length > 0 ? `📎 ${m.anexos.map((a) => a.nome).join(", ")}` : ""))}
                    </p>
                    <p className={cn("app-sm mt-1", saiu ? "opacity-80" : "")} style={saiu ? undefined : { color: "var(--texto-3)" }}>
                      {quemFalou(m)} · {fmt.relative(m.criadoEm)}
                    </p>
                    {saiu ? <EstadoDaEntrega mensagem={m} /> : null}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
      <form
        className="shrink-0 p-3"
        style={{ borderTop: "1px solid var(--linha)" }}
        onSubmit={(event) => {
          event.preventDefault();
          void enviar();
        }}
      >
        <div className="relative" title={recusa}>
          <textarea
            value={texto}
            onChange={(event) => setTexto(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                void enviar();
              }
            }}
            rows={2}
            placeholder={recusa ?? "Escreva a Mensagem ao Grupo. Ctrl+Enter envia."}
            aria-label="Mensagem ao Grupo"
            readOnly={recusa !== undefined}
            aria-disabled={recusa !== undefined}
            className="campo block"
            style={{ height: "auto", paddingBlock: "var(--e-2)", paddingRight: "var(--controle-h)", resize: "none" }}
          />
          <button
            type="submit"
            aria-label="Enviar"
            title={recusa ?? (texto.trim() === "" ? "Escreva a Mensagem antes de enviar." : enviando ? "Enviando…" : "Enviar (Ctrl+Enter)")}
            disabled={recusa !== undefined || texto.trim() === "" || enviando}
            className="btn-icone btn-icone-enviar absolute"
            style={{ right: "var(--e-1)", bottom: "var(--e-1)" }}
          >
            <Icone de={Send} tamanho="xs" />
          </button>
        </div>
        {daLista && !dentroDaCaixa ? (
          <p className="app-meta mt-1.5">
            <Link href={`/crm/caixa-de-entrada/${daLista.id}`} className="hover:underline">
              Abrir na Caixa de Entrada
            </Link>
            {" · "}
            {CONVERSATION_STATE_LABEL[daLista.situacao]}
          </p>
        ) : null}
      </form>
    </div>
  );
}
