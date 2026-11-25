"use client";

/**
 * Endereços de um Contato ou de uma Empresa: uma lista editável de objetos de
 * valor, sem identidade (ontologia de contatos, 7.3). Até
 * `LIMITES_CRM.enderecosMaximo`, e só um principal — marcar um desmarca o
 * outro. A regra é a `validarEnderecos` do domínio, a mesma que o endpoint
 * aplica; o editor a roda antes de devolver a lista e diz o erro ao lado.
 *
 * O componente é de RASCUNHO: não grava nada. Quem o usa guarda a lista e
 * decide quando enviar (a ficha tem um "Salvar endereços" por seção).
 *
 * A SEGUNDA PASSADA (U-121):
 * - o Tipo nasce pelo dono (`tipoPadrao`): "Comercial" na Empresa, "Residencial" no Contato (nascia Residencial nos dois);
 * - "Adicionar endereço" leva o foco ao Logradouro da linha nova (ficava no botão);
 * - a linha nova, ainda não salva, diz que é nova e sai por "Cancelar" (a saída era "Remover endereço 1");
 * - remover ou cancelar uma linha devolve o foco ao "Adicionar endereço" (caía no `<body>` com a linha que sumiu).
 * A contagem da seção é a do que está salvo: quem conta é a ficha, não este rascunho.
 */

import { useEffect, useId, useRef, useState } from "react";
import { LIMITES_CRM, validarEnderecos, type Endereco, type RotuloDeEndereco } from "@n1/dominio/crm/comum";
import { Button, Field, Pilula, Select, TextInput, Toggle, limparTextoDoDominio } from "@/features/shell/ui";

const ROTULOS: ReadonlyArray<{ readonly value: RotuloDeEndereco; readonly label: string }> = [
  { value: "residencial", label: "Residencial" },
  { value: "comercial", label: "Comercial" },
  { value: "outro", label: "Outro" },
];

type CampoDeTexto = "logradouro" | "numero" | "complemento" | "bairro" | "cidade" | "estado" | "pais" | "codigoPostal";

const CAMPOS: ReadonlyArray<{ readonly chave: CampoDeTexto; readonly rotulo: string }> = [
  { chave: "logradouro", rotulo: "Logradouro" },
  { chave: "numero", rotulo: "Número" },
  { chave: "complemento", rotulo: "Complemento" },
  { chave: "bairro", rotulo: "Bairro" },
  { chave: "cidade", rotulo: "Cidade" },
  { chave: "estado", rotulo: "Estado" },
  { chave: "pais", rotulo: "País" },
  { chave: "codigoPostal", rotulo: "Código postal" },
];

/** Texto vazio tira a chave do objeto (o contrato aceita campo ausente, não vazio). */
function comTexto(endereco: Endereco, chave: CampoDeTexto, texto: string): Endereco {
  const { [chave]: _anterior, ...resto } = endereco;
  void _anterior;
  return texto.trim() === "" ? resto : { ...resto, [chave]: texto };
}

/** A identidade de uma linha do rascunho: a chave do React e se ela nasceu aqui (ainda não foi salva). */
export interface IdentidadeDaLinha {
  readonly id: number;
  readonly nova: boolean;
}

/**
 * As identidades das linhas, que acompanham os gestos do editor (adicionar, remover). Uma lista que muda de tamanho
 * por fora vira de novo a das salvas: o Descartar e o salvar remontam o editor, e isto é só a garantia.
 */
export function useIdentidadesDasLinhas(quantas: number): {
  readonly identidades: readonly IdentidadeDaLinha[];
  readonly focarId: number | null;
  readonly acrescentar: () => void;
  readonly tirar: (indice: number) => void;
} {
  const [identidades, setIdentidades] = useState<readonly IdentidadeDaLinha[]>(() =>
    Array.from({ length: quantas }, (_, indice) => ({ id: indice, nova: false })),
  );
  const [proximoId, setProximoId] = useState(quantas);
  const [focarId, setFocarId] = useState<number | null>(null);
  if (identidades.length !== quantas) {
    setIdentidades(Array.from({ length: quantas }, (_, indice) => ({ id: proximoId + indice, nova: false })));
    setProximoId(proximoId + quantas);
  }
  return {
    identidades,
    focarId,
    acrescentar: () => {
      setIdentidades([...identidades, { id: proximoId, nova: true }]);
      setFocarId(proximoId);
      setProximoId(proximoId + 1);
    },
    tirar: (indice) => setIdentidades(identidades.filter((_, i) => i !== indice)),
  };
}

function LinhaDeEndereco({
  endereco,
  indice,
  nova,
  focarAoMontar,
  disabled,
  onChange,
  onRemover,
}: {
  readonly endereco: Endereco;
  readonly indice: number;
  /** Nasceu neste rascunho: ainda não está salva, e sai por "Cancelar". */
  readonly nova: boolean;
  readonly focarAoMontar: boolean;
  readonly disabled: boolean;
  readonly onChange: (proximo: Endereco) => void;
  readonly onRemover: () => void;
}) {
  const rotuloDoPrincipal = useId();
  const primeiro = useRef<HTMLSpanElement>(null);

  // A linha que "Adicionar endereço" acabou de criar recebe o foco no primeiro campo de texto.
  useEffect(() => {
    if (focarAoMontar) primeiro.current?.querySelector("input")?.focus();
  }, [focarAoMontar]);

  return (
    <div className="painel grid gap-3 p-4 sm:grid-cols-2" data-linha-nova={nova ? "true" : undefined}>
      {nova ? (
        <p className="sm:col-span-2">
          <Pilula tom="info">Novo, ainda não salvo</Pilula>
        </p>
      ) : null}
      <Field label="Tipo de endereço">
        {(id) => (
          <Select
            id={id}
            value={endereco.rotulo}
            options={ROTULOS}
            onChange={(valor) => onChange({ ...endereco, rotulo: valor as RotuloDeEndereco })}
            disabled={disabled}
          />
        )}
      </Field>
      {CAMPOS.map((campo, posicao) => (
        <Field key={campo.chave} label={campo.rotulo}>
          {(id) => {
            const entrada = (
              <TextInput
                id={id}
                value={endereco[campo.chave] ?? ""}
                onChange={(texto) => onChange(comTexto(endereco, campo.chave, texto))}
                disabled={disabled}
              />
            );
            return posicao === 0 ? (
              <span ref={primeiro} className="contents">
                {entrada}
              </span>
            ) : (
              entrada
            );
          }}
        </Field>
      ))}
      <div className="flex items-center justify-between gap-3 sm:col-span-2">
        <span className="flex items-center gap-2">
          <Toggle
            checked={endereco.principal}
            labelledBy={rotuloDoPrincipal}
            onChange={(marcado) => onChange({ ...endereco, principal: marcado })}
            disabled={disabled}
          />
          <span id={rotuloDoPrincipal} className="app-base">
            Endereço principal
          </span>
        </span>
        <Button
          size="sm"
          variant="ghost"
          onClick={onRemover}
          disabled={disabled}
          {...(disabled ? { disabledReason: "Edição indisponível." } : {})}
        >
          {/* "Cancelar" à vista; o nome diz QUAL linha (U-185): duas linhas novas eram "Cancelar, Cancelar" no leitor. */}
          {nova ? (
            <>
              {"Cancelar "}
              <span className="sr-only">{`o endereço ${indice + 1}`}</span>
            </>
          ) : (
            `Remover endereço ${indice + 1}`
          )}
        </Button>
      </div>
    </div>
  );
}

export function EditorDeEnderecos({
  valor,
  onChange,
  disabled = false,
  tipoPadrao = "residencial",
}: {
  readonly valor: readonly Endereco[];
  /** Devolve a lista e, se o domínio a recusa, a frase (a lista segue como está para o rascunho continuar editável). */
  readonly onChange: (enderecos: readonly Endereco[], erro?: string) => void;
  readonly disabled?: boolean;
  /** O Tipo com que o endereço novo nasce: "comercial" na Empresa (U-121), "residencial" no Contato. */
  readonly tipoPadrao?: RotuloDeEndereco;
}) {
  const [erro, setErro] = useState<string | undefined>(undefined);
  const linhas = useIdentidadesDasLinhas(valor.length);
  const adicionar = useRef<HTMLButtonElement>(null);

  const emitir = (proximo: readonly Endereco[]) => {
    const validacao = validarEnderecos(proximo);
    const frase = validacao.ok ? undefined : limparTextoDoDominio(validacao.error);
    setErro(frase);
    onChange(proximo, frase);
  };

  const editar = (indice: number, proximo: Endereco) => {
    // Um principal só: marcar um desmarca o outro.
    const lista = valor.map((endereco, i) => {
      if (i === indice) return proximo;
      return proximo.principal && !valor[indice]?.principal ? { ...endereco, principal: false } : endereco;
    });
    emitir(lista);
  };

  const novo = () => {
    linhas.acrescentar();
    emitir([...valor, { rotulo: tipoPadrao, principal: valor.length === 0 }]);
  };

  const remover = (indice: number) => {
    linhas.tirar(indice);
    emitir(valor.filter((_, i) => i !== indice));
    // A linha some com o botão que tinha o foco: ele vai ao "Adicionar endereço".
    adicionar.current?.focus();
  };

  const noLimite = valor.length >= LIMITES_CRM.enderecosMaximo;
  const semAdicionar = disabled || noLimite;
  const motivo = disabled ? "Edição indisponível." : `No máximo ${LIMITES_CRM.enderecosMaximo} endereços.`;

  return (
    <div className="grid gap-3">
      {valor.map((endereco, indice) => {
        const identidade = linhas.identidades[indice];
        return (
          <LinhaDeEndereco
            key={identidade?.id ?? `linha-${indice}`}
            endereco={endereco}
            indice={indice}
            nova={identidade?.nova ?? false}
            focarAoMontar={identidade !== undefined && identidade.id === linhas.focarId}
            disabled={disabled}
            onChange={(proximo) => editar(indice, proximo)}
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
          Adicionar endereço
        </Button>
      </span>
    </div>
  );
}
