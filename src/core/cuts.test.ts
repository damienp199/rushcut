import { describe, expect, it } from "vitest";
import { envelope, quietest, refineWordBoundaries, silencesFromSpeech, untranscribedGaps } from "./cuts";

/** Enveloppe de test : -20 dB partout, sauf des creux donnés (s → dB). */
const env = (seconds: number, dips: Record<number, number> = {}) => {
  const db = new Float32Array(seconds * 100).fill(-20);
  for (const [t, v] of Object.entries(dips)) db[Math.round(Number(t) * 100)] = v;
  return { db, frame: 0.01 };
};

describe("cuts", () => {
  it("coupe entre les passages de parole, ignore les blancs trop courts", () => {
    const s = silencesFromSpeech(
      [
        { start: 0.5, end: 2 },
        { start: 2.1, end: 3 },
        { start: 4, end: 5 },
      ],
      env(6),
      6,
    );
    expect(s).toHaveLength(3);
    expect(s[0]).toEqual({ start: 0, end: expect.any(Number) });
    expect(s[2]!.end).toBe(6);
  });

  it("recale chaque bord sur le point le plus calme", () => {
    const s = silencesFromSpeech(
      [
        { start: 0, end: 2 },
        { start: 3, end: 4 },
      ],
      env(4, { 2.07: -60, 2.95: -55 }),
      4,
    );
    expect(s[0]!.start).toBeCloseTo(2.075, 2);
    expect(s[0]!.end).toBeCloseTo(2.955, 2);
  });

  it("calcule une enveloppe en dB", () => {
    const loud = new Int16Array(1600).fill(16384);
    const e = envelope(loud, 16000);
    expect(e.db.length).toBe(10);
    expect(e.db[0]).toBeCloseTo(-6, 0);
    expect(quietest(e, 0, 0.1)).toBeGreaterThanOrEqual(0);
  });
});

describe("frontières de mots", () => {
  it("cale les mots sur les bords d'un blanc", () => {
    const words = [
      { start: 0, end: 1.2 },
      { start: 1.6, end: 2.5 },
    ];
    refineWordBoundaries(words, [{ start: 1.05, end: 1.5 }]);
    expect(words[0]!.end).toBe(1.05);
    expect(words[1]!.start).toBe(1.5);
  });
});

describe("trous de transcription", () => {
  it("trouve la parole non transcrite entre deux mots, hors blancs", () => {
    const words = [
      { start: 0, end: 1 },
      { start: 2, end: 3 },
      { start: 3.1, end: 4 },
      { start: 5, end: 6 },
    ];
    // 1→2 : trou de parole ; 3→3.1 trop court ; 4→5 : blanc 4→4.5 puis 0,5 s de parole
    expect(untranscribedGaps(words, [{ start: 4, end: 4.5 }])).toEqual([
      { start: 1, end: 2 },
      { start: 4.5, end: 5 },
    ]);
  });
});
