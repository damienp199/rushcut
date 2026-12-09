import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { journalFile, lastEntry } from "./journal";
import { run, Timeout } from "./run";
import { runTask } from "./tasks";

let source: string;
beforeEach(() => {
  const root = mkdtempSync(join(tmpdir(), "rushcut-"));
  mkdirSync(join(root, "rushcut"));
  source = join(root, "flow.mov");
});

describe("journal", () => {
  it("note la machine, les étapes, chaque programme et l'issue de la tâche", async () => {
    await runTask(source, "export", async (progress) => {
      progress(0.3, "Rendu");
      await run("sh", ["-c", "echo sortie; echo alerte >&2"]);
      await run("sh", ["-c", "echo Chrome tombé >&2; exit 3"]);
    }).catch(() => {});
    const entry = lastEntry(source)!;
    expect(entry).toMatch(/export\nmacOS/);
    expect(entry).toContain("Étape : Rendu (30 %)");
    expect(entry).toMatch(/\$ sh -c echo sortie.*\n→ code 0 .*\n-- stdout\nsortie\n-- stderr\nalerte/);
    expect(entry).toMatch(/→ code 3[^]*Chrome tombé[^]*Fin : échec/);
  });

  it("garde chaque tâche, la dernière à la fin", async () => {
    await runTask(source, "preparation", async () => {});
    await runTask(source, "export", async () => {});
    expect(readFileSync(journalFile(source), "utf8").match(/^===== /gm)).toHaveLength(2);
    expect(lastEntry(source)).toMatch(/^===== \S+ export/);
  });

  it("arrête un programme qui dépasse son délai", async () => {
    const start = Date.now();
    await expect(run("sleep", ["30"], { timeout: 200 })).rejects.toBeInstanceOf(Timeout);
    expect(Date.now() - start).toBeLessThan(2000);
  });
});
