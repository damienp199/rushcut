import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { keptBounds } from "../core/bounds";
import { cutList, type Cut } from "../core/cutlist";
import { correctText } from "../core/editing";
import { isEnhanced, playbackSource, type Project } from "../core/project";
import { FPS } from "../core/style";
import { montageKey, outputDuration, segments, toOutput } from "../core/timeline";
import type { Issue } from "../core/verify";
import { Cadrage } from "./Cadrage";
import { Document, type CutFilter } from "./Document";
import { ClaudePanel } from "./ClaudePanel";
import { ExportPanel, Minimap, VideoSettings } from "./Panels";
import { Preview, type PreviewHandle } from "./Preview";
import { TextToolbar } from "./TextToolbar";

const api = window.rushcut;
const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
type Mode = "montage" | "export";

interface Props {
  initial: Project;
  title: string;
  listOpen: boolean;
  onToggleList(): void;
  onRendered(): void;
}

/**
 * L'écran de montage. Deux modes : Montage et Export. À gauche, ce qui vaut pour toute la vidéo (aperçu,
 * accroche, zoom, look) ; au centre le texte ; en bas la sélection côté audio (action, écoute, boucle,
 * frontières des mots) ; à droite la sélection côté texte (correction, sous-titres).
 */
export function Editor({ initial, title, listOpen, onToggleList, onRendered }: Props) {
  const [project, setProject] = useState(initial);
  const [time, setTime] = useState(0);
  const [mode, setMode] = useState<Mode>("montage");
  const [selected, setSelected] = useState<string | null>(null);
  const [sel, setSel] = useState<[number, number] | null>(null);
  const [filter, setFilter] = useState<CutFilter>("all");
  const [showDeleted, setShowDeleted] = useState(false);
  const [loop, setLoop] = useState(false);
  const [editing, setEditing] = useState(false);
  const [rate, setRate] = useState(1);
  const [render, setRender] = useState<{ progress: number; output?: string; issues?: Issue[]; error?: string } | null>(null);
  const history = useRef<Project[]>([]);
  const future = useRef<Project[]>([]);
  const preview = useRef<PreviewHandle>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const selRef = useRef<[number, number] | null>(null);
  const wordCount = useRef(0);
  const removeRef = useRef<() => void>(() => {});
  const keysRef = useRef({ toggleEmphasis: () => {}, toggleBreak: () => {} });

  const segs = useMemo(() => segments(project), [project]);
  const cuts = useMemo(() => cutList(project), [project]);
  // Coupe montrée dans l'inspecteur : celle cliquée, sinon celle qui contient la sélection de texte.
  selRef.current = sel;
  wordCount.current = project.words.length;
  const cut =
    cuts.find((c) => c.key === selected) ??
    (sel ? (cuts.find((c) => c.words && sel[0] >= c.words[0] && sel[1] <= c.words[1]) ?? null) : null);
  const selAllCut = sel ? project.words.slice(sel[0], sel[1] + 1).every((w) => w.cut) : false;
  const bandTarget = { sel, cut: sel && !selAllCut ? null : cut };
  const media = playbackSource(project);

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

  // Changement de look : la source améliorée est regénérée (~1 min), l'aperçu lit la brute en attendant.
  const [enhancing, setEnhancing] = useState(false);
  useEffect(() => {
    if (enhancing || isEnhanced(project)) return;
    setEnhancing(true);
    api
      .enhance(project)
      .then((p) => setProject((cur) => ({ ...cur, enhanced: p.enhanced })))
      .catch((e) => console.error(e))
      .finally(() => setEnhancing(false));
  }, [project.settings.look, project.enhanced?.look, project.enhanced?.version]);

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
  useEffect(() => api.onRenderProgress((r) => setRender((s) => (s ? { ...s, progress: r } : s))), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT") return;
      if (e.key === " ") {
        e.preventDefault();
        preview.current?.toggle();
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
      // ⌘L : boucle sur la sélection ; L : vitesse ×2 (à nouveau : ×1).
      if (e.key.toLowerCase() === "l" && e.metaKey) {
        e.preventDefault();
        setLoop((v) => !v);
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
        setLoop(false);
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
      return { from: toOutput(segs, bounds[kept[0]!]!.start), to: toOutput(segs, bounds[kept[kept.length - 1]!]!.end) };
    }
    if (!target) return null;
    const from = target.left >= 0 ? bounds[target.left]!.start : target.start;
    const to = target.right < n ? bounds[target.right]!.end : target.end;
    return { from: toOutput(segs, from), to: Math.max(toOutput(segs, from) + 0.2, toOutput(segs, to)) };
  }, [project, segs, bounds, sel, selAllCut, bandTarget.cut?.key]);
  const rangeKey = range ? `${range.from.toFixed(3)}-${range.to.toFixed(3)}` : "";
  useEffect(() => {
    if (!range) setLoop(false);
    preview.current?.loop(loop && range ? range : null);
  }, [loop, rangeKey]);

  const listen = () => {
    if (loop) return preview.current?.toggle();
    if (range) preview.current?.playRange(range.from, range.to + 0.1);
  };
  const selectCut = (k: string) => {
    setSelected(k);
    const c = cuts.find((x) => x.key === k);
    setSel(c?.words ?? null);
    if (c) preview.current?.seek(Math.max(0, c.start - 1));
  };
  const selectWords = (s: [number, number] | null) => {
    setSel(s);
    setSelected(null);
  };
  const remove = () => {
    if (!sel) return;
    const [a, b] = sel;
    update((p) => {
      for (const w of p.words.slice(a, b + 1)) {
        if (w.cut) continue;
        w.cut = true;
        delete w.cutType;
        delete w.cutReason;
        w.accepted = false;
      }
      return p;
    });
  };
  const restore = ([a, b]: [number, number]) =>
    update((p) => {
      for (let i = a; i <= b; i++) {
        const w = p.words[i]!;
        w.cut = false;
        delete w.cutType;
        delete w.cutReason;
        w.accepted = false;
      }
      return p;
    });
  const accept = (c: Cut) =>
    update((p) => {
      if (c.words) for (let i = c.words[0]; i <= c.words[1]; i++) p.words[i]!.accepted = true;
      return p;
    });
  const hold = (c: Cut, on: boolean) =>
    update((p) => {
      const w = p.words[c.left];
      if (w) {
        if (on) w.hold = "user";
        else delete w.hold;
      }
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

  const doRender = async () => {
    setMode("export");
    setRender({ progress: 0 });
    try {
      const { output, issues } = await api.render(project);
      setRender({ progress: 1, output, issues });
      onRendered();
    } catch (e) {
      setRender({ progress: 0, error: String(e) });
    }
  };

  const total = outputDuration(segs);
  const removed = project.duration - total;
  const suggestions = cuts.filter((c) => c.suggested);
  const counts = {
    all: cuts.filter((c) => c.active).length,
    claude: cuts.filter((c) => c.by === "claude").length,
    pause: cuts.filter((c) => c.kind === "pause").length,
  };
  const acceptAll = () =>
    update((p) => {
      for (const c of suggestions) if (c.words) for (let i = c.words[0]; i <= c.words[1]; i++) p.words[i]!.accepted = true;
      return p;
    });

  return (
    <div className="flex h-full flex-col">
      {/* En-tête */}
      <header className="drag flex h-11 shrink-0 items-center gap-3 border-b border-line bg-bar px-3">
        <div className={`flex min-w-0 flex-1 items-center gap-2 ${listOpen ? "" : "pl-16"}`}>
          <button className="btn btn-icon" aria-label={listOpen ? "Masquer la liste des vidéos" : "Afficher la liste des vidéos"} onClick={onToggleList}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect width="18" height="18" x="3" y="3" rx="2" />
              <path d="M9 3v18" />
            </svg>
          </button>
          <span className="truncate font-semibold">{title}</span>
          <span className="badge whitespace-nowrap">−{Math.round(removed)} s</span>
        </div>
        <nav aria-label="Modes" className="no-drag segs" role="tablist">
          {(["montage", "export"] as Mode[]).map((m) => (
            <button key={m} role="tab" className="seg px-4" aria-selected={mode === m} onClick={() => setMode(m)}>
              {m === "montage" ? "Montage" : "Export"}
            </button>
          ))}
        </nav>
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
          <button className="btn btn-primary ml-2" onClick={doRender} disabled={!!render && !render.output && !render.error}>
            Valider et exporter
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Aperçu */}
        <section aria-label="Vidéo" className="flex w-[280px] shrink-0 flex-col gap-3 overflow-y-auto border-r border-line bg-sunken p-4">
          {src && <Preview ref={preview} project={project} segs={segs} src={src} montage={montageUrl} onTime={setTime} rate={rate} />}
          <div className="flex items-center gap-2 tabular-nums">
            <span>{fmt(toOutput(segs, time))}</span>
            <span className="text-muted">/ {fmt(total)}</span>
            {(!montageUrl || assembling) && <span className="ml-auto h-2 w-2 animate-pulse rounded-full bg-faint" title="Assemblage de l'aperçu…" />}
          </div>
          <VideoSettings project={project} update={update} enhancing={enhancing} />
        </section>

        {/* Centre */}
        <div className="flex min-w-0 flex-1 flex-col">
          {mode === "montage" && (
            <>
              <TextToolbar
                project={project}
                sel={sel}
                cut={cut}
                onRemove={remove}
                onRestore={restore}
                onAccept={accept}
                onHold={hold}
                onToggleEmphasis={toggleEmphasis}
                onToggleBreak={toggleBreak}
                onEditing={setEditing}
                filter={filter}
                onFilter={setFilter}
                counts={counts}
                showDeleted={showDeleted}
                onShowDeleted={setShowDeleted}
                suggestions={suggestions.length}
                onAcceptAll={acceptAll}
              />
              <Document
                project={project}
                cuts={cuts}
                time={time}
                selected={selected}
                filter={filter}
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
              />
              <div className="pt-3">
                <Minimap duration={project.duration} cuts={cuts} time={time} selected={selected} onSelect={selectCut} />
              </div>
              {(sel || cut) && (
                <Cadrage
                  project={project}
                  target={bandTarget}
                  update={update}
                  onListen={listen}
                  loop={loop}
                  onToggleLoop={() => setLoop((v) => !v)}
                  rate={rate}
                  onRate={setRate}
                />
              )}
            </>
          )}
          {mode === "export" && <ExportPanel duration={total} render={render} onRender={doRender} onSeek={(t) => preview.current?.seek(t)} />}
        </div>

        {mode === "montage" && (
          <ClaudePanel project={project} sel={sel} update={update} onEdited={(p) => setProject(p)} />
        )}
      </div>
    </div>
  );
}
