// Route Rush's build pass: the game is its own Vite root, built into dist/route-rush/ after the site's pass.
import { defineConfig } from "vite";

const here = (p) => new URL(p, import.meta.url).pathname;

export default defineConfig({
  root: here("."),
  base: "/route-rush/",
  build: {
    outDir: here("../../dist/route-rush"),
    emptyOutDir: true,
  },
  server: { host: "127.0.0.1", fs: { allow: [here("../..")] } },
});
