const pct = (r: number) => Math.round(r * 100);

/** Barre de progression d'une tâche (préparation, export dans l'éditeur). */
export function Bar({ ratio, label, thick }: { ratio: number; label: string; thick?: boolean }) {
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct(ratio)}
      title={`${pct(ratio)} %`}
      className={`block overflow-hidden rounded-full bg-line ${thick ? "h-2" : "h-1"}`}
    >
      <span className="block h-full rounded-full bg-accent transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${ratio * 100}%` }} />
    </span>
  );
}
