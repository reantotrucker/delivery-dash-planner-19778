// Recebe do Service Order Perfect uma O.S. em "Chamado técnico" e cria a rota na Stock 360.
// Chamado de fora do app: o chamador é validado pela chave compartilhada LOGISTICA_API_KEY.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { CHAMADO_DEFAULTS, chamadoRouteFields, chamadoRouteWhen } from "../_shared/chamadoRoute.ts";

const texto = (max: number) => z.union([z.string(), z.number()]).transform((v) => String(v)).pipe(z.string().max(max)).nullish();

const BodySchema = z.object({
  os_id: z.union([z.string(), z.number()]).transform((v) => String(v).trim()).pipe(z.string().min(1).max(100)),
  numero: z.union([z.string(), z.number()]).transform((v) => String(v).trim()).pipe(z.string().min(1).max(50)),
  equipamento: texto(300),
  marca: texto(150),
  modelo: texto(150),
  enviado_por: texto(200),
  cliente: z.object({
    nome_razao: z.string().trim().min(1).max(300),
    endereco: texto(300),
    numero: texto(30),
    complemento: texto(150),
    bairro: texto(150),
    cidade: texto(150),
    cep: texto(20),
  }),
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function chaveConfere(recebida: string, esperada: string) {
  const a = new TextEncoder().encode(recebida);
  const b = new TextEncoder().encode(esperada);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);

  try {
    const esperada = Deno.env.get("LOGISTICA_API_KEY");
    if (!esperada) return json({ error: "Chave de integração não configurada" }, 500);
    const recebida = req.headers.get("x-api-key") ?? "";
    if (!recebida || !chaveConfere(recebida, esperada)) return json({ error: "Não autorizado" }, 401);

    const parsed = BodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: "Dados inválidos", fields: parsed.error.flatten().fieldErrors }, 400);
    const os = parsed.data;

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: stock } = await supabase.from("companies").select("id").eq("slug", "stock360").maybeSingle();
    if (!stock?.id) return json({ error: "Empresa Stock 360 não encontrada" }, 500);
    const companyId = stock.id as string;

    const jaEnviado = async () => {
      const { data } = await supabase
        .from("technical_call_routes")
        .select("route_id, sent_at")
        .eq("company_id", companyId)
        .eq("os_id", os.os_id)
        .maybeSingle();
      return data;
    };
    const antes = await jaEnviado();
    if (antes) {
      return json({ error: "Esta O.S. já foi enviada para Rotas", code: "JA_ENVIADO", route_id: antes.route_id, sent_at: antes.sent_at }, 409);
    }

    const [drv, veh, pay] = await Promise.all([
      supabase.from("drivers").select("id").eq("company_id", companyId).ilike("name", CHAMADO_DEFAULTS.driverName).order("id").limit(1),
      supabase.from("vehicles").select("id").eq("company_id", companyId).eq("plate_normalized", CHAMADO_DEFAULTS.vehiclePlate).order("id").limit(1),
      supabase.from("payment_methods").select("id").eq("company_id", companyId).ilike("name", CHAMADO_DEFAULTS.paymentMethodName).order("id").limit(1),
    ]);
    const faltando = [
      !drv.data?.[0] && `motorista ${CHAMADO_DEFAULTS.driverName}`,
      !veh.data?.[0] && `veículo ${CHAMADO_DEFAULTS.vehiclePlate}`,
      !pay.data?.[0] && `forma de pagamento ${CHAMADO_DEFAULTS.paymentMethodName}`,
    ].filter(Boolean);
    if (faltando.length) {
      return json({ error: `Cadastro não encontrado na Logística: ${faltando.join(", ")}`, code: "CADASTRO_FALTANDO" }, 422);
    }

    const f = chamadoRouteFields({ id: os.os_id, numero: os.numero, equipamento: os.equipamento, marca: os.marca, modelo: os.modelo, cliente: os.cliente });
    const when = chamadoRouteWhen();
    const { data: routeId, error: rpcErr } = await supabase.rpc("send_technical_call_to_route", {
      _company_id: companyId,
      _os_id: os.os_id,
      _os_numero: os.numero,
      _client: f.client,
      _address: f.address,
      _neighborhood: f.neighborhood,
      _city: f.city,
      _cep: f.cep,
      _observation: f.observation,
      _date: when.date,
      _period: when.period,
      _driver_id: drv.data![0].id,
      _vehicle_id: veh.data![0].id,
      _payment_method_id: pay.data![0].id,
    });
    if (rpcErr) {
      if (rpcErr.code === "23505") {
        const row = await jaEnviado();
        return json({ error: "Esta O.S. já foi enviada para Rotas", code: "JA_ENVIADO", route_id: row?.route_id ?? null }, 409);
      }
      console.error("send_technical_call_to_route", rpcErr);
      return json({ error: "Não foi possível criar a rota" }, 500);
    }

    const origem = `Service Order Perfect${os.enviado_por?.trim() ? ` · ${os.enviado_por.trim()}` : ""}`.slice(0, 250);
    await supabase.from("technical_call_routes").update({ sent_by_name: origem }).eq("company_id", companyId).eq("os_id", os.os_id);

    return json({ success: true, route_id: routeId, date: when.date, period: when.period });
  } catch (e) {
    console.error("logistica-criar-rota error", e);
    return json({ error: "Erro ao criar a rota" }, 500);
  }
});
