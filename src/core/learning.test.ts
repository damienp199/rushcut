import { describe, expect, it } from "vitest";
import { corrections, reference, soundClass, summary } from "./learning";
import { parseProject } from "./project";

const project = () =>
  parseProject({
    version: 2,
    source: "/x.mp4",
    duration: 10,
    width: 720,
    height: 1280,
    words: [
      { text: " Bonjour", start: 0, end: 0.5, endOffset: 40 },
      { text: " euh", start: 0.6, end: 0.8, cut: true, cutType: "tic", cutReason: "hésitation" },
      { text: " vraiment", start: 0.9, end: 1.4, cutType: "répétition", cutReason: "redit" },
      { text: " super", start: 1.5, end: 2, cut: true },
      { text: " passe.", start: 2.1, end: 2.6, startOffset: -30 },
    ],
    silences: [],
  });

describe("apprentissage des corrections", () => {
  it("relève frontières réglées, coupes de Claude gardées ou remises et coupes manuelles", () => {
    const c = corrections(project());
    expect(c.bounds).toEqual([
      { edge: "end", cls: "autre", ms: 40 },
      { edge: "start", cls: "occlusive", ms: -30 },
    ]);
    expect(c.claudeCuts).toEqual({ tic: { kept: 1, restored: 0 }, répétition: { kept: 0, restored: 1 } });
    expect(c.manual).toEqual({ count: 1, seconds: 0.5 });
    expect(summary([c])).toContain("répétition : 0 gardées, 1 remises (100 %)");
  });

  it("compare sous-titres et mots clés à la photo de la passe Claude", () => {
    const p = project();
    const ref = reference(p);
    p.words[0]!.breakAfter = true;
    p.words[4]!.emphasis = true;
    expect(corrections(p, ref).captions).toEqual({ breaksAdded: 1, breaksRemoved: 0, emphasisAdded: 1, emphasisRemoved: 0 });
  });

  it("classe le son de bord", () => {
    expect(soundClass("passe.", "start")).toBe("occlusive");
    expect(soundClass("vraiment", "end")).toBe("voyelle"); // « -ment » : voyelle nasale
    expect(soundClass("tous", "end")).toBe("voyelle");
    expect(soundClass("chose", "start")).toBe("sifflante");
  });
});
