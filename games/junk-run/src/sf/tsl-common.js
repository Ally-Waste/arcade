// Shared TSL building blocks for the city's materials: the live sky/sun uniforms the light rig drives, hashing and
// noise, derivative bump mapping, filter-width anti-aliased lines and pulses, the terrain height under a fragment and
// the street-canyon sky occlusion. Ported from slop-sanfrancisco js/tsl-materials.js (MIT, see NOTICE.md).
import * as THREE from "three/webgpu";
import {
  Fn,
  abs,
  clamp,
  dot,
  float,
  floor,
  fract,
  fwidth,
  max,
  min,
  mix,
  normalView,
  positionView,
  positionWorld,
  sin,
  smoothstep,
  texture,
  uniform,
  vec2,
} from "three/tsl";


// Shared live uniforms controlled by lighting / time-of-day presets
const cityUniforms = {
  uSunColor: uniform(new THREE.Color(0xffca92)),
  uSkyTopColor: uniform(new THREE.Color(0x2c568c)),
  uSkyHorizonColor: uniform(new THREE.Color(0xebd1b5)),
  uSkySunDir: uniform(new THREE.Vector3(-0.66, 0.34, -0.67).normalize()),
  uInteriorGlow: uniform(0.78),
  uRoadWetness: uniform(0.38),
  uCanyonBounce: uniform(0.52)
};

// Fast deterministic 2D -> 1D hash in TSL
const hash2D = Fn(([p]) => {
  return fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
});

// Smooth 2D value noise in TSL
const noise2D = Fn(([p]) => {
  const pv = vec2(p).toVar();
  const i = floor(pv).toVar();
  const f = fract(pv).toVar();
  const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0))).toVar();
  const a = hash2D(i);
  const b = hash2D(i.add(vec2(1.0, 0.0)));
  const c = hash2D(i.add(vec2(0.0, 1.0)));
  const d = hash2D(i.add(vec2(1.0, 1.0)));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
});

/**
 * Mikkelsen's Surface-Gradient Hardware Derivative Bump Mapping (ported from CityGeneratorUtils.js)
 * Wrapped in Fn() so `height` is evaluated once into a scalar parameter before dFdx/dFdy!
 */
const bumpNormal = Fn(([height]) => {
  const h = float(height).toVar();
  const dpdx = positionView.dFdx();
  const dpdy = positionView.dFdy();
  const r1 = dpdy.cross(normalView);
  const r2 = normalView.cross(dpdx);
  const det = dpdx.dot(r1);
  const grad = det.sign().mul(h.dFdx().mul(r1).add(h.dFdy().mul(r2)));
  return det.abs().mul(normalView).sub(grad).normalize();
});

/**
 * Filter-Width Anti-Aliased Filled Band (ported from CityGenerator.js)
 * Wrapped in Fn() so NodeBuilder emits a single WGSL function instead of inlining fwidth trees.
 */
const lineAA = Fn(([coord, halfWidth]) => {
  const c = float(coord).toVar();
  const hw = float(halfWidth).toVar();
  const aa = fwidth(c).max(0.0001).toVar();
  const effHw = max(hw, aa.mul(0.5)).toVar();
  const cov = smoothstep(effHw.add(aa), effHw.sub(aa), abs(c));
  return cov.mul(min(float(1.0), hw.div(effHw)));
});

/**
 * Filter-Width Anti-Aliased Repeating Grid Line (ported from CityGenerator.js & SidewalkGenerator.js)
 */
const gridLine = Fn(([coord, period, halfWidth]) => {
  const p = float(period).toVar();
  const g = float(coord).div(p).toVar();
  const d = float(0.5).sub(abs(fract(g).sub(0.5))).toVar();
  const aa = fwidth(g).max(0.0001).toVar();
  const hw = float(halfWidth).div(p).toVar();
  const effHw = max(hw, aa.mul(0.5)).toVar();
  const cov = smoothstep(effHw.add(aa), effHw.sub(aa), d);
  return cov.mul(min(float(1.0), hw.div(effHw)));
});

/**
 * Box-Filtered Periodic Pulse: fraction of a footprint `w` wide around `x` where fract() lies in [a, b].
 * Exact anti-aliasing that settles to the mean coverage (b - a) once a period shrinks below a pixel, so facade grids
 * don't shimmer or moiré at distance & grazing angles. Pass the in-cell coordinate (fract) for precision.
 */
const filteredPulse = Fn(([x, a, b, w]) => {
  const p = float(x).toVar();
  const lo = float(a).toVar();
  const hi = float(b).toVar();
  const hw = max(float(w), 0.0001).mul(0.5).toVar();
  const integral = (t) => floor(t).mul(hi.sub(lo)).add(clamp(fract(t), lo, hi).sub(lo));
  return integral(p.add(hw)).sub(integral(p.sub(hw))).div(hw.mul(2.0));
});

/**
 * The terrain's height (js/terrain.js) under a world xz node, from a half-float copy of the height field (linear
 * filtering: ~6 cm steps at 100 m, plenty for shading). 0 before the terrain is loaded.
 */
let _groundTexture = null;
let T = null;
// The height field groundHeightNode samples: { heights, w, h, originX, originZ, cell }.
export function setGroundField(field) {
  T = field;
  _groundTexture = null;
}
export function groundHeightNode(xz) {
  if (!T) return float(0.0);
  if (!_groundTexture) {
    const half = new Uint16Array(T.heights.length);
    for (let k = 0; k < half.length; k++) half[k] = THREE.DataUtils.toHalfFloat(T.heights[k]);
    _groundTexture = new THREE.DataTexture(half, T.w, T.h, THREE.RedFormat, THREE.HalfFloatType);
    _groundTexture.magFilter = THREE.LinearFilter;
    _groundTexture.minFilter = THREE.LinearFilter;
    _groundTexture.generateMipmaps = false;
    _groundTexture.needsUpdate = true;
  }
  // texel centres sit on the samples: sample (i, j) at uv ((i + 0.5) / w, (j + 0.5) / h)
  const uvG = xz.sub(vec2(T.originX, T.originZ)).div(T.cell).add(0.5).div(vec2(T.w, T.h));
  return texture(_groundTexture, uvG).r;
}

/**
 * Occlusion-Aware Urban Canyon Sky Visibility (aoNode)
 * Models how street canyons occlude overhead sky irradiance near the street floor (0..65 m above the ground, which on
 * San Francisco's hills is the terrain under the fragment), opening up on upper tower shafts.
 */
const canyonSkyAONode = Fn(() => {
  const wp = positionWorld;
  const aboveGround = wp.y.sub(groundHeightNode(wp.xz));
  const heightOpenness = smoothstep(0.0, 68.0, aboveGround);
  const streetCrevice = smoothstep(0.0, 7.5, aboveGround).mul(0.22).add(0.78);
  return mix(float(0.44), float(1.0), heightOpenness).mul(streetCrevice);
});

export { cityUniforms, hash2D, noise2D, bumpNormal, lineAA, gridLine, filteredPulse, canyonSkyAONode };
