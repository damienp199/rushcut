import { fmt } from "./ReviewNotes";

/** Une note de revue telle que le montage la montre : numérotée, avec le passage qu'elle vise dans le texte. */
export interface ShownNote {
  id: string;
  n: number;
  text: string;
  done: boolean;
  /** Instant dans la vidéo brute, et dans le montage actuel. */
  at: number;
  out: number;
  /** Premier et dernier mot gardé du passage visé ; null si aucun. */
  passage: [number, number] | null;
}

const Check = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 6 9 17l-5-5" />
  </svg>
);
const Spark = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" />
  </svg>
);

/** Pastille numérotée d'une note : dans le texte et dans la liste ; un clic ouvre la note. */
export function NoteBadge({ note, current, onOpen, className = "" }: { note: ShownNote; current: boolean; onOpen(): void; className?: string }) {
  return (
    <button
      data-note={note.n}
      className={`inline-flex h-[18px] min-w-[18px] cursor-pointer items-center justify-center rounded-full px-1 align-[2px] text-[11px] leading-none font-semibold ${note.done ? "bg-hover text-faint" : "bg-accent text-on-accent"} ${current ? "ring-2 ring-accent/40" : ""} ${className}`}
      aria-label={`Note ${note.n}`}
      title={note.text || undefined}
      onMouseDown={(e) => (e.preventDefault(), e.stopPropagation())}
      onClick={onOpen}
    >
      {note.done ? <Check /> : note.n}
    </button>
  );
}

/**
 * Colonne Notes du montage, à droite du texte : les notes prises en revue. La note ouverte montre Fait (ou
 * Rouvrir) et, si elle a un texte, de quoi la confier à Claude.
 */
export function EditorNotes({
  notes,
  current,
  onOpen,
  onDone,
  onAsk,
}: {
  notes: ShownNote[];
  current: string | null;
  onOpen(n: ShownNote): void;
  onDone(n: ShownNote, done: boolean): void;
  onAsk(n: ShownNote): void;
}) {
  const left = notes.filter((n) => !n.done).length;
  return (
    <aside aria-label="Notes" className="flex w-[300px] shrink-0 flex-col gap-1 overflow-y-auto border-l border-line bg-bg p-3">
      <div className="mb-1 flex items-center justify-between px-1">
        <span className="text-xs font-semibold tracking-wide text-muted uppercase">Notes</span>
        <span className="text-xs text-faint tabular-nums">
          {notes.length - left}/{notes.length}
        </span>
      </div>
      {notes.map((x) => (
        <div key={x.id} className={`flex cursor-pointer flex-col gap-1.5 rounded-md px-2 py-2 ${current === x.id ? "bg-accent-soft" : "hover:bg-hover"}`} onClick={() => onOpen(x)}>
          <div className="flex items-start gap-2">
            <NoteBadge note={x} current={current === x.id} onOpen={() => onOpen(x)} className="mt-px shrink-0" />
            <span className={`flex-1 leading-5 ${x.done ? "text-faint line-through" : x.text ? "" : "text-faint"}`}>{x.text || "Marque"}</span>
            <span className="text-xs leading-5 text-faint tabular-nums">{fmt(x.out)}</span>
          </div>
          {current === x.id && (
            <div className="flex justify-end gap-1">
              {x.text && !x.done && (
                <button className="btn btn-icon h-7 w-7" aria-label="Demander à Claude" title="Demander à Claude" onClick={(e) => (e.stopPropagation(), onAsk(x))}>
                  <Spark />
                </button>
              )}
              <button className={`btn h-7 gap-1 py-0 ${x.done ? "" : "btn-primary"}`} onClick={(e) => (e.stopPropagation(), onDone(x, !x.done))}>
                {x.done ? (
                  "Rouvrir"
                ) : (
                  <>
                    <Check /> Fait
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      ))}
    </aside>
  );
}
