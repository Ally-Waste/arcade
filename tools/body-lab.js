import { PoseLandmarker } from "@mediapipe/tasks-vision";
import wasmLoaderPath from "@mediapipe/tasks-vision/vision_wasm_internal.js?url";
import wasmBinaryPath from "@mediapipe/tasks-vision/vision_wasm_internal.wasm?url";
import { BODY_CONFIG, BodyDetector } from "../src/game/body-input.js";

const params = new URLSearchParams(location.search);
const overrides = {};
for (const [key, value] of Object.entries(BODY_CONFIG))
  if (params.has(key))
    overrides[key] = typeof value === "boolean" ? params.get(key) !== "0" : Number(params.get(key));
const modelName = params.get("model") ?? "lite";
const MODEL_URL = `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${modelName}/float16/latest/pose_landmarker_${modelName}.task`;

const $ = (selector) => document.querySelector(selector);
const video = $("#video"),
  overlay = $("#overlay"),
  ctx = overlay.getContext("2d");
const WINDOW = 300;
const LOGGED_POINTS = [11, 12, 23, 24, 15, 16];
const LANE_STRIP_SHOULDER_WIDTHS = 2;

const session = {
  startedAt: new Date().toISOString(),
  userAgent: navigator.userAgent,
  model: modelName,
  delegate: null,
  gpu: gpuName(),
  camera: null,
  config: null,
  timeBase: null,
  frames: [],
  events: [],
  rawEvents: [],
  falseMarks: [],
  calibrations: [],
  drill: [],
};
const PROMPTS = { LEFT: "left", RIGHT: "right", JUMP: "jump", DUCK: "slide" };
const LABEL = { left: "LEFT", right: "RIGHT", jump: "JUMP", slide: "DUCK", start: "HANDS UP" };

let detector, rawDetector, landmarker;
let drill = null;

function gpuName() {
  const gl = document.createElement("canvas").getContext("webgl2");
  const info = gl?.getExtension("WEBGL_debug_renderer_info");
  return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null;
}

async function createLandmarker(delegate) {
  return PoseLandmarker.createFromOptions(
    { wasmLoaderPath, wasmBinaryPath },
    {
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: "VIDEO",
      numPoses: 1,
    },
  );
}

async function start() {
  const fps = Number(params.get("fps") ?? 60);
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: fps } },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
  const settings = stream.getVideoTracks()[0].getSettings();
  session.camera = {
    label: stream.getVideoTracks()[0].label,
    width: settings.width,
    height: settings.height,
    frameRate: settings.frameRate,
  };
  overlay.width = video.videoWidth;
  overlay.height = video.videoHeight;
  const config = { ...overrides, aspect: video.videoWidth / video.videoHeight };
  detector = new BodyDetector(config);
  rawDetector = new BodyDetector({ ...config, smoothing: false });
  session.config = detector.config;

  for (const delegate of params.has("delegate") ? [params.get("delegate")] : ["GPU", "CPU"]) {
    try {
      landmarker = await createLandmarker(delegate);
      session.delegate = delegate;
      break;
    } catch (error) {
      log(`${delegate} failed: ${error.message}`);
    }
  }
  if (!landmarker) throw new Error("No delegate could load the model");
  $("#status").textContent =
    `${modelName} · ${session.delegate} · ${settings.width}×${settings.height} @ ${settings.frameRate?.toFixed(0)} fps`;
  video.requestVideoFrameCallback(onFrame);
}

function onFrame(now, metadata) {
  // Capture time is when the camera produced the frame; Chrome reports it for
  // webcams on most platforms. Without it, presentation is the next best mark.
  const captured = metadata.captureTime ?? metadata.presentationTime ?? now;
  session.timeBase ??= metadata.captureTime ? "captureTime" : "presentationTime";
  const before = performance.now();
  const result = landmarker.detectForVideo(video, before);
  const after = performance.now();
  const landmarks = result.landmarks[0] ?? null;
  const frame = {
    t: Math.round(captured * 10) / 10,
    inferMs: round(after - before),
    pipelineMs: round(after - captured),
    pose: Boolean(landmarks),
    torso: landmarks && LOGGED_POINTS.flatMap((i) => [landmarks[i].x, landmarks[i].y, landmarks[i].visibility].map((v) => Math.round(v * 1e4) / 1e4)),
  };
  session.frames.push(frame);

  const input = { t: captured, landmarks };
  const events = detector.update(input);
  for (const e of rawDetector.update(input)) session.rawEvents.push({ ...e, wall: after });
  for (const e of events) onEvent({ ...e, wall: after, pipelineMs: frame.pipelineMs });
  draw(landmarks);
  renderLanes();
  if (drill) tickDrill(after);
  if (session.frames.length % 6 === 0) renderStats();
  video.requestVideoFrameCallback(onFrame);
}

function onEvent(event) {
  const raw = session.rawEvents.findLast(
    (r) => r.type === event.type && Math.abs(r.t - event.t) < 400,
  );
  event.smoothingMs = raw ? round(event.t - raw.t) : null;
  session.events.push(event);
  const flash = $("#flash");
  flash.textContent = LABEL[event.type];
  flash.classList.remove("on");
  void flash.offsetWidth;
  flash.classList.add("on");
  log(
    `${clock(event.wall)} ${LABEL[event.type].padEnd(5)} lag ${event.lag.toFixed(0)} pipe ${event.pipelineMs.toFixed(0)}` +
      (event.smoothingMs === null ? "" : ` smooth ${event.smoothingMs.toFixed(0)}`),
  );
  if (drill) drillEvent(event);
}

function draw(landmarks) {
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  if (!landmarks) return;
  const w = overlay.width,
    h = overlay.height;
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#7eb141";
  ctx.beginPath();
  for (const { start, end } of PoseLandmarker.POSE_CONNECTIONS) {
    const a = landmarks[start],
      b = landmarks[end];
    if (a.visibility < 0.5 || b.visibility < 0.5) continue;
    ctx.moveTo(a.x * w, a.y * h);
    ctx.lineTo(b.x * w, b.y * h);
  }
  ctx.stroke();
  ctx.fillStyle = "#daecc8";
  for (const p of landmarks)
    if (p.visibility >= 0.5) ctx.fillRect(p.x * w - 3, p.y * h - 3, 6, 6);
}

function renderLanes() {
  const calibrating = detector.phase === "calibrating";
  $("#calib").hidden = !calibrating;
  $("#calib progress").value = detector.calibrationProgress;
  document.querySelectorAll("#lanes div").forEach((el, i) => el.classList.toggle("on", i === detector.lane));
  const offset = calibrating ? 0 : detector.signals.offset;
  const percent = (offset / LANE_STRIP_SHOULDER_WIDTHS) * 50;
  $("#marker").style.left = `${50 + Math.max(-50, Math.min(50, percent))}%`;
}

function renderStats() {
  const recent = session.frames.slice(-WINDOW);
  const span = (recent.at(-1).t - recent[0].t) / 1000;
  const calibrating = detector.phase === "calibrating";

  const lagOf = (type, key = "lag") =>
    pct(session.events.filter((e) => e.type === type && e[key] !== null).map((e) => e[key]), 50);
  const drillHits = session.drill.filter((d) => d.result === "hit");
  const s = calibrating ? null : detector.signals;
  const rows = [
    ["inference p50 / p95 ms", `${fmt(pct(recent.map((f) => f.inferMs), 50))} / ${fmt(pct(recent.map((f) => f.inferMs), 95))}`],
    [`pipeline p50 / p95 ms`, `${fmt(pct(recent.map((f) => f.pipelineMs), 50))} / ${fmt(pct(recent.map((f) => f.pipelineMs), 95))}`],
    ["fps", fmt(span > 0 ? (recent.length - 1) / span : 0)],
    ["pose found", `${Math.round((100 * recent.filter((f) => f.pose).length) / recent.length)}%`],
    ["lag p50 ms  left / right", `${fmt(lagOf("left"))} / ${fmt(lagOf("right"))}`],
    ["lag p50 ms  jump / duck", `${fmt(lagOf("jump"))} / ${fmt(lagOf("slide"))}`],
    ["smoothing p50 ms  jump / duck", `${fmt(lagOf("jump", "smoothingMs"))} / ${fmt(lagOf("slide", "smoothingMs"))}`],
    ["events", session.events.length],
    ["false", session.falseMarks.length],
    ["drill hit / miss / wrong", ["hit", "miss", "wrong"].map((r) => session.drill.filter((d) => d.result === r).length).join(" / ")],
    ["drill p50 / p95 ms", `${fmt(pct(drillHits.map((d) => d.ms), 50))} / ${fmt(pct(drillHits.map((d) => d.ms), 95))}`],
    ["offset sw / lift / drop", s ? `${s.offset.toFixed(2)} / ${s.lift.toFixed(2)} / ${s.drop.toFixed(2)}` : "-"],
    ["rising torso/s", s ? s.rising.toFixed(1) : "-"],
  ];
  $("#stats").replaceChildren(
    ...rows.map(([k, v]) => {
      const tr = document.createElement("tr");
      tr.append(Object.assign(document.createElement("td"), { textContent: k }), Object.assign(document.createElement("td"), { textContent: v }));
      return tr;
    }),
  );
}

const MISS_MS = 2500;
function toggleDrill() {
  drill = drill ? null : { prompt: null, next: performance.now() + 1500 };
  $("#drill").setAttribute("aria-pressed", String(Boolean(drill)));
  $("#prompt").textContent = "";
}
function tickDrill(now) {
  if (drill.prompt && now - drill.shownAt > MISS_MS) settle("miss", null, now);
  if (!drill.prompt && now >= drill.next && detector.phase === "tracking") {
    const options = Object.keys(PROMPTS).filter(
      (p) => !(p === "LEFT" && detector.lane === 0) && !(p === "RIGHT" && detector.lane === 2),
    );
    drill.prompt = options[Math.floor(Math.random() * options.length)];
    $("#prompt").textContent = drill.prompt;
    drill.shownAt = now;
    const current = drill;
    requestAnimationFrame(() => (current.shownAt = performance.now()));
  }
}
function drillEvent(event) {
  if (!drill.prompt) return;
  settle(PROMPTS[drill.prompt] === event.type ? "hit" : "wrong", event, event.wall);
}
function settle(result, event, now) {
  session.drill.push({
    prompt: drill.prompt,
    result,
    got: event?.type ?? null,
    ms: round(now - drill.shownAt),
    lag: event?.lag ?? null,
  });
  log(`${clock(now)} drill ${drill.prompt} ${result} ${result === "miss" ? "" : `${(now - drill.shownAt).toFixed(0)} ms`}`);
  drill.prompt = null;
  drill.next = now + 1200 + Math.random() * 800;
  $("#prompt").textContent = "";
}

function markFalse() {
  const last = session.events.at(-1);
  session.falseMarks.push({ wall: performance.now(), lastEvent: last ? { type: last.type, t: last.t } : null });
  log(`${clock(performance.now())} FALSE ${last ? LABEL[last.type] : ""}`);
  renderStats();
}

function recalibrate() {
  detector.calibrate();
  rawDetector.calibrate();
  session.calibrations.push(session.frames.at(-1)?.t ?? 0);
  log(`${clock(performance.now())} calibrate`);
}

function download() {
  const blob = new Blob([JSON.stringify({ ...session, savedAt: new Date().toISOString() })], { type: "application/json" });
  const a = Object.assign(document.createElement("a"), {
    href: URL.createObjectURL(blob),
    download: `body-lab-${session.startedAt.replace(/[:.]/g, "-")}.json`,
  });
  a.click();
  URL.revokeObjectURL(a.href);
}

const pct = (values, p) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
};
const round = (x) => Math.round(x * 10) / 10;
const fmt = (x) => (x === null ? "-" : x.toFixed(0));
const clock = (wall) => (wall / 1000).toFixed(1).padStart(7);
const logLines = [];
function log(line) {
  logLines.unshift(line);
  logLines.length = Math.min(logLines.length, 200);
  $("#log").textContent = logLines.join("\n");
}

$("#calibrate").onclick = recalibrate;
$("#drill").onclick = toggleDrill;
$("#false").onclick = markFalse;
$("#download").onclick = download;
addEventListener("keydown", (e) => {
  const action = { KeyC: recalibrate, KeyD: toggleDrill, KeyF: markFalse, KeyL: download }[e.code];
  if (action && !e.repeat && detector) action();
});

window.bodyLab = { session };
start().catch((error) => {
  $("#status").textContent = error.message;
  log(error.stack ?? error.message);
});
