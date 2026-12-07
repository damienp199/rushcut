import { describe, expect, it } from "vitest";
import { avisText, durationAfter, pending, retirer, toAvis } from "./avis";
import { applyOps } from "./operations";
import { parseProject } from "./project";
import { outputDuration, segments } from "./timeline";

// Dix mots d'une seconde, sans blanc.
const project = () =>
  parseProject({
    version: 2,
    source: "/x.mp4",
    duration: 10,
    width: 720,
    height: 1280,
    words: Array.from({ length: 10 }, (_, i) => ({ text: ` m${i}`, start: i, end: i + 0.9 })),
    silences: [],
  });

describe("avis de Claude", () => {
  it("les propositions passent en temps de la vidéo brute ; plages invalides ignorées ; sans idée, pas d'avis", () => {
    const p = project();
    const avis = toAvis(p, { idee: " Agir avant d'être prêt ", propositions: [{ de: 2, a: 4, raison: "parle de son matériel" }, { de: 8, a: 12 }, { de: 5, a: 3 }] });
    expect(avis).toEqual({ idee: "Agir avant d'être prêt", propositions: [{ start: 2, end: 4.9, type: "digression", raison: "parle de son matériel" }] });
    expect(toAvis(p, { idee: "", propositions: [{ de: 1, a: 2 }] })).toBeNull();
  });

  it("une proposition appliquée sort de la liste ; annulée, elle revient", () => {
    const p = project();
    const avis = toAvis(p, { idee: "x", propositions: [{ de: 2, a: 4 }, { de: 7, a: 7 }] });
    const list = pending(p, avis);
    expect(list.map((l) => l.range)).toEqual([[2, 4], [7, 7]]);
    applyOps(p, retirer(list.slice(0, 1)));
    expect(pending(p, avis).map((l) => l.range)).toEqual([[7, 7]]);
    applyOps(p, [{ op: "remettre", de: 2, a: 4 }]);
    expect(pending(p, avis)).toHaveLength(2);
  });

  it("une correction de texte qui renumérote les mots ne décale pas la proposition", () => {
    const p = project();
    const avis = toAvis(p, { idee: "x", propositions: [{ de: 5, a: 6 }] });
    applyOps(p, [{ op: "corriger", de: 1, a: 1, texte: "deux mots" }]);
    expect(p.words[6]!.text.trim()).toBe("m5");
    expect(pending(p, avis)[0]!.range).toEqual([6, 7]);
  });

  it("durée après application, sans toucher au projet", () => {
    const p = project();
    const ops = retirer(pending(p, toAvis(p, { idee: "x", propositions: [{ de: 2, a: 4 }] })));
    const before = outputDuration(segments(p));
    expect(durationAfter(p, ops)).toBeLessThan(before - 2);
    expect(outputDuration(segments(p))).toBe(before);
  });

  it("Claude relit l'avis en cours avec les numéros de mots d'aujourd'hui", () => {
    const p = project();
    const avis = toAvis(p, { idee: "Agir", propositions: [{ de: 2, a: 3, type: "exemple", raison: "redit le premier" }] });
    expect(avisText(p, avis)).toContain("mots 2 à 3 (exemple) : redit le premier");
    expect(avisText(p, null)).toBe("");
  });
});
