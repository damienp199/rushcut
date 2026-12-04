import { describe, expect, it } from "vitest";
import { parseProject } from "./project";
import { captions, fromOutput, originalSegments, removedIntervals, segments, skipTarget, toOutput } from "./timeline";

const base = (over: Record<string, unknown> = {}) =>
  parseProject({
    version: 2,
    source: "/x.mp4",
    duration: 10,
    width: 720,
    height: 1280,
    settings: { padding: 0.08, pauseSentence: 0.16, pauseComma: 0.16 },
    words: [
      { text: " Bonjour", start: 0.5, end: 1 },
      { text: " à", start: 1, end: 1.2 },
      { text: " tous.", start: 1.2, end: 2 },
      { text: " euh", start: 4, end: 4.5 },
      { text: " Allons-y", start: 4.5, end: 5 },
    ],
    silences: [
      { start: 0, end: 0.5 },
      { start: 2, end: 4 },
      { start: 5, end: 10 },
    ],
    ...over,
  });

describe("timeline", () => {
  it("retire les blancs en gardant la marge", () => {
    expect(removedIntervals(base())).toEqual([
      { start: 0, end: 0.42 },
      { start: 2.08, end: 3.92 },
      { start: 5.08, end: 10 },
    ]);
  });

  it("place les segments bout à bout", () => {
    const segs = segments(base());
    expect(segs.map((s) => [s.start, s.end, Number(s.outStart.toFixed(2))])).toEqual([
      [0.42, 2.08, 0],
      [3.92, 5.08, 1.66],
    ]);
  });

  it("un mot coupé disparaît du montage et des sous-titres", () => {
    const p = base();
    p.words[3]!.cut = true;
    const segs = segments(p);
    expect(segs.map((s) => [s.start, s.end])).toEqual([
      [0.42, 2.08],
      [4.5, 5.08],
    ]);
    expect(captions(p, segs).flatMap((c) => c.words.map((w) => w.text))).not.toContain("euh");
  });

  it("un mot retiré : ses voisins gardent chacun la moitié de l'air, prise dans leur blanc", () => {
    const p = base();
    p.words[1]!.cut = true; // « à » 1–1,2, voisins « Bonjour » (fin 0,9) et « tous. » (début 1,3)
    p.words[0]!.end = 0.9;
    p.words[2]!.start = 1.3;
    expect(removedIntervals(p)[1]).toEqual({ start: expect.closeTo(0.98, 5), end: expect.closeTo(1.22, 5) });
  });

  it("une frontière réglée retire le début ou la fin d'un mot", () => {
    const p = base();
    p.words[0]!.startOffset = 200;
    p.words[2]!.endOffset = -300;
    const r = removedIntervals(p);
    expect(r[0]!.end).toBeCloseTo(0.62);
    expect(r[1]!.start).toBeCloseTo(1.78);
  });

  it("un blanc gardé n'est pas retiré", () => {
    const p = base();
    p.words[2]!.hold = "user";
    expect(segments(p)).toHaveLength(1);
  });

  it("saute les passages coupés et convertit les temps", () => {
    const segs = segments(base());
    expect(skipTarget(segs, 3, 10)).toBe(3.92);
    expect(skipTarget(segs, 1, 10)).toBeNull();
    expect(toOutput(segs, 4)).toBeCloseTo(1.74);
    expect(toOutput(segs, 3)).toBeCloseTo(1.66);
  });

  it("groupe les sous-titres et coupe sur la ponctuation", () => {
    const p = base();
    const caps = captions(p, segments(p));
    expect(caps.map((c) => c.words.map((w) => w.text).join(" "))).toEqual(["Bonjour à tous.", "euh Allons-y"]);
  });

  it("pas de rafale de zooms : un cadrage tient au moins 2,5 s, les petits morceaux suivent", () => {
    const words = Array.from({ length: 20 }, (_, i) => ({ text: ` m${i}`, start: i, end: i + 0.3 }));
    // Un blanc entre chaque mot → un segment par mot (~0,46 s), puis un long segment final.
    const silences = words.slice(0, 19).map((w, i) => ({ start: w.end, end: i + 1 }));
    const p = parseProject({ version: 2, source: "/x.mp4", duration: 25, width: 720, height: 1280, words, silences });
    const segs = segments(p);
    const changes = segs.filter((s, i) => i > 0 && s.zoomed !== segs[i - 1]!.zoomed);
    expect(changes.length).toBeLessThanOrEqual(1);
    expect(changes.every((s) => s.end - s.start >= 0.8)).toBe(true);
  });

  it("un morceau court sans parole est retiré", () => {
    const p = base({ silences: [{ start: 2, end: 2.5 }, { start: 2.9, end: 4 }] });
    expect(segments(p).some((s) => s.start > 2.4 && s.end < 3)).toBe(false);
  });

  it("les coupures de sens priment sur la règle des N mots", () => {
    const p = base();
    p.words[0]!.breakAfter = true;
    p.words[4]!.breakAfter = true;
    const caps = captions(p, segments(p));
    expect(caps.map((c) => c.words.map((w) => w.text).join(" "))).toEqual(["Bonjour", "à tous. euh Allons-y"]);
  });
});

describe("originalSegments", () => {
  it("couvre toute la source : temps de sortie = temps source", () => {
    const p = base();
    p.words[3]!.cut = true;
    const segs = originalSegments(p);
    expect(toOutput(segs, 4.2)).toBeCloseTo(4.2);
    expect(fromOutput(segs, 7)).toBeCloseTo(7);
  });
});
