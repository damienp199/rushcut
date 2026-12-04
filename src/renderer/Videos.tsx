import { useEffect, useMemo, useRef, useState } from "react";
import { videoState, type VideoState } from "../core/videostate";
import type { ProjectStatus } from "../engine/pipeline";

/** Titre d'une vidéo : son accroche, sinon le nom de son fichier. */
export const videoTitle = (p: ProjectStatus) => p.hook || p.name;

const COLOR: Record<VideoState, string> = {
  preparation: "var(--text-faint)",
  "a-monter": "var(--info)",
  export: "var(--accent)",
  "a-valider": "var(--success)",
  terminee: "var(--text-faint)",
  echec: "var(--accent)",
};
const LABEL: Record<VideoState, string> = {
  preparation: "Préparation",
  "a-monter": "À monter",
  export: "Export",
  "a-valider": "À valider",
  terminee: "Terminée",
  echec: "Échec",
};

/**
 * État d'une vidéo en une icône, un cercle qui se remplit au fil de sa vie : anneau qui avance (préparation,
 * export), demi-disque (à monter), cercle coché (à valider), disque coché (terminée), disque rouge (échec).
 */
export function StateIcon({ p, size = 18 }: { p: ProjectStatus; size?: number }) {
  const s = videoState(p);
  const c = COLOR[s];
  const pct = p.task && !p.task.erreur ? Math.round(p.task.progression * 100) : null;
  const label = `${LABEL[s]}${pct !== null ? ` ${pct} %` : ""}${p.task?.erreur ? ` : ${p.task.erreur}` : ""}`;
  const R = 8;
  const C = 2 * Math.PI * R;
  const check = <path d="m6.5 10.2 2.3 2.3 4.7-4.8" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />;
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" className="shrink-0" role="img" aria-label={label}>
      <title>{label}</title>
      {s === "echec" ? (
        <>
          <circle cx="10" cy="10" r="9" fill={c} />
          <path d="M10 5.5v5.5M10 14v.5" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        </>
      ) : s === "a-valider" ? (
        <>
          <circle cx="10" cy="10" r="8" fill="none" stroke={c} strokeWidth="2" />
          <g stroke={c}>{check}</g>
        </>
      ) : s === "terminee" ? (
        <>
          <circle cx="10" cy="10" r="9" fill={c} />
          <g stroke="var(--bg)">{check}</g>
        </>
      ) : s === "a-monter" ? (
        <>
          <circle cx="10" cy="10" r="8" fill="none" stroke={c} strokeWidth="2" />
          <path d="M10 4a6 6 0 0 1 0 12z" fill={c} />
        </>
      ) : (
        <>
          <circle cx="10" cy="10" r={R} fill="none" stroke="var(--border)" strokeWidth="2" />
          <circle
            cx="10"
            cy="10"
            r={R}
            fill="none"
            stroke={c}
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - (p.task?.progression ?? 0))}
            transform="rotate(-90 10 10)"
          />
        </>
      )}
    </svg>
  );
}

/** Ordre de la liste : ce qui attend une action d'abord. */
const ORDER: VideoState[] = ["a-valider", "export", "a-monter", "echec", "preparation"];

/**
 * Les vidéos, en palette (⌘O, clic sur le titre ou sur l'activité) : recherche, « À valider » puis « En cours »,
 * « Terminées » à part. Un clic ouvre la vue qui convient à l'état de la vidéo. Sans vidéo ouverte, elle reste
 * affichée : c'est l'accueil.
 */
export function VideoPalette(props: {
  projects: ProjectStatus[];
  current: string | null;
  /** Fermable (une vidéo est ouverte derrière). */
  dismissable: boolean;
  onOpen(p: ProjectStatus): void;
  onClose(): void;
  onSettings(): void;
}) {
  const { projects, current, dismissable, onOpen, onClose } = props;
  const [query, setQuery] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [index, setIndex] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const match = (p: ProjectStatus) => !q || videoTitle(p).toLowerCase().includes(q) || p.name.toLowerCase().includes(q);
    const rank = (p: ProjectStatus) => ORDER.indexOf(videoState(p));
    const live = projects.filter((p) => !p.done && match(p)).sort((a, b) => rank(a) - rank(b));
    const out: [string, ProjectStatus[]][] = [
      ["À valider", live.filter((p) => videoState(p) === "a-valider")],
      ["En cours", live.filter((p) => videoState(p) !== "a-valider")],
    ];
    if (showDone || q) out.push(["Terminées", projects.filter((p) => p.done && match(p))]);
    return out.filter(([, list]) => list.length > 0);
  }, [projects, query, showDone]);
  const flat = groups.flatMap(([, list]) => list);
  const doneCount = projects.filter((p) => p.done).length;

  useEffect(() => setIndex(0), [query, showDone]);
  useEffect(() => {
    box.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
  }, [index]);
  // Un clic hors de la palette la referme.
  useEffect(() => {
    if (!dismissable) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose();
    window.addEventListener("mousedown", away);
    return () => window.removeEventListener("mousedown", away);
  }, [dismissable, onClose]);

  let k = -1;
  return (
    <>
      {dismissable && <div className="fixed inset-0 z-40 bg-black/35" />}
      <div
        ref={box}
        role="dialog"
        aria-label="Vidéos"
        className={`no-drag fixed left-1/2 z-50 flex max-h-[70vh] w-[640px] max-w-[calc(100vw-32px)] -translate-x-1/2 flex-col overflow-hidden rounded-xl border border-line bg-raised shadow-[var(--popover-shadow)] ${dismissable ? "top-16" : "top-28"}`}
      >
        <div className="flex items-center gap-2.5 border-b border-line px-3.5 py-3">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="shrink-0 text-faint" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            autoFocus
            className="bare min-w-0 flex-1 bg-transparent font-[inherit] text-[15px] text-ink placeholder:text-faint"
            placeholder="Aller à une vidéo"
            aria-label="Rechercher une vidéo"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "ArrowDown") (e.preventDefault(), setIndex((i) => Math.min(flat.length - 1, i + 1)));
              if (e.key === "ArrowUp") (e.preventDefault(), setIndex((i) => Math.max(0, i - 1)));
              if (e.key === "Enter" && flat[index]) onOpen(flat[index]);
              if (e.key === "Escape" && dismissable) onClose();
            }}
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {groups.length === 0 && <div className="p-6 text-center text-faint">—</div>}
          {groups.map(([title, list]) => (
            <div key={title}>
              <div className="flex gap-1.5 px-2.5 pt-2 pb-1 text-xs font-semibold text-faint">
                {title} <span className="font-medium">{list.length}</span>
              </div>
              {list.map((p) => {
                k++;
                const i = k;
                const raw = !p.hook;
                return (
                  <button
                    key={p.source}
                    data-index={i}
                    className={`flex h-11 w-full items-center gap-3 rounded-md px-2.5 text-left ${i === index ? "bg-hover" : ""}`}
                    onMouseMove={() => setIndex(i)}
                    onClick={() => onOpen(p)}
                  >
                    <StateIcon p={p} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className={`truncate font-medium ${raw ? "text-muted" : ""}`}>
                        {videoTitle(p)}
                        {p.source === current && <span className="font-normal text-faint"> · ouverte</span>}
                      </span>
                      {!raw && <span className="truncate text-[11px] text-faint">{p.name}</span>}
                    </span>
                    <span className="rounded-[4px] border border-line px-1 text-[10px] font-semibold text-faint">{p.wide ? "16:9" : "9:16"}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="flex items-center gap-3 border-t border-line px-3.5 py-2 text-[11px] text-faint">
          <button className="hover:text-ink" onClick={props.onSettings}>
            Réglages
          </button>
          {doneCount > 0 && !query && (
            <button className="ml-auto hover:text-ink" onClick={() => setShowDone((v) => !v)}>
              {showDone ? "Masquer les terminées" : `Terminées · ${doneCount}`}
            </button>
          )}
        </div>
      </div>
    </>
  );
}

/**
 * En-tête, à gauche : le titre de la vidéo ouverte (son état, son accroche) ouvre la palette (⌘O) ;
 * à droite du titre, l'activité : un anneau tant qu'une tâche tourne, le nombre de vidéos à valider.
 */
export function VideoNav({ projects, current, onPalette }: { projects: ProjectStatus[]; current: ProjectStatus | null; onPalette(): void }) {
  const running = projects.filter((p) => p.task && !p.task.erreur);
  const toValidate = projects.filter((p) => videoState(p) === "a-valider").length;
  const failed = projects.some((p) => p.task?.erreur);
  const avg = running.length ? running.reduce((a, p) => a + p.task!.progression, 0) / running.length : 0;
  const R = 8;
  const C = 2 * Math.PI * R;
  const activity = [
    running.length ? `${running.length} en cours` : "",
    toValidate ? `${toValidate} à valider` : "",
    failed ? "échec" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="flex min-w-0 items-center gap-1">
      <button className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1 font-semibold hover:bg-hover" title="Vidéos (⌘O)" onClick={onPalette}>
        {current && <StateIcon p={current} size={16} />}
        <span className="truncate">{current ? videoTitle(current) : "Vidéos"}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-faint" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {activity && (
        <button className="flex shrink-0 items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-hover" title={activity} aria-label={activity} onClick={onPalette}>
          {running.length > 0 && (
            <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
              <circle cx="10" cy="10" r={R} fill="none" stroke="var(--border)" strokeWidth="2" />
              <circle cx="10" cy="10" r={R} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - avg)} transform="rotate(-90 10 10)" />
            </svg>
          )}
          {toValidate > 0 && <span className="rounded-full bg-success px-1.5 text-xs leading-[18px] font-semibold text-white">{toValidate}</span>}
          {failed && <span className="h-2 w-2 rounded-full bg-accent" />}
        </button>
      )}
    </div>
  );
}
