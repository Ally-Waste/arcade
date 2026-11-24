import { defineConfig } from "vite";
import { GAMES } from "./src/games.js";
import { galleryHTML } from "./src/gallery-html.js";
import { ART_DIR, bakeAtlas } from "./scrappys-quest/scripts/atlas.ts";
import { extractSim } from "./route-rush/scripts/extract-sim.mjs";

export default defineConfig({
  plugins: [
    // Scrappy's Quest draws from packed art sheets baked from its SVGs: before serving or
    // building, and again whenever an SVG changes in dev.
    {
      name: "scrappys-quest-atlas",
      async buildStart() {
        await bakeAtlas();
      },
      configureServer(server) {
        let baking = Promise.resolve();
        const rebake = (file) => {
          if (!file.endsWith(".svg")) return;
          baking = baking.then(() => bakeAtlas((line) => server.config.logger.info(line))).catch((e) => server.config.logger.error(e.message));
        };
        server.watcher.add(ART_DIR);
        server.watcher.on("change", rebake).on("add", rebake).on("unlink", rebake);
      },
    },
    // The Worker replays Route Rush runs with route-rush/sim.js, so every build writes it fresh from the game page.
    { name: "route-rush-sim", buildStart: extractSim },
    {
      name: "arcade-gallery",
      transformIndexHtml: {
        order: "pre",
        handler: (html) => html.replace("<!-- games -->", galleryHTML(GAMES)),
      },
    },
  ],
  build: {
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: {
        index: "index.html",
        ...Object.fromEntries(GAMES.filter((g) => !g.build).map(({ slug }) => [slug, `${slug}/index.html`])),
      },
      output: {
        manualChunks: {
          three: ["three", "three/addons/utils/BufferGeometryUtils.js"],
        },
      },
    },
  },
});
