export type RouteProductRow = {
  checked: boolean;
  checked2?: boolean | null;
  checked_at?: string | null;
  checked_by_name?: string | null;
};

export type RouteCardState = { kind: "conferindo" | "separado"; label: string } | null;

export type RouteProductSummary = {
  total: number;
  checked: number;
  checked2: number;
  /** Todos os produtos têm a 1ª conferência */
  separated: boolean;
  /** Quem marcou primeiro (menor horário da 1ª conferência) */
  separatedBy: string | null;
};

export const ROUTE_STATE_TOKEN = { conferindo: "--route-conferring", separado: "--route-separated" } as const;

export function summarizeRouteProducts(rows: RouteProductRow[]): RouteProductSummary {
  const done = rows.filter((r) => r.checked);
  const first = done
    .filter((r) => r.checked_at && r.checked_by_name?.trim())
    .sort((a, b) => new Date(a.checked_at!).getTime() - new Date(b.checked_at!).getTime())[0];
  const separated = rows.length > 0 && done.length === rows.length;
  return {
    total: rows.length,
    checked: done.length,
    checked2: rows.filter((r) => r.checked2).length,
    separated,
    separatedBy: separated ? first?.checked_by_name?.trim() ?? null : null,
  };
}

/** Separado (verde) vale mais que em conferência (amarelo). */
export function routeCardState(summary: RouteProductSummary | undefined, conferring: string[] = []): RouteCardState {
  if (summary?.separated) return { kind: "separado", label: summary.separatedBy ? `Separado por ${summary.separatedBy}` : "Separado" };
  if (conferring.length) return { kind: "conferindo", label: `Em conferência por ${conferring.join(", ")}` };
  return null;
}

/** Agrupa, por rota, os nomes de quem está com a conferência aberta (sem repetir o mesmo usuário). */
export function conferringByRoute(presences: { user_id: string; nome: string; route_id: string | null }[]): Record<string, string[]> {
  const seen = new Set<string>();
  const out: Record<string, string[]> = {};
  for (const p of presences) {
    if (!p?.route_id || seen.has(`${p.route_id}|${p.user_id}`)) continue;
    seen.add(`${p.route_id}|${p.user_id}`);
    (out[p.route_id] ||= []).push(p.nome || "Alguém");
  }
  return out;
}
