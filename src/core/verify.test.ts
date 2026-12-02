import { describe, expect, it } from "vitest";
import { findIssues } from "./verify";

const exp = (s: string) => s.split(" ").map((text, i) => ({ text, at: i * 0.5 }));

describe("vérification", () => {
  it("rien à signaler si tout est entendu (casse, accents, ponctuation ignorés)", () => {
    expect(findIssues(exp("Le flow, c'est l'état idéal."), ["le", "flow", "c'est", "l'etat", "ideal"])).toEqual([]);
  });

  it("signale un passage manquant", () => {
    const issues = findIssues(exp("tu joues en dessous de ton niveau"), ["tu", "de", "ton", "niveau"]);
    expect(issues).toEqual([{ at: 0.5, missing: ["joues", "en", "dessous"] }]);
  });

  it("insensible aux traits d'union et apostrophes", () => {
    expect(findIssues(exp("dis-le moi c'est"), ["dis-le-moi", "c", "est"])).toEqual([]);
  });

  it("tolère une lettre d'écart (flow / flot)", () => {
    expect(findIssues(exp("le flow arrive vite"), ["le", "flot", "arrive", "vite"])).toEqual([]);
  });

  it("ignore un petit mot isolé mal transcrit", () => {
    expect(findIssues(exp("et le flow arrive"), ["le", "flow", "arrive"])).toEqual([]);
  });
});
