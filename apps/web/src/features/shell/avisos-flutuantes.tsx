"use client";

/**
 * OS AVISOS QUE NÃO EMPURRAM A TELA NEM COBREM OS CONTROLES (escritor-C-16). O
 * `Toast` do sistema entra no fluxo, no topo do corpo, e empurra tudo uns 58 px
 * para baixo; quando some, tudo sobe de novo. Na ficha do Contato isso punha o
 * "Remover" do Identificador seguinte exatamente sob o ponteiro.
 *
 * Aqui o aviso flutua: um invólucro `sticky` de altura zero, filho DIRETO do
 * `CorpoDeTela` (o bloco de contenção do sticky é o pai: dentro de uma seção ele
 * pararia no fim dela), e a pilha `absolute` dentro dele (`.avisos-flutuantes`
 * em `componentes.css`, fora de camada para vencer o `sticky top-2 mb-3` do
 * Toast). Ela fica presa ao PÉ do que se vê, à esquerda, na largura de uma
 * confirmação: longe da primeira faixa de controles (o "Editar", o cabeçalho e
 * a 1ª linha das listas, o "+" das colunas do quadro), que ela cobria quando
 * ficava no topo e na largura toda, e longe do canto do robô. O X de dispensar
 * ganha o alvo de 24 px. Só avisos dentro: nenhum diálogo mora aqui (Lei 2).
 *
 * Uma seção que tem recusa própria (os Vínculos da Empresa, as Etapas do Funil)
 * a entrega à ficha, que a desenha aqui: o aviso da tela é um só.
 *
 * Nasceu no CRM (WP5) e mora na casca desde a fusão dos pacotes do pente fino,
 * exportada pelo barril (`features/shell/ui`): a regra vale para toda tela. A
 * Estrutura também a usa: a página da Lista (o aviso de cada arraste no Quadro
 * empurrava o quadro inteiro e o devolvia ao expirar), a Lixeira (o aviso do
 * "Restaurar" descia as linhas), a Pasta e o Espaço.
 */

import type { ReactNode } from "react";

export function AvisosFlutuantes({ children }: { readonly children: ReactNode }) {
  return (
    <div className="avisos-flutuantes">
      <div className="avisos-flutuantes-pilha">{children}</div>
    </div>
  );
}
