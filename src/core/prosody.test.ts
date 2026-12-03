import { describe, expect, it } from "vitest";
import { parseProject } from "./project";
import { estimatePitch, pauseKept, semitones } from "./prosody";

const sine = (hz: number, seconds: number, sr = 16000) =>
  Int16Array.from({ length: seconds * sr }, (_, i) => Math.round(8000 * Math.sin((2 * Math.PI * hz * i) / sr)));

const project = (text: string, pitchJump?: number) =>
  parseProject({
    version: 1,
    source: "/x.mp4",
    duration: 10,
    width: 720,
    height: 1280,
    words: [
      { text: ` ${text}`, start: 0, end: 1 },
      { text: " suite", start: 2, end: 3 },
    ],
    silences: [{ start: 1, end: 2, ...(pitchJump !== undefined && { pitchJump }) }],
  });

describe("raccord d'intonation", () => {
  it("garde plus d'air après une fin de phrase qu'au milieu d'une phrase", () => {
    expect(pauseKept(project("fin."), project("fin.").silences[0]!)).toBe(0.3);
    expect(pauseKept(project("liste,"), project("liste,").silences[0]!)).toBe(0.2);
    expect(pauseKept(project("milieu"), project("milieu").silences[0]!)).toBeCloseTo(0.12);
  });

  it("un grand écart de hauteur en pleine phrase est traité comme une frontière", () => {
    const p = project("milieu", 6);
    expect(pauseKept(p, p.silences[0]!)).toBe(0.3);
  });

  it("mesure la hauteur d'une voix", () => {
    const f = estimatePitch(sine(150, 0.5), 16000, 0, 0.5)!;
    expect(f).toBeGreaterThan(145);
    expect(f).toBeLessThan(155);
    expect(estimatePitch(new Int16Array(8000), 16000, 0, 0.5)).toBeNull();
    expect(semitones(100, 200)).toBeCloseTo(12);
  });
});
