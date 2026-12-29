import { test, expect } from "bun:test";
import { buildConferenceReport, periodRange } from "./conferenceReport";

const row = (driver, total, conferred, extra = {}) => ({
  company_id: "c1", company_name: "Stock 360", company_slug: "stock360",
  driver_id: driver, driver_name: driver, total, conferred, without_products: 0, ...extra,
});

test("período: hoje, mês atual inteiro e todo o histórico", () => {
  expect(periodRange("hoje", "2028-02-10")).toEqual({ from: "2028-02-10", to: "2028-02-10" });
  expect(periodRange("mes", "2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  expect(periodRange("mes", "2026-12-29")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  expect(periodRange("tudo", "2028-02-10")).toEqual({ from: null, to: null });
});

test("empresa soma todos os pedidos, inclusive os sem motorista", () => {
  const [c] = buildConferenceReport([row("ANA", 4, 1), row(null, 6, 4)]);
  expect([c.total, c.conferred, c.pending, c.percent]).toEqual([10, 5, 5, 50]);
});

test("ranking pelo percentual conferido, não pela quantidade; sem motorista fica fora", () => {
  const [c] = buildConferenceReport([row(null, 1, 1), row("ANA", 100, 50), row("BIA", 4, 3)]);
  expect(c.drivers.map((d) => [d.name, d.position])).toEqual([["BIA", 1], ["ANA", 2], ["Sem motorista", null]]);
});

test("empresa sem pedidos no período aparece zerada", () => {
  const [c] = buildConferenceReport([row(null, 0, 0)]);
  expect([c.total, c.percent, c.drivers.length]).toEqual([0, 0, 0]);
});
