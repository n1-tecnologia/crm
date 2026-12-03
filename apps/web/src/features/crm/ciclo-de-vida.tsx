"use client";

/**
 * As peças de tela do ciclo de vida do CRM (D-06, D-09), nascidas com Contato
 * e reaproveitadas por Funis, Empresas e Negócios: abas de estado, o ciclo de
 * vida do registro (Arquivar, Restaurar, Excluir com a confirmação certa), o
 * selo e a mensagem de recusa com os links de `bloqueios`.
 *
 * O CICLO DE VIDA NO ⋯ (WP5 do pente fino, PADRÕES §1). `useCicloDeVidaDoRegistro`
 * devolve as PEÇAS do cabeçalho, não o cabeçalho: a primária "Restaurar" só
 * quando o registro não está ativo; "Arquivar" no ⋯; e, no fim do ⋯, depois de
 * um separador e em vermelho, "Excluir" (ou "Excluir permanentemente" na
 * Lixeira). A tela as entrega ao `AcoesDoCabecalho` junto com as dela (Mesclar,
 * Definir como padrão, Migrar) e desenha os `dialogos` FORA do `PageHeader`: o
 * cabeçalho é `sticky` com `z-index`, e um diálogo `fixed` preso nele ficaria
 * sob o robô (Lei 2).
 *
 * A EXCLUSÃO NÃO É RECUSADA DEPOIS DE CONFIRMADA (escritor-C-13). O diálogo de
 * exclusão aceita uma CONFERÊNCIA (`ConferenciaDaExclusao`, montada só com o
 * diálogo aberto) que lê o que impede a exclusão e trava o "Confirmar" com o
 * motivo e os links, antes do clique. A api continua sendo a autoridade: a
 * recusa dela (uma corrida, uma regra que a tela não enxerga) fica DENTRO do
 * diálogo, com a frase, os links e a saída (`saidaDaRecusa`), em vez de fechar
 * e aparecer num aviso longe dali.
 *
 * AS LINHAS DA LIXEIRA (`AcoesDaLinhaDaLixeira` + `useExclusaoNaLista`): a linha
 * só PEDE a exclusão; o diálogo mora fora da tabela, na página. Um diálogo
 * `fixed` dentro de uma `<tr>` que sobe no hover (`transform`) ou de um
 * contêiner `@container` (contenção de layout) fica preso nela (Lei 2). No
 * sucesso o foco vai ao ⋯ da linha vizinha (a que pediu some com o dela).
 *
 * A CONFIRMAÇÃO QUE GRAVA NUMA LINHA DE FICHA (`ConfirmacaoComRecusa`, o
 * "Remover Identificador"): a recusa da api fica dentro dela, como na exclusão.
 *
 * Doutrina da recusa: `ErroDeApi.message` é a frase em pt-BR já escrita pelo
 * domínio ou pela api, e a tela a mostra LITERAL, nunca reescrita. Os links
 * saem só do `id` (rota fixa `/crm/<recurso>/<id>`) e o nome é texto React,
 * escapado: nada vindo da api vira HTML (T-07-21).
 */

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { EstadoCrm } from "@n1/dominio/crm/comum";
import type { EstadoDoContato } from "@n1/dominio/crm/contatos";
import { ErroDeApi } from "@/dados/crm/cliente-crm";
import {
  Abas,
  ActionMenu,
  Button,
  ConfirmDialog,
  concordar,
  formatarNumero,
  limparMotivoDoDominio,
  semCodigoDeRegra,
  Toast,
  type AcaoDoCabecalho,
  type ItemDeMenu,
} from "@/features/shell/ui";

/** O `StateSeal` conhece `naLixeira`; a api fala `na_lixeira`. */
export function seloDoEstado(estado: EstadoDoContato): string {
  return estado === "na_lixeira" ? "naLixeira" : estado;
}

const ROTULO_MASCULINO: Record<EstadoCrm, string> = { ativo: "Ativos", arquivado: "Arquivados", na_lixeira: "Lixeira" };
const ROTULO_FEMININO: Record<EstadoCrm, string> = { ativo: "Ativas", arquivado: "Arquivadas", na_lixeira: "Lixeira" };
const ORDEM: readonly EstadoCrm[] = ["ativo", "arquivado", "na_lixeira"];

/**
 * Ativos / Arquivados / Lixeira (Empresas: Ativas / Arquivadas / Lixeira). O estado mora na URL, em quem chama.
 * `contagens` (segunda passada, U-122) põe o total de cada aba nela: o número do cabeçalho dizia "0 Funis" na
 * Lixeira, e quem a abria lia que a conta não tinha Funil nenhum. A aba sem número é a que ainda não se sabe.
 */
export function AbasDeEstado({
  valor,
  onChange,
  feminino = false,
  contagens,
}: {
  readonly valor: EstadoCrm;
  readonly onChange: (estado: EstadoCrm) => void;
  readonly feminino?: boolean;
  readonly contagens?: Partial<Record<EstadoCrm, number | undefined>>;
}) {
  const rotulos = feminino ? ROTULO_FEMININO : ROTULO_MASCULINO;
  return (
    <Abas
      rotulo="Estado"
      abas={ORDEM.map((estado) => {
        const contador = contagens?.[estado];
        return { chave: estado, rotulo: rotulos[estado], ...(contador !== undefined ? { contador } : {}) };
      })}
      ativa={valor}
      aoTrocar={(chave) => onChange(chave as EstadoCrm)}
    />
  );
}

/**
 * Leva o foco à aba ativa das `AbasDeEstado` que moram em `dentro` (revisão da segunda passada). O "Limpar a busca" de
 * uma aba vazia some junto com a barra da busca (sem nada digitado, a aba vazia não tem o que buscar): o foco que ia ao
 * campo caía no `<body>`. A aba ativa fica, e é de onde se troca o recorte.
 */
export function focarAbaAtiva(dentro: HTMLElement | null): void {
  dentro?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
}

// ── O número do cabeçalho e a Lixeira vazia das listas (segunda passada, U-122 e U-123) ──

/** As palavras do registro no número do cabeçalho ("1 Empresa", "3 Empresas"); `feminino` vale para "arquivadas". */
export interface PalavrasDoRegistro {
  readonly um: string;
  readonly varios: string;
  readonly feminino?: boolean;
}

/**
 * O número do cabeçalho das listas do CRM diz o RECORTE que a tela mostra (U-122): "1 Empresa" nas ativas,
 * "3 arquivadas", "0 na Lixeira" e, com busca, "0 de 1 na busca" (o total da aba, quando já se sabe). Antes ele
 * seguia a aba calado e dizia "0 Funis" na Lixeira.
 */
export function contagemDoRecorte(
  estado: EstadoCrm,
  total: number,
  palavras: PalavrasDoRegistro,
  busca?: { readonly termo: string; readonly totalDaAba: number | undefined },
): string {
  // U-064: o número e a concordância são os da contagem pt-BR da casca (só 1 é singular; o zero vai no plural).
  const n = formatarNumero(total);
  if (busca && busca.termo.trim() !== "") {
    return busca.totalDaAba !== undefined ? `${n} de ${formatarNumero(busca.totalDaAba)} na busca` : `${n} na busca`;
  }
  if (estado === "na_lixeira") return `${n} na Lixeira`;
  if (estado === "arquivado") {
    const palavra = palavras.feminino ? concordar(total, "arquivada", "arquivadas") : concordar(total, "arquivado", "arquivados");
    return `${n} ${palavra}`;
  }
  return `${n} ${concordar(total, palavras.um, palavras.varios)}`;
}

/**
 * A frase da Lixeira vazia, UMA para Contatos, Empresas, Funis e Negócios (U-123): cada lista dizia outra coisa,
 * e a das Empresas falava em "Contato admin" para uma Lixeira sem nada. Diz o que a pessoa precisa saber: o que
 * vai para a Lixeira fica lá, nada sai sozinho, e volta por "Restaurar".
 */
export const FRASE_DA_LIXEIRA_DO_CRM = "O que vai para a Lixeira fica aqui até ser restaurado ou excluído de vez: nada sai sozinho.";

/**
 * A célula sem valor das listas do CRM (o e-mail, o domínio, a matriz que não há): vazia à vista e dita ao leitor de
 * tela. Era o travessão, que a regra de texto tira da interface (segunda passada).
 */
export function SemValorNaCelula() {
  return <span className="sr-only">não informado</span>;
}

// ── A recusa: a frase e os links ─────────────────────────────────────────────

function ListaDeLinks({ rotulo, itens }: { readonly rotulo: string; readonly itens: ReactNode }) {
  return (
    <span className="mt-2 block">
      <span className="app-meta block">{rotulo}</span>
      <ul className="mt-1">{itens}</ul>
    </span>
  );
}

function ItemDeLink({ href, nome }: { readonly href: string; readonly nome: string }) {
  return (
    <li>
      <Link href={href} className="underline" style={{ color: "var(--texto)" }}>
        {nome}
      </Link>
    </li>
  );
}

/**
 * O CORPO de uma recusa: a frase literal e, quando ela traz `bloqueios`, uma
 * lista de links por tipo (Empresas, Filiais, Negócios com "e outros N",
 * Conversas e Contatos). Mora no aviso (`MensagemDeRecusa`) e dentro do
 * diálogo de exclusão, que mostra a recusa onde a pessoa decidiu.
 */
export function ConteudoDaRecusa({ erro }: { readonly erro: ErroDeApi | Error }) {
  const bloqueios = erro instanceof ErroDeApi ? erro.bloqueios : undefined;
  const empresas = bloqueios?.empresas ?? [];
  const filiais = bloqueios?.filiais ?? [];
  const negocios = bloqueios?.negocios;
  const conversas = bloqueios?.conversas;
  const contatos = bloqueios?.contatos ?? [];
  const outrosNegocios = negocios ? Math.max(0, negocios.total - negocios.itens.length) : 0;
  const outrasConversas = conversas ? Math.max(0, conversas.total - conversas.itens.length) : 0;

  return (
    <>
      {/* A frase da api sem o código da regra (segunda passada): "(INV-EMP-05)" é de quem escreveu a regra. */}
      <span className="block">{semCodigoDeRegra(erro.message)}</span>
      {empresas.length > 0 ? (
        <ListaDeLinks
          rotulo="Empresas afetadas"
          itens={empresas.map((empresa) => (
            <ItemDeLink key={empresa.id} href={`/crm/empresas/${empresa.id}`} nome={empresa.nome} />
          ))}
        />
      ) : null}
      {filiais.length > 0 ? (
        <ListaDeLinks
          rotulo="Filiais"
          itens={filiais.map((filial) => (
            <ItemDeLink key={filial.id} href={`/crm/empresas/${filial.id}`} nome={filial.nome} />
          ))}
        />
      ) : null}
      {negocios && negocios.itens.length > 0 ? (
        <ListaDeLinks
          rotulo="Negócios afetados"
          itens={
            <>
              {negocios.itens.map((negocio) => (
                <ItemDeLink key={negocio.id} href={`/crm/negocios/${negocio.id}`} nome={negocio.titulo} />
              ))}
              {outrosNegocios > 0 ? <li className="app-meta">e outros {formatarNumero(outrosNegocios)}</li> : null}
            </>
          }
        />
      ) : null}
      {conversas && conversas.itens.length > 0 ? (
        <ListaDeLinks
          rotulo="Conversas"
          itens={
            <>
              {conversas.itens.map((conversa) => (
                <ItemDeLink key={conversa.id} href={`/crm/caixa-de-entrada/${conversa.id}`} nome={conversa.titulo} />
              ))}
              {outrasConversas > 0 ? <li className="app-meta">e outras {formatarNumero(outrasConversas)}</li> : null}
            </>
          }
        />
      ) : null}
      {contatos.length > 0 ? (
        <ListaDeLinks
          rotulo="Contato que já usa este Identificador"
          itens={contatos.map((contato) => (
            <ItemDeLink key={contato.id} href={`/crm/contatos/${contato.id}`} nome={contato.nome} />
          ))}
        />
      ) : null}
    </>
  );
}

/**
 * A recusa da api como `Toast` de erro: a frase literal e os links de
 * `bloqueios` (`ConteudoDaRecusa`). Erro não expira: a pessoa dispensa. `acao`
 * abre espaço para o botão de saída de uma recusa (ex.: "Migrar Negócios").
 */
export function MensagemDeRecusa({
  erro,
  onFechar,
  acao,
}: {
  readonly erro: ErroDeApi | Error | null;
  readonly onFechar: () => void;
  readonly acao?: ReactNode;
}) {
  if (!erro) return null;
  return (
    <Toast tone="error" onDismiss={onFechar} {...(acao ? { acao } : {})}>
      <ConteudoDaRecusa erro={erro} />
    </Toast>
  );
}

/** A recusa (ou o impedimento conferido) DENTRO de um diálogo: a caixa de erro, a frase, os links e a saída. */
export function CaixaDaRecusa({ erro, saida }: { readonly erro: ErroDeApi | Error; readonly saida?: ReactNode }) {
  return (
    <div role="alert" className="app-base rounded-[var(--r-controle)] px-3 py-2" style={{ background: "var(--erro-lavado)", color: "var(--texto)" }}>
      <ConteudoDaRecusa erro={erro} />
      {saida ? <div className="mt-2">{saida}</div> : null}
    </div>
  );
}

// ── O registro: tipo e textos ───────────────────────────────────────────────

export type TipoDeRegistroDoCrm = "contato" | "empresa" | "negocio" | "funil";

/**
 * O que a exclusão permanente apaga, por tipo (escritor-C-14): Negócio e Funil
 * não têm Identificadores nem Endereços. O Funil diz as Etapas por quem chama
 * (`oQueSeApaga`), porque a contagem é do registro.
 */
function oQueSeApagaPorTipo(tipo: TipoDeRegistroDoCrm, rotulo: string): string {
  switch (tipo) {
    case "contato":
      return `${rotulo}, os Identificadores, os Endereços e os vínculos com Empresas serão apagados de vez.`;
    case "empresa":
      return `${rotulo}, os Identificadores, os Endereços e os vínculos com Contatos serão apagados de vez.`;
    case "negocio":
      return `${rotulo} será apagado de vez, com o valor, a Etapa e o encerramento registrados.`;
    case "funil":
      return `${rotulo} e as Etapas dele serão apagados de vez.`;
  }
}

/** "Etapa" e "Etapas" pela contagem, para o texto da exclusão do Funil (o número com o milhar, U-064). */
export function oQueSeApagaDoFunil(rotulo: string, etapas: number): string {
  return etapas === 1 ? `${rotulo} e a Etapa dele serão apagados de vez.` : `${rotulo} e as ${formatarNumero(etapas)} Etapas dele serão apagados de vez.`;
}

// ── A conferência antes do clique (escritor-C-13) ───────────────────────────

/** O que a conferência achou: enquanto lê, `conferindo`; depois, o impedimento (frase + `bloqueios`) ou nada. */
export type ResultadoDaConferencia = { readonly conferindo: true } | { readonly conferindo: false; readonly impedimento: ErroDeApi | null };

/**
 * Uma conferência: desenha um componente sem desenho próprio, montado DENTRO do
 * diálogo só enquanto ele está aberto (nenhuma leitura a mais com o diálogo
 * fechado), que lê o que impede o gesto e responde por `aoConferir` a cada
 * render (o diálogo ignora a resposta igual à anterior). Leitura que falha não
 * trava nada: quem decide, então, é a api.
 */
export type ConferenciaDaExclusao = (aoConferir: (resultado: ResultadoDaConferencia) => void) => ReactNode;

/** Duas respostas iguais (a frase e os bloqueios): a segunda não muda o diálogo, e a conferência pode responder a cada render. */
function mesmoResultado(a: ResultadoDaConferencia, b: ResultadoDaConferencia): boolean {
  if (a.conferindo || b.conferindo) return a.conferindo === b.conferindo;
  if (a.impedimento === null || b.impedimento === null) return a.impedimento === b.impedimento;
  return (
    a.impedimento.message === b.impedimento.message &&
    JSON.stringify(a.impedimento.bloqueios ?? null) === JSON.stringify(b.impedimento.bloqueios ?? null)
  );
}

type ModoDeExclusao = "lixeira" | "permanente";

/**
 * A descrição do diálogo de exclusão (Terceira passada · P3-8, U-235 a): com o gesto travado (o impedimento que a
 * conferência achou ou a recusa 409 da api), ela diz que não dá, em vez de prometer o que a caixa logo abaixo desmente
 * ("Ana vai para a Lixeira. Dá para restaurar depois" sobre "Este Contato não pode ir para a lixeira"). Sem trava, e
 * enquanto confere, a frase de sempre: o que acontece e o que se apaga.
 */
export function descricaoDaExclusao({
  modo,
  tipo,
  rotulo,
  travada,
  avisoDaLixeira,
  oQueSeApaga,
}: {
  readonly modo: ModoDeExclusao;
  readonly tipo: TipoDeRegistroDoCrm;
  readonly rotulo: string;
  readonly travada: boolean;
  readonly avisoDaLixeira?: string | undefined;
  readonly oQueSeApaga?: string | undefined;
}): string {
  if (travada) return modo === "lixeira" ? `Não dá para enviar ${rotulo} para a Lixeira.` : `Não dá para excluir ${rotulo} de vez.`;
  return modo === "lixeira"
    ? `${rotulo} vai para a Lixeira. Dá para restaurar depois, e nada que o referencia é apagado.${avisoDaLixeira ? ` ${avisoDaLixeira}` : ""}`
    : `Isto não pode ser desfeito. ${oQueSeApaga ?? oQueSeApagaPorTipo(tipo, rotulo)}`;
}

/**
 * O diálogo de Excluir (Lixeira) ou de Excluir permanentemente. Montado só
 * quando aberto: cada abertura começa limpa (sem a recusa da anterior). Com
 * `conferir`, o confirmar espera a conferência e trava com o impedimento; o
 * gesto em voo deixa o botão em espera; a recusa fica aqui dentro (409 trava o
 * confirmar com a frase; falha de rede deixa tentar de novo).
 *
 * Terceira passada · P3-8: travado, a descrição diz que não dá (U-235 a); a nota
 * genérica da mesclagem saiu, e a regra virou impedimento da conferência do
 * Contato (U-235 c). A exclusão permanente confirma com o vermelho CHEIO
 * (`irreversivel`), como a da Tarefa na Lixeira (U-264): o mesmo verbo, a mesma
 * consequência, o mesmo botão.
 */
function DialogoDeExclusao({
  modo,
  tipo,
  rotulo,
  avisoDaLixeira,
  oQueSeApaga,
  executar,
  aoConcluir,
  aoFechar,
  conferir,
  saidaDaRecusa,
}: {
  readonly modo: ModoDeExclusao;
  readonly tipo: TipoDeRegistroDoCrm;
  readonly rotulo: string;
  readonly avisoDaLixeira?: string | undefined;
  readonly oQueSeApaga?: string | undefined;
  readonly executar: () => Promise<unknown>;
  readonly aoConcluir: () => void;
  readonly aoFechar: () => void;
  readonly conferir?: ConferenciaDaExclusao | undefined;
  /** A saída de uma recusa (o botão "Migrar Negócios"); `fechar` fecha este diálogo antes de abrir o outro. */
  readonly saidaDaRecusa?: ((erro: ErroDeApi, fechar: () => void) => ReactNode) | undefined;
}) {
  const [conferencia, setConferencia] = useState<ResultadoDaConferencia>(() =>
    conferir ? { conferindo: true } : { conferindo: false, impedimento: null },
  );
  // A conferência responde a cada render; a resposta igual devolve o MESMO estado e o React não redesenha.
  const aoConferir = useCallback((resultado: ResultadoDaConferencia) => {
    setConferencia((atual) => (mesmoResultado(atual, resultado) ? atual : resultado));
  }, []);
  const [enviando, setEnviando] = useState(false);
  const [recusa, setRecusa] = useState<ErroDeApi | null>(null);

  const confirmar = async () => {
    setRecusa(null);
    setEnviando(true);
    try {
      await executar();
      aoConcluir();
    } catch (falha) {
      setRecusa(falha instanceof ErroDeApi ? falha : new ErroDeApi(0, "Não foi possível concluir a ação. Tente de novo."));
      setEnviando(false);
    }
  };

  const impedimento = conferencia.conferindo ? null : conferencia.impedimento;
  const recusaQueTrava = recusa !== null && recusa.status === 409;
  // A recusa da api trava como o impedimento (repetir daria a mesma recusa); falha de rede deixa tentar de novo.
  const motivo = enviando
    ? modo === "lixeira"
      ? "Enviando para a Lixeira…"
      : "Excluindo…"
    : conferencia.conferindo
      ? "Conferindo o que impede a exclusão…"
      : (impedimento?.message ?? (recusaQueTrava ? recusa.message : undefined));

  const descricao = descricaoDaExclusao({
    modo,
    tipo,
    rotulo,
    travada: impedimento !== null || recusaQueTrava,
    avisoDaLixeira,
    oQueSeApaga,
  });

  const corpo = recusa ?? impedimento;
  // A conferência não desenha nada e mora FORA dos filhos do diálogo: qualquer filho, até um que
  // desenha null, faz o `ConfirmDialog` abrir a área do corpo, e sobrava uma faixa vazia de 32 px
  // entre a descrição e os botões quando ela terminava sem impedimento.
  const temCorpo = conferencia.conferindo || corpo !== null;
  return (
    <>
      {conferir ? conferir(aoConferir) : null}
      <ConfirmDialog
        open
        title={modo === "lixeira" ? `Excluir ${rotulo}?` : `Excluir ${rotulo} permanentemente?`}
        description={descricao}
        confirmLabel={modo === "lixeira" ? "Enviar para a Lixeira" : "Excluir permanentemente"}
        destructive
        // P3-8: o que não tem volta confirma com o vermelho cheio (U-264), como a Tarefa na Lixeira do Espaço.
        irreversivel={modo === "permanente"}
        {...(motivo ? { confirmDisabledReason: motivo } : {})}
        confirmCarregando={enviando}
        onConfirm={() => void confirmar()}
        onCancel={aoFechar}
      >
        {temCorpo ? (
          <div className="grid gap-3">
            {conferencia.conferindo ? (
              <p role="status" className="app-meta">
                Conferindo o que impede a exclusão…
              </p>
            ) : null}
            {corpo ? <CaixaDaRecusa erro={corpo} {...(saidaDaRecusa ? { saida: saidaDaRecusa(corpo, aoFechar) } : {})} /> : null}
          </div>
        ) : null}
      </ConfirmDialog>
    </>
  );
}

/**
 * UMA CONFIRMAÇÃO QUE GRAVA E GUARDA A RECUSA DENTRO DELA (WP5): "Remover
 * Identificador" e o que mais confirma um gesto numa linha de ficha. A recusa
 * da api (um 404 do que outra aba já removeu, um 403, a rede) aparece AQUI, com
 * a frase e os links, e não no aviso da tela, que fica atrás do véu e fora do
 * `aria-modal`. Montada só quando aberta: cada abertura começa limpa. Um 409
 * trava o confirmar com a frase (repetir daria a mesma recusa); o resto deixa
 * tentar de novo. Sem recusa, o diálogo não tem corpo (nada de faixa vazia).
 */
export function ConfirmacaoComRecusa({
  titulo,
  descricao,
  rotuloDoConfirmar,
  rotuloEmEspera,
  destrutiva = false,
  falhaPadrao,
  executar,
  aoConcluir,
  aoFechar,
  impedimento,
}: {
  readonly titulo: string;
  readonly descricao: string;
  readonly rotuloDoConfirmar: string;
  /** O motivo do confirmar enquanto grava ("Removendo…"). */
  readonly rotuloEmEspera: string;
  readonly destrutiva?: boolean;
  /** A frase de uma falha que não veio da api. */
  readonly falhaPadrao: string;
  /** A gravação; uma recusa sobe como exceção. */
  readonly executar: () => Promise<unknown>;
  /** Depois do 2xx: o aviso de sucesso e fechar. */
  readonly aoConcluir: () => void;
  readonly aoFechar: () => void;
  /**
   * O que impede ANTES do clique, conferido por quem abre (segunda passada, U-257: o último admin da Empresa visto
   * da ficha do Contato). Trava o confirmar com a frase e mostra o corpo (a frase e a saída). `undefined`: nada impede.
   */
  readonly impedimento?: { readonly frase: string; readonly corpo: ReactNode } | undefined;
}) {
  const [enviando, setEnviando] = useState(false);
  const [recusa, setRecusa] = useState<ErroDeApi | null>(null);

  const confirmar = async () => {
    setRecusa(null);
    setEnviando(true);
    try {
      await executar();
      aoConcluir();
    } catch (falha) {
      setRecusa(falha instanceof ErroDeApi ? falha : new ErroDeApi(0, falhaPadrao));
      setEnviando(false);
    }
  };

  const motivo = enviando ? rotuloEmEspera : recusa && recusa.status === 409 ? recusa.message : impedimento?.frase;
  return (
    <ConfirmDialog
      open
      title={titulo}
      description={descricao}
      confirmLabel={rotuloDoConfirmar}
      destructive={destrutiva}
      {...(motivo ? { confirmDisabledReason: motivo } : {})}
      confirmCarregando={enviando}
      onConfirm={() => void confirmar()}
      onCancel={aoFechar}
    >
      {recusa ? <CaixaDaRecusa erro={recusa} /> : impedimento ? impedimento.corpo : null}
    </ConfirmDialog>
  );
}

// ── O ciclo de vida de UM registro (a ficha) ────────────────────────────────

export interface OpcoesDoCicloDeVida {
  readonly tipo: TipoDeRegistroDoCrm;
  readonly estado: EstadoCrm;
  /** O nome do registro, para os diálogos ("Excluir Ana?"). */
  readonly rotulo: string;
  /** D-14: sem permissão tudo fica desligado com o motivo (nunca some). */
  readonly motivoSemPermissao?: string | undefined;
  /** Arquivar não pede confirmação: é reversível. Sem o gesto, o item não existe. */
  readonly onArquivar?: () => void;
  /** Um impedimento conhecido antes do clique (§10): o item fica desligado com a frase. */
  readonly motivoParaNaoArquivar?: string | undefined;
  readonly onRestaurar: () => void;
  /**
   * Um impedimento de restaurar conhecido antes do clique (§10): a primária fica
   * desligada com a frase (o Negócio aberto cujo Funil não está ativo, ou cuja
   * Empresa está na Lixeira). O Papel vem antes.
   */
  readonly motivoParaNaoRestaurar?: string | undefined;
  /** A chamada da api que manda à Lixeira. Sem ela, "Excluir" não existe. A recusa fica no diálogo. */
  readonly enviarParaLixeira?: () => Promise<unknown>;
  /** Depois do 2xx de `enviarParaLixeira` (o aviso de sucesso). */
  readonly aoEnviarParaLixeira?: () => void;
  readonly motivoParaNaoEnviarParaLixeira?: string | undefined;
  /** A chamada da api que exclui de vez (só na Lixeira). */
  readonly excluirPermanentemente?: () => Promise<unknown>;
  /** Depois do 2xx de `excluirPermanentemente` (voltar à lista, com o aviso). */
  readonly aoExcluirPermanentemente?: () => void;
  readonly motivoParaNaoExcluirPermanentemente?: string | undefined;
  /** Acréscimo à descrição de "Excluir" (ex.: os vínculos da Empresa, D-08). */
  readonly avisoDaLixeira?: string;
  /** O que a exclusão permanente apaga, quando difere do texto do tipo (o Funil e as Etapas dele). */
  readonly oQueSeApaga?: string;
  /** A conferência de "Excluir" e de "Excluir permanentemente" (escritor-C-13). */
  readonly conferirLixeira?: ConferenciaDaExclusao;
  readonly conferirExclusao?: ConferenciaDaExclusao;
  /**
   * A saída de uma recusa, dentro do diálogo ("Migrar Negócios", e na ficha do Contato o "Trocar o admin de {Empresa}",
   * P3-8 U-235 b); `fechar` fecha o diálogo antes de abrir o outro.
   */
  readonly saidaDaRecusa?: (erro: ErroDeApi, fechar: () => void) => ReactNode;
}

export interface CicloDeVida {
  /** "Restaurar", só quando o registro não está ativo: vira a primária do cabeçalho. */
  readonly primaria: AcaoDoCabecalho | undefined;
  /** "Arquivar" (só no `ativo`), para o ⋯, depois dos itens da tela. */
  readonly menu: readonly ItemDeMenu[];
  /** "Excluir" (ou "Excluir permanentemente" na Lixeira): o fim do ⋯, em vermelho. */
  readonly destrutivas: readonly Omit<ItemDeMenu, "destructive">[];
  /** Os diálogos: a tela os desenha FORA do `PageHeader` (Lei 2). */
  readonly dialogos: ReactNode;
}

/**
 * O ciclo de vida de um registro do CRM, para o cabeçalho da ficha (D-06):
 * `ativo` arquiva ou exclui; `arquivado` restaura ou exclui; `na_lixeira`
 * restaura ou exclui de vez. Excluir manda à Lixeira e Arquivar é outro ato,
 * sem confirmação. Sem permissão, tudo desligado com o motivo.
 */
export function useCicloDeVidaDoRegistro(opcoes: OpcoesDoCicloDeVida): CicloDeVida {
  const [confirmando, setConfirmando] = useState<ModoDeExclusao | null>(null);
  const { estado, motivoSemPermissao } = opcoes;
  // U-064: os motivos chegam do domínio e do Papel; a tela os mostra sem o código da regra (o mesmo objeto quando não há).
  const motivoDeRestaurar = limparMotivoDoDominio(motivoSemPermissao ?? opcoes.motivoParaNaoRestaurar);

  const primaria: AcaoDoCabecalho | undefined =
    estado !== "ativo"
      ? {
          rotulo: "Restaurar",
          onClick: opcoes.onRestaurar,
          ...(motivoDeRestaurar !== undefined ? { desligadoPor: motivoDeRestaurar } : {}),
        }
      : undefined;

  const motivoDe = (proprio: string | undefined): { readonly disabledReason?: string } => {
    const motivo = limparMotivoDoDominio(motivoSemPermissao ?? proprio);
    return motivo !== undefined ? { disabledReason: motivo } : {};
  };

  const menu: ItemDeMenu[] = [];
  if (estado === "ativo" && opcoes.onArquivar) {
    const arquivar = opcoes.onArquivar;
    menu.push({ label: "Arquivar", onSelect: arquivar, ...motivoDe(opcoes.motivoParaNaoArquivar) });
  }

  const destrutivas: Omit<ItemDeMenu, "destructive">[] = [];
  if (estado === "na_lixeira" && opcoes.excluirPermanentemente) {
    destrutivas.push({ label: "Excluir permanentemente", onSelect: () => setConfirmando("permanente"), ...motivoDe(opcoes.motivoParaNaoExcluirPermanentemente) });
  }
  if (estado !== "na_lixeira" && opcoes.enviarParaLixeira) {
    destrutivas.push({ label: "Excluir", onSelect: () => setConfirmando("lixeira"), ...motivoDe(opcoes.motivoParaNaoEnviarParaLixeira) });
  }

  const fechar = () => setConfirmando(null);
  const dialogos =
    confirmando === "lixeira" && opcoes.enviarParaLixeira ? (
      <DialogoDeExclusao
        modo="lixeira"
        tipo={opcoes.tipo}
        rotulo={opcoes.rotulo}
        avisoDaLixeira={opcoes.avisoDaLixeira}
        executar={opcoes.enviarParaLixeira}
        aoConcluir={() => {
          fechar();
          opcoes.aoEnviarParaLixeira?.();
        }}
        aoFechar={fechar}
        conferir={opcoes.conferirLixeira}
        saidaDaRecusa={opcoes.saidaDaRecusa}
      />
    ) : confirmando === "permanente" && opcoes.excluirPermanentemente ? (
      <DialogoDeExclusao
        modo="permanente"
        tipo={opcoes.tipo}
        rotulo={opcoes.rotulo}
        oQueSeApaga={opcoes.oQueSeApaga}
        executar={opcoes.excluirPermanentemente}
        aoConcluir={() => {
          fechar();
          opcoes.aoExcluirPermanentemente?.();
        }}
        aoFechar={fechar}
        conferir={opcoes.conferirExclusao}
        saidaDaRecusa={opcoes.saidaDaRecusa}
      />
    ) : null;

  // Terceira passada · P3-3 (r2-crm-2-01): o Arquivar desligado pela mesma frase da destrutiva a guarda só na dica.
  return { primaria, menu: fraseUmaVezNoMenu(menu, destrutivas), destrutivas, dialogos };
}

/**
 * Terceira passada · P3-3 (r2-crm-2-01): o item do ⋯ desligado pela MESMA frase de uma destrutiva (o Funil padrão, o
 * Papel que não deixa) a guarda no `title` e na descrição (`motivoNaDica`), e a frase fica à vista uma vez só, sob a
 * destrutiva, que é o último item. Com frases diferentes, cada item diz a sua. É a regra do Arquivar do gancho, e a
 * ficha a aplica também aos itens que põe antes dele ("Definir como padrão" e "Migrar Negócios" no Funil, "Mesclar
 * com…" no Contato): com o Papel que não deixa nada, eram três cópias da frase no ⋯ do Funil e duas no do Contato.
 */
export function fraseUmaVezNoMenu(
  itens: readonly ItemDeMenu[],
  destrutivas: readonly Omit<ItemDeMenu, "destructive">[],
): ItemDeMenu[] {
  const daDestrutiva = new Set(destrutivas.flatMap((item) => (item.disabledReason !== undefined ? [item.disabledReason] : [])));
  return itens.map((item) =>
    item.disabledReason !== undefined && daDestrutiva.has(item.disabledReason) ? { ...item, motivoNaDica: true } : item,
  );
}

// ── As linhas da Lixeira (a lista) ──────────────────────────────────────────

/**
 * As ações de uma linha da Lixeira: "Restaurar" à vista e o ⋯ "Ações de {nome}"
 * com "Excluir permanentemente" em vermelho (a destrutiva nunca fica à vista
 * numa linha). A linha só pede: o diálogo é da página (`useExclusaoNaLista`).
 *
 * Terceira passada · P3-8 (U-235 d, §10): `motivoParaNaoExcluir` é o impedimento
 * conhecido antes do clique (o Contato que absorveu outro numa mesclagem) e
 * desliga só o "Excluir permanentemente", com a frase; o Restaurar não muda. O
 * Papel vem antes.
 */
export function AcoesDaLinhaDaLixeira({
  rotulo,
  motivoSemPermissao,
  motivoParaNaoExcluir,
  onRestaurar,
  onExcluirPermanentemente,
}: {
  readonly rotulo: string;
  readonly motivoSemPermissao?: string | undefined;
  readonly motivoParaNaoExcluir?: string | undefined;
  readonly onRestaurar: () => void;
  readonly onExcluirPermanentemente: () => void;
}) {
  const desligado = motivoSemPermissao !== undefined ? { disabled: true, disabledReason: motivoSemPermissao } : {};
  const motivoDeExcluir = motivoSemPermissao ?? motivoParaNaoExcluir;
  return (
    <span className="flex items-center justify-end gap-1">
      <Button size="sm" variant="ghost" onClick={onRestaurar} {...desligado}>
        Restaurar
      </Button>
      <ActionMenu
        label={`Ações de ${rotulo}`}
        items={[
          {
            label: "Excluir permanentemente",
            destructive: true,
            onSelect: onExcluirPermanentemente,
            ...(motivoDeExcluir !== undefined ? { disabledReason: motivoDeExcluir } : {}),
          },
        ]}
      />
    </span>
  );
}

/** O registro que a linha pediu para excluir de vez. */
export interface AlvoDaExclusao {
  readonly id: string;
  readonly rotulo: string;
  /** O que se apaga, quando difere do texto do tipo (o Funil e as Etapas dele). */
  readonly oQueSeApaga?: string;
}

/** As linhas vizinhas da que pediu, lidas no pedido: quando o diálogo fecha, a linha (e o ⋯ que o abriu) já não existe. */
interface VizinhasDaLinha {
  readonly seguinte: Element | null;
  readonly anterior: Element | null;
}

function vizinhasDaLinha(origem: Element | null): VizinhasDaLinha {
  const linha = origem?.closest("tr") ?? null;
  return { seguinte: linha?.nextElementSibling ?? null, anterior: linha?.previousElementSibling ?? null };
}

/** O ⋯ de uma linha que continua na tela (ou o primeiro botão dela). */
function gatilhoDaLinha(linha: Element | null): HTMLElement | null {
  if (!linha?.isConnected) return null;
  return linha.querySelector<HTMLElement>('button[aria-haspopup="menu"]') ?? linha.querySelector<HTMLElement>("button, a[href]");
}

/**
 * A exclusão permanente pedida por uma linha da Lixeira, com o diálogo na
 * página (fora da `<tr>` e do `@container` da lista, Lei 2). `conferir` monta a
 * conferência do registro escolhido (escritor-C-13).
 *
 * O FOCO DEPOIS (C7): a linha excluída some com o ⋯ que abriu o diálogo, e o
 * foco devolvido a ele cairia no `<body>`. No sucesso o foco vai ao ⋯ da linha
 * seguinte, ou da anterior; sem vizinha, à aba ativa da lista (a Lixeira). Num
 * efeito depois do fechamento: ele roda depois de o diálogo devolver o foco.
 */
export function useExclusaoNaLista({
  tipo,
  excluir,
  aoExcluir,
  conferir,
}: {
  readonly tipo: TipoDeRegistroDoCrm;
  readonly excluir: (id: string) => Promise<unknown>;
  /** Depois do 2xx (o aviso de sucesso). */
  readonly aoExcluir: (alvo: AlvoDaExclusao) => void;
  /** A conferência do registro escolhido: `(id, aoConferir) => <Conferencia… />`. */
  readonly conferir?: (id: string, aoConferir: (resultado: ResultadoDaConferencia) => void) => ReactNode;
}): { readonly pedir: (alvo: AlvoDaExclusao) => void; readonly dialogo: ReactNode } {
  const [alvo, setAlvo] = useState<AlvoDaExclusao | null>(null);
  const vizinhas = useRef<VizinhasDaLinha | null>(null);
  const focarDepois = useRef(false);

  useEffect(() => {
    if (alvo !== null || !focarDepois.current) return;
    focarDepois.current = false;
    const destino =
      gatilhoDaLinha(vizinhas.current?.seguinte ?? null) ??
      gatilhoDaLinha(vizinhas.current?.anterior ?? null) ??
      document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    vizinhas.current = null;
    destino?.focus();
  }, [alvo]);

  const pedir = (escolhido: AlvoDaExclusao) => {
    // O pedido nasce no ⋯ da linha (o item do menu ou o gatilho têm o foco): as vizinhas ficam guardadas.
    vizinhas.current = vizinhasDaLinha(document.activeElement);
    setAlvo(escolhido);
  };

  const dialogo =
    alvo !== null ? (
      <DialogoDeExclusao
        key={alvo.id}
        modo="permanente"
        tipo={tipo}
        rotulo={alvo.rotulo}
        oQueSeApaga={alvo.oQueSeApaga}
        executar={() => excluir(alvo.id)}
        aoConcluir={() => {
          focarDepois.current = true;
          setAlvo(null);
          aoExcluir(alvo);
        }}
        aoFechar={() => setAlvo(null)}
        {...(conferir ? { conferir: (aoConferir: (resultado: ResultadoDaConferencia) => void) => conferir(alvo.id, aoConferir) } : {})}
      />
    ) : null;
  return { pedir, dialogo };
}
