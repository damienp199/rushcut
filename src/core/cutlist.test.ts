import { describe, expect, it } from "vitest";
import { keepPauseAfter } from "./bounds";
import { cutList } from "./cutlist";
import { parseProject } from "./project";
import { removedIntervals } from "./timeline";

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

  it("remettre un blanc pousse la frontière : il n'est plus retiré", () => {
    const p = project();
    keepPauseAfter(p, 3);
    expect(cutList(p).find((c) => c.key === "g3")).toBeUndefined();
    expect(removedIntervals(p)).toHaveLength(2);
  });

  it("des mots retirés en début de vidéo sont listés", () => {
    const p = project();
    p.words[0]!.cut = true;
    expect(cutList(p)[0]).toMatchObject({ key: "w0", kind: "manuel", left: -1, right: 3, start: 0 });
  });
});
