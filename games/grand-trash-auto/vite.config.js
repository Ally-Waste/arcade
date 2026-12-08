// Grand Trash Auto's build pass: the game is its own Vite root, built into dist/grand-trash-auto/ after the site's
// pass. Two pages: the big screen (index.html) and the phones (play/index.html). Its rooms, presenter page and songs
// are answered by the arcade's worker (server.js).
//
// npm run dev:grand-trash-auto serves it with hot reload at http://<this machine>:5180/grand-trash-auto/, open to
// phones on the same Wi-Fi. Rooms and the shared leaderboard are passed on to `npm run dev:worker` (port 8787) when
// it is running; without it the big screen plays with the CPU in every seat and keeps a leaderboard in the browser.
import { createReadStream, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vite";

const here = (p) => new URL(p, import.meta.url).pathname;
const BASE = "/grand-trash-auto/";
const WORKER = "http://127.0.0.1:8787";

// Phones cannot open "localhost", so in development the big screen builds its join link from this machine's Wi-Fi
// address instead.
function lanAddress() {
  for (const list of Object.values(networkInterfaces())) {
    for (const net of list ?? []) if (net.family === "IPv4" && !net.internal) return net.address;
  }
  return null;
}

// The licensed songs are not in the repository (public/music/README.txt): the jukebox is told which are here.
const songFiles = () => (existsSync(here("public/music")) ? readdirSync(here("public/music")).filter((f) => /\.(m4a|mp3|ogg|wav)$/.test(f)) : []);

// The test lab's file drawer (dev only). The big screen saves shift traces ("save that") and webcam clips here and
// reads them back to replay, and saves the phones' pickup sprites into public/sprites; see tools/README.md. Only
// this machine may use it: the server is also open to phones on Wi-Fi.
function lab() {
  const kinds = { traces: ["application/json", ".json"], clips: ["video/webm", ".webm"], sprites: ["image/png", ".png"] };
  const dirs = { traces: here("traces"), clips: here("clips"), sprites: here("public/sprites") };
  const handle = (req, res, next) => {
    const m = /^(?:\/grand-trash-auto)?\/__lab\/(traces|clips|sprites)\/([\w.-]+)$/.exec((req.url ?? "").split("?")[0]);
    if (!m) return next();
    const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress);
    const [type, ext] = kinds[m[1]];
    const dir = dirs[m[1]];
    const file = join(dir, m[2].endsWith(ext) ? m[2] : m[2] + ext);
    if (!local) return ((res.statusCode = 403), res.end());
    if (req.method === "POST") {
      const parts = [];
      req.on("data", (c) => parts.push(c));
      req.on("end", () => {
        mkdirSync(dir, { recursive: true });
        writeFileSync(file, Buffer.concat(parts));
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ saved: file }));
      });
    } else if (existsSync(file)) {
      res.setHeader("content-type", type);
      res.setHeader("content-length", statSync(file).size);
      if (req.method === "HEAD") return res.end();
      createReadStream(file).pipe(res);
    } else ((res.statusCode = 404), res.end());
  };
  return { name: "grand-trash-auto-lab", configureServer: (s) => void s.middlewares.use(handle) };
}

// Presenter mode (/grand-trash-auto/pres) is the big screen's page at its own address, as the worker does it.
function presenter() {
  const handle = (req, _res, next) => {
    const [path, query] = (req.url ?? "").split("?");
    if (path === `${BASE}pres` || path === `${BASE}pres/`) req.url = `${BASE}${query ? `?${query}` : ""}`;
    next();
  };
  return { name: "grand-trash-auto-pres", configureServer: (s) => void s.middlewares.use(handle), configurePreviewServer: (s) => void s.middlewares.use(handle) };
}

export default defineConfig(({ command }) => ({
  root: here("."),
  base: BASE,
  plugins: [presenter(), lab()],
  define: {
    __LAN_HOST__: JSON.stringify(command === "serve" ? lanAddress() : null),
    __SONG_FILES__: JSON.stringify(songFiles()),
  },
  // The game is built on three.js 0.186 (as Junk Run is), installed as three-junk so Breezeway Rush keeps its own.
  resolve: { alias: [{ find: /^three(\/.*)?$/, replacement: "three-junk$1" }] },
  // Hand tracking runs in a module worker (src/host/pose-worker.js).
  worker: { format: "es" },
  build: {
    outDir: here("../../dist/grand-trash-auto"),
    emptyOutDir: true,
    target: "es2022",
    chunkSizeWarningLimit: 2000,
    rollupOptions: { input: { main: here("index.html"), play: here("play/index.html") } },
  },
  server: {
    host: "0.0.0.0",
    port: 5180,
    fs: { allow: [here("../..")] },
    proxy: {
      [`${BASE}api`]: { target: WORKER, ws: true },
      "/api/leaderboard": { target: WORKER },
    },
  },
}));
