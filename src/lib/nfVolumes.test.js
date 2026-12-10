import { describe, expect, test } from "bun:test";
import { resolveNfVolumes, routeNfNumber, sumNfVolumes } from "../../supabase/functions/_shared/nfVolumes.ts";

describe("NF volumes for the route volume window", () => {
  test("sums transp.vol[].qVol of the invoice", () => {
    expect(sumNfVolumes({ transp: { vol: [{ qVol: 3 }, { qVol: "4" }, {}] } })).toBe(7);
  });
  test("an invoice without volumes gives no value", () => {
    expect(sumNfVolumes({ ide: { nNF: "00102746" } })).toBe(null);
    expect(sumNfVolumes({ transp: { vol: [{ qVol: 0 }] } })).toBe(null);
  });
  test("falls back to the order freight volumes only when the invoice has none", () => {
    expect(resolveNfVolumes({}, { quantidade_volumes: 26 })).toBe(26);
    expect(resolveNfVolumes({ transp: { vol: [{ qVol: 5 }] } }, { quantidade_volumes: 26 })).toBe(5);
    expect(resolveNfVolumes({}, { quantidade_volumes: 0 })).toBe(null);
  });
  test("reads the route invoice number from its field or from the observation", () => {
    expect(routeNfNumber("00102746", "NF 1")).toBe("00102746");
    expect(routeNfNumber(null, "NF: 102.746 - barco")).toBe("102746");
    expect(routeNfNumber(null, "sem nota")).toBe("");
  });
});
