import { describe, expect, test } from "bun:test";
import { NFCE_MAX_PAGES, isFromToday, oldestFirst, shouldReadNextNfcePage } from "../../supabase/functions/_shared/nfcePaging.ts";

describe("NFC-e sync paging", () => {
  test("keeps reading while no coupon of the page was imported before", () => {
    expect(shouldReadNextNfcePage({ alreadyImported: 0, fromToday: 50, page: 1, totalPages: 2152 })).toBe(true);
  });
  test("stops at the first page with an already imported coupon", () => {
    expect(shouldReadNextNfcePage({ alreadyImported: 1, fromToday: 49, page: 2, totalPages: 2152 })).toBe(false);
  });
  test("stops when the page only has coupons from before today, at the last page and at the limit", () => {
    expect(shouldReadNextNfcePage({ alreadyImported: 0, fromToday: 0, page: 1, totalPages: 9 })).toBe(false);
    expect(shouldReadNextNfcePage({ alreadyImported: 0, fromToday: 5, page: 3, totalPages: 3 })).toBe(false);
    expect(shouldReadNextNfcePage({ alreadyImported: 0, fromToday: 50, page: NFCE_MAX_PAGES, totalPages: 99 })).toBe(false);
  });
  test("imports the oldest coupons first", () => {
    expect(oldestFirst([[6, 5, 4], [3, 2, 1]])).toEqual([1, 2, 3, 4, 5, 6]);
  });
  test("only coupons issued today or later count as today's sales", () => {
    expect(isFromToday("07/12/2026", "2026-12-09")).toBe(false);
    expect(isFromToday("09/12/2026", "2026-12-09")).toBe(true);
  });
});
