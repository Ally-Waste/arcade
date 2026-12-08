// Second build pass for the body lab, so the game's own bundle is untouched by
// a second entry (Vite would split the module-preload polyfill out of it).
import { defineConfig } from "vite";

export default defineConfig({
  publicDir: false,
  build: {
    emptyOutDir: false,
    rollupOptions: { input: "tools/body-lab.html" },
  },
});
