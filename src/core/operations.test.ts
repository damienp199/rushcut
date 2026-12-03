import { describe, expect, it } from "vitest";
import { applyOps, bricks } from "./operations";
import { parseProject } from "./project";

const project = () =>
  parseProject({
    version: 2,
    source: "/x.mp4",
    duration: 10,
    width: 720,
    height: 1280,
    words: [
      { text: " Le", start: 0, end: 0.3 },
      { text: " flot", start: 0.3, end: 0.8 },
      { text: " euh", start: 1.5, end: 1.8 },
      { text: " part.", start: 1.8, end: 2.2 },
    ],
    silences: [],
  });

describe("opérations du chat", () => {
  it("applique retirer, mot clé, fin de sous-titre et correction, et refuse l'invalide", () => {
    const p = project();
    const r = applyOps(p, [
      { op: "corriger", de: 1, a: 1, texte: "flow" },
      { op: "retirer", de: 2, a: 2, type: "tic", raison: "hésitation" },
      { op: "mot_cle", de: 1, a: 1, oui: true },
      { op: "fin_sous_titre", apres: 1, oui: true },
      { op: "retirer", de: 3, a: 9 },
    ]);
    expect(r.applied).toBe(4);
    expect(r.errors).toHaveLength(1);
    expect(p.words.map((w) => [w.text.trim(), w.cut, w.emphasis, w.breakAfter])).toEqual([
      ["Le", false, false, false],
      ["flow", false, true, true],
      ["euh", true, false, false],
      ["part.", false, false, false],
    ]);
  });

  it("montre les briques avec la sélection, les marques et les blancs", () => {
    const p = project();
    p.words[2]!.cut = true;
    p.words[2]!.cutType = "tic";
    expect(bricks(p, [0, 1])).toBe("⟦ 0:Le 1:flot ⟧ [blanc 0.7 s retiré] 2:~~euh~~(tic) 3:part.");
  });
});
