import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { keepPause, keptBounds } from "../core/bounds";
import { cutList, type Cut } from "../core/cutlist";
import { correctText } from "../core/editing";
import type { Project } from "../core/project";
import { notePassage } from "../core/revue";
import { FPS, outputSize } from "../core/style";
import { montageKey, originalSegments, outputDuration, segments, toOutput } from "../core/timeline";
import type { ProjectStatus } from "../engine/pipeline";
import type { View } from "../core/view";
import { Cadrage, frontierCursors, resetFrontiers } from "./Cadrage";
import { Document } from "./Document";
import { EditorNotes, type ShownNote } from "./EditorNotes";
import { ClaudePanel } from "./ClaudePanel";
import { CommandBar } from "./CommandBar";
import { MiniCarte } from "./MiniCarte";
import { ExportButton } from "./Panels";
import { Preview, type PreviewHandle } from "./Preview";
import { TextToolbar } from "./TextToolbar";
import { useRevue } from "./useRevue";

const api = window.rushcut;
const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

interface Props {
  initial: Project;
  /** Titre de la vidéo (ouvre la palette) et activité, à gauche de l'en-tête. */
  nav: ReactNode;
  /** Revoir le dernier export (même s'il ne correspond plus au montage), pour le valider malgré tout. */
  onReview(): void;
  /** État du projet sur disque : export en cours, dernier export. */
  status: ProjectStatus;
}

/**
 * L'écran de montage. Exporter en haut à droite ; à gauche, l'aperçu ; au centre l'accroche et le texte, puis la forme d'onde (frontières des mots) et la barre de commandes (lecture,
 * texte, son) ; à droite, sur toute la hauteur, la colonne Claude (notes de revue, discussion).
 */
export function Editor({ initial, nav, status, onReview }: Props) {
  const [project, setProject] = useState(initial);
  const [time, setTime] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [sel, setSel] = useState<[number, number] | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [editing, setEditing] = useState(false);
  const [rate, setRate] = useState(1);
  const [view, setView] = useState<View>(() => ({ from: 0, to: Math.min(initial.duration, 30) }));
  const follow = useRef(true);
  const history = useRef<Project[]>([]);
  const future = useRef<Project[]>([]);
  const preview = useRef<PreviewHandle>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const selRef = useRef<[number, number] | null>(null);
  const wordCount = useRef(0);
  const removeRef = useRef<() => void>(() => {});
  const listenRef = useRef<() => void>(() => {});
  const keysRef = useRef({ toggleEmphasis: () => {}, toggleBreak: () => {} });

  const segs = useMemo(() => segments(project), [project]);
  // Ce que joue l'aperçu : le montage, ou la source entière quand les passages retirés sont affichés.
  const playSegs = useMemo(() => (showDeleted ? originalSegments(project) : segs), [showDeleted, project, segs]);
  const cuts = useMemo(() => cutList(project), [project]);
  // Coupe montrée dans l'inspecteur : celle cliquée, sinon celle qui contient la sélection de texte.
  selRef.current = sel;
  wordCount.current = project.words.length;
  const cut =
    cuts.find((c) => c.key === selected) ??
    (sel ? (cuts.find((c) => c.words && sel[0] >= c.words[0] && sel[1] <= c.words[1]) ?? null) : null);
  const selAllCut = sel ? project.words.slice(sel[0], sel[1] + 1).every((w) => w.cut) : false;
  const bandTarget = { sel, cut: sel && !selAllCut ? null : cut };
  const frontiers = frontierCursors(project, bandTarget);
  const media = project.source;

  // Montage continu : regénéré (~10 s) quand les coupes changent ; l'aperçu le lit d'un trait.
  const key = montageKey(media, segs, FPS);
  const [montage, setMontage] = useState<{ key: string; url: string } | null>(null);
  const [assembling, setAssembling] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      setAssembling(true);
      api
        .montage(project)
        .then((m) => !cancelled && setMontage(m))
        .catch((e) => console.error(e))
        .finally(() => !cancelled && setAssembling(false));
    }, 1200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key]);
  const montageUrl = montage?.key === key ? montage.url : undefined;
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    api.mediaUrl(media).then(setSrc);
  }, [media]);

  /** Modification locale : historique (annuler / rétablir) + sauvegarde différée de projet.json. */
  const update = useCallback((fn: (p: Project) => Project) => {
    setProject((prev) => {
      history.current.push(prev);
      future.current = [];
      const next = fn(structuredClone(prev));
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => api.save(next), 300);
      return next;
    });
  }, []);
  const undo = useCallback(() => {
    const prev = history.current.pop();
    if (!prev) return;
    setProject((cur) => {
      future.current.push(cur);
      return prev;
    });
    api.save(prev);
  }, []);
  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    setProject((cur) => {
      history.current.push(cur);
      return next;
    });
    api.save(next);
  }, []);

  useEffect(
    () =>
      api.onProjectChanged((p) => {
        if (p.source !== project.source) return;
        setProject((prev) => {
          history.current.push(prev);
          return p;
        });
      }),
    [project.source],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT") return;
      if (e.key === " ") {
        e.preventDefault();
        listenRef.current();
      }
      if (e.key.toLowerCase() === "b" && e.metaKey && selRef.current) {
        e.preventDefault();
        keysRef.current.toggleEmphasis();
      }
      // Entrée sur un bouton l'active : ce n'est pas une fin de sous-titre.
      if (e.key === "Enter" && !e.metaKey && selRef.current && t.tagName !== "BUTTON") {
        e.preventDefault();
        keysRef.current.toggleBreak();
      }
      // ⌘L : couper / remettre la boucle ; L : vitesse ×2 (à nouveau : ×1).
      if (e.key.toLowerCase() === "l" && e.metaKey) {
        e.preventDefault();
        setLoopOff((v) => !v);
      } else if (e.key.toLowerCase() === "l" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setRate((r) => (r === 1 ? 2 : 1));
      }
      // ⌫ / Suppr retire toujours la sélection (jamais l'inverse) ; on remet avec « Remettre » ou ⌘Z.
      if ((e.key === "Backspace" || e.key === "Delete") && selRef.current) {
        e.preventDefault();
        removeRef.current();
      }
      // ← → : sélection mot par mot ; Maj : étendre.
      if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && selRef.current) {
        e.preventDefault();
        const n = wordCount.current;
        const [a, b] = selRef.current;
        const right = e.key === "ArrowRight";
        const next: [number, number] = e.shiftKey
          ? right
            ? [a, Math.min(n - 1, b + 1)]
            : [Math.max(0, a - 1), b]
          : right
            ? [Math.min(n - 1, b + 1), Math.min(n - 1, b + 1)]
            : [Math.max(0, a - 1), Math.max(0, a - 1)];
        setSel(next);
        setSelected(null);
        document.querySelector(`[data-word="${right ? next[1] : next[0]}"]`)?.scrollIntoView({ block: "nearest" });
      }
      if (e.key === "Escape") {
        setSel(null);
        setSelected(null);
      }
      if (e.key === "z" && e.metaKey) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, update]);

  // Intervalle écouté et bouclé, en temps de sortie : la sélection, ou le raccord d'un passage retiré.
  const bounds = useMemo(() => keptBounds(project), [project]);
  const range = useMemo(() => {
    const n = project.words.length;
    const target: Cut | null = bandTarget.cut;
    if (sel && !selAllCut) {
      const kept = [];
      for (let i = sel[0]; i <= sel[1]; i++) if (!project.words[i]!.cut) kept.push(i);
      return { from: toOutput(playSegs, bounds[kept[0]!]!.start), to: toOutput(playSegs, bounds[kept[kept.length - 1]!]!.end) };
    }
    if (!target) return null;
    const from = target.left >= 0 ? bounds[target.left]!.start : target.start;
    const to = target.right < n ? bounds[target.right]!.end : target.end;
    return { from: toOutput(playSegs, from), to: Math.max(toOutput(playSegs, from) + 0.2, toOutput(playSegs, to)) };
  }, [project, playSegs, bounds, sel, selAllCut, bandTarget.cut?.key]);
  // La sélection en temps source, pour la mini-carte : des bornes des mots gardés (ou des mots retirés eux-mêmes).
  const selRange = useMemo(() => {
    if (!sel) return null;
    let start = Infinity;
    let end = -Infinity;
    for (let i = sel[0]; i <= sel[1]; i++) {
      const w = project.words[i]!;
      const b = w.cut ? w : bounds[i]!;
      start = Math.min(start, b.start);
      end = Math.max(end, b.end);
    }
    return { start, end };
  }, [project, bounds, sel]);
  const rangeKey = range ? `${range.from.toFixed(3)}-${range.to.toFixed(3)}` : "";
  // Plusieurs mots sélectionnés = boucle sur eux ; un seul mot ou rien : la lecture continue.
  // Couper la boucle (bouton, ⌘L) vaut pour cette sélection : une nouvelle la remet.
  const canLoop = !!sel && sel[1] > sel[0] && !!range;
  const [loopOff, setLoopOff] = useState(false);
  useEffect(() => setLoopOff(false), [sel?.[0], sel?.[1]]);
  const loop = canLoop && !loopOff;
  useEffect(() => {
    preview.current?.loop(loop && range ? range : null);
  }, [loop, rangeKey]);

  // ▶ / Espace : lecture / pause. Sélectionner place déjà la tête de lecture ; la boucle s'y cale d'elle-même.
  const listen = () => {
    follow.current = true;
    preview.current?.toggle();
  };
  listenRef.current = listen;
  const selectCut = (k: string) => {
    setCurrentNote(null);
    setSelected(k);
    const c = cuts.find((x) => x.key === k);
    setSel(c?.words ?? null);
    if (c) preview.current?.seek(Math.max(0, c.start - 1));
  };
  const selectWords = (s: [number, number] | null) => {
    setCurrentNote(null);
    setSel(s);
    setSelected(null);
  };
  // Retirer / remettre : le même geste quelle que soit l'origine. Un passage retiré par l'IA le reste (couleur).
  const remove = () => {
    if (!sel) return;
    const [a, b] = sel;
    update((p) => {
      for (const w of p.words.slice(a, b + 1)) w.cut = true;
      return p;
    });
  };
  const restore = ([a, b]: [number, number]) =>
    update((p) => {
      for (let i = a; i <= b; i++) p.words[i]!.cut = false;
      return p;
    });
  const hold = (c: Cut, on: boolean) =>
    update((p) => {
      keepPause(p, c.left, c.right, on);
      return p;
    });

  // Mot clé (⌘B) et fin de sous-titre (Entrée) sur les mots gardés de la sélection.
  const toggleEmphasis = () => {
    if (!sel) return;
    update((p) => {
      const kept = p.words.slice(sel[0], sel[1] + 1).filter((w) => !w.cut);
      const on = !kept.every((w) => w.emphasis);
      for (const w of kept) w.emphasis = on;
      return p;
    });
  };
  const toggleBreak = () => {
    if (!sel) return;
    update((p) => {
      const last = [...p.words.slice(sel[0], sel[1] + 1)].reverse().find((w) => !w.cut);
      if (last) last.breakAfter = !last.breakAfter;
      return p;
    });
  };
  removeRef.current = remove;
  keysRef.current = { toggleEmphasis, toggleBreak };

  // --- Notes de revue (rushcut/revue.json, hors de l'historique ⌘Z) ---
  // En temps de la vidéo brute : elles restent à leur place quand on retire ou remet des mots ; le passage se
  // recalcule sur les mots gardés. Relues à la fin d'un export (les notes faites en disparaissent).
  const [revue, updateRevue] = useRevue(project.source, `${status.task?.tache ?? ""}${status.final?.date ?? ""}`);
  const notes = useMemo<ShownNote[]>(
    () =>
      [...(revue?.notes ?? [])]
        .sort((a, b) => a.at - b.at)
        .map((x, k) => ({ id: x.id, n: k + 1, text: x.text, done: x.done, at: x.at, out: toOutput(segs, x.at), passage: notePassage(project, x.at) })),
    [revue, project, segs],
  );
  const notesLeft = notes.filter((x) => !x.done).length;
  const [currentNote, setCurrentNote] = useState<string | null>(null);
  // Ouvrir une note : son passage devient la sélection (la boucle s'en déduit, ADR 0022), et on l'écoute.
  const openNote = (x: ShownNote) => {
    setCurrentNote(x.id);
    setSelected(null);
    setSel(x.passage);
    follow.current = true;
    preview.current?.seek(x.passage ? project.words[x.passage[0]]!.start : x.at);
    if (!preview.current?.playing()) preview.current?.toggle();
    document.querySelector(`[data-note="${x.n}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  // Fait : cochée, puis la suivante qui reste s'ouvre.
  const doneNote = (x: ShownNote, done: boolean) => {
    updateRevue((r) => ({ ...r, notes: r.notes.map((n) => (n.id === x.id ? { ...n, done } : n)) }));
    if (!done) return;
    const next = notes.find((n) => n.n > x.n && !n.done);
    if (next) openNote(next);
    else setCurrentNote(null);
  };


  // Aperçu au plus grand dans la zone au-dessus de la forme d'onde (pleine largeur).
  const out = outputSize(project);
  const wide = out.width > out.height;
  const frame = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // La vidéo prend toute la hauteur disponible ; sa colonne s'élargit d'autant, sans dépasser une part de la
  // fenêtre (plus grande en paysage) ni laisser au texte moins de TEXT_MIN.
  const PAD = 32;
  const TEXT_MIN = 420;
  const videoWidth = Math.max(
    160,
    Math.min(((box.h - PAD) * out.width) / out.height, box.w * (wide ? 0.55 : 0.4) - PAD, box.w - TEXT_MIN - PAD),
  );

  const total = outputDuration(segs);
  const removed = project.duration - total;


  return (
    <div className="flex h-full flex-col">
      {/* En-tête */}
      <header className="drag flex h-11 shrink-0 items-center gap-3 border-b border-line bg-bar pr-3 pl-[76px]">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {nav}
          {notes.length > 0 && <span className={`badge no-drag shrink-0 ${notesLeft ? "badge-accent" : ""}`}>{notesLeft ? `${notesLeft} note${notesLeft > 1 ? "s" : ""}` : "Notes traitées"}</span>}
        </div>
        <div className="flex flex-1 items-center justify-end gap-1">
          <button className="btn btn-icon" aria-label="Annuler (⌘Z)" title="Annuler (⌘Z)" onClick={undo}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
            </svg>
          </button>
          <button className="btn btn-icon" aria-label="Rétablir (⇧⌘Z)" title="Rétablir (⇧⌘Z)" onClick={redo}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m15 14 5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
            </svg>
          </button>
          {status.final && (!status.task || status.task.tache === "publication") && (
            <button className="btn btn-icon ml-1" aria-label="Revoir le dernier export" title="Revoir le dernier export" onClick={onReview}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="2" y="4" width="20" height="16" rx="3" />
                <path d="m10 9 5 3-5 3z" />
              </svg>
            </button>
          )}
          <span className="ml-2">
            <ExportButton status={status} onExport={() => api.exportVideo(project)} />
          </span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <div ref={frame} className="flex min-h-0 flex-1">
            {/* Aperçu : toujours à gauche ; la colonne s'élargit pour une vidéo en paysage. */}
            <section aria-label="Vidéo" className="flex shrink-0 flex-col gap-3 border-r border-line bg-sunken p-4" style={{ width: videoWidth + PAD }}>
              <div className="flex min-h-0 flex-1 items-start justify-center">
                {src && (
                  <div style={{ width: videoWidth }}>
                    <Preview ref={preview} project={project} segs={playSegs} src={src} montage={montageUrl} onTime={setTime} rate={rate} original={showDeleted} onPlaying={setPlaying} />
                  </div>
                )}
              </div>
            </section>
            <div className="flex min-w-0 flex-1 flex-col">
              <Document
                project={project}
                cuts={cuts}
                time={time}
                selected={selected}
                showDeleted={showDeleted}
                onSelectCut={selectCut}
                sel={sel}
                onSel={selectWords}
                seek={(t) => preview.current?.seek(t)}
                onEdit={() => setEditing(true)}
                editing={editing}
                onCorrect={(text) => {
                  setEditing(false);
                  if (text && sel) update((p) => (correctText(p, sel[0], sel[1], text), p));
                }}
                onRemoveBreak={(i) => update((p) => ((p.words[i]!.breakAfter = false), p))}
                onHook={(hook) => update((p) => ({ ...p, hook }))}
                notes={notes}
                currentNote={currentNote}
                onOpenNote={openNote}
              />
            </div>
          </div>
          <Cadrage
            project={project}
            target={bandTarget}
            update={update}
            time={time}
            onSeek={(t) => preview.current?.seek(t)}
            playing={() => preview.current?.playing() ?? false}
            view={view}
            onView={setView}
            follow={follow}
            map={<MiniCarte source={project.source} duration={project.duration} cuts={cuts} time={time} selected={selected} onSelect={selectCut} view={view} onView={(v) => ((follow.current = false), setView(v))} selection={selRange} notes={notes} currentNote={currentNote} onOpenNote={openNote} />}
          />

        <CommandBar
          playing={playing}
          onPlay={listen}
          clock={
            <>
              <span>{fmt(toOutput(playSegs, time))}</span>
              <span className="text-faint">/ {fmt(outputDuration(playSegs))}</span>
              <span className="badge ml-1" title="Durée retirée">−{Math.round(removed)} s</span>
              {(!montageUrl || assembling) && <span className="ml-1 h-2 w-2 animate-pulse rounded-full bg-faint" title="Assemblage de l'aperçu…" />}
            </>
          }
          rate={rate}
          onRate={setRate}
          canLoop={canLoop}
          loop={loop}
          onToggleLoop={() => setLoopOff((v) => !v)}
          showDeleted={showDeleted}
          onShowDeleted={setShowDeleted}
          text={
            <TextToolbar
              project={project}
              sel={sel}
              cut={cut}
              onRemove={remove}
              onRestore={restore}
              onHold={hold}
              onToggleEmphasis={toggleEmphasis}
              onToggleBreak={toggleBreak}
              onEditing={setEditing}
            />
          }
          canResetFrontiers={frontiers.length > 0}
          onResetFrontiers={() => update((p) => resetFrontiers(p, frontiers))}
        />
        </div>
        <ClaudePanel
          project={project}
          sel={sel}
          update={update}
          note={notes.find((x) => x.id === currentNote)?.text ?? null}
          avis={revue?.avis ?? null}
          setAvis={(avis) => updateRevue((r) => ({ ...r, avis }))}
          notes={notes.length > 0 && <EditorNotes notes={notes} current={currentNote} onOpen={openNote} onDone={doneNote} />}
        />
      </div>
    </div>
  );
}