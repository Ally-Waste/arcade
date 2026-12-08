// Doorstep Dash's build pass: the game is its own Vite root, built into dist/doorstep-dash/ after the site's pass.
// index.html is the whole game (classic scripts, three.js from a CDN); public/ holds what's copied as is: avatars.js,
// the QR library (vendor/) and the phone controller (play/).
import { defineConfig } from "vite";

const here = (p) => new URL(p, import.meta.url).pathname;

export default defineConfig({
  root: here("."),
  base: "/doorstep-dash/",
  build: {
    outDir: here("../../dist/doorstep-dash"),
    emptyOutDir: true,
  },
  server: { host: "127.0.0.1", fs: { allow: [here("../..")] } },
});
