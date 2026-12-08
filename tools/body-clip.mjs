import { spawn } from "node:child_process";
import { createServer } from "vite";
import { chromium } from "playwright-core";

const args = process.argv.slice(2);
const out = args.find((a) => !a.startsWith("--")) ?? "body-clip.y4m";
const query = args.includes("--game") ? "?game=1" : "";
const FPS = 30;
const server = await createServer({ server: { port: 0, host: "127.0.0.1" }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.error(e));
  await page.goto(`${server.resolvedUrls.local[0]}tools/body-clip.html${query}`);
  await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
  const { WIDTH, HEIGHT, LENGTH } = await page.evaluate(() => window.clip);
  const ffmpeg = spawn(process.env.FFMPEG ?? "ffmpeg", [
    "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${WIDTH}x${HEIGHT}`,
    "-r", String(FPS), "-i", "-", "-vf", "vflip", "-pix_fmt", "yuv420p", out,
  ], { stdio: ["pipe", "inherit", "inherit"] });
  for (let i = 0; i < LENGTH * FPS; i++) {
    const frame = await page.evaluate((t) => window.frameAt(t), i / FPS);
    if (!ffmpeg.stdin.write(Buffer.from(frame, "base64")))
      await new Promise((resolve) => ffmpeg.stdin.once("drain", resolve));
  }
  ffmpeg.stdin.end();
  await new Promise((resolve, reject) => ffmpeg.on("close", (code) => (code ? reject(new Error(`ffmpeg ${code}`)) : resolve())));
  console.log(`${out}: ${LENGTH} s at ${FPS} fps, ${WIDTH}x${HEIGHT}`);
} finally {
  await browser.close();
  await server.close();
}
