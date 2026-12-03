/** Portion de la vidéo brute affichée par le cadrage (secondes source). */
export interface View {
  from: number;
  to: number;
}

/** Plus petite portion affichable : en dessous, une barre de forme d'onde descend sous l'échantillon utile. */
export const MIN_SPAN = 0.25;

/** Ramène la vue dans la vidéo, avec une durée entre MIN_SPAN et la vidéo entière. */
export function clampView(v: View, duration: number): View {
  const span = Math.min(duration, Math.max(Math.min(MIN_SPAN, duration), v.to - v.from));
  const from = Math.min(Math.max(0, v.from), duration - span);
  return { from, to: from + span };
}

/** Zoom de facteur `factor` (< 1 : plus près) autour de `anchor`, qui garde sa place à l'écran. */
export function zoomView(v: View, factor: number, anchor: number, duration: number): View {
  const span = v.to - v.from;
  const next = Math.min(duration, Math.max(MIN_SPAN, span * factor));
  const rel = span > 0 ? (anchor - v.from) / span : 0.5;
  return clampView({ from: anchor - rel * next, to: anchor - rel * next + next }, duration);
}

export function panView(v: View, dt: number, duration: number): View {
  return clampView({ from: v.from + dt, to: v.to + dt }, duration);
}

/** Vue d'une zone éditée [a, b] avec de la marge autour (au moins 3 s affichées). */
export function fitView(a: number, b: number, duration: number): View {
  const pad = Math.max(0.6, (3 - (b - a)) / 2);
  return clampView({ from: a - pad, to: b + pad }, duration);
}

/** Pendant la lecture : quand la tête de lecture sort de la vue, la vue tourne la page. */
export function followView(v: View, t: number, duration: number): View {
  if (t >= v.from && t <= v.to) return v;
  const span = v.to - v.from;
  return clampView({ from: t - span * 0.1, to: t + span * 0.9 }, duration);
}
