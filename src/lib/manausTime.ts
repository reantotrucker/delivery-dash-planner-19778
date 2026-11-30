// Formata datas sempre no horário de Manaus (UTC-4), independente do fuso do dispositivo.
const TZ = "America/Manaus";

const pad = (n: number) => String(n).padStart(2, "0");

function parts(value: string | Date) {
  const d = typeof value === "string" ? new Date(value) : value;
  const fmt = new Intl.DateTimeFormat("pt-BR", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const out: Record<string, string> = {};
  for (const p of fmt.formatToParts(d)) out[p.type] = p.value;
  return out;
}

/** dd/MM/yyyy HH:mm no horário de Manaus */
export const manausDateTime = (value: string | Date) => {
  const p = parts(value);
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
};

/** dd/MM HH:mm no horário de Manaus */
export const manausShort = (value: string | Date) => {
  const p = parts(value);
  return `${p.day}/${p.month} ${p.hour}:${p.minute}`;
};

/** HH:mm no horário de Manaus */
export const manausTime = (value: string | Date) => {
  const p = parts(value);
  return `${p.hour}:${p.minute}`;
};

/** HH:mm:ss no horário de Manaus */
export const manausTimeSec = (value: string | Date) => {
  const p = parts(value);
  return `${p.hour}:${p.minute}:${p.second}`;
};

/** yyyy-MM-dd de uma data no fuso de Manaus */
export const manausDateISO = (value: string | Date) => {
  const p = parts(value);
  return `${p.year}-${p.month}-${p.day}`;
};

/** yyyy-MM-dd do dia atual em Manaus */
export const manausToday = () => manausDateISO(new Date());


/** yyyy-MM-dd do dia anterior a uma data yyyy-MM-dd */
export const prevDayISO = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
};

export { pad };

/**
 * Converte o horário "yyyy-MM-dd HH:mm:ss" da SmartGPS (tratado como UTC) para
 * "dd/MM HH:mm" no horário de Manaus. Valores inválidos voltam como vieram.
 */
export const smartgpsUtcToManaus = (value: string) => {
  const raw = String(value ?? "").trim();
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return raw;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)));
  if (Number.isNaN(d.getTime())) return raw;
  return manausShort(d);
};
