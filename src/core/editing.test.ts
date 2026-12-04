import { describe, expect, it } from "vitest";
import { applyEdit, canMerge, correctText, cutGroups, cutSummary, mergeWords } from "./editing";
import { parseProject } from "./project";

const project = () =>
  parseProject({
    version: 2,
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
    p.words[0]!.end = 0.5; // blanc de 0,5 s après m0
    applyEdit(p, { cuts: [{ from: 2, to: 3, type: "digression", reason: "" }], keepPauses: ["P0", "P5"] });
    expect(p.words[0]!.hold).toBe("claude");
    expect(p.words[5]!.hold).toBeUndefined(); // 0,1 s : pause naturelle, rien à garder
    applyEdit(p, { cuts: [] });
    expect(p.words.map((w) => w.cut)).toEqual([false, false, false, false, false, false, false, false, false, true]);
    expect(p.words[0]!.hold).toBeUndefined();
  });

  it("accepte l'ancien format [début, fin] et ignore les plages invalides", () => {
    const p = project();
    applyEdit(p, { cuts: [[1, 1], [5, 2], [8, 99]] });
    expect(p.words.filter((w) => w.cut).length).toBe(1);
  });
});

describe("correction du texte", () => {
  const proj = () =>
    parseProject({
      version: 2,
      source: "/x.mp4",
      duration: 10,
      width: 720,
      height: 1280,
      words: [
        { text: " il", start: 0, end: 1 },
        { text: " flot", start: 1, end: 2 },
        { text: " vient", start: 2, end: 3, endOffset: 50 },
        { text: " vite", start: 3, end: 4, cut: true },
      ],
      silences: [],
    });

  it("remplace mot pour mot sans changer les temps", () => {
    const p = proj();
    correctText(p, 1, 1, "flow");
    expect(p.words.map((w) => w.text)).toEqual([" il", " flow", " vient", " vite"]);
    expect([p.words[1]!.start, p.words[1]!.end]).toEqual([1, 2]);
  });

  it("redécoupe plusieurs mots sur la même durée et garde les frontières réglées", () => {
    const p = proj();
    correctText(p, 1, 2, "flow arrive ensuite");
    expect(p.words.map((w) => w.text.trim())).toEqual(["il", "flow", "arrive", "ensuite", "vite"]);
    expect(p.words[1]!.start).toBe(1);
    expect(p.words[3]!.end).toBe(3);
    expect(p.words[3]!.endOffset).toBe(50);
  });

  it("fusionne deux mots en un, sur toute leur durée", () => {
    const p = proj();
    mergeWords(p, 1, 2);
    expect(p.words.map((w) => w.text.trim())).toEqual(["il", "flotvient", "vite"]);
    expect([p.words[1]!.start, p.words[1]!.end, p.words[1]!.endOffset]).toEqual([1, 3, 50]);
  });

  it("ne fusionne que deux mots", () => {
    expect(canMerge(proj(), 0, 2)).toBe(false);
  });

  it("ne fusionne pas un mot gardé avec un mot retiré", () => {
    const p = proj();
    expect(canMerge(p, 2, 3)).toBe(false);
    mergeWords(p, 2, 3);
    expect(p.words).toHaveLength(4);
  });
});
