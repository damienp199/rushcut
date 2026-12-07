import { describe, expect, it } from "vitest";
import { letters, wordTimes } from "./ctc";

describe("letters", () => {
  it("retire accents et ponctuation, garde l'apostrophe dans le mot", () => {
    expect(letters("Aujourd’hui,").join("")).toBe("aujourd'hui");
    expect(letters("cœur").join("")).toBe("coeur");
    expect(letters("Été…").join("")).toBe("ete");
  });
  it("vide pour un mot sans lettre", () => {
    expect(letters("≈")).toEqual([]);
    expect(letters("42")).toEqual([]);
    expect(letters("’")).toEqual([]);
  });
});

/** Log-probas où chaque trame désigne une seule classe. */
function emissions(labels: number[], C = 31): Float32Array {
  const e = new Float32Array(labels.length * C).fill(-20);
  labels.forEach((c, t) => (e[t * C + c] = 0));
  return e;
}

describe("wordTimes", () => {
  it("place chaque mot sur les trames de ses lettres", () => {
    // a=4, b=20 ; 0 = blanc. « a » aux trames 2-3, « b » aux trames 6-7.
    const e = emissions([0, 0, 4, 4, 0, 0, 20, 20, 0, 0]);
    const t = wordTimes([["a"], ["b"]], e, 10, 31, 20);
    expect(t).toHaveLength(2);
    expect(t[0]!.start).toBeGreaterThanOrEqual(0.04);
    expect(t[0]!.end).toBeLessThanOrEqual(0.08);
    expect(t[1]!.start).toBeGreaterThanOrEqual(0.12);
    expect(t[1]!.end).toBeLessThanOrEqual(0.18);
  });
  it("donne un temps à un mot sans lettre", () => {
    const e = emissions([0, 4, 4, 0, 0, 20, 20, 0]);
    expect(wordTimes([["a"], [], ["b"]], e, 8, 31, 20)).toHaveLength(3);
  });
});
