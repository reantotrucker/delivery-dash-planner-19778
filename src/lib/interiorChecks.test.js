import { test, expect } from "bun:test";
import { checkCycle, checkProgress } from "./interiorChecks";

test("produto só fica conferido quando chega ao total", () => {
  expect(checkProgress(undefined, 10)).toEqual({ done: 0, complete: false });
  expect(checkProgress({ quantity_checked: 8 }, 10)).toEqual({ done: 8, complete: false });
  expect(checkProgress({ quantity_checked: 10 }, 10)).toEqual({ done: 10, complete: true });
});

test("quantidade do pedido reduzida completa; aumentada volta a faltar", () => {
  expect(checkProgress({ quantity_checked: 8 }, 6)).toEqual({ done: 6, complete: true });
  expect(checkProgress({ quantity_checked: 8 }, 12).complete).toBe(false);
  expect(checkProgress({ quantity_checked: 8 }, 0).complete).toBe(false);
});

test("refazer a conferência começa do zero e continua valendo depois de salvar", () => {
  const rows = [{ cycle: "" }, { cycle: "2026-12-28T10:00:00+00:00" }];
  expect(checkCycle(null, [])).toBe("");
  expect(checkCycle("2026-12-28T12:00:00+00:00", rows)).toBe("2026-12-28T12:00:00+00:00");
  expect(checkCycle(null, rows)).toBe("2026-12-28T10:00:00+00:00");
});
