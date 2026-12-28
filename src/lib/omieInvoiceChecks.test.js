import { test, expect } from "bun:test";
import { canCheckOmieInvoice, canDistributeRoutes, routeProductRows, checkForProduct, countChecked, normalizeNfNumber, normalizeOrderNumber, mergeInteriorChecks } from "./omieInvoiceChecks";

test("só admin, motorista e expedição conferem no Importar Omie", () => {
  expect(canCheckOmieInvoice("admin")).toBe(true);
  expect(canCheckOmieInvoice("motorista")).toBe(true);
  expect(canCheckOmieInvoice("expedicao")).toBe(true);
  expect(canCheckOmieInvoice("comercial")).toBe(false);
  expect(canCheckOmieInvoice("user")).toBe(false);
  expect(canCheckOmieInvoice(null)).toBe(false);
});

test("só o admin cria e distribui rotas", () => {
  expect(canDistributeRoutes("admin")).toBe(true);
  expect(canDistributeRoutes("motorista")).toBe(false);
  expect(canDistributeRoutes("expedicao")).toBe(false);
});

const products = [
  { name: "Papel A4", code: "P1", quantity: 2, unit: "CX", unitValue: 10, totalValue: 20 },
  { name: "Toner", code: "T9", quantity: 1, unit: "UN", unitValue: 50, totalValue: 50 },
];
const checks = [
  { item_index: 0, product_code: "P1", product_name: "Papel A4", checked_by: "u-ana", checked_by_name: "Ana", checked_at: "2026-12-15T10:00:00Z" },
];

test("a 1ª conferência da nota segue para a rota com o nome de quem conferiu", () => {
  const rows = routeProductRows("r1", products, checks);
  expect(rows[0]).toMatchObject({ route_id: "r1", name: "Papel A4", checked: true, checked_by: "u-ana", checked_by_name: "Ana", checked_at: "2026-12-15T10:00:00Z" });
  expect(rows[1]).toMatchObject({ name: "Toner", checked: false, checked_by: null, checked_by_name: null, checked_at: null });
  expect(rows[0].checked2).toBeUndefined();
});

test("nota sem conferência cria os produtos sem marcação", () => {
  expect(routeProductRows("r1", products, []).every((r) => r.checked === false)).toBe(true);
  expect(routeProductRows("r1", products, null).every((r) => r.checked === false)).toBe(true);
});

test("conferência de outro produto na mesma posição não é herdada", () => {
  const trocado = [{ name: "Caneta", code: "C3", quantity: 5 }];
  expect(checkForProduct(checks, 0, trocado[0])).toBe(null);
  expect(countChecked(checks, trocado)).toBe(0);
  expect(countChecked(checks, products)).toBe(1);
});

test("com duas marcações do mesmo produto vale a primeira", () => {
  const two = [
    { ...checks[0], checked_by_name: "Bruno", checked_at: "2026-12-15T10:05:00Z" },
    checks[0],
  ];
  expect(checkForProduct(two, 0, products[0]).checked_by_name).toBe("Ana");
});

test("número da nota ignora zeros à esquerda", () => {
  expect(normalizeNfNumber("00102746")).toBe("102746");
  expect(normalizeNfNumber(102746)).toBe("102746");
});

test("conferência parcial da nota não marca o produto, mas a quantidade segue para a rota", () => {
  const parcial = [{ ...checks[0], quantity_checked: 1 }];
  expect(countChecked(parcial, products)).toBe(0);
  expect(countChecked(checks, products)).toBe(1);
  expect(routeProductRows("r1", products, parcial)[0]).toMatchObject({ checked: false, checked_qty: 1, checked_by_name: "Ana" });
  expect(routeProductRows("r1", products, checks)[0]).toMatchObject({ checked: true, checked_qty: 2 });
});

test("1ª conferência da Entrega para o interior segue para a nota e para a rota", () => {
  const interior = {
    numero_pedido_omie: "75970",
    pedido_id: "ped-1",
    conferido_by: "u-rai",
    conferido_by_name: "Raimundo",
    conferido_at: "2026-12-28T14:00:00Z",
    items: [
      { code: "p1", name: "Papel A4", quantity: 2, quantity_checked: 2, checked_by: "u-rai", checked_by_name: "Raimundo", checked_at: "2026-12-28T13:55:00Z" },
      { code: null, name: "  TONER  ", quantity: 1, quantity_checked: 1 },
    ],
  };
  const merged = mergeInteriorChecks(products, [], interior);
  expect(countChecked(merged, products)).toBe(2);
  const rows = routeProductRows("r2", products, merged);
  expect(rows[0]).toMatchObject({ checked: true, checked_qty: 2, checked_by: "u-rai", checked_by_name: "Raimundo", checked_at: "2026-12-28T13:55:00Z" });
  expect(rows[1]).toMatchObject({ checked: true, checked_qty: 1, checked_by: "u-rai", checked_by_name: "Raimundo", checked_at: "2026-12-28T14:00:00Z" });
});

test("item fora da conferência do interior continua desmarcado e número do pedido ignora zeros", () => {
  expect(normalizeOrderNumber("0000075970")).toBe("75970");
  expect(normalizeOrderNumber(null)).toBe("");
  const interior = {
    numero_pedido_omie: "75970",
    pedido_id: "ped-1",
    conferido_by: null,
    conferido_by_name: "Raimundo",
    conferido_at: "2026-12-28T14:00:00Z",
    items: [{ code: "P1", name: "Papel A4", quantity: 2, quantity_checked: 1 }],
  };
  const merged = mergeInteriorChecks(products, [], interior);
  const rows = routeProductRows("r3", products, merged);
  expect(rows[0]).toMatchObject({ checked: false, checked_qty: 1, checked_by_name: "Raimundo" });
  expect(rows[1]).toMatchObject({ checked: false, checked_qty: 0, checked_by_name: null });
});
