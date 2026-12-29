import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { ClipboardCheck, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { manausToday } from "@/lib/manausTime";
import { buildConferenceReport, formatPercent, periodRange, type CompanyConference, type ConferencePeriod } from "@/lib/conferenceReport";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const PERIODS: { value: ConferencePeriod; label: string }[] = [
  { value: "hoje", label: "Hoje" },
  { value: "mes", label: "Mês atual" },
  { value: "tudo", label: "Todo o histórico" },
];

const number = (n: number) => n.toLocaleString("pt-BR");

function CompanySection({ company }: { company: CompanyConference }) {
  const figures = [
    { label: "Pedidos", value: company.total, className: "" },
    { label: "Conferidos", value: company.conferred, className: "text-success" },
    { label: "Não conferidos", value: company.pending, className: "text-destructive" },
  ];

  return (
    <section aria-label={company.name} className="bg-card border border-border rounded-xl overflow-hidden">
      <div className="p-4 space-y-3">
        <h2 className="text-lg font-bold">{company.name}</h2>
        <dl className="grid grid-cols-3 gap-2">
          {figures.map((f) => (
            <div key={f.label} className="flex flex-col-reverse">
              <dt className="text-xs text-muted-foreground">{f.label}</dt>
              <dd className={`text-2xl font-bold tabular-nums ${f.className}`}>{number(f.value)}</dd>
            </div>
          ))}
        </dl>
        <div className="flex items-center gap-3">
          <Progress value={company.percent} className="h-2 flex-1" aria-label={`Percentual conferido de ${company.name}`} />
          <span className="font-bold tabular-nums">{formatPercent(company.percent)}</span>
        </div>
        {company.withoutProducts > 0 && (
          <p className="text-xs text-muted-foreground">
            Dos não conferidos, {number(company.withoutProducts)} não {company.withoutProducts === 1 ? "tem" : "têm"} produtos cadastrados na rota.
          </p>
        )}
      </div>

      {company.drivers.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-muted-foreground">Nenhum pedido no período.</p>
      ) : (
        <Table className="border-t border-border">
          <TableHeader>
            <TableRow>
              <TableHead className="px-2 sm:px-4">#</TableHead>
              <TableHead className="px-2 sm:px-4">Motorista</TableHead>
              <TableHead className="px-2 sm:px-4 text-right">Pedidos</TableHead>
              <TableHead className="px-2 sm:px-4 text-right">Conf.</TableHead>
              <TableHead className="px-2 sm:px-4 text-right">Não conf.</TableHead>
              <TableHead className="px-2 sm:px-4 text-right">%</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {company.drivers.map((d) => (
              <TableRow key={d.id ?? "sem-motorista"}>
                <TableCell className="px-2 sm:px-4 font-bold tabular-nums">{d.position ? `${d.position}º` : "–"}</TableCell>
                <TableCell className={`px-2 sm:px-4 font-medium ${d.id ? "" : "text-muted-foreground"}`}>{d.name}</TableCell>
                <TableCell className="px-2 sm:px-4 text-right tabular-nums">{number(d.total)}</TableCell>
                <TableCell className="px-2 sm:px-4 text-right tabular-nums text-success">{number(d.conferred)}</TableCell>
                <TableCell className="px-2 sm:px-4 text-right tabular-nums text-destructive">{number(d.pending)}</TableCell>
                <TableCell className="px-2 sm:px-4 text-right tabular-nums font-bold">{formatPercent(d.percent)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}

export default function ConferenceReport() {
  const [params, setParams] = useSearchParams();
  const period = PERIODS.find((p) => p.value === params.get("periodo"))?.value ?? "hoje";
  const { from, to } = periodRange(period, manausToday());

  // gcTime 0: os números são sempre recalculados ao abrir a página ou trocar o período.
  const { data: companies = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["conference-report", from, to],
    gcTime: 0,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("conference_report", {
        p_from: from ?? undefined,
        p_to: to ?? undefined,
      });
      if (error) throw error;
      return buildConferenceReport(data ?? []);
    },
  });

  return (
    <div className="p-4 lg:p-6 space-y-4 max-w-6xl mx-auto">
      <header className="space-y-1">
        <h1 className="text-xl lg:text-2xl font-bold flex items-center gap-2">
          <ClipboardCheck className="w-6 h-6 text-primary" />
          Relatório de conferência
        </h1>
        <p className="text-sm text-muted-foreground">
          Conferido = todos os produtos da rota com a 2ª conferência. O período usa a data da rota.
        </p>
      </header>

      <div role="group" aria-label="Período" className="flex flex-wrap gap-2">
        {PERIODS.map((p) => (
          <Button
            key={p.value}
            size="sm"
            variant={period === p.value ? "default" : "outline"}
            aria-pressed={period === p.value}
            onClick={() =>
              setParams((prev) => {
                const next = new URLSearchParams(prev);
                next.set("periodo", p.value);
                return next;
              }, { replace: true })
            }
          >
            {p.label}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" /> Calculando…
        </p>
      ) : isError ? (
        <div role="alert" className="space-y-2 text-sm">
          <p>Não foi possível calcular o relatório.</p>
          <Button size="sm" variant="outline" onClick={() => refetch()}>Tentar de novo</Button>
        </div>
      ) : (
        <div className="space-y-4">
          {companies.map((c) => <CompanySection key={c.id} company={c} />)}
        </div>
      )}
    </div>
  );
}
