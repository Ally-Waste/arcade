// The second build pass: the game is its own Vite root, built into dist/junk-run/ after Breezeway Rush fills dist/.
import { defineConfig } from "vite";

const here = (p) => new URL(p, import.meta.url).pathname;

export default defineConfig({
  root: here("."),
  base: "/junk-run/",
  publicDir: false,
  build: {
    outDir: here("../../dist/junk-run"),
    emptyOutDir: true,
    target: "es2022",
    chunkSizeWarningLimit: 1400,
  },
  // Junk Run runs on a newer three.js than Breezeway Rush (WebGPURenderer, TSL, SunLight, SkyMesh, RenderPipeline),
  // installed as three-junk so Breezeway Rush's build stays on its own version.
  resolve: { alias: [{ find: /^three(\/.*)?$/, replacement: "three-junk$1" }] },
  // JUNK_RUN_NO_HMR=1 keeps pages from reloading while files change under them (scripted screenshots).
  server: { host: "127.0.0.1", fs: { allow: [here("../..")] }, hmr: process.env.JUNK_RUN_NO_HMR ? false : undefined },
});
