// Ports slop-sanfrancisco js/tsl-materials.js (MIT, see NOTICE.md): the ground's TSL materials. The roadway asphalt
// (createRoadSurfaceMaterial) worn into the terrain surface by the ground mask (createTerrainMaterial), the concrete
// sidewalk flags (createSidewalkMaterial), the granite curb (createCurbMaterial), the park lawn
// (createParkLawnMaterial) and the bay (createWaterMaterial with its FFT wave texture).
// Changed from the source: the sidewalk, curb and lawn shade one curb-island material (islandMaterial), the curb on
// faces that are not level and the lawn on park blocks, so an island cell is one draw. The roadway
// drops Times Square's neon puddle tint; the water drops the park ponds, the Golden Gate chop and the night skyline
// reflection, none of which are in this box.
import * as THREE from "three/webgpu";
import {
  Fn,
  abs,
  attribute,
  cameraPosition,
  cameraViewMatrix,
  clamp,
  color,
  dot,
  float,
  floor,
  fract,
  fwidth,
  length,
  max,
  mix,
  normalWorldGeometry,
  normalize,
  positionWorld,
  pow,
  sin,
  smoothstep,
  specularColor,
  specularColorBlended,
  specularF90,
  step,
  texture,
  time,
  vec2,
  vec3,
  vec4,
  metalness,
  diffuseColor,
} from "three/tsl";
import { bumpNormal, canyonSkyAONode, cityUniforms, gridLine, hash2D, noise2D } from "./tsl-common.js";

function roadPuddleField(wx, wz) {
  const nMacro = noise2D(vec2(wx.mul(0.095), wz.mul(0.075)));
  const nMid = noise2D(vec2(wx.mul(0.25).add(19.4), wz.mul(0.22).add(11.8)));
  const nDetail = noise2D(vec2(wx.mul(0.68).sub(7.3), wz.mul(0.68).add(29.1)));
  return nMacro.mul(0.52).add(nMid.mul(0.34)).add(nDetail.mul(0.14));
}

// Wetness masks over a puddle field, driven by cityUniforms.uRoadWetness: x = damp stains, y = standing water,
// z = wet film over everything. `drainage` raises the water line for better-drained surfaces such as the flags.
function roadWetMasks(field, drainage = 0.0) {
  const w = cityUniforms.uRoadWetness;
  const level = mix(float(0.86), float(0.56), clamp(w.sub(0.1).div(0.55), 0.0, 1.0)).add(drainage);
  const damp = smoothstep(level.sub(0.09), level.sub(0.015), field);
  const puddle = smoothstep(level, level.add(0.022), field).mul(smoothstep(0.1, 0.22, w));
  const film = smoothstep(0.2, 0.8, w);
  return vec3(damp, puddle, film);
}

// The roadway asphalt: two-scale aggregate grit, patchwork pours, oily stains and tar seams, scattered manholes, and
// wetness that darkens it, makes it glossy and fills puddles (water's Fresnel rides on metalness so SSR weights it).
function createRoadSurfaceMaterial() {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0.24, roughness: 0.48 });
  const cAsphaltDark = color(0x2b2e33);
  const cAsphaltLight = color(0x464a51);
  const cManhole = color(0x4a433c);

  const wet = roadWetMasks(roadPuddleField(positionWorld.x, positionWorld.z));
  const damp = wet.x;
  const puddle = wet.y;
  const film = wet.z;
  // World size of a pixel: fine texture settles to its mean before it can alias at grazing angles or from the air
  const pixelSize = length(fwidth(positionWorld.xz));
  const viewDir = normalize(cameraPosition.sub(positionWorld));
  const waterFresnel = pow(float(1.0).sub(clamp(viewDir.y, 0.0, 1.0)), 5.0).mul(0.98).add(0.02);

  mat.aoNode = canyonSkyAONode();

  mat.colorNode = Fn(() => {
    const wx = positionWorld.x;
    const wz = positionWorld.z;
    const camDist = length(positionWorld.sub(cameraPosition));
    const detail = smoothstep(240.0, 22.0, camDist);
    const microAggregate = mix(float(0.5), noise2D(vec2(wx.mul(16.0), wz.mul(16.0))), smoothstep(0.06, 0.02, pixelSize));
    const fineGrain = mix(float(0.5), noise2D(vec2(wx.mul(3.2), wz.mul(3.2))), smoothstep(0.4, 0.12, pixelSize));
    const patchNoise = noise2D(vec2(wx.mul(0.18), wz.mul(0.18)));
    const oilyStain = smoothstep(0.52, 0.84, noise2D(vec2(wx.mul(0.42), wz.mul(0.42)))).mul(detail);
    const tarSeam = float(1.0).sub(smoothstep(0.0, 0.04, abs(patchNoise.sub(0.52)))).mul(0.42).mul(detail);
    const baseAsphalt = mix(cAsphaltDark, cAsphaltLight, fineGrain.mul(0.36).add(microAggregate.mul(0.22)).add(patchNoise.mul(0.26)))
      .mul(float(1.0).sub(oilyStain.mul(0.32)))
      .mul(float(1.0).sub(tarSeam));
    // Cast-iron manhole covers, one 14 m cell in three
    const mhCell = floor(vec2(wx, wz).div(14.0));
    const mhCentre = mhCell.add(vec2(hash2D(mhCell.add(13.7)), hash2D(mhCell.add(29.1))).mul(0.6).add(0.2)).mul(14.0);
    const mhDist = length(vec2(wx, wz).sub(mhCentre));
    const isManhole = float(1.0).sub(smoothstep(0.52, 0.6, mhDist)).mul(step(0.66, hash2D(mhCell))).mul(detail);
    const mhRings = sin(mhDist.mul(36.0)).mul(0.15).add(0.85);
    const wetDarkening = mix(mix(float(1.0), float(0.72), damp), float(0.6), puddle).mul(mix(float(1.0), float(0.8), film));
    return mix(baseAsphalt, cManhole.mul(mhRings), isManhole).mul(wetDarkening);
  })();

  mat.roughnessNode = Fn(() => {
    const microRough = mix(float(0.04), noise2D(positionWorld.xz.mul(12.0)).mul(0.08), smoothstep(0.08, 0.03, pixelSize));
    const wetRough = mix(float(0.9).add(microRough), float(0.38), max(film.mul(0.9), damp.mul(0.8)));
    return mix(wetRough, float(0.1), puddle);
  })();

  mat.metalnessNode = clamp(waterFresnel.mul(1.6), 0.0, 0.85).mul(max(puddle, film.mul(0.6)));

  // Footprint-gated aggregate relief, flattened inside standing water so reflections stay crisp
  mat.normalNode = Fn(() => {
    const wx = positionWorld.x;
    const wz = positionWorld.z;
    const coarseFade = smoothstep(0.08, 0.025, pixelSize);
    const fineFade = smoothstep(0.02, 0.006, pixelSize).mul(float(1.0).sub(film.mul(0.6)));
    const coarseGrit = noise2D(vec2(wx.mul(8.5), wz.mul(8.5))).sub(0.5).mul(0.0032).mul(coarseFade);
    const fineGrit = noise2D(vec2(wx.mul(36.0), wz.mul(36.0))).sub(0.5).mul(0.0016).mul(fineFade);
    return bumpNormal(coarseGrit.add(fineGrit).mul(float(1.0).sub(puddle)));
  })();

  mat.emissiveNode = Fn(() => {
    const roadFresnel = pow(clamp(float(1.0).sub(abs(viewDir.y)), 0.0, 1.0), 2.3);
    const skyMirror = mix(cityUniforms.uSkyHorizonColor, cityUniforms.uSkyTopColor, 0.4).mul(0.1);
    return skyMirror.mul(max(puddle, film.mul(0.35))).mul(roadFresnel).mul(cityUniforms.uInteriorGlow).mul(0.07);
  })();

  return mat;
}

// The four mask cells around a fragment, read nearest-neighbour, and their bilinear weights. share(test) sums the
// weights of the cells whose class passes `test`; sharpen(s) turns a share into a class border about a pixel wide.
// `mask`: { originX, originZ, cell, w, h } with `maskTexture` its R8 DataTexture.
function maskCells(maskTexture, mask) {
  const size = vec2(mask.w, mask.h);
  const p = positionWorld.xz.sub(vec2(mask.originX, mask.originZ)).div(mask.cell).sub(0.5);
  const base = floor(p);
  const f = fract(p);
  const sampleClass = (dx, dz) => floor(texture(maskTexture, base.add(vec2(dx + 0.5, dz + 0.5)).div(size)).r.mul(255.0).add(0.5));
  const cells = [
    [sampleClass(0, 0), float(1.0).sub(f.x).mul(float(1.0).sub(f.y))],
    [sampleClass(1, 0), f.x.mul(float(1.0).sub(f.y))],
    [sampleClass(0, 1), float(1.0).sub(f.x).mul(f.y)],
    [sampleClass(1, 1), f.x.mul(f.y)],
  ];
  const share = (test) => cells.map(([c, w]) => test(c).mul(w)).reduce((a, b) => a.add(b));
  const sharpen = (s) => {
    const aa = max(fwidth(s), 0.0001);
    return smoothstep(float(0.5).sub(aa), float(0.5).add(aa), s);
  };
  return { cells, share, sharpen };
}
const isClass = (k) => (c) => float(1.0).sub(step(0.5, abs(c.sub(k))));

// The terrain surface: asphalt wherever the ground mask says roadway (and sidewalk, which lies under the curb
// islands' slabs), blended into lawn, sand, rock or the stone seawall elsewhere. Class borders are sharpened to about
// a pixel with fwidth, crisp up close and a blend in the distance.
export function createTerrainMaterial(maskTexture, mask) {
  const mat = createRoadSurfaceMaterial();
  const asphaltColor = mat.colorNode;
  const asphaltRoughness = mat.roughnessNode;
  const asphaltMetalness = mat.metalnessNode;
  const asphaltEmissive = mat.emissiveNode;

  const cSidewalk = color(0x8e8d85);
  const cLawn = color(0x4d6a2c);
  const cSand = color(0xc8b58e);
  const cRock = color(0x6f6556);
  const cSeawall = color(0x5f5b54);
  const classColor = (c) =>
    cSidewalk.mul(isClass(1)(c)).add(cLawn.mul(isClass(2)(c))).add(cSand.mul(isClass(3)(c))).add(cRock.mul(isClass(4)(c))).add(cSeawall.mul(isClass(5)(c)));
  const { cells, share, sharpen } = maskCells(maskTexture, mask);
  const paved = (c) => float(1.0).sub(step(1.5, c));
  const asphalt = sharpen(share(paved));
  const other = cells.map(([c, w]) => [c, w.mul(step(1.5, c))]);
  const otherWeight = other.map(([, w]) => w).reduce((a, b) => a.add(b));
  const otherColor = other
    .map(([c, w]) => classColor(c).mul(w))
    .reduce((a, b) => a.add(b))
    .div(max(otherWeight, 0.0001));
  const tone = noise2D(positionWorld.xz.mul(0.35)).mul(0.2).add(noise2D(positionWorld.xz.mul(2.1)).mul(0.08)).add(0.86);

  mat.colorNode = mix(otherColor.mul(tone), asphaltColor, asphalt);
  mat.roughnessNode = mix(float(0.92), asphaltRoughness, asphalt);
  mat.metalnessNode = asphaltMetalness.mul(asphalt);
  mat.emissiveNode = asphaltEmissive.mul(asphalt);
  return mat;
}

// Concrete sidewalk flags with anti-aliased 1.5 m scored joints, groove relief, per-flag tone and damp patches.
function sidewalkNodes() {
  const cConcreteA = color(0x8e8d85);
  const cConcreteB = color(0x73726b);
  const swField = noise2D(vec2(positionWorld.x.mul(0.14).add(7.4), positionWorld.z.mul(0.14).sub(13.1)))
    .mul(0.65)
    .add(noise2D(vec2(positionWorld.x.mul(0.38), positionWorld.z.mul(0.38))).mul(0.35));
  const swWet = roadWetMasks(swField, 0.06);
  const swPuddle = swWet.y.mul(smoothstep(0.5, 0.9, normalWorldGeometry.y));
  const swFresnel = pow(float(1.0).sub(clamp(normalize(cameraPosition.sub(positionWorld)).y, 0.0, 1.0)), 5.0).mul(0.98).add(0.02);
  const pixelSize = length(fwidth(positionWorld.xz));

  const colorNode = Fn(() => {
    const wx = positionWorld.x;
    const wz = positionWorld.z;
    const detail = smoothstep(190.0, 16.0, length(positionWorld.sub(cameraPosition)));
    const panel = 1.5;
    const panelHash = hash2D(floor(vec2(wx.div(panel), wz.div(panel))));
    const tone = noise2D(vec2(wx.mul(0.48), wz.mul(0.48)));
    const grit = noise2D(vec2(wx.mul(14.0), wz.mul(14.0))).sub(0.5).mul(0.08).mul(detail).mul(smoothstep(0.07, 0.02, pixelSize));
    const joints = max(gridLine(wx, panel, 0.042), gridLine(wz, panel, 0.042)).mul(detail);
    const baseConcrete = mix(cConcreteB, cConcreteA, tone)
      .mul(panelHash.sub(0.5).mul(0.16).add(1.0))
      .add(grit)
      .mul(mix(float(1.0), float(0.72), max(swWet.x, swPuddle)))
      .mul(mix(float(1.0), float(0.8), swWet.z));
    return baseConcrete.mul(float(1.0).sub(joints.mul(0.45)));
  })();

  const roughnessNode = Fn(() => {
    const panelHash = hash2D(floor(vec2(positionWorld.x.div(1.5), positionWorld.z.div(1.5))));
    const wetRough = mix(float(0.9).sub(panelHash.mul(0.06)), float(0.55), max(swWet.z, swWet.x.mul(0.7)));
    return mix(wetRough, float(0.2), swPuddle);
  })();

  const metalnessNode = clamp(swFresnel.mul(1.6), 0.0, 0.85).mul(max(swPuddle, swWet.z.mul(0.3)));

  const height = Fn(() => {
    const wx = positionWorld.x;
    const wz = positionWorld.z;
    const detail = smoothstep(140.0, 14.0, length(positionWorld.sub(cameraPosition)));
    const joints = max(gridLine(wx, 1.5, 0.042), gridLine(wz, 1.5, 0.042));
    const grain = noise2D(vec2(wx.mul(4.5), wz.mul(4.5))).sub(0.5).mul(0.003);
    return grain.sub(joints.mul(0.012)).mul(detail).mul(float(1.0).sub(swPuddle));
  })();

  return { colorNode, roughnessNode, metalnessNode, height };
}

// Dressed granite curbstone: cool grey flamed granite with 1.5 m segment joints and a grimier road-facing face.
function curbNodes() {
  const colorNode = Fn(() => {
    const wx = positionWorld.x;
    const wz = positionWorld.z;
    const detail = smoothstep(180.0, 16.0, length(positionWorld.sub(cameraPosition)));
    const tone = noise2D(vec2(wx.mul(0.6), wz.mul(0.6)));
    const speckle = noise2D(vec2(wx.mul(18.0), wz.mul(18.0))).sub(0.5).mul(0.06).mul(detail);
    const stone = mix(color(0x4c4c45), color(0x63635a), tone).add(speckle);
    const joints = max(gridLine(wx, 1.5, 0.038), gridLine(wz, 1.5, 0.038)).mul(detail);
    const topFace = smoothstep(0.5, 0.85, normalWorldGeometry.y);
    const wetFilm = smoothstep(0.2, 0.8, cityUniforms.uRoadWetness);
    return mix(stone.mul(0.68), stone, topFace).mul(float(1.0).sub(joints.mul(0.42))).mul(mix(float(1.0), float(0.78), wetFilm));
  })();
  const roughnessNode = mix(float(0.72), float(0.5), smoothstep(0.2, 0.8, cityUniforms.uRoadWetness));
  const height = Fn(() => {
    const detail = smoothstep(120.0, 12.0, length(positionWorld.sub(cameraPosition)));
    return noise2D(vec2(positionWorld.x.mul(5.5), positionWorld.z.mul(5.5))).sub(0.5).mul(0.0022).mul(detail);
  })();
  return { colorNode, roughnessNode, metalnessNode: float(0.06), height };
}

// Park turf: multi-octave grass, clover and mowing stripes.
function lawnNodes() {
  const cGrassDeep = color(0x224c20);
  const cGrassMid = color(0x36682c);
  const cGrassSun = color(0x6b9c3e);
  const colorNode = Fn(() => {
    const wp = positionWorld.xz;
    const macroPatch = noise2D(wp.mul(0.06));
    const midClover = noise2D(wp.mul(0.35));
    const microBlade = noise2D(wp.mul(3.8));
    const mowStripe = sin(wp.x.mul(0.55).add(wp.y.mul(0.25))).mul(0.5).add(0.5);
    const baseLawn = mix(cGrassDeep, cGrassMid, macroPatch.mul(0.45).add(midClover.mul(0.35)).add(mowStripe.mul(0.2)));
    return mix(baseLawn, cGrassSun, microBlade.mul(0.38));
  })();
  const height = Fn(() => {
    const detail = smoothstep(85.0, 10.0, length(positionWorld.sub(cameraPosition)));
    return noise2D(positionWorld.xz.mul(7.5)).sub(0.5).mul(0.008).mul(detail);
  })();
  return { colorNode, roughnessNode: float(0.86), metalnessNode: float(0.0), height };
}

// A curb island: the sidewalk on its level top (lawn on park blocks, from the `lawn` vertex attribute), the granite
// curb on its faces. Grass is a canopy of blades, not a flat dielectric, so its specular is weakened and its grazing
// rise capped.
export function islandMaterial() {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0.0, roughness: 0.88 });
  const walk = sidewalkNodes();
  const curb = curbNodes();
  const turf = lawnNodes();
  const face = float(1.0).sub(smoothstep(0.5, 0.85, normalWorldGeometry.y));
  const lawn = attribute("lawn", "float").mul(float(1.0).sub(face)).toVar();
  const pick = (k) => mix(mix(walk[k], turf[k], lawn), curb[k], face);
  mat.aoNode = canyonSkyAONode();
  mat.colorNode = pick("colorNode");
  mat.roughnessNode = pick("roughnessNode");
  mat.metalnessNode = pick("metalnessNode");
  mat.normalNode = bumpNormal(pick("height"));
  mat.setupSpecular = function () {
    specularColor.assign(mix(vec3(0.04), vec3(0.025), lawn));
    specularColorBlended.assign(mix(mix(vec3(0.04), diffuseColor.rgb, metalness), vec3(0.025), lawn));
    specularF90.assign(mix(float(1.0), float(0.3), lawn));
  };
  return mat;
}

// Concrete pier decks.
export const pierMaterial = () => new THREE.MeshStandardNodeMaterial({ color: 0x8c8880, roughness: 0.8, metalness: 0.04 });

// A 256 x 256 LEAN wave texture from an FFT-synthesised directional spectrum: rg = mean slope, b = mean squared slope,
// a = height, with box-filtered mipmaps so the slope variance under a pixel footprint survives into roughness.
let waveTexture = null;
function fft2DInverse(re, im, n) {
  const ar = new Float64Array(n);
  const ai = new Float64Array(n);
  const fft1D = () => {
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        let t = ar[i];
        ar[i] = ar[j];
        ar[j] = t;
        t = ai[i];
        ai[i] = ai[j];
        ai[j] = t;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1;
      const wr = Math.cos((2 * Math.PI) / len);
      const wi = Math.sin((2 * Math.PI) / len);
      for (let i = 0; i < n; i += len) {
        let cr = 1;
        let ci = 0;
        for (let k = 0; k < half; k++) {
          const a = i + k;
          const b = a + half;
          const tr = ar[b] * cr - ai[b] * ci;
          const ti = ar[b] * ci + ai[b] * cr;
          ar[b] = ar[a] - tr;
          ai[b] = ai[a] - ti;
          ar[a] += tr;
          ai[a] += ti;
          const nr = cr * wr - ci * wi;
          ci = cr * wi + ci * wr;
          cr = nr;
        }
      }
    }
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const idx = pass === 0 ? r * n + c : c * n + r;
        ar[c] = re[idx];
        ai[c] = im[idx];
      }
      fft1D();
      for (let c = 0; c < n; c++) {
        const idx = pass === 0 ? r * n + c : c * n + r;
        re[idx] = ar[c];
        im[idx] = ai[c];
      }
    }
  }
}

function getWaterWaveTexture() {
  if (waveTexture) return waveTexture;
  const N = 256;
  const size = N * N;
  let seed = 0x2f6b9d1;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gRe = new Float64Array(size);
  const gIm = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    const r = Math.sqrt(-2 * Math.log(Math.max(rand(), 1e-9)));
    const a = 2 * Math.PI * rand();
    gRe[i] = r * Math.cos(a);
    gIm[i] = r * Math.sin(a);
  }
  const sRe = new Float64Array(size);
  const sIm = new Float64Array(size);
  const hRe = new Float64Array(size);
  const hIm = new Float64Array(size);
  const kPeak = 5.0;
  const kCut = 56.0;
  const windU = Math.cos(0.3);
  const windV = Math.sin(0.3);
  for (let y = 0; y < N; y++) {
    const ky = y < N / 2 ? y : y - N;
    for (let x = 0; x < N; x++) {
      const kx = x < N / 2 ? x : x - N;
      const k = Math.hypot(kx, ky);
      if (k < 1 || k > N / 2 - 2) continue;
      const c = (kx * windU + ky * windV) / k;
      const spread = 0.22 + c * c;
      const amp = Math.sqrt(spread * Math.exp(-1.25 * (kPeak / k) ** 2 - (k / kCut) ** 2)) / (k * k);
      const i = y * N + x;
      const m = ((N - y) % N) * N + ((N - x) % N); // -k: H(-k) = conj(H(k)) keeps both fields real
      const aRe = (gRe[i] + gRe[m]) * amp;
      const aIm = (gIm[i] - gIm[m]) * amp;
      hRe[i] = aRe;
      hIm[i] = aIm;
      sRe[i] = -kx * aIm - ky * aRe;
      sIm[i] = kx * aRe - ky * aIm;
    }
  }
  fft2DInverse(sRe, sIm, N);
  fft2DInverse(hRe, hIm, N);
  let s2 = 0;
  let h2 = 0;
  for (let i = 0; i < size; i++) {
    s2 += sRe[i] * sRe[i] + sIm[i] * sIm[i];
    h2 += hRe[i] * hRe[i];
  }
  const sNorm = 1 / Math.sqrt(s2 / size);
  const hNorm = 1 / Math.sqrt(h2 / size);
  let w = N;
  let level = new Float32Array(size * 4);
  for (let i = 0; i < size; i++) {
    const sx = sRe[i] * sNorm;
    const sy = sIm[i] * sNorm;
    level[i * 4] = sx;
    level[i * 4 + 1] = sy;
    level[i * 4 + 2] = sx * sx + sy * sy;
    level[i * 4 + 3] = hRe[i] * hNorm;
  }
  const toHalf = THREE.DataUtils.toHalfFloat;
  const mipmaps = [];
  for (;;) {
    const data = new Uint16Array(level.length);
    for (let i = 0; i < level.length; i++) data[i] = toHalf(level[i]);
    mipmaps.push({ data, width: w, height: w });
    if (w === 1) break;
    const h = w >> 1;
    const next = new Float32Array(h * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < h; x++)
        for (let c = 0; c < 4; c++) {
          const a = (2 * y * w + 2 * x) * 4 + c;
          next[(y * h + x) * 4 + c] = 0.25 * (level[a] + level[a + 4] + level[a + w * 4] + level[a + w * 4 + 4]);
        }
    level = next;
    w = h;
  }
  const tex = new THREE.DataTexture(mipmaps[0].data, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.mipmaps = mipmaps;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  waveTexture = tex;
  return tex;
}

// The bay: wave normals from four rotated, scaled and drifting samples of the wave texture whose energy follows
// drifting wind patches; the slope variance under each pixel becomes GGX roughness, so crisp chop near the piers turns
// into a soft glitter path toward the horizon. Murky estuary body colour; metalness carries the water's Fresnel.
export function createWaterMaterial() {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0.0, roughness: 0.25 });
  const waveTex = getWaterWaveTexture();
  // [tile size (m), rotation (rad), RMS slope]: incommensurate scales and angles so no pattern repeats
  const LAYERS = [
    [61.0, 0.0, 0.052],
    [23.3, 1.93, 0.06],
    [8.7, 4.07, 0.064],
    [3.3, 2.71, 0.064],
  ];
  const waves = Fn(() => {
    const p = positionWorld.xz;
    const t = time;
    const gustA = noise2D(p.mul(0.0047).add(vec2(t.mul(0.011), t.mul(-0.007))));
    const gustB = noise2D(p.mul(0.0135).add(vec2(t.mul(-0.009), t.mul(0.013))).add(31.7));
    const gust = smoothstep(0.18, 0.82, gustA.mul(0.62).add(gustB.mul(0.38)));
    const energy = mix(float(0.45), float(1.3), gust).toVar();
    const slope = vec2(0.0, 0.0).toVar();
    const variance = energy.mul(energy).mul(0.0022).toVar(); // capillary ripples, always below a pixel
    const crest = float(0.0).toVar();
    for (const [L, rot, sigma] of LAYERS) {
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      const speed = (0.8 * Math.sqrt(L / 9)) / L;
      const uvw = vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c)))
        .div(L)
        .add(vec2(Math.cos(0.3) * speed, Math.sin(0.3) * speed).mul(t));
      const smp = texture(waveTex, uvw);
      const amp = energy.mul(sigma);
      slope.addAssign(vec2(smp.x.mul(c).add(smp.y.mul(s)), smp.y.mul(c).sub(smp.x.mul(s))).mul(amp));
      variance.addAssign(max(smp.z.sub(dot(smp.xy, smp.xy)), 0.0).mul(amp.mul(amp)));
      crest.addAssign(smp.w.mul(sigma));
    }
    return vec4(slope, variance, crest.mul(4.0));
  })();
  const slope = waves.xy;
  const variance = waves.z;
  const flatTop = smoothstep(0.5, 0.9, normalWorldGeometry.y);
  const waterNormal = normalize(mix(normalWorldGeometry, vec3(slope.x.negate(), 1.0, slope.y.negate()), flatTop));
  mat.normalNode = cameraViewMatrix.transformDirection(waterNormal);
  mat.roughnessNode = clamp(pow(variance, 0.25), 0.08, 0.65);
  const viewDir = normalize(cameraPosition.sub(positionWorld));
  const fresnel = pow(float(1.0).sub(clamp(dot(waterNormal, viewDir), 0.0, 1.0)), 5.0).mul(0.98).add(0.02);
  mat.metalnessNode = clamp(fresnel.mul(1.6), 0.0, 0.9);
  mat.colorNode = Fn(() => {
    const silt = noise2D(positionWorld.xz.mul(0.0031).add(7.3));
    const body = mix(color(0x162d2c), color(0x2e3f36), smoothstep(0.25, 0.85, silt));
    return body.mul(smoothstep(0.6, 2.4, waves.w).mul(0.35).add(1.0));
  })();
  return mat;
}

// The ground mask as a single-channel texture, read texel by texel.
export function maskTexture(mask) {
  const tex = new THREE.DataTexture(mask.data, mask.w, mask.h, THREE.RedFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}
