import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Flashlight, Loader2, Minus, Plus, ScanBarcode, XCircle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { findScanned, fmtQty, parseScanQty, remaining, type ScanItem } from "@/lib/barcode";
import { playScanError, playScanOk } from "@/lib/scanSound";
import type { CameraError } from "@/lib/barcodeCamera";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Etapa, ex.: "1ª conferência" */
  stage: string;
  items: ScanItem[];
  /** Grava a quantidade; deve falhar (reject) quando não gravou. */
  onConfirm: (item: ScanItem, qty: number) => Promise<void>;
}

const CAMERA_MESSAGE: Record<CameraError, string> = {
  "sem-permissao": "A câmera está bloqueada. Permita o uso da câmera para este site nas configurações do navegador e abra o leitor de novo.",
  "sem-camera": "Não encontrei uma câmera neste aparelho. Digite o código ou use um leitor de mão.",
  ocupada: "A câmera está em uso por outro aplicativo. Feche o outro aplicativo e abra o leitor de novo.",
};

export function BarcodeScanDialog({ open, onOpenChange, ...rest }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[calc(100%-1rem)] sm:max-w-md max-h-[95dvh] overflow-y-auto p-4 sm:p-6"
        // Não abre o teclado do celular por cima da câmera
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <Scanner {...rest} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

type Notice = { ok: boolean; text: string } | null;

function Scanner({ stage, items, onConfirm, onClose }: Omit<Props, "open" | "onOpenChange"> & { onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [torch, setTorch] = useState(false);
  const [foundKey, setFoundKey] = useState<string | null>(null);
  const [qty, setQty] = useState("");
  const [typed, setTyped] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, setSaving] = useState(false);
  // Muda a cada leitura recusada para o leitor voltar a procurar
  const [round, setRound] = useState(0);
  const handledCode = useRef("");

  const found = items.find((i) => i.key === foundKey) ?? null;
  const readable = items.filter((i) => i.ean);
  const doneCount = readable.filter((i) => remaining(i) === 0).length;
  const left = found ? remaining(found) : 0;
  const qtyNumber = parseScanQty(qty, left);
  const track = stream?.getVideoTracks()[0];
  const hasTorch = !!(track?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch;

  const handleCode = (code: string) => {
    handledCode.current = code;
    const item = findScanned(items, code);
    if (!item || remaining(item) === 0) {
      playScanError();
      setNotice({ ok: false, text: item ? `${item.name} já está conferido por inteiro.` : `O código ${code} não é de um produto desta lista.` });
      setRound((r) => r + 1);
      return;
    }
    setNotice(null);
    setQty(String(remaining(item)).replace(".", ","));
    setFoundKey(item.key);
  };
  const handleRef = useRef(handleCode);
  handleRef.current = handleCode;

  // Câmera
  useEffect(() => {
    let cancelled = false;
    let current: MediaStream | null = null;
    setCameraError(null);
    (async () => {
      const cam = await import("@/lib/barcodeCamera");
      try {
        current = await cam.openBackCamera();
      } catch (e) {
        if (!cancelled) setCameraError(CAMERA_MESSAGE[cam.cameraErrorOf(e)]);
        return;
      }
      if (cancelled) current.getTracks().forEach((t) => t.stop());
      else setStream(current);
    })().catch(() => {
      if (!cancelled) setCameraError("Não consegui abrir o leitor. Verifique a internet e abra de novo.");
    });
    // O iPhone encerra a câmera quando o app vai para segundo plano
    const back = () => {
      if (document.visibilityState === "visible" && current?.getVideoTracks()[0]?.readyState === "ended") setAttempt((a) => a + 1);
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", back);
      current?.getTracks().forEach((t) => t.stop());
      setStream(null);
      setTorch(false);
    };
  }, [attempt]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    video.play().catch(() => {});
  }, [stream]);

  // Leitura: só procura enquanto não há produto aberto
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream || foundKey) return;
    let stop = () => {};
    let cancelled = false;
    void import("@/lib/barcodeCamera").then((cam) => {
      if (cancelled) return;
      stop = cam.watchBarcodes(
        video,
        handledCode.current,
        (ean) => handleRef.current(ean),
        () => setCameraError("Não consegui iniciar o leitor. Verifique a internet e abra de novo, ou digite o código."),
      );
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [stream, foundKey, round]);

  const toggleTorch = async () => {
    const next = !torch;
    try {
      await track?.applyConstraints({ advanced: [{ torch: next } as unknown as MediaTrackConstraintSet] });
      setTorch(next);
    } catch {
      setNotice({ ok: false, text: "Não consegui ligar a lanterna neste aparelho." });
    }
  };

  const confirm = async () => {
    if (!found || qtyNumber == null || saving) return;
    setSaving(true);
    try {
      await onConfirm(found, qtyNumber);
      playScanOk();
      setNotice({ ok: true, text: `${found.name}: ${fmtQty(found.done + qtyNumber)} de ${fmtQty(found.total)} ${found.unit || "UN"}` });
      setFoundKey(null);
    } catch {
      playScanError();
      setNotice({ ok: false, text: "Não consegui salvar a conferência. Tente de novo." });
    } finally {
      setSaving(false);
    }
  };

  const step = (delta: number) => {
    const n = Number(qty.replace(",", ".")) || 0;
    setQty(String(Math.min(left, Math.max(Math.min(1, left), n + delta))).replace(".", ","));
  };

  return (
    <>
      <DialogHeader className="text-left pr-6">
        <DialogTitle className="flex items-center gap-2">
          <ScanBarcode className="w-5 h-5 shrink-0" /> {stage}
        </DialogTitle>
        <DialogDescription>
          {doneCount} de {readable.length} produtos com código de barras conferidos
        </DialogDescription>
      </DialogHeader>

      <div className={cn("relative overflow-hidden rounded-lg bg-black aspect-[4/3]", (cameraError || found) && "hidden")}>
        <video ref={videoRef} playsInline muted autoPlay className="h-full w-full object-cover" aria-label="Imagem da câmera" />
        <div className="pointer-events-none absolute inset-x-6 top-1/2 h-24 -translate-y-1/2 rounded-md border-2 border-white/80" />
        {!stream && <Loader2 className="absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 animate-spin text-white" />}
        {hasTorch && (
          <Button type="button" size="icon" variant={torch ? "default" : "secondary"} aria-label="Lanterna" aria-pressed={torch} className="absolute bottom-2 right-2" onClick={toggleTorch}>
            <Flashlight className="h-4 w-4" />
          </Button>
        )}
      </div>

      {cameraError && !found && (
        <p role="alert" className="rounded-lg border border-warning/60 bg-warning/15 p-3 text-sm">{cameraError}</p>
      )}

      {notice && (
        <p
          role="status"
          className={cn(
            "flex items-start gap-2 rounded-lg border p-3 text-sm font-medium",
            notice.ok ? "border-success bg-success/15" : "border-destructive bg-destructive/10",
          )}
        >
          {notice.ok ? <CheckCircle2 className="h-5 w-5 shrink-0 text-success" /> : <XCircle className="h-5 w-5 shrink-0 text-destructive" />}
          <span className="min-w-0 break-words">{notice.text}</span>
        </p>
      )}

      {found ? (
        <form
          className="space-y-3"
          data-testid="leitura-produto"
          onSubmit={(e) => {
            e.preventDefault();
            void confirm();
          }}
        >
          <div className="rounded-lg border border-border bg-muted/40 p-3">
            <p className="font-semibold break-words">{found.name}</p>
            <p className="text-xs text-muted-foreground">
              {found.code && <>Cód. {found.code} · </>}EAN {found.ean}
            </p>
            <p className="mt-1 text-sm">
              Conferido <b>{fmtQty(found.done)}</b> de <b>{fmtQty(found.total)}</b> {found.unit || "UN"}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="scan-qty">Quantidade a conferir</Label>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="icon" className="h-12 w-12 shrink-0" aria-label="Diminuir" onClick={() => step(-1)}>
                <Minus className="h-5 w-5" />
              </Button>
              <Input
                id="scan-qty"
                inputMode="decimal"
                autoComplete="off"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="h-12 text-center text-xl font-bold tabular-nums md:text-xl"
              />
              <Button type="button" variant="outline" size="icon" className="h-12 w-12 shrink-0" aria-label="Aumentar" onClick={() => step(1)}>
                <Plus className="h-5 w-5" />
              </Button>
            </div>
            {qtyNumber == null && <p className="text-xs text-destructive">Informe uma quantidade de até {fmtQty(left)}.</p>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-11" disabled={saving} onClick={() => { setFoundKey(null); setNotice(null); }}>
              Cancelar
            </Button>
            <Button type="submit" className="h-11" disabled={qtyNumber == null || saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirmar
            </Button>
          </div>
        </form>
      ) : (
        <form
          className="space-y-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            const code = typed.replace(/\D/g, "");
            if (!code) return;
            setTyped("");
            handleCode(code);
          }}
        >
          <Label htmlFor="scan-code">Código não lê? Digite os números</Label>
          <div className="flex gap-2">
            <Input id="scan-code" inputMode="numeric" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Números abaixo das barras" className="text-base" />
            <Button type="submit" variant="secondary" disabled={!typed.trim()}>Buscar</Button>
          </div>
          <Button type="button" variant="outline" className="mt-2 w-full" onClick={onClose}>
            Voltar para a lista
          </Button>
        </form>
      )}
    </>
  );
}
