// Steering-wheel driving from the webcam. MediaPipe's pose model finds the
// driver's wrists; holding both hands up and turning an imaginary wheel tilts
// the line between them, and that angle is the steering value in [-1, 1].
//
// Everything is computed in mirrored image space so turning the wheel to your
// right steers right, the way a mirror would show it.

import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import { WheelTracker } from "./wheel.js";

// The pose model is the arcade's own copy, shared with Breezeway Rush's body mode (public/body/ at the site's root).
// The tracking worker brings its own MediaPipe wasm (pose-worker.js). Only if the worker cannot start does the page
// run the tracking itself, with the wasm from the CDN as before.
const MODEL = "/body/pose_landmarker_lite.task";
const CDN_WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm";

export class WheelSteering extends WheelTracker {
  constructor(video, overlay) {
    super();
    this.video = video;
    this.overlay = overlay;
    this.ctx = overlay.getContext("2d");
  }

  // With `clip`, a recorded webcam clip stands in for the camera, so the
  // real hand tracking can be tested on real footage with nobody there.
  async start({ clip } = {}) {
    this.status = "loading";
    if (clip) Object.assign(this.video, { src: clip, loop: true, muted: true, playsInline: true });
    else {
      this.video.srcObject = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: "user" },
        audio: false,
      });
    }
    await this.video.play();
    if (this.video.videoWidth) this.aspect = this.video.videoWidth / this.video.videoHeight;
    // Tracking runs in a worker so it never holds up a frame of the game. If
    // the worker cannot start, it runs here on the page as it used to.
    const worker = await this.startWorker().catch(() => null);
    if (worker) {
      this.status = "searching";
      this.loopInWorker(worker);
      return;
    }
    const files = await FilesetResolver.forVisionTasks(CDN_WASM);
    this.landmarker = await PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate: "GPU" },
      runningMode: "VIDEO",
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    this.status = "searching";
    this.loop();
  }

  startWorker() {
    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL("./pose-worker.js", import.meta.url), { type: "module" });
      const abs = (path) => new URL(path, location.href).href;
      const fail = (why) => {
        worker.terminate();
        reject(new Error(why));
      };
      const timer = setTimeout(() => fail("timeout"), 20000);
      worker.onerror = () => fail("worker error");
      worker.onmessage = ({ data }) => {
        clearTimeout(timer);
        if (data.ready) resolve(worker);
        else fail(data.error);
      };
      // The tracking runs on the processor, not the graphics chip. The game
      // keeps the graphics chip busy, and sharing it cut the tracking to four
      // readings a second mid-shift; on its own core it holds twenty or more.
      // (?pose=gpu puts it back, to compare.)
      worker.postMessage({ init: true, model: abs(MODEL), delegate: new URLSearchParams(location.search).get("pose") === "gpu" ? "GPU" : "CPU" });
    });
  }

  // Send the worker each new camera frame, one at a time: while it is busy
  // with one, later frames are skipped rather than queued.
  loopInWorker(worker) {
    let busy = false;
    let lastVideoTime = -1;
    worker.onmessage = ({ data }) => {
      busy = false;
      this.read(data.lm ?? undefined);
      this.draw();
    };
    const tick = async () => {
      requestAnimationFrame(tick);
      if (busy || this.video.readyState < 2 || this.video.currentTime === lastVideoTime) return;
      lastVideoTime = this.video.currentTime;
      busy = true;
      try {
        const frame = await createImageBitmap(this.video);
        worker.postMessage({ frame, at: performance.now() }, [frame]);
      } catch {
        busy = false;
      }
    };
    tick();
  }

  loop() {
    let lastVideoTime = -1;
    const tick = () => {
      requestAnimationFrame(tick);
      if (this.video.readyState < 2 || this.video.currentTime === lastVideoTime) return;
      lastVideoTime = this.video.currentTime;
      const lm = this.landmarker.detectForVideo(this.video, performance.now()).landmarks?.[0];
      this.read(lm);
      this.draw();
    };
    tick();
  }

  // A steering wheel between the driver's hands, turning with them. It is
  // only there while hands are tracked, and fades out when they drop.
  draw() {
    const { ctx, overlay } = this;
    const u = devicePixelRatio;
    const W = (overlay.width = overlay.clientWidth * u);
    const H = (overlay.height = overlay.clientHeight * u);
    ctx.clearRect(0, 0, W, H);
    const alpha = this.status === "tracking" ? 1 : Math.max(0, 1 - (performance.now() - this.seenAt) / 250);
    if (!this.wheel || alpha <= 0) return;
    const r = this.wheel.r * W;
    const rim = Math.max(7 * u, r * 0.17);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(this.wheel.x * W, this.wheel.y * H);
    ctx.rotate(this.angle);
    ctx.lineCap = "round";
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 14 * u;
    ctx.shadowOffsetY = 3 * u;

    // Spokes and hub behind the rim.
    ctx.strokeStyle = "rgba(28,32,26,0.92)";
    ctx.lineWidth = rim * 0.8;
    ctx.beginPath();
    for (const a of [Math.PI, 0, Math.PI / 2]) {
      ctx.moveTo(Math.cos(a) * rim * 1.1, Math.sin(a) * rim * 1.1);
      ctx.lineTo(Math.cos(a) * (r - rim * 0.4), Math.sin(a) * (r - rim * 0.4));
    }
    ctx.stroke();

    // The rim: dark leather with a soft top light.
    const leather = ctx.createLinearGradient(0, -r, 0, r);
    leather.addColorStop(0, "#4a5244");
    leather.addColorStop(0.45, "#1f241c");
    leather.addColorStop(1, "#11140f");
    ctx.strokeStyle = leather;
    ctx.lineWidth = rim;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowColor = "transparent";

    // Ally green stitching and a white mark at twelve o'clock.
    ctx.strokeStyle = "rgba(126,177,65,0.95)";
    ctx.lineWidth = Math.max(1.5 * u, rim * 0.12);
    ctx.setLineDash([rim * 0.35, rim * 0.3]);
    ctx.beginPath();
    ctx.arc(0, 0, r - rim * 0.28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = rim * 0.34;
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI / 2 - 0.07, -Math.PI / 2 + 0.07);
    ctx.stroke();

    // Hub.
    const hub = ctx.createRadialGradient(0, -rim * 0.3, 0, 0, 0, rim * 1.3);
    hub.addColorStop(0, "#9fd05c");
    hub.addColorStop(1, "#598227");
    ctx.fillStyle = hub;
    ctx.beginPath();
    ctx.arc(0, 0, rim * 1.25, 0, Math.PI * 2);
    ctx.fill();

    // Where the hands are holding it.
    for (const sx of [-1, 1]) {
      const glow = ctx.createRadialGradient(sx * r, 0, 0, sx * r, 0, rim * 1.5);
      glow.addColorStop(0, "rgba(218,236,200,0.95)");
      glow.addColorStop(0.45, "rgba(218,236,200,0.5)");
      glow.addColorStop(1, "rgba(218,236,200,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sx * r, 0, rim * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
