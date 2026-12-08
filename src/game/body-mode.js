import { PoseLandmarker } from "@mediapipe/tasks-vision";
import wasmLoaderPath from "@mediapipe/tasks-vision/vision_wasm_internal.js?url";
import wasmBinaryPath from "@mediapipe/tasks-vision/vision_wasm_internal.wasm?url";
import { BodyPilot } from "./body-input.js";
import "./body-mode.css";

const MODEL = "/body/pose_landmarker_lite.task";
const CUES = { loading: "Starting camera…", stand: "Stand in frame", hands: "Raise both hands" };

// Why body mode could not start, for the title's message: the camera refused, missing, or anything else.
export class BodyModeError extends Error {
  constructor(reason, cause) {
    super(reason, { cause });
    this.reason = reason;
  }
}
const reasonOf = (error) =>
  error?.name === "NotAllowedError" || error?.name === "SecurityError"
    ? "blocked"
    : error?.name === "NotFoundError" || error?.name === "OverconstrainedError" || !navigator.mediaDevices?.getUserMedia
      ? "missing"
      : "failed";

async function createLandmarker() {
  let failure;
  for (const delegate of ["GPU", "CPU"]) {
    try {
      return await PoseLandmarker.createFromOptions(
        { wasmLoaderPath, wasmBinaryPath },
        {
          baseOptions: { modelAssetPath: MODEL, delegate },
          runningMode: "VIDEO",
          numPoses: 3,
        },
      );
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

// Starts the camera and plays the game with the body until stop(). The preview, with the player's skeleton, sits at
// the top right with a cue while waiting and shrinks to the bottom right during a run. Nothing leaves the device: the
// pose model runs in the page. onStop: called when the player turns the camera off from the preview.
export async function startBodyMode({ stage, input, model, start, onStop = () => {} }) {
  const view = document.createElement("div");
  view.className = "body-cam waiting";
  view.innerHTML = `<div class="body-feed" aria-hidden="true"><video muted playsinline></video><canvas></canvas></div><p class="body-cue" role="status"><span>${CUES.loading}</span><i></i></p><p class="body-private">Video stays on this device</p><button class="body-stop" type="button">Stop camera</button>`;
  stage.append(view);
  const video = view.querySelector("video"),
    canvas = view.querySelector("canvas"),
    cue = view.querySelector(".body-cue");
  let stream = null;
  let landmarker = null;
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    for (const track of stream?.getTracks() ?? []) track.stop();
    landmarker?.close();
    view.remove();
  };
  view.querySelector(".body-stop").addEventListener("click", () => {
    stop();
    onStop();
  });
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new BodyModeError("missing");
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
      audio: false,
    });
    video.srcObject = stream;
    await video.play();
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    landmarker = await createLandmarker();
  } catch (error) {
    stop();
    throw error instanceof BodyModeError ? error : new BodyModeError(reasonOf(error), error);
  }
  if (stopped) return { stop };
  view.classList.add("live");
  const pilot = new BodyPilot({ aspect: video.videoWidth / video.videoHeight });
  const ctx = canvas.getContext("2d");
  let shown = "loading";
  const onFrame = (now, metadata) => {
    if (stopped) return;
    const t = metadata.captureTime ?? metadata.presentationTime ?? now;
    const { landmarks: poses } = landmarker.detectForVideo(video, performance.now());
    const actions = pilot.update({ t, poses, game: { state: model.state, lane: model.lane } });
    for (const action of actions)
      if (action === "start") start();
      else input.dispatch(action, "body");
    draw(ctx, poses, pilot.player);
    const prompt = pilot.prompt;
    view.classList.toggle("waiting", Boolean(prompt));
    cue.hidden = !prompt;
    if (prompt) {
      if (prompt.cue !== shown) cue.firstChild.textContent = CUES[prompt.cue];
      cue.style.setProperty("--progress", prompt.progress);
    }
    shown = prompt?.cue ?? null;
    video.requestVideoFrameCallback(onFrame);
  };
  video.requestVideoFrameCallback(onFrame);
  return { stop };
}

function draw(ctx, poses, player) {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  ctx.lineWidth = Math.max(2, w / 160);
  ctx.lineCap = "round";
  for (const pose of [...poses.filter((p) => p !== player), player]) {
    if (!pose) continue;
    ctx.strokeStyle = pose === player ? "#7eb141" : "rgba(244, 244, 244, 0.35)";
    ctx.beginPath();
    for (const { start, end } of PoseLandmarker.POSE_CONNECTIONS) {
      const a = pose[start],
        b = pose[end];
      if (a.visibility < 0.5 || b.visibility < 0.5) continue;
      ctx.moveTo(a.x * w, a.y * h);
      ctx.lineTo(b.x * w, b.y * h);
    }
    ctx.stroke();
  }
}
