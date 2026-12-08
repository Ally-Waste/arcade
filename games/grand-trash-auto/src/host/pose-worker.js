// Hand tracking off the main thread. Finding the pose in one camera frame
// takes 15 to 30 ms, which on the page's own thread costs the game two or
// three frames every time. Here it costs the game nothing: the page posts
// each camera frame as a bitmap and gets the landmarks back.

import { PoseLandmarker } from "@mediapipe/tasks-vision";
// A module worker cannot importScripts, so it takes MediaPipe's ES module build, shipped with the game.
import wasmLoaderPath from "@mediapipe/tasks-vision/vision_wasm_module_internal.js?url";
import wasmBinaryPath from "@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url";

const abs = (path) => new URL(path, self.location.href).href;

let landmarker = null;

self.onmessage = async ({ data }) => {
  if (data.init) {
    try {
      const files = { wasmLoaderPath: abs(wasmLoaderPath), wasmBinaryPath: abs(wasmBinaryPath) };
      landmarker = await PoseLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: data.model, delegate: data.delegate },
        runningMode: "VIDEO",
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      self.postMessage({ ready: true });
    } catch (err) {
      self.postMessage({ error: String(err) });
    }
    return;
  }
  if (data.frame) {
    let lm = null;
    try {
      lm = landmarker.detectForVideo(data.frame, data.at).landmarks?.[0] ?? null;
    } catch {
      // A bad frame is just a frame with no hands in it.
    }
    data.frame.close();
    self.postMessage({ lm, at: data.at });
  }
};
