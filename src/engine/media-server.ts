import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, resolve } from "node:path";
import { workspaceDir } from "./workspace";

const TYPES: Record<string, string> = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".m4v": "video/mp4", ".webm": "video/webm", ".mkv": "video/x-matroska" };

/**
 * Serveur local qui sert les vidéos du dossier de travail (avec Range) :
 * Remotion (aperçu et rendu) lit les vidéos par URL http, pas par chemin.
 */
export async function startMediaServer(): Promise<{ url: (path: string) => string; close: () => void }> {
  const server: Server = createServer((req, res) => {
    // Relu à chaque requête : le dossier des projets peut changer pendant que l'app tourne.
    const root = resolve(workspaceDir());
    const path = resolve(new URL(req.url ?? "/", "http://x").searchParams.get("path") ?? "");
    const type = TYPES[extname(path).toLowerCase()];
    if (!path.startsWith(root + "/") || !type || !existsSync(path)) {
      res.writeHead(404).end();
      return;
    }
    const size = statSync(path).size;
    const headers = { "Content-Type": type, "Accept-Ranges": "bytes", "Access-Control-Allow-Origin": "*" };
    const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/);
    if (range) {
      const start = range[1] ? Number(range[1]) : 0;
      const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1 });
      createReadStream(path, { start, end }).pipe(res);
    } else {
      res.writeHead(200, { ...headers, "Content-Length": size });
      createReadStream(path).pipe(res);
    }
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address() as AddressInfo;
  return {
    url: (path) => `http://127.0.0.1:${port}/video?path=${encodeURIComponent(path)}`,
    close: () => server.close(),
  };
}
