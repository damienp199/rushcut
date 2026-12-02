import { useState } from "react";

const api = window.rushcut;

interface Message {
  from: "moi" | "claude";
  text: string;
}

/** Consignes de montage en langage naturel : Claude modifie projet.json, l'aperçu se met à jour. */
export function Chat({ source }: { source: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    setMessages((m) => [...m, { from: "moi", text }]);
    setBusy(true);
    try {
      const reply = await api.askClaude(source, text);
      setMessages((m) => [...m, { from: "claude", text: reply }]);
    } catch (e) {
      setMessages((m) => [...m, { from: "claude", text: `Erreur : ${String(e)}` }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="shrink-0 border-t border-neutral-800 bg-neutral-900 p-3">
      {messages.length > 0 && (
        <div className="mb-2 max-h-40 space-y-1.5 overflow-y-auto text-sm">
          {messages.map((m, i) => (
            <div key={i} className={m.from === "moi" ? "text-neutral-400" : "text-neutral-100"}>
              <span className="mr-1.5 text-xs uppercase text-neutral-500">{m.from}</span>
              {m.text}
            </div>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <input
          className="flex-1 rounded-md bg-neutral-800 px-3 py-2 text-sm placeholder:text-neutral-500"
          placeholder={busy ? "Claude monte…" : "Demande à Claude : « coupe les prises ratées », « propose une accroche »…"}
          value={input}
          disabled={busy}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
        />
        <button
          onClick={send}
          disabled={busy}
          className="rounded-md bg-white px-4 text-sm font-medium text-black disabled:opacity-40"
        >
          {busy ? "…" : "Envoyer"}
        </button>
      </div>
    </div>
  );
}
