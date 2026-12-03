import { useEffect, useState } from "react";
import type { Cut } from "../core/cutlist";
import { correctText } from "../core/editing";
import type { Adjust, Project } from "../core/project";
import { kindLabel, secs } from "./Document";

type Update = (fn: (p: Project) => Project) => void;

interface Props {
  project: Project;
  /** Mots sélectionnés dans le document (inclus). */
  sel: [number, number] | null;
  /** Coupe concernée : celle sélectionnée, ou celle qui contient la sélection. */
  cut: Cut | null;
  update: Update;
  onListen(): void;
  onListenSelection(): void;
  onAdjust(field: "start" | "end", ms: number): void;
  /** Après une coupe : sélectionne la coupe créée pour afficher ses réglages. */
  onCutSelection(): void;
}

const FRAME = 33;
const fmtMs = (v: number) => (v === 0 ? "±0 ms" : `${v > 0 ? "+" : "−"}${Math.abs(v)} ms`);
const fmt = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0").replace(".", ",")}`;

const Section = ({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) => (
  <section className="flex flex-col gap-2.5 border-t border-line pt-3 first:border-t-0 first:pt-0">
    <div className="flex items-center gap-2">
      <span className="font-semibold">{title}</span>
      {aside && <span className="ml-auto">{aside}</span>}
    </div>
    {children}
  </section>
);

const Kbd = ({ children }: { children: React.ReactNode }) => (
  <kbd className="ml-auto rounded-[4px] border border-line bg-bg px-1 font-[inherit] text-[11px] text-muted">{children}</kbd>
);

/**
 * L'inspecteur, colonne de droite : tout ce qu'on édite se règle ici.
 * Sélection de texte → corriger le texte, couper / remettre, écouter, sous-titres ; si elle est coupée,
 * les réglages fins de la coupe suivent. Coupe sélectionnée (marqueur, blanc) → ses réglages fins.
 */
export function Inspector(props: Props) {
  const { sel, cut } = props;
  if (!sel && !cut)
    return (
      <aside aria-label="Inspecteur" className="flex w-[300px] shrink-0 flex-col gap-3 border-l border-line bg-sunken p-4">
        <span className="font-semibold">Rien de sélectionné</span>
        <p className="m-0 text-muted">Glisse sur le texte pour sélectionner des mots : tu pourras les retirer du montage, corriger la transcription ou régler le raccord ici.</p>
        <p className="m-0 text-muted">Clique un marqueur ✂ pour régler un passage déjà retiré.</p>
      </aside>
    );
  return (
    <aside aria-label="Inspecteur" className="flex w-[300px] shrink-0 flex-col gap-4 overflow-y-auto border-l border-line bg-sunken p-4">
      {sel && <SelectionPanel {...props} sel={sel} />}
      {cut && <CutPanel {...props} cut={cut} withText={!sel} />}
      {!sel && cut && (
        <div className="mt-auto flex flex-wrap gap-2 border-t border-line pt-3">
          <button className="btn" onClick={props.onListen}>
            Écouter le raccord
          </button>
        </div>
      )}
    </aside>
  );
}

function SelectionPanel({ project, sel, cut, update, onListenSelection, onCutSelection }: Props & { sel: [number, number] }) {
  const [a, b] = sel;
  const words = project.words.slice(a, b + 1);
  const text = words.map((w) => w.text.trim()).join(" ");
  const [draft, setDraft] = useState(text);
  useEffect(() => setDraft(text), [text, a, b]);
  const allCut = words.every((w) => w.cut);
  const duration = (words[words.length - 1]?.end ?? 0) - (words[0]?.start ?? 0);
  const allBreak = words[words.length - 1]?.breakAfter ?? false;
  const allEmph = words.every((w) => w.emphasis);

  const toggleCut = () => {
    update((p) => {
      for (let i = a; i <= b; i++) {
        const w = p.words[i]!;
        w.cut = !allCut;
        delete w.cutType;
        delete w.cutReason;
        w.accepted = false;
      }
      return p;
    });
    if (!allCut) onCutSelection();
  };

  return (
    <>
      <Section
        title="Sélection"
        aside={
          <span className="text-xs text-muted tabular-nums">
            {words.length} mot{words.length > 1 ? "s" : ""} · {secs(duration)}
          </span>
        }
      >
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted">Texte (corrige la transcription, le son ne change pas)</span>
          <textarea
            className="field min-h-[72px] resize-y leading-[1.45]"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (draft.trim() && draft.trim() !== text) update((p) => (correctText(p, a, b, draft), p));
              }
              if (e.key === "Escape") setDraft(text);
            }}
          />
        </label>
        {draft.trim() !== text && (
          <div className="flex gap-2">
            <button className="btn" onClick={() => draft.trim() && update((p) => (correctText(p, a, b, draft), p))}>
              Enregistrer la correction
            </button>
            <button className="btn" onClick={() => setDraft(text)}>
              Annuler
            </button>
          </div>
        )}
        <span className="text-xs text-muted tabular-nums">
          {fmt(words[0]?.start ?? 0)} → {fmt(words[words.length - 1]?.end ?? 0)} dans la vidéo brute
        </span>
        <div className="flex flex-col gap-1.5">
          <button className={`btn justify-start ${allCut ? "" : "btn-danger"}`} onClick={toggleCut}>
            {allCut ? "Remettre dans le montage" : "Retirer la sélection"}
            <Kbd>Suppr</Kbd>
          </button>
          <button className="btn justify-start" onClick={onListenSelection}>
            {allCut ? "Écouter le raccord" : "Écouter la sélection"}
            <Kbd>Espace</Kbd>
          </button>
        </div>
      </Section>

      <Section title="Sous-titres">
        <label className="flex items-center justify-between gap-2">
          <span>Fin de sous-titre après la sélection</span>
          <button
            className="switch"
            role="switch"
            aria-checked={allBreak}
            aria-label="Fin de sous-titre après la sélection"
            onClick={() => update((p) => ((p.words[b]!.breakAfter = !allBreak), p))}
          />
        </label>
        <label className="flex items-center justify-between gap-2">
          <span>Mot-clé mis en avant</span>
          <button
            className="switch"
            role="switch"
            aria-checked={allEmph}
            aria-label="Mot-clé mis en avant"
            onClick={() =>
              update((p) => {
                for (let i = a; i <= b; i++) p.words[i]!.emphasis = !allEmph;
                return p;
              })
            }
          />
        </label>
      </Section>
      {cut && cut.words && (cut.words[0] !== a || cut.words[1] !== b) && (
        <p className="m-0 text-xs text-muted">La sélection fait partie d'un passage retiré plus large : les réglages ci-dessous valent pour tout ce passage.</p>
      )}
    </>
  );
}

function CutPanel({ cut, update, onAdjust, withText }: Props & { cut: Cut; withText: boolean }) {
  const setAdjust = (patch: Partial<Adjust>) =>
    update((p) => {
      const cur = p.adjust[cut.key] ?? { start: 0, end: 0 };
      const next = { ...cur, ...patch };
      for (const k of ["air", "fade"] as const) if (next[k] === undefined) delete next[k];
      p.adjust[cut.key] = next;
      return p;
    });
  const accept = () =>
    update((p) => {
      if (cut.words) for (let i = cut.words[0]; i <= cut.words[1]; i++) p.words[i]!.accepted = true;
      return p;
    });
  const toggle = () =>
    update((p) => {
      if (cut.silence !== undefined) {
        const s = p.silences[cut.silence]!;
        s.cut = !s.cut;
        delete s.keptByClaude;
      } else if (cut.words) {
        for (let i = cut.words[0]; i <= cut.words[1]; i++) {
          const w = p.words[i]!;
          w.cut = false;
          delete w.cutType;
          delete w.cutReason;
        }
      }
      return p;
    });
  const origin =
    cut.by === "claude" ? (cut.suggested ? "Suggéré par Claude, à valider" : "Retiré par Claude, validé") : cut.by === "manuel" ? "Retiré à la main" : "Blanc détecté automatiquement";
  const auto = cut.adjust.start === 0 && cut.adjust.end === 0 && !cut.adjust.air && cut.adjust.fade === undefined;

  const nudges = (field: "start" | "end", label: string) => (
    <div className="flex flex-col gap-1.5">
      <span className="text-muted">
        {label} <span className="text-ink tabular-nums">{fmtMs(cut.adjust[field])}</span>
      </span>
      <div className="flex gap-1">
        {([
          [-FRAME, "−1 im.", "une image plus tôt"],
          [-10, "−10", "10 ms plus tôt"],
          [10, "+10", "10 ms plus tard"],
          [FRAME, "+1 im.", "une image plus tard"],
        ] as const).map(([d, txt, aria]) => (
          <button key={txt} className="btn flex-1 justify-center px-1 text-xs tabular-nums" aria-label={`${label}, ${aria}`} onClick={() => onAdjust(field, cut.adjust[field] + d)}>
            {txt}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <>
      <Section title={cut.kind === "pause" ? "Blanc" : "Passage retiré"} aside={<span className={cut.suggested ? "badge badge-info" : "badge"}>{kindLabel(cut.kind)}{cut.suggested ? " · suggestion" : ""}</span>}>
        <span className="text-xs text-muted">{origin}</span>
        {cut.reason && <p className="m-0 leading-[1.45]">{cut.reason}</p>}
        {withText && cut.text && <p className="m-0 text-muted line-through">{cut.text}</p>}
        <div className="flex flex-wrap gap-2">
          {cut.suggested && (
            <button className="btn" onClick={accept}>
              Accepter
            </button>
          )}
          <button className="btn btn-danger" onClick={toggle}>
            {cut.kind === "pause" ? (cut.active ? "Garder ce blanc" : "Retirer ce blanc") : "Remettre tout le passage"}
          </button>
        </div>
      </Section>

      {cut.active && (
        <Section title="Bords du passage retiré" aside={<span className="tabular-nums text-muted">{secs(Math.max(0, cut.end - cut.start))} retirées</span>}>
          {nudges("start", "Fin de A")}
          {nudges("end", "Début de B")}
          <span className="text-xs text-muted">Ou glisse les poignées sous le texte.</span>
        </Section>
      )}

      {cut.active && (
        <Section title="Raccord">
          {cut.kind === "pause" && (
            <>
              <span className="text-muted">Air gardé</span>
              <div className="segs" role="group" aria-label="Air gardé">
                {([
                  [undefined, "Auto"],
                  ["serre", "0,12"],
                  ["virgule", "0,20"],
                  ["phrase", "0,30"],
                ] as const).map(([v, txt]) => (
                  <button key={txt} className="seg" aria-pressed={cut.adjust.air === v} onClick={() => setAdjust({ air: v })}>
                    {txt}
                  </button>
                ))}
              </div>
            </>
          )}
          <span className="text-muted">Fondu du son</span>
          <div className="segs" role="group" aria-label="Fondu du son">
            {([
              [undefined, "Auto"],
              [25, "25 ms"],
              [50, "50"],
              [100, "100"],
            ] as const).map(([v, txt]) => (
              <button key={txt} className="seg" aria-pressed={cut.adjust.fade === v} onClick={() => setAdjust({ fade: v })}>
                {txt}
              </button>
            ))}
          </div>
          <span className="text-xs text-muted">Auto : d'après la ponctuation et l'intonation. Un choix ici ne vaut que pour ce raccord.</span>
          {!auto && (
            <button className="btn self-start text-xs" onClick={() => update((p) => (delete p.adjust[cut.key], p))}>
              Revenir au réglage automatique
            </button>
          )}
        </Section>
      )}
    </>
  );
}
