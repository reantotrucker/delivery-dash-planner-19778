import { test, expect } from "bun:test";
import { manausDateTime, smartgpsUtcToManaus } from "./manausTime";

test("horário da SmartGPS em UTC é mostrado 4 horas antes (Manaus)", () => {
  expect(smartgpsUtcToManaus("2026-11-30 12:01:21")).toBe("30/11 08:01");
});
test("conversão volta para o dia anterior quando passa da meia-noite UTC", () => {
  expect(smartgpsUtcToManaus("2026-12-01 02:30:00")).toBe("30/11 22:30");
});
test("valor fora do formato volta como veio", () => {
  expect(smartgpsUtcToManaus("sem data")).toBe("sem data");
});
test("hora de envio do canhoto aparece como dd/MM/yyyy HH:mm em Manaus", () => {
  expect(manausDateTime("2026-12-29T18:35:10.123456+00:00")).toBe("29/12/2026 14:35");
  expect(manausDateTime("2026-12-30T02:10:00+00:00")).toBe("29/12/2026 22:10");
});
