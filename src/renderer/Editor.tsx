import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isEnhanced, LOOKS, playbackSource, type Look, type Project } from "../core/project";
import type { Issue } from "../core/verify";
import { cutSummary } from "../core/editing";
import { FPS } from "../core/style";
import { hasSemanticBreaks, montageKey, outputDuration, segments, toOutput } from "../core/timeline";
import { Chat } from "./Chat";
import { Preview, type PreviewHandle } from "./Preview";
import { Transcript } from "./Transcript";

const api = window.rushcut;
const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

export function Editor({ initial, onRendered }: { initial: Project; onRendered: () => void }) {
  const [project, setProject] = useState(initial);
  const [time, setTime] = useState(0);
  const [render, setRender] = useState<{ progress: number; output?: string; issues?: Issue[]; error?: string } | null>(null);
  const history = useRef<Project[]>([]);
  const preview = useRef<PreviewHandle>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const segs = useMemo(() => segments(project), [project]);
  const [src, setSrc] = useState<string | null>(null);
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

  /** Modification locale : historique (Cmd+Z) + sauvegarde différée de projet.json. */
  const update = useCallback((fn: (p: Project) => Project) => {
    setProject((prev) => {
      history.current.push(prev);
      const next = fn(structuredClone(prev));
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => api.save(next), 300);
      return next;
    });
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
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;
      if (e.key === " ") {
        e.preventDefault();
        preview.current?.toggle();
      }
      if (e.key === "z" && e.metaKey) {
        e.preventDefault();
        const prev = history.current.pop();
        if (prev) {
          setProject(prev);
          api.save(prev);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const doRender = async () => {
    setRender({ progress: 0 });
    try {
      const { output, issues } = await api.render(project);
      setRender({ progress: 1, output, issues });
      onRendered();
    } catch (e) {
      setRender({ progress: 0, error: String(e) });
    }
  };

  const removed = project.duration - outputDuration(segs);

  return (
    <div className="flex h-full">
      <section className="flex w-[380px] shrink-0 flex-col items-center gap-3 border-r border-neutral-800 p-4 pt-12">
        {src && <Preview ref={preview} project={project} segs={segs} src={src} montage={montageUrl} onTime={setTime} />}
        {!montageUrl && (
          <p className="text-xs text-neutral-500">{assembling ? "Assemblage de l'aperçu fluide…" : "Aperçu provisoire (coupes en cours de mise à jour)"}</p>
        )}
        <div className="text-xs text-neutral-400 tabular-nums">
          {fmt(toOutput(segs, time))} / {fmt(outputDuration(segs))}
          <span className="ml-2 text-neutral-600">({Math.round(removed)} s coupées)</span>
        </div>
        <Settings project={project} update={update} />
        <Density project={project} update={update} onEdited={(p) => setProject(p)} />
        {enhancing && <p className="text-xs text-amber-300">Application du look « {project.settings.look} »… (environ 1 min, aperçu brut en attendant)</p>}
        <div className="mt-auto w-full">
          {render && !render.output && !render.error ? (
            <div className="h-10 w-full overflow-hidden rounded-lg bg-neutral-800">
              <div className="h-full bg-emerald-500 transition-all" style={{ width: `${render.progress * 100}%` }} />
            </div>
          ) : (
            <button
              onClick={doRender}
              className="h-10 w-full rounded-lg bg-emerald-500 font-medium text-black hover:bg-emerald-400"
            >
              Valider et exporter
            </button>
          )}
          {render?.output && (
            <button className="mt-2 w-full text-xs text-emerald-400 hover:underline" onClick={() => api.reveal(render.output!)}>
              Exporté ✓ — afficher dans le Finder
            </button>
          )}
          {render?.issues && render.issues.length === 0 && (
            <p className="mt-1 text-center text-xs text-neutral-500">Vérifié : aucune coupe suspecte</p>
          )}
          {render?.issues && render.issues.length > 0 && (
            <div className="mt-2 max-h-32 space-y-1 overflow-auto text-xs text-amber-300">
              <p className="text-neutral-400">Coupes suspectes (mots introuvables dans la vidéo finale) :</p>
              {render.issues.map((i) => (
                <button
                  key={i.at}
                  className="block text-left hover:underline"
                  onClick={() => i.sourceAt !== undefined && preview.current?.seek(i.sourceAt)}
                >
                  ⚠ {fmt(i.at)} — « {i.missing.join(" ")} »
                </button>
              ))}
            </div>
          )}
          {render?.error && <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap text-xs text-red-400">{render.error}</pre>}
        </div>
      </section>

      <section className="flex min-w-0 flex-1 flex-col">
        <div className="drag h-10 shrink-0" />
        <Transcript project={project} time={time} update={update} seek={(t) => preview.current?.seek(t)} />
        <Chat source={project.source} />
      </section>
    </div>
  );
}

/** Densité du montage + relance de la passe Claude, avec le résumé de ce qu'il a coupé. */
function Density(props: { project: Project; update: (fn: (p: Project) => Project) => void; onEdited: (p: Project) => void }) {
  const { project, update, onEdited } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const summary = cutSummary(project);
  const rerun = async () => {
    setBusy(true);
    setError(null);
    try {
      onEdited(await api.autoEdit(project));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="w-full space-y-1.5 rounded-lg bg-neutral-900 p-2.5 text-sm">
      <div className="flex items-center gap-2 text-neutral-300">
        Densité
        <select
          className="rounded bg-neutral-800 px-1"
          value={project.settings.density}
          onChange={(e) => {
            const density = e.target.value as Project["settings"]["density"];
            update((p) => ({ ...p, settings: { ...p.settings, density } }));
          }}
        >
          <option value="fidele">fidèle</option>
          <option value="equilibre">équilibré</option>
          <option value="serre">serré</option>
        </select>
        <input
          type="number"
          min={0}
          step={5}
          className="w-16 rounded bg-neutral-800 px-1 text-right"
          title="Durée cible en secondes (0 = aucune)"
          value={project.settings.targetDuration || ""}
          placeholder="cible"
          onChange={(e) => {
            const targetDuration = Number(e.target.value) || 0;
            update((p) => ({ ...p, settings: { ...p.settings, targetDuration } }));
          }}
        />
        <span className="text-xs text-neutral-500">s</span>
        <button
          onClick={rerun}
          disabled={busy}
          className="ml-auto rounded bg-neutral-700 px-2 py-0.5 text-xs hover:bg-neutral-600 disabled:opacity-50"
        >
          {busy ? "Claude monte…" : "Relancer Claude"}
        </button>
      </div>
      {summary && <p className="text-xs text-neutral-400">Claude : {summary}</p>}
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}

function Settings({ project, update }: { project: Project; update: (fn: (p: Project) => Project) => void }) {
  const s = project.settings;
  const set = <K extends keyof Project["settings"]>(k: K, v: Project["settings"][K]) =>
    update((p) => ({ ...p, settings: { ...p.settings, [k]: v } }));
  return (
    <div className="w-full space-y-2 text-sm">
      <input
        className="w-full rounded-md bg-neutral-800 px-3 py-2 placeholder:text-neutral-500"
        placeholder="Accroche (en haut, au début)"
        value={project.hook}
        onChange={(e) => {
          const hook = e.target.value;
          update((p) => ({ ...p, hook }));
        }}
      />
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-neutral-300">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={s.captions} onChange={(e) => set("captions", e.target.checked)} />
          Sous-titres
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={s.zoom} onChange={(e) => set("zoom", e.target.checked)} />
          Zoom alterné
        </label>
        <label className="flex items-center gap-1.5">
          Look
          <select
            className="rounded bg-neutral-800 px-1"
            value={s.look}
            onChange={(e) => set("look", e.target.value as Look)}
          >
            {LOOKS.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
        {!hasSemanticBreaks(project) && (
        <label className="flex items-center gap-1.5">
          Mots
          <select
            className="rounded bg-neutral-800 px-1"
            value={s.wordsPerCaption}
            onChange={(e) => set("wordsPerCaption", Number(e.target.value))}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        )}
      </div>
    </div>
  );
}
