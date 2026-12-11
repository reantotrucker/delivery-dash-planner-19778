export const NOTE_MAX_LENGTH = 2000;

export interface InteriorNote {
  id: string;
  pedido_id: string;
  body: string;
  author_id: string;
  author_name: string;
  created_at: string;
  updated_at: string;
  edited_by: string | null;
  edited_by_name: string | null;
}

export interface NoteViewer {
  userId?: string | null;
  isAdmin: boolean;
  isComercial: boolean;
}

/** Same rule as the conference itself: comercial is read-only, admin always writes. */
export const canWriteNotes = (v: NoteViewer) => !!v.userId && (!v.isComercial || v.isAdmin);

/** Anyone who may confer the order edits any note; the last editor is recorded on the note. */
export const canEditNote = (v: NoteViewer) => canWriteNotes(v);

/** Deleting removes the record of who wrote what, so it is admin-only. */
export const canDeleteNote = (v: NoteViewer) => !!v.userId && v.isAdmin;

/** Trimmed text when it can be saved, otherwise null. */
export const cleanNoteBody = (text: string) => {
  const body = String(text ?? "").trim();
  return body.length >= 1 && body.length <= NOTE_MAX_LENGTH ? body : null;
};

export const noteWasEdited = (note: Pick<InteriorNote, "created_at" | "updated_at">) =>
  new Date(note.updated_at).getTime() > new Date(note.created_at).getTime();
