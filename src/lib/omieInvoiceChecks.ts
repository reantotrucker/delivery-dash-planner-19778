// 1ª conferência dos produtos de uma nota no Importar Omie (antes de a rota existir).

/** Quem abre o Importar Omie e confere os produtos da nota. */
export const canCheckOmieInvoice = (role?: string | null) =>
  role === "admin" || role === "motorista" || role === "expedicao";

/** Quem cria e distribui rotas a partir das notas. */
export const canDistributeRoutes = (role?: string | null) => role === "admin";

/** Número da nota sem zeros à esquerda, só dígitos. */
export const normalizeNfNumber = (n: string | number) =>
  String(n ?? "").replace(/\D/g, "").replace(/^0+/, "") || "0";

export interface InvoiceCheck {
  doc_type?: string;
  nf_number?: string;
  item_index: number;
  product_code: string | null;
  product_name: string;
  checked_by: string | null;
  checked_by_name: string | null;
  checked_at: string;
  /** Vazio = conferido por inteiro; número = conferência parcial por código de barras. */
  quantity_checked?: number | null;
}

/** Quantidade do produto já conferida na nota. */
export const invoiceCheckedQty = (check: InvoiceCheck | null | undefined, product: InvoiceProduct) =>
  !check ? 0 : check.quantity_checked == null ? product.quantity : Math.min(Number(check.quantity_checked), product.quantity);

/** Produto conferido por inteiro (uma leitura parcial ainda não conta). */
export const isInvoiceCheckDone = (check: InvoiceCheck | null | undefined) => !!check && check.quantity_checked == null;

export interface InvoiceProduct {
  name: string;
  code?: string | null;
  quantity: number;
  unit?: string | null;
  unitValue?: number | null;
  totalValue?: number | null;
}

const same = (a?: string | null, b?: string | null) =>
  String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

/**
 * Conferência que vale para o produto na posição `index` da nota.
 * Só vale se o produto conferido ainda é o mesmo (código ou nome), para uma
 * nota alterada na Omie não herdar a conferência de outro produto.
 * Com mais de uma marcação para a mesma posição, vale a mais antiga.
 */
export function checkForProduct(
  checks: InvoiceCheck[] | null | undefined,
  index: number,
  product: InvoiceProduct,
): InvoiceCheck | null {
  const found = (checks ?? [])
    .filter((c) => c.item_index === index)
    .filter((c) => (c.product_code && product.code ? same(c.product_code, product.code) : same(c.product_name, product.name)))
    .sort((a, b) => String(a.checked_at).localeCompare(String(b.checked_at)));
  return found[0] ?? null;
}

export function countChecked(checks: InvoiceCheck[] | null | undefined, products: InvoiceProduct[] | null | undefined) {
  return (products ?? []).filter((p, i) => isInvoiceCheckDone(checkForProduct(checks, i, p))).length;
}

/** Produtos da rota criada a partir da nota, levando junto a 1ª conferência feita na nota. */
export function routeProductRows(
  routeId: string,
  products: InvoiceProduct[],
  checks: InvoiceCheck[] | null | undefined,
) {
  return products.map((p, i) => {
    const c = checkForProduct(checks, i, p);
    return {
      route_id: routeId,
      name: p.name,
      code: p.code || null,
      quantity: p.quantity,
      unit: p.unit || "UN",
      unit_value: p.unitValue || null,
      total_value: p.totalValue || null,
      checked: isInvoiceCheckDone(c),
      checked_qty: invoiceCheckedQty(c, p),
      checked_at: c ? c.checked_at : null,
      checked_by: c ? c.checked_by : null,
      checked_by_name: c ? c.checked_by_name || null : null,
    };
  });
}
