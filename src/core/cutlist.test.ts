import { describe, expect, it } from "vitest";
import { keepPause } from "./bounds";
import { cutList } from "./cutlist";
import { parseProject } from "./project";
import { removedIntervals, segments } from "./timeline";
import type { Project } from "./project";

const project = () =>
  parseProject({
    version: 2,
    source: "/x.mp4",
    duration: 10,
    width: 720,
    height: 1280,
    settings: { padding: 0.06, pauseSentence: 0.3, pauseComma: 0.2 },
    words: [
      { text: " un", start: 0, end: 1 },
      { text: " euh", start: 1.2, end: 1.4, cut: true, cutType: "tic", cutReason: "hésitation" },
      { text: " en", start: 1.5, end: 1.6, cut: true, cutType: "tic", cutReason: "hésitation" },
      { text: " deux", start: 1.8, end: 2.5 },
      { text: " trois.", start: 4, end: 5 },
    ],
    silences: [{ start: 2.5, end: 4 }],
  });

describe("coupes-objets", () => {
  it("regroupe les mots retirés de même origine et liste les blancs entre mots gardés", () => {
    const cuts = cutList(project());
    expect(cuts.map((c) => [c.key, c.kind, c.text, c.by, c.left, c.right])).toEqual([
      ["w1", "tic", "euh en", "claude", 0, 3],
      ["g3", "pause", "", "auto", 3, 4],
      ["g4", "pause", "", "auto", 4, 5],
    ]);
    // Chaque mot gardé garde la moitié de l'air, prise dans son propre blanc.
    expect(cuts[0]!.start).toBeCloseTo(1.06);
    expect(cuts[0]!.end).toBeCloseTo(1.74);
    expect(cuts[1]!.start).toBeCloseTo(2.56);
    expect(cuts[1]!.end).toBeCloseTo(3.94);
  });

  it("suit les frontières réglées à la main", () => {
    const p = project();
    p.words[0]!.endOffset = -20;
    p.words[3]!.startOffset = 30;
    const [w] = cutList(p);
    expect(w!.start).toBeCloseTo(1.04);
    expect(w!.end).toBeCloseTo(1.77);
  });

  it("un blanc gardé reste listé mais n'est pas retiré", () => {
    const p = project();
    p.words[3]!.hold = "user";
    expect(cutList(p).find((c) => c.key === "g3")!.active).toBe(false);
    expect(removedIntervals(p)).toHaveLength(2);
  });

  it("des mots retirés en début de vidéo sont listés", () => {
    const p = project();
    p.words[0]!.cut = true;
    expect(cutList(p)[0]).toMatchObject({ key: "w0", kind: "manuel", left: -1, right: 3, start: 0 });
  });

  describe("tout passage retiré de la vidéo a son marqueur", () => {
    /** Trous de la vidéo montée (temps source) sans coupe active qui les recouvre. */
    const unmarked = (p: Project) => {
      const gaps: { start: number; end: number }[] = [];
      let c = 0;
      for (const s of segments(p)) {
        if (s.start - c > 0.001) gaps.push({ start: c, end: s.start });
        c = s.end;
      }
      if (p.duration - c > 0.001) gaps.push({ start: c, end: p.duration });
      const cuts = cutList(p).filter((x) => x.active);
      return gaps.filter((g) => !cuts.some((x) => x.start < g.end - 0.001 && x.end > g.start + 0.001));
    };

    it("un trou de quelques millisecondes entre deux mots qui se touchent", () => {
      const p = project();
      p.words[3]!.endOffset = -15;
      p.words[4]!.start = 2.5;
      expect(unmarked(p)).toEqual([]);
    });

    it("un blanc gardé mais raccourci à la main", () => {
      const p = project();
      p.words[3]!.hold = "user";
      p.words[3]!.endOffset = -200;
      expect(unmarked(p)).toEqual([]);
    });

    it("le blanc avant le premier mot et après le dernier", () => {
      const p = project();
      p.words[0]!.start = 0.8;
      expect(unmarked(p)).toEqual([]);
      expect(cutList(p)[0]).toMatchObject({ kind: "pause", left: -1, active: true, start: 0 });
      expect(cutList(p).at(-1)).toMatchObject({ kind: "pause", right: 5, active: true, end: 10 });
    });
  });

  it("garder un blanc rend tout le passage, extrémités comprises", () => {
    const p = project();
    p.words[0]!.start = 0.8;
    p.words[3]!.hold = "user";
    p.words[3]!.endOffset = -200;
    for (const c of cutList(p).filter((x) => x.kind === "pause" && x.active)) keepPause(p, c.left, c.right, true);
    expect(cutList(p).filter((x) => x.active).map((x) => x.key)).toEqual(["w1"]);
    expect(segments(p)[0]!.start).toBe(0);
    expect(segments(p).at(-1)!.end).toBe(10);
  });
});
