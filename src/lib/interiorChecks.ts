// Conferência dos produtos da Entrega para interior (por leitura ou arrastando).

export interface InteriorCheck {
  produto_id: string;
  cycle: string;
  quantity_checked: number;
  checked_by_name: string;
  checked_at: string;
}

/**
 * Rodada da conferência: "Refazer conferência" começa do zero. Depois de salvar, o pedido
 * deixa de trazer a data da reabertura; vale então a rodada mais recente já registrada.
 */
export function checkCycle(reabertoEm: string | null | undefined, rows: Pick<InteriorCheck, "cycle">[]) {
  return reabertoEm || rows.reduce((last, r) => (r.cycle > last ? r.cycle : last), "");
}

/** Quantidade conferida, limitada ao total, e se o produto está completo. */
export function checkProgress(check: Pick<InteriorCheck, "quantity_checked"> | undefined, total: number) {
  const done = Math.min(Number(check?.quantity_checked ?? 0), Math.max(0, total));
  return { done, complete: total > 0 && done >= total };
}
