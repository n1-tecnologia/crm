"use client";

/**
 * UI-SPEC §"5 · Extratos do Marcos" (D4-13) — o único formulário das oito
 * telas: uma Origem, um arquivo por vez, barra de progresso via
 * `XMLHttpRequest.upload.onprogress` (o único lugar da fase em que o acento
 * pinta área). Sobe por `POST /financeiro/extratos/:origem` no `apps/api`,
 * nunca pelo `automation/` direto (D4-01) — a URL usa `NEXT_PUBLIC_API_URL`,
 * o único backend que `apps/web` conhece; o Bearer sai da sessão do
 * navegador (`clienteDoNavegador`), nunca de uma credencial de serviço.
 *
 * Desvio consciente do UI-SPEC (registrado no SUMMARY): o documento sugere
 * "PDF, imagem ou planilha" no texto de ajuda, mas `parseRecebimento`
 * (`financeiro-tria/automation/src/tenants/marcos-paulo/extras/recebimento-webhook.ts`)
 * só despacha CSV/XLSX/XLS/OFX/PDF — imagem cai no ramo "tipo de arquivo nao
 * suportado" e devolve zero registros. O texto de ajuda abaixo lista os
 * formatos reais, para não prometer um que o parser descarta em silêncio.
 *
 * Pente fino de 2026-11-24 (U-172): escolher o arquivo NÃO envia. Ele aparece
 * num cartão com a Origem, o nome e o tamanho, e só "Enviar extrato" sobe; dá
 * para trocar o arquivo antes e cancelar durante o envio. O aviso de sucesso
 * fica, com a Origem e o nome, até a próxima escolha: um extrato importado na
 * conta errada é dado financeiro errado, e a tela não pode esquecer o que mandou.
 *
 * O CANCELAMENTO só vale enquanto o arquivo sobe. A api lê o corpo inteiro e o
 * repassa ao webhook mesmo que o navegador aborte depois (`xhr.abort()` só fecha
 * a conexão), então, chegado o arquivo (`xhr.upload.onload`), "Cancelar envio"
 * dá lugar a "Processando no servidor…", sem opção de cancelar. Cancelar antes de
 * o pedido sair (a sessão ainda sendo lida) não abre o envio. E a conexão que cai
 * depois de o arquivo chegar não vira "cancelado" nem "tente de novo": o extrato
 * pode ter sido importado, e reenviar o duplicaria.
 */

import { type ChangeEvent, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Paperclip } from "lucide-react";
import { clienteDoNavegador } from "@/autenticacao/cliente-navegador";
import { Button, contagem, Field, Icone, Select } from "@/features/shell/ui";

const ORIGENS = [
  { value: "nubank", label: "Nubank" },
  { value: "itau_unibanco", label: "Itaú Unibanco" },
  { value: "btg_pactual", label: "BTG Pactual" },
  { value: "btg_cartao", label: "BTG Cartão" },
  { value: "nubank_violeta", label: "Nubank Violeta" },
  { value: "personallite_black", label: "PersonalLite Black" },
  { value: "azul_infinity", label: "Azul Infinity" },
] as const;

const COPY_AJUDA_FORMATO = "PDF, CSV, XLSX/XLS ou OFX do extrato.";
const COPY_DESABILITADO = "Escolha a Origem antes de anexar o extrato.";
const COPY_OCUPADO = "Espere o envio terminar ou cancele.";
const COPY_PROCESSANDO = "O arquivo já chegou: espere o servidor terminar.";

/** "processando": o arquivo chegou à api e a resposta ainda não; já não se cancela. "incerto": a conexão caiu depois de o arquivo chegar. */
type EstadoDeEnvio = "aguardando" | "escolhido" | "enviando" | "processando" | "falhou" | "incerto";

type Desfecho =
  | { readonly tipo: "enviado" }
  | { readonly tipo: "cancelado" }
  | { readonly tipo: "falhou"; readonly motivo: string }
  | { readonly tipo: "incerto" };

const rotuloDaOrigem = (valor: string): string => ORIGENS.find((o) => o.value === valor)?.label ?? valor;

/** "820 KB", "2,4 MB": o tamanho para conferir que é o arquivo certo. Abaixo de 1 KB, "1 byte", "512 bytes" (U-064). */
function tamanhoLegivel(bytes: number): string {
  if (bytes < 1024) return contagem(bytes, "byte", "bytes");
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024).toLocaleString("pt-BR")} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

/** O `error` do corpo da api (as frases dela são em pt-BR); `undefined` se o corpo não é o dela. */
function erroDaApi(corpo: string): string | undefined {
  try {
    const lido = JSON.parse(corpo) as { readonly error?: unknown };
    return typeof lido.error === "string" && lido.error.trim() !== "" ? lido.error : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Por que a api recusou o extrato, em palavras de quem envia. 400 e 403 trazem a
 * frase da própria api ("Arquivo vazio.", "Sem acesso ao Financeiro."); o resto
 * tem a sua aqui, porque o corpo de 413 e 415 vem do servidor HTTP, em inglês, e
 * o de 502 fala em "backend".
 */
export function motivoDaRecusa(status: number, corpo: string): string {
  const daApi = erroDaApi(corpo);
  if ((status === 400 || status === 403) && daApi) return daApi;
  if (status === 401) return "Sua sessão expirou: entre de novo para enviar o extrato.";
  if (status === 413) return "O arquivo passa de 25 MB, o limite do envio.";
  if (status === 415) return "Este tipo de arquivo não é aceito: envie um .pdf, .csv, .xlsx, .xls ou .ofx.";
  if (status === 503) return "O envio de extratos não está configurado neste ambiente: avise o time técnico.";
  if (status === 502 || status === 504) {
    return "O serviço do Financeiro não respondeu ao receber o extrato. Confira na conciliação se ele entrou antes de enviar de novo.";
  }
  return `O servidor recusou o extrato (código ${status}). Tente de novo; se continuar, avise o time técnico.`;
}

/**
 * Sobe os bytes DIRETO ao `apps/api` — não a um Storage externo (ao
 * contrário de `UploadDeArquivos`, o upload público). `XMLHttpRequest`, não
 * `fetch`, porque só o primeiro expõe `upload.onprogress`, o fim da subida
 * (`upload.onload`) e o `abort`, que é o "Cancelar envio".
 *
 * `cancelar` só aborta enquanto o arquivo sobe e devolve se abortou: depois que
 * ele chegou, abortar não desfaz nada do lado da api.
 */
function enviarExtrato(
  origem: string,
  arquivo: File,
  token: string,
  aoProgredir: (percentual: number) => void,
  aoChegar: () => void,
): { readonly resultado: Promise<Desfecho>; readonly cancelar: () => boolean } {
  const xhr = new XMLHttpRequest();
  let chegou = false;
  const resultado = new Promise<Desfecho>((resolve) => {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "";
    xhr.open("POST", `${apiUrl}/financeiro/extratos/${origem}`, true);
    xhr.setRequestHeader("authorization", `Bearer ${token}`);
    xhr.setRequestHeader("content-type", arquivo.type || "application/octet-stream");
    xhr.setRequestHeader("x-file-name", arquivo.name);
    xhr.upload.onprogress = (evento) => {
      if (evento.lengthComputable) aoProgredir(Math.round((evento.loaded / evento.total) * 100));
    };
    xhr.upload.onload = () => {
      chegou = true;
      aoProgredir(100);
      aoChegar();
    };
    xhr.onload = () =>
      resolve(xhr.status >= 200 && xhr.status < 300 ? { tipo: "enviado" } : { tipo: "falhou", motivo: motivoDaRecusa(xhr.status, xhr.responseText ?? "") });
    // Sem resposta: antes de o arquivo chegar, nada foi recebido; depois, o servidor pode ter importado.
    xhr.onerror = () =>
      resolve(chegou ? { tipo: "incerto" } : { tipo: "falhou", motivo: "A conexão caiu antes de o arquivo chegar ao servidor. Confira a internet e tente de novo." });
    xhr.onabort = () => resolve(chegou ? { tipo: "incerto" } : { tipo: "cancelado" });
    xhr.send(arquivo);
  });
  return {
    resultado,
    cancelar: () => {
      if (chegou) return false;
      xhr.abort();
      return true;
    },
  };
}

export function FormularioDeExtrato() {
  const inputRef = useRef<HTMLInputElement>(null);
  /** A caixa do seletor de Origem: o foco volta para ele depois de escolher com o mouse (U-210). */
  const caixaDaOrigem = useRef<HTMLDivElement>(null);
  /** O envio em curso: "Cancelar envio" o interrompe enquanto o arquivo sobe. */
  const emCurso = useRef<{ cancelar: () => boolean } | null>(null);
  /** "Cancelar envio" clicado antes de o pedido sair (a sessão ainda sendo lida): o envio nem abre. */
  const cancelamentoPedido = useRef(false);
  const [origem, setOrigem] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [estado, setEstado] = useState<EstadoDeEnvio>("aguardando");
  const [progresso, setProgresso] = useState(0);
  const [cancelado, setCancelado] = useState(false);
  /** A frase da última falha: a da api, a da sessão, a da conexão. */
  const [motivoDaFalha, setMotivoDaFalha] = useState<string | null>(null);
  /** O último extrato que subiu: fica dito na tela até a próxima escolha. */
  const [ultimoEnviado, setUltimoEnviado] = useState<{ readonly nome: string; readonly origem: string } | null>(null);

  const escolherOrigem = (valor: string) => {
    setOrigem(valor);
    caixaDaOrigem.current?.querySelector<HTMLElement>('[role="combobox"]')?.focus();
  };

  async function enviar(): Promise<void> {
    if (!arquivo || !origem) return;
    cancelamentoPedido.current = false;
    setEstado("enviando");
    setProgresso(0);
    setCancelado(false);
    setMotivoDaFalha(null);

    const supabase = clienteDoNavegador();
    const { data } = await supabase.auth.getSession();
    if (cancelamentoPedido.current) {
      // Cancelado enquanto a sessão era lida: o pedido não sai.
      setCancelado(true);
      setEstado("escolhido");
      return;
    }
    const token = data.session?.access_token;
    if (!token) {
      setMotivoDaFalha("Sua sessão expirou: entre de novo para enviar o extrato.");
      setEstado("falhou");
      return;
    }

    const envio = enviarExtrato(origem, arquivo, token, setProgresso, () => setEstado("processando"));
    emCurso.current = envio;
    const desfecho = await envio.resultado;
    emCurso.current = null;
    if (desfecho.tipo === "enviado") {
      setUltimoEnviado({ nome: arquivo.name, origem: rotuloDaOrigem(origem) });
      // Pronto para o próximo: sem arquivo e sem Origem, que se escolhe de novo, de propósito.
      setArquivo(null);
      setOrigem("");
      setEstado("aguardando");
      setProgresso(0);
    } else if (desfecho.tipo === "cancelado") {
      setCancelado(true);
      setEstado("escolhido");
      setProgresso(0);
    } else if (desfecho.tipo === "incerto") {
      setEstado("incerto");
    } else {
      setMotivoDaFalha(desfecho.motivo);
      setEstado("falhou");
    }
  }

  function cancelarEnvio(): void {
    cancelamentoPedido.current = true;
    emCurso.current?.cancelar();
  }

  function aoEscolherArquivo(event: ChangeEvent<HTMLInputElement>): void {
    const escolhido = event.target.files?.[0];
    event.target.value = "";
    if (!escolhido) return;
    setArquivo(escolhido);
    setEstado("escolhido");
    setCancelado(false);
    setMotivoDaFalha(null);
    setUltimoEnviado(null);
  }

  const ocupado = estado === "enviando" || estado === "processando";
  const motivoOcupado = estado === "processando" ? COPY_PROCESSANDO : COPY_OCUPADO;

  return (
    <div className="grid max-w-xl gap-4">
      <Field label="Origem">
        {(id) => (
          <div ref={caixaDaOrigem}>
            <Select
              id={id}
              value={origem}
              onChange={escolherOrigem}
              options={ORIGENS}
              placeholder="Escolher a Origem"
              disabled={ocupado}
              disabledReason={motivoOcupado}
            />
          </div>
        )}
      </Field>

      <div
        className="flex flex-wrap items-center gap-3 rounded-[var(--r-controle)] p-3"
        style={{ border: "1px dashed var(--linha)" }}
      >
        <Icone de={Paperclip} tamanho="md" style={{ color: "var(--texto-3)" }} />
        {/* Escondido e fora da ordem de Tab (U-178): só o botão abre o seletor de arquivos. */}
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.csv,.xlsx,.xls,.ofx"
          disabled={!origem || ocupado}
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          onChange={aoEscolherArquivo}
        />
        <Button
          variant="secondary"
          onClick={() => inputRef.current?.click()}
          disabled={!origem || ocupado}
          disabledReason={ocupado ? motivoOcupado : COPY_DESABILITADO}
        >
          {arquivo ? "Trocar arquivo" : "Adicionar arquivo"}
        </Button>
        <p className="app-meta" style={{ color: "var(--texto-3)" }}>
          {COPY_AJUDA_FORMATO}
          {origem ? "" : " Escolha a Origem antes de anexar."}
        </p>
      </div>

      {arquivo ? (
        <div className="grid gap-2 rounded-[var(--r-controle)] p-3" style={{ border: "1px solid var(--linha)" }}>
          {/* Antes de subir, a conferência: para onde vai e o que vai (U-172). */}
          <dl className="grid gap-1 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-x-3">
            <dt className="app-meta">Origem</dt>
            <dd className="app-base" style={{ color: origem ? "var(--texto)" : "var(--aviso)" }}>
              {origem ? rotuloDaOrigem(origem) : "Escolha a Origem"}
            </dd>
            <dt className="app-meta">Arquivo</dt>
            <dd className="app-base min-w-0 [overflow-wrap:anywhere]" style={{ color: "var(--texto)" }}>
              {arquivo.name} <span className="app-meta app-numero">· {tamanhoLegivel(arquivo.size)}</span>
            </dd>
          </dl>

          {ocupado ? (
            <div className="grid gap-1">
              <div
                role="progressbar"
                aria-valuenow={progresso}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Progresso de envio de ${arquivo.name}`}
                className="h-2 w-full overflow-hidden rounded-full"
                style={{ background: "var(--superficie-2)" }}
              >
                <div style={{ width: `${progresso}%`, height: "100%", background: "var(--acento)" }} />
              </div>
              {estado === "processando" ? (
                // O arquivo chegou: abortar agora não desfaz a importação, então não há o que cancelar.
                <span role="status" className="app-meta">
                  Processando no servidor…
                </span>
              ) : (
                <span className="flex flex-wrap items-center gap-3">
                  <span className="app-meta app-numero">{`Enviando ${progresso}%`}</span>
                  <Button variant="ghost" size="sm" onClick={cancelarEnvio}>
                    Cancelar envio
                  </Button>
                </span>
              )}
            </div>
          ) : estado === "incerto" ? (
            <span className="flex flex-wrap items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setArquivo(null);
                  setEstado("aguardando");
                }}
              >
                Tirar o arquivo
              </Button>
            </span>
          ) : (
            <span className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="sm"
                onClick={() => void enviar()}
                disabled={!origem}
                disabledReason={COPY_DESABILITADO}
              >
                {estado === "falhou" ? "Tentar de novo" : "Enviar extrato"}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setArquivo(null);
                  setEstado("aguardando");
                  setCancelado(false);
                  setMotivoDaFalha(null);
                }}
              >
                Tirar o arquivo
              </Button>
            </span>
          )}

          {estado === "falhou" ? (
            <span role="alert" className="app-meta" style={{ color: "var(--erro)" }}>
              {`Não foi possível enviar este extrato. ${motivoDaFalha ?? ""}`.trim()}
            </span>
          ) : null}
          {estado === "incerto" ? (
            <p role="alert" className="app-sm flex items-start gap-1.5 rounded-[var(--r-controle)] px-2 py-1" style={{ background: "var(--aviso-lavado)", color: "var(--aviso)" }}>
              <Icone de={AlertTriangle} tamanho="xs" className="mt-0.5 shrink-0" />
              <span>
                A conexão caiu depois que o arquivo chegou ao servidor, e o resultado é incerto: o extrato pode ter sido importado.
                Confira na conciliação antes de enviar de novo; reenviar pode importar o mesmo extrato duas vezes.
              </span>
            </p>
          ) : null}
          {cancelado && !ocupado ? (
            <span role="status" className="app-meta">
              Envio cancelado. O arquivo continua escolhido.
            </span>
          ) : null}
        </div>
      ) : null}

      {ultimoEnviado ? (
        <p role="status" className="app-base flex items-center gap-1.5" style={{ color: "var(--sucesso)" }}>
          <Icone de={CheckCircle2} tamanho="xs" />
          Extrato enviado: {ultimoEnviado.nome}, em {ultimoEnviado.origem}.
        </p>
      ) : null}
    </div>
  );
}
