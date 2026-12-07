import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, it } from "vitest";
import { videoState } from "../core/videostate";
import { status, validate } from "./pipeline";
import { loadRevue, saveRevue } from "./workspace";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "rushcut-"));
  process.env.RUSHCUT_DIR = root;
});

/** Un projet monté puis exporté : à valider. */
const exported = () => {
  mkdirSync(join(root, "flow", "rushcut"), { recursive: true });
  const source = join(root, "flow", "flow.mov");
  writeFileSync(source, "");
  writeFileSync(join(root, "flow", "rushcut", "projet.json"), "{}");
  const old = Date.now() / 1000 - 60;
  utimesSync(join(root, "flow", "rushcut", "projet.json"), old, old);
  writeFileSync(join(root, "flow", "flow_final.mp4"), "");
  return source;
};

it("un projet dont la préparation tourne encore ne s'ouvre pas, même si projet.json est déjà écrit", () => {
  mkdirSync(join(root, "flow", "rushcut"), { recursive: true });
  writeFileSync(join(root, "flow", "flow.mov"), "");
  writeFileSync(join(root, "flow", "rushcut", "projet.json"), "{}");
  writeFileSync(join(root, "flow", "rushcut", "tache.json"), JSON.stringify({ tache: "preparation", progression: 0.7, etape: "", pid: process.pid, debut: "" }));
  expect(status()[0]?.ready).toBe(false);
});

it("noter en revue laisse la vidéo à valider", () => {
  const source = exported();
  expect(videoState(status()[0]!)).toBe("a-valider");
  saveRevue(source, { notes: [{ id: "a", at: 3, text: "souffle", done: false }], publication: null });
  expect(videoState(status()[0]!)).toBe("a-valider");
});

it("valider vide les notes", () => {
  const source = exported();
  saveRevue(source, { notes: [{ id: "a", at: 3, text: "", done: false }], publication: null });
  const done = validate(source);
  expect(loadRevue(done).notes).toEqual([]);
});
