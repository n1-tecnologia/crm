"use client";

/**
 * A confirmação pública do Formulário (Plan 02-23, `02-UI-SPEC.md` §
 * "Confirmação pública") — D-05: só sucesso de persistência + o número
 * legível. Nada de nome da Tarefa, link de rastreio externo, situação
 * interna do processo, quem decide, anexos ou prazo.
 *
 * A "ordem visual" do UI-SPEC intercala DUAS regiões `role="status"` com
 * conteúdo que fica FORA delas: o rótulo `Número da solicitação` (item 3) e
 * os dois botões (itens 5/6) precisam estar fora da live region, mas o
 * rótulo aparece ENTRE o corpo (dentro da primeira região) e o identificador
 * (dentro da segunda) — uma única região contígua não alcançaria as duas
 * exigências ao mesmo tempo, por isso duas.
 *
 * Segunda passada · G5 (U-231): os textos vêm de `textosDoFormulario`. O do
 * Financeiro é só do Formulário da Solicitação de pagamento; nos outros, a
 * confirmação é neutra e diz o nome do Formulário. O cabeçalho do Formulário
 * (o nome dele) continua acima, em `formulario.tsx`: a pessoa sabe a que
 * respondeu.
 */

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button, Icone, Painel } from "@/features/shell/ui";
import type { TextosDoFormulario } from "./textos";

const COPY_COPIAR = "Copiar número";
const COPY_COPIADO = "Número copiado.";

export function Confirmacao({
  numero,
  textos,
  aoEnviarOutra,
}: {
  readonly numero: string;
  readonly textos: TextosDoFormulario;
  readonly aoEnviarOutra: () => void;
}) {
  const [copiado, setCopiado] = useState(false);

  async function copiarNumero(): Promise<void> {
    try {
      await navigator.clipboard.writeText(numero);
    } catch {
      // Clipboard indisponível (contexto não seguro/permissão negada) — o número já
      // está visível na tela para cópia manual; não há outro recurso a oferecer.
    }
    setCopiado(true);
  }

  return (
    <Painel solido className="grid gap-4 p-6">
      <div role="status" className="grid gap-2">
        <Icone de={CheckCircle2} tamanho="lg" style={{ color: "var(--sucesso)" }} />
        <h2 className="ed-subtitulo">{textos.titulo}</h2>
        <p className="app-base" style={{ color: "var(--texto-2)" }}>
          {textos.corpo}
        </p>
      </div>

      <p className="app-sm" style={{ color: "var(--texto-3)" }}>
        {textos.rotuloDoNumero}
      </p>

      <div role="status" className="grid gap-1">
        <p className="identificador app-numero">{numero}</p>
        {copiado ? <span className="app-sm">{COPY_COPIADO}</span> : null}
      </div>

      <span className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => void copiarNumero()}>
          {COPY_COPIAR}
        </Button>
        <Button variant="ghost" onClick={aoEnviarOutra}>
          {textos.enviarOutra}
        </Button>
      </span>
    </Painel>
  );
}
