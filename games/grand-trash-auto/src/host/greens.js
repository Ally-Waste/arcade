// Lawns: a photographed turf with mowing stripes for the ground, and the
// planting along a street's verges, drawn as a handful of instanced meshes
// per street: tufts of longer grass, bushes (leaf cards over a dark core,
// like the trees), and flower beds.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { builtMaterials } from "./assets.js";
import { noiseTexture } from "./fx.js";

// The ground everywhere. `uFlat` is the plain colour of ground that is not
// lawn (the city's is paved); `uTurf` is how much of it is grass.
export function groundMaterial(maps) {
  const tile = (t) => {
    const c = t.clone();
    c.repeat.set(5000 / 4.5, 5000 / 4.5);
    c.needsUpdate = true;
    return c;
  };
  const m = new THREE.MeshStandardMaterial({ map: tile(maps.map), normalMap: tile(maps.normalMap), roughness: 0.9 });
  const uniforms = { uFlat: { value: new THREE.Color(0x5f7d48) }, uTurf: { value: 1 }, tGroundNoise: { value: noiseTexture } };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGroundPos;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n\tvGroundPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uFlat;\nuniform float uTurf;\nuniform sampler2D tGroundNoise;\nvarying vec3 vGroundPos;")
      .replace("#include <map_fragment>", /* glsl */ `#include <map_fragment>
        {
          vec2 q = vGroundPos.xz;
          // Patches of thicker and thinner grass, so the tiling never shows.
          float big = texture2D( tGroundNoise, q * 0.0061 ).r;
          float mid = texture2D( tGroundNoise, q * 0.043 ).g;
          // Mown in 2.4 m passes, up and back, with a fainter cross cut.
          float stripe = smoothstep( -0.3, 0.3, sin( q.x * 1.309 ) );
          float cut = smoothstep( -0.3, 0.3, sin( q.y * 1.309 ) );
          vec3 turf = diffuseColor.rgb * 1.55 * ( 0.72 + 0.56 * big ) * ( 0.88 + 0.24 * mid ) * mix( 0.89, 1.09, stripe ) * mix( 0.96, 1.04, cut );
          diffuseColor.rgb = mix( uFlat, turf, uTurf );
        }`);
  };
  return m;
}

function seededTexture(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  let seed = 4242;
  draw(c.getContext("2d"), w, h, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let kit = null;
function parts() {
  if (kit) return kit;
  // A tuft: three upright cards of grass blades, crossed. The normals point
  // up, so a tuft is lit like the lawn it stands on.
  const blades = seededTexture(128, 128, (g, W, H, rnd) => {
    for (let i = 0; i < 46; i++) {
      const x = 8 + rnd() * (W - 16);
      const tall = H * (0.45 + rnd() * 0.5);
      const lean = (rnd() - 0.5) * 34;
      g.strokeStyle = `hsl(${86 + rnd() * 28} ${40 + rnd() * 24}% ${30 + rnd() * 26}%)`;
      g.lineWidth = 2.5 + rnd() * 3;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(x, H);
      g.quadraticCurveTo(x + lean * 0.2, H - tall * 0.6, x + lean, H - tall);
      g.stroke();
    }
  });
  const cards = [0, 1, 2].map((i) => {
    const c = new THREE.PlaneGeometry(0.62, 0.42).translate(0, 0.21, 0).rotateY((i * Math.PI) / 3);
    c.attributes.normal.array.fill(0);
    for (let k = 0; k < c.attributes.normal.count; k++) c.attributes.normal.setY(k, 1);
    return c;
  });
  const tuft = mergeGeometries(cards);
  const tuftMat = new THREE.MeshStandardMaterial({ map: blades, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 });

  // A bush: leaf cards all over a squashed ball, their normals pointing out
  // from its middle so it shades as one soft shape.
  let seed = 77;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const leaves = [];
  for (let i = 0; i < 54; i++) {
    const a = rnd() * Math.PI * 2;
    const up = rnd() ** 0.7;
    const out = Math.sqrt(1 - up * up * 0.8);
    const p = new THREE.Vector3(Math.cos(a) * out * 0.78, 0.22 + up * 0.72, Math.sin(a) * out * 0.78);
    const card = new THREE.PlaneGeometry(0.62, 0.62);
    const uv = card.attributes.uv;
    const u0 = rnd() < 0.5 ? 0 : 0.5;
    const v0 = rnd() < 0.5 ? 0 : 0.5;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) * 0.5, v0 + uv.getY(k) * 0.5);
    card.rotateZ(rnd() * 6.3).rotateX((rnd() - 0.5) * 1.6).rotateY(a + (rnd() - 0.5)).translate(p.x, p.y, p.z);
    const n = p.clone().setY(p.y - 0.3).normalize();
    for (let k = 0; k < card.attributes.normal.count; k++) card.attributes.normal.setXYZ(k, n.x, Math.max(0.25, n.y), n.z);
    leaves.push(card);
  }
  const bush = mergeGeometries(leaves);
  const core = new THREE.IcosahedronGeometry(0.62, 1).scale(1, 0.72, 1).translate(0, 0.5, 0);
  const blossom = new THREE.IcosahedronGeometry(0.075, 0);
  const soil = new THREE.BoxGeometry(1, 0.16, 1).translate(0, 0.08, 0);
  kit = {
    tuft, tuftMat, bush, core, blossom, soil,
    blossomMat: new THREE.MeshStandardMaterial({ roughness: 0.55 }),
    soilMat: new THREE.MeshStandardMaterial({ color: 0x34261b, roughness: 1 }),
  };
  return kit;
}

const BLOOMS = [0xff5fa2, 0xffd23a, 0xffffff, 0xff7a2a, 0xb48cff, 0xff3b3b];

// Plant a street's verges. Each strip is { x0, x1, s0, s1, tufts, features,
// skip }: metres across and along the street, how many tufts per metre,
// whether bushes and flower beds go in, and where nothing may grow.
// Returns the meshes, which the caller adds to the street.
export function plantVerges(r, strips) {
  const k = parts();
  const lists = { tuft: [], bush: [], blossom: [], soil: [] };
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const c = new THREE.Color();
  const add = (list, x, y, s, turn, sx, sy, sz, colour) => {
    m.compose(new THREE.Vector3(x, y, -s), q.setFromAxisAngle(up, turn), new THREE.Vector3(sx, sy, sz));
    list.push({ m: m.clone(), c: colour });
  };
  const Y = -0.05; // the lawn's level
  for (const strip of strips) {
    const skip = strip.skip ?? (() => false);
    const wide = strip.x1 - strip.x0;
    const mid = (strip.x0 + strip.x1) / 2;
    for (let s = strip.s0; strip.tufts !== 0 && s < strip.s1; s += 1 / (strip.tufts ?? 1.6)) {
      const x = strip.x0 + r() * wide;
      const at = s + r() * 0.5;
      if (skip(x, at)) continue;
      const size = 0.7 + r() * 0.9;
      add(lists.tuft, x, Y, at, r() * 3.1, size, size * (0.8 + r() * 0.6), size, c.setHSL(0.2 + r() * 0.08, 0.35, 0.72 + r() * 0.2).getHex());
    }
    if (!strip.features) continue;
    for (let s = strip.s0 + 2 + r() * 6; s < strip.s1 - 3; s += 7 + r() * 9) {
      if (skip(mid, s) || skip(mid, s + 1.5) || skip(mid, s - 1.5)) continue;
      if (r() < 0.55) {
        // A clump of two or three bushes.
        const n = 2 + Math.floor(r() * 2);
        for (let i = 0; i < n; i++) {
          const size = 0.8 + r() * 0.7;
          add(lists.bush, mid + (r() - 0.5) * wide * 0.6, Y, s + (i - (n - 1) / 2) * 1.25, r() * 6.3, size, size * (0.85 + r() * 0.3), size, c.setHSL(0.25 + r() * 0.08, 0.5, 0.42 + r() * 0.16).getHex());
        }
      } else {
        // A flower bed: dark soil, one or two colours of bloom.
        const len = 2.2 + r() * 1.6;
        const deep = Math.min(wide, 1.1);
        add(lists.soil, mid, Y, s, 0, deep, 1, len, 0xffffff);
        const a = BLOOMS[Math.floor(r() * BLOOMS.length)];
        const b = BLOOMS[Math.floor(r() * BLOOMS.length)];
        for (let i = 0; i < len * 13; i++) {
          const big = 0.8 + r() * 0.9;
          add(lists.blossom, mid + (r() - 0.5) * deep * 0.82, Y + 0.2 + r() * 0.16, s + (r() - 0.5) * len * 0.9, 0, big, big * 0.7, big, r() < 0.6 ? a : b);
        }
        for (let i = 0; i < len * 2.2; i++) add(lists.tuft, mid + (r() - 0.5) * deep * 0.7, Y + 0.1, s + (r() - 0.5) * len * 0.9, r() * 3.1, 0.6, 0.6, 0.6, 0xd8f0b8);
      }
    }
  }
  const out = [];
  const instanced = (geometry, material, list, shadow) => {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((it, i) => {
      mesh.setMatrixAt(i, it.m);
      mesh.setColorAt(i, c.set(it.c));
    });
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.userData.plants = true;
    out.push(mesh);
  };
  instanced(k.tuft, k.tuftMat, lists.tuft, false);
  instanced(k.bush, builtMaterials.bush_leaves, lists.bush, true);
  instanced(k.core, builtMaterials.leaf_core, lists.bush.map((b) => ({ m: b.m, c: 0xffffff })), true);
  instanced(k.soil, k.soilMat, lists.soil, false);
  instanced(k.blossom, k.blossomMat, lists.blossom, false);
  return out;
}
