// A Omie lista os cupons do mais novo para o mais antigo, 50 por página.
// A sincronização lê as páginas recentes até achar um cupom já importado.

/** Limite de páginas por ciclo (300 cupons), para não sufocar a API Omie. */
export const NFCE_MAX_PAGES = 6;

export type NfcePageState = {
  /** Cupons desta página que já estão na expedição. */
  alreadyImported: number;
  /** Cupons desta página emitidos de hoje em diante. */
  fromToday: number;
  page: number;
  totalPages: number;
};

/** Continua para a página seguinte enquanto nada da página atual foi importado antes. */
export function shouldReadNextNfcePage(s: NfcePageState): boolean {
  return s.alreadyImported === 0 && s.fromToday > 0 && s.page < s.totalPages && s.page < NFCE_MAX_PAGES;
}

/** Devolve os cupons do mais antigo para o mais novo: se a importação parar no meio,
 * os mais novos ficam de fora e o próximo ciclo volta a percorrer as páginas. */
export function oldestFirst<T>(pages: T[][]): T[] {
  return pages.flat().reverse();
}

/** dd/MM/yyyy da Omie -> emitido de `todayISO` (yyyy-MM-dd) em diante? */
export function isFromToday(emissionDate: string | null | undefined, todayISO: string): boolean {
  if (!emissionDate) return true;
  return String(emissionDate).split("/").reverse().join("-") >= todayISO;
}
