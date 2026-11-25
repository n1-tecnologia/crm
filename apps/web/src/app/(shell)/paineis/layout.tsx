/**
 * WP6a — marca a área dos Painéis para o CSS do pacote (`controles.css`, bloco
 * WP6a). Um invólucro sem caixa (`display: contents`), sem transform, overflow nem
 * container: nada que prenda os diálogos fixos, que não têm portal (Lei 2).
 */
export default function LayoutDosPaineis({ children }: { readonly children: React.ReactNode }) {
  return (
    <div className="contents" data-area="paineis">
      {children}
    </div>
  );
}
