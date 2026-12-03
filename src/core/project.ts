import { z } from "zod";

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
  /** Coupe de Claude validée par l'utilisateur : gardée telle quelle quand Claude repasse. */
  accepted: z.boolean().default(false),
});
export type Word = z.infer<typeof Word>;

/** Un silence détecté dans l'audio source. */
export const Silence = z.object({
  start: z.number(),
  end: z.number(),
  /** false = on garde ce blanc (ne pas le couper). */
  cut: z.boolean().default(true),
  /** Blanc gardé par Claude (pour le rythme) : remis à zéro quand Claude repasse. */
  keptByClaude: z.boolean().optional(),
  /** Écart de hauteur de voix (demi-tons) entre la fin de la parole avant ce blanc et sa reprise après. */
  pitchJump: z.number().optional(),
});
export type Silence = z.infer<typeof Silence>;

/** Réglage manuel d'une coupe (éditeur de raccord). Clé : « s<blanc> » ou « w<premier mot> » (core/cutlist.ts). */
export const Adjust = z.object({
  /** Décalage du début de la coupe (fin du plan A), en ms ; positif = plus tard. */
  start: z.number().default(0),
  /** Décalage de la fin de la coupe (début du plan B), en ms ; positif = plus tard. */
  end: z.number().default(0),
  /** Air gardé imposé (blancs seulement) ; absent = automatique (ponctuation, intonation). */
  air: z.enum(["serre", "virgule", "phrase"]).optional(),
  /** Fondu du son imposé (ms) ; absent = automatique. */
  fade: z.number().optional(),
});
export type Adjust = z.infer<typeof Adjust>;

export const Profile = z.enum(["short", "long"]);
export type Profile = z.infer<typeof Profile>;

export const LOOKS = ["naturel", "cinema", "chaud", "froid", "film", "sombre"] as const;
export const Look = z.enum(LOOKS);
export type Look = z.infer<typeof Look>;

export const Settings = z.object({
  /**
   * Respiration gardée de chaque côté d'un blanc coupé (s). Couper les blancs jusqu'à zéro hache la parole ;
   * 0,06 s de chaque côté (0,12 s d'air) garde un rythme naturel. Les bords sont déjà sur le point le plus calme.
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
  version: z.literal(1),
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
  /** Réglages manuels des coupes, par clé de coupe. */
  adjust: z.record(z.string(), Adjust).default({}),
  silences: z.array(Silence),
});
export type Project = z.infer<typeof Project>;

export function parseProject(json: unknown): Project {
  return Project.parse(json);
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
