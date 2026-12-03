import { mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { Project } from "../core/project";
import { importInbox, inboxDir, listVideos, loadProject, outputFile, projectFile, reopenProject, saveProject, validateProject } from "./workspace";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "rushcut-"));
  process.env.RUSHCUT_DIR = root;
});

const drop = (name: string, ageMs: number) => {
  mkdirSync(inboxDir(), { recursive: true });
  const f = join(inboxDir(), name);
  writeFileSync(f, "");
  const t = (Date.now() - ageMs) / 1000;
  utimesSync(f, t, t);
  return f;
};

describe("workspace", () => {
  it("importe une vidéo copiée dans son propre dossier, et attend celle en cours de copie", () => {
    drop("flow.mov", 60_000);
    drop("en-cours.mp4", 0);
    const [source] = importInbox();
    expect(source).toBe(join(root, "flow", "flow.mov"));
    expect(existsSync(join(inboxDir(), "en-cours.mp4"))).toBe(true);
    expect(outputFile(source!)).toBe(join(root, "flow", "flow_final.mp4"));
  });

  it("ne réutilise pas un dossier existant", () => {
    mkdirSync(join(root, "flow"));
    drop("flow.mov", 60_000);
    expect(importInbox()).toEqual([join(root, "flow 2", "flow.mov")]);
  });

  it("enregistre des chemins relatifs : le dossier se déplace sans casser le projet", () => {
    drop("flow.mov", 60_000);
    const [source] = importInbox();
    saveProject(Project.parse({ version: 2, source, duration: 1, width: 1, height: 1, words: [], silences: [] }));
    expect(JSON.parse(readFileSync(projectFile(source!), "utf8")).source).toBe("flow.mov");
    expect(loadProject(source!).source).toBe(source);
  });

  it("liste les dossiers de projet, sans les exports", () => {
    drop("flow.mov", 60_000);
    const [source] = importInbox();
    writeFileSync(outputFile(source!), "");
    mkdirSync(join(root, "autre-dossier"));
    expect(listVideos()).toEqual([{ id: "flow", source, name: "flow", status: "rendu", done: false }]);
  });

  it("valider range tout le dossier dans _final/ ; reprendre le remet à la racine", () => {
    drop("flow.mov", 60_000);
    const [source] = importInbox();
    expect(() => validateProject(source!)).toThrow();
    writeFileSync(outputFile(source!), "");
    const done = validateProject(source!);
    expect(done).toBe(join(root, "_final", "flow", "flow.mov"));
    expect(existsSync(outputFile(done))).toBe(true);
    expect(listVideos().map((v) => v.done)).toEqual([true]);
    expect(reopenProject(done)).toBe(source);
  });
});
