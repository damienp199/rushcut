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
  listVideos: () => ipcRenderer.invoke("list-videos"),
  mediaUrl: (path) => ipcRenderer.invoke("media-url", path),
  waveform: (source, from, to, n) => ipcRenderer.invoke("waveform", source, from, to, n),
  prepare: (source) => ipcRenderer.invoke("prepare", source),
  load: (source) => ipcRenderer.invoke("load", source),
  save: (project) => ipcRenderer.invoke("save", project),
  render: (project) => ipcRenderer.invoke("render", project),
  enhance: (project) => ipcRenderer.invoke("enhance", project),
  montage: (project) => ipcRenderer.invoke("montage", project),
  autoEdit: (project) => ipcRenderer.invoke("auto-edit", project),
  reveal: (path) => ipcRenderer.invoke("reveal", path),
  openWorkspace: () => ipcRenderer.invoke("open-workspace"),
  askClaude: (project, message, sel, history) => ipcRenderer.invoke("ask-claude", project, message, sel, history),
  onProjectChanged: listen("project-changed"),
  onPrepareStep: listen("prepare-step"),
  onRenderProgress: listen("render-progress"),
};

contextBridge.exposeInMainWorld("rushcut", api);
