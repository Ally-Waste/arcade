// Builds the site and serves dist/ with vite preview on a free port, for the
// tools that drive the production build in a browser. Spawns vite itself
// rather than an npx wrapper, so close() kills the server and never leaves a
// stale preview answering the next run.

import { spawn } from "node:child_process";
import path from "node:path";

const vite = path.resolve("node_modules/vite/bin/vite.js");

export async function serveBuild() {
  const port = 4300 + Math.floor(Math.random() * 500);
  const url = `http://127.0.0.1:${port}/`;
  if (await reachable(url)) throw new Error(`${url} is already serving something`);
  await run(process.execPath, [vite, "build", "--logLevel", "error"]);
  const server = spawn(process.execPath, [vite, "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], {
    stdio: "ignore",
  });
  await waitFor(url);
  return { url, close: () => server.kill() };
}

function run(cmd, cmdArgs) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, cmdArgs, { stdio: "inherit" });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
  });
}
async function reachable(target) {
  try {
    return (await fetch(target)).ok;
  } catch {
    return false;
  }
}
async function waitFor(target) {
  for (let i = 0; i < 100; i++) {
    if (await reachable(target)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Server at ${target} did not start`);
}
