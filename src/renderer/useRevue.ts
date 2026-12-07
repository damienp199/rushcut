import { useCallback, useEffect, useRef, useState } from "react";
import type { Revue } from "../core/revue";

const api = window.rushcut;
/** Délai d'enregistrement : on n'écrit pas revue.json (et publication.md) à chaque touche. */
const SAVE_DELAY = 400;

/**
 * Notes et publication d'un projet (rushcut/revue.json, ADR 0025), enregistrées aussitôt modifiées (léger délai),
 * et au plus tard quand l'écran se ferme. `reload` change : on relit le disque (publication regénérée).
 */
export function useRevue(source: string, reload?: unknown): [Revue | null, (f: (r: Revue) => Revue) => void] {
  const [revue, setRevue] = useState<Revue | null>(null);
  const pending = useRef<{ source: string; revue: Revue } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    if (pending.current) api.saveRevue(pending.current.source, pending.current.revue);
    pending.current = null;
  }, []);

  useEffect(() => {
    let live = true;
    flush();
    api.loadRevue(source).then((r) => live && setRevue(r));
    return () => {
      live = false;
      flush();
    };
  }, [source, reload, flush]);

  const update = useCallback(
    (f: (r: Revue) => Revue) =>
      setRevue((r) => {
        if (!r) return r;
        const next = f(r);
        pending.current = { source, revue: next };
        clearTimeout(timer.current);
        timer.current = setTimeout(flush, SAVE_DELAY);
        return next;
      }),
    [source, flush],
  );
  return [revue, update];
}
