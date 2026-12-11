import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useCompany } from "@/hooks/useCompany";
import { fmtDateTime } from "@/lib/interior";
import {
  InteriorNote,
  NOTE_MAX_LENGTH,
  canDeleteNote,
  canEditNote,
  canWriteNotes,
  cleanNoteBody,
  noteWasEdited,
} from "@/lib/interiorNotes";

const COLUMNS = "id, pedido_id, body, author_id, author_name, created_at, updated_at, edited_by, edited_by_name";

export function InteriorOrderNotes({ pedidoId }: { pedidoId: string }) {
  const qc = useQueryClient();
  const { user, isAdmin, isComercial } = useAuth();
  const { companyId } = useCompany();
  const viewer = { userId: user?.id, isAdmin, isComercial };
  const canWrite = canWriteNotes(viewer);
  const queryKey = ["interior-notas", companyId, pedidoId];

  const [novo, setNovo] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [confirmDel, setConfirmDel] = useState<InteriorNote | null>(null);

  const { data: notas = [], isLoading, error } = useQuery({
    queryKey,
    enabled: !!companyId && !!pedidoId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("interior_order_notes")
        .select(COLUMNS)
        .eq("company_id", companyId)
        .eq("pedido_id", pedidoId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data || []) as InteriorNote[];
    },
  });

  const refresh = () => qc.invalidateQueries({ queryKey });
  const fail = (msg: string) => () => {
    toast.error(msg);
    refresh();
  };

  const criar = useMutation({
    mutationFn: async (body: string) => {
      const { error } = await supabase
        .from("interior_order_notes")
        .insert({ company_id: companyId, pedido_id: pedidoId, body });
      if (error) throw error;
    },
    onSuccess: () => {
      setNovo("");
      refresh();
    },
    onError: fail("Não foi possível salvar a anotação"),
  });

  const editar = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: string }) => {
      const { data, error } = await supabase.from("interior_order_notes").update({ body }).eq("id", id).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("not updated");
    },
    onSuccess: () => {
      setEditId(null);
      setEditText("");
      refresh();
    },
    onError: fail("Não foi possível salvar a alteração"),
  });

  const excluir = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from("interior_order_notes").delete().eq("id", id).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("not deleted");
    },
    onSuccess: () => {
      setConfirmDel(null);
      refresh();
    },
    onError: fail("Não foi possível excluir a anotação"),
  });

  const novoLimpo = cleanNoteBody(novo);
  const editLimpo = cleanNoteBody(editText);

  return (
    <section className="rounded-lg border border-border p-3 space-y-3" data-testid="interior-notas">
      <p className="text-xs uppercase text-muted-foreground">
        Anotações{notas.length ? ` (${notas.length})` : ""}
      </p>

      {isLoading && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />}
      {error && <p className="text-xs text-destructive">Não foi possível carregar as anotações.</p>}
      {!isLoading && !error && notas.length === 0 && (
        <p className="text-xs text-muted-foreground">Nenhuma anotação neste pedido.</p>
      )}

      {notas.length > 0 && (
        <ul className="space-y-2">
          {notas.map((n) => {
            const editing = editId === n.id;
            return (
              <li key={n.id} className="rounded-md bg-muted/40 p-2 text-sm min-w-0" data-testid="interior-nota">
                <div className="flex items-start gap-2">
                  <p className="flex-1 min-w-0 text-[11px] text-muted-foreground break-words">
                    criada por <b className="text-foreground">{n.author_name || "Usuário"}</b> · {fmtDateTime(n.created_at)}
                    {noteWasEdited(n) && (
                      <>
                        {" · editada por "}
                        <b className="text-foreground">{n.edited_by_name || "Usuário"}</b> · {fmtDateTime(n.updated_at)}
                      </>
                    )}
                  </p>
                  {!editing && canEditNote(viewer) && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 shrink-0"
                      aria-label="Editar anotação"
                      title="Editar anotação"
                      onClick={() => {
                        setEditId(n.id);
                        setEditText(n.body);
                      }}
                    >
                      <Pencil className="w-4 h-4" />
                    </Button>
                  )}
                  {!editing && canDeleteNote(viewer) && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 shrink-0 text-destructive hover:text-destructive"
                      aria-label="Excluir anotação"
                      title="Excluir anotação"
                      onClick={() => setConfirmDel(n)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                </div>
                {editing ? (
                  <div className="space-y-2 mt-1">
                    <Textarea
                      aria-label="Texto da anotação"
                      value={editText}
                      maxLength={NOTE_MAX_LENGTH}
                      rows={3}
                      autoFocus
                      disabled={editar.isPending}
                      onChange={(e) => setEditText(e.target.value)}
                      className="text-base sm:text-sm"
                    />
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="ghost" disabled={editar.isPending} onClick={() => setEditId(null)}>
                        Cancelar
                      </Button>
                      <Button
                        size="sm"
                        disabled={!editLimpo || editLimpo === n.body || editar.isPending}
                        onClick={() => editLimpo && editar.mutate({ id: n.id, body: editLimpo })}
                      >
                        {editar.isPending && <Loader2 className="w-4 h-4 animate-spin mr-1" />}
                        Salvar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="whitespace-pre-wrap break-words">{n.body}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canWrite && (
        <div className="space-y-2">
          <Label htmlFor="interior-nota-nova" className="text-xs">
            Nova anotação
          </Label>
          <Textarea
            id="interior-nota-nova"
            value={novo}
            maxLength={NOTE_MAX_LENGTH}
            rows={2}
            placeholder="Ex.: cliente pediu para entregar no barco das 16h"
            disabled={criar.isPending}
            onChange={(e) => setNovo(e.target.value)}
            className="text-base sm:text-sm"
          />
          <div className="flex justify-end">
            <Button size="sm" disabled={!novoLimpo || criar.isPending} onClick={() => novoLimpo && criar.mutate(novoLimpo)}>
              {criar.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Plus className="w-4 h-4 mr-1" />}
              Adicionar anotação
            </Button>
          </div>
        </div>
      )}

      <AlertDialog open={!!confirmDel} onOpenChange={(o) => !o && !excluir.isPending && setConfirmDel(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir anotação</AlertDialogTitle>
            <AlertDialogDescription>
              Deseja excluir a anotação de {confirmDel?.author_name || "Usuário"}? Ela some para todos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={excluir.isPending}>Cancelar</AlertDialogCancel>
            <Button variant="destructive" disabled={excluir.isPending} onClick={() => confirmDel && excluir.mutate(confirmDel.id)}>
              {excluir.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Trash2 className="w-4 h-4 mr-1" />}
              Excluir
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
