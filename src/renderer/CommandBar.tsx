import type { ReactNode } from "react";

interface Props {
  playing: boolean;
  /** ▶ / Espace : lecture / pause. */
  onPlay(): void;
  /** Temps de lecture et durée retirée. */
  clock: ReactNode;
  rate: number;
  onRate(r: number): void;
  /** Passages retirés affichés, et joués par l'aperçu (la source entière). */
  showDeleted: boolean;
  onShowDeleted(v: boolean): void;
  /** Groupe « texte » (TextToolbar). */
  text: ReactNode;
  /** Frontières de la sélection modifiables à la main : on peut les remettre en automatique. */
  canResetFrontiers: boolean;
  onResetFrontiers(): void;
  /** Claude, à droite. */
  claude: ReactNode;
}

const Icon = ({ d, w = 1.75, size = 16 }: { d: string[]; w?: number; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d.map((x) => (
      <path key={x} d={x} />
    ))}
  </svg>
);
const SPEAKER = "M11 5 6 9H2v6h4l5 4V5Z";
const MUTED = [SPEAKER, "M22 9l-6 6", "M16 9l6 6"];
const SOUND = [SPEAKER, "M15.5 8.5a5 5 0 0 1 0 7", "M19 5a10 10 0 0 1 0 14"];
/** Deux bornes et une flèche retour : les frontières reviennent en automatique. */
const FRONTIERS = ["M5 4H3v16h2", "M19 4h2v16h-2", "M16 12a4 4 0 1 1-1.2-2.85", "M16 6.5v3h-3"];

/** ▶ / ⏸ rond, la commande de lecture de l'app (montage et revue). */
export function PlayButton({ playing, onClick }: { playing: boolean; onClick(): void }) {
  return (
    <button
      className="mr-1.5 flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-ink text-bg hover:opacity-90"
      onClick={onClick}
      aria-label={playing ? "Pause (Espace)" : "Lecture (Espace)"}
      title={playing ? "Pause (Espace)" : "Lecture (Espace)"}
    >
      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        {playing ? <path d="M6 4h4v16H6zM14 4h4v16h-4z" /> : <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z" transform="translate(1 0)" />}
      </svg>
    </button>
  );
}

/** Vitesse : ×1, ou ×2 en accent (L). */
export function RateButton({ rate, onRate }: { rate: number; onRate(r: number): void }) {
  return (
    <button className="btn btn-icon toggle ml-1.5 text-xs font-semibold" aria-pressed={rate === 2} aria-label="Vitesse ×2 (L)" title="Vitesse ×2 (L)" onClick={() => onRate(rate === 2 ? 1 : 2)}>
      ×{rate}
    </button>
  );
}

const Sep = () => <span className="mx-2.5 h-[22px] w-px shrink-0 bg-line" />;

/**
 * La barre de commandes, en bas de l'écran : tout ce qui agit, en groupes. Lecture (▶, temps, vitesse,
 * original) · texte (sur la sélection) · son (frontières) · Claude.
 */
export function CommandBar(props: Props) {
  return (
    <footer className="flex h-[52px] shrink-0 items-center border-t border-line bg-sunken px-3">
      <div className="flex items-center gap-1 tabular-nums" role="group" aria-label="Lecture">
        <PlayButton playing={props.playing} onClick={props.onPlay} />
        <span className="flex items-center gap-1.5 whitespace-nowrap">{props.clock}</span>
        <RateButton rate={props.rate} onRate={props.onRate} />
        <button
          className="switch switch-icon ml-1"
          role="switch"
          aria-checked={props.showDeleted}
          aria-label="Voir et entendre les passages retirés"
          title="Voir et entendre les passages retirés"
          onClick={() => props.onShowDeleted(!props.showDeleted)}
        >
          <span>
            <Icon d={props.showDeleted ? SOUND : MUTED} w={2.25} size={11} />
          </span>
        </button>
      </div>
      <Sep />
      {props.text}
      <Sep />
      <div className="flex items-center" role="group" aria-label="Son">
        <button
          className="btn btn-icon"
          aria-label="Frontières automatiques"
          title="Frontières automatiques"
          disabled={!props.canResetFrontiers}
          onClick={props.onResetFrontiers}
        >
          <Icon d={FRONTIERS} />
        </button>
      </div>
      <div className="ml-auto min-w-[220px] max-w-[380px] flex-1 pl-4">{props.claude}</div>
    </footer>
  );
}
