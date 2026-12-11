import { test, expect } from "bun:test";
import { canWriteNotes, canEditNote, canDeleteNote, cleanNoteBody, noteWasEdited, NOTE_MAX_LENGTH } from "./interiorNotes";

const note = { author_id: "ana" };
const ana = { userId: "ana", isAdmin: false, isComercial: false };
const bia = { userId: "bia", isAdmin: false, isComercial: false };
const admin = { userId: "adm", isAdmin: true, isComercial: false };
const comercial = { userId: "com", isAdmin: false, isComercial: true };

test("comercial só lê as anotações, como no resto da conferência", () => {
  expect(canWriteNotes(comercial)).toBe(false);
  expect(canDeleteNote({ author_id: "com" }, comercial)).toBe(false);
  expect(canWriteNotes(ana)).toBe(true);
  expect(canWriteNotes(admin)).toBe(true);
});
test("só quem escreveu edita a anotação", () => {
  expect(canEditNote(note, ana)).toBe(true);
  expect(canEditNote(note, bia)).toBe(false);
  expect(canEditNote(note, admin)).toBe(false);
});
test("quem escreveu ou um administrador exclui a anotação", () => {
  expect(canDeleteNote(note, ana)).toBe(true);
  expect(canDeleteNote(note, admin)).toBe(true);
  expect(canDeleteNote(note, bia)).toBe(false);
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
