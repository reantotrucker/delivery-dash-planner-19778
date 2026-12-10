// Volumes de uma NF-e da Omie, usados na janela "Volumes da entrega" das rotas.

const positive = (n: unknown) => {
  const v = Math.round(Number(n));
  return Number.isFinite(v) && v > 0 ? v : null;
};

/** Soma de transp.vol[].qVol da nota; null quando a nota não informa volumes. */
export function sumNfVolumes(nf: any): number | null {
  const vol = nf?.transp?.vol;
  if (!Array.isArray(vol)) return null;
  return positive(vol.reduce((sum: number, v: any) => sum + (Number(v?.qVol) || 0), 0));
}

/**
 * Volumes da nota: transp.vol[].qVol; a consulta de NF da Omie nem sempre devolve
 * esse bloco, então cai para os volumes do frete do pedido que gerou a nota.
 */
export function resolveNfVolumes(nf: any, pedidoFrete?: any): number | null {
  return sumNfVolumes(nf) ?? positive(pedidoFrete?.quantidade_volumes);
}

/** Número da NF guardado na rota (campo próprio ou "NF 123" na observação), só dígitos. */
export function routeNfNumber(nfeNumber?: string | null, observation?: string | null): string {
  const raw = (nfeNumber || "").trim() || (observation?.match(/NF\s*[:\-]?\s*([0-9.]+)/i)?.[1] ?? "");
  return raw.replace(/\D/g, "");
}
