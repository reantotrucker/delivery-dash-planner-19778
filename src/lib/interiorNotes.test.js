import { test, expect } from "bun:test";
import { canWriteNotes, canEditNote, canDeleteNote, cleanNoteBody, noteWasEdited, NOTE_MAX_LENGTH } from "./interiorNotes";

const ana = { userId: "ana", isAdmin: false, isComercial: false };
const bia = { userId: "bia", isAdmin: false, isComercial: false };
const admin = { userId: "adm", isAdmin: true, isComercial: false };
const comercial = { userId: "com", isAdmin: false, isComercial: true };

test("comercial só lê as anotações, como no resto da conferência", () => {
  expect(canWriteNotes(comercial)).toBe(false);
  expect(canEditNote(comercial)).toBe(false);
  expect(canDeleteNote(comercial)).toBe(false);
  expect(canWriteNotes(ana)).toBe(true);
  expect(canWriteNotes(admin)).toBe(true);
});
test("quem pode conferir edita qualquer anotação, não só a própria", () => {
  expect(canEditNote(ana)).toBe(true);
  expect(canEditNote(bia)).toBe(true);
  expect(canEditNote(admin)).toBe(true);
});
test("só o administrador exclui anotações", () => {
  expect(canDeleteNote(admin)).toBe(true);
  expect(canDeleteNote(ana)).toBe(false);
  expect(canDeleteNote(bia)).toBe(false);
});
test("anotação vazia ou longa demais não é salva", () => {
  expect(cleanNoteBody("   ")).toBe(null);
  expect(cleanNoteBody("  frágil  ")).toBe("frágil");
  expect(cleanNoteBody("a".repeat(NOTE_MAX_LENGTH + 1))).toBe(null);
});
test("anotação editada é sinalizada", () => {
  expect(noteWasEdited({ created_at: "2026-12-11T10:00:00Z", updated_at: "2026-12-11T10:00:00Z" })).toBe(false);
  expect(noteWasEdited({ created_at: "2026-12-11T10:00:00Z", updated_at: "2026-12-11T10:05:00Z" })).toBe(true);
});
