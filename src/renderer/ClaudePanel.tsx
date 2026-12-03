import { useEffect, useRef, useState } from "react";
import { applyOps } from "../core/operations";
import type { Project } from "../core/project";
import type { ChatTurn } from "../main/claude";

const api = window.rushcut;

interface Props {
  project: Project;
  sel: [number, number] | null;
  update(fn: (p: Project) => Project): void;
  onEdited(p: Project): void;
}

const Icon = ({ d }: { d: string[] }) => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d.map((x) => (
      <path key={x} d={x} />
    ))}
  </svg>
);

/**
 * Colonne de droite : le chat avec Claude. Il voit le montage en briques et la sélection, et répond par des
 * opérations (core/operations.ts) que l'app applique comme un geste de l'utilisateur : annulables avec ⌘Z.
 * En haut : la densité et la relance de la passe complète.
 */
export function ClaudePanel({ project, sel, update, onEdited }: Props) {
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [history, busy]);
  // L'historique appartient à la vidéo ouverte.
  useEffect(() => setHistory([]), [project.source]);

  const selText = sel ? project.words.slice(sel[0], sel[1] + 1).map((w) => w.text.trim() || "≈").join(" ") : "";

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    setHistory((h) => [...h, { role: "user", text }]);
    setBusy(true);
    try {
      const { reply, ops } = await api.askClaude(project, text, sel, history);
      if (ops.length) update((p) => (applyOps(p, ops), p));
      setHistory((h) => [...h, { role: "claude", text: reply || "C'est fait." }]);
    } catch (e) {
      setHistory((h) => [...h, { role: "claude", text: `Erreur : ${String(e)}` }]);
    } finally {
      setBusy(false);
    }
  };
  const rerun = async () => {
    setBusy(true);
    try {
      onEdited(await api.autoEdit(project));
      setHistory((h) => [...h, { role: "claude", text: "Passe complète refaite. Tes choix manuels sont gardés." }]);
    } catch (e) {
      setHistory((h) => [...h, { role: "claude", text: `Erreur : ${String(e)}` }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside aria-label="Claude" className="flex w-[320px] shrink-0 flex-col border-l border-line bg-sunken">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <span className="flex-1 font-semibold">Claude</span>
        <select
          className="field w-[110px]"
          aria-label="Densité"
          title="Densité"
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
        <button className="btn btn-icon" disabled={busy} aria-label="Relancer Claude" title="Relancer Claude sur toute la vidéo" onClick={rerun}>
          <Icon d={["M21 12a9 9 0 1 1-3-6.7L21 8", "M21 3v5h-5"]} />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
        {history.map((t, k) => (
          <div
            key={k}
            className={`max-w-[88%] rounded-lg px-2.5 py-2 leading-[1.4] ${t.role === "user" ? "self-end bg-bar" : "self-start border border-line bg-bg"}`}
          >
            {t.text}
          </div>
        ))}
        {busy && <div className="h-2 w-2 animate-pulse self-start rounded-full bg-faint" />}
        <div ref={end} />
      </div>
      <div className="flex flex-col gap-2 border-t border-line px-4 pt-3 pb-4">
        {sel && <span className="max-w-full self-start truncate rounded-[4px] bg-accent-soft px-1.5 text-xs text-muted">« {selText} »</span>}
        <div className="flex gap-1.5">
          <input
            className="field min-w-0 flex-1"
            placeholder="Demander à Claude"
            aria-label="Message à Claude"
            value={input}
            disabled={busy}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") send();
            }}
          />
          <button className="btn btn-icon" aria-label="Envoyer" disabled={busy || !input.trim()} onClick={send}>
            <Icon d={["m5 12 7-7 7 7", "M12 19V5"]} />
          </button>
        </div>
      </div>
    </aside>
  );
}
