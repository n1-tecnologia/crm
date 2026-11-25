"use client";

/**
 * O formulário de Contato (D-04, D-11): o diálogo de criação completo e o
 * corpo reutilizável que a ficha usa para editar.
 *
 * `FormularioDeContato` é o CORPO — campos controlados, sem botão de envio. A
 * criação (`DialogoNovoContato`) e a edição (na ficha) o embrulham num
 * `ConfirmDialog` cada uma; a edição liga `comIdentificadores={false}` porque
 * Identificador tem sub-recurso próprio na ficha.
 *
 * A pré-validação é a do domínio (`validarContato`,
 * `validarIdentificadorDeContato`), a mesma que o endpoint aplica: o erro cai
 * no `Field` do campo antes de qualquer ida ao servidor. O que vai para a api
 * é o que a pessoa digitou — quem normaliza (e-mail em minúsculas, telefone
 * com +55…) é o servidor, a autoridade (RN-CON-11 depende do valor canônico).
 */

import { useState } from "react";
import {
  validarContato,
  validarIdentificadorDeContato,
  type ContatoDetalhado,
  type EdicaoDeContato,
  type NovoContato,
  type NovoIdentificadorDeContato,
  type TipoIdentificadorContato,
} from "@n1/dominio/crm/contatos";
import { ErroDeApi } from "@/dados/crm/cliente-crm";
import { criarContato } from "@/dados/crm/contatos";
import { useData } from "@/dados/store";
import { MensagemDeRecusa } from "@/features/crm/ciclo-de-vida";
import { dataDigitadaParaCivil, diaCivilExiste, MENSAGEM_DA_DATA } from "@/features/crm/data-digitada";
import { useDescarteConfirmado } from "@/features/crm/descarte-confirmado";
import { opcoesDeFuso, opcoesDeIdioma } from "@/features/crm/idiomas-e-fusos";
import { SeletorDeProprietario } from "@/features/crm/seletor-de-proprietario";
import { ConfirmDialog, Field, Select, TextArea, TextInput, limparTextoDoDominio } from "@/features/shell/ui";

/** Um item do Catálogo como a tela o lê: a Qualificação é um item `qualificacao` (OQ7). */
interface ItemDoCatalogo {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly lifecycle?: string;
}

/**
 * O nome de uma Qualificação: a Caixa de Entrada grava o id do item do Catálogo
 * (`coluna-do-contato.tsx`), e um Contato antigo pode ter texto livre. O id
 * vira o nome; o texto livre aparece como está.
 */
export function nomeDaQualificacao(catalogo: readonly ItemDoCatalogo[], valor: string): string {
  return catalogo.find((item) => item.kind === "qualificacao" && item.id === valor)?.name ?? valor;
}

export interface ValoresDoContato {
  readonly nome: string;
  readonly sobrenome: string;
  readonly email: string;
  readonly telefone: string;
  readonly whatsapp: string;
  readonly instagram: string;
  /** Como se digita (DD/MM/AAAA), o mesmo campo da data do Novo Negócio (U-111); vai à api como `AAAA-MM-DD`. */
  readonly dataNascimento: string;
  /** O código BCP 47 escolhido na lista (`pt-BR`), ou o texto livre que já estava gravado. */
  readonly idioma: string;
  /** O identificador IANA escolhido na lista (`America/Sao_Paulo`), ou o texto livre que já estava gravado. */
  readonly fusoHorario: string;
  readonly descricao: string;
  readonly origem: string;
  readonly qualificacao: string;
  /** O id do Membro, ou `""` = quem cria (D-11). */
  readonly proprietarioId: string;
}

export const VALORES_VAZIOS: ValoresDoContato = {
  nome: "",
  sobrenome: "",
  email: "",
  telefone: "",
  whatsapp: "",
  instagram: "",
  dataNascimento: "",
  idioma: "",
  fusoHorario: "",
  descricao: "",
  origem: "",
  qualificacao: "",
  proprietarioId: "",
};

export type ErrosDoContato = Partial<Record<keyof ValoresDoContato, string>>;

/** O Nome e os Identificadores: a regra de INV-CON-01 ("Nome ou um Identificador") é dos dois. */
const NOME_OU_IDENTIFICADOR: readonly (keyof ValoresDoContato)[] = ["nome", "email", "telefone", "whatsapp", "instagram"];

/**
 * Os erros depois de uma mudança (escritor-C-02): sai SÓ o do campo que mudou;
 * o outro campo inválido continua marcado até o próximo envio. O erro do Nome é
 * o de INV-CON-01 e sai quando o Nome OU um Identificador muda (um dos dois
 * basta). Sem nada a tirar, devolve o mesmo objeto.
 */
export function errosSemOQueMudou(erros: ErrosDoContato, antes: ValoresDoContato, depois: ValoresDoContato): ErrosDoContato {
  const mudou = (chave: keyof ValoresDoContato) => antes[chave] !== depois[chave];
  const proximos: ErrosDoContato = {};
  let tirou = false;
  for (const chave of Object.keys(erros) as (keyof ValoresDoContato)[]) {
    const resolvido = chave === "nome" ? NOME_OU_IDENTIFICADOR.some(mudou) : mudou(chave);
    if (resolvido) tirou = true;
    else proximos[chave] = erros[chave];
  }
  return tirou ? proximos : erros;
}

const IDENTIFICADORES: ReadonlyArray<{ readonly campo: "email" | "telefone" | "whatsapp" | "instagram"; readonly tipo: TipoIdentificadorContato }> = [
  { campo: "email", tipo: "email" },
  { campo: "telefone", tipo: "telefone" },
  { campo: "whatsapp", tipo: "whatsapp" },
  { campo: "instagram", tipo: "instagram" },
];

export type ResultadoDoFormulario<T> =
  | { readonly ok: true; readonly corpo: T }
  | { readonly ok: false; readonly erros: ErrosDoContato };

const aparado = (texto: string): string => texto.trim();

/**
 * A Data de nascimento digitada (DD/MM/AAAA) → o dia civil da api. `""` é "sem data"; `undefined` é o que não
 * vale como data (o formato, ou um dia que não existe, como 31/02), e o campo mostra `MENSAGEM_DA_DATA`.
 */
function dataDeNascimento(texto: string): string | undefined {
  if (aparado(texto) === "") return "";
  const civil = dataDigitadaParaCivil(texto);
  return civil !== undefined && diaCivilExiste(civil) ? civil : undefined;
}

/** O corpo de `POST /contatos`: campos vazios ficam de fora; cada Identificador preenchido vira um item. */
export function montarNovoContato(valores: ValoresDoContato): ResultadoDoFormulario<NovoContato> {
  const erros: Record<string, string> = {};
  const identificadores: NovoIdentificadorDeContato[] = [];
  for (const { campo, tipo } of IDENTIFICADORES) {
    const digitado = aparado(valores[campo]);
    if (digitado === "") continue;
    const validacao = validarIdentificadorDeContato({ tipo, valor: digitado });
    if (!validacao.ok) erros[campo] = limparTextoDoDominio(validacao.error);
    else identificadores.push({ tipo, valor: digitado });
  }
  const nascimento = dataDeNascimento(valores.dataNascimento);
  if (nascimento === undefined) erros.dataNascimento = MENSAGEM_DA_DATA;
  if (Object.keys(erros).length > 0) return { ok: false, erros };

  // A mesma regra do endpoint (INV-CON-01), sem ida ao servidor.
  const contato = validarContato({ nome: valores.nome, identificadores });
  if (!contato.ok) return { ok: false, erros: { nome: limparTextoDoDominio(contato.error) } };

  const texto = (chave: keyof ValoresDoContato) => (aparado(valores[chave]) !== "" ? { [chave]: aparado(valores[chave]) } : {});
  const corpo: NovoContato = {
    ...texto("nome"),
    ...texto("sobrenome"),
    ...(nascimento ? { dataNascimento: nascimento } : {}),
    ...texto("idioma"),
    ...texto("fusoHorario"),
    ...texto("descricao"),
    ...texto("origem"),
    ...texto("qualificacao"),
    ...(valores.proprietarioId !== "" ? { proprietarioId: valores.proprietarioId } : {}),
    ...(identificadores.length > 0 ? { identificadores } : {}),
  };
  return { ok: true, corpo };
}

/**
 * O corpo de `PATCH /contatos/:id`: todos os campos de dados, e texto vazio
 * LIMPA a coluna (contrato do 07-03). `identificadoresExistentes` entra na
 * regra de INV-CON-01: tirar o Nome de quem não tem Identificador é recusado.
 */
export function montarEdicaoDeContato(
  valores: ValoresDoContato,
  identificadoresExistentes: number,
): ResultadoDoFormulario<EdicaoDeContato> {
  const nascimento = dataDeNascimento(valores.dataNascimento);
  const contato = validarContato({ nome: valores.nome, identificadores: Array.from({ length: identificadoresExistentes }) });
  if (nascimento === undefined || !contato.ok) {
    return {
      ok: false,
      erros: { ...(contato.ok ? {} : { nome: limparTextoDoDominio(contato.error) }), ...(nascimento === undefined ? { dataNascimento: MENSAGEM_DA_DATA } : {}) },
    };
  }
  return {
    ok: true,
    corpo: {
      nome: aparado(valores.nome),
      sobrenome: aparado(valores.sobrenome),
      dataNascimento: nascimento,
      idioma: aparado(valores.idioma),
      fusoHorario: aparado(valores.fusoHorario),
      descricao: aparado(valores.descricao),
      origem: aparado(valores.origem),
      qualificacao: aparado(valores.qualificacao),
      ...(valores.proprietarioId !== "" ? { proprietarioId: valores.proprietarioId } : {}),
    },
  };
}

/** Os campos de texto que `montarEdicaoDeContato` grava aparados. */
const TEXTOS_DA_EDICAO = ["nome", "sobrenome", "idioma", "fusoHorario", "descricao", "origem", "qualificacao"] as const;

/**
 * Fechamento · Frente B (U-124, revisão): o Editar Contato mudou alguma coisa? A régua é a do PATCH: os campos que
 * `montarEdicaoDeContato` manda, aparados como ele os grava, a data pelo dia civil e o Proprietário. Um espaço a mais no
 * fim não é mudança; a data que não vale como data é (o Salvar liga e mostra o erro). É a mesma conta do Salvar desligado
 * ("Nada para salvar.") e da pergunta antes de descartar, como no Editar Empresa.
 */
export function edicaoDeContatoMudou(inicial: ValoresDoContato, atual: ValoresDoContato): boolean {
  if (TEXTOS_DA_EDICAO.some((campo) => aparado(inicial[campo]) !== aparado(atual[campo]))) return true;
  if (inicial.proprietarioId !== atual.proprietarioId) return true;
  return dataDeNascimento(inicial.dataNascimento) !== dataDeNascimento(atual.dataNascimento);
}

function CampoDeTexto({
  rotulo,
  campo,
  valores,
  erros,
  onChange,
  tipo,
}: {
  readonly rotulo: string;
  readonly campo: keyof ValoresDoContato;
  readonly valores: ValoresDoContato;
  readonly erros: ErrosDoContato;
  readonly onChange: (proximo: ValoresDoContato) => void;
  readonly tipo?: "email";
}) {
  const erro = erros[campo];
  return (
    <Field label={rotulo} {...(erro ? { error: erro } : {})}>
      {(id) => (
        <TextInput
          id={id}
          value={valores[campo]}
          onChange={(texto) => onChange({ ...valores, [campo]: texto })}
          invalid={erro !== undefined}
          {...(tipo ? { type: tipo } : {})}
        />
      )}
    </Field>
  );
}

/** O corpo do formulário: campos na ordem do contrato (UI-SPEC §2), duas colunas a partir de `sm`. */
export function FormularioDeContato({
  valores,
  onChange,
  erros = {},
  comIdentificadores,
}: {
  readonly valores: ValoresDoContato;
  readonly onChange: (proximo: ValoresDoContato) => void;
  readonly erros?: ErrosDoContato;
  /** Na criação os Identificadores nascem junto; na edição eles têm seção própria. */
  readonly comIdentificadores: boolean;
}) {
  const catalogo = useData((data) => data.catalog);
  const campo = (rotulo: string, chave: keyof ValoresDoContato, tipo?: "email") => (
    <CampoDeTexto rotulo={rotulo} campo={chave} valores={valores} erros={erros} onChange={onChange} {...(tipo ? { tipo } : {})} />
  );
  // A Qualificação é um item do Catálogo, como no painel da Conversa (crm-40), e não texto livre. Um valor
  // que não está entre os itens ativos (o texto livre de antes, um item arquivado) continua escolhido.
  const qualificacoes = catalogo.filter((item) => item.kind === "qualificacao" && item.lifecycle === "ativo");
  const atual = valores.qualificacao.trim();
  const opcoesDeQualificacao = [
    { value: "", label: "Sem Qualificação" },
    ...qualificacoes.map((item) => ({ value: item.id, label: item.name })),
    ...(atual !== "" && !qualificacoes.some((item) => item.id === atual) ? [{ value: atual, label: nomeDaQualificacao(catalogo, atual) }] : []),
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {campo("Nome", "nome")}
      {campo("Sobrenome", "sobrenome")}
      {comIdentificadores ? (
        <>
          {campo("E-mail", "email", "email")}
          {campo("Telefone", "telefone")}
          {campo("WhatsApp", "whatsapp")}
          {campo("Instagram", "instagram")}
        </>
      ) : null}
      {/* U-111: a data como se digita no Brasil, o mesmo campo da data do Novo Negócio (era o `type="date"` nativo). */}
      <Field label="Data de nascimento" {...(erros.dataNascimento ? { error: erros.dataNascimento } : {})}>
        {(id) => (
          <TextInput
            id={id}
            value={valores.dataNascimento}
            onChange={(dataNascimento) => onChange({ ...valores, dataNascimento })}
            invalid={erros.dataNascimento !== undefined}
            placeholder="DD/MM/AAAA"
          />
        )}
      </Field>
      {/* U-111: Idioma e Fuso são escolhas (o texto livre dava cinco grafias para o mesmo idioma); o gravado antes fica.
          O Idioma tem os comuns e, depois, todos os ISO 639-1 pelo nome em português, com busca (como o Fuso). */}
      <Field label="Idioma">
        {(id) => (
          <Select id={id} searchable value={valores.idioma.trim()} options={opcoesDeIdioma(valores.idioma)} onChange={(idioma) => onChange({ ...valores, idioma })} />
        )}
      </Field>
      <Field label="Fuso horário">
        {(id) => (
          <Select
            id={id}
            searchable
            value={valores.fusoHorario.trim()}
            options={opcoesDeFuso(valores.fusoHorario)}
            onChange={(fusoHorario) => onChange({ ...valores, fusoHorario })}
          />
        )}
      </Field>
      {campo("Origem", "origem")}
      <Field label="Qualificação">
        {(id) => (
          <Select
            id={id}
            value={atual}
            options={opcoesDeQualificacao}
            onChange={(qualificacao) => onChange({ ...valores, qualificacao })}
          />
        )}
      </Field>
      <Field label="Proprietário">
        {(id) => (
          <SeletorDeProprietario
            id={id}
            valor={valores.proprietarioId}
            onChange={(proprietarioId) => onChange({ ...valores, proprietarioId })}
            rotuloVazio={comIdentificadores ? undefined : null}
          />
        )}
      </Field>
      <div className="sm:col-span-2">
        <Field label="Descrição">
          {(id) => <TextArea id={id} value={valores.descricao} onChange={(descricao) => onChange({ ...valores, descricao })} />}
        </Field>
      </div>
    </div>
  );
}

/** Uma falha qualquer vira `ErroDeApi` para a `MensagemDeRecusa` mostrar a frase certa. */
export function comoErroDeApi(falha: unknown, padrao: string): ErroDeApi {
  return falha instanceof ErroDeApi ? falha : new ErroDeApi(0, padrao);
}

/**
 * O diálogo "Novo Contato" (CTA "Criar Contato"). Em erro, o diálogo fica
 * aberto com os campos preservados; a recusa da api (409 com bloqueios, 403…)
 * aparece por `MensagemDeRecusa` logo abaixo do cabeçalho.
 */
export function DialogoNovoContato({
  open,
  onClose,
  onCriado,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onCriado: (detalhado: ContatoDetalhado) => void;
}) {
  const [valores, setValores] = useState<ValoresDoContato>(VALORES_VAZIOS);
  const [erros, setErros] = useState<ErrosDoContato>({});
  const [recusa, setRecusa] = useState<ErroDeApi | null>(null);
  const [enviando, setEnviando] = useState(false);

  const limpar = () => {
    setValores(VALORES_VAZIOS);
    setErros({});
    setRecusa(null);
  };

  const cancelar = () => {
    limpar();
    onClose();
  };

  // U-088: com algo digitado, o Esc, o X, o clique fora e o Cancelar perguntam antes de descartar.
  const descarte = useDescarteConfirmado({
    ativo: open,
    sujo: JSON.stringify(valores) !== JSON.stringify(VALORES_VAZIOS),
    fechar: cancelar,
    oQueSePerde: "O Contato ainda não foi criado: o que você preencheu se perde ao fechar.",
  });

  const enviar = async () => {
    const montado = montarNovoContato(valores);
    if (!montado.ok) {
      setErros(montado.erros);
      return;
    }
    setErros({});
    setRecusa(null);
    setEnviando(true);
    try {
      const detalhado = await criarContato(montado.corpo);
      limpar();
      onCriado(detalhado);
    } catch (falha) {
      // Diálogo aberto, campos preenchidos: a pessoa corrige e tenta de novo.
      setRecusa(comoErroDeApi(falha, "Não foi possível criar o Contato. Tente de novo."));
    } finally {
      setEnviando(false);
    }
  };

  // INV-CON-01 antes do clique (crm-40, PADRÕES §10): sem Nome e sem nenhum Identificador o
  // "Criar Contato" fica desligado com a frase do domínio, a mesma que a api daria.
  const vazio = (["nome", "email", "telefone", "whatsapp", "instagram"] as const).every((chave) => aparado(valores[chave]) === "");
  const semNomeNemIdentificador = validarContato({ nome: "", identificadores: [] });
  const motivo = enviando
    ? "Gravando o Contato…"
    : vazio && !semNomeNemIdentificador.ok
      ? limparTextoDoDominio(semNomeNemIdentificador.error)
      : undefined;

  return (
    <>
      <ConfirmDialog
        modo="formulario"
        open={open}
        wide
        title="Novo Contato"
        description="Informe o Nome ou ao menos um Identificador: um dos dois basta."
        confirmLabel="Criar Contato"
        {...(motivo ? { confirmDisabledReason: motivo } : {})}
        onConfirm={() => void enviar()}
        onCancel={descarte.pedirParaFechar}
      >
        <MensagemDeRecusa erro={recusa} onFechar={() => setRecusa(null)} />
        <FormularioDeContato
          valores={valores}
          onChange={(proximo) => {
            // O erro do campo que mudou some (escritor-C-02); o de outro campo inválido continua até o próximo envio.
            setErros(errosSemOQueMudou(erros, valores, proximo));
            setValores(proximo);
          }}
          erros={erros}
          comIdentificadores
        />
      </ConfirmDialog>
      {/* A pergunta é irmã do diálogo, depois dele (nunca dentro: Lei 2), e é o último aria-modal: o Esc é dela. */}
      {descarte.dialogo}
    </>
  );
}
