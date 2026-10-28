// One of three renderers, picked by ?renderer=: "webgl" (WebGLRenderer, the default), "webgpu" (WebGPURenderer on
// its WebGPU backend, falling back to WebGL2 where WebGPU is missing) or "webgpu-gl" (WebGPURenderer forced onto its
// WebGL2 backend). Only "webgl" draws the art: the city's shader patches and the post stack are WebGL only, so the
// WebGPU paths stay as measurement switches. finish() resolves once the GPU has done all submitted work.
//
// Two quality tiers on WebGL, picked by ?quality=high|low or from the GPU, and dropped from high to low on its own
// when frames run long:
//   high  composer: multisampled HDR render, GTAO, bloom, ACES output; 1.5× DPR cap; 4096² shadow map.
//   low   direct render with hardware multisampling; DPR 1; 2048² shadow map over a shorter range.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { gpu } from "./gpu.js";

export const RENDERERS = ["webgl", "webgpu", "webgpu-gl"];
// GPUs that start on the low tier: integrated and mobile parts, and software rasterisers.
const WEAK_GPU = /intel|iris|uhd|hd graphics|mali|adreno|powervr|swiftshader|llvmpipe|radeon\(tm\) graphics|vega \d+ graphics/i;
const DPR = { high: 1.5, low: 1 };
// Frames slower than this, at the median over SLOW_FRAMES, drop high to low.
const SLOW_MS = 19.5;
const SLOW_FRAMES = 240;

export async function createRenderer(kind) {
  if (kind === "webgl") return webgl();
  const { WebGPURenderer } = await import("three/webgpu");
  const renderer = new WebGPURenderer({ antialias: true, powerPreference: "high-performance", forceWebGL: kind === "webgpu-gl" });
  configure(renderer);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  await renderer.init();
  const backend = renderer.backend.isWebGPUBackend ? "webgpu" : "webgl2";
  gpu.renderer = renderer;
  return {
    renderer,
    backend,
    render: (scene, camera) => renderer.render(scene, camera),
    setSize: (w, h) => renderer.setSize(w, h),
    stats: () => ({ draws: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles }),
    finish: () => (backend === "webgpu" ? renderer.backend.device.queue.onSubmittedWorkDone() : readPixel(renderer.backend.gl)),
    device: () => {
      const info = renderer.backend.device?.adapterInfo;
      return backend === "webgpu" ? `${info?.vendor ?? ""} ${info?.architecture ?? ""}`.trim() || "webgpu" : "webgl2 via WebGPURenderer";
    },
  };
}

function webgl() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  configure(renderer);
  // The composer renders several times a frame, so counts are reset once per frame here instead.
  renderer.info.autoReset = false;
  const gl = renderer.getContext();
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const device = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unknown";
  const asked = new URLSearchParams(location.search).get("quality");
  gpu.renderer = renderer;
  gpu.device = device;
  gpu.setTier(asked === "low" || asked === "high" ? asked : WEAK_GPU.test(device) || navigator.hardwareConcurrency <= 4 ? "low" : "high");
  const pinned = asked === "low" || asked === "high";

  let post = null;
  let size = [innerWidth, innerHeight];
  const build = (scene, camera) => {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    const composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    const ao = new GTAOPass(scene, camera, 1, 1);
    ao.output = GTAOPass.OUTPUT.Default;
    ao.blendIntensity = 0.75;
    ao.updateGtaoMaterial({ radius: 2.2, thickness: 2, distanceExponent: 1.5, scale: 1.1, samples: 12, distanceFallOff: 1 });
    ao.updatePdMaterial({ radius: 4, rings: 2, samples: 12 });
    composer.addPass(ao);
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.5, 1.05);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    return { composer, ao, bloom, scene, camera };
  };
  const applySize = () => {
    const [w, h] = size;
    renderer.setPixelRatio(Math.min(devicePixelRatio, DPR[gpu.tier]));
    renderer.setSize(w, h);
    if (!post) return;
    post.composer.setPixelRatio(renderer.getPixelRatio());
    post.composer.setSize(w, h);
    const r = renderer.getPixelRatio() * 0.6;
    post.ao.setSize(Math.round(w * r), Math.round(h * r));
    post.bloom.resolution.set(Math.round(w * 0.5), Math.round(h * 0.5));
  };
  gpu.onTier(applySize);

  let last = 0;
  const intervals = [];
  return {
    renderer,
    backend: "webgl2",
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
      if (gpu.tier === "low") return renderer.render(scene, camera);
      if (!post || post.scene !== scene || post.camera !== camera) {
        post = build(scene, camera);
        applySize();
      }
      post.composer.render();
    },
    setSize(w, h) {
      size = [w, h];
      applySize();
    },
    stats: () => ({ draws: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
    finish: () => readPixel(gl),
    device: () => device,
  };
}

// Reading one pixel back waits for the GL command stream to drain.
const pixel = new Uint8Array(4);
function readPixel(gl) {
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  return Promise.resolve();
}

function configure(renderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
}
