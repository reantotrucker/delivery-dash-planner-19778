import { useCallback, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCompany } from "@/hooks/useCompany";
import { cleanEan } from "@/lib/barcode";

type EanResult = { eans: Record<string, string>; failed: string[] };

async function fetchEans(companyId: string, codes: string[], forceRefresh: boolean): Promise<EanResult> {
  const out: EanResult = { eans: {}, failed: [] };
  for (let i = 0; i < codes.length; i += 200) {
    const { data, error } = await supabase.functions.invoke("omie-invoices", {
      body: { action: "product_eans", companyId, codes: codes.slice(i, i + 200), forceRefresh },
    });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    Object.assign(out.eans, data.eans);
    out.failed.push(...(data.failed ?? []));
  }
  return out;
}

/**
 * EAN dos produtos, direto do cadastro da Omie. É consultado de novo sempre que a lista
 * abre, então um EAN cadastrado depois passa a valer. Falha da Omie libera o toque.
 */
export function useProductEans(productCodes: (string | null | undefined)[], enabled: boolean) {
  const { companyId } = useCompany();
  const queryClient = useQueryClient();
  const key = [...new Set(productCodes.map((c) => (c ?? "").trim()).filter(Boolean))].sort().join("\n");
  const codes = useMemo(() => (key ? key.split("\n") : []), [key]);
  const queryKey = ["product-eans", companyId, key];

  const query = useQuery({
    queryKey,
    enabled: enabled && !!companyId && codes.length > 0,
    staleTime: 60_000,
    retry: 1,
    queryFn: () => fetchEans(companyId!, codes, false),
  });
  const refresh = useMutation({
    mutationFn: () => fetchEans(companyId!, codes, true),
    onSuccess: (data) => queryClient.setQueryData(queryKey, data),
  });

  const eans = query.data?.eans;
  const eanOf = useCallback((code: string | null | undefined) => cleanEan(eans?.[(code ?? "").trim()]), [eans]);
  return {
    eanOf,
    loading: query.isLoading,
    failed: query.isError || (query.data?.failed.length ?? 0) > 0,
    refresh: refresh.mutateAsync,
    refreshing: refresh.isPending,
  };
}
