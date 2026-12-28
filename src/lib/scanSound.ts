// Avisos sonoros da conferência. O iPhone só toca som depois de um toque na tela,
// por isso `unlockScanSound` é chamado no clique que abre o leitor.
let ctx: AudioContext | null = null;

export function unlockScanSound() {
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    // iPhone (16.4+): toca mesmo com a chave lateral no silencioso
    if (nav.audioSession) nav.audioSession.type = "playback";
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!ctx && Ctor) ctx = new Ctor();
    if (ctx && ctx.state !== "running") void ctx.resume();
  } catch {
    /* sem som neste aparelho: a conferência segue com o aviso na tela */
  }
}

function tone(freq: number, at: number, length: number, type: OscillatorType) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + at;
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.5, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + length);
}

/** Produto marcado: dois bipes agudos. */
export function playScanOk() {
  unlockScanSound();
  tone(1320, 0, 0.12, "square");
  tone(1760, 0.13, 0.18, "square");
  navigator.vibrate?.(80);
}

/** Código que não é da nota: um som grave. */
export function playScanError() {
  tone(220, 0, 0.4, "sawtooth");
  navigator.vibrate?.([120, 60, 120]);
}
