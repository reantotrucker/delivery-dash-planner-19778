import { test, expect } from "bun:test";
import { matchesInteriorSearch } from "./interiorSearch";

const campos = [1234, "JOSÉ CONCEIÇÃO COMÉRCIO LTDA", "Açaí do Zé"];

test("busca pelo número do pedido", () => {
  expect(matchesInteriorSearch("123", campos)).toBe(true);
  expect(matchesInteriorSearch("#1234", campos)).toBe(true);
  expect(matchesInteriorSearch("999", campos)).toBe(false);
});
test("busca pelo nome do cliente sem diferenciar maiúsculas", () => {
  expect(matchesInteriorSearch("josé conceição", campos)).toBe(true);
});
test("busca ignora acentos nos dois sentidos", () => {
  expect(matchesInteriorSearch("jose conceicao", campos)).toBe(true);
  expect(matchesInteriorSearch("ACAI", campos)).toBe(true);
  expect(matchesInteriorSearch("açaí do ze", campos)).toBe(true);
});
test("busca pelo nome fantasia", () => {
  expect(matchesInteriorSearch("zé", campos)).toBe(true);
  expect(matchesInteriorSearch("mercado", campos)).toBe(false);
});
test("busca vazia mostra todos", () => {
  expect(matchesInteriorSearch("   ", campos)).toBe(true);
});
