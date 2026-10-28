// Ports slop-sanfrancisco js/lighting.js (MIT, see NOTICE.md), golden hour only: a Preetham SkyMesh with clouds, the
// sky baked into a PMREM environment for image-based light, the r186 SunLight with its two-cascade shadow map, a
// hemisphere fill, the live uniforms the city's materials read (cityUniforms), and the sky-matched aerial fog that the
// post stack (sf/post.js) composes from depth. ?fog=clear|haze|marine picks the fog, as the source's settings do.
// Changed from the source: no time-of-day presets or night sky; the shadow cascades are sized per quality tier.
import * as THREE from "three/webgpu";
import { Fn, If, abs, clamp, exp, float, length, max, min, mix, normalize, pmremTexture, select, sin, smoothstep, uniform, vec3, vec4 } from "three/tsl";
import { SkyMesh } from "three/addons/objects/SkyMesh.js";
import { SunLight } from "three/addons/lights/SunLight.js";
import { SunLightNode } from "three/addons/lights/SunLightNode.js";
import { gpu } from "./gpu.js";
import { FILL, FOG, SKY, SUN } from "./look.js";
import { installPost } from "./sf/post.js";
import { cityUniforms } from "./sf/tsl-common.js";

// The city's materials read these with the light: lit windows, wet roads and the warm bounce in street canyons.
const CITY = { interiorGlow: 0.48, roadWetness: 0.12, canyonBounce: 0.52 };
// Per tier: shadow map size per cascade and the reach of the cascades at street level (it grows with altitude).
const SHADOWS = {
  high: { map: 3072, far: 300 },
  low: { map: 1536, far: 220 },
};
const FOGS = { clear: 0.25, haze: 1, marine: 0.35 };

export function createLighting(scene) {
  const renderer = gpu.renderer;
  renderer.library.addLight(SunLightNode, SunLight);
  const toward = new THREE.Vector3(...SUN.toward);

  // SkyMesh draws the whole sky, so the scene keeps no background: a colour there would clear the first shadow
  // cascade while the second renders.
  scene.background = null;
  scene.fog = null;
  const sky = new SkyMesh();
  sky.scale.setScalar(200000);
  sky.turbidity.value = SKY.turbidity;
  sky.rayleigh.value = SKY.rayleigh;
  sky.mieCoefficient.value = SKY.mieCoefficient;
  sky.mieDirectionalG.value = SKY.mieDirectionalG;
  sky.cloudScale.value = 0.00018;
  sky.cloudSpeed.value = 0.000015;
  sky.cloudCoverage.value = SKY.cloudCoverage;
  sky.cloudDensity.value = SKY.cloudDensity;
  sky.cloudElevation.value = 0.52;
  sky.sunPosition.value.copy(toward);
  // SkyMesh's raw radiance (EE = 1000) brought into the exposure-1 range
  const skyExposure = uniform(SKY.exposure);
  const rawSky = sky.material.colorNode;
  sky.material.colorNode = Fn(() => vec4(rawSky.rgb.mul(skyExposure), float(1.0)))();
  // With a reversed depth buffer the far plane is z = 0, where SkyMesh would put it at z = w.
  if (renderer.reversedDepthBuffer) {
    const rawVertex = sky.material.vertexNode;
    sky.material.vertexNode = Fn(() => {
      const pos = rawVertex.toVar();
      pos.z.assign(0.0);
      return pos;
    })();
  }
  scene.add(sky);

  // The sky without its sun disc, prefiltered into the environment map.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  sky.showSunDisc.value = 0;
  envScene.add(sky);
  const env = pmrem.fromScene(envScene, 0, 0.1, 100);
  sky.showSunDisc.value = 1;
  scene.add(sky);
  scene.environment = env.texture;
  scene.environmentIntensity = FILL.environment;

  // The sun shines from its position toward the origin; its shadow cascades fit themselves to the view each frame.
  const sun = new SunLight(SUN.colour, SUN.intensity);
  sun.position.copy(toward);
  sun.castShadow = true;
  sun.shadow.camera.near = 0.5;
  sun.shadow.normalBias = 0.05;
  scene.add(sun);
  const maxTexture = renderer.backend.device?.limits.maxTextureDimension2D ?? renderer.backend.gl?.getParameter(renderer.backend.gl.MAX_TEXTURE_SIZE) ?? 4096;
  let shadow;
  const fit = () => {
    shadow = SHADOWS[gpu.tier];
    const map = Math.min(shadow.map, Math.floor(maxTexture / 2));
    sun.shadow.mapSize.set(map, map);
  };
  fit();
  gpu.onTier(fit);

  scene.add(new THREE.HemisphereLight(FILL.sky, FILL.ground, FILL.intensity));

  cityUniforms.uSunColor.value.set(SUN.colour);
  cityUniforms.uSkyTopColor.value.set(SKY.top);
  cityUniforms.uSkyHorizonColor.value.set(SKY.horizon);
  cityUniforms.uSkySunDir.value.copy(toward);
  cityUniforms.uInteriorGlow.value = CITY.interiorGlow;
  cityUniforms.uRoadWetness.value = CITY.roadWetness;
  cityUniforms.uCanyonBounce.value = CITY.canyonBounce;

  const preset = new URLSearchParams(location.search).get("fog");
  const fogKind = preset in FOGS ? preset : "haze";
  const fog = {
    density: uniform(FOG.density * FOGS[fogKind]),
    height: uniform(FOG.height),
    marine: uniform(fogKind === "marine" ? 1 : 0),
    layerTop: uniform(200),
    time: uniform(0),
  };

  // Sky-matched aerial perspective: distant surfaces fade into the baked sky radiance just above the horizon in their
  // view direction (sun glow included), through a haze layer that thins with height. The marine preset integrates a
  // smooth 80 m deck over the west of the city instead.
  const aerialFog = (positionWorld, cameraPosition) => {
    const toFrag = positionWorld.sub(cameraPosition);
    const dist = length(toFrag);
    const dir = toFrag.div(max(dist, 0.001));
    const horizonDir = normalize(vec3(dir.x, max(dir.y, 0.015), dir.z));
    const colour = Fn(() => {
      const c = vec3(0.7, 0.76, 0.8).toVar();
      If(fog.marine.lessThan(0.5), () => {
        c.assign(pmremTexture(env.texture, horizonDir, float(0.3)).rgb);
      });
      return c;
    })();
    const amount = Fn(() => {
      const ya = max(positionWorld.y, 0.0);
      const yb = max(cameraPosition.y, 0.0);
      const dy = yb.sub(ya);
      const opticalDepth = float(0).toVar();
      If(fog.marine.greaterThan(0.5), () => {
        const primitive = (y) => {
          const lo = fog.layerTop.sub(40);
          const t = clamp(y.sub(lo).div(80), 0, 1).toVar();
          return min(y, lo).add(t.mul(float(1).sub(t.mul(t).mul(float(1).sub(t.mul(0.5))))).mul(80));
        };
        const layerMean = select(abs(dy).greaterThan(1), primitive(yb).sub(primitive(ya)).div(dy), float(1).sub(smoothstep(fog.layerTop.sub(40), fog.layerTop.add(40), ya)));
        const west = float(1).sub(smoothstep(-7000, -500, positionWorld.x.add(cameraPosition.x).mul(0.5)));
        const drift = sin(positionWorld.x.mul(0.0008).sub(fog.time.mul(0.018)))
          .mul(sin(positionWorld.z.mul(0.0011).add(fog.time.mul(0.005))))
          .mul(0.18)
          .add(0.82);
        const haze = fog.density.mul(dist).mul(float(900).div(yb.add(900)));
        opticalDepth.assign(dist.mul(layerMean).mul(mix(0.0015, 0.006, west)).mul(drift).add(haze.mul(haze)));
      }).Else(() => {
        const H = fog.height;
        const ea = exp(ya.div(H).negate());
        const eb = exp(yb.div(H).negate());
        const meanDensity = select(abs(dy).greaterThan(1.0), ea.sub(eb).mul(H).div(dy), ea);
        const tau = fog.density.mul(dist).mul(meanDensity);
        opticalDepth.assign(tau.mul(tau));
      });
      return float(1).sub(exp(opticalDepth.negate()));
    })();
    return { colour, amount };
  };
  installPost(scene, { aerialFog, marine: fog.marine });

  return {
    update(camera, groundAt) {
      const t = performance.now() / 1000;
      fog.time.value = t;
      fog.layerTop.value = 200 + Math.sin(t * 0.006) * 40;
      // Inside the marine deck the sun dims.
      const within = fog.marine.value > 0.5 ? 1 - Math.max(0, Math.min(1, (camera.position.y - fog.layerTop.value + 40) / 80)) : 0;
      sun.intensity = SUN.intensity * (1 - within * 0.68);
      sky.showSunDisc.value = 1 - within * 0.8;
      // The cascades split [near, far] between uniform and logarithmic; keep far short at street level so the near
      // cascade stays sharp, and reach farther with altitude above the ground under the camera.
      const altitude = Math.max(0, camera.position.y - groundAt(camera.position.x, camera.position.z));
      sun.shadow.camera.far = Math.max(shadow.far, Math.min(720, shadow.far - 40 + altitude * 1.6));
    },
  };
}
