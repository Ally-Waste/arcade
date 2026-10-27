// ?measure=1 autoplays a 30-second run on whatever device opened it, then
// shows a card of numbers to copy. The same object lands on window.__measurement
// for tools/measure.mjs. It exists so phone numbers can come from a phone.

const SECONDS = 30;

export function startMeasurement({ model, world, audio, settings, chosen, beginRun, playable, overlay }) {
  const frames = [];
  const draws = [];
  const triangles = [];
  let started = 0;
  let last = 0;
  let finished = false;
  const loadMs = Math.round(performance.now());
  const sample = (now) => {
    if (finished) return;
    if (model.state === "running") {
      if (!started) started = last = now;
      else {
        frames.push(now - last);
        last = now;
        draws.push(world.renderer.info.render.calls);
        triangles.push(world.renderer.info.render.triangles);
      }
      if (now - started >= SECONDS * 1000) {
        finished = true;
        model.command("pause");
        show(report());
        return;
      }
    }
    requestAnimationFrame(sample);
  };
  const report = () => {
    const gl = world.renderer.getContext();
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const sorted = [...frames].sort((a, b) => a - b);
    const at = (p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;
    const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
    const transferKB = Math.round(
      performance
        .getEntriesByType("resource")
        .reduce((sum, r) => sum + (r.transferSize || r.encodedBodySize || 0), 0) / 1024,
    );
    return {
      device: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unknown GPU",
      ua: navigator.userAgent,
      viewport: `${innerWidth}x${innerHeight}@${devicePixelRatio}x`,
      quality: settings.quality,
      qualitySource: Object.hasOwn(chosen, "quality") ? "user" : "device",
      loadMs,
      transferKB,
      seconds: SECONDS,
      fps: Math.round(1000 / mean(frames)),
      frameMsP50: round(at(50)),
      frameMsP95: round(at(95)),
      frameMsP99: round(at(99)),
      draws: Math.round(mean(draws)),
      triangles: Math.round(mean(triangles)),
      distance: Math.floor(model.distance),
      lives: model.lives,
      audioState: audio.context?.state ?? "none",
      audioUnlock: audio.unlockedBy ?? "none",
    };
  };
  const show = (result) => {
    window.__measurement = result;
    const text = JSON.stringify(result, null, 2);
    overlay.hidden = false;
    overlay.innerHTML = `<div class="result-card measure-card"><h2>Measured</h2><div class="result-score pixel">${result.fps} fps</div><span class="score-label">${result.frameMsP95} ms p95 · ${result.draws} draws · ${format(result.triangles)} tris</span><pre>${escape(text)}</pre><button class="play-button" id="measure-copy">Copy</button></div>`;
    overlay.querySelector("#measure-copy").onclick = async (event) => {
      try {
        await navigator.clipboard.writeText(text);
        event.target.textContent = "Copied";
      } catch {
        event.target.textContent = "Select the text above";
      }
    };
  };
  playable.then(() => {
    beginRun();
    requestAnimationFrame(sample);
  });
}

const round = (x) => Math.round(x * 10) / 10;
const format = (n) => Math.floor(n).toLocaleString("en-US");
const escape = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
