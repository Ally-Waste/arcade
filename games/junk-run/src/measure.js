// ?measure=1: a live panel with frame rate, frame time p50/p95, CPU time per frame, draws, triangles and the
// bytes this page fetched. window.__junkMeasure gives scripts the same numbers over any window they choose, and
// bench(n): n renders of the current view, each waited on until the GPU is done, with the game loop paused. Frame
// intervals at vsync only show whether a frame fits; bench shows how much of the frame it used.

export function createMeasure({ stats, backend, device, finish, renderer }, { draw, frame }) {
  let frames = [];
  let cpu = [];
  let draws = [];
  let tris = [];
  let last = 0;
  const panel = document.createElement("pre");
  panel.className = "measure";
  document.body.append(panel);
  const pct = (xs, p) => {
    if (!xs.length) return 0;
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
  };
  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const r1 = (v) => Math.round(v * 10) / 10;
  const transfer = () => {
    const entries = [...performance.getEntriesByType("navigation"), ...performance.getEntriesByType("resource")];
    const sum = (key) => Math.round(entries.reduce((n, e) => n + (e[key] || 0), 0) / 1024);
    return { transferKB: sum("transferSize"), decodedKB: sum("decodedBodySize"), requests: entries.length };
  };
  const summary = (window = Infinity) => {
    const take = (xs) => xs.slice(-window);
    const f = take(frames);
    return {
      backend,
      device: device(),
      viewport: `${innerWidth}x${innerHeight}@${devicePixelRatio}x`,
      frames: f.length,
      fps: Math.round(1000 / mean(f)),
      frameMsP50: r1(pct(f, 50)),
      frameMsP95: r1(pct(f, 95)),
      frameMsP99: r1(pct(f, 99)),
      cpuMsP50: r1(pct(take(cpu), 50)),
      cpuMsP95: r1(pct(take(cpu), 95)),
      draws: Math.round(mean(take(draws))),
      drawsMax: take(draws).reduce((a, b) => Math.max(a, b), 0),
      triangles: Math.round(mean(take(tris))),
      trianglesMax: take(tris).reduce((a, b) => Math.max(a, b), 0),
      ...transfer(),
    };
  };
  window.__junkMeasure = {
    summary,
    async bench(n = 30) {
      renderer.setAnimationLoop(null);
      await finish();
      const times = [];
      for (let i = 0; i < n; i++) {
        const t0 = performance.now();
        draw();
        await finish();
        times.push(performance.now() - t0);
      }
      renderer.setAnimationLoop(frame);
      return { n, p50: r1(pct(times, 50)), p95: r1(pct(times, 95)), times: times.map(r1) };
    },
    reset() {
      frames = [];
      cpu = [];
      draws = [];
      tris = [];
    },
  };
  return {
    frame(now, cpuMs) {
      if (last) frames.push(now - last);
      last = now;
      cpu.push(cpuMs);
      const s = stats();
      draws.push(s.draws);
      tris.push(s.triangles);
      if (frames.length % 30 === 0) {
        const m = summary(300);
        panel.textContent = `${m.backend}  ${m.fps} fps\nframe p50 ${m.frameMsP50} ms  p95 ${m.frameMsP95} ms\ncpu p50 ${m.cpuMsP50} ms  p95 ${m.cpuMsP95} ms\n${m.draws} draws  ${(m.triangles / 1e6).toFixed(2)} M tris\n${m.transferKB} KB over the wire`;
      }
    },
  };
}
