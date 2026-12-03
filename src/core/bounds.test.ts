import { describe, expect, it } from "vitest";
import { autoBounds, cursorRange, keptBounds } from "./bounds";
import { parseProject } from "./project";

const project = () =>
  parseProject({
    version: 2,
    source: "/x.mp4",
    duration: 10,
    width: 720,
    height: 1280,
    settings: { padding: 0.06, pauseSentence: 0.3, pauseComma: 0.2 },
    words: [
      { text: " de", start: 1, end: 1.2 },
      { text: " pouvoir", start: 1.25, end: 1.6 },
      { text: " automatiser.", start: 1.7, end: 2.8 },
      { text: " Des", start: 3.6, end: 3.9 },
    ],
    silences: [],
  });

describe("frontières des mots", () => {
  it("un blanc court reste entier, un blanc long est réduit à l'air de la ponctuation", () => {
    const b = autoBounds(project());
    // 0,1 s entre « pouvoir » et « automatiser » : pause naturelle, gardée entière.
    expect(b[1]!.end).toBeCloseTo(1.65);
    expect(b[2]!.start).toBeCloseTo(1.65);
    // 0,8 s après une fin de phrase : 0,3 s d'air, moitié de chaque côté.
    expect(b[2]!.end).toBeCloseTo(2.95);
    expect(b[3]!.start).toBeCloseTo(3.45);
  });

  it("une frontière réglée ne dépasse jamais celle du mot voisin", () => {
    const p = project();
    p.words[2]!.startOffset = -500;
    expect(keptBounds(p)[2]!.start).toBeCloseTo(1.65);
    expect(cursorRange(p, 2, "start")).toEqual({ lo: 1.65, hi: expect.closeTo(2.91, 5) });
  });

  it("décaler le début d'un mot crée un blanc retiré", () => {
    const p = project();
    p.words[2]!.startOffset = 400;
    expect(keptBounds(p)[2]!.start).toBeCloseTo(2.05);
  });
});

describe("migration du format v1", () => {
  it("convertit rognages, blancs gardés et réglages de bords en frontières", () => {
    const p = parseProject({
      version: 1,
      source: "/x.mp4",
      duration: 10,
      width: 720,
      height: 1280,
      words: [
        { text: " a", start: 0, end: 1, trimIn: 100 },
        { text: " b", start: 2, end: 3, trimOut: 50 },
        { text: " c", start: 3.1, end: 3.5, cut: true },
        { text: " d", start: 4, end: 5 },
      ],
      silences: [{ start: 1, end: 2, cut: false, keptByClaude: true }],
      adjust: { w2: { start: -20, end: 30 } },
    });
    expect(p.version).toBe(2);
    // Blanc gardé après « a » : sa fin est poussée jusqu'au début de « b ».
    expect(p.words.map((w) => [w.startOffset, w.endOffset])).toEqual([
      [100, 880],
      [0, -70],
      [0, 0],
      [30, 0],
    ]);
  });
});
