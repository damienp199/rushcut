import { describe, expect, it } from "vitest";
import { bilan, boundCorrections, montageCorrections, reference, soundClass } from "./learning";
import { parseProject } from "./project";

const project = (frontieres?: number) =>
  parseProject({
    version: 2,
    source: "/x.mp4",
    duration: 10,
    width: 720,
    height: 1280,
    hook: "Le flow",
    frontieres,
    words: [
      { text: " Bonjour", start: 0, end: 0.5, endOffset: 40 },
      { text: " euh", start: 0.6, end: 0.8, cut: true, cutType: "tic", cutReason: "hésitation" },
      { text: " vraiment", start: 0.9, end: 1.4, cut: true, cutType: "répétition", cutReason: "redit" },
      { text: " super", start: 1.5, end: 2 },
      { text: " passe.", start: 2.1, end: 2.6, startOffset: -30 },
    ],
    silences: [],
  });

describe("apprentissage des corrections", () => {
  it("relève les frontières réglées à la main", () => {
    expect(boundCorrections(project())).toEqual([
      { edge: "end", cls: "autre", ms: 40 },
      { edge: "start", cls: "occlusive", ms: -30 },
    ]);
  });

  it("compare le montage à la photo de la passe Claude : remis, retiré en plus, sous-titres, accroche", () => {
    const p = project();
    const ref = reference(p, "1.abc");
    p.words[2]!.cut = false; // remis
    p.words[3]!.cut = true; // retiré en plus
    p.words[0]!.breakAfter = true;
    p.hook = "Entrer dans le flow";
    const c = montageCorrections(p, ref)!;
    expect(c.cuts).toEqual({ tic: { kept: 1, restored: 0 }, répétition: { kept: 0, restored: 1 } });
    expect(c.missed).toEqual({ count: 1, seconds: 0.5 });
    expect(c.captions.breaksAdded).toBe(1);
    expect(c.hookChanged).toBe(true);
    expect(c.examples).toContain("remis · répétition (« redit ») : …Bonjour [[vraiment]] passe.…");
  });

  it("retrouve les mots de la photo par le temps quand le texte a été corrigé", () => {
    const p = project();
    const ref = reference(p, "1.abc");
    // « super passe. » corrigé en un seul mot : même place dans la vidéo brute.
    p.words.splice(3, 2, { ...p.words[3]!, text: " superpasse.", end: 2.6, cut: true });
    expect(montageCorrections(p, ref)!.missed.count).toBe(1);
  });

  it("ignore une photo d'avant les versions", () => {
    const p = project();
    const { montage: _, ...old } = reference(p, "1.abc");
    expect(montageCorrections(p, old)).toBeNull();
  });

  it("bilan : version actuelle et précédente, les autres ignorées", () => {
    const at = (montage: string, date: string) => ({ ...reference(project(), montage), at: date });
    const restored = () => {
      const p = project(1);
      p.words[2]!.cut = false;
      return p;
    };
    const out = bilan(
      [
        { project: project(2), reference: at("2.new", "2026-03-01") },
        { project: restored(), reference: at("1.old", "2026-02-01") },
        { project: project(), reference: at("0.vieux", "2026-01-01") },
      ],
      { montage: "2.new", frontieres: 2 },
      true,
    );
    expect(out).toContain("Montage 2.new (actuel) : 1 vidéo");
    expect(out).toContain("Montage 1.old (précédent) : 1 vidéo\n  coupes de Claude : 2, remises 1 (50 %)");
    expect(out).not.toContain("0.vieux");
    expect(out).toContain("Frontières v2 (actuelles) : 1 vidéo");
    expect(out).toContain("Frontières v1 (précédentes) : 1 vidéo");
    expect(out).toContain("Corrections du montage 2.new :\n(aucune)");
  });

  it("classe le son de bord", () => {
    expect(soundClass("passe.", "start")).toBe("occlusive");
    expect(soundClass("vraiment", "end")).toBe("voyelle"); // « -ment » : voyelle nasale
    expect(soundClass("tous", "end")).toBe("voyelle");
    expect(soundClass("chose", "start")).toBe("sifflante");
  });
});
