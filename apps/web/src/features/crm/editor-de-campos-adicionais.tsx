"use client";

/**
 * Campos adicionais: pares chave → valor livres que o usuário cria à vontade
 * (`{ "signo": "leão" }`). Nesta tela o valor é texto digitado — "sim/não" e
 * número ficam como texto —, mas um valor que veio do servidor como número ou
 * booleano e não foi tocado volta como veio.
 *
 * Recusa antes de enviar: chave vazia (com valor preenchido) e chave repetida;
 * os tetos vêm de `validarCamposAdicionais`, a regra que o endpoint também
 * aplica. Linha totalmente em branco é ignorada. Como o editor de Endereços, é
 * de RASCUNHO: devolve o mapa e a frase de erro, e quem o usa decide quando
 * gravar.
 *
 * A SEGUNDA PASSADA (U-121, como o editor de Endereços): "Adicionar campo" leva o foco ao Nome do campo da
 * linha nova; a linha nova, ainda não salva, diz que é nova e sai por "Cancelar"; remover ou cancelar devolve o
 * foco ao "Adicionar campo". A contagem da seção é a do que está salvo (quem conta é a ficha).
 */

import { useEffect, useRef, useState } from "react";
import {
  LIMITES_CRM,
  validarCamposAdicionais,
  type CamposAdicionais,
  type ValorDeCampoAdicional,
} from "@n1/dominio/crm/comum";
import { useIdentidadesDasLinhas } from "@/features/crm/editor-de-enderecos";
import { Button, Field, Pilula, TextInput, limparTextoDoDominio } from "@/features/shell/ui";

interface Linha {
  readonly chave: string;
  readonly texto: string;
}

function linhasDe(campos: CamposAdicionais): Linha[] {
  return Object.entries(campos).map(([chave, valor]) => ({ chave, texto: String(valor) }));
}

/** O mapa e o erro de um conjunto de linhas. Linha em branco não conta. */
export function camposDasLinhas(
  linhas: readonly Linha[],
  originais: CamposAdicionais,
): { readonly campos: CamposAdicionais; readonly erro: string | undefined } {
  const campos: Record<string, ValorDeCampoAdicional> = {};
  let erro: string | undefined;
  for (const linha of linhas) {
    const chave = linha.chave.trim();
    if (chave === "" && linha.texto.trim() === "") continue;
    if (chave === "") {
      erro ??= "O nome de um campo adicional não pode ficar vazio.";
      continue;
    }
    if (Object.hasOwn(campos, chave)) {
      erro ??= `Já existe um campo adicional chamado “${chave}”.`;
      continue;
    }
    const original = originais[chave];
    campos[chave] = original !== undefined && String(original) === linha.texto ? original : linha.texto;
  }
  if (erro === undefined) {
    const validacao = validarCamposAdicionais(campos);
    if (!validacao.ok) erro = limparTextoDoDominio(validacao.error);
  }
  return { campos, erro };
}

export function EditorDeCamposAdicionais({
  valor,
  onChange,
  disabled = false,
}: {
  readonly valor: CamposAdicionais;
  /** O mapa válido até aqui e, se há problema no rascunho, a frase dele. */
  readonly onChange: (campos: CamposAdicionais, erro?: string) => void;
  readonly disabled?: boolean;
}) {
  const [originais] = useState(valor);
  const [linhas, setLinhas] = useState<Linha[]>(() => linhasDe(valor));
  const [erro, setErro] = useState<string | undefined>(undefined);
  const identidades = useIdentidadesDasLinhas(linhas.length);
  const adicionar = useRef<HTMLButtonElement>(null);

  const atualizar = (proximas: Linha[]) => {
    setLinhas(proximas);
    const resultado = camposDasLinhas(proximas, originais);
    setErro(resultado.erro);
    onChange(resultado.campos, resultado.erro);
  };

  const novo = () => {
    identidades.acrescentar();
    atualizar([...linhas, { chave: "", texto: "" }]);
  };

  const remover = (indice: number) => {
    identidades.tirar(indice);
    atualizar(linhas.filter((_, i) => i !== indice));
    // A linha some com o botão que tinha o foco: ele vai ao "Adicionar campo".
    adicionar.current?.focus();
  };

  const noLimite = linhas.length >= LIMITES_CRM.camposAdicionaisMaximo;
  const semAdicionar = disabled || noLimite;
  const motivo = disabled ? "Edição indisponível." : `No máximo ${LIMITES_CRM.camposAdicionaisMaximo} campos adicionais.`;

  return (
    <div className="grid gap-3">
      {linhas.map((linha, indice) => {
        const identidade = identidades.identidades[indice];
        return (
          <LinhaDeCampo
            key={identidade?.id ?? `linha-${indice}`}
            linha={linha}
            indice={indice}
            nova={identidade?.nova ?? false}
            focarAoMontar={identidade !== undefined && identidade.id === identidades.focarId}
            disabled={disabled}
            onChange={(proxima) => atualizar(linhas.map((l, i) => (i === indice ? proxima : l)))}
            onRemover={() => remover(indice)}
          />
        );
      })}
      {erro ? (
        <p role="alert" className="ajuda" data-erro="true">
          {erro}
        </p>
      ) : null}
      <span>
        <Button ref={adicionar} size="sm" onClick={novo} disabled={semAdicionar} {...(semAdicionar ? { disabledReason: motivo } : {})}>
          Adicionar campo
        </Button>
      </span>
    </div>
  );
}

function LinhaDeCampo({
  linha,
  indice,
  nova,
  focarAoMontar,
  disabled,
  onChange,
  onRemover,
}: {
  readonly linha: Linha;
  readonly indice: number;
  /** Nasceu neste rascunho: ainda não está salva, e sai por "Cancelar". */
  readonly nova: boolean;
  readonly focarAoMontar: boolean;
  readonly disabled: boolean;
  readonly onChange: (proxima: Linha) => void;
  readonly onRemover: () => void;
}) {
  const primeiro = useRef<HTMLSpanElement>(null);

  // A linha que "Adicionar campo" acabou de criar recebe o foco no Nome do campo.
  useEffect(() => {
    if (focarAoMontar) primeiro.current?.querySelector("input")?.focus();
  }, [focarAoMontar]);

  return (
    <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]" data-linha-nova={nova ? "true" : undefined}>
      {nova ? (
        <p className="sm:col-span-3">
          <Pilula tom="info">Novo, ainda não salvo</Pilula>
        </p>
      ) : null}
      <Field label="Nome do campo">
        {(id) => (
          <span ref={primeiro} className="contents">
            <TextInput id={id} value={linha.chave} onChange={(chave) => onChange({ ...linha, chave })} disabled={disabled} />
          </span>
        )}
      </Field>
      <Field label="Valor">
        {(id) => <TextInput id={id} value={linha.texto} onChange={(texto) => onChange({ ...linha, texto })} disabled={disabled} />}
      </Field>
      <Button size="sm" variant="ghost" onClick={onRemover} disabled={disabled} {...(disabled ? { disabledReason: "Edição indisponível." } : {})}>
        {/* "Cancelar" à vista; o nome diz QUAL linha (U-185): duas linhas novas eram "Cancelar, Cancelar" no leitor. */}
        {nova ? (
          <>
            {"Cancelar "}
              <span className="sr-only">{`o campo ${indice + 1}`}</span>
          </>
        ) : (
          `Remover campo ${indice + 1}`
        )}
      </Button>
    </div>
  );
}
