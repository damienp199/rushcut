import { describe, expect, it } from "vitest";
import { autoBounds, closeSilence, cursorRange, cutSilence, keptBounds, moveFrontier } from "./bounds";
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

  it("une frontière peut entrer dans un mot retiré (on en récupère une partie)", () => {
    const p = project();
    p.words[2]!.cut = true; // « automatiser. » retiré
    p.words[1]!.endOffset = 300; // « pouvoir » prolongé dans le passage retiré
    expect(keptBounds(p)[1]!.end).toBeGreaterThan(1.7);
    expect(cursorRange(p, 1, "end").hi).toBeCloseTo(keptBounds(p)[3]!.start);
  });

  it("décaler le début d'un mot crée un blanc retiré", () => {
    const p = project();
    p.words[2]!.startOffset = 400;
    expect(keptBounds(p)[2]!.start).toBeCloseTo(2.05);
  });
});

describe("frontière partagée", () => {
  it("deux mots qui se touchent bougent ensemble, jusqu'à la poignée suivante", () => {
    const p = project();
    // « pouvoir » et « automatiser. » se touchent (pause naturelle gardée entière) à 1,65 s.
    moveFrontier(p, 2, "start", 1.4);
    let b = keptBounds(p);
    expect(b[2]!.start).toBeCloseTo(1.4);
    expect(b[1]!.end).toBeCloseTo(1.4);
    moveFrontier(p, 2, "start", 0.5); // au-delà du début de « pouvoir » : arrêté juste après lui
    b = keptBounds(p);
    expect(b[2]!.start).toBeCloseTo(b[1]!.start + 0.04);
  });
});

describe("silences coupés", () => {
  it("coupe un silence à une frontière partagée, puis le referme", () => {
    const p = project();
    // « pouvoir » | « automatiser. » se touchent à 1,65 s.
    expect(cutSilence(p, 2, "start")).toBe(true);
    let b = keptBounds(p);
    expect(b[1]!.end).toBeCloseTo(1.6);
    expect(b[2]!.start).toBeCloseTo(1.7);
    expect(cutSilence(p, 2, "start")).toBe(false); // déjà coupé
    expect(closeSilence(p, 2, "start")).toBe(true);
    b = keptBounds(p);
    expect(b[1]!.end).toBeCloseTo(b[2]!.start);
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
    expect(p.words.map((w) => [w.startOffset, w.endOffset, w.hold])).toEqual([
      [100, 0, "claude"],
      [0, -70, undefined],
      [0, 0, undefined],
      [30, 0, undefined],
    ]);
  });
});
