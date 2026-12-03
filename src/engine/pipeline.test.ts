import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { status } from "./pipeline";

it("un projet dont la préparation tourne encore ne s'ouvre pas, même si projet.json est déjà écrit", () => {
  const root = mkdtempSync(join(tmpdir(), "rushcut-"));
  process.env.RUSHCUT_DIR = root;
  mkdirSync(join(root, "flow", "rushcut"), { recursive: true });
  writeFileSync(join(root, "flow", "flow.mov"), "");
  writeFileSync(join(root, "flow", "rushcut", "projet.json"), "{}");
  writeFileSync(join(root, "flow", "rushcut", "tache.json"), JSON.stringify({ tache: "preparation", progression: 0.7, etape: "", pid: process.pid, debut: "" }));
  expect(status()[0]?.ready).toBe(false);
});
