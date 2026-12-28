import { AlertTriangle, Loader2, RefreshCw, ScanBarcode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import type { useProductEans } from "@/hooks/useProductEans";

type Eans = ReturnType<typeof useProductEans>;

/** Mostra se o produto é conferido por leitura (com o EAN) ou por toque. */
export function EanTag({ ean, loading }: { ean: string | null; loading: boolean }) {
  if (loading) return <span className="text-[10px] text-muted-foreground">Consultando EAN…</span>;
  return ean ? (
    <span className="inline-flex items-center gap-1 rounded border border-primary/40 px-1.5 py-0.5 text-[10px] font-medium text-primary">
      <ScanBarcode className="h-3 w-3" /> {ean}
    </span>
  ) : (
    <span className="inline-block whitespace-nowrap rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">Sem EAN · por toque</span>
  );
}

/** Consulta de novo o cadastro da Omie para achar EAN cadastrado depois. */
export function EanRefresh({ eans }: { eans: Eans }) {
  const update = async () => {
    try {
      const r = await eans.refresh();
      if (r.failed.length) toast.error("A Omie não respondeu agora. Tente de novo em instantes.");
      else toast.success("Códigos de barras atualizados pela Omie");
    } catch {
      toast.error("A Omie não respondeu agora. Tente de novo em instantes.");
    }
  };
  return (
    <div className="space-y-1.5">
      <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-xs" disabled={eans.refreshing || eans.loading} onClick={update}>
        {eans.refreshing || eans.loading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
        Atualizar EAN pela Omie
      </Button>
      {eans.failed && (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" />
          Não consegui consultar todos os códigos na Omie. Enquanto isso, a conferência por toque está liberada.
        </p>
      )}
    </div>
  );
}
