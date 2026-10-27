// One of three renderers, picked by ?renderer=: "webgl" (WebGLRenderer, the default), "webgpu" (WebGPURenderer on
// its WebGPU backend, falling back to WebGL2 where WebGPU is missing) or "webgpu-gl" (WebGPURenderer forced onto its
// WebGL2 backend). The scene only uses stock materials so it draws the same on all three. The WebGPU build of three
// is only fetched when asked for. finish() resolves once the GPU has done all submitted work, for timing a frame.
import * as THREE from "three";

export const RENDERERS = ["webgl", "webgpu", "webgpu-gl"];

export async function createRenderer(kind) {
  if (kind === "webgl") {
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    configure(renderer);
    return {
      renderer,
      backend: "webgl2",
      stats: () => ({ draws: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
      finish: () => readPixel(renderer.getContext()),
      device: () => {
        const gl = renderer.getContext();
        const info = gl.getExtension("WEBGL_debug_renderer_info");
        return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unknown";
      },
    };
  }
  const { WebGPURenderer } = await import("three/webgpu");
  const renderer = new WebGPURenderer({ antialias: true, powerPreference: "high-performance", forceWebGL: kind === "webgpu-gl" });
  configure(renderer);
  await renderer.init();
  const backend = renderer.backend.isWebGPUBackend ? "webgpu" : "webgl2";
  return {
    renderer,
    backend,
    stats: () => ({ draws: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles }),
    finish: () => (backend === "webgpu" ? renderer.backend.device.queue.onSubmittedWorkDone() : readPixel(renderer.backend.gl)),
    device: () => {
      const info = renderer.backend.device?.adapterInfo;
      return backend === "webgpu" ? `${info?.vendor ?? ""} ${info?.architecture ?? ""}`.trim() || "webgpu" : "webgl2 via WebGPURenderer";
    },
  };
}

// Reading one pixel back waits for the GL command stream to drain.
const pixel = new Uint8Array(4);
function readPixel(gl) {
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  return Promise.resolve();
}

function configure(renderer) {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
}
