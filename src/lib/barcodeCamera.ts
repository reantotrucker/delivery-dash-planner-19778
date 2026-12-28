import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";
import { cleanEan } from "@/lib/barcode";

// O leitor nativo de código de barras não existe no iPhone, então o mesmo leitor vale para os dois.
prepareZXingModule({ overrides: { locateFile: () => wasmUrl } });

export type CameraError = "sem-camera" | "sem-permissao" | "ocupada";

export function cameraErrorOf(e: unknown): CameraError {
  const name = (e as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "SecurityError") return "sem-permissao";
  if (name === "NotReadableError" || name === "AbortError") return "ocupada";
  return "sem-camera";
}

export async function openBackCamera(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("", "NotFoundError");
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  });
  // Foco contínuo, onde o aparelho permite escolher
  const track = stream.getVideoTracks()[0];
  const caps = (track.getCapabilities?.() ?? {}) as { focusMode?: string[] };
  if (caps.focusMode?.includes("continuous")) {
    await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => {});
  }
  return stream;
}

const LEFT_VIEW_MS = 1000;

/**
 * Lê a faixa central da imagem até achar um EAN em duas leituras seguidas. `handled` é o código
 * já tratado: só volta a valer depois de sair da frente da câmera, para não repetir o aviso.
 * Devolve a função que para.
 */
export function watchBarcodes(video: HTMLVideoElement, handled: string, onCode: (ean: string) => void, onFail: () => void) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  let stopped = false;
  let last = "";
  let timer = 0;
  let ignored = handled;
  let ignoredSeenAt = Date.now();

  const tick = async () => {
    if (stopped) return;
    const { videoWidth: w, videoHeight: h } = video;
    if (context && w && h && video.readyState >= 2) {
      const cropH = h * 0.6;
      const scale = Math.min(1, 1280 / w);
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(cropH * scale);
      context.drawImage(video, 0, (h - cropH) / 2, w, cropH, 0, 0, canvas.width, canvas.height);
      try {
        const results = await readBarcodes(context.getImageData(0, 0, canvas.width, canvas.height), {
          formats: ["EAN13", "EAN8", "UPCA", "ITF", "Code128"],
          tryHarder: true,
          maxNumberOfSymbols: 4,
        });
        if (stopped) return;
        const ean = results.map((r) => cleanEan(r.text)).find(Boolean) ?? "";
        if (ignored && ean === ignored) ignoredSeenAt = Date.now();
        else if (Date.now() - ignoredSeenAt > LEFT_VIEW_MS) ignored = "";
        if (ean && ean !== ignored && ean === last) {
          stopped = true;
          onCode(ean);
          return;
        }
        last = ean;
      } catch (e) {
        console.error("Leitor de código de barras:", e);
        if (!stopped) onFail();
        return;
      }
    }
    timer = window.setTimeout(tick, 80);
  };
  void tick();
  return () => {
    stopped = true;
    window.clearTimeout(timer);
  };
}
