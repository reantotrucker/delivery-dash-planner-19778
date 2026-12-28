import { useEffect, useState } from "react";
import { chooseLabelPrinter } from "@/components/printing/LabelPrinterDialog";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCity, getActiveCompanyId } from "@/lib/company";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Loader2, Printer } from "lucide-react";

export interface InvoiceLabelTarget {
  clientName: string;
  address?: string | null;
  neighborhood?: string | null;
  city?: string | null;
  state?: string | null;
  cep?: string | null;
  nfeNumber?: string | null;
  volumes?: number | null;
  date?: string | null;
  driver?: string | null;
  plate?: string | null;
}

interface Props {
  target: InvoiceLabelTarget | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const InvoiceLabelDialog = ({ target, open, onOpenChange }: Props) => {
  const [volumes, setVolumes] = useState("");
  const [nfeNumber, setNfeNumber] = useState("");
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (!target) return;
    setVolumes(target.volumes && target.volumes > 0 ? String(target.volumes) : "1");
    setNfeNumber(target.nfeNumber || "");
  }, [target]);

  const print = async (format: "label" | "a4" = "label") => {
    if (!target) return;
    const qty = Number(volumes);
    if (!volumes || !Number.isInteger(qty) || qty < 1 || qty > 999) {
      toast.error("Informe uma quantidade de volumes inteira entre 1 e 999.");
      return;
    }
    setPrinting(true);
    try {
      const [{ createRoot }, mod] = await Promise.all([
        import("react-dom/client"),
        format === "a4" ? import("./EtiquetaVolumesA4Print") : import("./EtiquetaVolumesPrint"),
      ]);
      const PrintView = mod.default as any;
      const { data: company } = await supabase
        .from("companies")
        .select("name, legal_name, cnpj, address, neighborhood, city, state, cep, phone")
        .eq("id", getActiveCompanyId())
        .maybeSingle();

      const activeCity = getActiveCity();
      const data = {
        sender: (company || {}) as any,
        clientName: target.clientName,
        address: target.address || null,
        neighborhood: target.neighborhood || null,
        city: target.city || activeCity.city,
        state: target.state || activeCity.state,
        cep: target.cep || null,
        nfeNumber: nfeNumber.trim() || null,
        date: target.date || null,
        driver: target.driver || null,
        plate: target.plate || null,
        volumes: qty,
        boatInfo: null,
      };

      if (format === "label" && !(await chooseLabelPrinter(`Volumes — ${target.clientName}`, <PrintView data={data} />))) return;

      const iframe = document.createElement("iframe");
      iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
      document.body.appendChild(iframe);
      const idoc = iframe.contentDocument!;
      idoc.open();
      idoc.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>Etiquetas de volume — ${target.clientName}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap" rel="stylesheet">
<style>
  @page { size: ${format === "a4" ? "A4 landscape" : "100mm 50mm"}; margin: 0; }
  html, body { margin: 0; padding: 0; background: #FFFFFF; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  * { box-sizing: border-box; }
</style></head><body><div id="print-root"></div></body></html>`);
      idoc.close();

      const root = createRoot(idoc.getElementById("print-root")!);
      root.render(<PrintView data={data} />);
      await new Promise((r) => setTimeout(r, 500));
      try { await (idoc as any).fonts?.ready; } catch { /* fontes opcionais */ }
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => { root.unmount(); iframe.remove(); }, 1500);
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível imprimir");
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-1rem)] sm:max-w-md max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Etiqueta da entrega</DialogTitle>
          <DialogDescription>
            {target?.clientName} — etiquetas de 100x50 mm, uma por volume (1/N, 2/N...).
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="invoice-label-volumes">Quantidade de volumes</Label>
            <Input
              id="invoice-label-volumes"
              type="number"
              min={1}
              max={999}
              inputMode="numeric"
              value={volumes}
              onChange={(e) => setVolumes(e.target.value)}
              placeholder="Ex: 1"
            />
            <p className="text-[11px] text-muted-foreground">
              {target?.volumes && target.volumes > 0
                ? "Preenchido pela nota da Omie — pode ser corrigido manualmente."
                : "Informe a quantidade de volumes para imprimir."}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="invoice-label-nfe">Número da NF</Label>
            <Input
              id="invoice-label-nfe"
              value={nfeNumber}
              onChange={(e) => setNfeNumber(e.target.value)}
              placeholder="Ex: 00103135"
            />
          </div>
          <div className="flex gap-2">
            <Button className="flex-1 gap-2" onClick={() => print("label")} disabled={printing}>
              {printing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
              Etiqueta 100x50
            </Button>
            <Button variant="outline" className="flex-1 gap-2" onClick={() => print("a4")} disabled={printing}>
              {printing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
              Etiqueta A4
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};