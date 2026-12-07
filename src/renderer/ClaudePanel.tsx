import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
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
  /** Notes de revue (EditorNotes), en haut de la colonne ; null s'il n'y en a pas. */
  notes: ReactNode;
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
 * Claude, en colonne à droite, pleine hauteur : les notes de revue en haut (s'il y en a), la discussion (en-tête : Effacer), et le
 * champ en bas, aligné sur la barre de commandes. Pendant que Claude travaille, trois points dans la discussion,
 * le champ est grisé et n'envoie rien, un carré l'arrête. Il voit le montage en briques et la sélection, et
 * répond par des opérations (core/operations.ts) que l'app applique comme un geste : annulables avec ⌘Z.
 */
export function ClaudePanel({ project, sel, update, note, avis, setAvis, notes }: Props) {
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  // L'historique appartient à la vidéo ouverte ; l'avis l'ouvre.
  useEffect(() => {
    setHistory(avis?.message ? [{ role: "claude", text: avis.message }] : []);
  }, [project.source]);
  // Avis arrivé après l'ouverture (passe Claude en cours) : il ouvre la discussion si elle est vide.
  useEffect(() => {
    if (avis?.message) setHistory((h) => (h.length ? h : [{ role: "claude", text: avis.message }]));
  }, [avis?.message]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [history, busy]);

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
      if (id === request.current) setBusy(false);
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

  // Effacer : la discussion repart de zéro (une demande en cours est abandonnée).
  const clear = () => {
    request.current++;
    if (busy) api.stopClaude();
    setBusy(false);
    setHistory([]);
  };

  return (
    <aside aria-label="Claude" className="flex w-[340px] shrink-0 flex-col border-l border-line bg-bg">
      {notes}
      <div className="flex h-9 shrink-0 items-center justify-between pr-2 pl-4">
        <span className="text-xs font-semibold tracking-wide text-muted uppercase">Claude</span>
        <button className="btn btn-icon" aria-label="Effacer la conversation" title="Effacer la conversation" disabled={!history.length && !busy} onClick={clear}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 6h18" />
            <path d="M8 6V4h8v2" />
            <path d="M19 6l-1 14H6L5 6" />
          </svg>
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 pb-3 text-[15px] leading-[1.5]">
        {history.map((t, k) => (
          <div
            key={k}
            className={t.role === "user" ? "max-w-[88%] self-end rounded-xl bg-bar px-3 py-2" : "rounded-xl border border-line bg-raised px-3 py-2.5"}
          >
            {t.role === "claude" ? <Formatted text={t.text} /> : t.text}
          </div>
        ))}
        {busy && (
          <span className="flex gap-1 py-1.5" aria-label="Claude travaille">
            {[0, 150, 300].map((d) => (
              <span key={d} className="h-1.5 w-1.5 animate-pulse rounded-full bg-faint" style={{ animationDelay: `${d}ms` }} />
            ))}
          </span>
        )}
        <div ref={end} />
      </div>
      {/* Même hauteur que la barre de commandes, à sa droite. */}
      <div className="flex h-[52px] shrink-0 items-center border-t border-line bg-sunken px-3">
        <div
          className={`flex h-[34px] flex-1 items-center gap-1.5 rounded-full border border-line pr-1 pl-3.5 focus-within:border-faint ${busy ? "bg-sunken" : "bg-bg"}`}
          aria-busy={busy}
        >
          <input
            className={`bare min-w-0 flex-1 bg-transparent font-[inherit] text-ink placeholder:text-faint ${busy ? "cursor-default" : ""}`}
            placeholder={busy ? "" : "Demander à Claude"}
            aria-label="Message à Claude"
            value={input}
            readOnly={busy}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") send();
              if (e.key === "Escape") e.currentTarget.blur();
            }}
          />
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
    </aside>
  );
}
