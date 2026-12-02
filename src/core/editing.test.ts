import { describe, expect, it } from "vitest";
import { applyEdit, cutGroups, cutSummary } from "./editing";
import { parseProject } from "./project";

const project = () =>
  parseProject({
    version: 1,
    source: "/x.mp4",
    duration: 10,
    width: 720,
    height: 1280,
    words: Array.from({ length: 10 }, (_, i) => ({ text: ` m${i}`, start: i, end: i + 0.9 })),
    silences: [{ start: 3.9, end: 4 }],
  });

describe("passe de montage Claude", () => {
  it("applique les coupes avec type et raison, et les résume", () => {
    const p = project();
    applyEdit(p, { cuts: [{ from: 2, to: 4, type: "répétition", reason: "redit m0" }, { from: 7, to: 7, type: "tic", reason: "euh" }] });
    expect(p.words.filter((w) => w.cut).length).toBe(4);
    expect(cutGroups(p).map((g) => [g.type, g.family, g.first])).toEqual([
      ["répétition", "fond", 2],
      ["tic", "forme", 7],
    ]);
    expect(cutSummary(p)).toBe("−4 s : 1 répétition, 1 tic");
  });

  it("une nouvelle passe remplace les coupes de Claude mais garde les coupes manuelles", () => {
    const p = project();
    p.words[9]!.cut = true; // coupe manuelle
    applyEdit(p, { cuts: [{ from: 2, to: 3, type: "digression", reason: "" }], keepPauses: ["P0"] });
    expect(p.silences[0]!.cut).toBe(false);
    applyEdit(p, { cuts: [] });
    expect(p.words.map((w) => w.cut)).toEqual([false, false, false, false, false, false, false, false, false, true]);
    expect(p.silences[0]!.cut).toBe(true);
  });

  it("accepte l'ancien format [début, fin] et ignore les plages invalides", () => {
    const p = project();
    applyEdit(p, { cuts: [[1, 1], [5, 2], [8, 99]] });
    expect(p.words.filter((w) => w.cut).length).toBe(1);
  });
});
