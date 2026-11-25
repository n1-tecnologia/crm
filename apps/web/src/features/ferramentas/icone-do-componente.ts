/**
 * WP6a (U-276) — um ícone por Tipo de Componente do Flow. Antes o ícone era o
 * do GRUPO: os sete de "Texto e mídia" levavam o mesmo T (Imagem e Carrossel
 * inclusive) e os onze de "Entrada", o mesmo campo — o ícone não dizia o que
 * era cada peça. A cor continua sendo a do grupo (`COR_DO_GRUPO`).
 */

import {
  CalendarDays,
  Camera,
  Captions,
  ChevronsUpDown,
  CircleDot,
  ClipboardList,
  FileText,
  Heading1,
  Heading2,
  Image,
  Images,
  Link2,
  ListChecks,
  ListTree,
  PanelBottom,
  Pilcrow,
  ShieldCheck,
  Split,
  SquarePen,
  Tags,
  TextCursorInput,
  Calendar,
  type LucideIcon,
} from "lucide-react";
import type { TipoDeComponente } from "@n1/dominio/types";

export const ICONE_DO_COMPONENTE: Record<TipoDeComponente, LucideIcon> = {
  titulo: Heading1,
  subtitulo: Heading2,
  paragrafo: Pilcrow,
  legenda: Captions,
  textoRico: FileText,
  imagem: Image,
  carrosselDeImagens: Images,
  campoDeTexto: TextCursorInput,
  areaDeTexto: SquarePen,
  escolhaUnica: CircleDot,
  multiplaEscolha: ListChecks,
  menuSuspenso: ChevronsUpDown,
  chips: Tags,
  consentimento: ShieldCheck,
  seletorDeData: Calendar,
  calendario: CalendarDays,
  coletaDeFotos: Camera,
  listaDeNavegacao: ListTree,
  formulario: ClipboardList,
  condicional: Split,
  linkIncorporado: Link2,
  rodape: PanelBottom,
};
