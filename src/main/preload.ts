import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { RushcutApi } from "./api";

const listen =
  <T>(channel: string) =>
  (cb: (value: T) => void) => {
    const handler = (_: IpcRendererEvent, value: T) => cb(value);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  };

const api: RushcutApi = {
  status: () => ipcRenderer.invoke("status"),
  onStatus: listen("status"),
  config: () => ipcRenderer.invoke("config"),
  setLook: (look) => ipcRenderer.invoke("set-look", look),
  chooseFolder: (kind) => ipcRenderer.invoke("choose-folder", kind),
  mediaUrl: (path) => ipcRenderer.invoke("media-url", path),
  waveform: (source, from, to, n) => ipcRenderer.invoke("waveform", source, from, to, n),
  prepare: (source) => ipcRenderer.invoke("prepare", source),
  load: (source) => ipcRenderer.invoke("load", source),
  save: (project) => ipcRenderer.invoke("save", project),
  exportVideo: (project) => ipcRenderer.invoke("export", project),
  retryExport: (source) => ipcRenderer.invoke("retry-export", source),
  validate: (source, done, version) => ipcRenderer.invoke("validate", source, done, version),
  loadRevue: (source) => ipcRenderer.invoke("load-revue", source),
  saveRevue: (source, revue) => ipcRenderer.invoke("save-revue", source, revue),
  publish: (source) => ipcRenderer.invoke("publish", source),
  cancel: (source) => ipcRenderer.invoke("cancel", source),
  montage: (project) => ipcRenderer.invoke("montage", project),
  reveal: (path) => ipcRenderer.invoke("reveal", path),
  openWorkspace: () => ipcRenderer.invoke("open-workspace"),
  askClaude: (project, message, sel, note, history) => ipcRenderer.invoke("ask-claude", project, message, sel, note, history),
  stopClaude: () => ipcRenderer.invoke("stop-claude"),
  onProjectChanged: listen("project-changed"),
  onOpenVideo: listen("open-video"),
};

contextBridge.exposeInMainWorld("rushcut", api);
