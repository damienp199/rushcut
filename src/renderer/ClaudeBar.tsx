import { useEffect, useMemo, useRef, useState } from "react";
import { durationAfter, pending, retirer, type Avis } from "../core/avis";
import { applyOps } from "../core/operations";
import type { Project } from "../core/project";
import { outputDuration, segments } from "../core/timeline";
import type { ChatTurn } from "../main/claude";

const api = window.rushcut;

interface Props {
  project: Project;
  sel: [number, number] | null;
  update(fn: (p: Project) => Project): void;
  /** Texte de la note de revue ouverte (vide = simple marque), null sinon : Claude la voit sans qu'on la recopie. */
  note: string | null;
  /** Avis de Claude (ADR 0028) : idée centrale et passages qu'il propose de retirer. */
  avis: Avis | null;
  setAvis(avis: Avis): void;
  /** Sélectionne un passage et l'écoute. */
  select(range: [number, number]): void;
}

const quote = (p: Project, [a, b]: [number, number]) => {
  const words = p.words.slice(a, b + 1).map((w) => w.text.trim()).filter(Boolean);
  return words.length > 7 ? `${words.slice(0, 6).join(" ")}…` : words.join(" ");
};
const sameRange = (x: [number, number] | null, y: [number, number]) => !!x && x[0] === y[0] && x[1] === y[1];

/**
 * Claude, dans la barre de commandes : un champ, et sa dernière réponse en bulle au-dessus ; les réponses
 * suivantes s'empilent dessous tant qu'on reste dans le champ, y revenir ne remontre que la dernière. Pendant
 * que Claude travaille, le champ est grisé (trois points), n'envoie rien, et un carré l'arrête. Cliquer sur une bulle déplie
 * l'historique. Il voit le montage en briques et la sélection,
 * et répond par des opérations (core/operations.ts) que l'app applique comme un geste : annulables avec ⌘Z.
 */
export function ClaudeBar({ project, sel, update, note, avis, setAvis, select }: Props) {
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);
  const [full, setFull] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  // L'historique appartient à la vidéo ouverte.
  useEffect(() => {
    setHistory([]);
    setShown(false);
  }, [project.source]);

  // L'avis : ce qui reste à appliquer, la durée avant et après. Affiché d'office à l'ouverture de la vidéo.
  const todo = useMemo(() => pending(project, avis), [project, avis]);
  const now = useMemo(() => outputDuration(segments(project)), [project]);
  const gains = useMemo(() => todo.map((t) => Math.max(1, Math.round(now - durationAfter(project, retirer([t]))))), [project, todo, now]);
  // Appliquer : le passage sélectionné s'il est l'une des propositions, sinon toutes.
  const target = useMemo(() => todo.filter((t) => sameRange(sel, t.range)), [todo, sel]);
  const toApply = target.length ? target : todo;
  const after = useMemo(() => durationAfter(project, retirer(toApply)), [project, toApply]);
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (todo.length && opened.current !== project.source) (setShown(true), (opened.current = project.source));
  }, [todo.length, project.source]);
  const apply = () => update((p) => (applyOps(p, retirer(toApply)), p));
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [history, full]);
  // Un clic ailleurs referme la bulle.
  useEffect(() => {
    if (!shown) return;
    const away = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) (setShown(false), setFull(false));
    };
    window.addEventListener("mousedown", away);
    return () => window.removeEventListener("mousedown", away);
  }, [shown]);

  // Réponses montrées : depuis la dernière au moment où l'on entre dans le champ ; les suivantes s'empilent
  // dessous tant qu'on y reste. En ressortir puis y revenir ne remontre que la dernière.
  const [from, setFrom] = useState(0);
  const lastClaude = history.map((t) => t.role).lastIndexOf("claude");
  const enter = () => {
    setFrom(lastClaude < 0 ? history.length : lastClaude);
    setFull(false);
    setShown(true);
  };
  const replies = history.map((t, k) => ({ t, k })).filter(({ t, k }) => t.role === "claude" && k >= from);
  const earlier = history.slice(0, from).some((t) => t.role === "claude");

  // Chaque demande a son numéro : une réponse arrivée après un stop est ignorée.
  const request = useRef(0);
  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    const id = ++request.current;
    setInput("");
    setHistory((h) => [...h, { role: "user", text }]);
    setBusy(true);
    try {
      const { reply, ops, avis: next } = await api.askClaude(project, text, sel, note, history);
      if (id !== request.current) return;
      if (ops.length) update((p) => (applyOps(p, ops), p));
      if (next) setAvis(next);
      setHistory((h) => [...h, { role: "claude", text: reply || "C'est fait." }]);
    } catch (e) {
      if (id !== request.current) return;
      setHistory((h) => [...h, { role: "claude", text: `Erreur : ${String(e)}` }]);
    } finally {
      if (id === request.current) (setBusy(false), setShown(true));
    }
  };
  // Stop : la demande est abandonnée, sa question revient dans le champ.
  const stop = () => {
    request.current++;
    api.stopClaude();
    setBusy(false);
    const last = history[history.length - 1];
    if (last?.role === "user") {
      setInput(last.text);
      setHistory(history.slice(0, -1));
    }
  };

  return (
    <div ref={root} className="relative">
      {shown && (full || replies.length > 0 || todo.length > 0) && (
        <div className="group absolute right-0 bottom-[44px] z-30 w-[380px] cursor-pointer" onClick={() => setFull((v) => !v)}>
          {/* Au survol, une petite flèche dépasse du haut : l'historique (ou le replier). */}
          {(earlier || full) && (
            <span
              className="absolute -top-2.5 left-1/2 z-10 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full border border-line bg-raised text-muted opacity-0 transition-opacity group-hover:opacity-100"
              aria-label={full ? "Replier" : "Historique"}
              title={full ? "Replier" : "Historique"}
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={full ? "m6 9 6 6 6-6" : "m18 15-6-6-6 6"} />
              </svg>
            </span>
          )}
          {todo.length > 0 && avis && (
            <div className="mb-1.5 w-full cursor-default rounded-xl border border-line bg-raised px-3 py-2.5 leading-[1.45] shadow-[var(--popover-shadow)]" onClick={(e) => e.stopPropagation()}>
              <div className="mb-1.5 font-medium text-ink">{avis.idee}</div>
              {todo.map((t, k) => (
                <button
                  key={`${t.x.start}`}
                  className={`flex w-full gap-2 rounded-md px-1.5 py-1 text-left hover:bg-bar ${sameRange(sel, t.range) ? "bg-bar" : ""}`}
                  onClick={() => select(t.range)}
                >
                  <span className="min-w-0 flex-1">
                    <span className="text-ink">« {quote(project, t.range)} »</span> <span className="text-muted">{t.x.raison}</span>
                  </span>
                  <span className="shrink-0 text-faint tabular-nums">−{gains[k]} s</span>
                </button>
              ))}
              <div className="mt-2 flex items-center justify-end gap-2.5">
                <span className="text-muted tabular-nums">
                  {Math.round(now)} s → {Math.round(after)} s
                </span>
                <button className="btn btn-primary" title={target.length ? "Ce passage" : "Toutes les propositions"} onClick={apply}>
                  Appliquer
                </button>
              </div>
            </div>
          )}
          {full ? (
            <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto rounded-xl border border-line bg-raised px-3 py-2.5 leading-[1.45] shadow-[var(--popover-shadow)]">
              {history.map((t, k) => (
                <div key={k} className={`max-w-[88%] ${t.role === "user" ? "self-end rounded-lg bg-bar px-2 py-1" : "self-start"}`}>
                  {t.text}
                </div>
              ))}
              <div ref={end} />
            </div>
          ) : (
            // Une bulle par réponse, la plus récente en bas, contre le champ.
            <div className="flex max-h-[50vh] flex-col items-end gap-1.5 overflow-y-auto">
              {replies.map(({ t, k }) => (
                <div key={k} className="w-full rounded-xl border border-line bg-raised px-3 py-2.5 leading-[1.45] shadow-[var(--popover-shadow)]">
                  {t.text}
                </div>
              ))}
              <div ref={end} />
            </div>
          )}
        </div>
      )}
      <div
        className={`relative flex h-[34px] items-center gap-1.5 rounded-full border border-line pr-1 pl-3.5 focus-within:border-faint ${busy ? "bg-sunken" : "bg-bg"}`}
        aria-busy={busy}
      >
        <input
          className={`bare min-w-0 flex-1 bg-transparent font-[inherit] text-ink placeholder:text-faint ${busy ? "cursor-default" : ""}`}
          placeholder={busy ? "" : "Demander à Claude"}
          aria-label="Message à Claude"
          value={input}
          readOnly={busy}
          onFocus={enter}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") send();
            if (e.key === "Escape") (setShown(false), setFull(false), e.currentTarget.blur());
          }}
        />
        {/* Claude travaille : trois points dans le champ, grisé ; on ne peut pas envoyer une autre demande. */}
        {busy && (
          <span className="pointer-events-none absolute left-3.5 flex gap-1" aria-hidden="true">
            {[0, 150, 300].map((d) => (
              <span key={d} className="h-1.5 w-1.5 animate-pulse rounded-full bg-faint" style={{ animationDelay: `${d}ms` }} />
            ))}
          </span>
        )}
        {busy ? (
          <button
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-bg hover:opacity-90"
            aria-label="Arrêter"
            title="Arrêter"
            onClick={stop}
          >
            <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true">
              <rect width="10" height="10" rx="1.5" fill="currentColor" />
            </svg>
          </button>
        ) : (
          <button
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-line text-muted enabled:hover:text-ink disabled:opacity-40"
            aria-label="Envoyer"
            disabled={!input.trim()}
            onClick={send}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m5 12 7-7 7 7" />
              <path d="M12 19V5" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
