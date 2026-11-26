/**
 * Terceira passada · P3-1 (U-083) — marca a área do CRM para o CSS do WP6a (`controles.css`, o bloco do fim): o botão
 * sólido desligado é neutro, sem o degradê roxo a 40 %, como já era na IA, nas Ferramentas e nos Painéis (o Enviar
 * da Caixa de Entrada com a janela de resposta fechada). Decisão aplicada nesta passada, vetável pelo dono, e que pede
 * a reauditoria das telas do CRM.
 *
 * Um invólucro sem caixa (`display: contents`), sem transform, overflow nem container: nada que prenda os diálogos
 * fixos, que não têm portal (Lei 2). O `h-full` das páginas continua medindo contra a casca.
 */
export default function LayoutDoCrm({ children }: { readonly children: React.ReactNode }) {
  return (
    <div className="contents" data-area="crm">
      {children}
    </div>
  );
}
