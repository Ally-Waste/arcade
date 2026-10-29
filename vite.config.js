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
        // Games with their own site (an href) have no page here.
        ...Object.fromEntries(GAMES.filter((game) => !game.href).map(({ slug }) => [slug, `${slug}/index.html`])),
      },
      output: {
        manualChunks: {
          three: ["three", "three/addons/utils/BufferGeometryUtils.js"],
        },
      },
    },
  },
});
