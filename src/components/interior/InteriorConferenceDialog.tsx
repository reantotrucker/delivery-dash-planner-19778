import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Loader2, Trash2, Save, Send, AlertTriangle, Undo2, Package, Printer, RotateCcw, Copy, Check, ScanBarcode } from "lucide-react";
import { printInteriorLabel } from "@/lib/printInteriorLabel";
import { SwipeConferenceRow } from "./SwipeConferenceRow";
import { InteriorOrderNotes } from "./InteriorOrderNotes";
import { useCompany } from "@/hooks/useCompany";
import { useInteriorDraft } from "@/hooks/useInteriorDraft";
import { interiorDraftVersion, restoreInteriorDraft } from "@/lib/interiorDraft";
import { useInteriorChecks } from "@/hooks/useInteriorChecks";
import { useProductEans } from "@/hooks/useProductEans";
import { checkProgress } from "@/lib/interiorChecks";
import { fmtQty, type ScanItem } from "@/lib/barcode";
import { unlockScanSound } from "@/lib/scanSound";
import { BarcodeScanDialog } from "@/components/conference/BarcodeScanDialog";
import { EanRefresh, EanTag } from "@/components/conference/EanInfo";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import {
  interiorCall,
  InteriorPedido,
  STATUS_LABEL,
  brl,
  clienteNome,
  clienteFantasia,
  clienteRazao,
  decodeHtml,
  fmtDateTime,
} from "@/lib/interior";

interface Props {
  pedidoId: string | null;
  onClose: () => void;
  outrosConferindo?: string[];
}

export function InteriorConferenceDialog({ pedidoId, onClose, outrosConferindo = [] }: Props) {
  const qc = useQueryClient();
  const [qty, setQty] = useState<Record<string, string>>({});
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [volumes, setVolumes] = useState("");
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [omieError, setOmieError] = useState<string | null>(null);
  const { isAdmin, isComercial, user } = useAuth();
  const { companyId } = useCompany();
  const initialized = useRef("");
  const [confirmReabrir, setConfirmReabrir] = useState(false);
  const [motivoReabrir, setMotivoReabrir] = useState("");
  const [reabrindo, setReabrindo] = useState(false);
  const [confirmReturn, setConfirmReturn] = useState(false);
  const [returnReason, setReturnReason] = useState("");
  const [returning, setReturning] = useState(false);
  const { data: meuNome } = useQuery({
    queryKey: ["meu-nome", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      if (!user) return "";
      const { data } = await supabase.from("profiles").select("full_name, email").eq("id", user.id).maybeSingle();
      return (data?.full_name && data.full_name.trim()) || data?.email || user?.email || "";
    },
  });
  const [confirmPedidoDel, setConfirmPedidoDel] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [deleting, setDeleting] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["interior-detalhe", pedidoId],
    enabled: !!pedidoId,
    queryFn: () =>
      interiorCall<{ pedido: InteriorPedido; historico: any[] }>({
        acao: "detalhe",
        pedido_id: pedidoId,
      }),
  });

  const pedido = data?.pedido;
  // Enviado à Omie só volta a ser editável depois de "Refazer conferência" (e se ainda não foi faturado)
  const jaEnviado = !!pedido && ["enviado", "enviado_omie"].includes(pedido.status);
  const editavel =
    !!pedido && (!isComercial || isAdmin) && (["aguardando_conferencia", "conferido"].includes(pedido.status) || (jaEnviado && !!pedido.reaberto));
  const podeRefazer =
    !!pedido &&
    ["conferido", "enviado", "enviado_omie"].includes(pedido.status) &&
    !pedido.reaberto &&
    (!isComercial || isAdmin);
  const reenvio = !!pedido?.interior_enviado_omie_em;
  const podeRetornar = !!pedido && ["aguardando_conferencia", "conferido"].includes(pedido.status) && (!isComercial || isAdmin);
  const historico = data?.historico || [];
  const version = pedido ? interiorDraftVersion(pedido) : "";
  const draftKey = `${companyId}:${user?.id}:${pedido?.id}:${version}`;
  const draft = useInteriorDraft(companyId, user?.id, pedido?.id, version, editavel);

  useEffect(() => {
    if (!pedido || !draft.ready || initialized.current === draftKey) return;
    const restored = restoreInteriorDraft(pedido, draft.draft);
    setQty(restored.qty);
    setRemoved(restored.removed);
    setVolumes(restored.volumes);
    initialized.current = draftKey;
    setOmieError(pedido.erro_omie_mensagem || null);
  }, [pedido, draft.ready, draft.draft, draftKey]);

  const saveProgress = (nextQty = qty, nextRemoved = removed, nextVolumes = volumes) => {
    if (!draft.ready || initialized.current !== draftKey || saving || sending) return;
    draft.persist({ qty: nextQty, removed: [...nextRemoved], volumes: nextVolumes, updatedAt: new Date().toISOString() });
  };
  const changeQty = (id: string, value: string) => {
    const next = { ...qty, [id]: value };
    setQty(next);
    saveProgress(next);
  };
  const changeRemoved = (id: string, remove: boolean) => {
    const next = new Set(removed);
    if (remove) next.add(id); else next.delete(id);
    setRemoved(next);
    saveProgress(qty, next);
  };
  const changeVolumes = (value: string) => {
    setVolumes(value);
    saveProgress(qty, removed, value);
  };

  const checks = useInteriorChecks(companyId, pedido?.id, pedido?.reaberto_em);
  const eans = useProductEans((pedido?.itens || []).map((i) => i.codigo_sku), editavel);
  const [scanning, setScanning] = useState(false);
  const qtyOf = (id: string) => Number(String(qty[id] ?? "").replace(",", ".")) || 0;
  const podeConferir = editavel && draft.ready && checks.ready && !saving && !sending;
  const scanItems: ScanItem[] = (pedido?.itens || [])
    .filter((i) => !removed.has(i.produto_id) && qtyOf(i.produto_id) > 0)
    .map((i) => ({
      key: i.produto_id,
      name: decodeHtml(i.descricao || i.nome || ""),
      code: i.codigo_sku,
      ean: eans.eanOf(i.codigo_sku),
      total: qtyOf(i.produto_id),
      done: checkProgress(checks.checks.get(i.produto_id), qtyOf(i.produto_id)).done,
    }));
  const conferidos = scanItems.filter((i) => i.done >= i.total).length;
  // Arrastar (ou tocar no check) confere o produto inteiro; para a esquerda, zera a contagem
  const marcar = async (id: string, value: boolean) => {
    saveProgress();
    const total = qtyOf(id);
    if (value && total <= 0) {
      toast.error("Informe a quantidade antes de conferir");
      return;
    }
    try {
      if (value) await checks.confer(id, total, total);
      else await checks.clear(id);
    } catch {
      toast.error("Não consegui salvar a conferência. Tente de novo.");
    }
  };

  // Checks feitos antes de existirem no servidor ficavam só neste aparelho: sobem uma vez
  const imported = useRef("");
  useEffect(() => {
    if (!pedido || !user || !podeConferir || initialized.current !== draftKey || imported.current === draftKey) return;
    if (!(pedido.itens || []).every((i) => i.produto_id in qty)) return;
    imported.current = draftKey;
    void (async () => {
      for (const i of pedido.itens || []) {
        const key = `interior-check:${user.id}:${pedido.id}:${i.produto_id}:${i.quantidade}:${pedido.reaberto_em || ""}`;
        try {
          if (localStorage.getItem(key) !== "1") continue;
          const total = qtyOf(i.produto_id);
          if (total > 0 && !removed.has(i.produto_id)) await checks.confer(i.produto_id, total, total);
          localStorage.removeItem(key);
        } catch { /* Continua no aparelho e tenta de novo na próxima abertura. */ }
      }
    })();
  });

  const alteracoes = useMemo(() => {
    if (!pedido) return [];
    const out: { produto_id: string; quantidade: number | null }[] = [];
    (pedido.itens || []).forEach((i) => {
      if (removed.has(i.produto_id)) {
        out.push({ produto_id: i.produto_id, quantidade: null });
        return;
      }
      const n = Number(String(qty[i.produto_id] ?? "").replace(",", "."));
      if (!isNaN(n) && n !== Number(i.quantidade)) out.push({ produto_id: i.produto_id, quantidade: n });
    });
    return out;
  }, [pedido, qty, removed]);

  const volumesDirty = pedido ? String(pedido.qtd_volumes ?? "") !== volumes : false;
  const dirty = alteracoes.length > 0 || volumesDirty;
  const volumesOk = /^\d+$/.test(volumes.trim()) && Number(volumes.trim()) >= 1;
  const canSend = pedido?.status === "conferido" && !pedido?.reaberto && !dirty && volumesOk;

  const invalidQty = pedido
    ? (pedido.itens || []).some((i) => {
        if (removed.has(i.produto_id)) return false;
        const n = Number(String(qty[i.produto_id] ?? "").replace(",", "."));
        return isNaN(n) || n <= 0;
      })
    : false;

  const salvar = async () => {
    if (!pedido) return;
    // Volume é obrigatório: número inteiro maior que zero
    const volTxt = volumes.trim();
    if (volTxt === "") {
      toast.error("Informe a quantidade de volumes");
      return;
    }
    const v = Number(volTxt);
    if (isNaN(v) || v < 1 || !Number.isInteger(v)) {
      toast.error("Quantidade de volumes inválida");
      return;
    }
    if (invalidQty) {
      toast.error("Há itens com quantidade inválida");
      return;
    }
    setSaving(true);
    try {
      await interiorCall({
        acao: "salvar_conferencia",
        pedido_id: pedido.id,
        qtd_volumes: v,
        alteracoes,
      });
      await draft.clear();
      toast.success("Conferência salva");
      await refetch();
      qc.invalidateQueries({ queryKey: ["interior-lista"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const enviar = async () => {
    if (!pedido) return;
    setSending(true);
    setOmieError(null);
    try {
      const r = await interiorCall<{ success: boolean; codigo_pedido_omie?: string; error?: string }>({
        acao: "enviar_omie",
        pedido_id: pedido.id,
      });
      if (r?.success) {
        toast.success(`Enviado para a Omie${r.codigo_pedido_omie ? ` · pedido ${r.codigo_pedido_omie}` : ""}`);
        await refetch();
        qc.invalidateQueries({ queryKey: ["interior-lista"] });
      } else {
        setOmieError(r?.error || "A Omie recusou o pedido");
      }
    } catch (e) {
      setOmieError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const refazerConferencia = async () => {
    if (!pedido) return;
    setReabrindo(true);
    try {
      await interiorCall({ acao: "reabrir", pedido_id: pedido.id, motivo: motivoReabrir.trim() || null });
      toast.success("O pedido voltou para Recebidos para conferir de novo");
      setConfirmReabrir(false);
      setMotivoReabrir("");
      qc.invalidateQueries({ queryKey: ["interior-lista"] });
      await refetch();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setReabrindo(false);
    }
  };

  const retornarAutorizacao = async () => {
    if (!pedido || returning) return;
    setReturning(true);
    try {
      await interiorCall({ acao: "retornar_autorizacao", pedido_id: pedido.id, motivo: returnReason.trim() || null });
      await draft.clear();
      setConfirmReturn(false);
      setReturnReason("");
      qc.invalidateQueries({ queryKey: ["interior-lista"] });
      qc.invalidateQueries({ queryKey: ["interior-relatorio"] });
      qc.removeQueries({ queryKey: ["interior-detalhe", pedido.id] });
      toast.success("Pedido retornado para autorização no Stock360 Vendas");
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setReturning(false);
    }
  };

  const excluirPedido = async () => {
    if (!pedido) return;
    setDeleting(true);
    try {
      await interiorCall({
        acao: "excluir",
        pedido_id: pedido.id,
        numero_pedido: pedido.numero_pedido,
        cliente: clienteNome(pedido),
        motivo: motivo.trim() || null,
      });
      toast.success(`Pedido ${pedido.numero_pedido ? `#${pedido.numero_pedido} ` : ""}excluído`);
      qc.invalidateQueries({ queryKey: ["interior-lista"] });
      qc.invalidateQueries({ queryKey: ["interior-relatorio"] });
      setConfirmPedidoDel(false);
      setMotivo("");
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  const itens = pedido?.itens || [];
  const totalAtual = itens.reduce((s, i) => {
    if (removed.has(i.produto_id)) return s;
    const n = Number(String(qty[i.produto_id] ?? "").replace(",", ".")) || 0;
    return s + n * (Number(i.preco_unitario) || 0);
  }, 0);

  return (
    <Dialog open={!!pedidoId} onOpenChange={(o) => {
      if (!o) {
        if (dirty) saveProgress();
        onClose();
      }
    }}>
      <DialogContent className="flex flex-col gap-0 p-0 w-full max-w-4xl h-[100dvh] max-h-[100dvh] sm:h-auto sm:max-h-[92vh] rounded-none sm:rounded-lg border-0 sm:border overflow-hidden">
        <DialogHeader className="px-4 pt-4 pb-3 pr-12 sm:px-6 sm:pt-6 border-b border-border text-left space-y-1 flex-shrink-0">
          <DialogTitle className="text-base sm:text-lg leading-tight">
            Conferência do pedido {pedido?.numero_pedido ? `#${pedido.numero_pedido}` : ""}
          </DialogTitle>
          {pedido && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="text-[10px] sm:text-xs">
                {STATUS_LABEL[pedido.status] || pedido.status}
              </Badge>
              <span className="text-xs text-muted-foreground truncate min-w-0 flex-1">
                {clienteRazao(pedido)}
                {clienteFantasia(pedido) ? ` · ${clienteFantasia(pedido)}` : ""}
              </span>
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2"
                onClick={() => {
                  const v = volumes.trim() === "" ? null : Number(volumes);
                  printInteriorLabel(pedido, v != null && Number.isInteger(v) ? v : null).catch((e) =>
                    toast.error((e as Error).message)
                  );
                }}
              >
                <Printer className="w-3.5 h-3.5 mr-1" /> Etiqueta
              </Button>
              {podeRefazer && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2"
                  onClick={() => setConfirmReabrir(true)}
                >
                  <RotateCcw className="w-3.5 h-3.5 mr-1" /> Refazer conferência
                </Button>
              )}
              {podeRetornar && (
                <Button size="sm" variant="outline" className="h-auto min-h-7 px-2 py-1 whitespace-normal text-left" disabled={saving || sending || returning} onClick={() => setConfirmReturn(true)}>
                  <Undo2 className="w-3.5 h-3.5 mr-1 shrink-0" /> Retornar para autorização
                </Button>
              )}
              {isAdmin && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={() => setConfirmPedidoDel(true)}
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1" /> Excluir
                </Button>
              )}
            </div>
          )}
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3 py-3 sm:px-6 sm:py-4">
          {(isLoading || (editavel && !draft.ready)) && (
            <div className="flex justify-center py-10">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          )}
          {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}

          {pedido && (
            <div className="space-y-4 min-w-0">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
                <Info l="Cliente (razão social)" v={clienteRazao(pedido)} className="col-span-2" />
                <Info l="Nome fantasia" v={clienteFantasia(pedido) || "—"} className="col-span-2" />
                <Info l="Cidade" v={[pedido.clientes?.cidade, pedido.clientes?.uf].filter(Boolean).join(" / ") || "—"} />
                <Info l="Vendedor" v={pedido.vendedor_nome || "—"} />
                <Info l="Transporte" v={pedido.transporte_interior || "—"} />
                <Info l="Pagamento" v={pedido.forma_pagamento || "—"} />
                <Info l="Recebido" v={fmtDateTime(pedido.interior_recebido_em)} />
                <Info l="Pedido Omie" v={pedido.numero_pedido_omie ? String(pedido.numero_pedido_omie) : "—"} />
                <Info l="NF-e" v={pedido.numero_nfe || "—"} />
                {!editavel && <Info l="Volumes" v={pedido.qtd_volumes != null ? String(pedido.qtd_volumes) : "—"} />}
                <Info
                  l="Conferido por"
                  v={
                    pedido.interior_conferido_por
                      ? `${pedido.interior_conferido_por}${pedido.interior_conferido_em ? ` · ${fmtDateTime(pedido.interior_conferido_em)}` : ""}`
                      : "Ainda não conferido"
                  }
                  className={`sm:col-span-2 ${pedido.interior_conferido_por ? "border-primary/40 bg-primary/5" : ""}`}
                />
              </div>
              {pedido.observacao && (
                <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
                  <span className="text-xs uppercase text-muted-foreground">Observação</span>
                  <p className="whitespace-pre-wrap break-words">{decodeHtml(pedido.observacao)}</p>
                </div>
              )}

              <InteriorOrderNotes pedidoId={pedido.id} />

              {itens.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium">{conferidos} de {scanItems.length} produtos conferidos</p>
                    {editavel && <EanRefresh eans={eans} />}
                  </div>
                  {editavel && scanItems.some((i) => i.ean) && (
                    <Button
                      type="button"
                      className="h-11 w-full sm:w-auto"
                      disabled={!podeConferir}
                      onClick={() => {
                        unlockScanSound();
                        setScanning(true);
                      }}
                    >
                      <ScanBarcode className="w-4 h-4 mr-1.5" /> Ler código de barras
                    </Button>
                  )}
                  {checks.failed && <p className="text-xs text-destructive">Não consegui carregar os produtos já conferidos.</p>}
                </div>
              )}

              <div className="border border-border rounded-lg overflow-hidden">
                <table className="w-full text-sm table-fixed sm:table-auto">
                  <thead className="bg-muted/50 text-[10px] sm:text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="w-9" aria-label="Conferência" />
                      <th className="text-left p-2">Produto ({itens.length})</th>
                      <th className="text-right p-2 w-[76px] sm:w-28">Qtd.</th>
                      <th className="text-right p-2 hidden sm:table-cell">Unit.</th>
                      <th className="text-right p-2 hidden sm:table-cell">Total</th>
                      <th className="p-1 w-10 sm:w-12" />
                    </tr>
                  </thead>
                  <tbody>
                    {itens.map((i, idx) => {
                      const isRemoved = removed.has(i.produto_id);
                      const n = Number(String(qty[i.produto_id] ?? "").replace(",", ".")) || 0;
                      const check = checks.checks.get(i.produto_id);
                      const progress = checkProgress(isRemoved ? undefined : check, n);
                      const changed = !isRemoved && n !== Number(i.quantidade);
                      return (
                        <SwipeConferenceRow
                          key={`${pedido.id}:${i.produto_id}`}
                          checked={progress.complete}
                          disabled={!podeConferir || isRemoved}
                          onCheckedChange={(value) => void marcar(i.produto_id, value)}
                          className={`border-t border-border ${idx % 2 ? "bg-muted/30" : ""} ${isRemoved ? "!bg-destructive/15 border-l-4 border-l-destructive" : ""}`}
                        >
                          <td className="p-2 align-middle min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <ProdutoFoto url={i.imagem_url} />
                              <div className="min-w-0">
                                <p
                                  className={`font-medium text-xs sm:text-sm leading-snug break-words ${isRemoved ? "line-through text-destructive" : ""}`}
                                >
                                  {decodeHtml(i.descricao || i.nome || "")}
                                </p>
                                <p className="text-[11px] text-muted-foreground break-words">
                                  {i.codigo_sku && (
                                    <span className="font-mono font-semibold text-foreground/80">Cód. {i.codigo_sku}</span>
                                  )}
                                  <span className="sm:hidden">
                                    {i.codigo_sku ? " · " : ""}
                                    {brl(i.preco_unitario)} un. ·{" "}
                                    <b className="tabular-nums">{brl(isRemoved ? 0 : n * (Number(i.preco_unitario) || 0))}</b>
                                  </span>
                                </p>
                                {!isRemoved && (
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                                    <span>Conferido <b className="tabular-nums">{fmtQty(progress.done)} de {fmtQty(n)}</b></span>
                                    {editavel && <EanTag ean={eans.eanOf(i.codigo_sku)} loading={eans.loading} />}
                                    {check && (
                                      <span className="text-muted-foreground break-words">
                                        por {check.checked_by_name} · {fmtDateTime(check.checked_at)}
                                      </span>
                                    )}
                                    {check && !progress.complete && podeConferir && (
                                      <button type="button" className="py-1 underline text-muted-foreground" onClick={() => void marcar(i.produto_id, false)}>
                                        Zerar contagem
                                      </button>
                                    )}
                                  </div>
                                )}
                                {changed && <p className="text-[11px] text-primary">Original: {i.quantidade}</p>}
                                {isRemoved && <p className="text-[11px] font-semibold text-destructive">Excluído</p>}
                              </div>
                            </div>
                          </td>
                          <td className="p-1 sm:p-2 text-right align-middle">
                            <Input
                              type="number"
                              inputMode="decimal"
                              min={0}
                              disabled={isRemoved || !editavel || !draft.ready || saving || sending}
                              value={qty[i.produto_id] ?? ""}
                              onChange={(e) => changeQty(i.produto_id, e.target.value)}
                              className={`h-10 sm:h-9 w-full sm:w-24 ml-auto px-2 text-right tabular-nums text-base sm:text-sm ${changed ? "border-primary" : ""}`}
                            />
                          </td>
                          <td className="p-2 text-right tabular-nums hidden sm:table-cell">{brl(i.preco_unitario)}</td>
                          <td className="p-2 text-right tabular-nums hidden sm:table-cell">
                            {brl(isRemoved ? 0 : n * (Number(i.preco_unitario) || 0))}
                          </td>
                          <td className="p-1 text-center align-middle">
                            {!editavel ? null : isRemoved ? (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-9 w-9"
                                title="Desfazer exclusão"
                                disabled={!draft.ready || saving || sending}
                                onClick={() => changeRemoved(i.produto_id, false)}
                              >
                                <Undo2 className="w-4 h-4" />
                              </Button>
                            ) : (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-9 w-9 text-destructive hover:text-destructive"
                                title="Excluir item"
                                disabled={!draft.ready || saving || sending}
                                onClick={() => setConfirmDel(i.produto_id)}
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            )}
                          </td>
                        </SwipeConferenceRow>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {!editavel && (
                <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                  Este pedido já foi enviado à Omie
                  {pedido.interior_enviado_omie_em ? ` em ${fmtDateTime(pedido.interior_enviado_omie_em)}` : ""}.
                  {podeRefazer ? (
                    <>
                      {" "}Para corrigir, toque em <b className="text-foreground">Refazer conferência</b>.
                    </>
                  ) : (
                    " Aqui é só para consulta; qualquer mudança agora precisa ser feita direto na Omie."
                  )}
                </div>
              )}

              {pedido.reaberto && (
                <div className="rounded-lg border border-warning/60 bg-warning/15 p-3 text-xs">
                  <b>Conferência refeita</b>
                  {pedido.reaberto_por ? ` · pedida por ${pedido.reaberto_por}` : ""}
                  {pedido.reaberto_em ? ` em ${fmtDateTime(pedido.reaberto_em)}` : ""}
                  {pedido.reaberto_motivo ? ` · ${pedido.reaberto_motivo}` : ""}. Confira os itens e os volumes de
                  novo e toque em <b>Salvar</b>
                  {reenvio ? (
                    <>
                      . Como ele já foi para a Omie, depois toque em <b>Reenviar p/ Omie</b> para corrigir lá
                    </>
                  ) : null}
                  .
                </div>
              )}

              {pedido.correcao_pendente && !pedido.reaberto && (
                <div className="rounded-lg border border-warning/60 bg-warning/15 p-3 text-xs">
                  <b>Correção salva.</b> Agora toque em <b>Reenviar p/ Omie</b> para alterar o pedido
                  {pedido.numero_pedido_omie ? ` ${pedido.numero_pedido_omie}` : ""} na Omie.
                </div>
              )}

              {outrosConferindo.length > 0 && (
                <div className="rounded-lg border border-primary/60 bg-primary/10 p-3 text-xs text-foreground">
                  <b>Atenção:</b> {outrosConferindo.join(", ")} também está conferindo este pedido agora.
                </div>
              )}
              {omieError && (
                <div className="flex gap-2 rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
                  <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold">Erro da Omie</p>
                    <p className="whitespace-pre-wrap break-words">{omieError}</p>
                  </div>
                </div>
              )}

              {(() => {
                const ids = new Set(itens.map((i) => String(i.produto_id)));
                const excl = historico.filter((h: any) => h?.acao === "excluido" && !ids.has(String(h.produto_id)));
                if (!excl.length) return null;
                return (
                  <div className="rounded-lg border border-destructive/60 bg-destructive/10 p-3 space-y-1">
                    <p className="text-xs uppercase font-semibold text-destructive">Itens excluídos ({excl.length})</p>
                    <ul className="text-xs space-y-1">
                      {excl.map((h: any, k: number) => (
                        <li key={k} className="text-destructive break-words">
                          <span className="line-through font-medium">{decodeHtml(h.descricao || "Produto")}</span>
                          {h.quantidade_antes != null ? ` · qtd. ${h.quantidade_antes}` : ""}
                          {h.usuario ? ` · ${h.usuario}` : ""}
                          {h.created_at ? ` · ${fmtDateTime(h.created_at)}` : ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })()}

              {historico.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs uppercase text-muted-foreground">Histórico</p>
                  <ul className="text-xs space-y-1 max-h-40 overflow-y-auto">
                    {historico.map((h: any, k: number) => (
                      <li
                        key={h.id || k}
                        className={`border-l-2 pl-2 break-words ${h.acao === "excluido" ? "border-destructive text-destructive font-medium" : "border-border"}`}
                      >
                        <span className="text-muted-foreground">{fmtDateTime(h.created_at || h.quando)}</span>{" "}
                        {h.usuario || h.quem ? <b>{h.usuario || h.quem}</b> : null}{" "}
                        {h.descricao || h.acao || h.evento || h.mensagem || ""}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {pedido && editavel && (
          <div className="flex-shrink-0 border-t border-border bg-background px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-4 space-y-2">
            <div className="flex items-end justify-between gap-3">
              <div className="space-y-1">
                <Label htmlFor="vol" className="text-xs">
                  Volumes <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="vol"
                  type="number"
                  min={1}
                  required
                  inputMode="numeric"
                  value={volumes}
                  onChange={(e) => changeVolumes(e.target.value)}
                  disabled={!draft.ready || saving || sending}
                  aria-invalid={!volumesOk}
                  className={`h-10 w-24 sm:w-32 text-base sm:text-sm ${!volumesOk ? "border-destructive" : ""}`}
                />
              </div>
              <div className="text-right min-w-0">
                <p className="text-[10px] uppercase text-muted-foreground">Total conferido</p>
                <p className="text-lg font-bold tabular-nums whitespace-nowrap">{brl(totalAtual)}</p>
              </div>
            </div>
            {meuNome && (
              <p className="text-[11px] text-muted-foreground">
                Conferente: <b className="text-foreground">{meuNome}</b> (a conferência fica salva no seu nome)
              </p>
            )}
            {draft.status && (
              <p className="text-[11px] text-muted-foreground">
                {draft.status}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
              <Button onClick={salvar} disabled={!draft.ready || saving || sending} className="h-11 sm:h-10">
                {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Save className="w-4 h-4 mr-1" />}
                <span className="sm:hidden">Salvar</span>
                <span className="hidden sm:inline">Salvar conferência</span>
              </Button>
              <Button
                variant="secondary"
                onClick={enviar}
                disabled={!draft.ready || !canSend || sending || saving}
                title={!volumesOk ? "Informe a quantidade de volumes" : !canSend ? "Salve a conferência primeiro" : undefined}
                className="h-11 sm:h-10"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Send className="w-4 h-4 mr-1" />}
                {reenvio ? "Reenviar p/ Omie" : "Enviar p/ Omie"}
              </Button>
            </div>
          </div>
        )}

        <BarcodeScanDialog
          open={scanning}
          onOpenChange={setScanning}
          stage="Conferência do pedido"
          items={scanItems}
          onConfirm={async (item, q) => {
            saveProgress();
            await checks.confer(item.key, q, item.total);
          }}
        />

        <AlertDialog
          open={confirmPedidoDel}
          onOpenChange={(o) => {
            if (!o && !deleting) {
              setConfirmPedidoDel(false);
              setMotivo("");
            }
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Excluir pedido</AlertDialogTitle>
              <AlertDialogDescription>
                Deseja excluir o pedido {pedido?.numero_pedido ? `#${pedido.numero_pedido}` : ""} da Entrega para
                interior? Ele some da lista e dos relatórios.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="space-y-1">
              <Label htmlFor="motivo" className="text-xs">
                Motivo (opcional)
              </Label>
              <Input
                id="motivo"
                value={motivo}
                maxLength={500}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Ex.: pedido duplicado"
              />
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
              <Button variant="destructive" onClick={excluirPedido} disabled={deleting}>
                {deleting ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Trash2 className="w-4 h-4 mr-1" />}
                Excluir
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog
          open={confirmReabrir}
          onOpenChange={(o) => {
            if (!o && !reabrindo) {
              setConfirmReabrir(false);
              setMotivoReabrir("");
            }
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Refazer conferência</AlertDialogTitle>
              <AlertDialogDescription>
                O pedido {pedido?.numero_pedido ? `#${pedido.numero_pedido}` : ""} volta para a aba Recebidos, marcado
                em amarelo, para ser conferido de novo. Ele só pode ser enviado à Omie depois de salvar a nova
                conferência.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="space-y-1">
              <Label htmlFor="motivo-reabrir" className="text-xs">
                Motivo (opcional)
              </Label>
              <Input
                id="motivo-reabrir"
                value={motivoReabrir}
                maxLength={500}
                onChange={(e) => setMotivoReabrir(e.target.value)}
                placeholder="Ex.: item passou em branco, quantidade a mais"
              />
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={reabrindo}>Cancelar</AlertDialogCancel>
              <Button onClick={refazerConferencia} disabled={reabrindo}>
                {reabrindo ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <RotateCcw className="w-4 h-4 mr-1" />}
                Refazer
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={confirmReturn} onOpenChange={(o) => {
          if (!returning) { setConfirmReturn(o); if (!o) setReturnReason(""); }
        }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Retornar para autorização</AlertDialogTitle>
              <AlertDialogDescription>
                O pedido {pedido?.numero_pedido ? `#${pedido.numero_pedido}` : ""} voltará para aprovação no Stock360 Vendas e sairá da conferência do interior. Nenhum pedido será enviado ou alterado na Omie. Alterações ainda não confirmadas nesta tela não serão enviadas ao Stock360 Vendas.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="space-y-1">
              <Label htmlFor="return-reason">Motivo (opcional)</Label>
              <Input id="return-reason" maxLength={500} value={returnReason} onChange={(e) => setReturnReason(e.target.value)} disabled={returning} />
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={returning}>Cancelar</AlertDialogCancel>
              <Button onClick={retornarAutorizacao} disabled={returning}>
                {returning ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Undo2 className="w-4 h-4 mr-1" />} Retornar
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={!!confirmDel} onOpenChange={(o) => !o && setConfirmDel(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Excluir item</AlertDialogTitle>
              <AlertDialogDescription>Deseja excluir este item do pedido?</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => {
                  if (confirmDel) changeRemoved(confirmDel, true);
                  setConfirmDel(null);
                }}
              >
                Excluir
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}

function Info({ l, v, className = "" }: { l: string; v: string; className?: string }) {
  const [copiado, setCopiado] = useState(false);
  const timerRef = useRef<number | null>(null);
  const copiavel = Boolean(v && v.trim() && v.trim() !== "—");

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const copiar = async () => {
    if (!copiavel) return;
    try {
      await navigator.clipboard.writeText(v);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = v;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopiado(true);
    toast.success(`${l} copiado`);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopiado(false), 1500);
  };

  return (
    <div className={`rounded-lg border border-border p-2 min-w-0 flex items-center justify-between gap-1.5 ${className}`}>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] uppercase text-muted-foreground truncate">{l}</p>
        <p className="font-medium truncate" title={v}>
          {v}
        </p>
      </div>
      <button
        type="button"
        onClick={copiar}
        disabled={!copiavel}
        aria-label={`Copiar ${l}`}
        title={copiavel ? `Copiar ${l}` : "Sem valor para copiar"}
        className="shrink-0 h-7 w-7 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-30 disabled:pointer-events-none"
      >
        {copiado ? <Check className="w-3.5 h-3.5 text-primary" /> : <Copy className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
}

function ProdutoFoto({ url }: { url?: string | null }) {
  const [falhou, setFalhou] = useState(false);
  useEffect(() => setFalhou(false), [url]);
  const temFoto = !!url && !falhou;
  return (
    <a
      href={temFoto ? url ?? undefined : undefined}
      target="_blank"
      rel="noreferrer"
      title={temFoto ? "Ver foto maior" : "Sem foto"}
      className="shrink-0 w-10 h-10 rounded-md border border-border bg-muted overflow-hidden flex items-center justify-center"
      onClick={(e) => !temFoto && e.preventDefault()}
    >
      {temFoto ? (
        <img
          src={url ?? undefined}
          alt=""
          width={40}
          height={40}
          decoding="async"
          referrerPolicy="no-referrer"
          className="block w-full h-full object-contain bg-background"
          onError={() => setFalhou(true)}
        />
      ) : (
        <Package className="w-4 h-4 text-muted-foreground" />
      )}
    </a>
  );
}
