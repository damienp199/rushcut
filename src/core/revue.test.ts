import { describe, expect, it } from "vitest";
import { parseProject } from "./project";
import { clearDone, clearNotes, exportPassages, notePassage, noteTime, parseRevue } from "./revue";
import { segments, toOutput } from "./timeline";

// Dix mots d'une seconde (0,9 s de parole), sans blanc : seuls les mots retirés changent le montage.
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

describe("notes de revue", () => {
  it("un instant de l'export devient un temps de la vidéo brute, passages retirés compris", () => {
    const p = project();
    for (const i of [2, 3, 4]) p.words[i]!.cut = true;
    // m6 commence à 6 s dans la vidéo brute ; dans l'export, il arrive plus tôt.
    const out = toOutput(segments(p), 6.2);
    expect(out).toBeLessThan(4);
    expect(noteTime(segments(p), out)).toBeCloseTo(6.2);
  });

  it("une note prise sur l'export se place par ses passages, même si le montage a été retouché depuis", () => {
    const p = project();
    for (const i of [2, 3, 4]) p.words[i]!.cut = true;
    const exporte = exportPassages(p);
    const out = toOutput(exporte, 6.2);
    p.words[3]!.cut = false;
    expect(noteTime(exporte, out)).toBeCloseTo(6.2);
    expect(noteTime(segments(p), out)).not.toBeCloseTo(6.2);
  });

  it("le passage d'une note : les mots gardés des 3 s qui précèdent, jusqu'à 0,3 s après", () => {
    const p = project();
    expect(notePassage(p, 6.2)).toEqual([3, 6]);
    expect(notePassage(p, 5.5)).toEqual([2, 5]);
  });

  it("le passage saute les mots retirés", () => {
    const p = project();
    p.words[3]!.cut = true;
    p.words[6]!.cut = true;
    expect(notePassage(p, 6.2)).toEqual([4, 5]);
  });

  it("pas de mot gardé autour de la note : pas de passage", () => {
    const p = project();
    for (const w of p.words) w.cut = true;
    expect(notePassage(p, 5)).toBeNull();
    expect(notePassage(project(), 20)).toBeNull();
  });

  it("un export retire les notes faites, la validation toutes", () => {
    const r = parseRevue({
      notes: [
        { id: "a", at: 1, text: "souffle", done: true },
        { id: "b", at: 2, text: "", done: false },
      ],
    });
    expect(clearDone(r).notes.map((n) => n.id)).toEqual(["b"]);
    expect(clearNotes(r).notes).toEqual([]);
  });

  it("absente ou abîmée, la revue est vide", () => {
    expect(parseRevue(undefined)).toEqual({ notes: [], publication: null, avis: null, exporte: null });
    expect(parseRevue({ notes: "?" })).toEqual({ notes: [], publication: null, avis: null, exporte: null });
  });
});
