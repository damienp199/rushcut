import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { Busy, readTask, runTask, taskFile } from "./tasks";

let source: string;
beforeEach(() => {
  const root = mkdtempSync(join(tmpdir(), "rushcut-"));
  mkdirSync(join(root, "rushcut"));
  source = join(root, "flow.mov");
});

describe("tâches", () => {
  it("décrit la tâche pendant qu'elle tourne, et l'efface à la fin", async () => {
    let seen = null;
    await runTask(source, "export", async (progress) => {
      progress(0.5, "Rendu");
      seen = readTask(source);
    });
    expect(seen).toMatchObject({ tache: "export", etape: "Rendu", pid: process.pid });
    expect(readTask(source)).toBeNull();
  });

  it("refuse une deuxième tâche sur le même projet", async () => {
    let second: unknown;
    await runTask(source, "export", async () => {
      second = await runTask(source, "preparation", async () => 1).catch((e) => e);
    });
    expect(second).toBeInstanceOf(Busy);
  });

  it("garde l'erreur d'un échec ; une tâche dont le processus a disparu est interrompue", async () => {
    await expect(runTask(source, "export", async () => Promise.reject(new Error("rendu cassé")))).rejects.toThrow();
    expect(readTask(source)?.erreur).toBe("rendu cassé");
    writeFileSync(taskFile(source), JSON.stringify({ tache: "preparation", progression: 0.3, etape: "", pid: 999999, debut: "" }));
    expect(readTask(source)?.erreur).toBe("Interrompu");
  });
});
