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
  server: { host: "127.0.0.1", fs: { allow: [here("../..")] } },
});
