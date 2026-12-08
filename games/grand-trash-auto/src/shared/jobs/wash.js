// Pressure washing: the concrete pad by a property's dumpster corral, grey
// with grime and marked with oil blots, a paint spill, grease, trodden gum
// and dumpster juice. The loader stands at one end with the wand of a
// pressure washer; they touch a stain and hold, the worker turns and aims,
// the jet hits it and, after a second and a half on it, it is gone, leaving
// a clean, lighter patch where the water went, like the stripes a real
// pressure washer leaves.

import * as THREE from "three";
import { JOBS } from "../../game/content.js";
import { prop } from "../props.js";
import { sfx } from "../audio.js";
import { buildCrewFigure, makeVestMark } from "../crew.js";
import { BASE } from "../base.js";

const PAD_W = 8.4; // along the sidewalk
const PAD_D = 5.0; // kerb to grass
const WORKER = new THREE.Vector3(-3.35, 0, 0.3);
const MACHINE = new THREE.Vector3(-3.9, 0, 1.75);
const HOLD = 1.3; // seconds of jet on a stain to lift it
const GREEN = 0xd7ff3a;
const MASK_W = 512;
const MASK_H = Math.round((MASK_W * PAD_D) / PAD_W);

function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (list, r) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const smooth = (x) => x * x * (3 - 2 * x);
const clamp01 = (x) => Math.min(1, Math.max(0, x));

// Smooth value noise on 0..1 squares, a few octaves of it.
function noise(r, n) {
  const g = Array.from({ length: (n + 1) * (n + 1) }, r);
  return (x, y) => {
    const fx = clamp01(x) * n;
    const fy = clamp01(y) * n;
    const ix = Math.min(n - 1, Math.floor(fx));
    const iy = Math.min(n - 1, Math.floor(fy));
    const tx = smooth(fx - ix);
    const ty = smooth(fy - iy);
    const a = g[iy * (n + 1) + ix];
    const b = g[iy * (n + 1) + ix + 1];
    const c = g[(iy + 1) * (n + 1) + ix];
    const d = g[(iy + 1) * (n + 1) + ix + 1];
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  };
}
function fbm(r) {
  const o = [noise(r, 5), noise(r, 13), noise(r, 31)];
  return (x, y) => o[0](x, y) * 0.55 + o[1](x, y) * 0.3 + o[2](x, y) * 0.15;
}

function canvasTexture(w, h, draw, rx = 1, ry = 1, data = false) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  if (!data) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  return t;
}

// Pad metres to a canvas laid over the pad (canvas top is the grass side).
const toPx = (x, z, W, H) => [((x + PAD_W / 2) / PAD_W) * W, ((z + PAD_D / 2) / PAD_D) * H];

// The broom-finished concrete of the pad, grimy or as it comes up washed.
function concrete(g, W, H, r, grimy) {
  const n = fbm(r);
  const img = g.createImageData(W, H);
  const base = grimy ? [122, 117, 108] : [196, 191, 180];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4;
      const v = n(x / W, y / H);
      const grain = (r() - 0.5) * (grimy ? 26 : 20);
      const broom = Math.sin(x * 1.9 + Math.sin(y * 0.05) * 3) * 3;
      let s = (v - 0.5) * (grimy ? 46 : 22) + grain + broom;
      if (r() < 0.012) s += r() < 0.5 ? -38 : 30; // aggregate
      img.data[k] = base[0] + s;
      img.data[k + 1] = base[1] + s;
      img.data[k + 2] = base[2] + s * (grimy ? 0.9 : 1);
      img.data[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  if (grimy) {
    // Years of grime: dark soft blotches, a drip trail from the corral, scuffs.
    for (let i = 0; i < 26; i++) {
      const x = r() * W;
      const y = r() * H;
      const rad = 30 + r() * 110;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, `rgba(${50 + r() * 20},${42 + r() * 15},${30},${0.16 + r() * 0.16})`);
      gr.addColorStop(1, "rgba(50,42,30,0)");
      g.fillStyle = gr;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = `rgba(35,30,25,${0.05 + r() * 0.08})`;
      g.lineWidth = 3 + r() * 10;
      g.beginPath();
      const x = r() * W;
      const y = r() * H;
      g.moveTo(x, y);
      g.quadraticCurveTo(x + (r() - 0.5) * 120, y + (r() - 0.5) * 60, x + (r() - 0.5) * 220, y + (r() - 0.5) * 80);
      g.stroke();
    }
  }
  // Tooled edges and the expansion joints, every slab.
  const joint = (x0, y0, x1, y1) => {
    g.strokeStyle = grimy ? "rgba(30,26,22,0.85)" : "rgba(60,56,50,0.8)";
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    g.strokeStyle = grimy ? "rgba(170,165,155,0.25)" : "rgba(235,230,220,0.4)";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x0 + 3, y0 + 3);
    g.lineTo(x1 + 3, y1 + 3);
    g.stroke();
  };
  for (let i = 1; i < 4; i++) joint((i * W) / 4, 0, (i * W) / 4, H);
  joint(0, H / 2, W, H / 2);
  g.strokeStyle = grimy ? "rgba(30,26,22,0.5)" : "rgba(60,56,50,0.5)";
  g.lineWidth = 6;
  g.strokeRect(0, 0, W, H);
}

// What's on the pad, painted as decals. Each has alpha highest at its heart,
// with noise, so raising the alpha test eats it from the edges in.
const PAINTS = [[238, 236, 226], [246, 196, 36], [48, 118, 196], [196, 82, 52], [72, 152, 96]];
function stainTexture(kind, r) {
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d");
  const img = g.createImageData(S, S);
  const n = fbm(r);
  const blobs = [];
  const dots = [];
  if (kind === "gum") {
    for (let i = 0; i < 34; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 0.36;
      dots.push({ x: 0.5 + Math.cos(a) * d, y: 0.5 + Math.sin(a) * d, r: 0.014 + r() * 0.016 });
    }
  } else if (kind === "juice") {
    // A streak where bags were dragged and leaked.
    const a = r() * Math.PI;
    for (let i = 0; i < 9; i++) {
      const t = i / 8 - 0.5;
      blobs.push({ x: 0.5 + Math.cos(a) * t * 0.62 + (r() - 0.5) * 0.05, y: 0.5 + Math.sin(a) * t * 0.62 + (r() - 0.5) * 0.05, r: 0.07 + r() * 0.06 * (1 - Math.abs(t)) });
    }
    for (let i = 0; i < 5; i++) dots.push({ x: 0.2 + r() * 0.6, y: 0.2 + r() * 0.6, r: 0.015 + r() * 0.02 });
  } else {
    const many = kind === "paint" ? 6 : 5 + Math.floor(r() * 3);
    for (let i = 0; i < many; i++) {
      const a = r() * Math.PI * 2;
      const d = r() * 0.17;
      blobs.push({ x: 0.5 + Math.cos(a) * d, y: 0.5 + Math.sin(a) * d * 0.85, r: 0.08 + r() * 0.09 });
    }
    const drops = kind === "paint" ? 16 : kind === "oil" ? 6 : 3;
    for (let i = 0; i < drops; i++) {
      const a = r() * Math.PI * 2;
      const d = 0.3 + r() * 0.14;
      dots.push({ x: 0.5 + Math.cos(a) * d, y: 0.5 + Math.sin(a) * d, r: 0.01 + r() * 0.022 });
    }
  }
  const paint = PAINTS[Math.floor(r() * PAINTS.length)];
  for (let py = 0; py < S; py++) {
    for (let px = 0; px < S; px++) {
      const x = px / S;
      const y = py / S;
      let f = 0;
      for (const b of blobs) f += (b.r * b.r) / ((x - b.x) ** 2 + (y - b.y) ** 2 + 1e-5);
      let fd = 0;
      for (const b of dots) fd += (b.r * b.r) / ((x - b.x) ** 2 + (y - b.y) ** 2 + 1e-5);
      const v = n(x, y);
      const ff = Math.max(f, fd);
      const edge = clamp01((ff - 0.9) / 0.2); // soft rim
      const deep = clamp01(1 - 1 / Math.max(1, f)); // 0 at the rim, toward 1 inside
      let col;
      let a;
      if (kind === "oil") {
        const sheen = clamp01(1 - deep * 4) * (v > 0.5 ? 1 : 0.4);
        col = [22 + sheen * 30 + v * 18, 20 + sheen * 18 + v * 14, 18 + sheen * 40 + v * 10];
        a = 0.5 + 0.5 * clamp01(deep * 2.2) - (v - 0.5) * 0.3;
      } else if (kind === "paint") {
        const k = 0.88 + v * 0.18;
        col = paint.map((c0) => c0 * k);
        a = 0.62 + 0.38 * clamp01(deep * 3) - (1 - v) * 0.18;
      } else if (kind === "grease") {
        col = [96 - deep * 40 + v * 20, 66 - deep * 28 + v * 14, 28 - deep * 10];
        a = 0.38 + 0.5 * clamp01(deep * 1.8) - (v - 0.5) * 0.25;
      } else if (kind === "gum") {
        // Flattened gum on a ring of trodden grime.
        const rr = Math.hypot(x - 0.5, y - 0.5);
        const haze = clamp01(1 - rr / 0.46) * (0.35 + v * 0.3);
        if (fd > 1) {
          col = [62 + v * 30, 60 + v * 28, 58 + v * 22];
          a = 0.75 + 0.25 * clamp01(fd - 1) - (1 - haze) * 0.2;
        } else {
          col = [70, 62, 50];
          a = haze * 0.55;
        }
        img.data.set([col[0], col[1], col[2], Math.round(clamp01(a) * 255 * (fd > 1 ? clamp01((fd - 0.9) / 0.2) : 1))], (py * S + px) * 4);
        continue;
      } else {
        // Dumpster juice: dark at the heart, rusty at the edges.
        col = [44 + (1 - deep) * 60 + v * 16, 30 + (1 - deep) * 32 + v * 10, 20 + (1 - deep) * 10];
        a = 0.45 + 0.5 * clamp01(deep * 2) - (v - 0.5) * 0.3;
      }
      img.data.set([col[0], col[1], col[2], Math.round(clamp01(a) * edge * 255)], (py * S + px) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const ROUGH = { oil: 0.22, paint: 0.55, grease: 0.3, gum: 0.8, juice: 0.35 };

export class Wash {
  build(cut, seed) {
    this.cut = cut;
    const S = (this.scene = cut.scene);
    S.background = new THREE.Color(0x9db4c4);
    const r = rng(seed);
    const rt = rng(seed * 7 + 13); // for the textures
    this.buildSite(S, rt);

    // The stains: one of each sort and a second oil blot or paint spill,
    // spread over the slabs in a loose three-by-two.
    const n = JOBS.wash.n;
    const kinds = shuffle(["oil", "paint", "grease", "gum", "juice", r() < 0.5 ? "oil" : "paint"], r);
    const slots = shuffle([[-1.55, -1.05], [0.75, -1.05], [2.95, -1.05], [-1.55, 1.05], [0.75, 1.05], [2.95, 1.05]], r);
    this.stains = [];
    for (let i = 0; i < n; i++) {
      const kind = kinds[i % kinds.length];
      const [sx, sz] = slots[i % slots.length];
      const x = sx + (r() - 0.5) * 0.7;
      const z = sz + (r() - 0.5) * 0.55;
      const rad = kind === "oil" ? 0.5 + r() * 0.1 : kind === "juice" ? 0.56 : 0.44 + r() * 0.1;
      const mat = new THREE.MeshStandardMaterial({ map: stainTexture(kind, rt), transparent: true, depthWrite: false, alphaTest: 0.02, roughness: ROUGH[kind], polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(rad * 3, rad * 3), mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = r() * Math.PI * 2;
      m.position.set(x, 0.006, z);
      m.renderOrder = 2;
      S.add(m);
      const ring = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.03, z);
      ring.renderOrder = 6;
      ring.visible = false;
      S.add(ring);
      this.stains.push({ i, kind, x, z, r: rad, m, mat, ring, ringP: -1, p: 0, sent: false, done: false, gone: null });
    }
    // The spray-paint cans someone left behind, by the grass.
    const paint = this.stains.find((s) => s.kind === "paint");
    const canX = paint ? Math.max(-2, Math.min(3.8, paint.x + 0.4)) : 1.5;
    prop("spray_paint_bottles", 0.45).then((o) => {
      if (cut.game !== this) return;
      o.position.set(canX, 0, -2.85);
      o.rotation.y = r() * 6;
      S.add(o);
    });

    this.buildWorker(S);
    this.buildWater(S);

    // The aim, on the big screen: a ring where the jet is landing.
    this.reticle = new THREE.Mesh(new THREE.RingGeometry(0.26, 0.33, 40), new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false }));
    this.reticle.rotation.x = -Math.PI / 2;
    this.reticle.renderOrder = 7;
    this.reticle.visible = false;
    S.add(this.reticle);
    // A nudge on the phone: the next stain pulses until the loader starts.
    this.nudge = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
    this.nudge.rotation.x = -Math.PI / 2;
    this.nudge.renderOrder = 7;
    S.add(this.nudge);
    this.idle = 0;
    this.touched = false;

    this.sparks = [];
    this.starTex = canvasTexture(64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 30);
      gr.addColorStop(0, "rgba(255,255,255,1)");
      gr.addColorStop(0.25, "rgba(255,255,230,0.7)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = "#fff";
      g.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const rad = k % 2 ? 6 : 31;
        g.lineTo(32 + Math.cos(a) * rad, 32 + Math.sin(a) * rad);
      }
      g.fill();
    });
    this.ray = new THREE.Raycaster();
    this.floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.want = new THREE.Vector3();
    this.tgt = new THREE.Vector3(0, 0, 0);
    this.held = false;
    this.spraying = false;
    this.yaw = -Math.PI / 2;
    this.fade = 0;
  }

  // The pad, its kerb and the street, grass and a brick corral wall behind,
  // and the layers washing paints on: clean concrete and wet darkening.
  buildSite(S, r) {
    S.add(new THREE.HemisphereLight(0xe6f0ff, 0x6a5c4a, 0.85));
    const sun = new THREE.DirectionalLight(0xfff1dc, 1.7);
    sun.position.set(-4, 9, 6);
    S.add(sun);
    const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
    const flat = (w, d, m, x, y, z, order = 0) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m);
      p.rotation.x = -Math.PI / 2;
      p.position.set(x, y, z);
      p.renderOrder = order;
      S.add(p);
      return p;
    };
    const box = (w, h, d, m, x, y, z) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      S.add(b);
      return b;
    };
    const W = 1024;
    const H = Math.round((W * PAD_D) / PAD_W);
    flat(PAD_W, PAD_D, mat(0xffffff, { map: canvasTexture(W, H, (g) => concrete(g, W, H, r, true)), roughness: 0.93 }), 0, 0, 0);
    // Washed concrete, shown wherever the jet has been (the mask).
    const mask = (fill) => {
      const c = document.createElement("canvas");
      c.width = MASK_W;
      c.height = MASK_H;
      const g = c.getContext("2d");
      g.fillStyle = fill;
      g.fillRect(0, 0, MASK_W, MASK_H);
      const t = new THREE.CanvasTexture(c);
      return { c, g, t };
    };
    this.clean = mask("#000");
    this.wet = mask("#000");
    const cleanMap = canvasTexture(W, H, (g) => concrete(g, W, H, r, false));
    flat(PAD_W, PAD_D, mat(0xffffff, { map: cleanMap, alphaMap: this.clean.t, transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 0, 0.003, 0, 1);
    flat(PAD_W, PAD_D, mat(0x2e2a25, { alphaMap: this.wet.t, transparent: true, opacity: 0.38, depthWrite: false, roughness: 0.12, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 0, 0.009, 0, 3);
    this.wetClock = 0;

    // Grass all round, the street out front past the kerb.
    const grass = canvasTexture(256, 256, (g, w, h) => {
      g.fillStyle = "#5f7f36";
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 2600; i++) {
        const t = r();
        g.strokeStyle = `rgba(${60 + t * 70},${95 + t * 70},${30 + t * 25},0.7)`;
        g.lineWidth = 1 + r();
        const x = r() * w;
        const y = r() * h;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (r() - 0.5) * 4, y - 3 - r() * 6);
        g.stroke();
      }
    }, 10, 8);
    flat(40, 30, mat(0xffffff, { map: grass, roughness: 1 }), 0, -0.02, -6);
    const asphalt = mat(0x9a9a9a, { roughness: 0.95 });
    const tl = new THREE.TextureLoader();
    for (const [slot, file, srgb] of [["map", "Color", true], ["normalMap", "NormalGL", false]]) {
      tl.load(`${BASE}assets/tex/Asphalt012_${file}.jpg`, (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(10, 3);
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        asphalt[slot] = t;
        asphalt.needsUpdate = true;
      });
    }
    flat(40, 8, asphalt, 0, -0.16, PAD_D / 2 + 0.2 + 4);
    // The kerb: a lighter cast-concrete edge with the gutter pan below it.
    const kerbMat = mat(0xc9c4b8, { roughness: 0.8 });
    box(40, 0.17, 0.2, kerbMat, 0, -0.075, PAD_D / 2 + 0.1);
    flat(40, 0.45, mat(0xa39e93, { roughness: 0.85 }), 0, -0.155, PAD_D / 2 + 0.42);
    // A strip of concrete on along the sidewalk beyond the pad's ends.
    const side = canvasTexture(256, 256, (g, w, h) => concrete(g, w, h, r, true), 1, 1);
    for (const sx of [-1, 1]) flat(6, PAD_D, mat(0xffffff, { map: side, roughness: 0.93 }), sx * (PAD_W / 2 + 3), -0.004, 0);
    // The brick corral wall behind the grass, capped, with shrubs in front.
    const brick = mat(0xb07a62, { roughness: 0.9 });
    for (const [slot, file, srgb] of [["map", "Color", true], ["normalMap", "NormalGL", false]]) {
      tl.load(`${BASE}assets/tex/Bricks059_${file}.jpg`, (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(8, 0.6);
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        brick[slot] = t;
        brick.color.set(0xffffff);
        brick.needsUpdate = true;
      });
    }
    box(PAD_W + 6, 1.2, 0.3, brick, 0, 0.6, -PAD_D / 2 - 1.2);
    box(PAD_W + 6.1, 0.08, 0.38, mat(0xd8d2c4), 0, 1.24, -PAD_D / 2 - 1.2);
    const leaf = mat(0x4d7a2c, { roughness: 0.9, flatShading: true });
    const leaf2 = mat(0x3e6a26, { roughness: 0.9, flatShading: true });
    for (let x = -6.5; x < 7; x += 1.1 + r() * 0.6) {
      const geo = new THREE.IcosahedronGeometry(0.42 + r() * 0.15, 1);
      const pos = geo.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        const s = 0.85 + r() * 0.3;
        pos.setXYZ(k, pos.getX(k) * s, pos.getY(k) * s * 0.8, pos.getZ(k) * s);
      }
      geo.computeVertexNormals();
      const b = new THREE.Mesh(geo, r() < 0.5 ? leaf : leaf2);
      b.position.set(x, 0.3, -PAD_D / 2 - 0.85 + (r() - 0.5) * 0.15);
      S.add(b);
    }
    // Soft shadows: along the wall foot and under the kerb lip.
    this.blob = (w, d, x, z, a = 0.35) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.5, 28), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: a, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.scale.set(w, d, 1);
      m.position.set(x, 0.012, z);
      m.renderOrder = 4;
      S.add(m);
      return m;
    };
  }

  // The loader with the wand, the hose to the machine, the machine itself.
  buildWorker(S) {
    const fig = (this.fig = buildCrewFigure(makeVestMark()));
    fig.group.position.copy(WORKER);
    S.add(fig.group);
    this.blob(0.75, 0.6, WORKER.x, WORKER.z, 0.4);
    const m = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });
    const steel = m(0xc8ccd0, { metalness: 0.85, roughness: 0.3 });
    const black = m(0x1d1f22, { roughness: 0.6 });
    const add = (parent, geo, mat, x, y, z) => {
      const o = new THREE.Mesh(geo, mat);
      o.position.set(x, y, z);
      parent.add(o);
      return o;
    };
    // The wand: a trigger gun, a steel lance pointing ahead (-z), a foam grip
    // and a green 25° tip.
    const wand = (this.wand = new THREE.Group());
    wand.position.set(0.06, 1.04, -0.36);
    fig.group.add(wand);
    add(wand, new THREE.BoxGeometry(0.05, 0.06, 0.26), m(0xf2c21a, { roughness: 0.45 }), 0, 0, -0.03);
    add(wand, new THREE.BoxGeometry(0.045, 0.15, 0.06), black, 0, -0.08, 0.06).rotation.x = -0.25;
    add(wand, new THREE.BoxGeometry(0.02, 0.06, 0.02), black, 0, -0.05, -0.02);
    const lance = add(wand, new THREE.CylinderGeometry(0.011, 0.011, 0.9, 10), steel, 0, 0, -0.6);
    lance.rotation.x = Math.PI / 2;
    const grip = add(wand, new THREE.CylinderGeometry(0.024, 0.024, 0.16, 12), black, 0, 0, -0.34);
    grip.rotation.x = Math.PI / 2;
    const tip = add(wand, new THREE.CylinderGeometry(0.02, 0.016, 0.06, 10), m(0x2e9e4a), 0, 0, -1.07);
    tip.rotation.x = Math.PI / 2;
    this.nozzle = new THREE.Object3D();
    this.nozzle.position.set(0, 0, -1.1);
    wand.add(this.nozzle);
    this.port = new THREE.Object3D();
    this.port.position.set(0, -0.15, 0.1);
    wand.add(this.port);
    this.handR = new THREE.Object3D();
    this.handR.position.set(0, -0.06, 0.05);
    this.handL = new THREE.Object3D();
    this.handL.position.set(0, 0, -0.34);
    wand.add(this.handR, this.handL);

    // The machine: a petrol pressure washer on a two-wheel steel frame.
    const mc = new THREE.Group();
    mc.position.copy(MACHINE);
    mc.rotation.y = 0.5;
    S.add(mc);
    const red = m(0xc8321e, { roughness: 0.4 });
    const tube = (x0, y0, z0, x1, y1, z1, rr = 0.016) => {
      const a = new THREE.Vector3(x0, y0, z0);
      const b = new THREE.Vector3(x1, y1, z1);
      const t = add(mc, new THREE.CylinderGeometry(rr, rr, a.distanceTo(b), 8), black, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      t.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    };
    add(mc, new THREE.BoxGeometry(0.62, 0.04, 0.46), black, 0, 0.17, 0);
    add(mc, new THREE.BoxGeometry(0.36, 0.28, 0.34), red, 0.04, 0.34, 0);
    add(mc, new THREE.BoxGeometry(0.28, 0.12, 0.26), red, 0.06, 0.54, 0);
    add(mc, new THREE.CylinderGeometry(0.035, 0.035, 0.03, 12), black, 0.12, 0.615, 0.05);
    add(mc, new THREE.BoxGeometry(0.18, 0.2, 0.3), m(0x2b2d30, { roughness: 0.35, metalness: 0.4 }), -0.16, 0.36, 0);
    const pump = add(mc, new THREE.CylinderGeometry(0.07, 0.07, 0.2, 14), steel, -0.29, 0.3, 0.06);
    pump.rotation.z = Math.PI / 2;
    for (const sz of [-1, 1]) {
      const w = add(mc, new THREE.CylinderGeometry(0.16, 0.16, 0.07, 22), black, 0.28, 0.16, sz * 0.27);
      w.rotation.x = Math.PI / 2;
      const hub = add(mc, new THREE.CylinderGeometry(0.06, 0.06, 0.075, 12), steel, 0.28, 0.16, sz * 0.27);
      hub.rotation.x = Math.PI / 2;
      tube(0.28, 0.17, sz * 0.21, 0.52, 0.95, sz * 0.21);
      tube(-0.28, 0.0, sz * 0.18, -0.28, 0.17, sz * 0.18, 0.02);
    }
    tube(0.52, 0.95, -0.22, 0.52, 0.95, 0.22, 0.02);
    this.blob(0.9, 0.7, MACHINE.x, MACHINE.z, 0.35);
    mc.updateMatrixWorld(true);
    this.outlet = new THREE.Vector3(-0.38, 0.3, 0.06).applyMatrix4(mc.matrixWorld);
    // The garden hose feeding it, off to a spigot on the wall.
    const feed = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.3, 0.3, -0.06).applyMatrix4(mc.matrixWorld), new THREE.Vector3(MACHINE.x - 0.4, 0.03, MACHINE.z - 0.6), new THREE.Vector3(-4.6, 0.03, -0.6), new THREE.Vector3(-4.9, 0.03, -2.4), new THREE.Vector3(-4.9, 0.5, -PAD_D / 2 - 1.04)]);
    S.add(new THREE.Mesh(new THREE.TubeGeometry(feed, 40, 0.02, 6), m(0x2f8a3a, { roughness: 0.55 })));
    add(S, new THREE.BoxGeometry(0.1, 0.12, 0.08), steel, -4.9, 0.55, -PAD_D / 2 - 1.02);
    prop("plastic_jerrycan", 0.4).then((o) => {
      if (this.cut.game !== this) return;
      o.position.set(MACHINE.x - 0.15, 0, MACHINE.z + 0.6);
      o.rotation.y = 0.8;
      S.add(o);
    });
    this.hoseMat = black;
    this.hose = new THREE.Mesh(new THREE.BufferGeometry(), black);
    S.add(this.hose);
    this.hoseAt = new THREE.Vector3(1e9, 0, 0);
  }

  // The jet (two streaked cones), the spray off the concrete and the mist.
  buildWater(S) {
    const streaks = canvasTexture(64, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) {
        g.fillStyle = `rgba(255,255,255,${0.15 + Math.random() * 0.6})`;
        g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 20 + Math.random() * 80);
      }
    });
    this.streaks = streaks;
    const cone = (top, bottom, opacity) => {
      const geo = new THREE.CylinderGeometry(top, bottom, 1, 16, 1, true);
      geo.translate(0, -0.5, 0); // the nozzle at the origin, the jet down -y
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xe9f7ff, map: streaks, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
      mesh.renderOrder = 5;
      mesh.visible = false;
      S.add(mesh);
      return mesh;
    };
    this.jet = [cone(0.008, 0.07, 0.9), cone(0.02, 0.2, 0.35)];
    const dot = canvasTexture(64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, "rgba(255,255,255,1)");
      gr.addColorStop(0.4, "rgba(255,255,255,0.5)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
    });
    const cloud = (count, size, opacity, color) => {
      const pos = new Float32Array(count * 3).fill(-50);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size, map: dot, color, transparent: true, opacity, depthWrite: false, sizeAttenuation: true }));
      pts.frustumCulled = false;
      pts.renderOrder = 5;
      S.add(pts);
      return { pts, pos, vel: new Float32Array(count * 3), life: new Float32Array(count), next: 0, count, owed: 0 };
    };
    this.drops = cloud(300, 0.06, 0.9, 0xeaf6ff);
    this.mist = cloud(70, 0.6, 0.22, 0xffffff);
  }

  frame(camera, aspect) {
    // A wide screen looks across the pad from the street side, the loader at
    // its left end; a tall one from behind the loader, so the pad runs up
    // the screen ahead of them.
    const tall = aspect < 0.9;
    const dir = (tall ? new THREE.Vector3(-0.5, 0.86, 0.02) : new THREE.Vector3(0, 0.8, 0.6)).normalize();
    const target = tall ? new THREE.Vector3(0.2, 0, 0) : new THREE.Vector3(0.1, 0.2, 0.15);
    const pts = [];
    for (const x of [-1, 1]) for (const z of [-1, 1]) pts.push(new THREE.Vector3((x * PAD_W) / 2 + (tall && x < 0 ? 0.5 : 0), 0, (z * PAD_D) / 2));
    pts.push(WORKER.clone().setY(1.9));
    if (!tall) pts.push(new THREE.Vector3(0, 0, PAD_D / 2 + 0.3));
    const fits = (d) => {
      camera.position.copy(target).addScaledVector(dir, d);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      return pts.every((p) => {
        const v = p.clone().project(camera);
        return Math.abs(v.x) < 0.97 && v.y < 0.84 && v.y > -0.95;
      });
    };
    let lo = 2;
    let hi = 40;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    fits(hi);
  }

  // Paint soft white onto a mask, in pad metres.
  dab(layer, x, z, rad, a) {
    const [px, py] = toPx(x, z, MASK_W, MASK_H);
    const pr = (rad / PAD_W) * MASK_W;
    const gr = layer.g.createRadialGradient(px, py, 0, px, py, pr);
    gr.addColorStop(0, `rgba(255,255,255,${a})`);
    gr.addColorStop(0.7, `rgba(255,255,255,${a * 0.9})`);
    gr.addColorStop(1, "rgba(255,255,255,0)");
    layer.g.fillStyle = gr;
    layer.g.fillRect(px - pr, py - pr, pr * 2, pr * 2);
    layer.dirty = true;
  }

  // The stains still to lift, for the borders the cut draws round them.
  targets() {
    return this.stains.filter((st) => !st.done).map((st) => new THREE.Box3(new THREE.Vector3(st.x - st.r, 0, st.z - st.r), new THREE.Vector3(st.x + st.r, 0.02, st.z + st.r)));
  }

  update(dt, view) {
    const play = this.cut.play;
    const live = view.end === null;
    // Where the jet should land: the loader's finger on the phone, what the
    // phone reports on the big screen.
    let want = null;
    if (live) {
      if (play && this.held) want = this.want;
      else if (!play && view.aim) want = new THREE.Vector3(view.aim[0], 0, view.aim[1]);
    }
    if (want) {
      if (!this.spraying) this.tgt.copy(want);
      else this.tgt.lerp(want, 1 - Math.exp(-dt * 16));
    }
    this.spraying = !!want;
    if (play) this.cut.aim(this.spraying ? this.tgt : null);

    // The worker turns to the spot, raises the wand and leans into it.
    const fig = this.fig;
    const look = this.spraying ? this.tgt : null;
    if (look) {
      const want = Math.atan2(-(look.x - WORKER.x), -(look.z - WORKER.z));
      let d = want - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * (1 - Math.exp(-dt * 12));
    }
    fig.group.rotation.y = this.yaw;
    const raise = (this.raise = (this.raise ?? 0) + ((this.spraying ? 1 : 0) - (this.raise ?? 0)) * (1 - Math.exp(-dt * 10)));
    const shake = this.spraying ? (Math.random() - 0.5) * 0.012 : 0;
    let pitch = 0.95;
    if (look) {
      const dist = Math.max(0.6, Math.hypot(look.x - WORKER.x, look.z - WORKER.z) - 0.36);
      pitch = Math.atan2(1.04, dist);
    }
    this.pitch = this.pitch === undefined ? pitch : this.pitch + (pitch - this.pitch) * (1 - Math.exp(-dt * 12));
    this.wand.rotation.x = -(this.pitch * raise + 1.0 * (1 - raise)) + shake;
    this.wand.rotation.y = shake;
    fig.waist.rotation.x = -0.1 * raise + Math.sin(view.t * 2) * 0.01;
    fig.group.updateMatrixWorld(true);
    // Arms to the gun and the lance grip.
    const torso = fig.torso;
    [this.handL, this.handR].forEach((h, k) => {
      const arm = fig.arms[k];
      const p = torso.worldToLocal(h.getWorldPosition(new THREE.Vector3())).sub(arm.position);
      const len = p.length();
      arm.rotation.set(Math.atan2(-p.z, -p.y), 0, Math.asin(Math.max(-1, Math.min(1, p.x / len))));
      arm.scale.y = Math.max(0.8, Math.min(1.25, len / 0.66));
    });
    // The hose from the gun back to the machine, redrawn when the gun moves.
    const port = this.port.getWorldPosition(new THREE.Vector3());
    if (port.distanceTo(this.hoseAt) > 0.01) {
      this.hoseAt.copy(port);
      const back = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      const curve = new THREE.CatmullRomCurve3([port, port.clone().add(new THREE.Vector3(0, -0.4, 0)).addScaledVector(back, 0.12), WORKER.clone().addScaledVector(back, 0.35).setY(0.03), new THREE.Vector3((WORKER.x + this.outlet.x) / 2 + 0.25, 0.03, (WORKER.z + this.outlet.z) / 2), this.outlet]);
      this.hose.geometry.dispose();
      this.hose.geometry = new THREE.TubeGeometry(curve, 36, 0.017, 6);
    }

    // The jet, from the nozzle to the concrete.
    const noz = this.nozzle.getWorldPosition(new THREE.Vector3());
    const hit = this.tgt.clone().setY(0.01);
    const along = hit.clone().sub(noz);
    const len = along.length();
    for (const j of this.jet) {
      j.visible = this.spraying && raise > 0.6;
      j.position.copy(noz);
      j.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), along.clone().normalize());
      j.scale.set(1, len, 1);
    }
    this.streaks.offset.y += dt * 5;
    this.water(dt, this.spraying && raise > 0.6, hit, along.clone().normalize());
    // The jet hisses on the phone that holds the trigger.
    if (play) sfx.spray(this.spraying && raise > 0.6);

    // Washing: the jet cleans the concrete it passes over and wets it.
    if (this.spraying && raise > 0.6) {
      this.dab(this.clean, hit.x, hit.z, 0.34, Math.min(1, dt * 5));
      this.dab(this.wet, hit.x, hit.z, 0.45, Math.min(1, dt * 4));
    }
    this.wetClock += dt;
    if (this.wetClock > 0.25) {
      this.wetClock = 0;
      this.wet.g.fillStyle = "rgba(0,0,0,0.06)";
      this.wet.g.fillRect(0, 0, MASK_W, MASK_H);
      this.wet.dirty = true;
    }

    // The stains: lifted by the jet held on them; cleared ones go at once.
    for (const st of this.stains) {
      const got = (view.got >> st.i) & 1;
      if (got && !st.done) {
        st.done = true;
        st.gone = 0;
        st.ring.visible = false;
        this.dab(this.clean, st.x, st.z, st.r * 1.35, 1);
        this.dab(this.wet, st.x, st.z, st.r * 1.3, 0.6);
        this.spark(st);
      }
      if (st.done) {
        if (st.gone !== null && st.m.visible) {
          st.gone += dt / 0.3;
          st.mat.opacity = 1 - clamp01(st.gone);
          st.mat.alphaTest = 0.02 + Math.min(0.97, Math.max(st.p, 0.5) + st.gone * 0.5);
          if (st.gone >= 1) st.m.visible = false;
        }
        continue;
      }
      const on = this.spraying && raise > 0.6 && Math.hypot(hit.x - st.x, hit.z - st.z) < st.r * 0.9 + 0.2;
      if (on) st.p += dt / HOLD;
      // The big screen lifts it as it sees the jet on it, but leaves the
      // last of it for the phone's word.
      if (!play) st.p = Math.min(st.p, 0.9);
      if (play && st.p >= 1 && !st.sent) {
        st.sent = true;
        this.cut.clear(st.i);
      }
      const k = clamp01(st.p);
      st.mat.alphaTest = 0.02 + k * 0.85;
      st.mat.opacity = 1 - k * 0.25;
      // The progress arc around it.
      st.ring.visible = k > 0.01;
      if (st.ring.visible && Math.abs(k - st.ringP) > 0.01) {
        st.ringP = k;
        st.ring.geometry.dispose();
        st.ring.geometry = new THREE.RingGeometry(st.r * 1.05, st.r * 1.05 + 0.07, 48, 1, Math.PI / 2, -k * Math.PI * 2);
      }
      st.ring.material.opacity = on ? 0.95 : 0.55;
    }
    if (this.clean.dirty) (this.clean.t.needsUpdate = true), (this.clean.dirty = false);
    if (this.wet.dirty) (this.wet.t.needsUpdate = true), (this.wet.dirty = false);

    // The big screen's aim ring.
    this.reticle.visible = !play && this.spraying;
    if (this.reticle.visible) {
      this.reticle.position.set(hit.x, 0.03, hit.z);
      this.reticle.scale.setScalar(1 + Math.sin(view.t * 14) * 0.08);
    }
    // The phone's nudge: the nearest stain left pulses while nothing's held.
    this.idle = this.spraying ? 0 : this.idle + dt;
    const left = this.stains.filter((s) => !s.done);
    const show = play && live && left.length && this.idle > (this.touched ? 2.5 : 0.3) && view.t > 0.6;
    if (show) {
      const from = this.touched ? this.tgt : WORKER;
      const s = left.reduce((a, b) => (Math.hypot(a.x - from.x, a.z - from.z) <= Math.hypot(b.x - from.x, b.z - from.z) ? a : b));
      const w = (view.t * 1.4) % 1;
      this.nudge.position.set(s.x, 0.03, s.z);
      this.nudge.scale.setScalar(s.r * (1.6 - w * 0.5));
      this.nudge.material.opacity = 0.85 * Math.sin(w * Math.PI);
    } else this.nudge.material.opacity = 0;

    for (const s of this.sparks) {
      s.t += dt;
      const k = s.t / 0.7;
      s.ring.scale.setScalar(0.5 + k * 2.2);
      s.ring.material.opacity = Math.max(0, 0.85 * (1 - k));
      s.ring.visible = k < 1;
      for (const f of s.stars) {
        f.sprite.position.addScaledVector(f.v, dt);
        f.v.y -= dt * 0.6;
        f.sprite.material.opacity = Math.max(0, 1 - k);
        f.sprite.material.rotation += dt * 3;
        f.sprite.visible = k < 1;
      }
    }
  }

  // Droplets fanning off the concrete where the jet lands, mist drifting up.
  water(dt, on, hit, dir) {
    const flat = new THREE.Vector2(dir.x, dir.z).normalize();
    const emit = (c, rate, make) => {
      if (!on) return;
      c.owed += rate * dt;
      while (c.owed >= 1) {
        c.owed--;
        const k = c.next;
        c.next = (c.next + 1) % c.count;
        make(k);
      }
    };
    const d = this.drops;
    emit(d, 420, (k) => {
      const a = Math.atan2(flat.y, flat.x) + (Math.random() - 0.5) * 2.4;
      const sp = 1 + Math.random() * 2.6;
      d.pos.set([hit.x + (Math.random() - 0.5) * 0.15, 0.03, hit.z + (Math.random() - 0.5) * 0.15], k * 3);
      d.vel.set([Math.cos(a) * sp, 0.6 + Math.random() * 2, Math.sin(a) * sp], k * 3);
      d.life[k] = 0.3 + Math.random() * 0.4;
    });
    const m = this.mist;
    emit(m, 50, (k) => {
      m.pos.set([hit.x + (Math.random() - 0.5) * 0.3, 0.1, hit.z + (Math.random() - 0.5) * 0.3], k * 3);
      m.vel.set([flat.x * 0.6 + (Math.random() - 0.5) * 0.5, 0.35 + Math.random() * 0.4, flat.y * 0.6 + (Math.random() - 0.5) * 0.5], k * 3);
      m.life[k] = 0.6 + Math.random() * 0.6;
    });
    for (const [c, g] of [[d, 9], [m, -0.1]]) {
      for (let k = 0; k < c.count; k++) {
        if (c.life[k] <= 0) continue;
        c.life[k] -= dt;
        c.vel[k * 3 + 1] -= g * dt;
        for (let a = 0; a < 3; a++) c.pos[k * 3 + a] += c.vel[k * 3 + a] * dt;
        if (c.life[k] <= 0 || c.pos[k * 3 + 1] < 0) c.pos[k * 3 + 1] = -50;
      }
      c.pts.geometry.attributes.position.needsUpdate = true;
    }
  }

  // A clean patch revealed: a ring of light and a few glints.
  spark(st) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.5, 40), new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, depthWrite: false, depthTest: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(st.x, 0.04, st.z);
    ring.renderOrder = 8;
    this.scene.add(ring);
    const stars = [];
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + st.i;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.starTex, color: k % 3 ? 0xffffff : GREEN, transparent: true, depthWrite: false, depthTest: false }));
      sprite.scale.setScalar(0.22 + (k % 3) * 0.08);
      sprite.position.set(st.x + Math.cos(a) * st.r * 0.6, 0.15, st.z + Math.sin(a) * st.r * 0.6);
      sprite.renderOrder = 9;
      this.scene.add(sprite);
      stars.push({ sprite, v: new THREE.Vector3(Math.cos(a) * 0.5, 0.9 + (k % 4) * 0.25, Math.sin(a) * 0.5) });
    }
    this.sparks.push({ ring, stars, t: 0 });
  }

  // The job is over or the cut closed: the water goes off with it.
  stop() {
    sfx.spray(false);
  }

  // Touch and hold: the jet goes where the finger is on the pad.
  touch(ndc, px, down) {
    if (!down || !ndc) {
      this.held = false;
      return;
    }
    this.ray.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), this.cut.camera);
    const p = this.ray.ray.intersectPlane(this.floor, new THREE.Vector3());
    if (!p) return;
    p.x = Math.max(-PAD_W / 2 + 0.2, Math.min(PAD_W / 2 - 0.1, p.x));
    p.z = Math.max(-PAD_D / 2 + 0.1, Math.min(PAD_D / 2 - 0.1, p.z));
    // Not at the loader's own feet.
    const off = new THREE.Vector2(p.x - WORKER.x, p.z - WORKER.z);
    if (off.length() < 0.9) {
      off.setLength(0.9);
      p.x = WORKER.x + off.x;
      p.z = WORKER.z + off.y;
    }
    this.want.copy(p);
    this.held = true;
    this.touched = true;
  }
}
