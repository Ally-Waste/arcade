import { defineConfig } from "vite";
import { GAMES } from "./src/games.js";
import { galleryHTML } from "./src/gallery-html.js";

export default defineConfig({
  plugins: [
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
