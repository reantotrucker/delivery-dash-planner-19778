export const NOTE_MAX_LENGTH = 2000;

export interface InteriorNote {
  id: string;
  pedido_id: string;
  body: string;
  author_id: string;
  author_name: string;
  created_at: string;
  updated_at: string;
}

export interface NoteViewer {
  userId?: string | null;
  isAdmin: boolean;
  isComercial: boolean;
}

/** Same rule as the conference itself: comercial is read-only, admin always writes. */
export const canWriteNotes = (v: NoteViewer) => !!v.userId && (!v.isComercial || v.isAdmin);

/** Only the author edits the text, so a note never shows words its author did not write. */
export const canEditNote = (note: Pick<InteriorNote, "author_id">, v: NoteViewer) =>
  canWriteNotes(v) && note.author_id === v.userId;

export const canDeleteNote = (note: Pick<InteriorNote, "author_id">, v: NoteViewer) =>
  !!v.userId && (v.isAdmin || canEditNote(note, v));

/** Trimmed text when it can be saved, otherwise null. */
export const cleanNoteBody = (text: string) => {
  const body = String(text ?? "").trim();
  return body.length >= 1 && body.length <= NOTE_MAX_LENGTH ? body : null;
};

export const noteWasEdited = (note: Pick<InteriorNote, "created_at" | "updated_at">) =>
  new Date(note.updated_at).getTime() > new Date(note.created_at).getTime();
