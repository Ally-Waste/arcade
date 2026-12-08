// Organics: an open green food-scrap cart beside the building, lid flipped
// back, full of peels, cores, lettuce, eggshells, coffee grounds, crusts and
// soiled napkins. Six things in it don't belong (a plastic bag, a can, a
// fork, a bottle, a chip bag, a jar, a foam cup or a battery, picked by the
// seed), some half buried. The loader taps each one and it pops up and out
// into the little black trash bin beside the cart. Tapping food is a miss:
// a red splat and the scrap wobbles.
//
// The phone looks straight down into the cart; the big screen sees it from
// the front and above, with the wall behind and the trash bin beside it.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { JOBS } from "../../game/content.js";
import { BASE } from "../base.js";

const H = 1.0; // the cart's rim
const TOP = { w: 0.58, d: 0.7, r: 0.08 }; // its opening, outside
const FOOT = { w: 0.5, d: 0.6, r: 0.07 };
const FILL = 0.93; // how full it is
const IX = 0.225; // where things lie inside, half width and depth
const IZ = 0.285;
const BIN = new THREE.Vector3(0.66, 0, 0.14); // the black trash bin
const BIN_H = 0.7;
const LIME = 0xd7ff3a;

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
const pick = (list, r) => list[Math.floor(r() * list.length)];

// The heap's top: a little higher in the middle.
const surf = (x, z) => FILL + 0.035 * (1 - (x / IX) ** 2 * 0.8) * (1 - (z / IZ) ** 2 * 0.8);

// ---- textures, drawn once and kept (they don't depend on the seed) ----

const texCache = new Map();
function tex(key, w, h, draw, { repeat = false, srgb = true } = {}) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  draw(g, w, h, rng(key.length * 7919 + key.charCodeAt(0) * 31 + key.charCodeAt(key.length - 1)));
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  texCache.set(key, t);
  return t;
}

const specks = (g, W, H, r, n, colors, s0, s1) => {
  for (let i = 0; i < n; i++) {
    g.fillStyle = pick(colors, r);
    g.beginPath();
    g.ellipse(r() * W, r() * H, s0 + r() * (s1 - s0), (s0 + r() * (s1 - s0)) * (0.4 + r() * 0.6), r() * 3, 0, Math.PI * 2);
    g.fill();
  }
};

// A closed wobbly outline, for peels, leaves and paper.
const blobPath = (g, cx, cy, rx, ry, r, wob = 0.12, lobes = 7) => {
  const ph = r() * 6;
  const ph2 = r() * 6;
  g.beginPath();
  for (let k = 0; k <= 64; k++) {
    const a = (k / 64) * Math.PI * 2;
    const m = 1 + wob * Math.sin(a * lobes + ph) * 0.6 + wob * Math.sin(a * 3 + ph2) * 0.5;
    const x = cx + Math.cos(a) * rx * m;
    const y = cy + Math.sin(a) * ry * m;
    k ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.closePath();
};

const T = {
  // The compost under everything: grounds, greens, peel bits, wet shine,
  // darker toward the cart's walls.
  mush: () =>
    tex("mush", 1024, 1024, (g, W, H, r) => {
      g.fillStyle = "#3d2a18";
      g.fillRect(0, 0, W, H);
      specks(g, W, H, r, 9000, ["#2a1b0f", "#4a321c", "#5a3f22", "#24160b"], 2, 7);
      specks(g, W, H, r, 1400, ["#5e7a2a", "#7a9433", "#41601f", "#8aa04a"], 3, 12);
      specks(g, W, H, r, 700, ["#c87628", "#d99a3a", "#b4542a", "#e0c48a", "#d8cfae", "#9e2a1c"], 3, 11);
      specks(g, W, H, r, 500, ["rgba(255,255,240,0.18)", "rgba(255,255,255,0.12)"], 1, 4);
      const v = g.createRadialGradient(W / 2, H / 2, W * 0.25, W / 2, H / 2, W * 0.72);
      v.addColorStop(0, "rgba(0,0,0,0)");
      v.addColorStop(1, "rgba(10,6,2,0.85)");
      g.fillStyle = v;
      g.fillRect(0, 0, W, H);
    }),
  heap: (v) =>
    tex(`heap${v}`, 256, 256, (g, W, H, r) => {
      for (let k = 0; k < 5; k++) {
        blobPath(g, W / 2 + (r() - 0.5) * W * 0.3, H / 2 + (r() - 0.5) * H * 0.3, W * (0.18 + r() * 0.12), H * (0.16 + r() * 0.1), r, 0.25, 7);
        g.fillStyle = "#2a1a0e";
        g.fill();
      }
      g.save();
      g.globalCompositeOperation = "source-atop";
      specks(g, W, H, r, 5000, ["#1a0f07", "#3a2616", "#4a3220", "#24160b"], 0.8, 2.6);
      specks(g, W, H, r, 200, ["rgba(255,240,220,0.3)"], 0.6, 1.4);
      g.restore();
    }),
  banana: (v) =>
    tex(`banana${v}`, 256, 256, (g, W, H, r) => {
      const limbs = 4;
      const base = r() * 6;
      for (let k = 0; k < limbs; k++) {
        const a = base + (k / limbs) * Math.PI * 2 + (r() - 0.5) * 0.5;
        const len = W * (0.36 + r() * 0.12);
        g.save();
        g.translate(W / 2, H / 2);
        g.rotate(a);
        const gr = g.createLinearGradient(0, 0, len, 0);
        gr.addColorStop(0, "#d9b43a");
        gr.addColorStop(0.6, v ? "#e9c84a" : "#dcc04a");
        gr.addColorStop(1, "#7a5a22");
        g.fillStyle = gr;
        g.beginPath();
        g.moveTo(0, -20);
        g.quadraticCurveTo(len * 0.6, -26, len, -3);
        g.quadraticCurveTo(len * 0.6, 22, 0, 18);
        g.closePath();
        g.fill();
        g.strokeStyle = "rgba(120,90,30,0.5)";
        g.lineWidth = 1.5;
        for (const y of [-8, 6]) {
          g.beginPath();
          g.moveTo(6, y);
          g.quadraticCurveTo(len * 0.6, y * 0.9, len - 6, 0);
          g.stroke();
        }
        g.restore();
      }
      g.save();
      g.globalCompositeOperation = "source-atop";
      specks(g, W, H, r, 90 + v * 60, ["rgba(70,40,15,0.75)", "rgba(90,55,20,0.6)"], 2, 6);
      g.restore();
      g.fillStyle = "#4b3418";
      g.beginPath();
      g.arc(W / 2, H / 2, 16, 0, Math.PI * 2);
      g.fill();
    }),
  lettuce: (v) =>
    tex(`lettuce${v}`, 256, 256, (g, W, H, r) => {
      blobPath(g, W / 2, H / 2, W * 0.44, H * 0.38, r, 0.14, 11);
      const gr = g.createRadialGradient(W * 0.3, H / 2, 10, W / 2, H / 2, W * 0.5);
      gr.addColorStop(0, v ? "#c9df8a" : "#b8d67a");
      gr.addColorStop(0.5, v ? "#79a83a" : "#679a34");
      gr.addColorStop(1, v ? "#3a6e1e" : "#2f6420");
      g.fillStyle = gr;
      g.fill();
      g.save();
      g.clip();
      g.strokeStyle = "rgba(240,250,210,0.75)";
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(W * 0.08, H / 2);
      g.lineTo(W * 0.9, H / 2 + 4);
      g.stroke();
      g.lineWidth = 2;
      for (let k = 0; k < 9; k++) {
        const x = W * (0.15 + k * 0.08);
        g.beginPath();
        g.moveTo(x, H / 2);
        g.quadraticCurveTo(x + 20, H * (k % 2 ? 0.3 : 0.7), x + 40, H * (k % 2 ? 0.12 : 0.88));
        g.stroke();
      }
      specks(g, W, H, r, 40, ["rgba(110,80,30,0.35)"], 3, 9);
      g.restore();
    }),
  orange: (v) =>
    tex(`orange${v}`, 256, 256, (g, W, H, r) => {
      blobPath(g, W / 2, H / 2, W * 0.42, H * 0.34, r, 0.22, 5);
      g.fillStyle = "#f4e6c4";
      g.fill();
      g.save();
      g.clip();
      blobPath(g, W / 2, H / 2, W * 0.37, H * 0.29, r, 0.18, 5);
      g.fillStyle = v ? "#f08a1c" : "#e9781a";
      g.fill();
      specks(g, W, H, r, 500, ["rgba(170,70,0,0.35)", "rgba(255,190,90,0.35)"], 1, 2.4);
      g.restore();
    }),
  napkin: (v) =>
    tex(`napkin${v}`, 256, 256, (g, W, H, r) => {
      g.beginPath();
      const pts = 9;
      for (let k = 0; k < pts; k++) {
        const a = (k / pts) * Math.PI * 2 + r() * 0.3;
        const d = W * (0.34 + r() * 0.12);
        g.lineTo(W / 2 + Math.cos(a) * d, H / 2 + Math.sin(a) * d);
      }
      g.closePath();
      g.fillStyle = v ? "#d9c7a4" : "#efebe2";
      g.fill();
      g.save();
      g.clip();
      g.strokeStyle = "rgba(90,80,60,0.25)";
      for (let k = 0; k < 14; k++) {
        g.lineWidth = 1 + r() * 2;
        g.beginPath();
        g.moveTo(r() * W, r() * H);
        g.lineTo(r() * W, r() * H);
        g.stroke();
      }
      for (let k = 0; k < 4; k++) {
        blobPath(g, r() * W, r() * H, 18 + r() * 30, 14 + r() * 24, r, 0.3, 6);
        g.fillStyle = pick(["rgba(170,40,20,0.45)", "rgba(110,70,30,0.4)", "rgba(200,140,40,0.35)"], r);
        g.fill();
      }
      g.restore();
    }),
  bread: () =>
    tex("bread", 256, 256, (g, W, H, r) => {
      g.beginPath();
      g.moveTo(W * 0.14, H * 0.9);
      g.lineTo(W * 0.12, H * 0.42);
      g.bezierCurveTo(W * 0.02, H * 0.08, W * 0.98, H * 0.08, W * 0.88, H * 0.42);
      g.lineTo(W * 0.86, H * 0.9);
      g.closePath();
      g.fillStyle = "#86501f";
      g.fill();
      g.save();
      g.clip();
      g.beginPath();
      g.moveTo(W * 0.21, H * 0.84);
      g.lineTo(W * 0.2, H * 0.44);
      g.bezierCurveTo(W * 0.14, H * 0.18, W * 0.86, H * 0.18, W * 0.8, H * 0.44);
      g.lineTo(W * 0.79, H * 0.84);
      g.closePath();
      g.fillStyle = "#e4c890";
      g.fill();
      specks(g, W, H, r, 260, ["rgba(170,130,70,0.5)", "rgba(250,235,200,0.6)"], 1, 3.5);
      specks(g, W, H, r, 60, ["rgba(60,30,10,0.5)"], 1, 2);
      g.restore();
    }),
  filter: () =>
    tex("filter", 256, 256, (g, W, H, r) => {
      g.beginPath();
      for (let k = 0; k <= 96; k++) {
        const a = (k / 96) * Math.PI * 2;
        const d = W * 0.46 * (1 + 0.045 * Math.sin(a * 24));
        g.lineTo(W / 2 + Math.cos(a) * d, H / 2 + Math.sin(a) * d);
      }
      g.closePath();
      g.fillStyle = "#e3cfa6";
      g.fill();
      g.save();
      g.clip();
      blobPath(g, W / 2, H / 2, W * 0.32, H * 0.3, r, 0.12, 6);
      g.fillStyle = "#25170c";
      g.fill();
      specks(g, W, H, r, 1500, ["#1a0f07", "#3a2616", "#4a3220"], 0.8, 2.2);
      g.restore();
      g.save();
      g.globalCompositeOperation = "destination-in";
      blobPath(g, W / 2, H / 2, W * 0.5, H * 0.5, r, 0.02, 3);
      g.fill();
      g.restore();
    }),
  core: () =>
    tex("core", 64, 256, (g, W, H, r) => {
      const gr = g.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, "#8e1a18");
      gr.addColorStop(0.17, "#b8322a");
      gr.addColorStop(0.2, "#efdcae");
      gr.addColorStop(0.45, "#d9b47a");
      gr.addColorStop(0.55, "#d8b47c");
      gr.addColorStop(0.8, "#efdcae");
      gr.addColorStop(0.83, "#b8322a");
      gr.addColorStop(1, "#7a1614");
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
      specks(g, W, H * 0.6, r, 60, ["rgba(140,90,40,0.35)"], 1, 4);
      g.fillStyle = "#3a2010";
      for (let k = 0; k < 4; k++) {
        g.beginPath();
        g.ellipse(8 + k * 16, H * 0.5, 3, 7, 0, 0, Math.PI * 2);
        g.fill();
      }
    }),
  speckle: () =>
    tex("speckle", 128, 128, (g, W, H, r) => {
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, W, H);
      specks(g, W, H, r, 260, ["rgba(120,90,60,0.25)", "rgba(80,60,40,0.18)"], 0.6, 1.8);
    }, { repeat: true }),
  slice: (v) =>
    tex(`slice${v}`, 128, 128, (g, W, H, r) => {
      g.fillStyle = v ? "#3f7a2a" : "#d9661a";
      g.fillRect(0, 0, W, H);
      g.fillStyle = v ? "#cfe6a8" : "#f08a2a";
      g.beginPath();
      g.arc(W / 2, H / 2, W * 0.42, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = v ? "#e6f2c8" : "#f6a648";
      g.beginPath();
      g.arc(W / 2, H / 2, W * 0.2, 0, Math.PI * 2);
      g.fill();
      if (v) specks(g, W, H, r, 14, ["#f4f8e4"], 2, 4);
    }),
  // ---- the things that don't belong ----
  can: (v) =>
    tex(`can${v}`, 256, 128, (g, W, H) => {
      g.fillStyle = v ? "#1d5fb8" : "#c8202a";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#f4f4f4";
      g.beginPath();
      g.moveTo(0, H * 0.62);
      for (let x = 0; x <= W; x += 8) g.lineTo(x, H * 0.62 + Math.sin(x / 26) * 10);
      for (let x = W; x >= 0; x -= 8) g.lineTo(x, H * 0.74 + Math.sin(x / 26) * 10);
      g.fill();
      g.font = "italic 900 46px system-ui, sans-serif";
      g.fillText(v ? "FIZZ" : "COLA", 26, H * 0.48);
      g.fillText(v ? "FIZZ" : "COLA", 26 + W / 2, H * 0.48);
      g.fillStyle = "#c9ccd0";
      g.fillRect(0, 0, W, 9);
      g.fillRect(0, H - 9, W, 9);
    }),
  bottle: () =>
    tex("bottle", 256, 64, (g, W, H) => {
      const gr = g.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, "#1a7fd6");
      gr.addColorStop(1, "#0b4f9a");
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#fff";
      g.font = "800 26px system-ui, sans-serif";
      g.fillText("SPRING", 14, 42);
      g.fillText("SPRING", 14 + W / 2, 42);
      g.fillStyle = "#9fd8ff";
      g.fillRect(0, 50, W, 4);
    }),
  chips: (v) =>
    tex(`chips${v}`, 256, 256, (g, W, H, r) => {
      const gr = g.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, v ? "#2a9a3a" : "#f7c51c");
      gr.addColorStop(1, v ? "#13652a" : "#e8861a");
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#d4241e";
      g.fillRect(0, H * 0.3, W, H * 0.22);
      g.fillStyle = "#fff";
      g.font = "italic 900 50px system-ui, sans-serif";
      g.textAlign = "center";
      g.fillText("CHIPS", W / 2, H * 0.47);
      for (let k = 0; k < 6; k++) {
        g.fillStyle = pick(["#f3d27a", "#e9bd5a", "#f6df9a"], r);
        g.beginPath();
        g.ellipse(W * (0.25 + r() * 0.5), H * (0.62 + r() * 0.22), 26, 18, r() * 3, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = "rgba(255,255,255,0.35)";
      for (const y of [0, H - 22]) for (let x = 0; x < W; x += 10) g.fillRect(x, y, 4, 22);
    }),
  bag: () =>
    tex("bag", 256, 256, (g, W, H, r) => {
      g.fillStyle = "#f3f3ee";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#d22a2a";
      g.font = "900 30px system-ui, sans-serif";
      g.textAlign = "center";
      for (let k = 0; k < 3; k++) g.fillText("THANK YOU", W / 2, 60 + k * 72);
      g.strokeStyle = "rgba(120,120,120,0.35)";
      for (let k = 0; k < 30; k++) {
        g.lineWidth = 1 + r() * 2;
        g.beginPath();
        g.moveTo(r() * W, r() * H);
        g.lineTo(r() * W, r() * H);
        g.stroke();
      }
    }),
  jar: () =>
    tex("jar", 256, 64, (g, W, H) => {
      g.fillStyle = "#f2e6c8";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#b8281c";
      g.font = "900 30px Georgia, serif";
      g.fillText("SALSA", 20, 44);
      g.fillText("SALSA", 20 + W / 2, 44);
      g.fillStyle = "#3e7a2a";
      g.fillRect(0, 0, W, 7);
      g.fillRect(0, H - 7, W, 7);
    }),
  battery: () =>
    tex("battery", 256, 64, (g, W, H) => {
      g.fillStyle = "#141414";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#c46a1e";
      g.fillRect(0, 0, W, H * 0.34);
      g.fillStyle = "#fff";
      g.font = "800 13px system-ui, sans-serif";
      g.save();
      g.translate(0, H);
      g.rotate(-Math.PI / 2);
      g.restore();
      for (let k = 0; k < 2; k++) g.fillText("ALKALINE  +", 20 + k * 128, H * 0.7);
    }),
  shade: () =>
    tex("shade", 128, 128, (g, W, H) => {
      const gr = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2);
      gr.addColorStop(0, "rgba(8,4,0,0.85)");
      gr.addColorStop(0.55, "rgba(8,4,0,0.55)");
      gr.addColorStop(1, "rgba(8,4,0,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
    }),
  splat: () =>
    tex("splat", 256, 256, (g, W, H, r) => {
      g.fillStyle = "#e3261c";
      blobPath(g, W / 2, H / 2, W * 0.26, H * 0.26, r, 0.3, 9);
      g.fill();
      for (let k = 0; k < 14; k++) {
        const a = r() * Math.PI * 2;
        const d = W * (0.3 + r() * 0.16);
        g.beginPath();
        g.arc(W / 2 + Math.cos(a) * d, H / 2 + Math.sin(a) * d, 4 + r() * 10, 0, Math.PI * 2);
        g.fill();
      }
    }),
  sticker: () =>
    tex("sticker", 512, 256, (g, W, H) => {
      g.fillStyle = "#f5f3ea";
      g.beginPath();
      g.roundRect(4, 4, W - 8, H - 8, 26);
      g.fill();
      g.fillStyle = "#2f7a33";
      g.beginPath();
      g.roundRect(18, 18, W - 36, H - 36, 18);
      g.fill();
      // a leaf
      g.fillStyle = "#cfe88a";
      g.beginPath();
      g.moveTo(70, 190);
      g.bezierCurveTo(40, 120, 90, 60, 170, 50);
      g.bezierCurveTo(170, 140, 130, 190, 70, 190);
      g.fill();
      g.strokeStyle = "#2f7a33";
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(66, 196);
      g.quadraticCurveTo(110, 130, 160, 64);
      g.stroke();
      g.fillStyle = "#fff";
      g.font = "900 58px system-ui, sans-serif";
      g.fillText("FOOD", 200, 112);
      g.fillText("SCRAPS", 200, 172);
      g.font = "700 26px system-ui, sans-serif";
      g.fillText("ORGANICS ONLY", 200, 214);
    }),
  plastic: () =>
    tex("plastic", 256, 256, (g, W, H, r) => {
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, W, H);
      specks(g, W, H, r, 1600, ["rgba(0,0,0,0.05)", "rgba(255,255,255,0.4)", "rgba(0,0,0,0.08)"], 0.6, 2);
      for (let y = 0; y < H; y += 3) {
        g.fillStyle = `rgba(0,0,0,${0.02 + r() * 0.03})`;
        g.fillRect(0, y, W, 1);
      }
    }, { repeat: true }),
};

// The things that don't belong get more shine and a faint rim of light, so
// they lift off the heap.
function sheen(mat) {
  mat.envMapIntensity = 1.8;
  mat.roughness = Math.max(0.06, mat.roughness * 0.7);
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      "#include <dithering_fragment>",
      "float rimK = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.5);\ngl_FragColor.rgb += vec3(1.0, 0.98, 0.9) * rimK * 0.55;\n#include <dithering_fragment>",
    );
  };
  mat.customProgramCacheKey = () => "organics-rim";
}

// ---- shapes ----

// A rounded rectangle, as a loop of [x, z].
function rrLoop(w, d, rad, seg = 6) {
  const pts = [];
  const cx = w / 2 - rad;
  const cz = d / 2 - rad;
  const corners = [[cx, cz, 0], [-cx, cz, Math.PI / 2], [-cx, -cz, Math.PI], [cx, -cz, Math.PI * 1.5]];
  for (const [x, z, a0] of corners) for (let k = 0; k <= seg; k++) {
    const a = a0 + (k / seg) * (Math.PI / 2);
    pts.push([x + Math.cos(a) * rad, z + Math.sin(a) * rad]);
  }
  return pts;
}

// A surface swept through rounded-rectangle loops, bottom to top and over
// the rim: the walls of a cart in one piece.
function loft(profile) {
  const loops = profile.map((p) => rrLoop(p.w, p.d, p.r));
  const n = loops[0].length;
  const pos = [];
  const uv = [];
  const idx = [];
  loops.forEach((loop, j) => {
    for (let i = 0; i <= n; i++) {
      const [x, z] = loop[i % n];
      pos.push(x, profile[j].y, z);
      uv.push(i / n, profile[j].y);
    }
  });
  for (let j = 0; j < loops.length - 1; j++)
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      const b = a + n + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// A cart's walls: tapered out to the rim, a lip, then back down inside.
function cartShell(top, foot, h, inside) {
  const lip = 0.025;
  const at = (k) => ({ w: foot.w + (top.w - foot.w) * k, d: foot.d + (top.d - foot.d) * k, r: foot.r + (top.r - foot.r) * k });
  const t = 0.022;
  const p = (s, y, dw = 0) => ({ w: s.w + dw, d: s.d + dw, r: s.r + dw / 2, y });
  return loft([
    p(at(0), 0.04, -0.03),
    p(at(0.04), 0.0),
    p(at(0.5), h * 0.5),
    p(at(0.96), h - 0.05),
    p(at(1), h - 0.045, lip),
    p(at(1), h - 0.005, lip),
    p(at(1), h, lip * 0.5),
    p(at(1), h, -t),
    p(at(0.97), h - 0.04, -t * 2),
    p(at(inside / h), inside, -t * 2),
  ]);
}

// A flat piece (a peel, a leaf, a napkin) bent and crumpled, lying in x-z,
// 1 across. shape(x, z) is its height.
function card(shape, seg = 10) {
  const g = new THREE.PlaneGeometry(1, 1, seg, seg);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, shape(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  return g;
}

// A lumpy blob, about 1 across.
function blob(r, lump = 0.18, detail = 2) {
  const g = new THREE.IcosahedronGeometry(0.5, detail);
  const p = g.attributes.position;
  const waves = Array.from({ length: 4 }, () => [new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), 2 + r() * 4, r() * 6]);
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let m = 1;
    for (const [d, f, ph] of waves) m += lump * Math.sin(v.dot(d) * f * 2 + ph) * 0.5;
    v.multiplyScalar(m);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// The things that don't belong. Each lies at its origin on the heap; rad is
// about how far it reaches from its middle.
const BAD = {
  bag(r, m) {
    const g = new THREE.Group();
    const mat = m.phys({ map: T.bag(), transparent: true, opacity: 0.9, roughness: 0.42, clearcoat: 0.6, side: THREE.DoubleSide });
    const ph = r() * 6;
    const sheet = new THREE.Mesh(card((x, z) => 0.05 * Math.sin(x * 13 + ph) * Math.cos(z * 11) + 0.03 * Math.sin(z * 23 + ph) + 0.06 * (1 - x * x * 4), 18), mat);
    sheet.scale.set(0.19, 0.19, 0.15);
    sheet.position.y = 0.006;
    const knot = new THREE.Mesh(blob(r, 0.5, 3), mat);
    knot.scale.set(0.075, 0.04, 0.065);
    knot.position.set(-0.04, 0.02, 0);
    g.add(sheet, knot);
    for (const s of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.005, 6, 16, Math.PI), mat);
      h.position.set(-0.085, 0.012, s * 0.02);
      h.rotation.set(-Math.PI / 2 + 0.3, 0, Math.PI / 2);
      g.add(h);
    }
    return { g, rad: 0.1 };
  },
  can(r, m) {
    const g = new THREE.Group();
    const v = r() < 0.5 ? 1 : 0;
    const silver = m.std({ color: 0xc9cdd2, metalness: 0.85, roughness: 0.28 });
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.122, 28), [m.std({ map: T.can(v), metalness: 0.55, roughness: 0.3 }), silver, silver]);
    can.rotation.z = Math.PI / 2;
    can.position.y = 0.028;
    if (r() < 0.5) can.scale.set(1, 1, 0.72); // a bit crushed
    g.add(can);
    return { g, rad: 0.07 };
  },
  fork(r, m) {
    const s = new THREE.Shape();
    const L = 0.2;
    s.moveTo(-L / 2, -0.007);
    s.lineTo(0.02, -0.006);
    s.quadraticCurveTo(0.04, -0.016, 0.05, -0.016);
    s.lineTo(L / 2, -0.016);
    for (let k = 0; k < 3; k++) {
      const y = -0.016 + (k + 1) * 0.008;
      s.lineTo(L / 2, y - 0.0025);
      s.lineTo(0.062, y - 0.0018);
      s.lineTo(0.062, y + 0.0018);
      s.lineTo(L / 2, y + 0.0025);
    }
    s.lineTo(L / 2, 0.016);
    s.lineTo(0.05, 0.016);
    s.quadraticCurveTo(0.04, 0.016, 0.02, 0.006);
    s.lineTo(-L / 2 + 0.004, 0.008);
    s.quadraticCurveTo(-L / 2 - 0.004, 0, -L / 2, -0.007);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0012, bevelSegments: 2 });
    geo.rotateX(-Math.PI / 2);
    const f = new THREE.Mesh(geo, m.phys({ color: r() < 0.5 ? 0xf6f6f2 : 0x202020, roughness: 0.3, clearcoat: 0.8 }));
    f.position.y = 0.006;
    f.rotation.z = 0.08;
    const g = new THREE.Group();
    g.add(f);
    return { g, rad: 0.1 };
  },
  bottle(r, m) {
    const g = new THREE.Group();
    const prof = [[0.001, 0], [0.028, 0.002], [0.032, 0.012], [0.032, 0.12], [0.026, 0.15], [0.013, 0.172], [0.012, 0.19]].map(([x, y]) => new THREE.Vector2(x, y));
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), m.phys({ color: 0xd6ecff, transparent: true, opacity: 0.5, roughness: 0.06, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }));
    const label = new THREE.Mesh(new THREE.CylinderGeometry(0.0326, 0.0326, 0.055, 28, 1, true), m.std({ map: T.bottle(), roughness: 0.4 }));
    label.position.y = 0.07;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.02, 20), m.std({ color: 0x1565c0, roughness: 0.4 }));
    cap.position.y = 0.198;
    const b = new THREE.Group();
    b.add(body, label, cap);
    b.rotation.z = Math.PI / 2;
    b.position.set(0.095, 0.03, 0);
    g.add(b);
    return { g, rad: 0.11 };
  },
  chips(r, m) {
    const geo = new THREE.BoxGeometry(1, 1, 1, 12, 2, 14);
    const p = geo.attributes.position;
    const ph = r() * 6;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      const puff = Math.max(0, 1 - (2 * x) ** 2) ** 0.5 * Math.max(0, 1 - (2.2 * z) ** 6);
      p.setY(i, Math.sign(p.getY(i)) * 0.5 * (0.08 + 0.92 * puff) + 0.12 * Math.sin(x * 9 + ph) * Math.sin(z * 7) * puff);
    }
    geo.computeVertexNormals();
    const bag = new THREE.Mesh(geo, m.std({ map: T.chips(r() < 0.5 ? 1 : 0), metalness: 0.45, roughness: 0.32 }));
    bag.scale.set(0.13, 0.04, 0.19);
    bag.position.y = 0.018;
    bag.rotation.y = Math.PI / 2;
    const g = new THREE.Group();
    g.add(bag);
    return { g, rad: 0.1 };
  },
  jar(r, m) {
    const j = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.09, 28), m.phys({ color: 0xd8efe2, transparent: true, opacity: 0.42, roughness: 0.04, clearcoat: 1, depthWrite: false }));
    const smear = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.03, 20), m.std({ color: 0xa8321c, roughness: 0.5, transparent: true, opacity: 0.8 }));
    smear.position.y = -0.028;
    const label = new THREE.Mesh(new THREE.CylinderGeometry(0.0386, 0.0386, 0.046, 28, 1, true), m.std({ map: T.jar(), roughness: 0.7 }));
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.018, 28), m.std({ color: 0xcaa23a, metalness: 0.85, roughness: 0.3 }));
    lid.position.y = 0.053;
    j.add(glass, smear, label, lid);
    j.rotation.z = Math.PI / 2;
    j.position.y = 0.034;
    const g = new THREE.Group();
    g.add(j);
    return { g, rad: 0.075 };
  },
  cup(r, m) {
    const c = new THREE.Group();
    const foam = m.std({ map: T.speckle(), color: 0xf8f8f4, roughness: 0.95, side: THREE.DoubleSide });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.031, 0.105, 28, 1, true), foam);
    const base = new THREE.Mesh(new THREE.CircleGeometry(0.031, 24), foam);
    base.rotation.x = Math.PI / 2;
    base.position.y = -0.0525;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.003, 6, 28), foam);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.0525;
    c.add(wall, base, rim);
    c.rotation.z = Math.PI / 2 + 0.12;
    c.position.y = 0.034;
    if (r() < 0.5) c.scale.set(1, 1, 0.75);
    const g = new THREE.Group();
    g.add(c);
    return { g, rad: 0.075 };
  },
  battery(r, m) {
    const b = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.09, 24), [m.std({ map: T.battery(), metalness: 0.5, roughness: 0.35 }), m.std({ color: 0xb0b4b8, metalness: 0.9, roughness: 0.25 }), m.std({ color: 0x9aa0a6, metalness: 0.9, roughness: 0.3 })]);
    const nub = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.008, 14), m.std({ color: 0xc0c4c8, metalness: 0.9, roughness: 0.25 }));
    nub.position.y = 0.049;
    b.add(body, nub);
    b.rotation.z = Math.PI / 2;
    b.position.y = 0.02;
    const g = new THREE.Group();
    g.add(b);
    return { g, rad: 0.06 };
  },
};

export class Organics {
  build(cut, seed) {
    this.cut = cut;
    const S = (this.scene = cut.scene);
    S.background = new THREE.Color(0x1a1c1f);
    const r = rng(seed);
    this.r = r;
    const mats = [];
    const m = {
      std: (o) => (mats.push(new THREE.MeshStandardMaterial({ roughness: 0.6, ...o })), mats[mats.length - 1]),
      phys: (o) => (mats.push(new THREE.MeshPhysicalMaterial({ roughness: 0.6, ...o })), mats[mats.length - 1]),
    };
    this.m = m;
    this.buildYard(S);
    this.buildCart(S);
    this.buildBin(S);

    // The six that don't belong, spread over the heap, a couple half buried.
    const n = JOBS.organics.n;
    const kinds = shuffle(Object.keys(BAD), r).slice(0, n);
    const cells = shuffle([[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]], r);
    const buried = new Set(shuffle([0, 1, 2, 3, 4, 5], r).slice(0, 2));
    this.pick = [];
    this.items = kinds.map((k, i) => {
      const made = BAD[k](r, m);
      const [cx, cz] = cells[i];
      const x = cx * IX * 0.5 + (r() - 0.5) * IX * 0.45;
      const z = cz * IZ * 0.64 + (r() - 0.5) * IZ * 0.3;
      const g = made.g;
      g.rotation.set((r() - 0.5) * 0.25, r() * Math.PI * 2, (r() - 0.5) * 0.2);
      const sunk = buried.has(i);
      // Sitting up on the heap (the buried ones only a little in it), so a
      // close look picks them out.
      g.position.set(x, surf(x, z) + (sunk ? -0.004 : 0.008), z);
      S.add(g);
      const it = { i, kind: k, g, rad: made.rad, x, z, buried: sunk, gone: null, mats: [], flash: 0 };
      g.traverse((o) => {
        if (!o.isMesh) return;
        o.userData.item = it;
        this.pick.push(o);
        for (const mm of [o.material].flat()) it.mats.push(mm);
      });
      for (const mm of it.mats) sheen(mm);
      // A dark contact shadow on the heap around it.
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: T.shade(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      sh.rotation.x = -Math.PI / 2;
      // Bigger and a touch down and to the side, as if it stands up off the heap.
      sh.scale.setScalar(made.rad * 3.3);
      sh.position.set(x + made.rad * 0.25, g.position.y + 0.003, z + made.rad * 0.3);
      S.add(sh);
      it.shadow = sh;
      return it;
    });
    this.buildFood(S, r);
    this.buildFlies(S, r);

    // The tap ripple (big screen), sparks as things go, the miss splat.
    this.ripples = [];
    this.splats = [];
    this.sparks = [];
    this.wobble = null;
    this.pendingSplat = 0;
    this.lastAim = null;
    this.ray = new THREE.Raycaster();
    this.aimFor = 0;
    this.missWait = 0;
  }

  // The building's side: a brick wall on a concrete footing, paving, a
  // downspout; daylight from the front and above.
  buildYard(S) {
    S.add(new THREE.HemisphereLight(0xeaf2ff, 0x5a4a3a, 0.85));
    const sun = new THREE.DirectionalLight(0xfff1dc, 1.6);
    sun.position.set(1.5, 4, 2.5);
    S.add(sun);
    const fill = new THREE.PointLight(0xfff0d8, 0.5, 3, 1.5);
    fill.position.set(0, 1.9, 0.3); // light into the cart
    S.add(fill);
    const loader = new THREE.TextureLoader();
    const tx = (file, rx, ry, srgb, mat, slot) =>
      loader.load(`${BASE}assets/tex/${file}.jpg`, (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(rx, ry);
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        mat[slot] = t;
        mat.needsUpdate = true;
      });
    const ground = this.m.std({ color: 0xbdb6aa, roughness: 0.95 });
    for (const [f, s, slot] of [["Color", true, "map"], ["NormalGL", false, "normalMap"], ["Roughness", false, "roughnessMap"]]) tx(`PavingStones070_${f}`, 5, 4, s, ground, slot);
    const gp = new THREE.Mesh(new THREE.PlaneGeometry(10, 8), ground);
    gp.rotation.x = -Math.PI / 2;
    gp.position.set(0, 0, 2.5);
    S.add(gp);
    const brick = this.m.std({ color: 0xffffff, roughness: 0.9 });
    for (const [f, s, slot] of [["Color", true, "map"], ["NormalGL", false, "normalMap"], ["Roughness", false, "roughnessMap"]]) tx(`Bricks059_${f}`, 4, 1.6, s, brick, slot);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(10, 4), brick);
    wall.position.set(0, 2.15, -0.72);
    S.add(wall);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(10, 0.3, 0.1), this.m.std({ color: 0x9d9a93, roughness: 0.95 }));
    foot.position.set(0, 0.15, -0.68);
    S.add(foot);
    const pipe = this.m.std({ color: 0x8b8f93, metalness: 0.4, roughness: 0.5 });
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 4, 16), pipe);
    spout.position.set(-0.75, 2.2, -0.62);
    S.add(spout);
    // A soft shadow under the cart and the bin.
    const shadow = (x, z, w, d) => {
      const s = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.45, depthWrite: false }));
      s.rotation.x = -Math.PI / 2;
      s.scale.set(w, d, 1);
      s.position.set(x, 0.004, z);
      S.add(s);
      return s;
    };
    shadow(0, -0.02, 0.85, 0.95);
    this.binShadow = shadow(BIN.x, BIN.z, 0.6, 0.6);
  }

  // The green organics cart: walls with a rolled rim, the lid flipped back
  // over the wheels, a handle, wheels and a FOOD SCRAPS sticker.
  buildCart(S) {
    const m = this.m;
    const green = m.std({ color: 0x2e7d35, roughness: 0.5, map: T.plastic(), side: THREE.DoubleSide });
    const shell = new THREE.Mesh(cartShell(TOP, FOOT, H, FILL - 0.08), green);
    S.add(shell);
    // The heap's top, below the scraps.
    const mush = new THREE.Mesh(
      card((x, z) => surf(x * IX * 2.4, z * IZ * 2.4) - FILL + Math.sin(x * 31) * Math.cos(z * 27) * 0.004, 40),
      m.phys({ map: T.mush(), color: 0xa8a5a0, roughness: 0.62, clearcoat: 0.45, clearcoatRoughness: 0.4 }),
    );
    mush.scale.set(TOP.w - 0.03, 1, TOP.d - 0.03);
    mush.position.y = FILL - 0.012;
    S.add(mush);
    this.mush = mush;
    // The lid, open, leaning back.
    const hinge = new THREE.Group();
    hinge.position.set(0, H + 0.01, -TOP.d / 2 - 0.035);
    hinge.rotation.x = -1.98;
    const lid = new THREE.Mesh(new RoundedBoxGeometry(TOP.w + 0.06, 0.04, TOP.d + 0.06, 3, 0.016), green);
    lid.position.set(0, 0.02, (TOP.d + 0.06) / 2);
    const ribMat = m.std({ color: 0x276d2e, roughness: 0.55 });
    for (const x of [-0.18, 0, 0.18]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.014, TOP.d - 0.06), ribMat);
      rib.position.set(x, 0.045, (TOP.d + 0.06) / 2);
      hinge.add(rib);
    }
    hinge.add(lid);
    S.add(hinge);
    // The handle across the back, the axle and wheels below.
    const dark = m.std({ color: 0x1f2326, roughness: 0.6 });
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, TOP.w - 0.06, 14), green);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, H - 0.03, -TOP.d / 2 - 0.07);
    S.add(bar);
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.08), green);
      arm.position.set(s * (TOP.w / 2 - 0.06), H - 0.03, -TOP.d / 2 - 0.035);
      S.add(arm);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 24), dark);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(s * (FOOT.w / 2 + 0.01), 0.1, -FOOT.d / 2 - 0.02);
      S.add(wheel);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.054, 16), m.std({ color: 0x5a5f64, roughness: 0.5, metalness: 0.3 }));
      hub.rotation.z = Math.PI / 2;
      hub.position.copy(wheel.position);
      S.add(hub);
    }
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, FOOT.w + 0.06, 10), m.std({ color: 0x9aa0a6, metalness: 0.7, roughness: 0.35 }));
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, 0.1, -FOOT.d / 2 - 0.02);
    S.add(axle);
    // The sticker on the front.
    const lean = Math.atan2((TOP.d - FOOT.d) / 2, H);
    const sticker = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.18), m.std({ map: T.sticker(), roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }));
    sticker.position.set(0, 0.68, (FOOT.d + (TOP.d - FOOT.d) * 0.68) / 2 + 0.004);
    sticker.rotation.x = -lean;
    S.add(sticker);
  }

  // The little black trash bin beside it, lid up, a bag liner inside.
  buildBin(S) {
    const m = this.m;
    const black = m.std({ color: 0x1e2124, roughness: 0.55, map: T.plastic(), side: THREE.DoubleSide });
    const top = { w: 0.38, d: 0.42, r: 0.06 };
    // All of it in one group, so a tall screen can stand it in front of the
    // cart, where the phone can see it (see frame).
    const g = (this.binG = new THREE.Group());
    g.position.copy(BIN);
    S.add(g);
    const shell = new THREE.Mesh(cartShell(top, { w: 0.32, d: 0.36, r: 0.05 }, BIN_H, 0.2), black);
    g.add(shell);
    const liner = new THREE.Mesh(new THREE.PlaneGeometry(top.w - 0.05, top.d - 0.05), m.std({ color: 0x0c0d0e, roughness: 0.3 }));
    liner.rotation.x = -Math.PI / 2;
    liner.position.set(0, BIN_H - 0.12, 0);
    g.add(liner);
    const hinge = new THREE.Group();
    hinge.position.set(0, BIN_H + 0.01, -top.d / 2 - 0.03);
    hinge.rotation.x = -1.95;
    const lid = new THREE.Mesh(new RoundedBoxGeometry(top.w + 0.05, 0.035, top.d + 0.05, 3, 0.014), black);
    lid.position.set(0, 0.018, (top.d + 0.05) / 2);
    hinge.add(lid);
    g.add(hinge);
    this.binTop = new THREE.Vector3(BIN.x, BIN_H + 0.12, BIN.z);
  }

  // The food: peels, leaves, cores, shells, crusts, grounds and napkins,
  // heaped over the compost. Clear of the middles of the things that don't
  // belong, except a few laid over the buried ones.
  buildFood(S, r) {
    const m = this.m;
    // A touch darker and duller than life, so what doesn't belong reads.
    const wet = (o) => {
      const mat = m.phys({ roughness: 0.62, clearcoat: 0.3, clearcoatRoughness: 0.35, ...o });
      const c = mat.color;
      const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
      c.lerp(new THREE.Color(l, l, l), 0.3).multiplyScalar(0.78);
      return mat;
    };
    const flat = (map) => wet({ map, alphaTest: 0.5, side: THREE.DoubleSide });
    const bend = (k, crumple, ph) => (x, z) => k * (x * x + z * z) + crumple * Math.sin(x * 11 + ph) * Math.cos(z * 9 + ph * 1.7);
    const geos = {
      peelUp: [0, 1].map((v) => card(bend(0.32, 0.02, v * 3))),
      leaf: [0, 1].map((v) => card((x, z) => 0.18 * (x * x + z * z) + 0.035 * Math.sin(Math.atan2(z, x) * 9 + v) * Math.hypot(x, z) * 2)),
      cap: [0, 1].map((v) => card((x, z) => 0.22 * (0.5 - (x * x + z * z)) + 0.02 * Math.sin(x * 13 + v * 2))),
      crumple: [0, 1, 2].map((v) => card(bend(0.05, 0.05, v * 2.1), 14)),
      blob: [0, 1, 2, 3].map(() => blob(r, 0.35, 3)),
    };
    const coreGeo = new THREE.LatheGeometry([[0.001, -0.5], [0.24, -0.48], [0.4, -0.4], [0.42, -0.28], [0.24, -0.14], [0.17, 0], [0.22, 0.14], [0.4, 0.27], [0.44, 0.38], [0.3, 0.47], [0.001, 0.5]].map(([x, y]) => new THREE.Vector2(x, y)), 18);
    const shellGeo = new THREE.SphereGeometry(0.5, 18, 10, 0, Math.PI * 2, 0, 1.75);
    const crustGeo = (() => {
      const g = new THREE.BoxGeometry(1, 0.22, 0.24, 16, 1, 1);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const a = p.getX(i) * 1.3;
        const rr = 0.5 + p.getZ(i);
        p.setX(i, Math.sin(a) * rr);
        p.setZ(i, Math.cos(a) * rr - 0.4);
      }
      g.computeVertexNormals();
      return g;
    })();
    const sliceGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.2, 20);
    const mt = {
      banana: [0, 1].map((v) => flat(T.banana(v))),
      lettuce: [0, 1].map((v) => flat(T.lettuce(v))),
      orange: [0, 1].map((v) => flat(T.orange(v))),
      napkin: [0, 1].map((v) => wet({ map: T.napkin(v), alphaTest: 0.5, side: THREE.DoubleSide, clearcoat: 0.1, roughness: 0.9 })),
      bread: flat(T.bread()),
      filter: wet({ map: T.filter(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 }),
      heap: [0, 1].map((v) => flat(T.heap(v))),
      core: wet({ map: T.core() }),
      egg: [0xe3d8c4, 0xc8975f].map((c) => wet({ map: T.speckle(), color: c, side: THREE.DoubleSide, roughness: 0.7, clearcoat: 0.2 })),
      crust: wet({ color: 0x7e4a1e, roughness: 0.85, clearcoat: 0.1 }),
      slice: [0, 1].map((v) => wet({ map: T.slice(v) })),
      bits: [0xc43a24, 0xe07a1f, 0xb89263, 0x5f8a2a, 0xe8dcc0, 0x6a3a1a].map((c) => wet({ color: c })),
    };
    // What a scrap is: its look, size and how it lies.
    const FOOD = [
      { w: 3, make: () => [geos.peelUp[r() < 0.5 ? 0 : 1], pick(mt.banana, r), 0.17 + r() * 0.05, 1] },
      { w: 5, make: () => [pick(geos.leaf, r), pick(mt.lettuce, r), 0.13 + r() * 0.07, 1] },
      { w: 4, make: () => [pick(geos.cap, r), pick(mt.orange, r), 0.08 + r() * 0.05, 1] },
      { w: 2, make: () => [pick(geos.crumple, r), pick(mt.napkin, r), 0.12 + r() * 0.04, 1] },
      { w: 2, make: () => [pick(geos.leaf, r), mt.bread, 0.09 + r() * 0.02, 0.4] },
      { w: 1.5, make: () => [geos.leaf[0], mt.filter, 0.12 + r() * 0.02, 0.8] },
      { w: 4, make: () => [pick(geos.cap, r), pick(mt.heap, r), 0.09 + r() * 0.05, 0.6] },
      { w: 0.8, make: () => [coreGeo, mt.core, 0.06 + r() * 0.012, "core"] },
      { w: 1.5, make: () => [shellGeo, pick(mt.egg, r), 0.045 + r() * 0.01, "shell"] },
      { w: 2, make: () => [crustGeo, mt.crust, 0.09 + r() * 0.03, 0.9] },
      { w: 3, make: () => [sliceGeo, pick(mt.slice, r), 0.03 + r() * 0.01, 0.6] },
      { w: 5, make: () => [pick(geos.blob, r), pick(mt.bits, r), 0.025 + r() * 0.025, 0.55] },
    ];
    const total = FOOD.reduce((s, f) => s + f.w, 0);
    const draw = () => {
      let k = r() * total;
      for (const f of FOOD) if ((k -= f.w) <= 0) return f;
      return FOOD[0];
    };
    this.food = [];
    const place = (geo, mat, size, how, x, z, y) => {
      const mesh = new THREE.Mesh(geo, mat);
      const yaw = r() * Math.PI * 2;
      if (how === "core") {
        mesh.scale.setScalar(size);
        mesh.rotation.set(Math.PI / 2, yaw, (r() - 0.5) * 0.6, "YXZ");
        y += size * 0.2;
      } else if (how === "shell") {
        mesh.scale.set(size, size * 1.15, size);
        mesh.rotation.set(r() < 0.5 ? Math.PI * 0.9 : 0.6 + r() * 0.6, yaw, (r() - 0.5) * 0.5);
        y += size * 0.25;
      } else {
        mesh.scale.set(size, size * how, size);
        mesh.rotation.set((r() - 0.5) * 0.35, yaw, (r() - 0.5) * 0.35);
      }
      mesh.position.set(x, y, z);
      mesh.userData.food = { base: mesh.rotation.clone(), y };
      S.add(mesh);
      this.food.push(mesh);
      this.pick.push(mesh);
      return mesh;
    };
    // Scraps over the heap, kept off the things that should stand out.
    let tries = 0;
    while (this.food.length < 160 && tries++ < 1600) {
      const x = (r() * 2 - 1) * IX;
      const z = (r() * 2 - 1) * IZ;
      const f = draw();
      const [geo, mat, size, how] = f.make();
      let y = surf(x, z) + r() * 0.012;
      let ok = true;
      for (const it of this.items) {
        const d = Math.hypot(x - it.x, z - it.z);
        if (d < it.rad * 0.75 + size * 0.35) ok = false;
        else if (d < it.rad + size * 0.5) y -= 0.012; // tucked under its edge
      }
      if (!ok) continue;
      place(geo, mat, size, how, x, z, y);
    }
    // Over the buried ones: a leaf or napkin across part of each.
    for (const it of this.items) {
      if (!it.buried) continue;
      for (let k = 0; k < 2; k++) {
        const a = r() * Math.PI * 2;
        const d = it.rad * (0.55 + r() * 0.2);
        const x = it.x + Math.cos(a) * d;
        const z = it.z + Math.sin(a) * d;
        const f = FOOD[pick([1, 1, 3, 2, 0], r)];
        const [geo, mat, size, how] = f.make();
        place(geo, mat, size * 0.95, how, x, z, surf(x, z) + 0.03 + k * 0.008);
      }
    }
  }

  // A few fruit flies over the heap.
  buildFlies(S, r) {
    const body = this.m.std({ color: 0x2a1a10, roughness: 0.5 });
    const wing = new THREE.MeshBasicMaterial({ color: 0xdfe8ee, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
    this.flies = Array.from({ length: 5 }, () => {
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 8, 6), body);
      b.scale.set(1, 0.8, 1.5);
      g.add(b);
      for (const s of [-1, 1]) {
        const w = new THREE.Mesh(new THREE.CircleGeometry(0.005, 8), wing);
        w.rotation.x = -Math.PI / 2;
        w.position.set(s * 0.005, 0.003, -0.002);
        w.scale.set(1, 1.6, 1);
        g.add(w);
      }
      S.add(g);
      return { g, a: r() * 6, f: 0.6 + r() * 0.8, cx: (r() - 0.5) * IX, cz: (r() - 0.5) * IZ, h: 0.06 + r() * 0.12 };
    });
  }

  // Phone: straight down into the cart, filling the screen. Big screen: from
  // the front and to the right, the cart and the bin beside it.
  frame(camera, aspect) {
    const tall = aspect < 0.9;
    // On a tall phone the bin stands in front of the cart, below it on the
    // screen, so you can see where the things you pick out go.
    const at = tall ? new THREE.Vector3(0, 0, TOP.d / 2 + 0.26) : BIN;
    this.binG?.position.copy(at);
    if (this.binG) this.binG.rotation.y = tall ? Math.PI : 0; // its lid flipped away from the cart
    this.binShadow?.position.set(at.x, 0.004, at.z);
    this.binTop?.set(at.x, BIN_H + 0.12, at.z);
    const dir = (tall ? new THREE.Vector3(0, 1, 0.16) : new THREE.Vector3(0.28, 1.1, 0.72)).normalize();
    const target = tall ? new THREE.Vector3(0, FILL, 0.34) : new THREE.Vector3(0.22, 0.8, 0.02);
    const pts = [];
    const ow = TOP.w / 2 + 0.03;
    const od = TOP.d / 2 + 0.03;
    for (const x of [-1, 1]) for (const z of [-1, 1]) pts.push(new THREE.Vector3(x * ow, H, z * od));
    if (tall) for (const x of [-1, 1]) pts.push(new THREE.Vector3(at.x + x * 0.2, BIN_H, at.z + 0.2));
    if (!tall) {
      pts.push(new THREE.Vector3(BIN.x + 0.1, BIN_H, BIN.z + 0.24));
      for (const x of [-1, 1]) pts.push(new THREE.Vector3(x * FOOT.w * 0.5, 0.55, FOOT.d / 2 + 0.05));
    }
    const lim = tall ? [0.98, 0.9] : [0.9, 0.86];
    const fits = (d) => {
      camera.position.copy(target).addScaledVector(dir, d);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      return pts.every((p) => {
        const v = p.clone().project(camera);
        return Math.abs(v.x) < lim[0] && Math.abs(v.y) < lim[1] && v.z < 1;
      });
    };
    let lo = 0.3;
    let hi = 20;
    for (let i = 0; i < 26; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    fits(hi);
  }

  update(dt, view) {
    const t = view.t;
    const now = performance.now() / 1000;
    // Cleared ones pop up and arc into the trash bin, spinning.
    for (const it of this.items) {
      const cleared = (view.got >> it.i) & 1;
      if (cleared && it.gone === null) {
        it.gone = 0;
        it.shadow.visible = false;
        it.from = it.g.position.clone();
        it.spin = new THREE.Vector3(7 + (it.i % 3) * 2, 5, 9 - (it.i % 2) * 4);
        this.spark(it.from, LIME, 0.06);
        for (const mm of it.mats) mm.emissive?.setRGB(0.35, 0.6, 0.05);
      }
      if (it.gone !== null && it.g.visible) {
        it.gone += dt / 0.75;
        const k = clamp01(it.gone);
        const e = smooth(k);
        const to = this.binTop;
        // Up out of the heap first, then over and down into the bin.
        const up = Math.sin(Math.min(1, k * 1.25) * Math.PI * 0.5);
        it.g.position.set(it.from.x + (to.x - it.from.x) * e, it.from.y + up * 0.55 * (1 - k) + (to.y - it.from.y) * e * e - (k > 0.85 ? (k - 0.85) * 1.4 : 0), it.from.z + (to.z - it.from.z) * e);
        it.g.rotation.x += dt * it.spin.x;
        it.g.rotation.z += dt * it.spin.z;
        it.g.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.35);
        const fade = clamp01(1 - it.gone * 1.6);
        for (const mm of it.mats) mm.emissive?.setRGB(0.35 * fade, 0.6 * fade, 0.05 * fade);
        if (it.gone >= 1) {
          it.g.visible = false;
          this.spark(new THREE.Vector3(to.x, BIN_H + 0.01, to.z), 0xffffff, 0.04);
        }
      } else if (it.gone === null) {
        // Running long: the rest start to glow, a little hint.
        const hint = clamp01((t - 6.5) / 1.5) * (0.5 + 0.5 * Math.sin(t * 6));
        for (const mm of it.mats) mm.emissive?.setRGB(0.22 * hint, 0.4 * hint, 0.03 * hint);
      }
    }
    // A missed tap: the scrap wobbles.
    if (this.wobble) {
      const w = this.wobble;
      w.t += dt;
      const k = clamp01(w.t / 0.5);
      const a = Math.sin(w.t * 40) * 0.35 * (1 - k);
      w.mesh.rotation.z = w.base.z + a;
      w.mesh.rotation.x = w.base.x + a * 0.5;
      w.mesh.position.y = w.y + Math.abs(Math.sin(w.t * 20)) * 0.015 * (1 - k);
      if (k >= 1) {
        w.mesh.rotation.copy(w.base);
        w.mesh.position.y = w.y;
        this.wobble = null;
      }
    }
    if (this.cut.play) {
      // The tap shows on the big screen for a moment, then lets go.
      if (this.aimFor > 0 && (this.aimFor -= dt) <= 0) this.cut.aim(null);
      this.missWait = Math.max(0, this.missWait - dt);
    } else {
      // Big screen: a ripple at each new tap, and a splat when it missed.
      const aim = view.aim;
      const key = aim ? `${aim[0]},${aim[1]}` : null;
      if (key && key !== this.lastAim && view.end === null) this.ripple(aim[0], aim[1]);
      this.lastAim = key;
      if (this.pendingSplat > 0) {
        this.pendingSplat -= dt;
        if (aim) {
          this.pendingSplat = 0;
          this.missAt(aim[0], aim[1]);
        }
      }
    }
    for (const list of [this.ripples, this.sparks, this.splats]) {
      for (const s of list) {
        s.t += dt;
        const k = s.t / s.life;
        s.mesh.visible = k < 1;
        if (k >= 1) continue;
        if (s.grow) s.mesh.scale.setScalar(s.size * (0.4 + k * s.grow));
        else s.mesh.scale.setScalar(s.size * (k < 0.15 ? 0.5 + (k / 0.15) * 0.5 : 1));
        s.mesh.material.opacity = s.op * (s.grow ? 1 - k : clamp01((1 - k) * 2.5));
      }
      for (let i = list.length - 1; i >= 0; i--) if (list[i].t > list[i].life) {
        this.scene.remove(list[i].mesh);
        list[i].mesh.geometry.dispose();
        list[i].mesh.material.dispose();
        list.splice(i, 1);
      }
    }
    for (const f of this.flies) {
      const a = f.a + now * f.f * 3;
      f.g.position.set(f.cx + Math.sin(a * 1.3) * 0.09 + Math.sin(a * 4.1) * 0.012, FILL + f.h + Math.sin(a * 2.2) * 0.03, f.cz + Math.cos(a * 0.9) * 0.08 + Math.cos(a * 3.7) * 0.012);
      f.g.rotation.y = -a * 1.3;
    }
  }

  ring(x, y, z, color, size, life, grow, op = 0.9, list = this.sparks) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 40), new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.renderOrder = 6;
    this.scene.add(mesh);
    list.push({ mesh, t: 0, life, size, grow, op });
  }

  spark(at, color, size) {
    this.ring(at.x, at.y + 0.02, at.z, color, size, 0.45, 2.6);
  }

  ripple(x, z) {
    const y = surf(x, z) + 0.04;
    this.ring(x, y, z, LIME, 0.035, 0.5, 1.6, 0.95, this.ripples);
    this.ring(x, y, z, LIME, 0.02, 0.35, 1.0, 0.6, this.ripples);
  }

  // A red splat where a tap hit food, and that scrap wobbles.
  missAt(x, z, mesh = null) {
    const y = surf(x, z) + 0.045;
    const s = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: T.splat(), transparent: true, depthTest: false, depthWrite: false }));
    s.rotation.x = -Math.PI / 2;
    s.rotation.z = (x * 37 + z * 11) % 6;
    s.position.set(x, y, z);
    s.renderOrder = 7;
    this.scene.add(s);
    this.splats.push({ mesh: s, t: 0, life: 0.8, size: 0.15, op: 0.95 });
    if (!mesh) {
      let best = Infinity;
      for (const f of this.food) {
        const d = Math.hypot(f.position.x - x, f.position.z - z);
        if (d < best) (best = d), (mesh = f);
      }
      if (best > 0.08) mesh = null;
    }
    if (this.wobble) {
      this.wobble.mesh.rotation.copy(this.wobble.base);
      this.wobble.mesh.position.y = this.wobble.y;
    }
    if (mesh) this.wobble = { mesh, t: 0, base: mesh.userData.food.base.clone(), y: mesh.userData.food.y };
  }

  onMiss() {
    // The phone shows its own splat as it taps; the big screen waits for
    // where the tap was.
    if (!this.cut.play) this.pendingSplat = 0.6;
  }

  // A tap: on something that doesn't belong (or close enough) flicks it
  // out; on food it's a miss.
  touch(ndc, px, down) {
    if (!down) {
      this.pressed = false;
      return;
    }
    if (this.pressed || !ndc) return;
    this.pressed = true;
    const cam = this.cut.camera;
    const rect = { width: this.cut.canvas.clientWidth, height: this.cut.canvas.clientHeight }; // its own size, however it lies on the screen
    const toPx = (v) => [((v.x + 1) / 2) * rect.width, ((1 - v.y) / 2) * rect.height];
    const [tx, ty] = toPx(ndc);
    // The nearest one still there within reach of the finger.
    let hit = null;
    let best = Infinity;
    for (const it of this.items) {
      if (it.gone !== null || (this.cut.got >> it.i) & 1) continue;
      const c = it.g.position.clone();
      c.y += 0.02;
      const [cx, cy] = toPx(c.clone().project(cam));
      const edge = c.clone().add(new THREE.Vector3(it.rad, 0, 0)).project(cam);
      const reach = Math.hypot(toPx(edge)[0] - cx, toPx(edge)[1] - cy) * 0.85 + 14;
      const d = Math.hypot(tx - cx, ty - cy);
      if (d < reach && d / reach < best) (best = d / reach), (hit = it);
    }
    this.ray.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), cam);
    const pickHit = this.ray.intersectObjects([...this.pick.filter((o) => o.visible && !o.userData.item?.gone), this.mush], false)[0];
    if (!hit && pickHit?.object.userData.item && pickHit.object.userData.item.gone === null) hit = pickHit.object.userData.item;
    const point = pickHit?.point ?? this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -FILL), new THREE.Vector3());
    if (!point) return;
    const inCart = Math.abs(point.x) < TOP.w / 2 && Math.abs(point.z) < TOP.d / 2;
    if (hit) {
      this.cut.aim(hit.g.position);
      this.aimFor = 0.45;
      this.cut.clear(hit.i);
      return;
    }
    if (!pickHit || !inCart) return;
    this.cut.aim(point);
    this.aimFor = 0.45;
    if (this.missWait > 0) return;
    this.missWait = 0.35;
    this.missAt(point.x, point.z, pickHit.object.userData.food ? pickHit.object : null);
    this.cut.miss();
  }
}
