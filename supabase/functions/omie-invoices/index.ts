import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { AsyncLocalStorage } from "node:async_hooks";
import { resolveNfVolumes, routeNfNumber } from "../_shared/nfVolumes.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

const OMIE_API_URL = 'https://app.omie.com.br/api/v1';

// Per-company cache namespace.
// IMPORTANTE: precisa ser por requisição. Uma variável global mutável vaza
// entre requisições simultâneas (uma empresa lendo o cache da outra).
const companyCtx = new AsyncLocalStorage<string>();
const cachePrefix = () => companyCtx.getStore() ?? '';
const pk = (key: string) => `${cachePrefix()}${key}`;

// Cache TTL for full listing results (10 minutes)
const LISTING_CACHE_TTL_MINUTES = 10;

function getSupabase() {
  return createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );
}

// --- Cache helpers ---
async function getCached(key: string): Promise<any | null> {
  try {
    const sb = getSupabase();
    const { data } = await sb
      .from('omie_cache')
      .select('cache_value, expires_at')
      .eq('cache_key', pk(key))
      .maybeSingle();
    if (data && new Date(data.expires_at) > new Date()) {
      return data.cache_value;
    }
    return null;
  } catch {
    return null;
  }
}

async function getCachedWithMeta(key: string): Promise<{ value: any; expires_at: string; created_at: string } | null> {
  try {
    const sb = getSupabase();
    const { data } = await sb
      .from('omie_cache')
      .select('cache_value, expires_at, created_at')
      .eq('cache_key', pk(key))
      .maybeSingle();
    if (data && new Date(data.expires_at) > new Date()) {
      return { value: data.cache_value, expires_at: data.expires_at, created_at: data.created_at };
    }
    return null;
  } catch {
    return null;
  }
}

async function setCache(key: string, value: any, ttlHours = 24): Promise<void> {
  try {
    const sb = getSupabase();
    const expires_at = new Date(Date.now() + ttlHours * 60 * 60 * 1000).toISOString();
    await sb
      .from('omie_cache')
      .upsert({ cache_key: pk(key), cache_value: value, expires_at }, { onConflict: 'cache_key' });
  } catch (e) {
    console.log('Cache write error:', e);
  }
}

async function setCacheMinutes(key: string, value: any, ttlMinutes: number): Promise<void> {
  try {
    const sb = getSupabase();
    const expires_at = new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString();
    await sb
      .from('omie_cache')
      .upsert({ cache_key: pk(key), cache_value: value, expires_at }, { onConflict: 'cache_key' });
  } catch (e) {
    console.log('Cache write error:', e);
  }
}

async function getMultiCached(keys: string[]): Promise<Map<string, any>> {
  const result = new Map<string, any>();
  if (keys.length === 0) return result;
  try {
    const sb = getSupabase();
    const { data } = await sb
      .from('omie_cache')
      .select('cache_key, cache_value, expires_at')
      .in('cache_key', keys.map(pk));
    const now = new Date();
    data?.forEach((row: any) => {
      if (new Date(row.expires_at) > now) {
        result.set(String(row.cache_key).slice(cachePrefix().length), row.cache_value);
      }
    });
  } catch {
    // ignore cache errors
  }
  return result;
}

async function setMultiCache(entries: { key: string; value: any }[], ttlHours = 24): Promise<void> {
  if (entries.length === 0) return;
  try {
    const sb = getSupabase();
    const expires_at = new Date(Date.now() + ttlHours * 60 * 60 * 1000).toISOString();
    const rows = entries.map(e => ({ cache_key: pk(e.key), cache_value: e.value, expires_at }));
    await sb.from('omie_cache').upsert(rows, { onConflict: 'cache_key' });
  } catch (e) {
    console.log('Cache multi-write error:', e);
  }
}

// --- Omie API helpers ---
async function fetchWithRetry(url: string, options: RequestInit, maxRetries = 3, timeoutMs = 45000): Promise<Response> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const response = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timer);
      if (response.ok) {
        const cloned = response.clone();
        try {
          const body = await cloned.json();
          if (body.faultstring && body.faultstring.includes('Consumo redundante')) {
            console.log(`Consumo redundante detectado, aguardando 30s (tentativa ${attempt + 1})...`);
            await new Promise(resolve => setTimeout(resolve, 30000));
            continue;
          }
        } catch { /* not json, return as-is */ }
      }
      return response;
    } catch (error) {
      lastError = error as Error;
      if (attempt < maxRetries - 1) {
        const delay = (error as Error).message?.includes('aborted') ? 10000 : 2000;
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }
  throw lastError || new Error('Falha após múltiplas tentativas');
}

// Consulta em lote: uma chamada traz dezenas de cadastros. Falha devolve null e
// quem chamou completa o que faltou consultando um a um.
async function omieBulk(path: string, call: string, appKey: string, appSecret: string, param: Record<string, unknown>): Promise<any | null> {
  try {
    const res = await fetchWithRetry(`${OMIE_API_URL}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ call, app_key: appKey, app_secret: appSecret, param: [param] }),
    }, 1, 30000);
    const data = await res.json();
    if (data?.faultstring) {
      console.log(`${call} em lote:`, data.faultstring);
      return null;
    }
    return data;
  } catch (e) {
    console.log(`${call} em lote:`, (e as Error).message);
    return null;
  }
}

const BULK_SIZE = 50;

const clientDetails = (data: any) => ({
  name: data.razao_social || data.nome_fantasia || '',
  tradeName: data.nome_fantasia || '',
  street: data.endereco || '',
  number: data.endereco_numero || '',
  complement: data.complemento || '',
  neighborhood: data.bairro || '',
  city: data.cidade || '',
  state: data.estado || '',
  cep: data.cep || '',
});

const normalizeOrderNumber = (n: unknown) => String(n ?? '').replace(/\D/g, '').replace(/^0+/, '');

const orderDetails = (pvp: any) => {
  const rawObs = pvp?.observacoes?.obs_venda || pvp?.obs_venda || pvp?.informacoes_adicionais?.obs_venda || '';
  return {
    obs: parsePreVendaObs(rawObs).obs || rawObs,
    vendedorCode: pvp?.informacoes_adicionais?.codVend || pvp?.cabecalho?.codigo_vendedor || 0,
    orderNumber: normalizeOrderNumber(pvp?.cabecalho?.numero_pedido),
  };
};

// --- Famílias de produtos (nome da família por código do produto) ---
async function fetchFamilyNames(appKey: string, appSecret: string): Promise<Map<number, string>> {
  const cacheKey = `familias:${appKey.slice(0, 8)}`;
  const cached = await getCached(cacheKey);
  if (cached) return new Map(cached as [number, string][]);

  const map = new Map<number, string>();
  let page = 1;
  let totalPages = 1;
  do {
    const res = await fetchWithRetry(`${OMIE_API_URL}/geral/familias/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        call: 'PesquisarFamilias',
        app_key: appKey,
        app_secret: appSecret,
        param: [{ pagina: page, registros_por_pagina: 50, apenas_importado_api: 'N' }],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (data?.faultstring) break;
    totalPages = data.total_de_paginas || 1;
    (data.famCadastro || []).forEach((f: any) => {
      if (f.codigo) map.set(Number(f.codigo), f.nomeFamilia || '');
    });
    page++;
  } while (page <= totalPages && page <= 10);

  await setCache(cacheKey, Array.from(map.entries()), 24 * 7);
  return map;
}

// Descobre a família de cada código de produto (cache 7 dias por produto)
async function fetchProductFamilies(
  codes: string[],
  appKey: string,
  appSecret: string,
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const uniqueCodes = [...new Set(codes.filter(Boolean))];
  if (uniqueCodes.length === 0) return result;

  const prefix = `prodfam:${appKey.slice(0, 8)}:`;
  const cached = await getMultiCached(uniqueCodes.map(c => `${prefix}${c}`));
  const missing: string[] = [];
  uniqueCodes.forEach(c => {
    const hit = cached.get(`${prefix}${c}`);
    if (hit !== undefined && hit !== null) result.set(c, String(hit));
    else missing.push(c);
  });

  if (missing.length === 0) return result;

  let familyNames: Map<number, string>;
  try {
    familyNames = await fetchFamilyNames(appKey, appSecret);
  } catch (e) {
    console.log('Erro ao buscar famílias:', e);
    return result;
  }

  const toCache: { key: string; value: any }[] = [];
  for (let i = 0; i < missing.length; i += BULK_SIZE) {
    const data = await omieBulk('geral/produtos/', 'ListarProdutos', appKey, appSecret, {
      pagina: 1,
      registros_por_pagina: BULK_SIZE,
      apenas_importado_api: 'N',
      filtrar_apenas_omiepdv: 'N',
      produtosPorCodigo: missing.slice(i, i + BULK_SIZE).map(codigo => ({ codigo })),
    });
    const found: { key: string; value: any }[] = [];
    for (const p of data?.produto_servico_cadastro || []) {
      const famName = familyNames.get(Number(p.codigo_familia || 0)) || '';
      result.set(String(p.codigo), famName);
      found.push({ key: `${prefix}${p.codigo}`, value: famName });
    }
    await setMultiCache(found, 24 * 7);
  }

  for (const code of missing.filter(c => !result.has(c)).slice(0, 40)) {
    try {
      const res = await fetchWithRetry(`${OMIE_API_URL}/geral/produtos/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          call: 'ConsultarProduto',
          app_key: appKey,
          app_secret: appSecret,
          param: [{ codigo: code }],
        }),
      }, 2, 20000);
      const data = await res.json().catch(() => ({}));
      const famId = Number(data?.codigo_familia || 0);
      const famName = famId ? (familyNames.get(famId) || '') : '';
      result.set(code, famName);
      toCache.push({ key: `${prefix}${code}`, value: famName });
    } catch (e) {
      console.log('Erro ao consultar produto', code, e);
    }
  }
  await setMultiCache(toCache, 24 * 7);
  return result;
}

// --- EAN dos produtos (conferência por código de barras) ---
// Com EAN o valor vale 24 h; sem EAN só 10 min, para um EAN cadastrado depois aparecer logo.
async function productEans(codes: string[], force: boolean, appKey: string, appSecret: string) {
  const eans: Record<string, string> = {};
  const failed: string[] = [];
  const prefix = 'prodean:';
  const known = new Map<string, { ean: string; at: number }>();
  const sb = getSupabase();
  for (let i = 0; i < codes.length; i += 100) {
    const { data } = await sb.from('omie_cache').select('cache_key, cache_value')
      .in('cache_key', codes.slice(i, i + 100).map(c => pk(prefix + c)));
    (data || []).forEach((r: any) => known.set(String(r.cache_key).slice(pk(prefix).length), r.cache_value));
  }
  const MINUTE = 60_000;
  const missing = codes.filter(c => {
    const k = known.get(c);
    // Mesmo forçado, uma resposta de menos de 1 min vale: a Omie recusa consultas repetidas
    const maxAge = force ? MINUTE : k?.ean ? 24 * 60 * MINUTE : 10 * MINUTE;
    if (!k || Date.now() - k.at > maxAge) return true;
    eans[c] = k.ean;
    return false;
  });

  for (let i = 0; i < missing.length; i += BULK_SIZE) {
    const batch = missing.slice(i, i + BULK_SIZE);
    try {
      const res = await fetch(`${OMIE_API_URL}/geral/produtos/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          call: 'ListarProdutos', app_key: appKey, app_secret: appSecret,
          param: [{
            pagina: 1, registros_por_pagina: BULK_SIZE, apenas_importado_api: 'N', filtrar_apenas_omiepdv: 'N',
            produtosPorCodigo: batch.map(codigo => ({ codigo })),
          }],
        }),
      });
      const data = await res.json();
      if (data?.faultstring && !/n[ãa]o existem registros/i.test(data.faultstring)) throw new Error(data.faultstring);
      const found = new Map<string, string>(
        (data?.produto_servico_cadastro || []).map((p: any) => [String(p.codigo).trim(), String(p.ean || '').trim()]),
      );
      const at = Date.now();
      batch.forEach(c => { eans[c] = found.get(c) ?? ''; });
      await setMultiCache(batch.map(c => ({ key: prefix + c, value: { ean: eans[c], at } })), 24);
    } catch (e) {
      console.log('EAN em lote:', (e as Error).message);
      // Omie fora do ar: vale o último EAN conhecido
      batch.forEach(c => {
        const k = known.get(c);
        if (k) eans[c] = k.ean;
        else failed.push(c);
      });
    }
  }
  return { eans, failed };
}

// Process with cache-aware batching
async function fetchClientsWithCache(
  clientIds: number[],
  appKey: string,
  appSecret: string
): Promise<Map<number, any>> {
  const result = new Map<number, any>();
  if (clientIds.length === 0) return result;

  const cacheKeys = clientIds.map(id => `client2_${id}`);
  const cachedData = await getMultiCached(cacheKeys);
  
  let uncachedIds: number[] = [];
  clientIds.forEach(id => {
    const cached = cachedData.get(`client2_${id}`);
    if (cached) {
      result.set(id, cached);
    } else {
      uncachedIds.push(id);
    }
  });

  console.log(`Clientes: ${clientIds.length - uncachedIds.length} do cache, ${uncachedIds.length} da API`);

  if (uncachedIds.length > 1) {
    for (let i = 0; i < uncachedIds.length; i += BULK_SIZE) {
      const data = await omieBulk('geral/clientes/', 'ListarClientes', appKey, appSecret, {
        pagina: 1,
        registros_por_pagina: BULK_SIZE,
        apenas_importado_api: 'N',
        clientesPorCodigo: uncachedIds.slice(i, i + BULK_SIZE).map(id => ({ codigo_cliente_omie: id })),
      });
      const found: { key: string; value: any }[] = [];
      for (const c of data?.clientes_cadastro || []) {
        const id = Number(c.codigo_cliente_omie);
        const details = clientDetails(c);
        result.set(id, details);
        found.push({ key: `client2_${id}`, value: details });
      }
      await setMultiCache(found, 168);
    }
    uncachedIds = uncachedIds.filter(id => !result.has(id));
    console.log(`Clientes: ${uncachedIds.length} restantes após a consulta em lote`);
  }

  if (uncachedIds.length > 0) {
    for (let i = 0; i < uncachedIds.length; i += 3) {
      const cacheEntries: { key: string; value: any }[] = [];
      const batch = uncachedIds.slice(i, i + 3);
      if (i > 0) await new Promise(resolve => setTimeout(resolve, 5000));
      const batchResults = await Promise.all(batch.map(async (clientId) => {
        try {
          const body = {
            call: 'ConsultarCliente',
            app_key: appKey,
            app_secret: appSecret,
            param: [{ codigo_cliente_omie: clientId }],
          };
          const res = await fetchWithRetry(`${OMIE_API_URL}/geral/clientes/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
          const data = await res.json();
          if (data.faultstring) return { clientId, details: null };
          const details = clientDetails(data);
          return { clientId, details };
        } catch {
          return { clientId, details: null };
        }
      }));
      batchResults.forEach(({ clientId, details }) => {
        if (details) {
          result.set(clientId, details);
          cacheEntries.push({ key: `client2_${clientId}`, value: details });
        }
      });
      // Salva a cada lote: se a busca for interrompida, a próxima continua daqui
      await setMultiCache(cacheEntries, 168);
    }
  }

  return result;
}

async function fetchOrdersWithCache(
  orderIds: number[],
  appKey: string,
  appSecret: string,
  billedRange?: { from: string; to: string } | null,
): Promise<{ orderObservations: Map<number, string>; orderVendedorCodes: Map<number, number>; orderNumbers: Map<number, string> }> {
  const orderObservations = new Map<number, string>();
  const orderVendedorCodes = new Map<number, number>();
  const orderNumbers = new Map<number, string>();
  if (orderIds.length === 0) return { orderObservations, orderVendedorCodes, orderNumbers };

  const cacheKeys = orderIds.map(id => `order_${id}`);
  const cachedData = await getMultiCached(cacheKeys);
  
  let uncachedIds: number[] = [];
  orderIds.forEach(id => {
    const cached = cachedData.get(`order_${id}`);
    if (cached && cached.orderNumber !== undefined) {
      if (cached.obs) orderObservations.set(id, cached.obs);
      if (cached.vendedorCode) orderVendedorCodes.set(id, cached.vendedorCode);
      if (cached.orderNumber) orderNumbers.set(id, String(cached.orderNumber));
    } else {
      uncachedIds.push(id);
    }
  });

  console.log(`Pedidos: ${orderIds.length - uncachedIds.length} do cache, ${uncachedIds.length} da API`);

  // Período conhecido: lista os pedidos faturados nele (100 por chamada)
  if (billedRange && uncachedIds.length > 3) {
    const pending = new Set(uncachedIds);
    let pagina = 1;
    let totalPaginas = 1;
    do {
      const data = await omieBulk('produtos/pedido/', 'ListarPedidos', appKey, appSecret, {
        pagina,
        registros_por_pagina: 100,
        apenas_importado_api: 'N',
        data_faturamento_de: billedRange.from,
        data_faturamento_ate: billedRange.to,
      });
      if (!data) break;
      totalPaginas = data.total_de_paginas || 1;
      const found: { key: string; value: any }[] = [];
      for (const p of data.pedido_venda_produto || []) {
        const id = Number(p?.cabecalho?.codigo_pedido);
        if (!pending.delete(id)) continue;
        const details = orderDetails(p);
        if (details.obs) orderObservations.set(id, details.obs);
        if (details.vendedorCode) orderVendedorCodes.set(id, details.vendedorCode);
        if (details.orderNumber) orderNumbers.set(id, details.orderNumber);
        found.push({ key: `order_${id}`, value: details });
      }
      await setMultiCache(found, 24);
      pagina++;
    } while (pagina <= totalPaginas && pagina <= 10 && pending.size > 0);
    uncachedIds = [...pending];
    console.log(`Pedidos: ${uncachedIds.length} restantes após a consulta em lote`);
  }

  if (uncachedIds.length > 0) {
    for (let i = 0; i < uncachedIds.length; i += 3) {
      const cacheEntries: { key: string; value: any }[] = [];
      const batch = uncachedIds.slice(i, i + 3);
      if (i > 0) await new Promise(resolve => setTimeout(resolve, 5000));
      const batchResults = await Promise.all(batch.map(async (orderId) => {
        try {
          const body = {
            call: 'ConsultarPedido',
            app_key: appKey,
            app_secret: appSecret,
            param: [{ codigo_pedido: orderId }],
          };
          const res = await fetchWithRetry(`${OMIE_API_URL}/produtos/pedido/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
          const orderData = await res.json();
          if (orderData.faultstring) return { orderId, obs: '', vendedorCode: 0, orderNumber: '' };
          return { orderId, ...orderDetails(orderData.pedido_venda_produto) };
        } catch {
          return { orderId, obs: '', vendedorCode: 0, orderNumber: '' };
        }
      }));
      batchResults.forEach(({ orderId, obs, vendedorCode, orderNumber }) => {
        if (obs) orderObservations.set(orderId, obs);
        if (vendedorCode) orderVendedorCodes.set(orderId, vendedorCode);
        if (orderNumber) orderNumbers.set(orderId, orderNumber);
        if (obs || vendedorCode || orderNumber) {
          cacheEntries.push({ key: `order_${orderId}`, value: { obs, vendedorCode, orderNumber } });
        }
      });
      await setMultiCache(cacheEntries, 24);
    }
  }

  return { orderObservations, orderVendedorCodes, orderNumbers };
}

// --- NFCe: cupons não trazem o id do pedido, mas a pré-venda do PDV gera um
// Pedido de Venda na Omie com observação "Pré-venda: #NNNN|<obs>".
// Listamos os pedidos por data (1 chamada por data) e casamos por cliente + valor. ---
type PedidoResumo = { obs: string; vendedorCode: number; total: number; clientId: number; numero: string };

// "Pré-venda: #170365|rota" -> { numero: '170365', obs: 'rota' }
function parsePreVendaObs(raw: string): { numero: string; obs: string } {
  const m = /^\s*Pr[ée]-venda:\s*#?(\d+)\s*(?:\|\s*(.*))?$/is.exec(raw || '');
  if (!m) return { numero: '', obs: (raw || '').trim() };
  return { numero: m[1] || '', obs: (m[2] || '').trim() };
}

async function fetchPedidosByDate(
  date: string,
  appKey: string,
  appSecret: string
): Promise<PedidoResumo[]> {
  const cacheKey = `pedidos_data_${date.replace(/\//g, '-')}`;
  const cached = await getCached(cacheKey);
  if (cached) return cached as PedidoResumo[];

  const pedidos: PedidoResumo[] = [];
  try {
    let pagina = 1;
    let totalPaginas = 1;
    do {
      const body = {
        call: 'ListarPedidos',
        app_key: appKey,
        app_secret: appSecret,
        param: [{
          pagina,
          registros_por_pagina: 100,
          apenas_importado_api: 'N',
          filtrar_por_data_de: date,
          filtrar_por_data_ate: date,
        }],
      };
      const res = await fetchWithRetry(`${OMIE_API_URL}/produtos/pedido/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.faultstring) {
        console.log('ListarPedidos(data) fault:', data.faultstring);
        break;
      }
      totalPaginas = data.total_de_paginas || 1;
      for (const p of data.pedido_venda_produto || []) {
        const rawObs = p?.observacoes?.obs_venda || p?.informacoes_adicionais?.obs_venda || '';
        const parsed = parsePreVendaObs(rawObs);
        pedidos.push({
          obs: parsed.obs,
          vendedorCode: p?.informacoes_adicionais?.codVend || p?.cabecalho?.codigo_vendedor || 0,
          total: p?.total_pedido?.valor_total_pedido ?? 0,
          clientId: p?.cabecalho?.codigo_cliente || 0,
          numero: parsed.numero || String(p?.cabecalho?.numero_pedido || ''),
        });
      }
      pagina++;
      if (pagina <= totalPaginas) await new Promise(r => setTimeout(r, 1500));
    } while (pagina <= totalPaginas && pagina <= 5);
  } catch (e) {
    console.log('Erro ao listar pedidos da data', date, e);
  }

  await setCacheMinutes(cacheKey, pedidos, 10);
  return pedidos;
}

async function fetchPedidosByDates(
  dates: string[],
  appKey: string,
  appSecret: string
): Promise<Map<string, PedidoResumo[]>> {
  const map = new Map<string, PedidoResumo[]>();
  for (let i = 0; i < dates.length; i++) {
    map.set(dates[i], await fetchPedidosByDate(dates[i], appKey, appSecret));
    if (i < dates.length - 1) await new Promise(r => setTimeout(r, 1500));
  }
  return map;
}



async function fetchVendedorNames(
  codes: number[],
  appKey: string,
  appSecret: string
): Promise<Map<number, string>> {
  const map = new Map<number, string>();
  if (codes.length === 0) return map;

  const cacheKey = 'vendedores_all';
  const cached = await getCached(cacheKey);
  if (cached) {
    const entries = cached as Array<[number, string]>;
    entries.forEach(([code, name]) => map.set(code, name));
    if (codes.every(c => map.has(c))) {
      console.log('Vendedores servidos do cache');
      return map;
    }
  }

  try {
    console.log(`Buscando vendedores para códigos: ${codes.join(', ')}`);
    const vendBody = {
      call: 'ListarVendedores',
      app_key: appKey,
      app_secret: appSecret,
      param: [{ pagina: 1, registros_por_pagina: 100 }],
    };
    const vendRes = await fetchWithRetry(`${OMIE_API_URL}/geral/vendedores/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(vendBody),
    });
    const vendData = await vendRes.json();
    const vendedores = vendData.cadastro || vendData.vendedores || vendData.lista_vendedores || [];
    vendedores.forEach((v: any) => {
      const code = v.codigo || v.nCodigo || v.id;
      const name = v.nome || v.cNome || v.razao_social || v.nomeVendedor;
      if (code && name) map.set(Number(code), name);
    });
    console.log(`Vendedores carregados: ${map.size}`);
    await setCache(cacheKey, Array.from(map.entries()), 24);
  } catch (e) {
    console.log('Erro ao buscar vendedores:', e);
  }
  return map;
}

// Busca NF-e por período de emissão (dd/MM/yyyy) — permite achar notas antigas
// que já saíram da última página da listagem.
async function fetchNfeByDateRange(from: string, to: string, appKey: string, appSecret: string) {
  const all: any[] = [];
  let pagina = 1;
  let totalPaginas = 1;
  do {
    const body = {
      call: 'ListarNF',
      app_key: appKey,
      app_secret: appSecret,
      param: [{
        pagina,
        registros_por_pagina: 100,
        apenas_importado_api: 'N',
        dEmiInicial: from,
        dEmiFinal: to,
      }],
    };
    console.log(`Chamando API Omie NFe por período ${from}–${to}, página ${pagina}`);
    const res = await fetchWithRetry(`${OMIE_API_URL}/produtos/nfconsultar/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const d = await res.json();
    if (d.faultstring) {
      // Período sem notas não é erro
      if (String(d.faultstring).toLowerCase().includes('não existem registros')) break;
      throw new Error(`Omie NFe: ${d.faultstring}`);
    }
    all.push(...(d.nfCadastro || []));
    totalPaginas = d.total_de_paginas || 1;
    pagina++;
  } while (pagina <= totalPaginas && pagina <= 10);
  return { pagina: 1, total_de_paginas: 1, total_de_registros: all.length, nfCadastro: all };
}

// --- Build full result for NFe ---
async function buildNfeResult(
  page: number,
  fetchLastPage: boolean,
  appKey: string,
  appSecret: string,
  range?: { from: string; to: string } | null,
) {
  let actualPage = page;
  let data: any = null;

  if (range) {
    data = await fetchNfeByDateRange(range.from, range.to, appKey, appSecret);
  } else if (fetchLastPage && page === 1) {
    const discoverBody = {
      call: 'ListarNF',
      app_key: appKey,
      app_secret: appSecret,
      param: [{ pagina: 1, registros_por_pagina: 50, apenas_importado_api: 'N' }],
    };
    console.log('Chamando API Omie NFe para descobrir última página...');
    const discoverRes = await fetchWithRetry(`${OMIE_API_URL}/produtos/nfconsultar/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(discoverBody),
    });
    const discoverData = await discoverRes.json();
    
    if (discoverData.faultstring) {
      if (discoverData.faultstring.includes('SOAP-ERROR') || discoverData.faultstring.includes('Unexpected')) {
        throw new Error('API Omie temporariamente indisponível. Tente novamente em alguns segundos.');
      }
      throw new Error(`Omie NFe: ${discoverData.faultstring}`);
    }

    const totalPages = discoverData.total_de_paginas || 1;
    actualPage = totalPages;

    if (totalPages === 1) {
      data = discoverData;
      console.log('NFe: apenas 1 página, reutilizando dados.');
    } else {
      console.log(`NFe: ${totalPages} páginas. Aguardando 30s antes de buscar página ${actualPage}...`);
      await new Promise(resolve => setTimeout(resolve, 30000));
    }
  }

  if (!data) {
    const requestBody = {
      call: 'ListarNF',
      app_key: appKey,
      app_secret: appSecret,
      param: [{ pagina: actualPage, registros_por_pagina: 50, apenas_importado_api: 'N' }],
    };
    console.log('Chamando API Omie NFe, página:', actualPage);
    const response = await fetchWithRetry(`${OMIE_API_URL}/produtos/nfconsultar/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
    });
    const responseText = await response.text();
    console.log('Status HTTP:', response.status);
    try {
      data = JSON.parse(responseText);
    } catch {
      throw new Error(`Erro ao parsear resposta Omie: ${responseText.substring(0, 200)}`);
    }
    if (data.faultstring) {
      if (data.faultstring.includes('SOAP-ERROR') || data.faultstring.includes('Unexpected')) {
        throw new Error('API Omie temporariamente indisponível. Tente novamente em alguns segundos.');
      }
      throw new Error(`Omie NFe: ${data.faultstring}`);
    }
  }

  const validInvoices = (data.nfCadastro || []).filter((nf: any) => {
    const isSaida = nf.ide?.tpNF === '1' || nf.ide?.tpNF === 1;
    return isSaida && !isDevolucao(nf);
  });


  console.log(
    'NFe situações:',
    validInvoices
      .map((nf: any) => `${nf.ide?.nNF}:dCan=${nf.ide?.dCan || '-'}/deneg=${nf.ide?.cDeneg || '-'}`)
      .join(' | ')
  );



  const orderIdSet = new Set<number>();
  const clientIdSet = new Set<number>();
  validInvoices.forEach((nf: any) => {
    if (nf.compl?.nIdPedido && nf.compl.nIdPedido > 0) orderIdSet.add(nf.compl.nIdPedido);
    if (nf.nfDestInt?.nCodCli) clientIdSet.add(nf.nfDestInt.nCodCli);
  });

  const uniqueOrderIds = [...orderIdSet];
  const uniqueClientIds = [...clientIdSet];

  console.log(`Buscando ${uniqueOrderIds.length} pedidos e ${uniqueClientIds.length} clientes (com cache)...`);

  const { orderObservations, orderVendedorCodes, orderNumbers } = await fetchOrdersWithCache(uniqueOrderIds, appKey, appSecret, range);
  if (!range && uniqueOrderIds.length > 0 && uniqueClientIds.length > 0) {
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  const clientAddresses = await fetchClientsWithCache(uniqueClientIds, appKey, appSecret);

  const uniqueVendedorCodes = [...new Set(orderVendedorCodes.values())].filter(Boolean);
  const vendedorCodeToName = await fetchVendedorNames(uniqueVendedorCodes, appKey, appSecret);

  const orderVendedorNames = new Map<number, string>();
  orderVendedorCodes.forEach((code, orderId) => {
    const name = vendedorCodeToName.get(code);
    if (name) orderVendedorNames.set(orderId, name);
  });

  const invoices = validInvoices.map((nf: any) => {

    const orderId = nf.compl?.nIdPedido || 0;
    const orderObs = orderObservations.get(orderId) || '';
    const orderNumber = orderNumbers.get(orderId) || null;
    const vendedorName = orderVendedorNames.get(orderId) || null;
    const clientId = nf.nfDestInt?.nCodCli;
    return {
      id: nf.compl?.nIdNF || nf.ide?.nNF || String(Math.random()),
      number: nf.ide?.nNF,
      series: nf.ide?.serie,
      emissionDate: nf.ide?.dEmi,
      emissionTime: nf.ide?.hEmi || null,
      clientId,
      clientName: nf.nfDestInt?.cRazao || '',
      clientCpfCnpj: nf.nfDestInt?.cnpj_cpf || '',
      address: clientId ? clientAddresses.get(clientId) || null : null,
      totalValue: nf.total?.ICMSTot?.vNF || 0,
      status: nf.ide?.cSitNFe,
      canceled: isNfeCanceled(nf),

      paymentMethod: nf.pag?.[0]?.tPag,
      accessKey: nf.compl?.cChaveNFe,
      orderId,
      orderNumber,
      orderObservation: orderObs,
      vendedorName,
      // Volumes informados na nota (transp.vol[].qVol) — usados nas etiquetas
      volumes: Array.isArray(nf.transp?.vol)
        ? nf.transp.vol.reduce((sum: number, v: any) => sum + (Number(v?.qVol) || 0), 0) || null
        : null,
      products: (nf.det || []).map((item: any) => ({
        name: item.prod?.xProd || '',
        quantity: item.prod?.qCom || 0,
        unit: item.prod?.uCom || '',
        unitValue: item.prod?.vUnCom || 0,
        totalValue: item.prod?.vProd || 0,
        code: item.prod?.cProd || '',
        family: '',
      })),
    };
  }).reverse();

  await attachFamilies(invoices, appKey, appSecret);

  return {
    type: 'nfe' as const,
    page: data.pagina || page,
    totalPages: data.total_de_paginas || 1,
    totalRecords: data.total_de_registros || 0,
    invoices,
  };
}

// A Omie marca a situação da NF-e em ide: dCan (data de cancelamento),
// dInut (inutilizada) e cDeneg (denegada). Qualquer um deles = sai da expedição.
function isNfeCanceled(nf: any): boolean {
  const ide = nf?.ide || {};
  const filled = (v: unknown) => !!String(v ?? '').trim();
  if (filled(ide.dCan) || filled(ide.dInut)) return true;
  if (String(ide.cDeneg ?? '').trim().toUpperCase() === 'S') return true;

  const extras = [ide.cSitNFe, ide.cSituacao, nf?.compl?.cSituacao, nf?.compl?.cStatus]
    .filter((v) => v !== undefined && v !== null)
    .map((v) => String(v).trim().toUpperCase());
  for (const v of extras) {
    if (v.includes('CANCEL') || v.includes('DENEG') || v.includes('INUTIL')) return true;
    if (v === 'C' || v === 'D' || v === 'I') return true;
  }
  return false;
}

// Notas de devolução (ex.: devolução de compra para fornecedor) não são vendas
// e não devem entrar na expedição. finNFe = 4 é "devolução/retorno" no layout
// da NF-e; também checamos a natureza da operação por texto.
function isDevolucao(nf: any): boolean {
  const ide = nf?.ide || {};
  if (String(ide.finNFe ?? '').trim() === '4') return true;
  const texts = [ide.natOp, ide.cNatOp, ide.cDescOperacao, nf?.compl?.cNatOp]
    .filter((v) => v !== undefined && v !== null)
    .map((v) => String(v).toUpperCase());
  return texts.some((t) => t.includes('DEVOLU') || t.includes('RETORNO'));
}




// Preenche a família de cada produto das notas
async function attachFamilies(invoices: any[], appKey: string, appSecret: string) {
  try {
    const codes = invoices.flatMap((inv: any) => (inv.products || []).map((p: any) => p.code)).filter(Boolean);
    const families = await fetchProductFamilies(codes, appKey, appSecret);
    invoices.forEach((inv: any) => {
      (inv.products || []).forEach((p: any) => {
        p.family = families.get(p.code) || '';
      });
    });
  } catch (e) {
    console.log('Erro ao anexar famílias:', e);
  }
}

// --- Build full result for NFCe ---
async function buildNfceResult(page: number, appKey: string, appSecret: string) {
  const requestBody = {
    call: 'CuponsFiscais',
    app_key: appKey,
    app_secret: appSecret,
    param: [{ nPagina: page, nRegPorPagina: 50 }],
  };
  console.log('Chamando API Omie NFCe, página:', page);
  const response = await fetchWithRetry(`${OMIE_API_URL}/produtos/cupomfiscalconsultar/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody),
  });
  const responseText = await response.text();
  console.log('Status HTTP:', response.status);
  let data;
  try {
    data = JSON.parse(responseText);
  } catch {
    throw new Error(`Erro ao parsear resposta Omie: ${responseText.substring(0, 200)}`);
  }
  if (data.faultstring) {
    throw new Error(`Omie NFCe: ${data.faultstring}`);
  }
  const cupons = data.cupons || data.cupomFiscalCadastro || [];

  // Log first cupom structure for debugging
  if (cupons.length > 0) {
    const first = cupons[0];
    const itemKeys = first.det ? 'det' : first.itensCupom ? 'itensCupom' : first.itens ? 'itens' : 'none';
    const items = first.det || first.itensCupom || first.itens || [];
    console.log(`NFCe items field: ${itemKeys}, count: ${items.length}`);
    if (items.length > 0) {
      console.log('NFCe first item keys:', JSON.stringify(Object.keys(items[0])));
      console.log('NFCe first item:', JSON.stringify(items[0]).substring(0, 500));
    }
    console.log('NFCe cupom top-level keys:', JSON.stringify(Object.keys(first)));
    console.log('NFCe cabecalhoCupom keys:', JSON.stringify(Object.keys(first.cabecalhoCupom || {})));
    console.log('NFCe cabecalhoCupom:', JSON.stringify(first.cabecalhoCupom).substring(0, 800));
  }

  const nfceInvoices = cupons.map((cupom: any) => {
    const items = cupom.det || cupom.itensCupom || cupom.itens || [];
    return {
      id: cupom.cabecalhoCupom?.nIdCupom || String(Math.random()),
      number: cupom.cabecalhoCupom?.nNumCupom,
      series: cupom.cabecalhoCupom?.nSerieCupom,
      emissionDate: cupom.cabecalhoCupom?.dDtEmissaoCupom,
      emissionTime: cupom.cabecalhoCupom?.cHrEmissaoCupom || cupom.cabecalhoCupom?.hEmi || null,
      clientId: cupom.cabecalhoCupom?.idCliente || cupom.cabecalhoCupom?.nCodCli,
      clientName: cupom.cliente?.razao_social || cupom.cliente?.nome_fantasia || '',
      clientCpfCnpj: cupom.cliente?.cnpj_cpf || '',
      address: null as any,
      totalValue: cupom.cabecalhoCupom?.nValorCupom || 0,
      accessKey: cupom.cabecalhoCupom?.cChaveCupom,
      orderId: cupom.cabecalhoCupom?.nIdPedido || 0,
      orderNumber: '' as string,
      orderObservation: '',
      canceled:
        cupom.cabecalhoCupom?.info?.cCupomCancelado === 'S' ||
        cupom.cabecalhoCupom?.info?.cCupomDevolvido === 'S',


      vendedorId: cupom.cabecalhoCupom?.idVendedor || 0,
      vendedorName: null as string | null,
      paymentMethod: cupom.pagamentosCupom?.[0]?.tPag || null,
      products: items.map((item: any) => ({
        name: item.xProd || '',
        quantity: item.nQuant || 0,
        unit: item.cUn || '',
        unitValue: item.vUnit || 0,
        totalValue: item.vItem || 0,
        code: item.cCodigo || '',
        family: '',
      })),
    };
  });

  const uniqueClientIds = [...new Set(nfceInvoices.map((inv: any) => inv.clientId).filter(Boolean))] as number[];
  const nfceOrderIds = [...new Set(nfceInvoices.map((inv: any) => inv.orderId).filter((id: number) => id > 0))] as number[];

  // Collect vendedor IDs directly from cupom headers
  const cupomVendedorIds = [...new Set(nfceInvoices.map((inv: any) => inv.vendedorId).filter((id: number) => id > 0))] as number[];

  console.log(`NFCe: Buscando ${uniqueClientIds.length} clientes, ${nfceOrderIds.length} pedidos, ${cupomVendedorIds.length} vendedores diretos...`);

  const clientAddresses = await fetchClientsWithCache(uniqueClientIds, appKey, appSecret);
  if (uniqueClientIds.length > 0 && nfceOrderIds.length > 0) {
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  const { orderObservations, orderVendedorCodes } = await fetchOrdersWithCache(nfceOrderIds, appKey, appSecret);

  for (const inv of nfceInvoices) {
    if (inv.clientId && clientAddresses.has(inv.clientId)) {
      const clientData = clientAddresses.get(inv.clientId);
      inv.address = clientData;
      if (!inv.clientName && clientData?.name) inv.clientName = clientData.name;
    }
  }

  // Cupons de balcão (PDV) nascem de pré-venda, que na Omie gera um Pedido de Venda
  // com a observação "Pré-venda: #NNNN|<observação>". Buscamos os pedidos das datas
  // dos cupons (1 chamada por data) e casamos por cliente + valor total.
  const matchedPedidos = new Map<string, PedidoResumo>();
  try {
    const cupomDates = [...new Set(nfceInvoices.map((i: any) => i.emissionDate).filter(Boolean))] as string[];
    if (cupomDates.length > 0 && cupomDates.length <= 5) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      const pedidosByDate = await fetchPedidosByDates(cupomDates, appKey, appSecret);
      const used = new Set<string>();
      for (const inv of nfceInvoices) {
        const pedidos = pedidosByDate.get(inv.emissionDate) || [];
        const match = pedidos.find((p, idx) =>
          p.clientId === inv.clientId &&
          Math.abs((p.total || 0) - (inv.totalValue || 0)) < 0.05 &&
          !used.has(`${inv.emissionDate}_${idx}`)
        );
        if (match) {
          used.add(`${inv.emissionDate}_${pedidos.indexOf(match)}`);
          matchedPedidos.set(String(inv.id), match);
        }
      }
      console.log(`NFCe: ${matchedPedidos.size}/${nfceInvoices.length} cupons casados com pré-venda`);
    }
  } catch (e) {
    console.log('Erro ao casar cupons com pré-vendas:', (e as Error).message);
  }




  // Merge vendedor codes from orders + direct cupom vendedor IDs
  const allVendedorCodes = [...new Set([
    ...orderVendedorCodes.values(),
    ...[...matchedPedidos.values()].map(p => p.vendedorCode),
    ...cupomVendedorIds,
  ])].filter(Boolean);
  const vendedorCodeToName = await fetchVendedorNames(allVendedorCodes, appKey, appSecret);

  for (const inv of nfceInvoices) {
    // Try order-based vendor first, then direct cupom vendedor
    if (inv.orderId > 0) {
      if (orderObservations.has(inv.orderId)) {
        inv.orderObservation = orderObservations.get(inv.orderId) || '';
      }
      const vendCode = orderVendedorCodes.get(inv.orderId);
      if (vendCode) {
        inv.vendedorName = vendedorCodeToName.get(vendCode) || null;
      }
    }
    // Pedido casado pela data/cliente/valor
    const match = matchedPedidos.get(String(inv.id));
    if (match) {
      if (!inv.orderObservation && match.obs) inv.orderObservation = match.obs;
      if (!inv.orderNumber && match.numero) inv.orderNumber = match.numero;
      if (!inv.vendedorName && match.vendedorCode) {
        inv.vendedorName = vendedorCodeToName.get(match.vendedorCode) || null;
      }
    }
    // Fallback: use idVendedor from cupom header
    if (!inv.vendedorName && inv.vendedorId > 0) {
      inv.vendedorName = vendedorCodeToName.get(inv.vendedorId) || null;
    }
    // Clean up vendedorId from response
    delete inv.vendedorId;
  }


  await attachFamilies(nfceInvoices, appKey, appSecret);



  return {
    type: 'nfce' as const,
    page: data.nPagina || page,
    totalPages: data.nTotPaginas || 1,
    totalRecords: data.nTotRegistros || 0,
    invoices: nfceInvoices,
  };
}

const jsonResponse = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

async function omieOnce(path: string, call: string, appKey: string, appSecret: string, param: Record<string, unknown>) {
  const res = await fetchWithRetry(`${OMIE_API_URL}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ call, app_key: appKey, app_secret: appSecret, param: [param] }),
  }, 2, 20000);
  return await res.json().catch(() => ({}));
}

/**
 * Número e volumes da NF de uma rota, direto da Omie. A rota é lida com a sessão de quem
 * chamou, então só responde para quem já pode ver essa rota. Nota não encontrada ou
 * qualquer falha da Omie devolve { found: false }, sem erro para a tela.
 */
async function nfVolumesForRoute(authHeader: string, routeId: unknown): Promise<Response> {
  if (typeof routeId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(routeId)) {
    return jsonResponse({ error: 'Rota inválida' }, 400);
  }
  const userClient = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data: route } = await userClient
    .from('routes')
    .select('nfe_number, observation, company_id')
    .eq('id', routeId)
    .maybeSingle();
  const nNF = route ? routeNfNumber(route.nfe_number, route.observation) : '';
  if (!route || !nNF) return jsonResponse({ found: false });

  const { data: company } = await getSupabase().from('companies').select('slug').eq('id', route.company_id).maybeSingle();
  if (!company?.slug) return jsonResponse({ found: false });
  const suffix = company.slug === 'stock360' ? '' : `_${String(company.slug).toUpperCase()}`;
  const appKey = Deno.env.get(`OMIE_APP_KEY${suffix}`);
  const appSecret = Deno.env.get(`OMIE_APP_SECRET${suffix}`);
  if (!appKey || !appSecret) return jsonResponse({ found: false });

  return await companyCtx.run(`${company.slug}:`, async () => {
    const cacheKey = `nf_volumes_${nNF}`;
    const cached = await getCached(cacheKey);
    if (cached) return jsonResponse(cached);
    try {
      const nf = await omieOnce('produtos/nfconsultar/', 'ConsultarNF', appKey, appSecret, { nNF });
      if (nf?.faultstring || !nf?.ide?.nNF) {
        if (nf?.faultstring) console.log(`NF ${nNF}: ${nf.faultstring}`);
        const miss = { found: false };
        // Nota ainda não cadastrada: confere de novo em poucos minutos
        if (/não cadastrada/i.test(String(nf?.faultstring || ''))) await setCacheMinutes(cacheKey, miss, 3);
        return jsonResponse(miss);
      }
      let frete: any = null;
      if (resolveNfVolumes(nf) == null && Number(nf?.compl?.nIdPedido) > 0) {
        const ped = await omieOnce('produtos/pedido/', 'ConsultarPedido', appKey, appSecret, { codigo_pedido: Number(nf.compl.nIdPedido) });
        if (ped?.faultstring) console.log(`Pedido da NF ${nNF}: ${ped.faultstring}`);
        frete = ped?.pedido_venda_produto?.frete ?? null;
      }
      const result = { found: true, nfeNumber: String(nf.ide.nNF), volumes: resolveNfVolumes(nf, frete) };
      await setCacheMinutes(cacheKey, result, LISTING_CACHE_TTL_MINUTES);
      return jsonResponse(result);
    } catch (e) {
      console.log(`NF ${nNF}:`, (e as Error).message);
      return jsonResponse({ found: false });
    }
  });
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Require authenticated user
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    // Chamada interna (cron / função servidor) usando a service role key
    const isInternal =
      authHeader === `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`;

    const body = await req.json().catch(() => ({})) ?? {};
    // Consulta dos volumes de uma NF: liberada a quem enxerga a rota (conferido abaixo)
    const isNfVolumes = body?.action === 'nf_volumes';

    let userId: string | null = null;
    let userRoles: any[] = [];

    if (!isInternal) {
      const authClient = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SUPABASE_ANON_KEY')!,
        { global: { headers: { Authorization: authHeader } } }
      );
      const { data: userData, error: userError } = await authClient.auth.getUser();
      if (userError || !userData?.user) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      userId = userData.user.id;

      // Require admin, comercial, expedicao or motorista role
      // (motorista e expedição conferem os produtos das notas no Importar Omie)
      const sbRoles = getSupabase();
      const { data: roles } = await sbRoles
        .from('user_roles')
        .select('role')
        .eq('user_id', userId);
      userRoles = roles ?? [];
      const allowed = userRoles.some((r: any) => ['admin', 'comercial', 'expedicao', 'motorista'].includes(r.role));
      // EAN: quem confere o interior pode ter só o perfil Usuário; o vínculo com a empresa é exigido abaixo
      if (!allowed && !isNfVolumes && body?.action !== 'product_eans') {
        return new Response(JSON.stringify({ error: 'Forbidden' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    const sb = getSupabase();



    if (isNfVolumes) {
      if (isInternal) return jsonResponse({ error: 'Ação indisponível' }, 400);
      return await nfVolumesForRoute(authHeader, body.routeId);
    }

    const { type, page = 1, fetchLastPage = false, forceRefresh = false, companyId, dateFrom, dateTo } = body;

    // Resolve company (defaults to Stock 360) and check membership
    let companySlug = 'stock360';
    if (companyId) {
      const { data: company } = await sb
        .from('companies')
        .select('id, slug')
        .eq('id', companyId)
        .maybeSingle();
      if (!company) {
        return new Response(JSON.stringify({ error: 'Empresa não encontrada' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (!isInternal) {
        const isAdmin = userRoles.some((r: any) => r.role === 'admin');
        const { data: membership } = await sb
          .from('user_companies')
          .select('id')
          .eq('user_id', userId!)
          .eq('company_id', company.id)
          .maybeSingle();
        if (!membership && !isAdmin) {
          return new Response(JSON.stringify({ error: 'Sem acesso a esta empresa' }), {
            status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }

      companySlug = company.slug;
    } else if (!isInternal && !userRoles.some((r: any) => r.role === 'admin')) {
      // Sem empresa informada vale a Stock 360: só para quem pertence a ela.
      const { data: stock } = await sb.from('companies').select('id').eq('slug', 'stock360').maybeSingle();
      const { data: membership } = stock
        ? await sb.from('user_companies').select('id').eq('user_id', userId!).eq('company_id', stock.id).maybeSingle()
        : { data: null };
      if (!membership) {
        return new Response(JSON.stringify({ error: 'Sem acesso a esta empresa' }), {
          status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    // Per-company Omie credentials
    const suffix = companySlug === 'stock360' ? '' : `_${companySlug.toUpperCase()}`;
    const OMIE_APP_KEY = Deno.env.get(`OMIE_APP_KEY${suffix}`);
    const OMIE_APP_SECRET = Deno.env.get(`OMIE_APP_SECRET${suffix}`);

    if (!OMIE_APP_KEY) throw new Error(`OMIE_APP_KEY${suffix} não configurada`);
    if (!OMIE_APP_SECRET) throw new Error(`OMIE_APP_SECRET${suffix} não configurada`);

    if (body.action === 'product_eans') {
      if (!Array.isArray(body.codes) || body.codes.length > 200 || body.codes.some((c: unknown) => typeof c !== 'string' || c.length > 60)) {
        return jsonResponse({ error: 'Lista de produtos inválida' }, 400);
      }
      const codes = [...new Set<string>(body.codes.map((c: string) => c.trim()).filter(Boolean))];
      return await companyCtx.run(`${companySlug}:`, async () =>
        jsonResponse(await productEans(codes, body.forceRefresh === true, OMIE_APP_KEY, OMIE_APP_SECRET)));
    }

    if (!type || !['nfe', 'nfce'].includes(type)) {
      throw new Error('Tipo inválido. Use "nfe" ou "nfce".');
    }

    // Todo o trabalho abaixo roda no namespace de cache da empresa resolvida,
    // isolado de outras requisições simultâneas.
    return await companyCtx.run(`${companySlug}:`, async () => {
      // Clean expired cache periodically (1 in 10 chance)
      if (Math.random() < 0.1) {
        getSupabase().rpc('clean_omie_cache').then(() => {}).catch(() => {});
      }

      // Período de emissão opcional (dd/MM/yyyy) para NF-e antigas
      const dateRe = /^\d{2}\/\d{2}\/\d{4}$/;
      const nfeRange = type === 'nfe' && dateRe.test(String(dateFrom || '')) && dateRe.test(String(dateTo || ''))
        ? { from: String(dateFrom), to: String(dateTo) }
        : null;

      // Determine cache key for this listing
      const listingCacheKey = type === 'nfe'
        ? (nfeRange
            ? `listing_nfe_range_${nfeRange.from.replace(/\//g, '')}_${nfeRange.to.replace(/\//g, '')}`
            : fetchLastPage ? 'listing_nfe_last' : `listing_nfe_page_${page}`)
        : `listing_nfce_page_${page}`;

      // Check listing cache first (unless forceRefresh)
      if (!forceRefresh) {
        const cachedListing = await getCachedWithMeta(listingCacheKey);
        if (cachedListing) {
          console.log(`Servindo ${type} do cache de ${companySlug} (criado em ${cachedListing.created_at})`);
          const result = cachedListing.value;
          result.fromCache = true;
          result.cachedAt = cachedListing.created_at;
          result.companySlug = companySlug;
          return new Response(JSON.stringify(result), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }

      console.log(`Cache miss ou forceRefresh para ${companySlug}:${listingCacheKey}, buscando da API Omie...`);

      let result;
      if (type === 'nfe') {
        result = await buildNfeResult(page, fetchLastPage, OMIE_APP_KEY, OMIE_APP_SECRET, nfeRange);
      } else {
        result = await buildNfceResult(page, OMIE_APP_KEY, OMIE_APP_SECRET);
      }

      // Save to listing cache (10 min TTL)
      await setCacheMinutes(listingCacheKey, result, LISTING_CACHE_TTL_MINUTES);

      const responseResult = {
        ...result,
        fromCache: false,
        cachedAt: new Date().toISOString(),
        companySlug,
      };

      return new Response(JSON.stringify(responseResult), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    });

  } catch (error) {
    console.error('Erro na edge function omie-invoices:', error);
    const errorMessage = error instanceof Error ? error.message : 'Erro desconhecido';
    const isAbort = errorMessage.includes('aborted') || errorMessage.includes('AbortError');
    const isTemporary = isAbort || errorMessage.includes('temporariamente') || errorMessage.includes('SOAP-ERROR') || errorMessage.includes('Consumo redundante');
    const userMessage = isAbort 
      ? 'A API do Omie demorou muito para responder. Tente novamente em alguns segundos.' 
      : errorMessage;
    return new Response(
      JSON.stringify({ error: userMessage, isTemporary }),
      { status: isTemporary ? 503 : 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
