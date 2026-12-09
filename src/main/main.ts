import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, Notification, screen, shell } from "electron";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, watch, type FSWatcher } from "node:fs";
import { join } from "node:path";
import { parseProject, type Project } from "../core/project";
import { buildMontage } from "../engine/montage";
import { waveform } from "../engine/waveform";
import { status, validate, type ProjectStatus } from "../engine/pipeline";
import { killChildren, withHomebrewPath } from "../engine/run";
import { cancelTask } from "../engine/tasks";
import { config, loadProject, loadRevue, projectDir, projectRoot, projectFile, readProject, saveProject, saveRevue, setConfig, workspaceDir } from "../engine/workspace";
import { parseRevue, type Revue } from "../core/revue";
import type { Look } from "../core/project";
import { startMediaServer } from "../engine/media-server";
import { askClaude, stopClaude, type ChatTurn } from "./claude";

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
        win?.webContents.send("project-changed", readProject(projectFile(source)));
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

/**
 * L'app ne fait que lancer les commandes du pipeline (pnpm rushcut …), détachées : fermer l'app ne les arrête
 * pas, et Claude lance les mêmes. Leur état se lit sur disque (rushcut/tache.json), surveillé ci-dessous (ADR 0018).
 */
function launch(...args: string[]) {
  spawn("pnpm", ["-s", "rushcut", ...args], { cwd: repoRoot, env: withHomebrewPath(process.env), detached: true, stdio: "ignore" }).unref();
}

/** Surveille le dossier des projets et l'inbox : l'interface reçoit l'état à chaque changement ; une vidéo déposée est importée. */
let folderWatchers: FSWatcher[] = [];
let last: ProjectStatus[] = [];
function watchFolders() {
  for (const w of folderWatchers) w.close();
  const { dossier, inbox } = config();
  let statusTimer: NodeJS.Timeout | undefined;
  let importTimer: NodeJS.Timeout | undefined;
  const changed = () => {
    clearTimeout(statusTimer);
    statusTimer = setTimeout(sendStatus, 200);
  };
  const dropped = () => {
    clearTimeout(importTimer);
    importTimer = setTimeout(() => launch("import"), 1000);
  };
  folderWatchers = [
    watch(dossier, { recursive: true }, (_e, name) => {
      // Le cache (montage, source améliorée) change sans cesse et ne dit rien de l'état.
      if (name?.includes("/rushcut/cache/")) return;
      if (`${dossier}/${name}`.startsWith(inbox + "/")) dropped();
      changed();
    }),
  ];
  if (!inbox.startsWith(dossier + "/")) folderWatchers.push(watch(inbox, () => (dropped(), changed())));
}

function sendStatus() {
  const now = status();
  // Export terminé : notification, un clic montre le fichier.
  for (const p of now) {
    const before = last.find((b) => b.source === p.source);
    if (before?.task?.tache === "export" && !before.task.erreur && !p.task && p.final && p.final.date !== before.final?.date) {
      const n = new Notification({ title: p.hook || p.name, body: "Exporté" });
      // Un clic ouvre la revue de l'export dans l'app.
      n.on("click", () => {
        win?.show();
        win?.focus();
        win?.webContents.send("open-video", p.source);
      });
      n.show();
    }
  }
  last = now;
  win?.webContents.send("status", now);
}

// Une tâche morte (plantage, processus tué) n'écrit plus rien : sans ce contrôle, sa barre resterait figée.
setInterval(() => last.some((p) => p.task && !p.task.erreur) && sendStatus(), 5000);

const media = startMediaServer();
ipcMain.handle("media-url", async (_e, path: string) => (await media).url(path));
ipcMain.handle("status", () => (last = status()));
ipcMain.handle("config", () => config());
ipcMain.handle("set-look", (_e, look: Look) => setConfig({ look }));
ipcMain.handle("choose-folder", async (_e, kind: "dossier" | "inbox") => {
  const r = await dialog.showOpenDialog(win!, { defaultPath: config()[kind], properties: ["openDirectory", "createDirectory"] });
  if (r.canceled || !r.filePaths[0]) return config();
  const f = setConfig({ [kind]: r.filePaths[0] });
  watchFolders();
  sendStatus();
  launch("import");
  return f;
});
ipcMain.handle("waveform", (_e, source: string, from: number, to: number, n: number) => waveform(source, from, to, n));
ipcMain.handle("load", (_e, source: string) => {
  if (!existsSync(projectFile(source))) return null;
  watchProject(source);
  const p = loadProject(source);
  lastWritten = readFileSync(projectFile(source), "utf8");
  return p;
});
// Un projet validé entre-temps a changé de dossier : on n'en recrée pas un vide à l'ancien endroit.
ipcMain.handle("save", (_e, project: Project) => existsSync(projectRoot(project.source)) && save(parseProject(project)));
ipcMain.handle("export", (_e, project: Project) => {
  save(parseProject(project));
  launch("export", project.source);
});
ipcMain.handle("retry-export", (_e, source: string) => launch("export", source));
ipcMain.handle("validate", (_e, source: string, done: boolean, version?: string) => {
  const moved = validate(source, done, version);
  sendStatus();
  return moved;
});
ipcMain.handle("load-revue", (_e, source: string) => loadRevue(source));
ipcMain.handle("save-revue", (_e, source: string, revue: Revue) => existsSync(projectRoot(source)) && saveRevue(source, parseRevue(revue)));
ipcMain.handle("publish", (_e, source: string) => launch("publication", source));
ipcMain.handle("cancel", (_e, source: string) => void cancelTask(source));
ipcMain.handle("prepare", (_e, source: string) => launch("prepare", source));
ipcMain.handle("montage", async (_e, project: Project) => {
  const m = await buildMontage(parseProject(project));
  return { key: m.key, url: (await media).url(m.file) };
});
ipcMain.handle("reveal", (_e, path: string) => shell.showItemInFolder(path));
ipcMain.handle("open-workspace", () => shell.openPath(workspaceDir()));
ipcMain.handle("ask-claude", (_e, project: Project, message: string, sel: [number, number] | null, note: string | null, history: ChatTurn[]) =>
  askClaude(repoRoot, project, message, sel, note, history),
);
ipcMain.handle("stop-claude", () => stopClaude());

app.whenReady().then(() => {
  // Lancée par `electron .` (pas de .app empaquetée) : l'icône du Dock vient d'ici. Source : assets/icon.svg.
  app.dock?.setIcon(join(repoRoot, "assets", "icon.png"));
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
    // Fond avant le chargement de l'interface : --bg de renderer/styles.css.
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#1e1e1e" : "#ffffff",
    titleBarStyle: "hiddenInset",
    webPreferences: { preload: join(__dirname, "preload.cjs") },
  });
  // Erreurs de l'interface recopiées dans le terminal (diagnostic).
  win.webContents.on("console-message", (e) => {
    if (e.level === "error" || e.level === "warning") console.error(`[ui] ${e.message}`);
  });
  win.loadFile(join(repoRoot, "dist", "ui", "index.html"));
  status();
  watchFolders();
  // Au lancement : vidéos déposées app fermée, préparations interrompues.
  launch("import");
});

app.on("window-all-closed", () => app.quit());
// Les assemblages de l'aperçu et l'amélioration lancés par l'app s'arrêtent avec elle (les tâches du pipeline, non).
app.on("will-quit", killChildren);
