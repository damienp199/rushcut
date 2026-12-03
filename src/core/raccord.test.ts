import { describe, expect, it } from "vitest";
import { refineEdges, type Frames } from "./raccord";

/** Trames de 10 ms décrites par niveau (dB) et taux de passages à zéro. */
const frames = (levels: [number, number][]): Frames => ({
  db: Float32Array.from(levels.map((l) => l[0])),
  zcr: Float32Array.from(levels.map((l) => l[1])),
  frame: 0.01,
});
const silence = (n: number): [number, number][] => Array.from({ length: n }, () => [-60, 0.4]);
const voice = (n: number, db = -20): [number, number][] => Array.from({ length: n }, () => [db, 0.05]);

describe("raccord automatique", () => {
  it("prolonge la fin d'un mot sur une sifflante que l'alignement a coupée", () => {
    // Voix 0–0,3 s, « s » faible à fort taux de passages à zéro 0,3–0,36 s, puis silence.
    const f = frames([...voice(30), ...Array.from({ length: 6 }, (): [number, number] => [-52, 0.45]), ...silence(64)]);
    const words = [{ start: 0, end: 0.25 }, { start: 0.9, end: 1 }];
    refineEdges(words, f);
    expect(words[0]!.end).toBeCloseTo(0.36, 2);
  });

  it("s'arrête à une remontée : ne prend pas le bégaiement qui suit", () => {
    // Voix 0–0,2 s, creux court 0,2–0,22 s, nouvelle attaque forte 0,22 s (bégaiement).
    const f = frames([...voice(20, -25), ...voice(2, -40), ...voice(30, -15), ...silence(48)]);
    const words = [{ start: 0, end: 0.2 }, { start: 0.8, end: 1 }];
    refineEdges(words, f);
    expect(words[0]!.end).toBeLessThanOrEqual(0.23);
  });

  it("ne dépasse ni le mot voisin ni 200 ms", () => {
    const f = frames(voice(100));
    const words = [{ start: 0, end: 0.3 }, { start: 0.34, end: 0.6 }];
    refineEdges(words, f);
    expect(words[0]!.end).toBeLessThanOrEqual(0.32);
    expect(words[1]!.start).toBeGreaterThanOrEqual(0.32);
  });
});
