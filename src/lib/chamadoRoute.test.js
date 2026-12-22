import { describe, expect, test } from "bun:test";
import {
  CHAMADO_DEFAULTS,
  chamadoRouteFields,
  chamadoRouteWhen,
  chamadosPendentes,
} from "../../supabase/functions/_shared/chamadoRoute.ts";

const chamado = {
  id: "os-1",
  numero: 1234,
  equipamento: "Impressora",
  marca: "HP",
  modelo: "M1132",
  cliente: {
    nome_razao: "ACME LTDA",
    endereco: "Rua das Flores",
    numero: "10",
    complemento: "Sala 2",
    bairro: "Centro",
    cidade: "Manaus",
    cep: "69000-000",
  },
};

describe("chamado técnico → rota", () => {
  test("route takes client, address, neighborhood, city and CEP", () => {
    const f = chamadoRouteFields(chamado);
    expect(f.client).toBe("ACME LTDA");
    expect(f.address).toBe("Rua das Flores, 10 - Sala 2");
    expect(f.neighborhood).toBe("Centro");
    expect(f.city).toBe("Manaus");
    expect(f.cep).toBe("69000-000");
  });
  test("observation carries the O.S. number and the equipment", () => {
    expect(chamadoRouteFields(chamado).observation).toBe("O.S. 1234 — Equipamento: Impressora HP M1132");
    expect(chamadoRouteFields({ id: "x", numero: 7 }).observation).toBe("O.S. 7");
  });
  test("defaults are driver ROBERT, vehicle TSE2J47 and payment COLETA", () => {
    expect(CHAMADO_DEFAULTS).toEqual({ driverName: "ROBERT", vehiclePlate: "TSE2J47", paymentMethodName: "COLETA" });
  });
  test("a chamado already sent does not show up again", () => {
    const list = [{ id: "a" }, { id: "b" }, { id: 3 }];
    expect(chamadosPendentes(list, ["b", "3"])).toEqual([{ id: "a" }]);
  });
  test("route date and period follow Manaus time", () => {
    expect(chamadoRouteWhen(new Date("2026-12-22T14:34:00Z"))).toEqual({ date: "2026-12-22", period: "MANHA" });
    expect(chamadoRouteWhen(new Date("2026-12-22T16:00:00Z"))).toEqual({ date: "2026-12-22", period: "TARDE" });
    expect(chamadoRouteWhen(new Date("2026-12-23T02:00:00Z"))).toEqual({ date: "2026-12-22", period: "TARDE" });
  });
});
