"use client";

/**
 * O ÍCONE DE CANAL, num lugar só (WP3 do pente fino). Antes cada tela desenhava o
 * seu: a aba do fio com o Lucide cru no traço 2, o disco da lista a 12 px, a
 * coluna do Contato com a arroba no lugar do Instagram (a arroba é menção, não
 * Instagram). Agora cada tipo de Canal tem UM desenho, no traço 1,5 do sistema:
 *
 *   - `IconeDoCanal` (o tipo e o tamanho do token): o Lucide pelo `<Icone>` e as
 *     marcas desenhadas (WhatsApp, Instagram, LinkedIn) na mesma medida.
 *   - `CHANNEL_ICON`: o mapa por tipo que as telas de antes leem, com a medida na
 *     CLASSE (`size-[var(--icone-xs)]`). Continua exportado, aqui e pelo
 *     `conversation-thread.tsx` (o teste da página da Conversa o simula, e a ficha
 *     da Tarefa, a Lista e Conectar Canal o leem), agora no traço 1,5.
 *
 * Todo ícone de Canal é decoração: o nome do Canal está sempre ao lado (ou no
 * nome acessível do controle), então o desenho é `aria-hidden`.
 */

import type { CSSProperties, ReactNode } from "react";
import { Globe, Mail, type LucideIcon } from "lucide-react";
import { InstagramIcon, LinkedinIcon, WhatsappIcon } from "@/features/crm/brand-icons";
import { Icone, cn, type TamanhoIcone } from "@/features/shell/ui";
import type { ChannelType } from "@n1/dominio/types";

/** Os tipos que o Lucide desenha; os outros são marca (`brand-icons.tsx`). */
const DO_LUCIDE: Partial<Record<ChannelType, LucideIcon>> = {
  email: Mail,
  chatDoSite: Globe,
};

const DA_MARCA: Partial<Record<ChannelType, (props: { readonly className?: string; readonly style?: CSSProperties }) => ReactNode>> = {
  // Pedido do dono (2026-12-04): o balão comum do Lucide não dizia que era o WhatsApp; agora é o balão com o fone.
  whatsapp: WhatsappIcon,
  instagram: InstagramIcon,
  linkedin: LinkedinIcon,
};

/**
 * A cor de cada tipo de Canal (os tokens `--canal-*`, pedido do dono, 2026-12-04): no cartão da Caixa de Entrada o
 * ícone acende nela quando há Mensagem não lida naquele Canal, e o número de não lidas usa o lavado de fundo. Os tipos
 * sem marca própria na plataforma usam o acento.
 */
export interface CoresDoCanal {
  /** A cor do Canal: o ícone aceso e o fundo chapado do número. */
  readonly cor: string;
  /** O fundo do selo com Mensagem não lida. */
  readonly lavado: string;
  /** A borda do selo com Mensagem não lida. */
  readonly borda: string;
  /** A tinta do número sobre a cor chapada. */
  readonly sobre: string;
}

export const COR_DO_CANAL: Readonly<Record<ChannelType, CoresDoCanal>> = {
  whatsapp: { cor: "var(--canal-whatsapp)", lavado: "var(--canal-whatsapp-lavado)", borda: "var(--canal-whatsapp-borda)", sobre: "var(--canal-sobre)" },
  instagram: { cor: "var(--canal-instagram)", lavado: "var(--canal-instagram-lavado)", borda: "var(--canal-instagram-borda)", sobre: "var(--canal-sobre)" },
  email: { cor: "var(--canal-email)", lavado: "var(--canal-email-lavado)", borda: "var(--canal-email-borda)", sobre: "var(--canal-sobre)" },
  linkedin: { cor: "var(--acento)", lavado: "var(--acento-lavado)", borda: "var(--linha-acento-forte)", sobre: "var(--sobre-acento)" },
  chatDoSite: { cor: "var(--acento)", lavado: "var(--acento-lavado)", borda: "var(--linha-acento-forte)", sobre: "var(--sobre-acento)" },
};

/** A mesma medida do `<Icone>`: o token, que cresce nos degraus. */
const MEDIDA: Record<TamanhoIcone, string> = {
  xs: "var(--icone-xs)",
  sm: "var(--icone-sm)",
  md: "var(--icone-md)",
  lg: "var(--icone-lg)",
};

export function IconeDoCanal({
  tipo,
  tamanho = "sm",
  className,
  style,
  medidaNaClasse = false,
}: {
  readonly tipo: ChannelType;
  readonly tamanho?: TamanhoIcone;
  readonly className?: string;
  readonly style?: CSSProperties;
  /** A medida vem da classe de quem chama (o `CHANNEL_ICON` de antes), não do token de `tamanho`. */
  readonly medidaNaClasse?: boolean;
}): ReactNode {
  const doLucide = DO_LUCIDE[tipo];
  if (doLucide) {
    // Sem a medida do token no `style`, a classe de quem chama dimensiona (o `<Icone>` põe a do token por padrão).
    const semMedida = medidaNaClasse ? { width: undefined, height: undefined } : undefined;
    return <Icone de={doLucide} tamanho={tamanho} className={className} style={{ ...semMedida, ...style }} />;
  }
  const Marca = DA_MARCA[tipo] ?? InstagramIcon;
  return (
    <Marca
      className={cn("shrink-0", className)}
      style={medidaNaClasse ? style : { width: MEDIDA[tamanho], height: MEDIDA[tamanho], ...style }}
    />
  );
}

/** O ícone de um tipo com a medida na classe: o contrato do `CHANNEL_ICON`. */
type IconeDeCanalNaClasse = (props: { readonly className?: string }) => ReactNode;

function naClasse(tipo: ChannelType): IconeDeCanalNaClasse {
  function IconeDoTipoNaClasse({ className }: { readonly className?: string }) {
    return <IconeDoCanal tipo={tipo} medidaNaClasse className={className} />;
  }
  return IconeDoTipoNaClasse;
}

export const CHANNEL_ICON: Record<ChannelType, IconeDeCanalNaClasse> = {
  whatsapp: naClasse("whatsapp"),
  instagram: naClasse("instagram"),
  linkedin: naClasse("linkedin"),
  email: naClasse("email"),
  chatDoSite: naClasse("chatDoSite"),
};
