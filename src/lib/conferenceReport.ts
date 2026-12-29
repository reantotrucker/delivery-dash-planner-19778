export type ConferencePeriod = "hoje" | "mes" | "tudo";

export type ConferenceReportRow = {
  company_id: string;
  company_name: string;
  company_slug: string;
  driver_id: string | null;
  driver_name: string | null;
  total: number;
  conferred: number;
  without_products: number;
};

export type ConferenceTotals = { total: number; conferred: number; pending: number; withoutProducts: number; percent: number };
export type DriverConference = ConferenceTotals & { id: string | null; name: string; position: number | null };
export type CompanyConference = ConferenceTotals & { id: string; name: string; drivers: DriverConference[] };

/** Intervalo de datas da rota (yyyy-MM-dd) para o período; null = sem limite. */
export function periodRange(period: ConferencePeriod, today: string): { from: string | null; to: string | null } {
  if (period === "tudo") return { from: null, to: null };
  if (period === "hoje") return { from: today, to: today };
  const [y, m] = today.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const month = today.slice(0, 7);
  return { from: `${month}-01`, to: `${month}-${lastDay}` };
}

const totals = (total: number, conferred: number, withoutProducts: number): ConferenceTotals => ({
  total,
  conferred,
  pending: total - conferred,
  withoutProducts,
  percent: total ? (conferred / total) * 100 : 0,
});

/** Agrupa por empresa e ordena os motoristas pelo percentual conferido. Rotas sem motorista ficam no fim, fora do ranking. */
export function buildConferenceReport(rows: ConferenceReportRow[]): CompanyConference[] {
  const byCompany = new Map<string, ConferenceReportRow[]>();
  for (const row of rows) byCompany.set(row.company_id, [...(byCompany.get(row.company_id) ?? []), row]);

  return [...byCompany.values()].map((list) => {
    const active = list.filter((r) => r.total > 0);
    const sum = (key: "total" | "conferred" | "without_products") => active.reduce((n, r) => n + r[key], 0);
    const drivers = active
      .map((r) => ({
        ...totals(r.total, r.conferred, r.without_products),
        id: r.driver_id,
        name: r.driver_id ? r.driver_name ?? "Motorista removido" : "Sem motorista",
        position: null as number | null,
      }))
      .sort(
        (a, b) =>
          Number(a.id === null) - Number(b.id === null) ||
          b.percent - a.percent ||
          b.conferred - a.conferred ||
          a.name.localeCompare(b.name, "pt-BR")
      )
      .map((d, i) => ({ ...d, position: d.id === null ? null : i + 1 }));

    return {
      ...totals(sum("total"), sum("conferred"), sum("without_products")),
      id: list[0].company_id,
      name: list[0].company_name,
      drivers,
    };
  });
}

export const formatPercent = (value: number) =>
  `${value.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
