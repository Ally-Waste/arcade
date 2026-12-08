// The cars on the street. Besides the downloaded concept car there are four
// plainer bodies built for this project (tools/blender/build_cars.py and
// the Ally pickup in other paint): hatchback, saloon, panel van, pickup.
// A car that is being driven has its lamps on, a halo on each, and its
// headlights on the road ahead; some parked ones have neon under the sills.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { builtMaterials, carModel, glows, model } from "./assets.js";
import { beamTexture, glowPoints, groundGlow, underTexture } from "./fx.js";

// Wheel centres (front, rear) and radius repeat tools/blender/build_cars.py.
// head/tail are how high the lamps sit.
const STYLES = {
  concept: { len: 4.6, hw: 0.95, head: 0.62, tail: 0.82 },
  hatch: { model: "car_hatch", len: 4.1, hw: 0.9, r: 0.33, wheels: [1.28, -1.22], head: 0.7, tail: 0.9 },
  saloon: { model: "car_saloon", len: 4.7, hw: 0.92, r: 0.34, wheels: [1.45, -1.38], head: 0.68, tail: 0.86 },
  van: { model: "car_van", len: 5.3, hw: 1.02, r: 0.38, wheels: [1.72, -1.5], head: 1.02, tail: 1.2 },
  pickup: { model: "pickup", len: 5.36, hw: 1.0, r: 0.4, wheels: [1.72, -1.72], head: 1.05, tail: 1.15 },
};
// How often each turns up among ordinary cars.
const MIX = ["concept", "concept", "concept", "hatch", "hatch", "hatch", "saloon", "saloon", "saloon", "pickup", "pickup", "van"];
const PAINTS = [0xf2f2f0, 0xd9dcdf, 0x8f979f, 0x2b2f33, 0x9c2f2a, 0x2f5f9e, 0x14171a, 0x5f6b58, 0xc9a227, 0x1f5f4a];
const UNDER = [0xa0ff28, 0xff2bd6, 0x19e3ff];

const paints = new Map();
function paintOf(colour) {
  if (!paints.has(colour)) paints.set(colour, new THREE.MeshPhysicalMaterial({ color: colour, roughness: 0.32, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.08 }));
  return paints.get(colour);
}
let lit = null; // lamp and tail-lamp materials for cars with their lights on
function litMaterials() {
  if (!lit) {
    lit = {
      lamp: new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xfff0c8, emissiveIntensity: 1 }),
      tail: new THREE.MeshStandardMaterial({ color: 0x7a0f0c, emissive: 0xff2414, emissiveIntensity: 1 }),
    };
    // A far car's lamps are a few very bright pixels, which flicker as they
    // cross the pixel grid (and the glow flickers with them). They ease off
    // with distance, as the street lamps' heads do.
    for (const m of [lit.lamp, lit.tail]) {
      m.onBeforeCompile = (s) => {
        s.fragmentShader = s.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - 0.8 * smoothstep(35.0, 90.0, length(vViewPosition));");
      };
    }
    glows.push({ material: lit.lamp, day: 0.9, night: 4 }, { material: lit.tail, day: 0.7, night: 3.2 });
  }
  return lit;
}

// A built body with its wheels on, folded down to one mesh for each kind of
// surface (paint, glass, dark trim and tyres, bright metal, lamps, tail
// lamps): a car is then six things to draw, not twenty-five.
const SLOT = { car_paint: "paint", paint_white: "paint", glass: "glass", car_lamp: "lamp", lamp: "lamp", car_tail: "tail", tail: "tail", metal_light: "bright", rim: "bright", trim: "bright", paint_green: "bright" };
const bodies = new Map();
function bodyOf(pick) {
  if (bodies.has(pick)) return bodies.get(pick);
  const spec = STYLES[pick];
  const whole = new THREE.Group();
  whole.add(model(spec.model));
  for (const z of spec.wheels) {
    for (const sx of [-1, 1]) {
      const w = model("wheel");
      w.scale.setScalar(spec.r / 0.55);
      w.position.set(sx * (spec.hw - 0.13), spec.r, -z);
      whole.add(w);
    }
  }
  whole.updateMatrixWorld(true);
  const names = new Map(Object.entries(builtMaterials).map(([name, m]) => [m, name]));
  const slots = {};
  whole.traverse((o) => {
    if (!o.isMesh) return;
    const g = new THREE.BufferGeometry();
    for (const key of ["position", "normal", "uv"]) g.setAttribute(key, o.geometry.attributes[key].clone());
    g.setIndex(o.geometry.index.clone());
    (slots[SLOT[names.get(o.material)] ?? "dark"] ??= []).push(g.applyMatrix4(o.matrixWorld));
  });
  const parts = Object.entries(slots).map(([slot, list]) => ({ slot, geometry: mergeGeometries(list) }));
  bodies.set(pick, parts);
  return parts;
}

// look is 0..1 and picks the body and the paint. Options: `style` and
// `paint` to fix those, `lit` for lights on, `under` for neon underneath
// (true lets the look decide which cars have it).
export function buildCar(look, { style, paint, lit: on = false, under = false } = {}) {
  const pick = style ?? MIX[Math.floor(((look * 7.31) % 1) * MIX.length)];
  const colour = paint ?? PAINTS[Math.floor(look * PAINTS.length) % PAINTS.length];
  const spec = STYLES[pick];
  const B = builtMaterials;
  let g;
  if (pick === "concept") g = carModel(look, colour);
  else {
    g = new THREE.Group();
    const lamps = on ? litMaterials() : { lamp: B.car_lamp, tail: B.car_tail };
    const materials = { paint: paintOf(colour), glass: B.glass, dark: B.trim_black, bright: B.metal_light, lamp: lamps.lamp, tail: lamps.tail };
    for (const part of bodyOf(pick)) {
      const mesh = new THREE.Mesh(part.geometry, materials[part.slot]);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
    }
  }
  const half = spec.len / 2;
  if (on) {
    const x = spec.hw - 0.28;
    g.add(glowPoints([
      [-x, spec.head, -half - 0.06, 0xfff0d2, 1.7], [x, spec.head, -half - 0.06, 0xfff0d2, 1.7],
      [-x, spec.tail, half + 0.06, 0xff2a16, 1.25], [x, spec.tail, half + 0.06, 0xff2a16, 1.25],
    ], 0.3));
    const beam = groundGlow(beamTexture, 0x8f8672, 5.2, 12, 0, 1);
    beam.position.set(0, 0.05, -half - 5.6);
    g.add(beam);
  }
  const neon = under === true ? ((look * 13.7) % 1 < (pick === "concept" ? 0.6 : 0.3) ? UNDER[Math.floor(look * 97) % UNDER.length] : null) : under || null;
  if (neon) {
    const pool = groundGlow(underTexture, neon, spec.hw * 2 + 2.6, spec.len + 2.8, 0.1, 1.25);
    pool.position.y = 0.045;
    g.add(pool);
  }
  return g;
}
