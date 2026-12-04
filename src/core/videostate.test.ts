import { describe, expect, it } from "vitest";
import { videoState, type StateInput } from "./videostate";

const base: StateInput = { ready: true, done: false, task: null, final: null, edited: "2026-12-04T10:00:00Z" };

describe("videoState", () => {
  it("à valider si l'export est plus récent que la dernière retouche", () => {
    expect(videoState({ ...base, final: { date: "2026-12-04T11:00:00Z" } })).toBe("a-valider");
  });
  it("repasse à monter si le montage a été retouché après l'export", () => {
    expect(videoState({ ...base, final: { date: "2026-12-04T09:00:00Z" } })).toBe("a-monter");
  });
  it("l'échec l'emporte, puis la préparation, puis l'export", () => {
    expect(videoState({ ...base, task: { tache: "export", erreur: "x" } })).toBe("echec");
    expect(videoState({ ...base, ready: false, task: { tache: "preparation" } })).toBe("preparation");
    expect(videoState({ ...base, task: { tache: "export" }, final: { date: "2026-12-04T11:00:00Z" } })).toBe("export");
  });
  it("terminée une fois validée", () => {
    expect(videoState({ ...base, done: true, final: { date: "2026-12-04T11:00:00Z" } })).toBe("terminee");
  });
});
