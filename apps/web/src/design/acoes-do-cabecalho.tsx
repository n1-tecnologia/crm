"use client";

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { ActionMenu, BotaoLink, Button, type ItemDeMenu } from "./components";
import { BotaoDeIcone } from "./dica";
import { Icone } from "./icone";

/**
 * AS AÇÕES DO CABEÇALHO DE TELA, numa ordem só, que é a do DOM e a da tela: os
 * atalhos de ícone, a(s) secundária(s), UMA primária sólida e o ⋯, com o ciclo
 * de vida e a governança e, no fim, depois de um separador e em vermelho, as
 * destrutivas. Destrutiva nunca fica à vista.
 *
 * A ORDEM É A DO PLANO DO PENTE FINO (a primária encosta no ⋯, como na Lista do
 * Financeiro: "Nova série de parcelas" e depois "Nova conta a receber") e
 * DIVERGE do desenho do PADRÕES-TRANSVERSAIS §1, que escreve
 * `[primária] [secundária] [⋯]`. Pendente de veto do dono; desfazer é trocar de
 * lugar o bloco das secundárias e o da primária, abaixo (e o AC1 do teste).
 *
 * Só desenha gatilhos. O diálogo que um item abre (Acessos, Mover, Confirmar)
 * é renderizado pela tela FORA do `PageHeader`: o cabeçalho é `sticky` com
 * `z-index`, o que cria contexto de empilhamento, e um diálogo `fixed` dentro
 * dele fica preso sob ele, com o robô pintando por cima do véu.
 *
 * Devolve um fragmento, para morar no `actions` do `PageHeader` (que já o põe
 * na `.acoes-de-tela`, onde todo botão é pequeno).
 */

export type AtalhoDoCabecalho = {
  /** O aria-label e a dica. */
  readonly rotulo: string;
  readonly icone: LucideIcon;
  /** A tecla como se vê, em <kbd> na Dica ("/", "Ctrl K"). */
  readonly atalho?: string;
  /** A mesma tecla na sintaxe do `aria-keyshortcuts` ("/", "Control+K"): o leitor de tela também fica sabendo. */
  readonly teclas?: string;
} & (
  | { readonly onClick: () => void; readonly desligadoPor?: string; readonly pressionado?: boolean; readonly href?: undefined }
  | { readonly href: string; readonly onClick?: undefined }
);

export type AcaoDoCabecalho = {
  readonly rotulo: string;
  readonly icone?: LucideIcon;
  /**
   * Terceira passada · P3-3 (U-107): a chave estável da ação quando o rótulo troca com o estado ("Resolver" e
   * "Reabrir"): o React reusa o mesmo botão e o foco fica nele. Sem ela, a chave é o rótulo, como antes.
   */
  readonly chave?: string;
} & (
  | {
      readonly onClick: () => void;
      readonly desligadoPor?: string;
      /** Pendência real: o motivo enquanto espera ("Publicando…"); vira Button carregando. */
      readonly carregando?: string;
      readonly href?: undefined;
    }
  | { readonly href: string; readonly externo?: boolean; readonly onClick?: undefined }
);

export function AcoesDoCabecalho({
  atalhos = [],
  secundarias = [],
  primaria,
  menu = [],
  destrutivas = [],
  rotuloDoMenu = "Ações",
  menuDesligadoPor,
  menuClassName,
}: {
  readonly atalhos?: readonly AtalhoDoCabecalho[];
  /** §1: uma; no máximo duas. O resto vai para o ⋯. */
  readonly secundarias?: readonly AcaoDoCabecalho[];
  /** A ação sólida da tela: uma só. */
  readonly primaria?: AcaoDoCabecalho;
  /** Ciclo de vida e governança, na ordem. */
  readonly menu?: readonly ItemDeMenu[];
  /** No fim do ⋯, depois de um separador, em vermelho (destructive é posto aqui). */
  readonly destrutivas?: readonly Omit<ItemDeMenu, "destructive">[];
  /** O nome do ⋯. Padrão "Ações": o vídeo do Financeiro acha o ⋯ da Lista por este nome, logo depois do link "Configurações". */
  readonly rotuloDoMenu?: string;
  readonly menuDesligadoPor?: string;
  /**
   * Terceira passada · P3-3 (U-107): a largura mínima da lista do ⋯ (uma classe de utilitário, como o `menuClassName`
   * do `ActionMenu`, que a recebe), para o motivo de um item desligado caber em menos linhas. Sem ela, a de sempre.
   */
  readonly menuClassName?: string;
}): ReactNode {
  const itens: readonly ItemDeMenu[] = [
    ...menu,
    ...destrutivas.map((item, i) => ({ ...item, destructive: true, ...(i === 0 && menu.length > 0 ? { separador: true } : {}) })),
  ];
  return (
    <>
      {atalhos.map((atalho) => (
        <Atalho key={atalho.rotulo} atalho={atalho} />
      ))}
      {secundarias.map((acao) => (
        <AcaoComTexto key={acao.chave ?? acao.rotulo} acao={acao} variante="secondary" />
      ))}
      {primaria ? <AcaoComTexto acao={primaria} variante="primary" /> : null}
      {itens.length > 0 ? (
        <ActionMenu
          label={rotuloDoMenu}
          items={itens}
          {...(menuDesligadoPor !== undefined ? { desligadoPor: menuDesligadoPor } : {})}
          {...(menuClassName !== undefined ? { menuClassName } : {})}
        />
      ) : null}
    </>
  );
}

function Atalho({ atalho }: { readonly atalho: AtalhoDoCabecalho }): ReactNode {
  const comum = {
    rotulo: atalho.rotulo,
    icone: atalho.icone,
    tamanho: "sm" as const,
    ...(atalho.atalho ? { atalho: atalho.atalho } : {}),
    ...(atalho.teclas ? { teclas: atalho.teclas } : {}),
  };
  // O link vira `Link` com o mesmo nome: "Configurações" continua sendo um link.
  if (atalho.href !== undefined) return <BotaoDeIcone {...comum} href={atalho.href} />;
  return (
    <BotaoDeIcone
      {...comum}
      onClick={atalho.onClick}
      {...(atalho.desligadoPor !== undefined ? { desligadoPor: atalho.desligadoPor } : {})}
      {...(atalho.pressionado !== undefined ? { pressionado: atalho.pressionado } : {})}
    />
  );
}

function AcaoComTexto({ acao, variante }: { readonly acao: AcaoDoCabecalho; readonly variante: "primary" | "secondary" }): ReactNode {
  const icone = acao.icone ? <Icone de={acao.icone} tamanho="xs" /> : undefined;
  if (acao.href !== undefined) {
    return (
      <BotaoLink href={acao.href} size="sm" variant={variante} {...(icone ? { icon: icone } : {})} {...(acao.externo ? { externo: true } : {})}>
        {acao.rotulo}
      </BotaoLink>
    );
  }
  // O contrato de sempre do Button: aria-disabled, o motivo no aria-describedby e o clique engolido.
  const motivo = acao.carregando ?? acao.desligadoPor;
  return (
    <Button
      size="sm"
      variant={variante}
      onClick={acao.onClick}
      disabled={acao.desligadoPor !== undefined}
      carregando={acao.carregando !== undefined}
      {...(motivo !== undefined ? { disabledReason: motivo } : {})}
      {...(icone ? { icon: icone } : {})}
    >
      {acao.rotulo}
    </Button>
  );
}
