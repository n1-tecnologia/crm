"use client";

/**
 * O SELETOR DE REGISTRO (UI-SPEC §7): escolher UM Contato ou UMA Empresa
 * buscando na api, para os lugares onde o registro certo não cabe numa lista
 * fixa — o Contato admin de uma Empresa, a matriz, o Contato a vincular, o dono
 * de um Negócio (07-10/07-11 reaproveitam este mesmo componente).
 *
 * A busca é `GET /<recurso>?q=…&limite=10&estado=ativo`, 300 ms depois da
 * última digitação (uma ida por pausa, não por letra), e só sai com algo
 * digitado. Resultado mostra o nome e, em segunda linha, o desempate (e-mail
 * ou telefone principal do Contato; domínio ou documento da Empresa).
 * `excluirIds` tira da lista quem não pode ser escolhido (já vinculado, a
 * própria Empresa como matriz…).
 *
 * O PENTE FINO (WP5):
 * - a lista só abre com algo digitado: o campo vazio não abre a caixa "Digite
 *   para buscar.", que cobria o aviso logo abaixo (crm-41, escritor-C-21);
 * - a lista mora na camada do topo (`useFlutuanteAncorado`, a peça dos menus):
 *   sai do corte da área que rola do diálogo e vira para cima quando falta
 *   espaço embaixo (escritor-C-08: a do Contato admin abria atrás do rodapé);
 * - escolher leva o foco ao "Trocar" e "Trocar" o devolve ao campo (o foco caía
 *   no `<body>`); o escolhido mostra o nome E o desempate, que distinguia os
 *   homônimos na lista.
 *
 * Teclado, como o `Select` do sistema: setas navegam, Enter escolhe, Esc fecha.
 * O Esc é em camadas (U-088): fecha a lista; com ela fechada, apaga o texto da
 * busca; só com o campo vazio ele sobe ao diálogo (antes, com a lista aberta sem
 * opções, ele fechava o Editar Empresa inteiro e levava o que fora digitado).
 * Tudo o que a api devolve é texto React; nada vira HTML (T-07-30).
 */

import { useEffect, useId, useRef, useState } from "react";
import useSWR from "swr";
import type { ContatoResumo } from "@n1/dominio/crm/contatos";
import type { EmpresaResumo } from "@n1/dominio/crm/empresas";
import { chamarCrm, ErroDeApi } from "@/dados/crm/cliente-crm";
import { Button, cn, TextoTruncado, useFlutuanteAncorado } from "@/features/shell/ui";

export const ESPERA_DA_BUSCA_MS = 300;
export const RESULTADOS_DA_BUSCA = 10;

export interface RegistroEscolhido {
  readonly id: string;
  readonly nome: string;
  /** A segunda linha que distingue homônimos (o e-mail do Contato, o domínio da Empresa), quando a busca a trouxe. */
  readonly detalhe?: string;
}

type Recurso = "contatos" | "empresas";

interface Candidato {
  readonly id: string;
  readonly nome: string;
  /** A segunda linha: o que distingue dois registros de mesmo nome. */
  readonly desempate: string | null;
}

interface RespostaDaBusca {
  readonly ok: true;
  readonly itens: ReadonlyArray<ContatoResumo | EmpresaResumo>;
  readonly total: number;
}

function comoCandidato(recurso: Recurso, item: ContatoResumo | EmpresaResumo): Candidato {
  if (recurso === "contatos") {
    const contato = item as ContatoResumo;
    return { id: contato.id, nome: contato.nomeDeExibicao, desempate: contato.emailPrincipal ?? contato.telefonePrincipal };
  }
  const empresa = item as EmpresaResumo;
  return { id: empresa.id, nome: empresa.nomeDeExibicao, desempate: empresa.dominioPrincipal ?? empresa.documentoPrincipal };
}

/** `/<recurso>?q=…&limite=10&estado=ativo`; `null` enquanto não há o que buscar. */
function chaveDaBusca(recurso: Recurso, busca: string): string | null {
  if (busca === "") return null;
  const parametros = new URLSearchParams();
  parametros.set("q", busca);
  parametros.set("limite", String(RESULTADOS_DA_BUSCA));
  parametros.set("estado", "ativo");
  return `/${recurso}?${parametros.toString()}`;
}

export function SeletorDeRegistro({
  recurso,
  valor,
  onChange,
  excluirIds = [],
  rotulo,
  id,
}: {
  readonly recurso: Recurso;
  /** O escolhido, ou `null` enquanto a busca está aberta. */
  readonly valor: RegistroEscolhido | null;
  readonly onChange: (valor: RegistroEscolhido | null) => void;
  readonly excluirIds?: readonly string[];
  /** O nome acessível do campo ("Buscar Contato"). */
  readonly rotulo: string;
  /** Quando um `Field` o envolve, o `id` que o rótulo dele aponta. */
  readonly id?: string;
}) {
  const [texto, setTexto] = useState("");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const idDaLista = useId();
  const campo = useRef<HTMLInputElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const trocar = useRef<HTMLButtonElement>(null);
  // Para onde vai o foco depois que o escolhido muda: o "Trocar" (escolheu) ou o campo (trocou).
  const focarDepois = useRef<"trocar" | "campo" | null>(null);

  // Espera de 300 ms antes de trocar a chave: digitar não dispara uma ida ao servidor por letra.
  useEffect(() => {
    const espera = setTimeout(() => setBusca(texto.trim()), ESPERA_DA_BUSCA_MS);
    return () => clearTimeout(espera);
  }, [texto]);

  // O foco segue o gesto, depois de o React trocar o campo pelo escolhido (e vice-versa).
  useEffect(() => {
    const alvo = focarDepois.current;
    if (alvo === null) return;
    focarDepois.current = null;
    if (alvo === "trocar") trocar.current?.focus();
    else campo.current?.focus();
  }, [valor]);

  const chave = valor === null ? chaveDaBusca(recurso, busca) : null;
  const { data, error, isLoading } = useSWR<RespostaDaBusca, Error>(chave, (k: string) => chamarCrm<RespostaDaBusca>(k));

  // Só com algo digitado a lista existe: o campo vazio não cobre nada.
  const listaAberta = valor === null && aberto && texto.trim() !== "";
  const { naCamadaDoTopo, atributos } = useFlutuanteAncorado(painel, {
    aberto: listaAberta,
    ancoraRef: campo,
    largura: "ancora",
    aoDispensar: () => setAberto(false),
  });

  if (valor !== null) {
    return (
      <span role="group" aria-label={rotulo} className="flex min-h-[var(--controle-h)] items-center gap-2">
        <span className="min-w-0 flex-1">
          <TextoTruncado className="app-base">{valor.nome}</TextoTruncado>
          {valor.detalhe ? <TextoTruncado className="app-meta">{valor.detalhe}</TextoTruncado> : null}
        </span>
        <Button
          ref={trocar}
          size="sm"
          variant="ghost"
          onClick={() => {
            setTexto("");
            setBusca("");
            setAberto(false);
            focarDepois.current = "campo";
            onChange(null);
          }}
        >
          Trocar
        </Button>
      </span>
    );
  }

  const candidatos =
    data && chave !== null && Array.isArray(data.itens)
      ? data.itens.map((item) => comoCandidato(recurso, item)).filter((candidato) => !excluirIds.includes(candidato.id))
      : [];
  // Entre a digitação e a resposta a lista diz "Buscando…" e não pisca "Nenhum resultado".
  const buscando = texto.trim() !== busca || (chave !== null && (isLoading || (data === undefined && !error)));
  const posicaoAtiva = Math.min(ativo, Math.max(candidatos.length - 1, 0));
  // As opções só existem na tela com a resposta da busca ATUAL: durante o "Buscando…" (a espera de 300 ms) os
  // candidatos ainda são os da busca anterior. Nem o Enter escolhe um deles, nem o `aria-activedescendant`
  // aponta para um id que não está desenhado.
  const opcoesNaTela = listaAberta && !buscando && !error && candidatos.length > 0;

  const escolher = (candidato: Candidato) => {
    setAberto(false);
    setTexto("");
    setBusca("");
    focarDepois.current = "trocar";
    onChange({ id: candidato.id, nome: candidato.nome, ...(candidato.desempate ? { detalhe: candidato.desempate } : {}) });
  };

  const aoTeclar = (evento: React.KeyboardEvent<HTMLInputElement>) => {
    if (evento.key === "Escape") {
      // O Esc em camadas (U-088): a lista aberta fecha primeiro; com ela fechada, sai o texto da busca. Só com o
      // campo vazio o Esc chega ao diálogo, que pergunta antes de descartar o formulário. O `preventDefault` segura o
      // "limpar" nativo do campo de busca (no Chrome, o primeiro Esc apagava o texto junto com a lista).
      if (listaAberta) {
        evento.preventDefault();
        evento.stopPropagation();
        setAberto(false);
      } else if (texto !== "") {
        evento.preventDefault();
        evento.stopPropagation();
        setTexto("");
        setBusca("");
      }
      return;
    }
    if (evento.key === "ArrowDown" || evento.key === "ArrowUp") {
      evento.preventDefault();
      setAberto(true);
      if (candidatos.length > 0) {
        const passo = evento.key === "ArrowDown" ? 1 : -1;
        setAtivo((posicao) => (Math.min(posicao, candidatos.length - 1) + passo + candidatos.length) % candidatos.length);
      }
      return;
    }
    if (evento.key === "Enter" && opcoesNaTela && candidatos[posicaoAtiva]) {
      evento.preventDefault();
      escolher(candidatos[posicaoAtiva]);
    }
  };

  const corpoDaLista = () => {
    if (error && !buscando) {
      return <li className="app-meta px-2 py-3 text-center">{error instanceof ErroDeApi ? error.message : "Não foi possível buscar. Tente de novo."}</li>;
    }
    if (buscando) return <li className="app-meta px-2 py-3 text-center">Buscando…</li>;
    if (candidatos.length === 0) return <li className="app-meta px-2 py-3 text-center">Nenhum resultado.</li>;
    return candidatos.map((candidato, indice) => (
      <li key={candidato.id} role="none">
        <button
          type="button"
          role="option"
          id={`${idDaLista}-${indice}`}
          tabIndex={-1}
          aria-selected={indice === posicaoAtiva}
          data-highlighted={indice === posicaoAtiva ? "" : undefined}
          // Escolher não pode tirar o foco do campo antes do clique chegar.
          onMouseDown={(evento) => evento.preventDefault()}
          onMouseEnter={() => setAtivo(indice)}
          onClick={() => escolher(candidato)}
          className="item-menu w-full"
        >
          <span className="min-w-0 flex-1 text-left">
            <span className="block truncate">{candidato.nome}</span>
            {candidato.desempate ? <span className="app-meta block truncate">{candidato.desempate}</span> : null}
          </span>
        </button>
      </li>
    ));
  };

  return (
    <div className="relative">
      <input
        ref={campo}
        {...(id ? { id } : { "aria-label": rotulo })}
        type="search"
        role="combobox"
        aria-expanded={listaAberta}
        aria-controls={listaAberta ? idDaLista : undefined}
        aria-autocomplete="list"
        aria-activedescendant={opcoesNaTela ? `${idDaLista}-${posicaoAtiva}` : undefined}
        autoComplete="off"
        value={texto}
        onChange={(evento) => {
          setTexto(evento.target.value);
          setAtivo(0);
          setAberto(true);
        }}
        onFocus={() => setAberto(true)}
        onBlur={() => setAberto(false)}
        onKeyDown={aoTeclar}
        placeholder="Digite para buscar por nome"
        className="campo alvo-toque"
      />
      {listaAberta ? (
        <div
          ref={painel}
          data-flutuante="menu"
          {...atributos}
          className={cn("flutuante surgir-rapido overflow-hidden", naCamadaDoTopo ? "flutuante-ancorado" : "absolute z-20 mt-1 w-full")}
        >
          <ul id={idDaLista} role="listbox" aria-label={`Resultados de ${rotulo}`} className="relative max-h-64 overflow-y-auto p-1">
            {corpoDaLista()}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
