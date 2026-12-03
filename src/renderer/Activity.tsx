import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ProjectStatus } from "../engine/pipeline";
import type { Folders } from "../engine/workspace";

const api = window.rushcut;
const pct = (r: number) => Math.round(r * 100);

/** Barre de progression d'une tâche (préparation dans la liste, export dans le panneau Exports et l'éditeur). */
export function Bar({ ratio, label, thick }: { ratio: number; label: string; thick?: boolean }) {
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct(ratio)}
      title={`${pct(ratio)} %`}
      className={`block overflow-hidden rounded-full bg-bar ${thick ? "h-2" : "h-1"}`}
    >
      <span className="block h-full rounded-full bg-accent transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${ratio * 100}%` }} />
    </span>
  );
}

function Popover({ button, children, label }: { button: (open: () => void) => ReactNode; children: ReactNode; label: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={ref} className="no-drag relative">
      {button(() => setOpen((o) => !o))}
      {open && (
        <div role="dialog" aria-label={label} className="absolute top-8 left-0 z-20 w-80 rounded-lg border border-line bg-bg p-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.18)]">
          {children}
        </div>
      )}
    </div>
  );
}

const Icon = ({ d, children }: { d?: string; children?: ReactNode }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d && <path d={d} />}
    {children}
  </svg>
);
const FOLDER = "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z";

/**
 * Exports de la session, et ceux en cours ou en échec : chaque ligne montre sa progression, son fichier
 * (Finder) ou son erreur (Réessayer). L'icône porte un anneau pendant un export, un point rouge en cas d'échec.
 */
export function Exports({ projects, since, onOpen }: { projects: ProjectStatus[]; since: number; onOpen(p: ProjectStatus): void }) {
  const shown = projects.filter((p) => p.task?.tache === "export" || (p.final && Date.parse(p.final.date) >= since));
  const runs = shown.filter((p) => p.task?.tache === "export" && !p.task.erreur);
  const failed = shown.some((p) => p.task?.erreur);
  const avg = runs.length ? runs.reduce((a, p) => a + p.task!.progression, 0) / runs.length : 0;
  const C = 2 * Math.PI * 10;
  return (
    <Popover
      label="Exports"
      button={(toggle) => (
        <button className="btn btn-icon relative" aria-label="Exports" title="Exports" onClick={toggle}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {runs.length > 0 && (
              <>
                <circle cx="12" cy="12" r="10" stroke="var(--bg-bar)" strokeWidth="2" />
                <circle cx="12" cy="12" r="10" stroke="var(--accent)" strokeWidth="2" strokeDasharray={C} strokeDashoffset={C * (1 - avg)} transform="rotate(-90 12 12)" />
              </>
            )}
            <path d="M12 15V7M8.5 10.5 12 7l3.5 3.5M8 17h8" />
          </svg>
          {failed && <span className="absolute top-0.5 right-1 h-2 w-2 rounded-full bg-accent" />}
        </button>
      )}
    >
      {shown.length === 0 && <div className="p-4 text-center text-faint">—</div>}
      {shown.map((p) => {
        const t = p.task?.tache === "export" ? p.task : null;
        return (
          <div key={p.source} className="flex items-center gap-2 rounded-md px-2 py-2 hover:bg-hover">
            <button className="flex min-w-0 flex-1 flex-col gap-1.5 text-left" onClick={() => onOpen(p)}>
              <span className="flex items-center gap-2">
                <span className="truncate font-medium">{p.name}</span>
                {t && !t.erreur && <span className="text-xs text-muted tabular-nums">{pct(t.progression)} %</span>}
                {!t && p.final && p.final.issues.length > 0 && (
                  <span className="text-xs text-warning" title="Mots introuvables">
                    ⚠ {p.final.issues.length}
                  </span>
                )}
              </span>
              {t && !t.erreur && <Bar ratio={t.progression} label="Export" />}
              {t?.erreur && (
                <span className="truncate text-xs text-accent" title={t.erreur}>
                  {t.erreur}
                </span>
              )}
            </button>
            {t && !t.erreur ? (
              <button className="btn btn-icon" aria-label="Annuler l'export" title="Annuler l'export" onClick={() => api.cancel(p.source)}>
                <Icon d="M18 6 6 18M6 6l12 12" />
              </button>
            ) : t?.erreur ? (
              <button className="btn btn-icon" title="Réessayer" onClick={() => api.retryExport(p.source)}>
                <Icon d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" />
              </button>
            ) : (
              !t &&
              p.final && (
                <button className="btn btn-icon" title="Afficher dans le Finder" onClick={() => api.reveal(p.final!.file)}>
                  <Icon d={FOLDER} />
                </button>
              )
            )}
          </div>
        );
      })}
    </Popover>
  );
}

/** Les deux dossiers : celui des projets, et l'inbox où l'on dépose les vidéos. */
export function FoldersSettings() {
  const [f, setF] = useState<Folders | null>(null);
  useEffect(() => void api.folders().then(setF), []);
  const row = (kind: keyof Folders, label: string) => (
    <button className="flex w-full flex-col gap-0.5 rounded-md px-2.5 py-2 text-left hover:bg-hover" onClick={async () => setF(await api.chooseFolder(kind))}>
      <span className="font-medium">{label}</span>
      <span className="truncate text-xs text-muted" title={f?.[kind]}>
        {f?.[kind]}
      </span>
    </button>
  );
  return (
    <Popover
      label="Dossiers"
      button={(toggle) => (
        <button className="btn btn-icon" aria-label="Dossiers" title="Dossiers" onClick={toggle}>
          <Icon d={FOLDER} />
        </button>
      )}
    >
      {row("dossier", "Projets")}
      {row("inbox", "Inbox")}
      <div className="mt-1 flex justify-end border-t border-line px-1 pt-1.5">
        <button className="btn" onClick={() => api.openWorkspace()}>
          Ouvrir
        </button>
      </div>
    </Popover>
  );
}
