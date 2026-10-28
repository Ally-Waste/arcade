// Ports slop-sanfrancisco js/post-processing.js and the pass / MRT / SSR block of js/main.js (MIT, see NOTICE.md): one
// scene pass whose resolved depth composes the aerial fog (so fog does not depend on any material), then exposure,
// lens bloom and a scene-linear grade before the pipeline's ACES tone mapping and output colour transform.
// Per tier (gpu.js):
//   high  the scene pass writes normals and metalness / roughness too (MRT) for half-resolution screen-space
//         reflections, faded out with distance; bloom at half resolution
//   low   colour and depth only: fog and grade, no reflections, no bloom
// Changed from the source: golden-hour look only; normals and metalness / roughness are written at 8 bits a channel;
// the graph is rebuilt when the tier or the camera changes.
import * as THREE from "three/webgpu";
import {
  Fn,
  If,
  unpackRGBToNormal,
  packNormalToRGB,
  dot,
  float,
  getViewPosition,
  length,
  max,
  metalness,
  min,
  mix,
  mrt,
  normalView,
  normalize,
  output,
  pass,
  positionView,
  pow,
  roughness,
  sample,
  screenSize,
  screenUV,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { ssr } from "three/addons/tsl/display/SSRNode.js";
import { gpu } from "../gpu.js";

// Exposure and white balance belong to the camera; bloom stays selective so midtones keep their contrast.
const LOOK = { exposure: 1.04, contrast: 1.06, saturation: 1.02, balance: [1.045, 1.0, 0.955], bloom: 0.24, threshold: 1.2 };
const SSR_FLOOR = 0.08;
const TIERS = { high: { ssr: true, bloom: true }, low: { ssr: false, bloom: false } };

export function installPost(scene, fog) {
  const renderer = gpu.renderer;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  // Exposure is applied before bloom so its threshold follows the exposed image; the pipeline tone maps once.
  renderer.toneMappingExposure = 1.0;
  let built = null;
  gpu.pipeline = (_scene, camera) => {
    if (!built || built.camera !== camera || built.tier !== gpu.tier) {
      built?.pipeline.dispose();
      built = { camera, tier: gpu.tier, pipeline: new THREE.RenderPipeline(renderer, graph(scene, camera, fog, TIERS[gpu.tier], renderer)) };
    }
    built.pipeline.render();
  };
  gpu.resize = null;
}

function graph(scene, camera, fog, tier, renderer) {
  const scenePass = pass(scene, camera);
  let reflections = vec3(0);
  if (tier.ssr) {
    // The multisampled colour attachments only need resolving, never storing; SSR reads the stored depth.
    scenePass.renderTarget.storeMultisampledColorBuffer = false;
    // SSR skips pixels with zero metalness, so fading it out with distance spares the far facades.
    const ssrFade = smoothstep(360.0, 180.0, positionView.z.negate());
    const sceneMRT = mrt({ output, normal: packNormalToRGB(normalView), metalRough: vec2(metalness.mul(ssrFade), roughness) });
    sceneMRT.setBlendMode("normal", new THREE.BlendMode(THREE.MaterialBlending));
    sceneMRT.setBlendMode("metalRough", new THREE.BlendMode(THREE.MaterialBlending));
    scenePass.setMRT(sceneMRT);
    // Normals and metalness / roughness fit in 8 bits a channel, a third of the half-float bandwidth.
    scenePass.getTexture("normal").type = THREE.UnsignedByteType;
    scenePass.getTexture("metalRough").type = THREE.UnsignedByteType;
    const normalTexture = scenePass.getTextureNode("normal");
    const metalRough = scenePass.getTextureNode("metalRough");
    const sceneNormal = sample((uv) => unpackRGBToNormal(normalTexture.sample(uv)));
    // SSR traces every pixel with any metalness at all; the faint wet film on dry asphalt reflects too little to
    // pay for its ray.
    const ssrPass = ssr(scenePass.getTextureNode("output"), scenePass.getTextureNode("depth"), sceneNormal, {
      metalnessNode: metalRough.r.sub(SSR_FLOOR).max(0).div(1 - SSR_FLOOR),
      roughnessNode: metalRough.g,
      camera,
    });
    ssrPass.resolutionScale = 0.5;
    ssrPass.blurQuality = 1;
    ssrPass.maxDistance.value = 42;
    ssrPass.thickness.value = 0.85;
    ssrPass.quality.value = 0.35;
    ssrPass.intensity.value = 0.5;
    ssrPass.screenEdgeFadeBlack = true;
    reflections = ssrPass.rgb;
  }
  const sceneColor = scenePass.getTextureNode("output");
  const depth = scenePass.getTextureNode("depth");

  const inverseProjection = uniform(camera.projectionMatrixInverse);
  const cameraWorld = uniform(camera.matrixWorld);
  // The cleared depth is 0 with a reversed depth buffer and 1 without.
  const surface = renderer.reversedDepthBuffer ? depth.r.greaterThan(0) : depth.r.lessThan(1);
  const fogged = Fn(() => {
    const colour = sceneColor.rgb.add(reflections).toVar();
    const view = getViewPosition(screenUV, depth.r, inverseProjection);
    const world = cameraWorld.mul(vec4(view, 1)).xyz;
    const eye = cameraWorld.mul(vec4(0, 0, 0, 1)).xyz;
    // Surfaces fog by their resolved depth; the sky only takes the marine deck's horizon haze.
    If(surface, () => {
      const atmosphere = fog.aerialFog(world, eye);
      colour.assign(mix(colour, atmosphere.colour, atmosphere.amount));
    }).Else(() => {
      const elevation = normalize(world.sub(eye)).y;
      const horizon = float(1).sub(smoothstep(0.02, 0.3, elevation));
      colour.assign(mix(colour, vec3(0.7, 0.76, 0.8), fog.marine.mul(horizon).mul(0.95)));
    });
    return colour;
  })();
  const exposed = max(fogged, vec3(0)).mul(LOOK.exposure).mul(vec3(...LOOK.balance));

  let lit = exposed;
  if (tier.bloom) {
    // Only bloom's peak radiance is limited, scaling RGB together to keep lamp colours; the image keeps its range.
    const peak = max(max(exposed.r, exposed.g), exposed.b);
    const bloomPass = bloom(vec4(exposed.mul(float(8.0).div(max(peak, 8.0))), 1.0), LOOK.bloom, 0.4, LOOK.threshold);
    bloomPass.smoothWidth.value = 0.3;
    bloomPass.setResolutionScale(0.5);
    lit = exposed.add(bloomPass.rgb);
  }

  return Fn(() => {
    const colour = vec3(lit).toVar();
    const luma = dot(colour, vec3(0.2126, 0.7152, 0.0722)).toVar();
    // Cool shadows and warm highlights, multiplied rather than lifting the black level.
    const shadows = mix(vec3(0.965, 1.005, 1.045), vec3(1), smoothstep(0.02, 0.6, luma));
    const highlights = mix(vec3(1), vec3(1.035, 1.005, 0.965), smoothstep(0.6, 3.0, luma));
    colour.mulAssign(shadows.mul(highlights));
    // Contrast pivots on middle grey and scales RGB together.
    colour.mulAssign(pow(max(luma, 0.0001).div(0.18), float(LOOK.contrast - 1)));
    const grey = dot(colour, vec3(0.2126, 0.7152, 0.0722));
    const top = max(max(colour.r, colour.g), colour.b);
    const chroma = top.sub(min(min(colour.r, colour.g), colour.b));
    const vibrance = float(0.1).mul(float(1).sub(chroma.div(max(top, 0.0001))));
    colour.assign(max(mix(vec3(grey), colour, vibrance.add(LOOK.saturation)), vec3(0)));
    const aspect = screenSize.x.div(screenSize.y);
    const radius = length(screenUV.sub(0.5).mul(vec2(aspect, 1))).div(length(vec2(aspect, 1).mul(0.5)));
    return vec4(colour.mul(float(1).sub(smoothstep(0.35, 1.0, radius).mul(0.12))), 1.0);
  })();
}
