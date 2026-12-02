import type { Project } from "./project";

export const FPS = 30;

export function outputSize(p: Project): { width: number; height: number } {
  return p.profile === "short" ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 };
}

/** Style des sous-titres animés (composition Remotion). Tailles en proportion de la largeur de sortie. */
export const captionStyle = {
  font: "Montserrat",
  weight: 900,
  sizeRatio: 0.095,
  color: "#FFFFFF",
  /** Fond du mot en cours. */
  activeBg: "#FFE600",
  activeColor: "#111111",
  /** Mots-clés choisis par Claude. */
  emphasisColor: "#3DF58A",
  emphasisScale: 1.18,
  strokeRatio: 0.012,
  /** Bas du bloc de sous-titres, en proportion de la hauteur (au-dessus de l'interface Instagram). */
  bottomRatio: 0.27,
  /** Zoom lent continu sur chaque plan (1 = aucun). */
  drift: 1.035,
};
