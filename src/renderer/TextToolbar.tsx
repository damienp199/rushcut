import type { Cut } from "../core/cutlist";
import { canMerge } from "../core/editing";
import type { Project } from "../core/project";

interface Props {
  project: Project;
  sel: [number, number] | null;
  /** Passage retiré concerné : celui cliqué, ou celui qui contient la sélection. */
  cut: Cut | null;
  onRemove(): void;
  onRestore(range: [number, number]): void;
  onHold(cut: Cut, hold: boolean): void;
  onToggleEmphasis(): void;
  onToggleBreak(): void;
  /** ✎ : corriger le texte de la sélection, sur place dans le transcript. */
  onEditing(v: boolean): void;
  /** Fusionne les mots sélectionnés en un seul. */
  onMerge(): void;
  /** Passages retirés affichés, et joués par l'aperçu (la source entière). */
  showDeleted: boolean;
  onShowDeleted(v: boolean): void;
}

const Icon = ({ d, w = 1.75, size = 16 }: { d: string[]; w?: number; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d.map((x) => (
      <path key={x} d={x} />
    ))}
  </svg>
);
const ERASER = ["m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21", "M22 21H7", "m5 11 9 9"];
const UNDO = ["M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5"];
const KEEP = ["M8 3H5a2 2 0 0 0-2 2v3", "M21 8V5a2 2 0 0 0-2-2h-3", "M3 16v3a2 2 0 0 0 2 2h3", "M16 21h3a2 2 0 0 0 2-2v-3"];
const BOLD = ["M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8"];
const RETURN = ["M9 10 4 15l5 5", "M20 4v7a4 4 0 0 1-4 4H4"];
const PEN = ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"];
const MERGE = ["M2 12h7", "M6 9l3 3-3 3", "M22 12h-7", "M18 9l-3 3 3 3", "M12 5v14"];
const SPEAKER = "M11 5 6 9H2v6h4l5 4V5Z";
const MUTED = [SPEAKER, "M22 9l-6 6", "M16 9l6 6"];
const SOUND = [SPEAKER, "M15.5 8.5a5 5 0 0 1 0 7", "M19 5a10 10 0 0 1 0 14"];

/** Bouton icône ; le libellé et le raccourci sont dans l'infobulle. */
function Tool(props: { label: string; d: string[]; w?: number; on?: boolean; disabled?: boolean; onClick(): void }) {
  return (
    <button
      className={`btn btn-icon ${props.on ? "bg-accent-soft text-accent hover:text-accent" : ""}`}
      aria-label={props.label}
      title={props.label}
      aria-pressed={props.on}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      <Icon d={props.d} w={props.w} />
    </button>
  );
}

/**
 * Barre d'outils au-dessus du texte, comme dans un traitement de texte : on sélectionne, puis on applique.
 * À gauche, ce qu'on fait à la sélection (retirer / remettre, mot clé, fin de sous-titre, corriger, fusionner) ;
 * à droite, l'interrupteur qui montre et fait entendre les passages retirés.
 */
export function TextToolbar(props: Props) {
  const { project, sel, cut } = props;
  const words = project.words;
  const allCut = sel ? words.slice(sel[0], sel[1] + 1).every((w) => w.cut) : false;
  const kept = sel ? words.slice(sel[0], sel[1] + 1).filter((w) => !w.cut) : [];
  const textual = kept.length > 0;
  const emphasis = textual && kept.every((w) => w.emphasis);
  const lastKept = sel ? [...words.slice(sel[0], sel[1] + 1)].reverse().find((w) => !w.cut) : undefined;
  const breakAfter = !!lastKept?.breakAfter;

  let main: React.ReactNode = <Tool label="Retirer (⌫)" d={ERASER} disabled={!sel} onClick={props.onRemove} />;
  if (sel && allCut) {
    const whole = cut?.words && (cut.words[0] !== sel[0] || cut.words[1] !== sel[1]) ? cut.words : null;
    const count = sel[1] - sel[0] + 1;
    main = (
      <span className="flex items-center gap-2">
        <Tool label={whole ? `Remettre ${count > 1 ? `ces ${count} mots` : "ce mot"}` : "Remettre"} d={UNDO} onClick={() => props.onRestore(sel)} />
        {whole && (
          <button className="text-muted underline decoration-underline" onClick={() => props.onRestore(whole)}>
            tout le passage
          </button>
        )}
      </span>
    );
  } else if (!sel && cut?.kind === "pause")
    main = <Tool label={cut.active ? "Garder ce blanc" : "Retirer ce blanc"} d={cut.active ? KEEP : ERASER} onClick={() => props.onHold(cut, cut.active)} />;
  else if (!sel && cut?.words) main = <Tool label="Remettre" d={UNDO} onClick={() => props.onRestore(cut.words!)} />;

  return (
    <div className="flex h-10 shrink-0 items-center gap-1 border-b border-line px-3">
      {main}
      <span className="mx-1.5 h-[18px] w-px bg-line" />
      <Tool label="Mot clé (⌘B)" d={BOLD} w={2.25} on={emphasis} disabled={!textual} onClick={props.onToggleEmphasis} />
      <Tool label="Fin de sous-titre (↵)" d={RETURN} on={breakAfter} disabled={!textual} onClick={props.onToggleBreak} />
      <Tool label="Corriger le texte (double-clic)" d={PEN} disabled={!sel} onClick={() => props.onEditing(true)} />
      <Tool label="Fusionner (⌘J)" d={MERGE} disabled={!sel || !canMerge(project, sel[0], sel[1])} onClick={props.onMerge} />
      <button
        className="switch switch-icon ml-auto"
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
  );
}
