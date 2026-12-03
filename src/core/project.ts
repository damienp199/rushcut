import { z } from "zod";
import { keepPauseAfter } from "./bounds";

/** Un mot transcrit. Les temps sont en secondes dans la vidéo source. */
export const Word = z.object({
  text: z.string(),
  start: z.number(),
  end: z.number(),
  /** true = le mot est retiré du montage (et de ses sous-titres). */
  cut: z.boolean().default(false),
  /** true = le sous-titre se termine après ce mot (groupes de sens, posés par Claude). */
  breakAfter: z.boolean().default(false),
  /** true = mot-clé mis en avant dans les sous-titres (couleur, taille), choisi par Claude. */
  emphasis: z.boolean().default(false),
  /** Coupe décidée par Claude : type (voir CUT_TYPES) et raison lisible. Absent = coupe manuelle ou aucune. */
  cutType: z.string().optional(),
  /**
   * Passage récupéré dans un trou de la transcription (Whisper saute faux départs et bredouillements).
   * text vide = parole inintelligible (bredouillement, souffle), affichée « ≈ » et jamais sous-titrée.
   */
  recovered: z.boolean().default(false),
  cutReason: z.string().optional(),
  /**
   * Frontières réglées à la main (ms), par rapport aux frontières automatiques (core/bounds.ts) ; positif = plus tard.
   * Tout ce qui est hors des frontières des mots gardés est retiré (son et image).
   */
  startOffset: z.number().default(0),
  endOffset: z.number().default(0),
});
export type Word = z.infer<typeof Word>;

/**
 * Un blanc détecté dans l'audio source (Silero). Mesure seulement : il ne décide pas des coupes (frontières des
 * mots, core/bounds.ts) ; il sert à l'intonation des raccords, au choix des fondus et à la nappe d'ambiance.
 */
export const Silence = z.object({
  start: z.number(),
  end: z.number(),
  /** Écart de hauteur de voix (demi-tons) entre la fin de la parole avant ce blanc et sa reprise après. */
  pitchJump: z.number().optional(),
});
export type Silence = z.infer<typeof Silence>;

export const Profile = z.enum(["short", "long"]);
export type Profile = z.infer<typeof Profile>;

export const LOOKS = ["naturel", "cinema", "chaud", "froid", "film", "sombre"] as const;
export const Look = z.enum(LOOKS);
export type Look = z.infer<typeof Look>;

export const Settings = z.object({
  /**
   * Air gardé de chaque côté d'un blanc retiré en pleine phrase (s) : coller les mots à zéro hache la parole ;
   * 0,06 s de chaque côté (0,12 s d'air) garde un rythme naturel. Placé dans les frontières des mots (core/bounds.ts).
   */
  padding: z.number().default(0.06),
  /** Air gardé quand un blanc coupé suit une fin de phrase (s) : l'intonation se « remet à zéro ». */
  pauseSentence: z.number().default(0.3),
  /** Air gardé après une virgule ou une pause logique (s). */
  pauseComma: z.number().default(0.2),
  /** Zoom alterné à chaque coupe (masque les jump cuts). */
  zoom: z.boolean().default(true),
  zoomScale: z.number().default(1.12),
  /** Sous-titres incrustés. */
  captions: z.boolean().default(true),
  /** Nombre max de mots affichés ensemble quand aucune coupure de sens (breakAfter) n'est posée. */
  wordsPerCaption: z.number().int().min(1).default(3),
  /** Normalisation du volume (LUFS). */
  loudness: z.number().default(-14),
  /**
   * Ce que Claude a le droit de couper : fidele = la forme (faux départs, tics) ; equilibre = + répétitions,
   * reformulations, transitions creuses ; serre = + digressions, exemples redondants, tout ce qui n'ajoute rien.
   */
  density: z.enum(["fidele", "equilibre", "serre"]).default("equilibre"),
  /** Durée cible en secondes (0 = aucune) : Claude coupe par ordre d'importance jusqu'à l'approcher. */
  targetDuration: z.number().default(0),
  /** Look couleur (luts/<look>.cube), appliqué après l'étalonnage automatique. */
  look: Look.default("cinema"),
});
export type Settings = z.infer<typeof Settings>;

export const Project = z.object({
  version: z.literal(2),
  /** Chemin absolu de la vidéo brute. */
  source: z.string(),
  profile: Profile.default("short"),
  duration: z.number(),
  width: z.number(),
  height: z.number(),
  /** Texte d'accroche affiché en haut pendant les premières secondes. Vide = aucun. */
  hook: z.string().default(""),
  hookDuration: z.number().default(3),
  settings: Settings.default(Settings.parse({})),
  /** Version améliorée de la source (image + son), utilisée par l'aperçu et le rendu ; et le look qu'elle porte. */
  enhanced: z.object({ file: z.string(), look: Look, version: z.number().default(1) }).optional(),
  words: z.array(Word),
  silences: z.array(Silence),
});
export type Project = z.infer<typeof Project>;

export function parseProject(json: unknown): Project {
  const raw = migrate(json) as { words?: { hold?: unknown }[] };
  // Ancien marqueur « blanc gardé » : devient une frontière poussée jusqu'au mot suivant.
  const holds = (raw.words ?? []).flatMap((w, i) => (w?.hold ? [i] : []));
  const p = Project.parse(raw);
  for (const i of holds) keepPauseAfter(p, i);
  return p;
}

/** Blanc à partir duquel l'ancien format (v1) le coupait par défaut (s). */
const V1_MIN_CUT_SILENCE = 0.4;

/**
 * Version 1 → 2. En v1, des blancs détectés étaient coupés ou gardés, et des réglages (« adjust ») décalaient
 * les bords des coupes ; en v2, seules les frontières des mots comptent. Un blanc gardé devient « hold » sur le
 * mot qui le précède, un rognage ou un décalage de bord devient un décalage de frontière du mot voisin.
 */
function migrate(json: unknown): unknown {
  const p = json as Record<string, any>;
  if (!p || p.version !== 1) return json;
  const words: any[] = (p.words ?? []).map((w: any) => {
    const { trimIn = 0, trimOut = 0, ...rest } = w;
    return { ...rest, startOffset: trimIn, endOffset: trimOut ? -trimOut : 0 };
  });
  const before = (t: number) => {
    let k = -1;
    words.forEach((w, i) => {
      if (w.end <= t + 0.05) k = i;
    });
    return k;
  };
  const silences: any[] = p.silences ?? [];
  silences.forEach((s) => {
    if (s.cut !== false || s.end - s.start < V1_MIN_CUT_SILENCE) return;
    const k = before(s.start);
    if (words[k]) words[k].hold = s.keptByClaude ? "claude" : "user";
  });
  for (const [key, a] of Object.entries<any>(p.adjust ?? {})) {
    let left = -1;
    let right = -1;
    const m = key.match(/^([sw])(\d+)$/);
    if (!m) continue;
    if (m[1] === "w") {
      const i = Number(m[2]);
      let j = i;
      while (words[j + 1]?.cut) j++;
      left = i - 1;
      right = j + 1;
    } else {
      const s = silences[Number(m[2])];
      if (!s) continue;
      left = before(s.start);
      right = left + 1;
    }
    if (words[left] && a.start) words[left].endOffset += a.start;
    if (words[right] && a.end) words[right].startOffset += a.end;
  }
  const { adjust: _a, ...rest } = p;
  return {
    ...rest,
    version: 2,
    words,
    silences: silences.map(({ start, end, pitchJump }) => ({ start, end, ...(pitchJump !== undefined && { pitchJump }) })),
  };
}

/** Fichier que l'aperçu et le rendu lisent : la source améliorée si elle porte le look choisi, sinon la brute. */
export function playbackSource(p: Project): string {
  return isEnhanced(p) ? p.enhanced!.file : p.source;
}

/** Version de la chaîne d'amélioration : l'incrémenter fait regénérer les sources déjà traitées. */
export const ENHANCE_VERSION = 2;

export function isEnhanced(p: Project): boolean {
  return !!p.enhanced && p.enhanced.look === p.settings.look && p.enhanced.version === ENHANCE_VERSION;
}
