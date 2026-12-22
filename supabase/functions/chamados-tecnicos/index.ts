// Chamados técnicos do Service Order Perfect: lista as O.S. ainda não enviadas e cria a rota.
// A chave LOGISTICA_API_KEY fica só aqui; o navegador nunca a vê.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import {
  CHAMADO_DEFAULTS,
  type Chamado,
  chamadoRouteFields,
  chamadoRouteWhen,
  chamadosPendentes,
} from "../_shared/chamadoRoute.ts";

const UPSTREAM = "https://fdiqmdmqirinuqtoicta.supabase.co/functions/v1/logistica-chamados";
const DIAS = 365;

const BodySchema = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("listar") }),
  z.object({ acao: z.literal("enviar"), os_id: z.string().trim().min(1).max(100) }),
]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Não autenticado" }, 401);
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: claimsData, error: claimsErr } = await supabase.auth.getClaims(authHeader.replace("Bearer ", ""));
    const userId = claimsData?.claims?.sub as string | undefined;
    if (claimsErr || !userId) return json({ error: "Não autenticado" }, 401);

    const parsed = BodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: "Pedido inválido", fields: parsed.error.flatten().fieldErrors }, 400);
    const body = parsed.data;

    // Somente administradores (quem cria e distribui rotas) da Stock 360
    const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    if (!isAdmin) return json({ error: "Somente o administrador acessa os chamados técnicos" }, 403);
    const { data: stock } = await supabase.from("companies").select("id").eq("slug", "stock360").maybeSingle();
    if (!stock?.id) return json({ error: "Empresa Stock 360 não encontrada" }, 403);
    const companyId = stock.id as string;

    const apiKey = Deno.env.get("LOGISTICA_API_KEY");
    if (!apiKey) return json({ error: "Chave de integração não configurada" }, 500);

    const up = await fetch(`${UPSTREAM}?dias=${DIAS}`, { headers: { "x-api-key": apiKey } });
    if (up.status === 401) {
      await up.body?.cancel();
      return json({ error: "O Service Order Perfect recusou a chave de integração (LOGISTICA_API_KEY)", code: "CHAVE_RECUSADA" }, 502);
    }
    if (!up.ok) {
      console.error("logistica-chamados upstream", up.status, (await up.text()).slice(0, 300));
      return json({ error: "Não foi possível buscar os chamados no Service Order Perfect" }, 502);
    }
    const upJson = await up.json();
    const todos: Chamado[] = Array.isArray(upJson?.chamados) ? upJson.chamados : [];

    // Chamados que já viraram rota
    const enviados: string[] = [];
    const ids = todos.map((c) => String(c.id));
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await supabase
        .from("technical_call_routes")
        .select("os_id")
        .eq("company_id", companyId)
        .in("os_id", ids.slice(i, i + 100));
      if (error) throw error;
      for (const r of data ?? []) enviados.push(r.os_id);
    }

    if (body.acao === "listar") {
      const chamados = chamadosPendentes(todos, enviados);
      return json({ chamados, total: chamados.length, enviados: enviados.length });
    }

    // enviar
    if (enviados.includes(body.os_id)) {
      return json({ error: "Este chamado já foi enviado para Rotas", code: "JA_ENVIADO" }, 409);
    }
    const chamado = todos.find((c) => String(c.id) === body.os_id);
    if (!chamado) return json({ error: "Chamado não encontrado ou não está mais em Chamado técnico", code: "NAO_ENCONTRADO" }, 404);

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
      return json({ error: `Cadastro não encontrado em Configurações: ${faltando.join(", ")}`, code: "CADASTRO_FALTANDO" }, 422);
    }

    const f = chamadoRouteFields(chamado);
    const when = chamadoRouteWhen();
    const { data: routeId, error: rpcErr } = await supabase.rpc("send_technical_call_to_route", {
      _company_id: companyId,
      _os_id: body.os_id,
      _os_numero: chamado.numero == null ? null : String(chamado.numero).slice(0, 50),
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
      if (rpcErr.code === "23505") return json({ error: "Este chamado já foi enviado para Rotas", code: "JA_ENVIADO" }, 409);
      console.error("send_technical_call_to_route", rpcErr);
      return json({ error: "Não foi possível criar a rota" }, 400);
    }
    return json({ success: true, route_id: routeId, date: when.date, period: when.period });
  } catch (e) {
    console.error("chamados-tecnicos error", e);
    return json({ error: "Erro ao processar os chamados técnicos" }, 500);
  }
});
