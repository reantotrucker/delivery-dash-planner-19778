// Regras para transformar uma O.S. em "Chamado técnico" (Service Order Perfect) em rota.

/** Cadastros pré-definidos da rota criada a partir de um chamado técnico. */
export const CHAMADO_DEFAULTS = {
  driverName: "ROBERT",
  vehiclePlate: "TSE2J47",
  paymentMethodName: "COLETA",
} as const;

export interface ChamadoCliente {
  nome_razao?: string | null;
  endereco?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
  cep?: string | null;
  telefone?: string | null;
  celular?: string | null;
  contato?: string | null;
}

export interface Chamado {
  id: string | number;
  numero?: string | number | null;
  status?: string | null;
  data_abertura?: string | null;
  equipamento?: string | null;
  marca?: string | null;
  modelo?: string | null;
  numero_serie?: string | null;
  defeito_informado?: string | null;
  observacoes?: string | null;
  cliente?: ChamadoCliente | null;
  empresa?: { razao_social?: string | null; nome_fantasia?: string | null; cnpj?: string | null } | null;
}

const txt = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();

/** Equipamento com marca e modelo, sem repetir partes iguais. */
export function chamadoEquipamento(c: Chamado): string {
  const parts: string[] = [];
  for (const p of [c.equipamento, c.marca, c.modelo].map(txt)) {
    if (p && !parts.some((x) => x.toLowerCase() === p.toLowerCase())) parts.push(p);
  }
  return parts.join(" ");
}

/** Rua, número e complemento em uma linha. */
export function chamadoEndereco(cl?: ChamadoCliente | null): string {
  const rua = txt(cl?.endereco);
  const num = txt(cl?.numero);
  const comp = txt(cl?.complemento);
  return [[rua, num].filter(Boolean).join(", "), comp].filter(Boolean).join(" - ");
}

/** Observação da rota: número da O.S. e equipamento. */
export function chamadoObservacao(c: Chamado): string {
  const numero = txt(c.numero) || txt(c.id);
  const equip = chamadoEquipamento(c);
  return equip ? `O.S. ${numero} — Equipamento: ${equip}` : `O.S. ${numero}`;
}

/** Campos da rota criada a partir do chamado. */
export function chamadoRouteFields(c: Chamado) {
  const cl = c.cliente ?? {};
  const cep = txt(cl.cep);
  return {
    client: (txt(cl.nome_razao) || "Cliente não informado").slice(0, 300),
    address: chamadoEndereco(cl).slice(0, 300) || null,
    neighborhood: (txt(cl.bairro) || "Não informado").slice(0, 150),
    city: txt(cl.cidade).slice(0, 150) || null,
    cep: cep.slice(0, 20) || null,
    observation: chamadoObservacao(c).slice(0, 500),
  };
}

/** Data (yyyy-MM-dd) e período da rota no horário de Manaus (UTC-4, sem horário de verão). */
export function chamadoRouteWhen(now: Date = new Date()) {
  const manaus = new Date(now.getTime() - 4 * 60 * 60 * 1000);
  return {
    date: manaus.toISOString().slice(0, 10),
    period: manaus.getUTCHours() >= 12 ? ("TARDE" as const) : ("MANHA" as const),
  };
}

/** Tira da lista os chamados que já viraram rota. */
export function chamadosPendentes<T extends { id: string | number }>(chamados: T[], enviados: Iterable<string>): T[] {
  const set = new Set(enviados);
  return chamados.filter((c) => !set.has(String(c.id)));
}
