import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { Switch } from "@/components/ui/switch";
import { useQuery, useQueries, useMutation, useQueryClient } from "@tanstack/react-query";

import { format, parse, isWithinInterval, startOfDay, endOfDay, subDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId, getActiveCompanySlug, getActiveCity } from "@/lib/company";
import { useAuth } from "@/hooks/useAuth";
import { canDistributeRoutes, checkForProduct, countChecked, invoiceCheckedQty, isInvoiceCheckDone, mergeInteriorChecks, normalizeNfNumber as nfKey, normalizeOrderNumber, routeProductRows, type InteriorOmieConference, type InvoiceCheck } from "@/lib/omieInvoiceChecks";
import { normalizeBairro, zonaManaus, ZONA_ORDER } from "@/lib/manausZones";
import { DriverSuggestionBox } from "@/components/DriverSuggestionBox";
import { RouteEditDialog } from "@/components/routes/RouteEditDialog";
import { InvoiceLabelDialog, type InvoiceLabelTarget } from "@/components/routes/InvoiceLabelDialog";
import type { Route } from "@/components/routes/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

import { Badge } from "@/components/ui/badge";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "sonner";
import { FileText, Download, Loader2, MapPin, User, Package, CalendarIcon, ChevronLeft, ChevronRight, CreditCard, ShoppingCart, AlertTriangle, Search, Upload, Camera, Sun, Moon, Pencil, Check, ScanBarcode, Printer } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { BarcodeScanDialog } from "@/components/conference/BarcodeScanDialog";
import { EanRefresh, EanTag } from "@/components/conference/EanInfo";
import { useProductEans } from "@/hooks/useProductEans";
import { fmtQty, type ScanItem } from "@/lib/barcode";
import { unlockScanSound } from "@/lib/scanSound";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";


// Omie tPag fiscal codes mapped to local payment method names
const OMIE_PAYMENT_MAP: Record<string, string> = {
  '01': 'DINHEIRO',
  '02': 'COLETA', // Cheque -> closest match
  '03': 'CARTAO CREDITO',
  '04': 'CARTAO CREDITO', // Débito -> same category
  '05': 'COLETA', // Crédito Loja
  '14': 'BOLETO', // Duplicata -> Boleto
  '15': 'BOLETO',
  '17': 'PIX',
  '99': 'DINHEIRO',
};

interface OmieProduct {
  name: string;
  quantity: number;
  unit: string;
  unitValue: number;
  totalValue: number;
  code: string;
}

interface OmieInvoice {
  id: string | number;
  number: string | number;
  series: string;
  emissionDate: string;
  emissionTime?: string | null;
  clientId: number;
  clientName: string;
  clientCpfCnpj: string;
  address: {
    street: string;
    tradeName?: string;
    number: string;
    complement: string;
    neighborhood: string;
    city: string;
    state: string;
    cep: string;
  } | null;
  totalValue: number;
  status?: string;
  canceled?: boolean;
  paymentMethod?: string;
  accessKey?: string;
  orderId?: number;
  orderNumber?: string | null;
  orderObservation?: string;
  vendedorName?: string | null;
  products?: OmieProduct[];
  volumes?: number | null;
  docType?: 'nfe' | 'nfce';
}


interface OmieResponse {
  type: 'nfe' | 'nfce';
  page: number;
  totalPages: number;
  totalRecords: number;
  invoices: OmieInvoice[];
  requestedPage?: 'last'; // when we requested the last page
}

export default function OmieImport() {
  const queryClient = useQueryClient();
  const { role } = useAuth();
  // Só o gestor cria e distribui rotas; os demais perfis com acesso apenas conferem os produtos.
  const canDistribute = canDistributeRoutes(role);
  const [currentPage, setCurrentPage] = useState<number | null>(null);

  const [dialogPeriod, setDialogPeriod] = useState<'MANHA' | 'TARDE'>('MANHA');
  const [dialogInvoice, setDialogInvoice] = useState<OmieInvoice | null>(null);
  const [dialogDriverId, setDialogDriverId] = useState<string>('');
  const [dialogVehicleId, setDialogVehicleId] = useState<string>('');
  const [dialogConsultantId, setDialogConsultantId] = useState<string>('');
  const [dialogPaymentMethodId, setDialogPaymentMethodId] = useState<string>('');
  const [productsInvoice, setProductsInvoice] = useState<OmieInvoice | null>(null);
  const [labelTarget, setLabelTarget] = useState<InvoiceLabelTarget | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [dialogUrgent, setDialogUrgent] = useState(false);
  const [dialogDate, setDialogDate] = useState<Date>(new Date());
  const [createdInvoices, setCreatedInvoices] = useState<Set<string | number>>(new Set());
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractedData, setExtractedData] = useState<any>(null);
  const [extractDialogOpen, setExtractDialogOpen] = useState(false);
  const [extractFormData, setExtractFormData] = useState({
    client: '',
    neighborhood: '',
    address: '',
    cep: '',
    observation: '',
    driverId: '',
    vehicleId: '',
    consultantId: '',
    paymentMethodId: '',
    period: 'MANHA' as 'MANHA' | 'TARDE',
    urgent: false,
  });
  const [extractedProducts, setExtractedProducts] = useState<Array<{
    name: string; code: string | null; quantity: number; unit: string; unit_value: number | null; total_value: number | null;
  }>>([]);
  // Query existing routes to find already-imported NF numbers (with details for hover)
  const { data: existingRoutes } = useQuery({
    queryKey: ['existing-route-nf-numbers', getActiveCompanyId()],
    queryFn: async () => {
      const allRoutes: any[] = [];
      let from = 0;
      const pageSize = 1000;
      while (true) {
        const { data } = await supabase
          .from('routes')
          .select('id, observation, client, neighborhood, address, cep, period, date, driver_id, consultant_id, payment_method_id')
          .eq('company_id', getActiveCompanyId())
          .like('observation', 'NF %')
          .range(from, from + pageSize - 1);
        if (!data || data.length === 0) break;
        allRoutes.push(...data);
        if (data.length < pageSize) break;
        from += pageSize;
      }
      return allRoutes;
    },
  });

  // Query master data for selectors
  const { data: drivers } = useQuery({
    queryKey: ['drivers', 'with-vehicle', getActiveCompanyId()],
    queryFn: async () => {
      const { data } = await supabase.from('drivers').select('id, name, default_vehicle_id').eq('company_id', getActiveCompanyId()).order('name');
      return data || [];
    },
  });

  // Ao escolher o motorista, já seleciona o veículo vinculado a ele
  const vehicleForDriver = (driverId: string, current: string) => {
    const linked = drivers?.find(d => d.id === driverId)?.default_vehicle_id;
    return linked || current;
  };

  const [panelMode, setPanelMode] = useState<'compacto' | 'detalhado' | 'oculto'>(() => (localStorage.getItem('omie-driver-panel') as any) || 'compacto');
  const changePanelMode = (m: 'compacto' | 'detalhado' | 'oculto') => { setPanelMode(m); localStorage.setItem('omie-driver-panel', m); };
  // Rotas de hoje por motorista e turno
  const { data: driverTodayStats = [] } = useQuery({
    queryKey: ['routes', 'driver-today-stats', getActiveCompanyId()],
    refetchInterval: 15000,
    queryFn: async () => {
      const { data } = await supabase
        .from('routes')
        .select('driver_id, period, neighborhood, driver:drivers(name, color)')
        .eq('company_id', getActiveCompanyId())
        .eq('date', format(new Date(), 'yyyy-MM-dd'))
        .not('driver_id', 'is', null);
      type Bairro = { name: string; zona: string | null; count: number };
      type Turno = 'MANHA' | 'TARDE';
      const map = new Map<string, { id: string; name: string; color: string; manha: number; tarde: number; bairros: Record<Turno, Map<string, Bairro>> }>();
      const isManaus = getActiveCity().city.toLowerCase() === 'manaus';
      (data || []).forEach((r: any) => {
        const cur = map.get(r.driver_id) || { id: r.driver_id, name: r.driver?.name || '—', color: r.driver?.color || 'hsl(var(--primary))', manha: 0, tarde: 0, bairros: { MANHA: new Map(), TARDE: new Map() } };
        const turno: Turno = r.period === 'MANHA' ? 'MANHA' : 'TARDE';
        if (turno === 'MANHA') cur.manha++; else cur.tarde++;
        const key = normalizeBairro(r.neighborhood);
        if (key && key !== 'N A') {
          const bm = cur.bairros[turno];
          const b = bm.get(key) || { name: (r.neighborhood || '').trim(), zona: isManaus ? zonaManaus(r.neighborhood) : null, count: 0 };
          b.count++;
          bm.set(key, b);
        }
        map.set(r.driver_id, cur);
      });
      const resumo = (bm: Map<string, Bairro>) => {
        const bairros = Array.from(bm.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
        const zonasMap = new Map<string, number>();
        bairros.forEach((b) => { if (b.zona) zonasMap.set(b.zona, (zonasMap.get(b.zona) || 0) + b.count); });
        const zonas = ZONA_ORDER.filter((z) => zonasMap.has(z)).map((z) => ({ zona: z, count: zonasMap.get(z)! }));
        return { bairros, zonas };
      };
      return Array.from(map.values())
        .map((d) => ({
          id: d.id, name: d.name, color: d.color, manha: d.manha, tarde: d.tarde,
          turnos: [
            { key: 'MANHA' as Turno, label: 'Manhã', total: d.manha, ...resumo(d.bairros.MANHA) },
            { key: 'TARDE' as Turno, label: 'Tarde', total: d.tarde, ...resumo(d.bairros.TARDE) },
          ].filter((t) => t.total > 0),
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },
  });
  const { data: vehicles } = useQuery({
    queryKey: ['vehicles', getActiveCompanyId()],
    queryFn: async () => {
      const { data } = await supabase.from('vehicles').select('id, plate').eq('company_id', getActiveCompanyId()).order('plate');
      return data || [];
    },
  });
  const { data: consultants } = useQuery({
    queryKey: ['consultants', getActiveCompanyId()],
    queryFn: async () => {
      const { data } = await supabase.from('consultants').select('id, name').eq('company_id', getActiveCompanyId()).order('name');
      return data || [];
    },
  });
  const { data: paymentMethods } = useQuery({
    queryKey: ['payment-methods', getActiveCompanyId()],
    queryFn: async () => {
      const { data } = await supabase.from('payment_methods').select('id, name').eq('company_id', getActiveCompanyId()).order('name');
      return data || [];
    },
  });

  // Normalize NF number: strip leading zeros for consistent comparison
  const normalizeNfNumber = (n: string | number) => String(n).replace(/^0+/, '') || '0';

  // Extract NF numbers from existing routes
  const importedNfNumbers = useMemo(() => {
    const set = new Set<string>();
    existingRoutes?.forEach((r) => {
      const match = r.observation?.match(/^NF\s+(\S+)/);
      if (match) set.add(normalizeNfNumber(match[1]));
    });
    createdInvoices.forEach(id => set.add(normalizeNfNumber(id)));
    return set;
  }, [existingRoutes, createdInvoices]);

  // Map NF number -> route details for hover
  const importedRoutesByNf = useMemo(() => {
    const map = new Map<string, any>();
    existingRoutes?.forEach((r) => {
      const match = r.observation?.match(/^NF\s+(\S+)/);
      if (!match) return;
      const key = normalizeNfNumber(match[1]);
      const prev = map.get(key);
      // Fica com a rota mais recente da NF (ex.: reagendada)
      if (!prev || String(r.date) >= String(prev.date)) map.set(key, r);
    });
    return map;
  }, [existingRoutes]);

  // Editar a rota já criada direto desta tela
  const [editingRoute, setEditingRoute] = useState<Route | null>(null);
  const [loadingEditNf, setLoadingEditNf] = useState<string | null>(null);
  const openRouteEditor = async (nf: string | number) => {
    const key = normalizeNfNumber(nf);
    const r = importedRoutesByNf.get(key);
    if (!r?.id) {
      toast.info('A rota desta nota acabou de ser criada. Toque em Atualizar e tente de novo.');
      return;
    }
    setLoadingEditNf(key);
    const { data, error } = await supabase.from('routes').select('*').eq('id', r.id).maybeSingle();
    setLoadingEditNf(null);
    if (error || !data) {
      toast.error('Não consegui abrir a rota desta nota.');
      return;
    }
    setEditingRoute(data as unknown as Route);
  };

  const driverName = (id?: string | null) => drivers?.find(d => d.id === id)?.name;
  const consultantName = (id?: string | null) => consultants?.find(c => c.id === id)?.name;
  const paymentName = (id?: string | null) => paymentMethods?.find(p => p.id === id)?.name;


  // Resolve payment method ID from Omie tPag code
  const resolvePaymentMethodId = useCallback((tPag?: string): string | null => {
    if (!tPag || !paymentMethods) return null;
    const mappedName = OMIE_PAYMENT_MAP[tPag];
    if (!mappedName) return null;
    const found = paymentMethods.find(pm => pm.name === mappedName);
    return found?.id || null;
  }, [paymentMethods]);

  const [startDate, setStartDate] = useState<Date | undefined>(subDays(new Date(), 1));
  const [endDate, setEndDate] = useState<Date | undefined>(new Date());
  const [searchTerm, setSearchTerm] = useState("");
  const [fetchCounter, setFetchCounter] = useState(0);
  const [autoSearch, setAutoSearch] = useState(
    () => localStorage.getItem("omie-import-auto") !== "0"
  );
  const [lastSearch, setLastSearch] = useState<Date | null>(null);

  // NF-e são buscadas pelo período escolhido (assim notas de dias anteriores aparecem)
  const nfeDateFrom = startDate ? format(startDate, "dd/MM/yyyy") : null;
  const nfeDateTo = (endDate ?? startDate) ? format((endDate ?? startDate)!, "dd/MM/yyyy") : null;

  // Último resultado de cada tipo, com a página e o período a que pertence
  const lastResults = useRef<Partial<Record<'nfe' | 'nfce', { key: string; data: OmieResponse }>>>({});
  const listKey = (docType: 'nfe' | 'nfce') =>
    `${getActiveCompanyId()}|${currentPage}|${docType === 'nfe' ? `${nfeDateFrom}-${nfeDateTo}` : ''}`;

  // Fetch NF-e and NFC-e in parallel and merge into a single list
  const queries = useQueries({
    queries: (['nfe', 'nfce'] as const).map((docType) => ({
      queryKey: ['omie-invoices', docType, currentPage, fetchCounter, docType === 'nfe' ? `${nfeDateFrom}-${nfeDateTo}` : ''],
      queryFn: async () => {
        const useRange = docType === 'nfe' && !!nfeDateFrom && !!nfeDateTo;
        const { data, error } = await supabase.functions.invoke('omie-invoices', {
          body: {
            type: docType,
            companyId: getActiveCompanyId(),
            page: currentPage ?? 1,
            fetchLastPage: currentPage === null,
            ...(useRange ? { dateFrom: nfeDateFrom, dateTo: nfeDateTo } : {}),
          },
        });
        if (error) throw error;
        if (data.error) throw new Error(data.error);
        lastResults.current[docType] = { key: listKey(docType), data: data as OmieResponse };
        return data as OmieResponse;
      },
      enabled: fetchCounter > 0,
      // Enquanto atualiza, a lista já carregada do mesmo período continua na tela
      placeholderData: () => {
        const last = lastResults.current[docType];
        return last?.key === listKey(docType) ? last.data : undefined;
      },
      staleTime: 10 * 60 * 1000,
      gcTime: 30 * 60 * 1000,
    })),
  });
  const nfeQuery = queries[0];
  const nfceQuery = queries[1];
  const isLoading = nfeQuery.isFetching || nfceQuery.isFetching;
  // A busca automática espera a anterior terminar: recomeçar no meio descartava o resultado
  const isFetchingRef = useRef(false);
  isFetchingRef.current = isLoading;
  const error = (nfeQuery.error || nfceQuery.error) as Error | null;
  const data = useMemo(() => {
    if (!nfeQuery.data && !nfceQuery.data) return null;
    const nfeInvoices = (nfeQuery.data?.invoices ?? []).map(i => ({ ...i, docType: 'nfe' as const }));
    const nfceInvoices = (nfceQuery.data?.invoices ?? []).map(i => ({ ...i, docType: 'nfce' as const }));
    return {
      invoices: [...nfeInvoices, ...nfceInvoices],
      page: nfeQuery.data?.page ?? nfceQuery.data?.page ?? 1,
      totalPages: Math.max(nfeQuery.data?.totalPages ?? 0, nfceQuery.data?.totalPages ?? 0),
      totalRecords: (nfeQuery.data?.totalRecords ?? 0) + (nfceQuery.data?.totalRecords ?? 0),
    };
  }, [nfeQuery.data, nfceQuery.data]);

  // 1ª conferência feita nas notas (antes de a rota existir)
  const checkKey = (inv: Pick<OmieInvoice, 'docType' | 'number'>) => `${inv.docType ?? 'nfe'}:${nfKey(inv.number)}`;
  const listedNfNumbers = useMemo(
    () => Array.from(new Set((data?.invoices ?? []).map((i) => nfKey(i.number)))).sort(),
    [data?.invoices],
  );
  const fetchInvoiceChecks = async (numbers: string[]): Promise<InvoiceCheck[]> => {
    const rows: InvoiceCheck[] = [];
    for (let i = 0; i < numbers.length; i += 150) {
      let from = 0;
      while (true) {
        const { data: page, error } = await (supabase as any)
          .from('omie_invoice_checks')
          .select('doc_type, nf_number, item_index, product_code, product_name, checked_by, checked_by_name, checked_at, quantity_checked')
          .eq('company_id', getActiveCompanyId())
          .in('nf_number', numbers.slice(i, i + 150))
          .order('id')
          .range(from, from + 999);
        if (error) throw error;
        rows.push(...((page ?? []) as InvoiceCheck[]));
        if (!page || page.length < 1000) break;
        from += page.length;
      }
    }
    return rows;
  };
  const invoiceChecksQuery = useQuery({
    queryKey: ['omie-invoice-checks', getActiveCompanyId(), listedNfNumbers],
    queryFn: () => fetchInvoiceChecks(listedNfNumbers),
    enabled: listedNfNumbers.length > 0,
    refetchInterval: 30000,
  });

  // 1ª conferência já feita na Entrega para o interior (Stock 360) vinculada ao pedido da Omie
  const isStock360 = getActiveCompanySlug() === 'stock360';
  const listedOrderNumbers = useMemo(
    () => Array.from(new Set((data?.invoices ?? []).map((i) => normalizeOrderNumber(i.orderNumber)).filter(Boolean))).sort(),
    [data?.invoices],
  );
  useQuery({
    queryKey: ['interior-sync-conferences', getActiveCompanyId()],
    queryFn: async () => {
      await supabase.functions.invoke('interior-proxy', { body: { acao: 'sincronizar_conferencias' } });
      queryClient.invalidateQueries({ queryKey: ['interior-omie-conferences'] });
      return true;
    },
    enabled: isStock360,
    staleTime: 2 * 60 * 1000,
    retry: false,
  });
  const fetchInteriorConferences = async (orderNums: string[]): Promise<InteriorOmieConference[]> => {
    if (!isStock360 || !orderNums.length) return [];
    const { data: rows, error } = await (supabase as any)
      .from('interior_omie_conferences')
      .select('numero_pedido_omie, pedido_id, conferido_by, conferido_by_name, conferido_at, items')
      .eq('company_id', getActiveCompanyId())
      .in('numero_pedido_omie', orderNums);
    if (error) throw error;
    return (rows ?? []) as InteriorOmieConference[];
  };
  const interiorConferencesQuery = useQuery({
    queryKey: ['interior-omie-conferences', getActiveCompanyId(), listedOrderNumbers],
    queryFn: () => fetchInteriorConferences(listedOrderNumbers),
    enabled: isStock360 && listedOrderNumbers.length > 0,
    refetchInterval: 30000,
  });
  const interiorByOrderNumber = useMemo(() => {
    const map = new Map<string, InteriorOmieConference>();
    (interiorConferencesQuery.data ?? []).forEach((c) => map.set(c.numero_pedido_omie, c));
    return map;
  }, [interiorConferencesQuery.data]);

  const checksByInvoice = useMemo(() => {
    const map = new Map<string, InvoiceCheck[]>();
    (invoiceChecksQuery.data ?? []).forEach((c) => {
      const k = `${c.doc_type}:${c.nf_number}`;
      map.set(k, [...(map.get(k) ?? []), c]);
    });
    if (interiorByOrderNumber.size > 0) {
      (data?.invoices ?? []).forEach((inv) => {
        const ord = normalizeOrderNumber(inv.orderNumber);
        const interior = ord ? interiorByOrderNumber.get(ord) : null;
        if (!interior) return;
        const k = checkKey(inv);
        map.set(k, mergeInteriorChecks(inv.products, map.get(k), interior));
      });
    }
    return map;
  }, [invoiceChecksQuery.data, interiorByOrderNumber, data?.invoices]);

  // Soma uma quantidade à conferência do produto. Produto já completo não muda: vale quem conferiu primeiro.
  const conferInvoiceProduct = async (invoice: OmieInvoice, index: number, product: OmieProduct, qty: number) => {
    const { error } = await supabase.rpc('confer_invoice_product', {
      _company_id: getActiveCompanyId(),
      _doc_type: invoice.docType ?? 'nfe',
      _nf_number: nfKey(invoice.number),
      _item_index: index,
      _product_code: product.code || null,
      _product_name: product.name,
      _qty: qty,
      _total: product.quantity || 1,
    });
    if (error) throw error;
  };

  const toggleCheckMutation = useMutation({
    mutationFn: async ({ invoice, index, product, checked }: { invoice: OmieInvoice; index: number; product: OmieProduct; checked: boolean }) => {
      if (checked) return conferInvoiceProduct(invoice, index, product, product.quantity || 1);
      const { error } = await supabase.from('omie_invoice_checks').delete().match({
        company_id: getActiveCompanyId(), doc_type: invoice.docType ?? 'nfe', nf_number: nfKey(invoice.number), item_index: index,
      });
      if (error) throw error;
    },
    onError: () => toast.error('Não consegui salvar a conferência. Tente de novo.'),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['omie-invoice-checks'] }),
  });

  // Conferência por código de barras (nota de foto/PDF não tem conferência prévia)
  const conferInvoice = productsInvoice && productsInvoice.id !== 'extract' ? productsInvoice : null;
  const eans = useProductEans((conferInvoice?.products ?? []).map((p) => p.code), !!conferInvoice);
  const openScanner = () => {
    unlockScanSound();
    setScanOpen(true);
  };
  const scanItems: ScanItem[] = (conferInvoice?.products ?? []).map((p, i) => ({
    key: String(i),
    name: p.name,
    code: p.code,
    ean: eans.eanOf(p.code),
    unit: p.unit,
    total: p.quantity,
    done: invoiceCheckedQty(checkForProduct(checksByInvoice.get(checkKey(conferInvoice!)), i, p), p),
  }));
  const saveScan = async (item: ScanItem, qty: number) => {
    const index = Number(item.key);
    await conferInvoiceProduct(conferInvoice!, index, conferInvoice!.products![index], qty);
    await queryClient.invalidateQueries({ queryKey: ['omie-invoice-checks'] });
  };


  // Filter invoices by date range and search term client-side
  const filteredInvoices = useMemo(() => {
    if (!data?.invoices) return [];
    
    let result = data.invoices;

    // Date filter
    if (startDate || endDate) {
      result = result.filter((invoice) => {
        if (!invoice.emissionDate) return false;
        try {
          const invoiceDate = parse(invoice.emissionDate, 'dd/MM/yyyy', new Date());
          if (startDate && endDate) {
            return isWithinInterval(invoiceDate, {
              start: startOfDay(startDate),
              end: endOfDay(endDate),
            });
          } else if (startDate) {
            return invoiceDate >= startOfDay(startDate);
          } else if (endDate) {
            return invoiceDate <= endOfDay(endDate);
          }
          return true;
        } catch {
          return true;
        }
      });
    }

    // Search filter
    if (searchTerm.trim()) {
      const term = searchTerm.trim().toLowerCase();
      result = result.filter((invoice) => {
        const clientMatch = invoice.clientName?.toLowerCase().includes(term);
        const numberMatch = String(invoice.number).toLowerCase().includes(term);
        return clientMatch || numberMatch;
      });
    }

    // Sort by emission date/time desc, then by NF number desc
    result = [...result].sort((a, b) => {
      const parseDT = (inv: OmieInvoice) => {
        try {
          const d = inv.emissionDate ? parse(inv.emissionDate, 'dd/MM/yyyy', new Date()) : new Date(0);
          if (inv.emissionTime) {
            const [h, m, s] = inv.emissionTime.split(':').map(Number);
            d.setHours(h || 0, m || 0, s || 0, 0);
          }
          return d.getTime();
        } catch { return 0; }
      };
      const diff = parseDT(b) - parseDT(a);
      if (diff !== 0) return diff;
      return Number(b.number) - Number(a.number);
    });

    return result;
  }, [data?.invoices, startDate, endDate, searchTerm]);

  const formatBRL = (value?: number | null) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value) || 0);

  const openInvoiceLabel = (invoice: OmieInvoice, fromCreateDialog = false) => {
    const driver = fromCreateDialog && dialogDriverId && dialogDriverId !== 'none'
      ? drivers?.find((d) => d.id === dialogDriverId)?.name ?? null
      : null;
    const plate = fromCreateDialog && dialogVehicleId && dialogVehicleId !== 'none'
      ? vehicles?.find((v) => v.id === dialogVehicleId)?.plate ?? null
      : null;
    setLabelTarget({
      clientName: invoice.clientName || `Cliente ${invoice.clientId}`,
      address: invoice.address
        ? `${invoice.address.street}, ${invoice.address.number}${invoice.address.complement ? ` - ${invoice.address.complement}` : ''}`
        : null,
      neighborhood: invoice.address?.neighborhood || null,
      city: invoice.address?.city || null,
      state: invoice.address?.state || null,
      cep: invoice.address?.cep || null,
      nfeNumber: invoice.number ? String(invoice.number) : null,
      volumes: invoice.volumes && invoice.volumes > 0 ? invoice.volumes : null,
      date: fromCreateDialog ? format(dialogDate, 'dd/MM/yyyy') : (invoice.emissionDate || null),
      driver,
      plate,
    });
  };

  const createRoutesMutation = useMutation({
    mutationFn: async ({ invoice, driverId, vehicleId, consultantId, paymentMethodId, urgent, period, routeDateParam }: { 
      invoice: OmieInvoice; driverId: string; vehicleId: string; consultantId: string; paymentMethodId: string; urgent: boolean; period: 'MANHA' | 'TARDE'; routeDateParam: Date;
    }) => {
      const routeDate = format(routeDateParam, 'yyyy-MM-dd');
      
      const routeToCreate = {
        company_id: getActiveCompanyId(),
        client: invoice.clientName || `Cliente ${invoice.clientId}`,
        neighborhood: invoice.address?.neighborhood || 'N/A',
        address: invoice.address 
          ? `${invoice.address.street}, ${invoice.address.number}${invoice.address.complement ? ` - ${invoice.address.complement}` : ''}`
          : null,
        cep: invoice.address?.cep || null,
        city: invoice.address?.city || null,
        client_trade_name: invoice.address?.tradeName || null,
        observation: `NF ${invoice.number}${invoice.orderObservation ? ' - ' + invoice.orderObservation : ''}`,
        nfe_number: invoice.number ? String(invoice.number) : null,
        volumes: invoice.volumes && invoice.volumes > 0 ? invoice.volumes : null,
        date: routeDate,
        period: period,
        order_number: 1,
        status: 'NAO_ENTREGUE' as const,
        driver_id: (driverId && driverId !== 'none') ? driverId : null,
        vehicle_id: (vehicleId && vehicleId !== 'none') ? vehicleId : null,
        consultant_id: (consultantId && consultantId !== 'none') ? consultantId : null,
        payment_method_id: (paymentMethodId && paymentMethodId !== 'none') ? paymentMethodId : null,
        urgent: urgent,
      };

      const { data, error } = await supabase
        .from('routes')
        .insert([routeToCreate])
        .select();

      if (error) throw error;

      // Save products if available
      if (invoice.products && invoice.products.length > 0 && data && data.length > 0) {
        const routeId = data[0].id;
        // A 1ª conferência feita na nota segue para a rota, com o nome de quem conferiu.
        let checks: InvoiceCheck[] = [];
        try {
          const docType = invoice.docType ?? 'nfe';
          checks = (await fetchInvoiceChecks([nfKey(invoice.number)])).filter((c) => c.doc_type === docType);
          const ord = normalizeOrderNumber(invoice.orderNumber);
          if (isStock360 && ord) {
            const [interior] = await fetchInteriorConferences([ord]);
            if (interior) checks = mergeInteriorChecks(invoice.products, checks, interior);
          }
        } catch (e) {
          console.error('Error reading invoice checks:', e);
          toast.warning('A rota foi criada, mas não consegui trazer a conferência feita na nota.');
        }
        const productRows = routeProductRows(routeId, invoice.products, checks);
        const { error: prodError } = await supabase
          .from('route_products')
          .insert(productRows);
        if (prodError) console.error('Error saving products:', prodError);
      }

      return { data, invoice };
    },
    onSuccess: ({ data, invoice }) => {
      toast.success(`Rota criada com sucesso!`);
      setCreatedInvoices(prev => {
        const next = new Set(prev);
        next.add(normalizeNfNumber(invoice.number));
        return next;
      });
      setDialogInvoice(null);
      queryClient.invalidateQueries({ queryKey: ['routes'] });
      queryClient.invalidateQueries({ queryKey: ['existing-route-nf-numbers'] });
    },
    onError: (error) => {
      toast.error(`Erro ao criar rota: ${error.message}`);
    },
  });

  const handleSearch = useCallback(() => {
    setCurrentPage(null);
    setLastSearch(new Date());
    setTimeout(() => setFetchCounter(c => c + 1), 0);
  }, []);

  // Busca automática a cada 60s (intervalo ágil e seguro para a API Omie)
  useEffect(() => {
    localStorage.setItem("omie-import-auto", autoSearch ? "1" : "0");
    if (!autoSearch) return;
    handleSearch();
    const id = setInterval(() => { if (!isFetchingRef.current) handleSearch(); }, 60000);
    return () => clearInterval(id);
  }, [autoSearch, handleSearch]);

  const handlePageChange = useCallback((newPage: number) => {
    setCurrentPage(newPage);
    setTimeout(() => setFetchCounter(c => c + 1), 0);
  }, []);

  const resolveConsultantId = useCallback((vendedorName?: string | null): string => {
    if (!vendedorName || !consultants) return '';
    const normalized = (s: string) => s.toLowerCase().trim();
    // Try exact match first
    const exact = consultants.find(c => normalized(c.name) === normalized(vendedorName));
    if (exact) return exact.id;
    // Try partial match (vendedor name contains consultant name or vice versa)
    const partial = consultants.find(c =>
      normalized(vendedorName).includes(normalized(c.name)) ||
      normalized(c.name).includes(normalized(vendedorName))
    );
    return partial?.id || '';
  }, [consultants]);

  // Cria o consultor automaticamente quando o vendedor da Omie ainda não existe
  const ensureConsultantId = useCallback(async (vendedorName?: string | null): Promise<string> => {
    const existing = resolveConsultantId(vendedorName);
    if (existing || !vendedorName?.trim()) return existing;
    const name = vendedorName.trim().toUpperCase().slice(0, 100);
    const { data, error } = await supabase
      .from('consultants')
      .insert({ name, company_id: getActiveCompanyId() })
      .select('id')
      .single();
    if (error || !data) return '';
    queryClient.invalidateQueries({ queryKey: ['consultants'] });
    toast.success(`Consultor "${name}" cadastrado automaticamente`);
    return data.id;
  }, [resolveConsultantId, queryClient]);

  // Cria a forma de pagamento automaticamente quando ainda não existe
  const ensurePaymentMethodId = useCallback(async (tPag?: string): Promise<string> => {
    const existing = resolvePaymentMethodId(tPag);
    if (existing) return existing;
    const mappedName = tPag ? OMIE_PAYMENT_MAP[tPag] : undefined;
    if (!mappedName) return '';
    const { data, error } = await supabase
      .from('payment_methods')
      .insert({ name: mappedName, company_id: getActiveCompanyId() })
      .select('id')
      .single();
    if (error || !data) return '';
    queryClient.invalidateQueries({ queryKey: ['payment-methods'] });
    toast.success(`Pagamento "${mappedName}" cadastrado automaticamente`);
    return data.id;
  }, [resolvePaymentMethodId, queryClient]);

  const handleOpenInvoiceDialog = async (invoice: OmieInvoice) => {
    if (importedNfNumbers.has(normalizeNfNumber(invoice.number))) return;
    setDialogDriverId('');
    setDialogVehicleId('');
    setDialogConsultantId('');
    setDialogPaymentMethodId('');
    setDialogUrgent(false);
    setDialogDate(new Date());
    // Auto-detect period based on current time
    const currentHour = new Date().getHours();
    setDialogPeriod(currentHour < 12 ? 'MANHA' : 'TARDE');
    setDialogInvoice(invoice);

    // Consultor e pagamento vindos da Omie (criados se não existirem)
    const [autoConsultantId, autoPaymentId] = await Promise.all([
      ensureConsultantId(invoice.vendedorName),
      ensurePaymentMethodId(invoice.paymentMethod),
    ]);
    setDialogConsultantId(autoConsultantId);
    setDialogPaymentMethodId(autoPaymentId);
  };


  const handleCreateRoute = () => {
    if (!dialogInvoice) return;
    createRoutesMutation.mutate({
      invoice: dialogInvoice,
      driverId: dialogDriverId,
      vehicleId: dialogVehicleId,
      consultantId: dialogConsultantId,
      paymentMethodId: dialogPaymentMethodId,
      urgent: dialogUrgent,
      period: dialogPeriod,
      routeDateParam: dialogDate,
    });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    // Max 10MB
    if (file.size > 10 * 1024 * 1024) {
      toast.error('Arquivo muito grande. Máximo 10MB.');
      return;
    }

    setIsExtracting(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = reader.result as string;
          resolve(result.split(',')[1]); // Remove data:...;base64, prefix
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const { data, error } = await supabase.functions.invoke('extract-invoice-data', {
        body: { fileBase64: base64, fileName: file.name, mimeType: file.type },
      });

      if (error) throw error;
      if (data.error) throw new Error(data.error);

      const extracted = data.data;
      setExtractedData(extracted);

      // Auto-resolve consultant
      const autoConsultantId = resolveConsultantId(extracted.seller_name);
      // Auto-resolve payment method
      let autoPaymentId = '';
      if (extracted.payment_method && paymentMethods) {
        const found = paymentMethods.find(pm => 
          pm.name.toLowerCase() === extracted.payment_method?.toLowerCase()
        );
        autoPaymentId = found?.id || '';
      }

      const currentHour = new Date().getHours();
      setExtractFormData({
        client: extracted.client_name || '',
        neighborhood: extracted.neighborhood || '',
        address: extracted.address || '',
        cep: extracted.cep || '',
        observation: extracted.invoice_number ? `NF ${extracted.invoice_number}${extracted.observation ? ' - ' + extracted.observation : ''}` : (extracted.observation || ''),
        driverId: '',
        vehicleId: '',
        consultantId: autoConsultantId,
        paymentMethodId: autoPaymentId,
        period: currentHour < 12 ? 'MANHA' : 'TARDE',
        urgent: false,
      });

      setExtractedProducts(
        (extracted.products || []).map((p: any) => ({
          name: p.name || '',
          code: p.code || null,
          quantity: p.quantity || 1,
          unit: p.unit || 'UN',
          unit_value: p.unit_value || null,
          total_value: p.total_value || null,
        }))
      );

      setExtractDialogOpen(true);
      toast.success('Dados extraídos com sucesso!');
    } catch (err: any) {
      toast.error(`Erro ao extrair dados: ${err.message}`);
    } finally {
      setIsExtracting(false);
      // Reset file input
      e.target.value = '';
    }
  };

  const handleCreateRouteFromExtract = async () => {
    const today = format(new Date(), 'yyyy-MM-dd');
    const routeToCreate = {
      company_id: getActiveCompanyId(),
      client: extractFormData.client || 'Cliente não identificado',
      neighborhood: extractFormData.neighborhood || 'N/A',
      address: extractFormData.address || null,
      cep: extractFormData.cep || null,
      observation: extractFormData.observation || null,
      date: today,
      period: extractFormData.period,
      order_number: 1,
      status: 'NAO_ENTREGUE' as const,
      driver_id: (extractFormData.driverId && extractFormData.driverId !== 'none') ? extractFormData.driverId : null,
      vehicle_id: (extractFormData.vehicleId && extractFormData.vehicleId !== 'none') ? extractFormData.vehicleId : null,
      consultant_id: (extractFormData.consultantId && extractFormData.consultantId !== 'none') ? extractFormData.consultantId : null,
      payment_method_id: (extractFormData.paymentMethodId && extractFormData.paymentMethodId !== 'none') ? extractFormData.paymentMethodId : null,
      urgent: extractFormData.urgent,
    };

    try {
      const { data: routeData, error } = await supabase.from('routes').insert([routeToCreate]).select();
      if (error) throw error;

      if (extractedProducts.length > 0 && routeData && routeData.length > 0) {
        const routeId = routeData[0].id;
        const productRows = extractedProducts.map((p) => ({
          route_id: routeId,
          name: p.name,
          code: p.code,
          family: (p as any).family ?? null,
          quantity: p.quantity,
          unit: p.unit || 'UN',
          unit_value: p.unit_value,
          total_value: p.total_value,
        }));
        await supabase.from('route_products').insert(productRows);
      }

      toast.success('Rota criada com sucesso!');
      setExtractDialogOpen(false);
      setExtractedData(null);
      queryClient.invalidateQueries({ queryKey: ['routes'] });
    } catch (err: any) {
      toast.error(`Erro ao criar rota: ${err.message}`);
    }
  };

  const formatAddress = (address: OmieInvoice['address']) => {
    if (!address) return 'Endereço não disponível';
    return `${address.street}, ${address.number} - ${address.neighborhood}, ${address.city}/${address.state}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Importar do Omie</h1>
          <p className="text-muted-foreground">
            {canDistribute
              ? 'Busque notas fiscais do Omie e crie rotas de entrega automaticamente'
              : 'Abra uma nota para fazer a 1ª conferência dos produtos'}
          </p>
        </div>
        {canDistribute && (
        <div>
          <input
            type="file"
            id="invoice-file-upload"
            className="hidden"
            accept="image/*,application/pdf,.pdf"
            onChange={handleFileUpload}
          />
          <Button
            variant="outline"
            onClick={() => document.getElementById('invoice-file-upload')?.click()}
            disabled={isExtracting}
          >
            {isExtracting ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Extraindo...
              </>
            ) : (
              <>
                <Camera className="w-4 h-4 mr-2" />
                Importar com Foto/PDF
              </>
            )}
          </Button>
        </div>
        )}
      </div>

      {/* Painel: rotas de hoje por motorista */}
      {canDistribute && (
      <Card className="sticky top-0 z-30 shadow-lg">
        <CardHeader className="py-2 flex flex-row items-center justify-between gap-2 space-y-0">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <User className="w-4 h-4 text-primary" /> Rotas de hoje por motorista
            </CardTitle>
            <CardDescription className="text-xs">{format(new Date(), "dd/MM/yyyy")} · atualiza sozinho</CardDescription>
          </div>
          <div className="flex gap-1">
            {(['compacto', 'detalhado', 'oculto'] as const).map((m) => (
              <Button key={m} size="sm" variant={panelMode === m ? 'default' : 'outline'} className="h-7 px-2 text-xs capitalize" onClick={() => changePanelMode(m)}>{m === 'oculto' ? 'Ocultar' : m}</Button>
            ))}
          </div>
        </CardHeader>
        {panelMode !== 'oculto' && (
        <CardContent className={cn("pb-3", panelMode === 'detalhado' && "max-h-[45vh] overflow-y-auto")}>
          {driverTodayStats.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma rota criada hoje ainda.</p>
          ) : (
            panelMode === 'compacto' ? (
            <div className="flex flex-wrap gap-2">
              {driverTodayStats.map((d) => (
                <div key={d.id} className="flex items-center gap-2 rounded-md border border-border bg-muted/30 px-2 py-1 text-xs" style={{ borderLeft: `4px solid ${d.color}` }}
                  title={d.turnos.map((t) => `${t.label}: ${t.bairros.map((b) => b.name).join(', ')}`).join('\n')}>
                  <span className="font-semibold max-w-[110px] truncate">{d.name}</span>
                  <span className="flex items-center gap-0.5 tabular-nums"><Sun className="w-3 h-3 text-primary" />{d.manha}</span>
                  <span className="flex items-center gap-0.5 tabular-nums"><Moon className="w-3 h-3 text-primary" />{d.tarde}</span>
                  <span className="font-bold text-primary tabular-nums">{d.manha + d.tarde}</span>
                </div>
              ))}
            </div>
            ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {driverTodayStats.map((d) => (
                <div key={d.id} className="rounded-lg border border-border bg-muted/30 p-3" style={{ borderLeft: `4px solid ${d.color}` }}>
                  <p className="font-semibold text-sm truncate">{d.name}</p>
                  <div className="flex gap-3 mt-2 text-xs">
                    <div className="text-center">
                      <p className="text-xl font-bold text-foreground tabular-nums">{d.manha}</p>
                      <p className="text-muted-foreground uppercase">Manhã</p>
                    </div>
                    <div className="text-center">
                      <p className="text-xl font-bold text-foreground tabular-nums">{d.tarde}</p>
                      <p className="text-muted-foreground uppercase">Tarde</p>
                    </div>
                    <div className="text-center">
                      <p className="text-xl font-bold text-primary tabular-nums">{d.manha + d.tarde}</p>
                      <p className="text-muted-foreground uppercase">Total</p>
                    </div>
                  </div>
                  {d.turnos.map((t) => (
                    <div key={t.key} className="mt-2 border-t border-border/60 pt-1.5">
                      <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-foreground">
                        {t.key === 'MANHA' ? <Sun className="w-3 h-3 text-primary" /> : <Moon className="w-3 h-3 text-primary" />}
                        {t.label} · {t.total}
                      </p>
                      {t.zonas.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {t.zonas.map((z) => (
                            <span key={z.zona} className="rounded-full border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary leading-none">
                              {z.zona === 'Rural' ? 'Rural' : `Z. ${z.zona}`} · {z.count}
                            </span>
                          ))}
                        </div>
                      )}
                      {t.bairros.length > 0 && (
                        <p
                          className="mt-1 text-[11px] leading-snug text-muted-foreground line-clamp-2"
                          title={t.bairros.map((b) => `${b.name} (${b.count})${b.zona ? ` · ${b.zona}` : ''}`).join('\n')}
                        >
                          {t.bairros.map((b, i) => (
                            <span key={b.name + i}>
                              {i > 0 && ' · '}
                              <span className="text-foreground/90">{b.name}</span>
                              {b.count > 1 && <span className="tabular-nums"> ({b.count})</span>}
                            </span>
                          ))}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
            )
          )}
        </CardContent>
        )}
      </Card>
      )}

      {/* Filtros */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Filtros de Busca</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">


            <div className="space-y-2">
              <Label>Data Inicial</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      "w-full justify-start text-left font-normal",
                      !startDate && "text-muted-foreground"
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {startDate ? format(startDate, "dd/MM/yyyy", { locale: ptBR }) : "Selecione"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={startDate}
                    onSelect={setStartDate}
                    initialFocus
                    locale={ptBR}
                    className={cn("p-3 pointer-events-auto")}
                  />
                </PopoverContent>
              </Popover>
            </div>

            <div className="space-y-2">
              <Label>Data Final</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      "w-full justify-start text-left font-normal",
                      !endDate && "text-muted-foreground"
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {endDate ? format(endDate, "dd/MM/yyyy", { locale: ptBR }) : "Selecione"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={endDate}
                    onSelect={setEndDate}
                    initialFocus
                    locale={ptBR}
                    className={cn("p-3 pointer-events-auto")}
                  />
                </PopoverContent>
              </Popover>
            </div>

            <div className="flex flex-col items-stretch justify-end gap-2">
              <div className="flex items-center gap-2 rounded-md border border-border px-3 py-2">
                <Switch
                  id="omie-auto"
                  checked={autoSearch}
                  onCheckedChange={setAutoSearch}
                />
                <Label htmlFor="omie-auto" className="cursor-pointer text-sm font-semibold">
                  Automático (60s)
                </Label>
                {lastSearch && (
                  <span className="ml-auto text-xs text-muted-foreground">
                    Última: {format(lastSearch, "HH:mm:ss")}
                  </span>
                )}
              </div>
              <Button onClick={handleSearch} disabled={isLoading} className="w-full">
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Buscando...
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4 mr-2" />
                    Buscar Notas
                  </>
                )}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Erro */}
      {error && (
        <Card className="border-destructive">
          <CardContent className="pt-6">
            <p className="text-destructive">{error.message}</p>
          </CardContent>
        </Card>
      )}

      {/* Resultados */}
      {data && (
        <Card>
          <CardHeader>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <CardTitle className="text-lg">
                  Notas Fiscais Encontradas
                </CardTitle>
                <CardDescription>
                  {filteredInvoices.length} de {data.invoices.length} nesta página ({data.totalRecords} total) • Página {data.page} de {data.totalPages}
                </CardDescription>
              </div>

              <div className="flex items-center gap-3 w-full md:w-auto">
                <div className="relative flex-1 md:w-64">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Buscar por cliente ou nº NF..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-9"
                  />
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {filteredInvoices.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
                <p>Nenhuma nota fiscal encontrada no período selecionado</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredInvoices.map((invoice) => (
                  <div
                    key={invoice.id}
                    className={`relative overflow-hidden p-4 rounded-lg border transition-colors ${
                      invoice.canceled
                        ? 'border-destructive bg-destructive/10 cursor-not-allowed'
                        : importedNfNumbers.has(normalizeNfNumber(invoice.number))
                          ? 'border-green-500 bg-green-500/10 cursor-pointer hover:bg-green-500/20'
                          : 'border-border hover:border-primary/50 hover:bg-primary/5 cursor-pointer'
                    }`}
                    onClick={() => {
                      if (invoice.canceled) return;
                      if (!canDistribute) {
                        setProductsInvoice(invoice);
                        return;
                      }
                      if (importedNfNumbers.has(normalizeNfNumber(invoice.number))) {
                        openRouteEditor(invoice.number);
                        return;
                      }
                      handleOpenInvoiceDialog(invoice);
                    }}
                  >
                    {invoice.canceled && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10">
                        <span className="text-destructive font-extrabold tracking-[0.3em] text-3xl md:text-5xl border-4 border-destructive px-6 py-2 rounded-md rotate-[-8deg] bg-background/70 shadow-lg">
                          CANCELADO
                        </span>
                      </div>
                    )}
                    <div className={invoice.canceled ? 'opacity-40' : ''}>
                    <div className="flex items-start gap-4">
                      
                      <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-4">
                        {/* Info da NF */}
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <FileText className={`w-4 h-4 ${invoice.docType === 'nfce' ? 'text-blue-500' : 'text-red-500'}`} />
                            <span className={`font-medium ${invoice.docType === 'nfce' ? 'text-blue-500' : 'text-red-500'}`}>
                              {invoice.docType === 'nfce' ? 'NFC-e' : 'NF-e'} #{invoice.number}
                            </span>

                            {importedNfNumbers.has(normalizeNfNumber(invoice.number)) && (() => {
                              const r = importedRoutesByNf.get(normalizeNfNumber(invoice.number));
                              const badge = (
                                <Badge className="text-xs bg-green-500 text-white">
                                  ✓ Rota criada
                                </Badge>
                              );
                              const editBtn = (
                                <span className="inline-flex items-center gap-1 rounded border border-green-500/60 px-1.5 py-0.5 text-[11px] font-semibold text-green-600 dark:text-green-400">
                                  {loadingEditNf === normalizeNfNumber(invoice.number)
                                    ? <Loader2 className="w-3 h-3 animate-spin" />
                                    : <Pencil className="w-3 h-3" />}
                                  Editar rota
                                </span>
                              );
                              if (!r) return badge;
                              if (!canDistribute) return badge;
                              return (
                                <>
                                <Tooltip>
                                  <TooltipTrigger asChild onClick={(e) => e.stopPropagation()}>
                                    <span>{badge}</span>
                                  </TooltipTrigger>
                                  <TooltipContent className="max-w-xs text-xs space-y-1">
                                    <p><strong>Cliente:</strong> {r.client}</p>
                                    {r.neighborhood && <p><strong>Bairro:</strong> {r.neighborhood}</p>}
                                    {r.address && <p><strong>Endereço:</strong> {r.address}</p>}
                                    {r.cep && <p><strong>CEP:</strong> {r.cep}</p>}
                                    {driverName(r.driver_id) && <p><strong>Motorista:</strong> {driverName(r.driver_id)}</p>}
                                    {consultantName(r.consultant_id) && <p><strong>Consultor:</strong> {consultantName(r.consultant_id)}</p>}
                                    {paymentName(r.payment_method_id) && <p><strong>Pagamento:</strong> {paymentName(r.payment_method_id)}</p>}
                                    {r.period && <p><strong>Período:</strong> {r.period}</p>}
                                    {r.date && <p><strong>Data:</strong> {r.date}</p>}
                                  </TooltipContent>
                                </Tooltip>
                                {editBtn}
                                </>
                              );
                            })()}

                            {(() => {
                              const total = invoice.products?.length ?? 0;
                              const done = countChecked(checksByInvoice.get(checkKey(invoice)), invoice.products);
                              if (!total || !done) return null;
                              return (
                                <Badge data-testid="nota-conferencia" variant="outline" className="text-xs border-green-500 text-green-600 dark:text-green-400">
                                  <Check className="w-3 h-3 mr-1" />1ª conf. {done}/{total}
                                </Badge>
                              );
                            })()}

                            {invoice.series && (
                              <Badge variant="outline" className="text-xs">
                                Série {invoice.series}
                              </Badge>
                            )}
                          </div>
                          <p className="text-sm text-muted-foreground">
                            Emitida em {invoice.emissionDate}{invoice.emissionTime ? ` às ${invoice.emissionTime}` : ''}
                          </p>
                          <p className="text-lg font-semibold text-primary">
                            {formatBRL(invoice.totalValue)}
                          </p>
                          {invoice.paymentMethod && OMIE_PAYMENT_MAP[invoice.paymentMethod] && (
                            <div className="flex items-center gap-1 text-xs text-muted-foreground">
                              <CreditCard className="w-3 h-3" />
                              {OMIE_PAYMENT_MAP[invoice.paymentMethod]}
                            </div>
                          )}
                        </div>

                        {/* Cliente */}
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <User className="w-4 h-4 text-muted-foreground" />
                            <span className="font-medium truncate">
                              {invoice.clientName || `Cliente ${invoice.clientId}`}
                            </span>
                          </div>
                          {invoice.clientCpfCnpj && (
                            <p className="text-sm text-muted-foreground">
                              {invoice.clientCpfCnpj}
                            </p>
                          )}
                          {invoice.vendedorName && (
                            <div className="flex items-center gap-1 text-xs text-muted-foreground">
                              <ShoppingCart className="w-3 h-3" />
                              Vendedor: {invoice.vendedorName}
                            </div>
                          )}
                        </div>

                        {/* Endereço */}
                        <div className="space-y-1">
                          <div className="flex items-start gap-2">
                            <MapPin className="w-4 h-4 text-muted-foreground mt-0.5" />
                            <span className="text-sm">
                              {formatAddress(invoice.address)}
                            </span>
                          </div>
                          {invoice.address?.cep && (
                            <p className="text-sm text-muted-foreground pl-6">
                              CEP: {invoice.address.cep}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                    </div>
                  </div>

                ))}
              </div>
            )}

            {/* Pagination */}
            {data.totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-6 pt-4 border-t">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePageChange(data.page - 1)}
                  disabled={data.page <= 1 || isLoading}
                >
                  <ChevronLeft className="w-4 h-4" />
                  Mais antigas
                </Button>
                <span className="text-sm text-muted-foreground px-4">
                  Página {data.page} de {data.totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePageChange(data.page + 1)}
                  disabled={data.page >= data.totalPages || isLoading}
                >
                  Mais recentes
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Dialog para criar rota */}
      <RouteEditDialog
        route={editingRoute}
        open={!!editingRoute}
        onOpenChange={(open) => { if (!open) setEditingRoute(null); }}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['existing-route-nf-numbers'] });
          queryClient.invalidateQueries({ queryKey: ['routes'] });
        }}
      />

      <Dialog open={!!dialogInvoice} onOpenChange={(open) => !open && setDialogInvoice(null)}>
        <DialogContent className="w-[calc(100%-1rem)] sm:max-w-md max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <DialogTitle className="text-left">Criar Rota - NF #{dialogInvoice?.number}</DialogTitle>
              <div className="flex items-center gap-1.5 shrink-0">
                {dialogInvoice && (
                  <Button variant="outline" size="sm" onClick={() => openInvoiceLabel(dialogInvoice, true)}>
                    <Printer className="w-4 h-4 mr-1" />
                    Etiqueta
                  </Button>
                )}
                {dialogInvoice?.products && dialogInvoice.products.length > 0 && (
                  <Button variant="outline" size="sm" onClick={() => setProductsInvoice(dialogInvoice)}>
                    <ShoppingCart className="w-4 h-4 mr-1" />
                    Produtos
                  </Button>
                )}
              </div>
            </div>
          </DialogHeader>
          {dialogInvoice && (
            <div className="space-y-4">
              <div className="p-3 rounded-lg bg-muted/50 space-y-1 text-sm">
                <p><span className="font-medium">Cliente:</span> {dialogInvoice.clientName || `Cliente ${dialogInvoice.clientId}`}</p>
                <p><span className="font-medium">Valor:</span> {formatBRL(dialogInvoice.totalValue)}</p>
                {dialogInvoice.address && (
                  <p><span className="font-medium">Endereço:</span> {formatAddress(dialogInvoice.address)}</p>
                )}
                {dialogInvoice.paymentMethod && OMIE_PAYMENT_MAP[dialogInvoice.paymentMethod] && (
                  <p><span className="font-medium">Pagamento:</span> {OMIE_PAYMENT_MAP[dialogInvoice.paymentMethod]}</p>
                )}
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <Label>Data da Rota</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className={cn("w-full justify-start text-left font-normal")}>
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {format(dialogDate, "dd/MM/yyyy", { locale: ptBR })}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={dialogDate}
                        onSelect={(d) => d && setDialogDate(d)}
                        locale={ptBR}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                </div>

                <div className="space-y-1">
                  <Label>Período de Entrega</Label>
                  <Select value={dialogPeriod} onValueChange={(v) => setDialogPeriod(v as 'MANHA' | 'TARDE')}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MANHA">☀️ Manhã</SelectItem>
                      <SelectItem value="TARDE">🌙 Tarde</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {format(dialogDate, 'yyyy-MM-dd') === format(new Date(), 'yyyy-MM-dd') && (
                  <DriverSuggestionBox
                    stats={driverTodayStats}
                    bairro={dialogInvoice.address?.neighborhood}
                    zona={getActiveCity().city.toLowerCase() === 'manaus' ? zonaManaus(dialogInvoice.address?.neighborhood) : null}
                    turno={dialogPeriod}
                    selectedId={dialogDriverId}
                    onPick={(id) => { setDialogDriverId(id); setDialogVehicleId(prev => vehicleForDriver(id, prev)); }}
                  />
                )}

                <div className="space-y-1">
                  <Label>Motorista</Label>
                  <Select value={dialogDriverId} onValueChange={(v) => { setDialogDriverId(v); setDialogVehicleId(prev => vehicleForDriver(v, prev)); }}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione o motorista" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Nenhum</SelectItem>
                      {drivers?.map(d => (
                        <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label>Veículo</Label>
                  <Select value={dialogVehicleId} onValueChange={setDialogVehicleId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione o veículo" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Nenhum</SelectItem>
                      {vehicles?.map(v => (
                        <SelectItem key={v.id} value={v.id}>{v.plate}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label>Consultor</Label>
                    {dialogInvoice?.vendedorName && (
                      <span className="text-xs text-muted-foreground">
                        Omie: <span className="font-medium">{dialogInvoice.vendedorName}</span>
                      </span>
                    )}
                  </div>
                  <Select value={dialogConsultantId} onValueChange={setDialogConsultantId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione o consultor" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Nenhum</SelectItem>
                      {consultants?.map(c => (
                        <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label>Forma de Pagamento</Label>
                  <Select value={dialogPaymentMethodId} onValueChange={setDialogPaymentMethodId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione a forma de pagamento" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Nenhum</SelectItem>
                      {paymentMethods?.map(pm => (
                        <SelectItem key={pm.id} value={pm.id}>{pm.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          )}
          <DialogFooter className="flex-row flex-wrap justify-between gap-2 sm:justify-between">
            <Button
              variant={dialogUrgent ? "destructive" : "outline"}
              onClick={() => setDialogUrgent(!dialogUrgent)}
              type="button"
            >
              <AlertTriangle className="w-4 h-4 mr-1" />
              Urgente
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setDialogInvoice(null)}>
                Cancelar
              </Button>
              <Button onClick={handleCreateRoute} disabled={createRoutesMutation.isPending}>
                {createRoutesMutation.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Criando...
                  </>
                ) : (
                  <>
                    <Package className="w-4 h-4 mr-2" />
                    Criar Rota
                  </>
                )}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog de Produtos */}
      <Dialog open={!!productsInvoice} onOpenChange={(open) => !open && setProductsInvoice(null)}>
        <DialogContent className="w-[calc(100%-1rem)] sm:max-w-lg max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <DialogTitle className="text-left">Produtos - NF #{productsInvoice?.number}</DialogTitle>
              {productsInvoice && productsInvoice.id !== 'extract' && (
                <Button variant="outline" size="sm" className="shrink-0" onClick={() => openInvoiceLabel(productsInvoice)}>
                  <Printer className="w-4 h-4 mr-1" />
                  Etiqueta
                </Button>
              )}
            </div>
          </DialogHeader>
          {productsInvoice && (() => {
            const products = productsInvoice.products ?? [];
            // Nota extraída de foto/PDF não tem número da Omie: sem conferência prévia.
            const isOmieInvoice = productsInvoice.id !== 'extract';
            const routeCreated = isOmieInvoice && importedNfNumbers.has(normalizeNfNumber(productsInvoice.number));
            const checks = checksByInvoice.get(checkKey(productsInvoice));
            const done = countChecked(checks, products);
            if (products.length === 0) {
              return <p className="text-sm text-muted-foreground">Esta nota não trouxe produtos da Omie.</p>;
            }
            return (
              <>
                {isOmieInvoice && !routeCreated && (
                  <div className="space-y-1.5">
                    {scanItems.some((i) => i.ean) && (
                      <Button type="button" className="w-full h-11" onClick={openScanner}>
                        <ScanBarcode className="w-4 h-4 mr-2" /> Ler código de barras
                      </Button>
                    )}
                    <EanRefresh eans={eans} />
                  </div>
                )}
                {isOmieInvoice && (
                  <p className="text-xs text-muted-foreground" data-testid="nota-conferencia-resumo">
                    {routeCreated
                      ? 'A rota desta nota já foi criada. A conferência continua na tela de Rotas.'
                      : `1ª conferência: ${done} de ${products.length}. Dê preferência ao código de barras, ou toque no produto para marcar.`}
                  </p>
                )}
                <div>
                  <div className="space-y-2">
                    {products.map((product, idx) => {
                      const check = isOmieInvoice ? checkForProduct(checks, idx, product) : null;
                      const complete = isInvoiceCheckDone(check);
                      const ean = isOmieInvoice ? eans.eanOf(product.code) : null;
                      const canToggle = isOmieInvoice && !routeCreated;
                      const body = (
                        <>
                          <div className="flex items-start gap-2">
                            {isOmieInvoice && (
                              <span
                                className={cn(
                                  "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border",
                                  complete ? "border-green-500 bg-green-500 text-white" : "border-muted-foreground/40",
                                )}
                              >
                                {complete && <Check className="h-3.5 w-3.5" />}
                              </span>
                            )}
                            <p className="font-medium text-sm break-words whitespace-normal">{product.name}</p>
                          </div>
                          <div className="flex items-center justify-between">
                            <div className="text-xs text-muted-foreground">
                              {product.code && <span className="mr-1.5">Cód: {product.code}</span>}
                              {isOmieInvoice && <EanTag ean={ean} loading={eans.loading} />}
                            </div>
                            <div className="text-right shrink-0">
                              <span className="font-semibold text-sm">{product.quantity} {product.unit}</span>
                              <span className="text-xs text-muted-foreground ml-2">{formatBRL(product.unitValue)} un.</span>
                              <span className="text-xs font-medium text-primary ml-2">{formatBRL(product.totalValue)}</span>
                            </div>
                          </div>
                          {isOmieInvoice && (
                            <p className="text-xs font-medium tabular-nums">
                              Conferido {fmtQty(invoiceCheckedQty(check, product))} de {fmtQty(product.quantity)} {product.unit}
                            </p>
                          )}
                          {check && (
                            <p className="text-xs text-green-600 dark:text-green-400">
                              1ª conferência por {check.checked_by_name || 'Usuário'} · {format(new Date(check.checked_at), "dd/MM/yy, HH:mm")}
                            </p>
                          )}
                        </>
                      );
                      const cls = cn(
                        "w-full text-left p-3 rounded-lg border space-y-1",
                        complete ? "border-green-500 bg-green-500/10" : "bg-muted/30",
                      );
                      return canToggle ? (
                        <div key={idx}>
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={complete}
                            aria-label={`1ª conferência: ${product.name}`}
                            data-testid="nota-produto"
                            disabled={toggleCheckMutation.isPending}
                            className={cn(cls, "transition-colors hover:border-green-500/60 disabled:opacity-70")}
                            onClick={() => toggleCheckMutation.mutate({ invoice: productsInvoice, index: idx, product, checked: !complete })}
                          >
                            {body}
                          </button>
                          {check && !complete && (
                            <button
                              type="button"
                              className="mt-1 text-xs text-muted-foreground underline underline-offset-2"
                              onClick={() => toggleCheckMutation.mutate({ invoice: productsInvoice, index: idx, product, checked: false })}
                            >
                              Zerar contagem
                            </button>
                          )}
                        </div>
                      ) : (
                        <div key={idx} data-testid="nota-produto" className={cls}>{body}</div>
                      );
                    })}
                  </div>
                </div>
              </>
            );
          })()}
          <DialogFooter>
            <Button variant="outline" onClick={() => setProductsInvoice(null)}>
              Fechar
            </Button>
          </DialogFooter>
          <BarcodeScanDialog open={scanOpen && !!conferInvoice} onOpenChange={setScanOpen} stage="1ª conferência" items={scanItems} onConfirm={saveScan} />
        </DialogContent>
      </Dialog>

      <InvoiceLabelDialog
        target={labelTarget}
        open={!!labelTarget}
        onOpenChange={(open) => !open && setLabelTarget(null)}
      />

      {/* Dialog para criar rota a partir de foto/PDF */}
      <Dialog open={extractDialogOpen} onOpenChange={setExtractDialogOpen}>
        <DialogContent className="w-[calc(100%-1rem)] sm:max-w-md max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <DialogTitle className="text-left">Criar Rota - Dados Extraídos</DialogTitle>
              {extractedProducts.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  onClick={() => setProductsInvoice({
                    id: 'extract',
                    number: 'Extraída',
                    series: '',
                    emissionDate: '',
                    clientId: 0,
                    clientName: extractFormData.client,
                    clientCpfCnpj: '',
                    address: null,
                    totalValue: 0,
                    products: extractedProducts.map(p => ({
                      name: p.name,
                      code: p.code || '',
                      quantity: p.quantity,
                      unit: p.unit,
                      unitValue: p.unit_value || 0,
                      totalValue: p.total_value || 0,
                    })),
                  } as OmieInvoice)}
                >
                  <ShoppingCart className="w-4 h-4 mr-1" />
                  Produtos
                </Button>
              )}
            </div>
          </DialogHeader>
          <div className="space-y-4">
            <div className="p-3 rounded-lg bg-muted/50 space-y-1 text-sm">
              <p><span className="font-medium">Cliente:</span> {extractFormData.client || 'Não identificado'}</p>
              {extractedData?.total_value && (
                <p><span className="font-medium">Valor:</span> {formatBRL(Number(extractedData.total_value))}</p>
              )}
              {extractFormData.address && (
                <p><span className="font-medium">Endereço:</span> {extractFormData.address}{extractFormData.neighborhood ? ` - ${extractFormData.neighborhood}` : ''}{extractFormData.cep ? `, CEP: ${extractFormData.cep}` : ''}</p>
              )}
              {extractedData?.payment_method && (
                <p><span className="font-medium">Pagamento:</span> {extractedData.payment_method}</p>
              )}
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Período de Entrega</Label>
                <Select value={extractFormData.period} onValueChange={(v) => setExtractFormData(prev => ({ ...prev, period: v as 'MANHA' | 'TARDE' }))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MANHA">☀️ Manhã</SelectItem>
                    <SelectItem value="TARDE">🌙 Tarde</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <DriverSuggestionBox
                stats={driverTodayStats}
                bairro={extractFormData.neighborhood}
                zona={getActiveCity().city.toLowerCase() === 'manaus' ? zonaManaus(extractFormData.neighborhood) : null}
                turno={extractFormData.period}
                selectedId={extractFormData.driverId}
                onPick={(id) => setExtractFormData(prev => ({ ...prev, driverId: id, vehicleId: vehicleForDriver(id, prev.vehicleId) }))}
              />

              <div className="space-y-1">
                <Label>Motorista</Label>
                <Select value={extractFormData.driverId} onValueChange={(v) => setExtractFormData(prev => ({ ...prev, driverId: v, vehicleId: vehicleForDriver(v, prev.vehicleId) }))}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o motorista" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhum</SelectItem>
                    {drivers?.map(d => (
                      <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label>Veículo</Label>
                <Select value={extractFormData.vehicleId} onValueChange={(v) => setExtractFormData(prev => ({ ...prev, vehicleId: v }))}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o veículo" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhum</SelectItem>
                    {vehicles?.map(v => (
                      <SelectItem key={v.id} value={v.id}>{v.plate}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label>Consultor</Label>
                  {extractedData?.seller_name && (
                    <span className="text-xs text-muted-foreground">
                      Detectado: <span className="font-medium">{extractedData.seller_name}</span>
                    </span>
                  )}
                </div>
                <Select value={extractFormData.consultantId} onValueChange={(v) => setExtractFormData(prev => ({ ...prev, consultantId: v }))}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o consultor" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhum</SelectItem>
                    {consultants?.map(c => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label>Forma de Pagamento</Label>
                <Select value={extractFormData.paymentMethodId} onValueChange={(v) => setExtractFormData(prev => ({ ...prev, paymentMethodId: v }))}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione a forma de pagamento" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhum</SelectItem>
                    {paymentMethods?.map(pm => (
                      <SelectItem key={pm.id} value={pm.id}>{pm.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter className="flex-row flex-wrap justify-between gap-2 sm:justify-between">
            <Button
              variant={extractFormData.urgent ? "destructive" : "outline"}
              onClick={() => setExtractFormData(prev => ({ ...prev, urgent: !prev.urgent }))}
              type="button"
            >
              <AlertTriangle className="w-4 h-4 mr-1" />
              Urgente
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setExtractDialogOpen(false)}>
                Cancelar
              </Button>
              <Button onClick={handleCreateRouteFromExtract}>
                <Package className="w-4 h-4 mr-2" />
                Criar Rota
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
