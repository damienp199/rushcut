// Génère les looks de Rushcut (LUT 3D .cube) dans luts/. Usage : pnpm tsx scripts/make-luts.ts
// Looks maison (pas de licence tierce), appliqués après l'étalonnage automatique.
import { mkdirSync, writeFileSync } from "node:fs";

type RGB = [number, number, number];

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const luma = ([r, g, b]: RGB) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const smooth = (x: number) => x * x * (3 - 2 * x);

interface Look {
  /** Contraste en S (0 = aucun). */
  contrast?: number;
  /** Saturation (1 = inchangée). */
  saturation?: number;
  /** Température : + chaud, − froid. */
  warmth?: number;
  /** Noirs relevés (effet « film délavé »). */
  lift?: number;
  /** Noirs écrasés. */
  crush?: number;
  /** Teinte ajoutée aux ombres et aux hautes lumières. */
  shadows?: RGB;
  highlights?: RGB;
  /** Verts poussés vers le jaune (feuillage « pellicule »). */
  warmGreens?: number;
}

const LOOKS: Record<string, Look> = {
  cinema: { contrast: 0.15, saturation: 1.0, shadows: [-0.02, 0.005, 0.035], highlights: [0.025, 0.008, -0.015] },
  chaud: { contrast: 0.15, saturation: 1.06, warmth: 0.045, lift: 0.025, highlights: [0.03, 0.02, -0.01] },
  froid: { contrast: 0.25, saturation: 0.9, warmth: -0.04, shadows: [-0.01, 0.0, 0.04] },
  film: { contrast: 0.35, saturation: 0.85, lift: 0.06, shadows: [-0.01, 0.025, 0.02], highlights: [0.04, 0.02, -0.02], warmGreens: 0.4 },
  sombre: { contrast: 0.4, saturation: 0.7, crush: 0.03, shadows: [-0.02, 0.025, 0.03] },
};

function apply(look: Look, c: RGB): RGB {
  let [r, g, b] = c;
  if (look.warmGreens && g > r && g > b) {
    const k = look.warmGreens * (g - Math.max(r, b));
    r += k * 0.6;
    b -= k * 0.3;
  }
  if (look.warmth) {
    r *= 1 + look.warmth;
    b *= 1 - look.warmth;
  }
  const crush = look.crush ?? 0;
  [r, g, b] = [r, g, b].map((x) => clamp((x - crush) / (1 - crush))) as RGB;
  const k = look.contrast ?? 0;
  [r, g, b] = [r, g, b].map((x) => x + (smooth(clamp(x)) - x) * k) as RGB;
  const l = luma([r, g, b]);
  const s = look.saturation ?? 1;
  [r, g, b] = [r, g, b].map((x) => l + (x - l) * s) as RGB;
  const sh = look.shadows ?? [0, 0, 0];
  const hi = look.highlights ?? [0, 0, 0];
  const ws = (1 - l) ** 2;
  const wh = l ** 2;
  r += sh[0] * ws + hi[0] * wh;
  g += sh[1] * ws + hi[1] * wh;
  b += sh[2] * ws + hi[2] * wh;
  const lift = look.lift ?? 0;
  return [r, g, b].map((x) => clamp(lift + clamp(x) * (1 - lift))) as RGB;
}

const SIZE = 25;
mkdirSync("luts", { recursive: true });
for (const [name, look] of Object.entries(LOOKS)) {
  const lines = [`TITLE "Rushcut ${name}"`, `LUT_3D_SIZE ${SIZE}`];
  for (let bi = 0; bi < SIZE; bi++)
    for (let gi = 0; gi < SIZE; gi++)
      for (let ri = 0; ri < SIZE; ri++) {
        const out = apply(look, [ri / (SIZE - 1), gi / (SIZE - 1), bi / (SIZE - 1)]);
        lines.push(out.map((x) => x.toFixed(5)).join(" "));
      }
  writeFileSync(`luts/${name}.cube`, lines.join("\n") + "\n");
  console.log(`luts/${name}.cube`);
}
