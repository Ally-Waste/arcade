import { PoseLandmarker } from "@mediapipe/tasks-vision";
import wasmLoaderPath from "@mediapipe/tasks-vision/vision_wasm_internal.js?url";
import wasmBinaryPath from "@mediapipe/tasks-vision/vision_wasm_internal.wasm?url";
import { BodyPilot } from "./body-input.js";
import "./body-mode.css";

const MODEL = "/body/pose_landmarker_lite.task";
const CUES = { stand: "Stand in frame", hands: "Raise both hands" };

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

export async function startBodyMode({ stage, input, model, start }) {
  const view = document.createElement("div");
  view.className = "body-cam";
  view.setAttribute("aria-hidden", "true");
  view.innerHTML = `<div class="body-feed"><video muted playsinline></video><canvas></canvas></div><p class="body-cue" hidden><span></span><i></i></p>`;
  stage.append(view);
  try {
    const video = view.querySelector("video"),
      canvas = view.querySelector("canvas"),
      cue = view.querySelector(".body-cue");
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
      audio: false,
    });
    await video.play();
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const landmarker = await createLandmarker();
    const pilot = new BodyPilot({ aspect: video.videoWidth / video.videoHeight });
    const ctx = canvas.getContext("2d");
    let shown = null;
    const onFrame = (now, metadata) => {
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
  } catch (error) {
    view.remove();
    throw error;
  }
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
