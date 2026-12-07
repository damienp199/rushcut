import { useEffect, useMemo, useRef, useState } from "react";
import type { Project } from "../core/project";
import { noteTime, type Note } from "../core/revue";
import { segments, toOutput } from "../core/timeline";
import { videoState } from "../core/videostate";
import type { ProjectStatus } from "../engine/pipeline";
import { PlayButton, RateButton } from "./CommandBar";
import { PublicationPanel } from "./PublicationPanel";
import { fmt, NoteIcon, ReviewNotes, type Draft } from "./ReviewNotes";
import { useRevue } from "./useRevue";

const api = window.rushcut;
/** Heure d'un export : « 16:40 » aujourd'hui, « hier 18:02 », sinon « 2 déc. 18:02 ». */
function when(iso: string): string {
  const d = new Date(iso);
  const hm = d.toLocaleTimeString("fr-CH", { hour: "2-digit", minute: "2-digit" });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(new Date()) - day(d)) / 86400e3);
  return days === 0 ? hm : days === 1 ? `hier ${hm}` : `${d.toLocaleDateString("fr-CH", { day: "numeric", month: "short" })} ${hm}`;
}

/**
 * Revue d'un export : le _final.mp4 lui-même, avec les commandes du montage (▶ / Espace, ×2 / L, ← → : 5 s),
 * puis la décision. Les exports d'avant restent consultables par leur heure ; Valider garde la version affichée
 * et supprime les autres. Retoucher rouvre le montage. Une vidéo déjà terminée se remet en cours d'ici.
 * Notes (bouton Note ou N) : prises sur le dernier export, stockées en temps de la vidéo brute par le montage qui
 * l'a produit (ADR 0025), d'où le projet chargé ici en lecture seule.
 */
export function Review({ status, onValidate, onRetouch }: { status: ProjectStatus; onValidate(done: boolean, version?: string): void; onRetouch(): void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<HTMLDivElement>(null);
  // Versions : le dernier export, puis ceux d'avant ; on regarde celle qu'on choisit, et c'est elle qu'on valide.
  const versions = status.final ? [{ file: status.final.file, date: status.final.date }, ...status.final.versions] : [];
  const [chosen, setChosen] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  useEffect(() => setChosen(null), [status.final?.date]);
  const file = chosen ?? status.final?.file;
  const shown = versions.find((v) => v.file === file);
  const older = !!chosen && chosen !== status.final?.file;

  // --- Notes ---
  const [project, setProject] = useState<Project | null>(null);
  useEffect(() => {
    api.load(status.source).then(setProject);
  }, [status.source, status.edited]);
  const state = videoState(status);
  // Publication regénérée (tâche) : on relit la revue quand elle se termine.
  const generating = status.task?.tache === "publication" && !status.task.erreur;
  const [revue, update] = useRevue(status.source, `${status.task?.tache ?? ""}${status.final?.date ?? ""}`);
  const notes = useMemo(() => [...(revue?.notes ?? [])].sort((a, b) => a.at - b.at), [revue]);
  // Passages du dernier export ; pour un export d'avant leur enregistrement, le montage, tant qu'il n'a pas été
  // retouché. Sur un export plus ancien, ou une vidéo terminée, on ne note pas.
  const segs = useMemo(() => revue?.exporte ?? (project && state === "a-valider" ? segments(project) : null), [revue, project, state]);
  const outTime = (n: Note) => toOutput(segs ?? [], n.at);
  const canNote = !!segs && !!revue && !older && state !== "terminee";
  const [draft, setDraft] = useState<Draft | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const startNote = () => {
    if (!canNote) return;
    video.current?.pause();
    setDraft({ t: video.current?.currentTime ?? 0, text: "" });
  };
  const saveNote = () => {
    if (!draft || !segs) return;
    const note: Note = { id: crypto.randomUUID(), at: noteTime(segs, draft.t), text: draft.text.trim(), done: false };
    update((r) => ({ ...r, notes: [...r.notes, note] }));
    setDraft(null);
  };
  const goto = (n: Note) => (seek(outTime(n)), setActive(n.id));
  const left = notes.filter((n) => !n.done).length;

  useEffect(() => {
    setUrl(null);
    if (file) api.mediaUrl(file).then(setUrl);
  }, [file, status.final?.date]);
  useEffect(() => setTime(0), [file]);
  useEffect(() => {
    if (video.current) video.current.playbackRate = rate;
  }, [rate, url]);

  const toggle = () => {
    const v = video.current;
    if (v) v.paused ? v.play() : v.pause();
  };
  const seek = (t: number) => {
    const v = video.current;
    if (v) v.currentTime = Math.max(0, Math.min(v.duration || 0, t));
  };
  const noteKey = useRef(startNote);
  noteKey.current = startNote;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || e.metaKey) return;
      if (e.key === " ") (e.preventDefault(), toggle());
      if (e.key.toLowerCase() === "l") setRate((r) => (r === 1 ? 2 : 1));
      if (e.key.toLowerCase() === "n") (e.preventDefault(), noteKey.current());
      if (e.key === "ArrowLeft") (e.preventDefault(), seek((video.current?.currentTime ?? 0) - 5));
      if (e.key === "ArrowRight") (e.preventDefault(), seek((video.current?.currentTime ?? 0) + 5));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const scrub = (clientX: number) => {
    const r = track.current?.getBoundingClientRect();
    if (r && r.width) seek(((clientX - r.left) / r.width) * duration);
  };
  const progress = duration ? Math.min(1, time / duration) : 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1">
        {revue && (
          <PublicationPanel
            publication={revue.publication}
            generating={generating}
            onChange={(publication) => update((r) => ({ ...r, publication }))}
            onGenerate={() => api.publish(status.source)}
            onCancel={() => api.cancel(status.source)}
          />
        )}
        <div className="flex min-h-0 min-w-0 flex-1 items-center justify-center bg-video p-6">
          {url && (
            // La date en clé : un nouvel export recharge la vidéo. Rien sur l'image : un clic lit ou met en pause.
            <video
              key={`${file}${status.final?.date}`}
              ref={video}
              src={url}
              className="max-h-full max-w-full cursor-pointer rounded-[10px]"
              onClick={toggle}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => ((e.currentTarget.playbackRate = rate), setDuration(e.currentTarget.duration))}
            />
          )}
        </div>
        {!status.done && (
          <ReviewNotes
            notes={notes}
            time={outTime}
            active={active}
            draft={draft}
            onDraft={setDraft}
            onSave={saveNote}
            onGoto={goto}
            onRemove={(n) => update((r) => ({ ...r, notes: r.notes.filter((x) => x.id !== n.id) }))}
          />
        )}
      </div>
      {/* Barre de position, pleine largeur, comme la forme d'onde du montage ; une marque par note. */}
      <div className="border-t border-line bg-sunken px-4 py-3">
        <div
          ref={track}
          className="group relative h-1.5 cursor-pointer rounded-full bg-line"
          role="slider"
          aria-label="Position de lecture"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
          onPointerDown={(e) => (e.currentTarget.setPointerCapture(e.pointerId), scrub(e.clientX))}
          onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && scrub(e.clientX)}
        >
          <span className="absolute -inset-y-2 inset-x-0" />
          <span className="absolute inset-y-0 left-0 rounded-full bg-ink" style={{ width: `${progress * 100}%` }} />
          <span
            className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white opacity-0 shadow transition-opacity group-hover:opacity-100"
            style={{ left: `${progress * 100}%` }}
          />
          {duration > 0 &&
            notes.map((n) => (
              <button
                key={n.id}
                className="absolute top-1/2 h-3.5 w-1.5 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-sm bg-accent"
                style={{ left: `${Math.min(1, outTime(n) / duration) * 100}%` }}
                aria-label={`Note ${fmt(outTime(n))}`}
                title={n.text || undefined}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => goto(n)}
              />
            ))}
        </div>
      </div>
      <footer className="flex h-[52px] shrink-0 items-center gap-1 border-t border-line bg-sunken px-3 tabular-nums">
        <PlayButton playing={playing} onClick={toggle} />
        <span>{fmt(time)}</span>
        <span className="text-faint">/ {fmt(duration)}</span>
        <RateButton rate={rate} onRate={setRate} />
        {!status.done && (
          <button className="btn ml-3 h-7 gap-1.5 py-0" title="Note à cet instant (N)" disabled={!canNote} onClick={startNote}>
            <NoteIcon /> Note
          </button>
        )}
        {versions.length > 1 && !status.done && shown && (
          <span className="relative ml-3">
            <button className="btn h-7 gap-1.5 py-0" aria-haspopup="menu" aria-expanded={menu} title="Versions" onClick={() => setMenu((v) => !v)}>
              {older ? when(shown.date) : `Dernier · ${when(shown.date)}`}
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-faint" aria-hidden="true">
                <path d="m6 15 6-6 6 6" />
              </svg>
            </button>
            {menu && (
              <span role="menu" className="absolute bottom-9 left-0 z-30 flex min-w-[170px] flex-col rounded-lg border border-line bg-raised p-1 shadow-[var(--popover-shadow)]">
                {versions.map((v, k) => (
                  <button
                    key={v.file}
                    role="menuitemradio"
                    aria-checked={v.file === file}
                    className={`flex items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left hover:bg-hover ${v.file === file ? "text-ink" : "text-muted"}`}
                    onClick={() => (setChosen(k === 0 ? null : v.file), setMenu(false))}
                  >
                    <span>{when(v.date)}</span>
                    {k === 0 && <span className="text-xs text-faint">dernier</span>}
                  </button>
                ))}
              </span>
            )}
          </span>
        )}
        <span className="ml-auto flex items-center gap-2">
          {file && (
            <button className="btn btn-icon" aria-label="Afficher dans le Finder" title="Afficher dans le Finder" onClick={() => api.reveal(file)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
              </svg>
            </button>
          )}
          {status.done ? (
            <button className="btn btn-primary" onClick={() => onValidate(false)}>
              Remettre en cours
            </button>
          ) : (
            <>
              <button className="btn" onClick={onRetouch}>
                {left ? `Retoucher · ${left}` : "Retoucher"}
              </button>
              <button className="btn btn-success" onClick={() => onValidate(true, older ? (chosen ?? undefined) : undefined)}>
                {older ? "Valider cette version" : "Valider"}
              </button>
            </>
          )}
        </span>
      </footer>
    </div>
  );
}
