import { describe, expect, test } from "bun:test";
import { conferringByRoute, routeCardState, summarizeRouteProducts } from "./routeConference.ts";
import { normalizeSpeed } from "../../supabase/functions/_shared/speed.ts";

describe("route card conference state", () => {
  test("separated route is green and names who marked first", () => {
    const s = summarizeRouteProducts([
      { checked: true, checked_at: "2026-12-11T12:05:00Z", checked_by_name: "Bruno" },
      { checked: true, checked_at: "2026-12-11T12:01:00Z", checked_by_name: "Ana" },
    ]);
    expect(routeCardState(s, ["Carlos"])).toEqual({ kind: "separado", label: "Separado por Ana" });
  });
  test("route with a product still unchecked is not separated", () => {
    const s = summarizeRouteProducts([
      { checked: true, checked_at: "2026-12-11T12:01:00Z", checked_by_name: "Ana" },
      { checked: false },
    ]);
    expect(s.separated).toBe(false);
    expect(routeCardState(s, [])).toBeNull();
  });
  test("route being checked is yellow with every checker's name", () => {
    const s = summarizeRouteProducts([{ checked: false }]);
    expect(routeCardState(s, ["Ana", "Bruno"])).toEqual({ kind: "conferindo", label: "Em conferência por Ana, Bruno" });
  });
  test("route with every product's second check is 'Conferido' and names who checked last", () => {
    const s = summarizeRouteProducts([
      { checked: true, checked_at: "2026-12-11T12:01:00Z", checked_by_name: "Ana", checked2: true, checked2_at: "2026-12-11T13:00:00Z", checked2_by_name: "Bia" },
      { checked: true, checked_at: "2026-12-11T12:02:00Z", checked_by_name: "Ana", checked2: true, checked2_at: "2026-12-11T13:09:00Z", checked2_by_name: "Davi" },
    ]);
    expect(routeCardState(s, ["Carlos"])).toEqual({ kind: "conferido", label: "Conferido por Davi" });
  });
  test("route missing one second check stays 'Separado'", () => {
    const s = summarizeRouteProducts([
      { checked: true, checked_at: "2026-12-11T12:01:00Z", checked_by_name: "Ana", checked2: true, checked2_at: "2026-12-11T13:00:00Z", checked2_by_name: "Bia" },
      { checked: true, checked_at: "2026-12-11T12:02:00Z", checked_by_name: "Ana", checked2: false },
    ]);
    expect(routeCardState(s, ["Carlos"])).toEqual({ kind: "separado", label: "Separado por Ana" });
  });
  test("several users can check the same route; the same user counts once", () => {
    expect(conferringByRoute([
      { user_id: "1", nome: "Ana", route_id: "r1" },
      { user_id: "1", nome: "Ana", route_id: "r1" },
      { user_id: "2", nome: "Bruno", route_id: "r1" },
      { user_id: "3", nome: "Caio", route_id: null },
    ])).toEqual({ r1: ["Ana", "Bruno"] });
  });
});

describe("vehicle speed", () => {
  test("text speed is read as a number", () => {
    expect(normalizeSpeed("45 km/h")).toBe(45);
    expect(normalizeSpeed("12,5")).toBe(12.5);
    expect(normalizeSpeed(30)).toBe(30);
    expect(normalizeSpeed("0")).toBe(0);
  });
  test("missing speed is null, not zero", () => {
    expect(normalizeSpeed(null)).toBeNull();
    expect(normalizeSpeed("")).toBeNull();
    expect(normalizeSpeed(undefined)).toBeNull();
  });
});
