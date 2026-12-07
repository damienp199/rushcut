import { Fragment, useEffect, useRef, useState } from "react";
import type { Avis } from "../core/avis";
import { applyOps } from "../core/operations";
import type { Project } from "../core/project";
import type { ChatTurn } from "../main/claude";

const api = window.rushcut;

interface Props {
  project: Project;
  sel: [number, number] | null;
  update(fn: (p: Project) => Project): void;
  /** Texte de la note de revue ouverte (vide = simple marque), null sinon : Claude la voit sans qu'on la recopie. */
  note: string | null;
  /** Avis de Claude (ADR 0028) : son retour de monteur, premier message de la discussion. */
  avis: Avis | null;
  setAvis(avis: Avis): void;
}

/** Texte de Claude, mis en forme simplement : paragraphes, et listes à tirets. */
function Formatted({ text }: { text: string }) {
  const blocks: { list: boolean; lines: string[] }[] = [];
  for (const line of text.split("\n").map((l) => l.trim())) {
    if (!line) {
      blocks.push({ list: false, lines: [] });
      continue;
    }
    const item = /^[-•]\s+/.test(line);
    const last = blocks[blocks.length - 1];
    if (last && last.list === item && last.lines.length) last.lines.push(line.replace(/^[-•]\s+/, ""));
    else blocks.push({ list: item, lines: [line.replace(/^[-•]\s+/, "")] });
  }
  return (
    <div className="flex flex-col gap-1.5">
      {blocks
        .filter((b) => b.lines.length)
        .map((b, k) =>
          b.list ? (
            <ul key={k} className="flex list-disc flex-col gap-1 pl-4">
              {b.lines.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          ) : (
            <p key={k}>
              {b.lines.map((l, i) => (
                <Fragment key={i}>
                  {i > 0 && <br />}
                  {l}
                </Fragment>
              ))}
            </p>
          ),
        )}
    </div>
  );
}

/**
 * Claude, dans la barre de commandes : un champ, et sa dernière réponse en bulle au-dessus ; les réponses
 * suivantes s'empilent dessous tant qu'on reste dans le champ, y revenir ne remontre que la dernière. Pendant
 * que Claude travaille, le champ est grisé (trois points), n'envoie rien, et un carré l'arrête. Cliquer sur une bulle déplie
 * l'historique. Il voit le montage en briques et la sélection,
 * et répond par des opérations (core/operations.ts) que l'app applique comme un geste : annulables avec ⌘Z.
 */
export function ClaudeBar({ project, sel, update, note, avis, setAvis }: Props) {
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

  // L'avis ouvre la discussion, affiché d'office une fois par vidéo ouverte.
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!avis?.message || opened.current === project.source) return;
    opened.current = project.source;
    setHistory((h) => (h.length ? h : [{ role: "claude", text: avis.message }]));
    setFrom(0);
    setShown(true);
  }, [avis, project.source]);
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
      {shown && (full || replies.length > 0) && (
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
          {full ? (
            <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto rounded-xl border border-line bg-raised px-3 py-2.5 leading-[1.45] shadow-[var(--popover-shadow)]">
              {history.map((t, k) => (
                <div key={k} className={`max-w-[88%] ${t.role === "user" ? "self-end rounded-lg bg-bar px-2 py-1" : "self-start"}`}>
                  {t.role === "claude" ? <Formatted text={t.text} /> : t.text}
                </div>
              ))}
              <div ref={end} />
            </div>
          ) : (
            // Une bulle par réponse, la plus récente en bas, contre le champ.
            <div className="flex max-h-[50vh] flex-col items-end gap-1.5 overflow-y-auto">
              {replies.map(({ t, k }) => (
                <div key={k} className="w-full rounded-xl border border-line bg-raised px-3 py-2.5 leading-[1.45] shadow-[var(--popover-shadow)]">
                  <Formatted text={t.text} />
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
