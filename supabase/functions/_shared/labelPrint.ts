export const PRINT_LIMIT_BYTES = 16 * 1024 * 1024;
export function validPrintPages(value: unknown): value is string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 999) return false;
  let size = 0;
  for (const page of value) {
    if (typeof page !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(page)) return false;
    size += page.length;
    if (size > PRINT_LIMIT_BYTES || page.length > 500000) return false;
    try {
      const bytes = atob(page.slice(22));
      if (bytes.length < 24 || bytes.slice(0,8) !== '\x89PNG\r\n\x1a\n' || bytes.slice(12,16) !== 'IHDR') return false;
      const n = (i: number) => ((bytes.charCodeAt(i)*16777216)+(bytes.charCodeAt(i+1)<<16)+(bytes.charCodeAt(i+2)<<8)+bytes.charCodeAt(i+3));
      const w=n(16), h=n(20);
      if (w < 1 || w > 1200 || h < 1 || h > 600) return false;
    } catch { return false; }
  }
  return true;
}
export function canFinishPrint(status: string, owner: string | null, agent: string) {
  return status === 'printing' && owner === agent;
}
