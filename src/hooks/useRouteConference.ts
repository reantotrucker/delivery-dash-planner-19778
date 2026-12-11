import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCompany } from "@/hooks/useCompany";
import {
  conferringByRoute,
  routeCardState,
  summarizeRouteProducts,
  type RouteCardState,
  type RouteProductRow,
  type RouteProductSummary,
} from "@/lib/routeConference";

type Meta = { user_id: string; nome: string; route_id: string | null };

// Uma única sala por empresa, compartilhada por todas as telas abertas na página.
const store = {
  companyId: "",
  channel: null as ReturnType<typeof supabase.channel> | null,
  users: 0,
  map: {} as Record<string, string[]>,
  listeners: new Set<() => void>(),
  bells: new Set<() => void>(),
  tracked: null as Meta | null,
  wasSubscribed: false,
};

const ring = () => store.bells.forEach((b) => b());
const emit = () => store.listeners.forEach((l) => l());

function join(companyId: string) {
  if (store.channel && store.companyId === companyId) {
    store.users++;
    return;
  }
  if (store.channel) supabase.removeChannel(store.channel);
  store.companyId = companyId;
  store.users = 1;
  store.map = {};
  store.wasSubscribed = false;
  const ch = supabase.channel(`rotas-conferencia-${companyId}`);
  ch.on("presence", { event: "sync" }, () => {
    store.map = conferringByRoute(Object.values(ch.presenceState<Meta>()).flat());
    emit();
  })
    .on("broadcast", { event: "check" }, ring)
    .subscribe((status) => {
      if (status !== "SUBSCRIBED") return;
      if (store.tracked) ch.track(store.tracked);
      // Avisos perdidos durante uma queda não são reenviados: recarrega ao reconectar
      if (store.wasSubscribed) ring();
      store.wasSubscribed = true;
    });
  store.channel = ch;
}

function leave(companyId: string) {
  if (store.companyId !== companyId || !store.channel) return;
  store.users--;
  if (store.users > 0) return;
  supabase.removeChannel(store.channel);
  store.channel = null;
  store.map = {};
  emit();
}

/** Informa aos outros usuários qual rota este usuário está conferindo (null = nenhuma). */
export function setConferringRoute(meta: Meta | null) {
  store.tracked = meta;
  if (!store.channel) return;
  if (meta) store.channel.track(meta);
  else store.channel.untrack();
}

/** Avisa os outros usuários de que uma conferência mudou (sem enviar dados). */
export function notifyRouteCheckChanged() {
  store.channel?.send({ type: "broadcast", event: "check", payload: {} });
}

const subscribe = (l: () => void) => {
  store.listeners.add(l);
  return () => { store.listeners.delete(l); };
};

/** Quem está com a conferência de cada rota aberta agora (tempo real, nada é gravado e nada é bloqueado). */
export function useRouteConferring(companyId: string | null | undefined) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!companyId) return;
    join(companyId);
    const bell = () => {
      queryClient.invalidateQueries({ queryKey: ["route-product-counts"] });
      queryClient.invalidateQueries({ queryKey: ["route-products"] });
    };
    store.bells.add(bell);
    return () => {
      store.bells.delete(bell);
      leave(companyId);
    };
  }, [companyId, queryClient]);
  return useSyncExternalStore(subscribe, () => store.map);
}

export type RouteCardInfo = RouteProductSummary & { state: RouteCardState };

/** Progresso das conferências e situação (em conferência / separado / conferido) de cada rota. */
export function useRouteCardStates(routeIds: string[]): Record<string, RouteCardInfo> {
  const { companyId } = useCompany();
  const conferring = useRouteConferring(companyId);
  const key = [...new Set(routeIds)].sort().join(",");
  const ids = useMemo(() => (key ? key.split(",") : []), [key]);

  const { data: rows } = useQuery({
    queryKey: ["route-product-counts", ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const byRoute: Record<string, RouteProductRow[]> = {};
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from("route_products")
          .select("route_id, checked, checked2, checked_at, checked_by_name, checked2_at, checked2_by_name")
          .in("route_id", ids)
          .order("id")
          .range(from, from + 999);
        if (error) throw error;
        (data ?? []).forEach((p) => (byRoute[p.route_id] ||= []).push(p));
        if ((data ?? []).length < 1000) break;
      }
      return byRoute;
    },
  });

  return useMemo(() => {
    const out: Record<string, RouteCardInfo> = {};
    for (const id of ids) {
      const summary = summarizeRouteProducts(rows?.[id] ?? []);
      out[id] = { ...summary, state: routeCardState(summary, conferring[id]) };
    }
    return out;
  }, [ids, rows, conferring]);
}
