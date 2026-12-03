import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ command }) => ({
  root: "src/renderer",
  base: "./",
  plugins: [react(), tailwindcss()],
  // Données d'exemple pour travailler l'interface dans un navigateur (pnpm dev:ui), jamais dans le build.
  publicDir: command === "serve" ? "../../dev-public" : false,
  build: { outDir: "../../dist/ui", emptyOutDir: true },
}));
