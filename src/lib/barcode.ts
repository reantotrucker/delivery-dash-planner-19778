// Conferência por código de barras: regras de EAN e de quantidade.

/** EAN-8, UPC-A (12), EAN-13 ou caixa (14) com dígito verificador certo. */
export function isValidEan(code: string) {
  if (!/^(\d{8}|\d{12,14})$/.test(code) || /^0+$/.test(code)) return false;
  const sum = [...code].reverse().reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0);
  return sum % 10 === 0;
}

/** Só dígitos, ou null quando não é um EAN utilizável (o produto fica na conferência por toque). */
export function cleanEan(value: unknown): string | null {
  const digits = String(value ?? "").replace(/\D/g, "");
  return isValidEan(digits) ? digits : null;
}

const pad14 = (ean: string) => ean.padStart(14, "0");
const sameCode = (a: string, b: string) => pad14(a) === pad14(b);
/** O código da caixa (14 dígitos) traz dentro o da unidade: só mudam o 1º dígito e o verificador. */
const sameItem = (a: string, b: string) => pad14(a).slice(1, 13) === pad14(b).slice(1, 13);

export interface ScanItem {
  key: string;
  name: string;
  code?: string | null;
  ean: string | null;
  unit?: string | null;
  total: number;
  done: number;
}

export const remaining = (i: Pick<ScanItem, "total" | "done">) => Math.max(0, i.total - i.done);

/**
 * Produto da lista que corresponde ao código lido: primeiro o código idêntico, depois
 * unidade x caixa do mesmo produto. Com o produto repetido na nota, vale a linha que ainda falta.
 */
export function findScanned<T extends ScanItem>(items: T[], scanned: string): T | null {
  const code = cleanEan(scanned);
  if (!code) return null;
  for (const same of [sameCode, sameItem]) {
    const hits = items.filter((i) => i.ean && same(i.ean, code));
    if (hits.length) return hits.find((i) => remaining(i) > 0) ?? hits[0];
  }
  return null;
}

/** Quantidade digitada, entre zero (exclusive) e o que falta; null quando inválida. */
export function parseScanQty(text: string, max: number): number | null {
  const n = Number(text.trim().replace(",", "."));
  return text.trim() && Number.isFinite(n) && n > 0 && n <= max ? n : null;
}

export const fmtQty = (n: number) => Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
