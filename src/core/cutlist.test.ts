import { describe, expect, it } from "vitest";
import { cutIntervals, cutList } from "./cutlist";
import { parseProject } from "./project";
import { removedIntervals } from "./timeline";

const project = () =>
  parseProject({
    version: 1,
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
  it("regroupe les mots coupés de même origine et liste les blancs", () => {
    const cuts = cutList(project());
    expect(cuts.map((c) => [c.key, c.kind, c.text, c.suggested])).toEqual([
      ["w1", "tic", "euh en", true],
      ["s0", "pause", "", false],
    ]);
    // La coupe de mots emporte la moitié de l'espace avec ses voisins.
    expect(cuts[0]!.start).toBeCloseTo(1.1);
    expect(cuts[0]!.end).toBeCloseTo(1.7);
  });

  it("applique les réglages manuels : décalages et air imposé", () => {
    const p = project();
    p.adjust["w1"] = { start: -20, end: 30 };
    p.adjust["s0"] = { start: 0, end: 0, air: "phrase", fade: 50 };
    const [w, s] = cutList(p);
    expect(w!.start).toBeCloseTo(1.08);
    expect(w!.end).toBeCloseTo(1.73);
    expect(s!.start).toBeCloseTo(2.65);
    expect(s!.end).toBeCloseTo(3.85);
    expect(cutIntervals(p)[1]!.fade).toBeCloseTo(0.05);
    expect(removedIntervals(p)).toHaveLength(2);
  });

  it("un blanc gardé reste listé mais n'est pas retiré", () => {
    const p = project();
    p.silences[0]!.cut = false;
    expect(cutList(p).find((c) => c.key === "s0")!.active).toBe(false);
    expect(removedIntervals(p)).toHaveLength(1);
  });
});
