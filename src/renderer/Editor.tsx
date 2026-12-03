import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cutList } from "../core/cutlist";
import { isEnhanced, playbackSource, type Project } from "../core/project";
import { FPS } from "../core/style";
import { montageKey, outputDuration, segments, toOutput } from "../core/timeline";
import type { Issue } from "../core/verify";
import { Document, type CutFilter } from "./Document";
import { Inspector } from "./Inspector";
import { ClaudeBar, ExportPanel, Minimap, StylePanel } from "./Panels";
import { Preview, type PreviewHandle } from "./Preview";
import { Raccord } from "./Raccord";

const api = window.rushcut;
const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
type Mode = "montage" | "style" | "export";

interface Props {
  initial: Project;
  title: string;
  listOpen: boolean;
  onToggleList(): void;
  onRendered(): void;
}

/**
 * L'écran de montage. Trois modes : Montage (le texte, les coupes, leur réglage fin), Style (apparence),
 * Export. En Montage : aperçu à gauche, document au centre, inspecteur de la coupe sélectionnée à droite,
 * éditeur de raccord et vue d'ensemble sous le document.
 */
export function Editor({ initial, title, listOpen, onToggleList, onRendered }: Props) {
  const [project, setProject] = useState(initial);
  const [time, setTime] = useState(0);
  const [mode, setMode] = useState<Mode>("montage");
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<CutFilter>("all");
  const [showDeleted, setShowDeleted] = useState(false);
  const [render, setRender] = useState<{ progress: number; output?: string; issues?: Issue[]; error?: string } | null>(null);
  const history = useRef<Project[]>([]);
  const future = useRef<Project[]>([]);
  const preview = useRef<PreviewHandle>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const segs = useMemo(() => segments(project), [project]);
  const cuts = useMemo(() => cutList(project), [project]);
  const cut = cuts.find((c) => c.key === selected) ?? null;
  const media = playbackSource(project);

  // Montage continu : regénéré (~10 s) quand les coupes changent ; l'aperçu le lit d'un trait.
  const key = montageKey(media, segs, FPS, project);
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
      if (e.key === "z" && e.metaKey) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  const onAdjust = (field: "start" | "end", ms: number) => {
    if (!cut) return;
    update((p) => {
      const cur = p.adjust[cut.key] ?? { start: 0, end: 0 };
      p.adjust[cut.key] = { ...cur, [field]: ms };
      return p;
    });
  };
  const listen = () => {
    if (!cut) return;
    const at = toOutput(segs, cut.active ? cut.start : cut.baseStart);
    preview.current?.playRange(Math.max(0, at - 2), at + 2);
  };
  const selectCut = (k: string) => {
    setSelected(k);
    const c = cuts.find((x) => x.key === k);
    if (c) preview.current?.seek(Math.max(0, c.baseStart - 1));
  };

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
        <div className={`no-drag flex min-w-0 flex-1 items-center gap-2 ${listOpen ? "" : "pl-16"}`}>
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
          {(["montage", "style", "export"] as Mode[]).map((m) => (
            <button key={m} role="tab" className="seg px-4" aria-selected={mode === m} onClick={() => setMode(m)}>
              {m === "montage" ? "Montage" : m === "style" ? "Style" : "Export"}
            </button>
          ))}
        </nav>
        <div className="no-drag flex flex-1 items-center justify-end gap-1">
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
        <section aria-label="Aperçu" className="flex w-[300px] shrink-0 flex-col gap-3 overflow-y-auto border-r border-line bg-sunken p-4">
          {src && <Preview ref={preview} project={project} segs={segs} src={src} montage={montageUrl} onTime={setTime} />}
          <div className="flex items-center gap-2 tabular-nums">
            <span>{fmt(toOutput(segs, time))}</span>
            <span className="text-muted">/ {fmt(total)}</span>
          </div>
          {!montageUrl && <p className="m-0 text-xs text-muted">{assembling ? "Assemblage de l'aperçu fluide…" : "Aperçu provisoire, le temps d'assembler les coupes."}</p>}
          {enhancing && <p className="m-0 text-xs text-muted">Application du look « {project.settings.look} »… (environ 1 min)</p>}
          <p className="m-0 text-xs text-muted">Espace : lecture · choisir une coupe place la lecture juste avant.</p>
        </section>

        {/* Centre */}
        <div className="flex min-w-0 flex-1 flex-col">
          {mode === "montage" && (
            <>
              <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
                <div role="group" aria-label="Filtrer les coupes" className="flex gap-0.5">
                  {([
                    ["all", `Toutes · ${counts.all}`],
                    ["claude", `Claude · ${counts.claude}`],
                    ["pause", `Blancs · ${counts.pause}`],
                  ] as [CutFilter, string][]).map(([f, txt]) => (
                    <button key={f} className="seg" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                      {txt}
                    </button>
                  ))}
                </div>
                <label className="ml-auto flex items-center gap-2 text-muted">
                  Afficher le texte coupé
                  <button className="switch" role="switch" aria-checked={showDeleted} aria-label="Afficher le texte coupé" onClick={() => setShowDeleted((v) => !v)} />
                </label>
                <button className="btn" disabled={suggestions.length === 0} onClick={acceptAll}>
                  Accepter les suggestions{suggestions.length ? ` · ${suggestions.length}` : ""}
                </button>
              </div>
              <Document
                project={project}
                cuts={cuts}
                time={time}
                selected={selected}
                filter={filter}
                showDeleted={showDeleted}
                onSelectCut={selectCut}
                update={update}
                seek={(t) => preview.current?.seek(t)}
              />
              {cut && <Raccord source={project.source} cut={cut} onAdjust={onAdjust} />}
              <div className="pt-3">
                <Minimap duration={project.duration} cuts={cuts} time={time} selected={selected} onSelect={selectCut} />
              </div>
              <ClaudeBar project={project} update={update} onEdited={(p) => setProject(p)} />
            </>
          )}
          {mode === "style" && <StylePanel project={project} update={update} enhancing={enhancing} />}
          {mode === "export" && <ExportPanel duration={total} render={render} onRender={doRender} onSeek={(t) => preview.current?.seek(t)} />}
        </div>

        {mode === "montage" && <Inspector cut={cut} update={update} onListen={listen} onAdjust={onAdjust} />}
      </div>
    </div>
  );
}
