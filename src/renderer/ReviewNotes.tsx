import type { Note } from "../core/revue";

export const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

export const NoteIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);

/** Note en cours d'écriture : son instant (export) figé à l'appui sur N. */
export interface Draft {
  t: number;
  text: string;
}

/**
 * Colonne Notes de la revue : la note en cours (Entrée valide, vide permis ; Échap annule), puis les notes triées
 * par instant ; un clic y va, × la supprime. `time` : instant de la note dans l'export.
 */
export function ReviewNotes({
  notes,
  time,
  active,
  draft,
  onDraft,
  onSave,
  onGoto,
  onRemove,
}: {
  notes: Note[];
  time(n: Note): number;
  active: string | null;
  draft: Draft | null;
  onDraft(d: Draft | null): void;
  onSave(): void;
  onGoto(n: Note): void;
  onRemove(n: Note): void;
}) {
  return (
    <aside className="flex w-[320px] shrink-0 flex-col gap-3 overflow-y-auto border-l border-line bg-bg p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold tracking-wide text-muted uppercase">Notes</span>
        {notes.length > 0 && <span className="badge">{notes.length}</span>}
      </div>
      {draft && (
        <div className="flex flex-col gap-2 rounded-lg border border-line bg-raised p-2">
          <span className="text-xs text-faint tabular-nums">{fmt(draft.t)}</span>
          <textarea
            autoFocus
            rows={2}
            className="field resize-none"
            placeholder="Qu'est-ce qui cloche ?"
            value={draft.text}
            onChange={(e) => onDraft({ ...draft, text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) (e.preventDefault(), onSave());
              if (e.key === "Escape") (e.preventDefault(), onDraft(null));
            }}
          />
        </div>
      )}
      {notes.length > 0 ? (
        <div className="flex flex-col gap-1">
          {notes.map((n) => (
            <div key={n.id} className={`group flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 hover:bg-hover ${active === n.id ? "bg-hover" : ""}`} onClick={() => onGoto(n)}>
              <span className="w-9 shrink-0 text-xs leading-5 text-accent tabular-nums">{fmt(time(n))}</span>
              <span className={`flex-1 leading-5 ${n.done ? "text-faint line-through" : n.text ? "" : "text-faint"}`}>{n.text || "Marque"}</span>
              <button
                className="btn btn-icon h-5 w-5 opacity-0 group-hover:opacity-100"
                aria-label="Supprimer la note"
                title="Supprimer"
                onClick={(e) => (e.stopPropagation(), onRemove(n))}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      ) : (
        !draft && <span className="text-faint">N pendant la lecture</span>
      )}
    </aside>
  );
}
