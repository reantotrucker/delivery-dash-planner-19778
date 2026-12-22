import { supabase } from "@/integrations/supabase/client";
import type { Chamado } from "../../supabase/functions/_shared/chamadoRoute";

export type { Chamado };
export {
  CHAMADO_DEFAULTS,
  chamadoEndereco,
  chamadoEquipamento,
} from "../../supabase/functions/_shared/chamadoRoute";

/** Chama a função autenticada que fala com o Service Order Perfect. */
export async function technicalCallsRequest<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("chamados-tecnicos", { body });
  if (error) {
    let msg = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx && typeof ctx.json === "function") {
        const j = await ctx.json();
        msg = j?.error || msg;
      }
    } catch {
      /* mantém a mensagem original */
    }
    throw new Error(msg);
  }
  return data as T;
}
