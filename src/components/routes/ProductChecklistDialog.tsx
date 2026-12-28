import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useCompany } from "@/hooks/useCompany";
import { notifyRouteCheckChanged, setConferringRoute, useRouteConferring } from "@/hooks/useRouteConference";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Package, CheckCircle2, XCircle, User, ScanBarcode } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { useProductEans } from "@/hooks/useProductEans";
import { BarcodeScanDialog } from "@/components/conference/BarcodeScanDialog";
import { EanRefresh, EanTag } from "@/components/conference/EanInfo";
import { fmtQty, type ScanItem } from "@/lib/barcode";
import { unlockScanSound } from "@/lib/scanSound";
import { manausShort } from "@/lib/manausTime";

interface ProductChecklistDialogProps {
  routeId: string;
  clientName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface RouteProduct {
  id: string;
  route_id: string;
  name: string;
  code: string | null;
  family: string | null;
  quantity: number;
  unit: string | null;
  unit_value: number | null;
  total_value: number | null;
  checked: boolean;
  checked_at: string | null;
  checked_by: string | null;
  checked2: boolean;
  checked2_at: string | null;
  checked2_by: string | null;
  checked_by_name: string | null;
  checked2_by_name: string | null;
  checked_qty: number;
  checked2_qty: number;
}

export const ProductChecklistDialog = ({
  routeId,
  clientName,
  open,
  onOpenChange,
}: ProductChecklistDialogProps) => {
  const queryClient = useQueryClient();
  const { isAdmin, isMotorista } = useAuth();
  // Mesma regra do banco: só administrador e motorista conferem os produtos da rota
  const canCheck = isAdmin || isMotorista;
  const [scanStep, setScanStep] = useState<1 | 2 | null>(null);

  const { data: products = [], isLoading } = useQuery({
    queryKey: ["route-products", routeId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("route_products")
        .select("*")
        .eq("route_id", routeId)
        .order("created_at");
      if (error) throw error;
      return data as RouteProduct[];
    },
    enabled: open,
  });
  const eans = useProductEans(products.map((p) => p.code), open);

  const openScanner = (step: 1 | 2) => {
    unlockScanSound();
    setScanStep(step);
  };
  const scanItems: ScanItem[] = products.map((p) => ({
    key: p.id,
    name: p.name,
    code: p.code,
    ean: eans.eanOf(p.code),
    unit: p.unit,
    total: Number(p.quantity),
    done: Number(scanStep === 2 ? p.checked2_qty : p.checked_qty),
  }));
  const saveScan = async (item: ScanItem, qty: number) => {
    const { error } = await supabase.rpc("confer_route_product", { _product_id: item.key, _step: scanStep ?? 1, _qty: qty });
    if (error) throw error;
    notifyRouteCheckChanged();
    queryClient.invalidateQueries({ queryKey: ["profiles-for-checklist"] });
    queryClient.invalidateQueries({ queryKey: ["route-product-counts"] });
    await queryClient.invalidateQueries({ queryKey: ["route-products", routeId] });
  };

  const { data: currentUser } = useQuery({
    queryKey: ["current-user"],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      return user;
    },
    staleTime: Infinity,
  });

  const { data: myName = "" } = useQuery({
    queryKey: ["meu-nome", currentUser?.id],
    enabled: !!currentUser?.id,
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("full_name, email").eq("id", currentUser!.id).maybeSingle();
      return (data?.full_name && data.full_name.trim()) || data?.email || currentUser?.email || "";
    },
  });

  // Mostra aos outros usuários, em tempo real, que esta rota está em conferência (não bloqueia ninguém)
  const { companyId } = useCompany();
  useRouteConferring(companyId);
  useEffect(() => {
    if (!open || !currentUser?.id) return;
    setConferringRoute({ user_id: currentUser.id, nome: myName || currentUser.email || "Alguém", route_id: routeId });
    return () => setConferringRoute(null);
  }, [open, routeId, currentUser?.id, currentUser?.email, myName]);

  // Fetch profile names for all checked_by user ids (both checks)
  const allCheckedByIds = [
    ...new Set(
      products
        .flatMap(p => [p.checked_by, p.checked2_by])
        .filter(Boolean) as string[]
    ),
  ];
  const { data: profiles = [] } = useQuery({
    queryKey: ["profiles-for-checklist", allCheckedByIds],
    queryFn: async () => {
      if (allCheckedByIds.length === 0) return [];
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", allCheckedByIds);
      if (error) throw error;
      return data;
    },
    enabled: open && allCheckedByIds.length > 0,
  });

  const getCheckedByName = (userId: string | null) => {
    if (!userId) return null;
    if (currentUser && userId === currentUser.id) {
      return currentUser.user_metadata?.full_name || currentUser.email || "Usuário";
    }
    const profile = profiles.find(p => p.id === userId);
    return profile?.full_name || profile?.email || "Usuário";
  };

  const toggleCheck1 = useMutation({
    mutationFn: async ({ productId, checked }: { productId: string; checked: boolean }) => {
      const query = supabase
        .from("route_products")
        .update({
          checked,
          checked_at: checked ? new Date().toISOString() : null,
          checked_by: checked ? currentUser?.id ?? null : null,
          checked_by_name: checked ? myName || currentUser?.email || null : null,
          ...(checked ? {} : { checked_qty: 0 }),
        })
        .eq("id", productId);
      // Vários usuários podem separar ao mesmo tempo: vale quem marcou primeiro
      const { error } = await (checked ? query.eq("checked", false) : query);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["route-products", routeId] });
      queryClient.invalidateQueries({ queryKey: ["profiles-for-checklist"] });
      queryClient.invalidateQueries({ queryKey: ["route-product-counts"] });
      notifyRouteCheckChanged();
    },
    onError: () => {
      toast({ title: "Erro ao atualizar 1ª conferência", variant: "destructive" });
    },
  });

  const toggleCheck2 = useMutation({
    mutationFn: async ({ productId, checked2 }: { productId: string; checked2: boolean }) => {
      const { error } = await supabase
        .from("route_products")
        .update({
          checked2,
          checked2_at: checked2 ? new Date().toISOString() : null,
          checked2_by: checked2 ? currentUser?.id ?? null : null,
          checked2_by_name: checked2 ? myName || currentUser?.email || null : null,
          ...(checked2 ? {} : { checked2_qty: 0 }),
        })
        .eq("id", productId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["route-products", routeId] });
      queryClient.invalidateQueries({ queryKey: ["profiles-for-checklist"] });
      queryClient.invalidateQueries({ queryKey: ["route-product-counts"] });
      notifyRouteCheckChanged();
    },
    onError: () => {
      toast({ title: "Erro ao atualizar 2ª conferência", variant: "destructive" });
    },
  });

  const checked1Count = products.filter((p) => p.checked).length;
  const checked2Count = products.filter((p) => p.checked2).length;
  const totalCount = products.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-1rem)] max-w-lg max-h-[92dvh] flex flex-col p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Package className="w-5 h-5" />
            Conferência de Produtos
          </DialogTitle>
          <p className="text-sm text-muted-foreground">{clientName}</p>
          {totalCount > 0 && (
            <div className="space-y-1.5 mt-1">
              {/* 1ª Conferência - Verde */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-green-600 dark:text-green-400 w-24 shrink-0">
                  1ª Conf.
                </span>
                <span className="text-xs font-medium w-10 text-right">
                  {checked1Count}/{totalCount}
                </span>
                <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                  <div
                    className="h-full bg-green-500 transition-all duration-300 rounded-full"
                    style={{ width: `${totalCount > 0 ? (checked1Count / totalCount) * 100 : 0}%` }}
                  />
                </div>
              </div>
              {/* 2ª Conferência - Azul */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-blue-600 dark:text-blue-400 w-24 shrink-0">
                  2ª Conf.
                </span>
                <span className="text-xs font-medium w-10 text-right">
                  {checked2Count}/{totalCount}
                </span>
                <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-500 transition-all duration-300 rounded-full"
                    style={{ width: `${totalCount > 0 ? (checked2Count / totalCount) * 100 : 0}%` }}
                  />
                </div>
              </div>
            </div>
          )}
          {totalCount > 0 && canCheck && products.some((p) => eans.eanOf(p.code)) && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Button type="button" className="h-11 bg-green-600 text-white hover:bg-green-700" onClick={() => openScanner(1)}>
                <ScanBarcode className="w-4 h-4 mr-1.5" /> Ler · 1ª conf.
              </Button>
              <Button type="button" className="h-11 bg-blue-600 text-white hover:bg-blue-700" onClick={() => openScanner(2)}>
                <ScanBarcode className="w-4 h-4 mr-1.5" /> Ler · 2ª conf.
              </Button>
            </div>
          )}
          {totalCount > 0 && <EanRefresh eans={eans} />}
        </DialogHeader>

        {isLoading ? (
          <div className="py-8 text-center text-muted-foreground text-sm">Carregando produtos...</div>
        ) : products.length === 0 ? (
          <div className="py-8 text-center text-muted-foreground">
            <Package className="w-10 h-10 mx-auto mb-2 opacity-50" />
            <p className="text-sm">Nenhum produto cadastrado para esta rota</p>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="space-y-2">
              {products.map((product) => {
                const bothChecked = product.checked && product.checked2;
                const ean = eans.eanOf(product.code);
                const borderClass = bothChecked
                  ? "border-blue-500 bg-blue-500/10"
                  : product.checked
                    ? "border-green-500 bg-green-500/10"
                    : "border-red-500 bg-red-500/10";

                return (
                  <div
                    key={product.id}
                    data-testid="rota-produto"
                    className={`p-3 rounded-lg border transition-all duration-200 ${borderClass}`}
                  >
                    {/* Product info */}
                    <div className="flex-1 min-w-0 mb-2">
                      <p className="text-sm font-medium break-words">
                        {product.name}
                      </p>
                      <div className="flex items-center justify-between mt-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {product.code && (
                            <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-muted text-foreground/80">
                              {product.code}
                            </span>
                          )}
                          {product.family && (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                              {product.family}
                            </span>
                          )}
                          <EanTag ean={ean} loading={eans.loading} />
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-semibold text-sm">
                            {product.quantity} {product.unit}
                          </span>
                          {product.unit_value != null && (
                            <span className="text-xs text-muted-foreground ml-2">
                              R$ {Number(product.unit_value).toFixed(2)} un.
                            </span>
                          )}
                          {product.total_value != null && (
                            <span className="text-xs font-medium text-primary ml-2">
                              R$ {Number(product.total_value).toFixed(2)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Two check buttons */}
                    <div className="flex gap-2 mt-2">
                      <StepButton
                        label="1ª Conf."
                        tone="green"
                        checked={product.checked}
                        done={Number(product.checked_qty)}
                        total={Number(product.quantity)}
                        by={product.checked_by_name || getCheckedByName(product.checked_by)}
                        at={product.checked_at}
                        scan={!!ean}
                        disabled={!canCheck || eans.loading || toggleCheck1.isPending}
                        onMark={() => (ean ? openScanner(1) : toggleCheck1.mutate({ productId: product.id, checked: true }))}
                        onClear={() => toggleCheck1.mutate({ productId: product.id, checked: false })}
                      />
                      <StepButton
                        label="2ª Conf."
                        tone="blue"
                        checked={product.checked2}
                        done={Number(product.checked2_qty)}
                        total={Number(product.quantity)}
                        by={product.checked2_by_name || getCheckedByName(product.checked2_by)}
                        at={product.checked2_at}
                        scan={!!ean}
                        disabled={!canCheck || eans.loading || toggleCheck2.isPending}
                        onMark={() => (ean ? openScanner(2) : toggleCheck2.mutate({ productId: product.id, checked2: true }))}
                        onClear={() => toggleCheck2.mutate({ productId: product.id, checked2: false })}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} className="w-full">
            OK
          </Button>
        </DialogFooter>

        <BarcodeScanDialog
          open={scanStep !== null}
          onOpenChange={(o) => !o && setScanStep(null)}
          stage={scanStep === 2 ? "2ª conferência" : "1ª conferência"}
          items={scanItems}
          onConfirm={saveScan}
        />
      </DialogContent>
    </Dialog>
  );
};

const TONES = {
  green: { on: "border-green-500 bg-green-500/20 text-green-700 dark:text-green-400", hover: "hover:border-green-400", icon: "text-green-500" },
  blue: { on: "border-blue-500 bg-blue-500/20 text-blue-700 dark:text-blue-400", hover: "hover:border-blue-400", icon: "text-blue-500" },
};

interface StepButtonProps {
  label: string;
  tone: keyof typeof TONES;
  checked: boolean;
  done: number;
  total: number;
  by: string | null;
  at: string | null;
  /** Produto com EAN: marcar abre o leitor */
  scan: boolean;
  disabled: boolean;
  onMark: () => void;
  onClear: () => void;
}

/** Uma etapa da conferência de um produto: quantidade conferida, quem conferiu e a hora. */
function StepButton({ label, tone, checked, done, total, by, at, scan, disabled, onMark, onClear }: StepButtonProps) {
  const t = TONES[tone];
  const partial = !checked && done > 0;
  const Icon = checked ? CheckCircle2 : scan ? ScanBarcode : XCircle;
  return (
    <div className="flex-1 min-w-0">
      <button
        type="button"
        aria-pressed={checked}
        disabled={disabled}
        onClick={checked ? onClear : onMark}
        className={`w-full flex items-center gap-2 p-2 rounded-md border transition-all text-xs font-medium disabled:cursor-not-allowed ${
          checked ? t.on : `border-muted bg-muted/30 text-muted-foreground ${t.hover}`
        }`}
      >
        <Icon className={`w-4 h-4 shrink-0 ${checked ? t.icon : "text-muted-foreground"}`} />
        <div className="text-left min-w-0">
          <div>
            {label} · <span className="tabular-nums">{fmtQty(done)} de {fmtQty(total)}</span>
          </div>
          {(checked || partial) && by && (
            <div className="flex items-center gap-1 mt-0.5">
              <User className="w-3 h-3 shrink-0" />
              <span className="truncate">{by}</span>
            </div>
          )}
          {(checked || partial) && at && <div className="mt-0.5 font-normal">{manausShort(at)}</div>}
        </div>
      </button>
      {partial && (
        <button type="button" disabled={disabled} onClick={onClear} className="mt-1 text-xs text-muted-foreground underline underline-offset-2 disabled:opacity-50">
          Zerar contagem
        </button>
      )}
    </div>
  );
}
