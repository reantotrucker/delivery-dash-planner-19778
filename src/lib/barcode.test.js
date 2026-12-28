import { test, expect } from "bun:test";
import { cleanEan, findScanned, parseScanQty } from "./barcode";

const item = (key, ean, total, done = 0) => ({ key, name: key, ean, total, done });

test("produto sem EAN ou com EAN inválido fica na conferência manual", () => {
  expect(cleanEan("")).toBeNull();
  expect(cleanEan(null)).toBeNull();
  expect(cleanEan("SEM GTIN")).toBeNull();
  expect(cleanEan("7898476326137")).toBeNull();
  expect(cleanEan("0000000000000")).toBeNull();
  expect(cleanEan(" 7898476326136 ")).toBe("7898476326136");
});

test("a leitura acha o produto da nota pelo EAN e recusa código de fora", () => {
  const items = [item("a", "7908082765301", 2), item("b", "7898476326136", 5), item("c", null, 1)];
  expect(findScanned(items, "7898476326136").key).toBe("b");
  expect(findScanned(items, "7897478403616")).toBeNull();
});

test("UPC de 12 dígitos lido com zero à esquerda é o mesmo código", () => {
  expect(findScanned([item("a", "010343943711", 1)], "0010343943711").key).toBe("a");
});

test("caixa e unidade do mesmo produto são aceitas, com preferência ao código idêntico", () => {
  const caixa = "17898476326133";
  expect(cleanEan(caixa)).toBe(caixa);
  expect(findScanned([item("cx", caixa, 1)], "7898476326136").key).toBe("cx");
  expect(findScanned([item("cx", caixa, 1), item("un", "7898476326136", 1)], "7898476326136").key).toBe("un");
});

test("produto repetido na nota: vale a linha que ainda falta conferir", () => {
  const e = "7898476326136";
  expect(findScanned([item("1", e, 2, 2), item("2", e, 3)], e).key).toBe("2");
  expect(findScanned([item("1", e, 2, 2)], e).key).toBe("1");
});

test("quantidade confirmada nunca passa do que falta", () => {
  expect(parseScanQty("3", 10)).toBe(3);
  expect(parseScanQty("1,5", 2)).toBe(1.5);
  expect(parseScanQty("11", 10)).toBeNull();
  expect(parseScanQty("0", 10)).toBeNull();
  expect(parseScanQty("", 10)).toBeNull();
});
