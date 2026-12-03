import { app, BrowserWindow, ipcMain, Menu, screen, shell } from "electron";
import { existsSync, readFileSync, watch, type FSWatcher } from "node:fs";
import { join } from "node:path";
import { parseProject, type Project } from "../core/project";
import { autoEdit } from "../engine/autoedit";
import { enhance } from "../engine/enhance";
import { buildMontage } from "../engine/montage";
import { waveform } from "../engine/waveform";
import { modelPath, vadModelPath } from "../engine/config";
import { prepare } from "../engine/prepare";
import { render } from "../engine/render";
import { listVideos, loadProject, projectDir, projectFile, saveProject, workspaceDir } from "../engine/workspace";
import { startMediaServer } from "../engine/media-server";
import { askClaude, type ChatTurn } from "./claude";

const repoRoot = join(__dirname, "..");
let win: BrowserWindow | null = null;

/** Surveille projet.json de la vidéo ouverte pour refléter en direct les modifications de Claude. */
let watcher: FSWatcher | null = null;
let lastWritten = "";
function watchProject(source: string) {
  watcher?.close();
  const dir = projectDir(source);
  if (!existsSync(dir)) return;
  let timer: NodeJS.Timeout | undefined;
  watcher = watch(dir, (_event, name) => {
    if (name !== "projet.json") return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        const raw = readFileSync(projectFile(source), "utf8");
        if (raw === lastWritten) return;
        lastWritten = raw;
        win?.webContents.send("project-changed", parseProject(JSON.parse(raw)));
      } catch {
        // Fichier en cours d'écriture ou invalide : on attend la prochaine modification.
      }
    }, 150);
  });
}

function save(project: Project) {
  saveProject(project);
  lastWritten = readFileSync(projectFile(project.source), "utf8");
}

const media = startMediaServer();
ipcMain.handle("media-url", async (_e, path: string) => (await media).url(path));
ipcMain.handle("list-videos", () => listVideos());
ipcMain.handle("waveform", (_e, source: string, from: number, to: number, n: number) => waveform(source, from, to, n));
ipcMain.handle("load", (_e, source: string) => {
  if (!existsSync(projectFile(source))) return null;
  watchProject(source);
  const p = loadProject(source);
  lastWritten = readFileSync(projectFile(source), "utf8");
  return p;
});
ipcMain.handle("prepare", async (e, source: string) => {
  const step = (s: string) => e.sender.send("prepare-step", s);
  let p = await prepare(source, { model: modelPath(repoRoot), repoRoot, vadModel: vadModelPath(repoRoot), onStep: step });
  step("Montage par Claude et amélioration de l'image et du son");
  // En parallèle, sur le même objet projet (chacun enregistre, le dernier enregistrement contient tout).
  const [claude, look] = await Promise.allSettled([autoEdit(p, repoRoot), enhance(p, repoRoot)]);
  // Sans Claude, le montage reste utilisable (sous-titres par la règle des N mots) ; sans amélioration, on lit la brute.
  if (claude.status === "rejected") console.error("Passe Claude échouée :", claude.reason);
  if (look.status === "rejected") console.error("Amélioration échouée :", look.reason);
  p = loadProject(source);
  watchProject(source);
  lastWritten = readFileSync(projectFile(source), "utf8");
  return p;
});
ipcMain.handle("save", (_e, project: Project) => save(parseProject(project)));
ipcMain.handle("render", async (e, project: Project) => {
  const p = parseProject(project);
  save(p);
  return render(p, repoRoot, (r) => e.sender.send("render-progress", r));
});
ipcMain.handle("enhance", async (_e, project: Project) => {
  const p = await enhance(parseProject(project), repoRoot);
  lastWritten = readFileSync(projectFile(p.source), "utf8");
  return p;
});
ipcMain.handle("auto-edit", async (_e, project: Project) => {
  const p = parseProject(project);
  save(p);
  await autoEdit(p, repoRoot);
  lastWritten = readFileSync(projectFile(p.source), "utf8");
  return loadProject(p.source);
});
ipcMain.handle("montage", async (_e, project: Project) => {
  const m = await buildMontage(parseProject(project));
  return { key: m.key, url: (await media).url(m.file) };
});
ipcMain.handle("reveal", (_e, path: string) => shell.showItemInFolder(path));
ipcMain.handle("open-workspace", () => shell.openPath(workspaceDir()));
ipcMain.handle("ask-claude", (_e, project: Project, message: string, sel: [number, number] | null, history: ChatTurn[]) => askClaude(project, message, sel, history));

app.whenReady().then(() => {
  // Fenêtre à la taille de l'écran disponible (pas une taille fixe qui bloque l'agrandissement), plein écran
  // autorisé, et menus standard de macOS (Présentation → Plein écran, ⌃⌘F ; Fenêtre → Réduire / Zoom).
  Menu.setApplicationMenu(
    // Présentation sans zoom de la page : ⌘+ / ⌘− zooment le cadrage.
    Menu.buildFromTemplate([
      { role: "appMenu" },
      { role: "editMenu" },
      { label: "Présentation", submenu: [{ role: "reload" }, { role: "toggleDevTools" }, { type: "separator" }, { role: "togglefullscreen" }] },
      { role: "windowMenu" },
    ]),
  );
  // Un peu plus petite que l'écran et centrée : chaque bord reste attrapable (en bas, le Dock masqué
  // surgit dès que la souris touche le bord de l'écran).
  const area = screen.getPrimaryDisplay().workArea;
  const width = Math.round(area.width * 0.94);
  const height = Math.round(area.height * 0.92);
  win = new BrowserWindow({
    x: area.x + Math.round((area.width - width) / 2),
    y: area.y + Math.round((area.height - height) / 2),
    width,
    height,
    minWidth: 1000,
    minHeight: 640,
    resizable: true,
    maximizable: true,
    fullscreenable: true,
    title: "Rushcut",
    backgroundColor: "#ffffff",
    titleBarStyle: "hiddenInset",
    webPreferences: { preload: join(__dirname, "preload.cjs") },
  });
  // Erreurs de l'interface recopiées dans le terminal (diagnostic).
  win.webContents.on("console-message", (e) => {
    if (e.level === "error" || e.level === "warning") console.error(`[ui] ${e.message}`);
  });
  win.loadFile(join(repoRoot, "dist", "ui", "index.html"));
});

app.on("window-all-closed", () => app.quit());
