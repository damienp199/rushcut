import { build } from "esbuild";

await build({
  entryPoints: ["src/main/main.ts", "src/main/preload.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outdir: "dist",
  outExtension: { ".js": ".cjs" },
  external: ["electron", "onnxruntime-node"],
  logLevel: "warning",
});
