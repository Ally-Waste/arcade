// Odor reduction: a block-walled trash enclosure behind the building, two
// dumpsters (one lid propped open on a heap of bags), stains on the pad and
// green-yellow stink clouds drifting about with flies round them. The loader
// holds the deodorizer fogger on a cloud for a moment to neutralize it: it
// whitens and shrinks under the mist, then pops in a sparkle of fresh air.
// The clouds keep drifting, so the nozzle has to follow them. On the wall, a
// Clean Air ActUVator glows UV purple, brighter as the air clears.
//
// Where every cloud is comes from the seed and view.t alone, so both screens
// see it in the same place at the same moment.

import * as THREE from "three";
import { JOBS } from "../../game/content.js";
import { prop } from "../props.js";
import { sfx } from "../audio.js";
import { buildTrashBag } from "../trash-bag.js";
import { BASE } from "../base.js";

const W = 6.4; // inside, wall to wall (x)
const D = 4.6; // back wall to the gate (z)
const H = 2.0; // block wall height
const SPRAY_Y = 1.15; // the height the nozzle works at when it's not on a cloud
const HOLD = 1.1; // seconds of mist a cloud takes
const REACH = 0.62; // how close to a cloud's middle the mist has to land (m)
const DUMPSTERS = [-1.55, 0.8];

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
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => x * x * (3 - 2 * x);

function canvasTexture(w, h, draw, rx = 1, ry = 1) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  return t;
}

// The sprite pictures don't depend on the seed: made once, kept.
let SPRITES = null;
export function sprites() {
  if (SPRITES) return SPRITES;
  const r = rng(99);
  // A soft lumpy puff: a few overlapping blobs, white so it takes a tint.
  const puff = canvasTexture(128, 128, (g, w, h) => {
    for (let k = 0; k < 7; k++) {
      const x = w / 2 + (r() - 0.5) * 34;
      const y = h / 2 + (r() - 0.5) * 34;
      const rad = 30 + r() * 24;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, "rgba(255,255,255,0.55)");
      gr.addColorStop(0.55, "rgba(255,255,255,0.28)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    }
    // A little grain so it doesn't read as a flat disc.
    const img = g.getImageData(0, 0, w, h);
    for (let i = 0; i < img.data.length; i += 4) img.data[i + 3] *= 0.82 + r() * 0.18;
    g.putImageData(img, 0, 0);
  });
  // Three wavy stink lines.
  const lines = canvasTexture(64, 128, (g, w, h) => {
    g.lineCap = "round";
    for (let k = 0; k < 3; k++) {
      const x0 = 14 + k * 18;
      g.beginPath();
      for (let y = h - 10; y > 10; y -= 3) g.lineTo(x0 + Math.sin(y * 0.11 + k * 1.7) * 5, y);
      g.strokeStyle = "rgba(60,80,10,0.5)";
      g.lineWidth = 7;
      g.stroke();
      g.strokeStyle = "rgba(225,240,90,0.95)";
      g.lineWidth = 3.5;
      g.stroke();
    }
  });
  // A housefly from above: dark body, two glassy wings.
  const fly = canvasTexture(32, 32, (g) => {
    g.fillStyle = "rgba(200,215,230,0.55)";
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(16 + s * 7, 13, 7, 4, s * 0.5, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "#16130f";
    g.beginPath();
    g.ellipse(16, 17, 3.6, 6.5, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(16, 9.5, 3, 0, Math.PI * 2);
    g.fill();
  });
  // A four-point sparkle.
  const star = canvasTexture(64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 30);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.2, "rgba(255,255,255,0.5)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const rr = k % 2 ? 6 : 31;
      g.lineTo(32 + Math.cos(a) * rr, 32 + Math.sin(a) * rr);
    }
    g.fill();
  });
  // A round soft glow (UV wash, mist, the floor tint under a cloud).
  const glow = canvasTexture(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.4, "rgba(255,255,255,0.45)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  });
  SPRITES = { puff, lines, fly, star, glow };
  return SPRITES;
}

const STINK_LO = new THREE.Color(0x5c7616);
const STINK_HI = new THREE.Color(0xd2dc4a);
const FRESH = new THREE.Color(0xeefcff);

export class Odor {
  build(cut, seed) {
    this.cut = cut;
    const S = (this.scene = cut.scene);
    S.background = new THREE.Color(0x1a1d21);
    const r = rng(seed);
    this.tex = sprites();
    this.near = []; // what's left out when a tall screen looks in from the right
    this.buildPlace(S, r);
    this.buildClouds(S, r);
    this.buildSprayer(S);
    this.sparks = [];
    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -SPRAY_Y);
    this.finger = null;
    this.spray = { on: false, tip: new THREE.Vector3(), to: new THREE.Vector3(), acc: 0 };
  }

  // ---- the enclosure ----
  buildPlace(S, r) {
    const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
    const box = (w, h, d, m, x, y, z, parent = S) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      parent.add(b);
      return b;
    };
    this.box = box;
    S.add(new THREE.HemisphereLight(0xdde7ff, 0x5a5246, 0.85));
    const sun = new THREE.DirectionalLight(0xffe6c4, 1.7);
    sun.position.set(-4, 8, 5);
    S.add(sun);

    // Outside: asphalt round the pad and the stucco back of the building.
    const tl = new THREE.TextureLoader();
    const load = (file, rep, m, slot, srgb) =>
      tl.load(`${BASE}assets/tex/${file}`, (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(...rep);
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        m[slot] = t;
        m.needsUpdate = true;
      });
    const asphalt = mat(0x9a9a9a, { roughness: 0.95 });
    load("Asphalt012_Color.jpg", [6, 6], asphalt, "map", true);
    load("Asphalt012_NormalGL.jpg", [6, 6], asphalt, "normalMap", false);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), asphalt);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.03;
    S.add(ground);
    const stucco = mat(0xd9ccb4, { roughness: 0.95 });
    load("Plaster001_Color.jpg", [5, 2], stucco, "map", true);
    load("Plaster001_NormalGL.jpg", [5, 2], stucco, "normalMap", false);
    box(30, 9, 0.3, stucco, 0, 4.5, -D / 2 - 1.4);
    box(0.12, 9, 0.12, mat(0xb8b2a6, { metalness: 0.4, roughness: 0.5 }), 1.9, 4.5, -D / 2 - 1.2); // downspout

    // The concrete pad: control joints, grime along the walls, leachate
    // stains in front of the dumpsters, old gum and drips.
    const padD = D + 1.1;
    const PX = 150; // pixels a metre
    const pad = canvasTexture(Math.round(W * PX), Math.round(padD * PX), (g, w, h) => {
      g.fillStyle = "#8f8c86";
      g.fillRect(0, 0, w, h);
      for (let k = 0; k < 9000; k++) {
        const v = 110 + r() * 70;
        g.fillStyle = `rgba(${v},${v * 0.98},${v * 0.94},${0.15 + r() * 0.2})`;
        g.fillRect(r() * w, r() * h, 1 + r() * 2.5, 1 + r() * 2.5);
      }
      for (let k = 0; k < 14; k++) {
        const x = r() * w;
        const y = r() * h;
        const rad = 40 + r() * 140;
        const gr = g.createRadialGradient(x, y, 0, x, y, rad);
        const v = r() > 0.5 ? "70,66,60" : "150,146,138";
        gr.addColorStop(0, `rgba(${v},0.18)`);
        gr.addColorStop(1, `rgba(${v},0)`);
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
      }
      // Grime where the pad meets the walls.
      const edge = (x0, y0, x1, y1) => {
        const gr = g.createLinearGradient(x0, y0, x1, y1);
        gr.addColorStop(0, "rgba(40,36,28,0.55)");
        gr.addColorStop(1, "rgba(40,36,28,0)");
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
      };
      edge(0, 0, 0, 70);
      edge(0, 0, 60, 0);
      edge(w, 0, w - 60, 0);
      // The dumpsters' leachate: dark, a little green, spreading forward.
      for (const dx of DUMPSTERS) {
        for (let k = 0; k < 4; k++) {
          const x = (dx + W / 2 + (r() - 0.5) * 1.4) * PX;
          const y = (1.25 + r() * 0.9) * PX;
          const rad = (0.3 + r() * 0.45) * PX;
          const gr = g.createRadialGradient(x, y, 0, x, y, rad);
          gr.addColorStop(0, `rgba(48,46,22,${0.45 + r() * 0.2})`);
          gr.addColorStop(0.6, "rgba(55,52,30,0.25)");
          gr.addColorStop(1, "rgba(55,52,30,0)");
          g.fillStyle = gr;
          g.beginPath();
          g.ellipse(x, y, rad, rad * (0.5 + r() * 0.4), r() * 3, 0, Math.PI * 2);
          g.fill();
        }
      }
      for (let k = 0; k < 40; k++) {
        g.fillStyle = `rgba(${40 + r() * 30},${36 + r() * 20},${30},${0.35 + r() * 0.4})`;
        g.beginPath();
        g.arc(r() * w, r() * h, 2 + r() * 5, 0, Math.PI * 2);
        g.fill();
      }
      g.strokeStyle = "rgba(55,52,48,0.7)";
      g.lineWidth = 3;
      for (const x of [W / 3, (2 * W) / 3]) {
        g.beginPath();
        g.moveTo(x * PX, 0);
        g.lineTo(x * PX, h);
        g.stroke();
      }
      g.beginPath();
      g.moveTo(0, D * 0.5 * PX);
      g.lineTo(w, D * 0.5 * PX);
      g.moveTo(0, D * PX);
      g.lineTo(w, D * PX);
      g.stroke();
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, padD), mat(0xffffff, { map: pad, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.001, -D / 2 + padD / 2);
    S.add(floor);

    // The block walls: 8x16 CMU painted tan, with mortar lines, grime
    // creeping up from the bottom and a few rust streaks.
    const blocks = (len) =>
      canvasTexture(Math.round(len * 160), Math.round(H * 160), (g, w, h) => {
        const bw = 64;
        const bh = 32;
        g.fillStyle = "#7d776c";
        g.fillRect(0, 0, w, h);
        for (let row = 0; row * bh < h; row++) {
          for (let x = row % 2 ? -bw / 2 : 0; x < w; x += bw) {
            const v = 186 + r() * 22;
            g.fillStyle = `rgb(${v},${v * 0.95},${v * 0.86})`;
            g.fillRect(x + 2, row * bh + 2, bw - 4, bh - 4);
            for (let k = 0; k < 20; k++) {
              g.fillStyle = `rgba(90,84,70,${r() * 0.25})`;
              g.fillRect(x + 2 + r() * (bw - 6), row * bh + 2 + r() * (bh - 6), 1.5, 1.5);
            }
          }
        }
        const gr = g.createLinearGradient(0, h, 0, h * 0.45);
        gr.addColorStop(0, "rgba(45,40,30,0.6)");
        gr.addColorStop(1, "rgba(45,40,30,0)");
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
        for (let k = 0; k < len * 1.5; k++) {
          const x = r() * w;
          const gr2 = g.createLinearGradient(0, 0, 0, h * (0.3 + r() * 0.5));
          gr2.addColorStop(0, "rgba(110,70,35,0.35)");
          gr2.addColorStop(1, "rgba(110,70,35,0)");
          g.fillStyle = gr2;
          g.fillRect(x, 0, 3 + r() * 5, h);
        }
      });
    const capMat = mat(0xb9b3a8, { roughness: 0.9 });
    const wall = (len, x, z, side) => {
      const m = mat(0xffffff, { map: blocks(len), roughness: 0.92 });
      const w = side ? box(0.2, H, len, m, x, H / 2, z) : box(len, H, 0.2, m, x, H / 2, z);
      const c = side ? box(0.26, 0.07, len + 0.06, capMat, x, H + 0.035, z) : box(len + 0.06, 0.07, 0.26, capMat, x, H + 0.035, z);
      return [w, c];
    };
    wall(W + 0.4, 0, -D / 2 - 0.1, false);
    wall(D, -W / 2 - 0.1, 0, true);
    this.near.push(...wall(D, W / 2 + 0.1, 0, true));

    // The gate: two steel leaves with privacy slats, swung wide open.
    const steel = mat(0x2d4a3a, { metalness: 0.5, roughness: 0.5 });
    const slat = mat(0x3c5e4a, { roughness: 0.7 });
    for (const sx of [-1, 1]) {
      const post = box(0.12, H + 0.15, 0.12, steel, sx * (W / 2 + 0.1), (H + 0.15) / 2, D / 2 + 0.05);
      const leaf = new THREE.Group();
      leaf.position.set(sx * (W / 2 + 0.02), 0, D / 2 + 0.05);
      // Shut (the trash area cleanup), the two leaves meet in the middle.
      leaf.rotation.y = this.gateShut ? 0 : sx * -1.75;
      S.add(leaf);
      (this.leaves ??= []).push({ leaf, sx });
      const L = this.gateShut ? W / 2 + 0.02 : 1.55;
      for (const y of [0.15, H - 0.05]) box(L, 0.06, 0.05, steel, (-sx * L) / 2, y, 0, leaf);
      for (const x of [0, L]) box(0.06, H - 0.1, 0.05, steel, -sx * x, H / 2 + 0.05, 0, leaf);
      for (let k = 0; k * 0.135 + 0.1 < L - 0.05; k++) box(0.11, H - 0.25, 0.02, slat, -sx * (0.1 + k * 0.135), H / 2 + 0.05, 0.01, leaf);
      if (sx > 0) this.near.push(post, leaf);
    }

    // A sign on the back wall.
    const sign = canvasTexture(256, 128, (g, w, h) => {
      g.fillStyle = "#f2c230";
      g.fillRect(0, 0, w, h);
      g.strokeStyle = "#1b1b1b";
      g.lineWidth = 8;
      g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = "#1b1b1b";
      g.textAlign = "center";
      g.font = "bold 34px sans-serif";
      g.fillText("KEEP GATE", w / 2, 54);
      g.fillText("CLOSED", w / 2, 96);
    });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), mat(0xffffff, { map: sign, roughness: 0.5 }));
    plate.position.set(-0.35, 1.6, -D / 2 + 0.005);
    S.add(plate);

    const blob = (x, z, sx, sz, o = 0.35) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), new THREE.MeshBasicMaterial({ map: this.tex.glow, color: 0x000000, transparent: true, opacity: o, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.scale.set(sx, sz, 1);
      m.position.set(x, 0.006, z);
      S.add(m);
    };
    this.blob = blob;
    this.buildDumpsters(S, r);
    // The trash area cleanup builds the same enclosure, its own mess in it.
    if (this.plain) return;
    this.buildActUVator(S);

    // Bags on the pad, a box, a blob shadow under each.
    const heaps = [
      [2.35, -1.55, 3],
      [-2.55, -0.1, 2],
      [0.2 + (r() - 0.5) * 0.4, 0.45, 1],
    ];
    let v = Math.floor(r() * 6);
    for (const [hx, hz, n] of heaps) {
      for (let k = 0; k < n; k++) {
        const bag = buildTrashBag(r() > 0.8 ? 0xe8e8e2 : 0x1c1e21, v++);
        const a = k * 2.2 + r();
        bag.position.set(hx + Math.cos(a) * 0.3 * Math.min(1, k), k > 2 ? 0.35 : 0, hz + Math.sin(a) * 0.28 * Math.min(1, k));
        bag.rotation.z = (r() - 0.5) * 0.3;
        S.add(bag);
      }
      blob(hx, hz, 1.1 + n * 0.25, 0.9 + n * 0.2, 0.45);
    }
    const bx = -2.45;
    const bz = 1.35;
    const turn = r();
    prop("cardboard_box_01", 0.62).then((one) => {
      if (this.cut.game !== this) return;
      one.position.set(bx, 0, bz);
      one.rotation.y = turn * 2;
      S.add(one);
      blob(bx, bz, 0.8, 0.7);
    });
  }

  // Two 4-yard front-load dumpsters: slant-front steel, fork pockets, black
  // plastic lids. The second has a lid flung back on a heap of bags.
  buildDumpsters(S, r) {
    const paint = (c) => new THREE.MeshStandardMaterial({ color: c, metalness: 0.35, roughness: 0.55 });
    const lidMat = new THREE.MeshStandardMaterial({ color: 0x17191b, roughness: 0.45 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.8 });
    const stencil = canvasTexture(512, 192, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      // Rust and scuffs.
      for (let k = 0; k < 18; k++) {
        const x = r() * w;
        const y = r() * h;
        const rad = 6 + r() * 30;
        const gr = g.createRadialGradient(x, y, 0, x, y, rad);
        gr.addColorStop(0, `rgba(120,64,30,${0.4 + r() * 0.3})`);
        gr.addColorStop(1, "rgba(120,64,30,0)");
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
      }
      g.fillStyle = "rgba(240,240,232,0.9)";
      g.font = "bold 44px sans-serif";
      g.textAlign = "center";
      g.fillText("NO HAZARDOUS", w / 2, 82);
      g.fillText("WASTE", w / 2, 134);
    });
    const BW = 1.85;
    const BH = 1.15;
    const BD = 1.15;
    const z = -D / 2 + 0.08 + BD / 2;
    DUMPSTERS.forEach((x, n) => {
      const g = new THREE.Group();
      g.position.set(x, 0.1, z);
      g.rotation.y = (r() - 0.5) * 0.06;
      S.add(g);
      const color = n ? 0x2f5b8a : 0x2e5a3b;
      const geo = new THREE.BoxGeometry(BW, BH, BD);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) if (pos.getY(i) < 0 && pos.getZ(i) > 0) pos.setZ(i, pos.getZ(i) - 0.32);
      geo.computeVertexNormals();
      const body = new THREE.Mesh(geo, paint(color));
      body.position.y = BH / 2;
      g.add(body);
      const lip = paint(new THREE.Color(color).multiplyScalar(0.8).getHex());
      this.box(BW + 0.08, 0.07, 0.08, lip, 0, BH, BD / 2 + 0.02, g);
      this.box(BW + 0.08, 0.07, 0.08, lip, 0, BH, -BD / 2 - 0.02, g);
      for (const s of [-1, 1]) {
        this.box(0.08, 0.07, BD + 0.1, lip, (s * (BW + 0.04)) / 2, BH, 0, g);
        this.box(0.12, 0.14, 0.9, lip, s * (BW / 2 + 0.06), BH * 0.62, -0.05, g); // fork pockets
      }
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.48), new THREE.MeshStandardMaterial({ map: stencil, transparent: true, roughness: 0.6, depthWrite: false }));
      decal.position.set(0, BH * 0.74, BD / 2 + 0.004);
      g.add(decal);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 14), rubber);
        w.rotation.z = Math.PI / 2;
        w.position.set(sx * (BW / 2 - 0.15), 0.0, sz > 0 ? BD / 2 - 0.42 : -BD / 2 + 0.12);
        g.add(w);
      }
      // Lids hinged along the back.
      for (const s of [-1, 1]) {
        const hinge = new THREE.Group();
        hinge.position.set((s * BW) / 4, BH + 0.05, -BD / 2 - 0.04);
        g.add(hinge);
        const lid = this.box(BW / 2 - 0.03, 0.05, BD + 0.1, lidMat, 0, 0, BD / 2 + 0.05, hinge);
        this.box(BW / 2 - 0.03, 0.12, 0.04, lidMat, 0, -0.04, BD + 0.08, hinge);
        lid.position.y = 0.02;
        const open = n === 1 && s > 0;
        hinge.rotation.x = open ? -1.95 : -0.04 - r() * 0.08;
        if (open) {
          for (let k = 0; k < 3; k++) {
            const bag = buildTrashBag(k === 1 ? 0xe8e8e2 : 0x1c1e21, k + n * 3);
            bag.position.set((s * BW) / 4 + (k - 1) * 0.28, BH - 0.32 + (k % 2) * 0.08, (k - 1) * 0.15);
            bag.rotation.x = (r() - 0.5) * 0.5;
            g.add(bag);
          }
        }
      }
      this.blob(x, z + 0.1, BW * 1.15, BD * 1.25, 0.55);
    });
  }

  // The Clean Air ActUVator: a small steel box on the wall with a UV lamp
  // behind a slot underneath, washing the wall purple.
  buildActUVator(S) {
    const g = new THREE.Group();
    g.position.set(2.35, 1.55, -D / 2 + 0.1);
    S.add(g);
    const steel = new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 0.65, roughness: 0.35 });
    this.box(0.6, 0.34, 0.18, steel, 0, 0, 0, g);
    const face = canvasTexture(256, 140, (c, w, h) => {
      c.fillStyle = "#1c2433";
      c.fillRect(0, 0, w, h);
      c.fillStyle = "#ffffff";
      c.font = "bold 40px sans-serif";
      c.textAlign = "center";
      c.fillText("ActUVator", w / 2, 60);
      c.fillStyle = "#b9a8ff";
      c.font = "bold 18px sans-serif";
      c.fillText("CLEAN AIR · UV ODOR CONTROL", w / 2, 96);
      c.fillStyle = "#7cff9a";
      c.beginPath();
      c.arc(w - 22, h - 20, 6, 0, Math.PI * 2);
      c.fill();
    });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.27), new THREE.MeshStandardMaterial({ map: face, roughness: 0.4, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.25 }));
    panel.position.z = 0.091;
    g.add(panel);
    this.uvMat = new THREE.MeshStandardMaterial({ color: 0x6a4cff, emissive: 0x8a5cff, emissiveIntensity: 1 });
    this.box(0.5, 0.04, 0.12, this.uvMat, 0, -0.18, 0.01, g);
    this.box(0.03, 0.5, 0.03, steel, 0.22, 0.42, -0.04, g); // conduit up to the cap
    this.uvWash = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.3), new THREE.MeshBasicMaterial({ map: this.tex.glow, color: 0x8a5cff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.uvWash.position.set(0, -0.45, -0.085);
    g.add(this.uvWash);
    this.uvLight = new THREE.PointLight(0x8a63ff, 1.5, 3.5, 1.6);
    this.uvLight.position.set(0, -0.35, 0.35);
    g.add(this.uvLight);
  }

  // ---- the stink ----
  // Each cloud wanders round a home spot on a seeded loop: where it is is a
  // function of t, the same on both screens.
  buildClouds(S, r) {
    const n = JOBS.odor.n;
    const homes = shuffle(
      [-1.9, 0, 1.9].flatMap((x) => [-0.8, 0.85].map((z) => [x, z])),
      r,
    ).slice(0, n);
    this.clouds = homes.map(([hx, hz], i) => {
      const c = {
        i,
        bx: hx + (r() - 0.5) * 0.5,
        bz: hz + (r() - 0.5) * 0.3,
        ax: 0.4 + r() * 0.35,
        wx: 0.3 + r() * 0.22,
        px: r() * 6.28,
        qx: r() * 6.28,
        az: 0.28 + r() * 0.22,
        wz: 0.28 + r() * 0.25,
        pz: r() * 6.28,
        qz: r() * 6.28,
        by: 0.95 + r() * 0.35,
        py: r() * 6.28,
        p: 0,
        gone: null,
        g: new THREE.Group(),
        puffs: new THREE.Group(),
        pos: new THREE.Vector3(),
      };
      S.add(c.g);
      c.g.add(c.puffs);
      c.parts = Array.from({ length: 13 }, (_, k) => {
        const off = new THREE.Vector3((r() - 0.5) * 0.7, (r() - 0.5) * 0.38, (r() - 0.5) * 0.7);
        const base = STINK_LO.clone().lerp(STINK_HI, clamp01((off.y + 0.19) / 0.38) * 0.8 + r() * 0.2);
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.puff, color: base, transparent: true, opacity: 0.8, depthWrite: false }));
        s.material.rotation = r() * 6.28;
        const size = 0.6 + r() * 0.35;
        s.scale.setScalar(size);
        c.puffs.add(s);
        return { s, off, base, size, spin: (r() - 0.5) * 0.6, k };
      });
      c.lines = Array.from({ length: 3 }, (_, k) => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.lines, transparent: true, depthWrite: false }));
        s.scale.set(0.2, 0.4, 1);
        c.g.add(s);
        return { s, x: (k - 1) * 0.26 + (r() - 0.5) * 0.1, z: (r() - 0.5) * 0.2, ph: k / 3 + r() * 0.2 };
      });
      c.flies = Array.from({ length: 3 }, () => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.fly, transparent: true, depthWrite: false }));
        s.scale.setScalar(0.07);
        c.g.add(s);
        return { s, w: (3 + r() * 3) * (r() > 0.5 ? 1 : -1), ph: r() * 6.28, rad: 0.42 + r() * 0.2 };
      });
      // Its sickly tint on the pad below it.
      c.stain = new THREE.Mesh(new THREE.CircleGeometry(0.6, 28), new THREE.MeshBasicMaterial({ map: this.tex.glow, color: 0x9fbf20, transparent: true, opacity: 0.3, depthWrite: false }));
      c.stain.rotation.x = -Math.PI / 2;
      S.add(c.stain);
      // The hold-progress ring, turned to face the camera.
      c.ring = new THREE.Group();
      c.ring.renderOrder = 8;
      const back = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.64, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, depthTest: false }));
      c.arc = new THREE.Mesh(new THREE.RingGeometry(0.54, 0.66, 48, 1, Math.PI / 2, -0.01), new THREE.MeshBasicMaterial({ color: 0x8dffd2, transparent: true, opacity: 0.95, depthTest: false }));
      back.renderOrder = c.arc.renderOrder = 8;
      c.ring.add(back, c.arc);
      c.ring.visible = false;
      c.arcAt = 0;
      c.g.add(c.ring);
      this.place(c, 0);
      return c;
    });
  }

  place(c, t) {
    const x = c.bx + c.ax * Math.sin(c.wx * t + c.px) + 0.2 * Math.sin(c.wx * 2.3 * t + c.qx);
    const z = c.bz + c.az * Math.sin(c.wz * t + c.pz) + 0.14 * Math.sin(c.wz * 1.9 * t + c.qz);
    c.pos.set(Math.max(-W / 2 + 0.55, Math.min(W / 2 - 0.55, x)), c.by + 0.16 * Math.sin(0.9 * t + c.py), Math.max(-D / 2 + 0.6, Math.min(D / 2 - 0.4, z)));
    c.g.position.copy(c.pos);
    c.stain.position.set(c.pos.x, 0.008, c.pos.z);
  }

  // ---- the fogger ----
  // A hand fogger: pistol grip and tank, a wand, a brass nozzle. Built with
  // the nozzle tip at the origin pointing down +z, so lookAt aims it.
  buildSprayer(S) {
    const g = (this.gun = new THREE.Group());
    const m = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, ...o });
    const tube = (r1, r2, len, mat, z) => {
      const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, 16), mat);
      o.rotation.x = Math.PI / 2;
      o.position.z = z;
      g.add(o);
      return o;
    };
    tube(0.022, 0.03, 0.06, m(0xc9a04a, { metalness: 0.8, roughness: 0.3 }), -0.03);
    tube(0.014, 0.014, 0.5, m(0x222428, { metalness: 0.6 }), -0.3);
    const tank = tube(0.09, 0.09, 0.3, m(0xf1f1ee, { roughness: 0.35 }), -0.68);
    tank.position.y = -0.04;
    const band = tube(0.093, 0.093, 0.05, m(0x5bbf3a), -0.68);
    band.position.y = -0.04;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.06), m(0x2a2c30));
    grip.position.set(0, -0.16, -0.62);
    grip.rotation.x = 0.35;
    g.add(grip);
    g.scale.setScalar(1.6);
    g.visible = false;
    S.add(g);
    // The mist: soft puffs out of the nozzle onto the target.
    this.mist = Array.from({ length: 40 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.puff, color: 0xd4f6ff, transparent: true, opacity: 0, depthWrite: false }));
      s.visible = false;
      S.add(s);
      return { s, life: 1, from: new THREE.Vector3(), to: new THREE.Vector3() };
    });
  }

  // ---- the camera ----
  // A wide screen looks in through the open gate from above; a tall one from
  // the right, with that wall and gate leaf left out.
  frame(camera, aspect) {
    const tall = aspect < 0.9;
    for (const o of this.near) o.visible = !tall;
    const dir = (tall ? new THREE.Vector3(0.26, 0.96, 0.03) : new THREE.Vector3(0, 0.74, 0.67)).normalize();
    const target = tall ? new THREE.Vector3(0.25, 0.6, 0.05) : new THREE.Vector3(0, 0.6, 0.3);
    const pts = [];
    // On a tall screen the pad's depth runs across it and sets the size, so
    // it's trimmed to where the clouds can go: the gate and the back wall's
    // face may run off the sides, and the picture fills the height.
    const front = tall ? D / 2 - 0.3 : D / 2 + 0.15;
    const back = tall ? -D / 2 + 0.25 : -D / 2;
    for (const x of [-1, 1]) for (const z of [-1, 1]) pts.push(new THREE.Vector3((x * W) / 2, 0, z > 0 ? front : back));
    if (!tall) for (const x of [-1, 1]) pts.push(new THREE.Vector3((x * W) / 2, H, -D / 2));
    if (tall) for (const z of [-1, 1]) pts.push(new THREE.Vector3(-W / 2, H, z > 0 ? front : back));
    const fits = (d) => {
      camera.position.copy(target).addScaledVector(dir, d);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      return pts.every((p) => {
        const v = p.clone().project(camera);
        return Math.abs(v.x) < (tall ? 1 : 0.97) && Math.abs(v.y) < 0.92;
      });
    };
    const fit = () => {
      let lo = 2;
      let hi = 40;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) hi = mid;
        else lo = mid;
      }
      fits(hi);
    };
    // Fit, then slide the aim so the picture sits in the middle, and fit again.
    for (let pass = 0; pass < 3; pass++) {
      fit();
      const v = pts.map((p) => p.clone().project(camera));
      const mx = (Math.min(...v.map((q) => q.x)) + Math.max(...v.map((q) => q.x))) / 2;
      const my = (Math.min(...v.map((q) => q.y)) + Math.max(...v.map((q) => q.y))) / 2;
      const d = camera.position.distanceTo(target);
      const hh = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * d;
      target.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), mx * hh * aspect);
      target.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), my * hh);
    }
    fit();
  }

  // ---- each frame ----
  // The stink clouds still to treat, for the borders the cut draws round
  // them: a box the size of the ring that fills as one is misted.
  targets() {
    const r = 0.55;
    return this.clouds.filter((c) => c.gone === null && !((this.cut.got >> c.i) & 1)).map((c) => new THREE.Box3(new THREE.Vector3(c.pos.x - r, c.pos.y - r, c.pos.z - r), new THREE.Vector3(c.pos.x + r, c.pos.y + r, c.pos.z + r)));
  }

  update(dt, view) {
    const t = view.t;
    const cam = this.cut.camera;
    const live = view.end === null && t >= JOBS.odor.intro;
    // Where the nozzle is working, and on which cloud.
    let target = null;
    let on = null;
    if (this.cut.play) {
      if (this.finger) {
        this.ray.setFromCamera(new THREE.Vector2(this.finger.x, this.finger.y), cam);
        let best = REACH;
        for (const c of this.clouds) {
          if (c.gone !== null || (view.got >> c.i) & 1) continue;
          this.place(c, t);
          const d = this.ray.ray.distanceToPoint(c.pos);
          if (d < best) (best = d), (on = c);
        }
        target = on ? this.ray.ray.closestPointToPoint(on.pos, new THREE.Vector3()) : this.ray.ray.intersectPlane(this.plane, new THREE.Vector3()) ?? this.ray.ray.at(6, new THREE.Vector3());
        this.cut.aim(target);
      }
    } else if (view.aim && view.end === null) {
      // The big screen only has the point: the cloud it's on is the nearest
      // one under it.
      let best = REACH;
      for (const c of this.clouds) {
        if (c.gone !== null || (view.got >> c.i) & 1) continue;
        this.place(c, t);
        const d = Math.hypot(c.pos.x - view.aim[0], c.pos.z - view.aim[1]);
        if (d < best) (best = d), (on = c);
      }
      target = new THREE.Vector3(view.aim[0], on ? on.pos.y : SPRAY_Y, view.aim[1]);
    }

    let cleared = 0;
    for (const c of this.clouds) {
      const got = (view.got >> c.i) & 1;
      if (got) cleared++;
      this.place(c, t);
      if (got && c.gone === null) {
        c.gone = 0;
        this.burst(c.pos.clone());
        if (this.cut.play) sfx.fresh();
      }
      if (c.gone !== null) {
        this.fade(c, dt, t);
        continue;
      }
      // Misting: on the phone it counts; the big screen shows its guess.
      if (c === on && live) {
        c.p = Math.min(this.cut.play ? HOLD : HOLD * 0.95, c.p + dt);
        if (this.cut.play && c.p >= HOLD) this.cut.clear(c.i);
      } else c.p = Math.max(0, c.p - dt * 0.6);
      const k = clamp01(c.p / HOLD);
      c.puffs.scale.setScalar(1 - 0.32 * k + (c === on ? Math.sin(t * 30) * 0.015 : 0));
      for (const q of c.parts) {
        const b = 1 + 0.1 * Math.sin(t * 1.6 + q.k * 1.3);
        q.s.position.copy(q.off).multiplyScalar(b);
        q.s.material.rotation += q.spin * dt;
        q.s.material.color.copy(q.base).lerp(FRESH, k * 0.8);
        q.s.scale.setScalar(q.size * (0.95 + 0.08 * Math.sin(t * 2.1 + q.k)));
      }
      for (const l of c.lines) {
        const ph = (t * 0.55 + l.ph) % 1;
        l.s.position.set(l.x + Math.sin(t * 2 + l.ph * 6) * 0.03, 0.28 + ph * 0.55, l.z);
        l.s.material.opacity = Math.sin(ph * Math.PI) * 0.9 * (1 - k);
      }
      for (const f of c.flies) {
        const a = t * f.w + f.ph;
        f.s.position.set(Math.cos(a) * f.rad, Math.sin(t * 7 + f.ph) * 0.14, Math.sin(a) * f.rad * 0.85);
        f.s.material.rotation = -a;
      }
      c.stain.material.opacity = 0.3 * (1 - k);
      // The ring that fills as it's misted.
      c.ring.visible = k > 0.02;
      if (c.ring.visible) {
        c.ring.quaternion.copy(cam.quaternion);
        if (Math.abs(k - c.arcAt) > 0.015) {
          c.arcAt = k;
          c.arc.geometry.dispose();
          c.arc.geometry = new THREE.RingGeometry(0.54, 0.66, 48, 1, Math.PI / 2, -Math.max(0.01, k * Math.PI * 2));
        }
      }
    }

    // The fogger and its mist.
    const sp = this.spray;
    sp.on = !!target && view.end === null;
    this.gun.visible = sp.on;
    // The fogger hisses on the phone that holds it.
    if (this.cut.play) sfx.mist(sp.on);
    if (sp.on) {
      sp.to.copy(target);
      // The nozzle sits a little below, right and in front of where it's
      // aimed, so the finger doesn't hide it and the mist shows.
      const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
      const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
      const back = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2);
      sp.tip.copy(target).addScaledVector(right, 0.3).addScaledVector(up, -0.42).addScaledVector(back, 0.55);
      this.gun.position.copy(sp.tip);
      this.gun.lookAt(target);
      sp.acc += dt * 55;
      for (const m of this.mist) {
        if (sp.acc < 1) break;
        if (m.life < 1) continue;
        sp.acc -= 1;
        m.life = 0;
        m.from.copy(sp.tip);
        m.to.copy(target).add(new THREE.Vector3((Math.random() - 0.5) * 0.35, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.35));
        m.s.material.rotation = Math.random() * 6.28;
        m.s.visible = true;
      }
      sp.acc = Math.min(sp.acc, 2);
    }
    for (const m of this.mist) {
      if (m.life >= 1) continue;
      m.life = Math.min(1, m.life + dt / 0.45);
      const k = m.life;
      m.s.position.lerpVectors(m.from, m.to, Math.sqrt(k));
      m.s.scale.setScalar(0.1 + k * 0.5);
      m.s.material.opacity = 0.8 * Math.sin(Math.min(1, k * 1.2) * Math.PI);
      if (k >= 1) m.s.visible = false;
    }

    // The ActUVator glows brighter as the air clears.
    const all = cleared === this.clouds.length;
    const glow = 0.25 + (0.75 * cleared) / this.clouds.length + (all ? 0.25 * Math.sin(t * 6) : 0);
    this.uvMat.emissiveIntensity = 0.6 + glow * 3;
    this.uvLight.intensity = 0.5 + glow * 5;
    this.uvWash.material.opacity = 0.18 + glow * 0.55;
    this.uvWash.scale.setScalar(0.8 + glow * 0.5);

    for (const s of this.sparks) {
      s.t += dt;
      const k = s.t / s.life;
      s.s.visible = k < 1;
      if (k >= 1) continue;
      s.s.position.copy(s.at).addScaledVector(s.v, smooth(clamp01(k)) * 1);
      s.s.material.opacity = (1 - k) * s.o;
      s.s.scale.setScalar(s.size * (s.grow ? 0.4 + k * 2.4 : 1 - k * 0.5));
      s.s.material.rotation += dt * 3;
    }
  }

  // A cleared cloud: it puffs up white for a beat, then shrinks to nothing.
  fade(c, dt, t) {
    if (!c.g.visible) return;
    c.gone += dt / 0.7;
    const k = clamp01(c.gone);
    c.puffs.scale.setScalar(k < 0.2 ? 0.7 + k * 1.2 : 0.94 * (1 - smooth((k - 0.2) / 0.8)));
    for (const q of c.parts) {
      q.s.material.color.copy(FRESH);
      q.s.material.opacity = 0.7 * (1 - k * 0.6);
    }
    for (const l of c.lines) l.s.visible = false;
    for (const f of c.flies) {
      // Flies leave.
      f.s.position.multiplyScalar(1 + dt * 4);
      f.s.position.y += dt * 1.5;
      f.s.material.opacity = 1 - k;
    }
    c.ring.visible = false;
    c.stain.material.opacity = 0.3 * (1 - k) * 0.3;
    if (k >= 1) {
      c.g.visible = false;
      c.stain.visible = false;
    }
  }

  burst(at) {
    const add = (map, color, size, o, life, v, grow = false) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      s.position.copy(at);
      s.scale.setScalar(size);
      this.scene.add(s);
      this.sparks.push({ s, at: at.clone(), v, t: 0, life, size, o, grow });
    };
    add(this.tex.glow, 0xd8fff0, 1.0, 0.8, 0.6, new THREE.Vector3(), true);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2 + Math.random() * 0.4;
      const v = new THREE.Vector3(Math.cos(a) * 0.75, 0.25 + Math.random() * 0.5, Math.sin(a) * 0.75);
      add(this.tex.star, k % 3 ? 0xffffff : 0x9dffd8, 0.16 + Math.random() * 0.14, 1, 0.7 + Math.random() * 0.3, v);
    }
  }

  // A finger on the screen: where the fogger aims. Held on a cloud for a
  // moment (in update, each frame), it's neutralized.
  // The job is over or the cut closed: the fogger goes off with it.
  stop() {
    sfx.mist(false);
  }

  touch(p, px, down) {
    this.finger = down && p ? { x: p.x, y: p.y } : null;
    if (!this.finger) this.cut.aim(null);
  }
}
