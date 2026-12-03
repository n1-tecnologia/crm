/**
 * WP6a — marca a área das Ferramentas (Grupos, Comunidades e Flows) para o CSS do
 * pacote (`controles.css`, bloco WP6a: o botão sólido desligado neutro e o anel de
 * foco das abas). Um invólucro sem caixa (`display: contents`), sem transform,
 * overflow nem container: nada que prenda os diálogos fixos, que não têm portal (Lei 2).
 */
export default function LayoutDasFerramentas({ children }: { readonly children: React.ReactNode }) {
  return (
    <div className="contents" data-area="ferramentas">
      {children}
    </div>
  );
}
