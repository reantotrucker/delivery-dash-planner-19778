/** Texto sem acentos, em minúsculas e com espaços simples, para comparar buscas */
export const normalizeSearch = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/**
 * Busca da Entrega para interior: cada palavra digitada precisa aparecer em algum
 * dos campos (número do pedido, nome do cliente, nome fantasia), sem diferenciar
 * maiúsculas/minúsculas nem acentos. Busca vazia aceita tudo.
 */
export const matchesInteriorSearch = (query: string, fields: unknown[]) => {
  const words = normalizeSearch(query).replace(/^#/, "").split(" ").filter(Boolean);
  if (!words.length) return true;
  const hay = fields.map(normalizeSearch).join(" \n ");
  return words.every((w) => hay.includes(w));
};
