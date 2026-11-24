// WebGPURenderer, on WebGPU where the browser has it and on its WebGL2 backend elsewhere (?renderer=webgpu-gl forces
// WebGL2). finish() resolves once the GPU has done all submitted work, for timing a frame.
//
// Two quality tiers, picked by ?quality=high|low or from the GPU, and dropped from high to low on its own when
// frames run long. The light rig and the post stack read the tier from gpu.js.
import * as THREE from "three/webgpu";
import { gpu } from "./gpu.js";

export const RENDERERS = ["webgl", "webgpu", "webgpu-gl"];
// GPUs that start on the low tier: integrated and mobile parts, and software rasterisers.
const WEAK_GPU = /intel|iris|uhd|hd graphics|mali|adreno|powervr|swiftshader|llvmpipe|radeon\(tm\) graphics|vega \d+ graphics/i;
const DPR = { high: 1.5, low: 1 };
// Frames slower than this, at the median over SLOW_FRAMES, drop high to low.
const SLOW_MS = 19.5;
const SLOW_FRAMES = 240;

export async function createRenderer(kind) {
  // A reversed float depth buffer keeps road paint off the asphalt far away; the WebGL2 backend cannot resolve it.
  // ?gpuTiming records GPU timestamps for measurement.
  const renderer = new THREE.WebGPURenderer({
    antialias: true,
    powerPreference: "high-performance",
    reversedDepthBuffer: kind !== "webgpu-gl" && "gpu" in navigator,
    trackTimestamp: new URLSearchParams(location.search).has("gpuTiming"),
    forceWebGL: kind === "webgpu-gl",
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  await renderer.init();
  const backend = renderer.backend.isWebGPUBackend ? "webgpu" : "webgl2";
  const device = deviceName(renderer, backend);
  // A pipeline renders several passes a frame, so counts are reset once per frame here instead.
  renderer.info.autoReset = false;
  const asked = new URLSearchParams(location.search).get("quality");
  const pinned = asked === "low" || asked === "high";
  gpu.renderer = renderer;
  gpu.backend = backend;
  gpu.device = device;
  gpu.setTier(pinned ? asked : WEAK_GPU.test(device) || navigator.hardwareConcurrency <= 4 ? "low" : "high");

  let size = [innerWidth, innerHeight];
  const applySize = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, DPR[gpu.tier]));
    renderer.setSize(size[0], size[1]);
    gpu.resize?.(size[0], size[1]);
  };
  gpu.onTier(applySize);

  let last = 0;
  const intervals = [];
  return {
    renderer,
    backend,
    render(scene, camera) {
      renderer.info.reset();
      const now = performance.now();
      if (last && gpu.tier === "high" && !pinned) {
        intervals.push(now - last);
        if (intervals.length >= SLOW_FRAMES) {
          const median = [...intervals].sort((a, b) => a - b)[intervals.length >> 1];
          intervals.length = 0;
          if (median > SLOW_MS) gpu.setTier("low");
        }
      }
      last = now;
      if (gpu.pipeline) gpu.pipeline(scene, camera);
      else renderer.render(scene, camera);
    },
    setSize(w, h) {
      size = [w, h];
      applySize();
    },
    stats: () => ({ draws: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles }),
    finish: () => (backend === "webgpu" ? renderer.backend.device.queue.onSubmittedWorkDone() : readPixel(renderer.backend.gl)),
    device: () => device,
  };
}

function deviceName(renderer, backend) {
  if (backend === "webgpu") {
    const info = renderer.backend.device?.adapterInfo;
    return `${info?.vendor ?? ""} ${info?.architecture ?? ""} ${info?.description ?? ""}`.trim() || "webgpu";
  }
  const gl = renderer.backend.gl;
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "webgl2";
}

// Reading one pixel back waits for the GL command stream to drain.
const pixel = new Uint8Array(4);
function readPixel(gl) {
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  return Promise.resolve();
}
