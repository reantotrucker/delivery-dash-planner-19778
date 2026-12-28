import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { checkCycle, type InteriorCheck } from "@/lib/interiorChecks";

/** Produtos conferidos do pedido, iguais para toda a empresa (quem conferiu e a hora vêm do banco). */
export function useInteriorChecks(companyId: string | null | undefined, pedidoId: string | undefined, reabertoEm: string | null | undefined) {
  const queryClient = useQueryClient();
  const queryKey = ["interior-checks", companyId, pedidoId];
  const { data, isError } = useQuery({
    queryKey,
    enabled: !!companyId && !!pedidoId,
    refetchInterval: 10_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("interior_item_checks")
        .select("produto_id, cycle, quantity_checked, checked_by_name, checked_at")
        .eq("company_id", companyId!)
        .eq("pedido_id", pedidoId!)
        .order("checked_at", { ascending: false });
      if (error) throw error;
      return data as InteriorCheck[];
    },
  });

  const cycle = checkCycle(reabertoEm, data ?? []);
  const checks = useMemo(
    () => new Map((data ?? []).filter((r) => r.cycle === cycle).map((r) => [r.produto_id, r])),
    [data, cycle],
  );
  const reload = () => queryClient.invalidateQueries({ queryKey });

  /** Soma a quantidade conferida, até o total. */
  const confer = async (produtoId: string, qty: number, total: number) => {
    const { error } = await supabase.rpc("confer_interior_item", {
      _company_id: companyId!, _pedido_id: pedidoId!, _cycle: cycle, _produto_id: produtoId, _qty: qty, _total: total,
    });
    if (error) throw error;
    await reload();
  };
  const clear = async (produtoId: string) => {
    const { error } = await supabase
      .from("interior_item_checks")
      .delete()
      .eq("company_id", companyId!)
      .eq("pedido_id", pedidoId!)
      .eq("cycle", cycle)
      .eq("produto_id", produtoId);
    if (error) throw error;
    await reload();
  };

  return { checks, ready: !!data, failed: isError && !data, confer, clear };
}
