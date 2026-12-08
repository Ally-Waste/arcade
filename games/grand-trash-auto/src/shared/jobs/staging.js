// Dumpster staging: the hauler comes today, so the building's front-load
// dumpster has to be rolled out of its brick enclosure to the spot painted
// on the drive by the kerb. Seen from above: the green dumpster on its four
// casters, and the painted outline with a box for each wheel, a little off
// to one side and turned. The loader drags it (anywhere on the screen moves
// it, so the finger never hides it); it is heavy, so it lags the finger and
// sways, the casters swivel and roll, and it turns on its own as it nears
// the spot, so lining it up is a matter of where it stands. Each wheel's
// box lights green while that wheel is in it (within 5% of the dumpster's
// width). When the finger lifts and it comes to rest with all four wheels
// in their boxes, all four are cleared together; anything less pays for
// the wheels that are in, and those stay paid if it is moved again.
//
// The phone sends where it is heading with cut.aim(point, turn); the big
// screen rolls its dumpster after that the same way.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { JOBS } from "../../game/content.js";
import { prop } from "../props.js";
import { BASE } from "../base.js";

const W = 1.85; // the dumpster, side to side
const D = 1.3; // front to back
const TOL = 0.05 * W; // how far a wheel may sit from its mark
const WHEELS = [[-0.78, 0.42], [0.78, 0.42], [-0.78, -0.5], [0.78, -0.5]]; // casters, from its middle
const ENC = { x: 1.6, back: -3.6, front: -1.4, h: 1.7 }; // the enclosure's inside
const START = { x: 0, z: -2.45 };
const KERB = 3.0;
const BOUNDS = { x: 2.3, z0: START.z, z1: 2.15 };
const SLOW = 0.5; // within this of the spot the drag goes finer

function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (x) => x * x * (3 - 2 * x);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, k) => a + (b - a) * k;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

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

function loadTex(mat, name, repeat, maps = [["map", "Color", true], ["normalMap", "NormalGL", false], ["roughnessMap", "Roughness", false]]) {
  const L = new THREE.TextureLoader();
  for (const [slot, file, srgb] of maps) {
    L.load(`${BASE}assets/tex/${name}_${file}.jpg`, (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeat[0], repeat[1]);
      t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      mat[slot] = t;
      mat.needsUpdate = true;
    });
  }
  return mat;
}

// A wheel's spot on the ground for the dumpster at (x, z) turned a.
const wheelAt = (w, x, z, a) => [x + w[0] * Math.cos(a) + w[1] * Math.sin(a), z - w[0] * Math.sin(a) + w[1] * Math.cos(a)];

export class Staging {
  build(cut, seed) {
    this.cut = cut;
    const S = (this.scene = cut.scene);
    S.background = new THREE.Color(0x1b1d1f);
    const r = rng(seed);
    this.n = JOBS.compactor.n;
    // Where the hauler wants it: out on the drive near the kerb, off to a
    // side and turned.
    const side = r() < 0.5 ? -1 : 1;
    this.target = { x: side * (0.5 + r() * 0.55), z: 1.45 + r() * 0.45, a: -side * (0.18 + r() * 0.2) * (r() < 0.75 ? 1 : -1) };
    this.start = { x: START.x, z: START.z, a: (r() - 0.5) * 0.08 };
    this.span = Math.hypot(this.target.x - this.start.x, this.target.z - this.start.z);
    this.buildYard(S, r);
    this.buildOutline(S, r);
    this.buildDumpster(S, r);
    this.buildMarks(S);
    // The pose: where it is, how fast, and where it is heading.
    this.pos = new THREE.Vector2(this.start.x, this.start.z);
    this.vel = new THREE.Vector2();
    this.acc = new THREE.Vector2();
    this.ang = this.start.a;
    this.angVel = 0;
    this.goal = { x: this.start.x, z: this.start.z, a: this.start.a };
    this.drag = null;
    this.pending = false;
    this.done = null;
    this.hot = 0;
    this.lastAim = null;
    this.sparks = [];
    this.ray = new THREE.Raycaster();
    this.floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.place();
  }

  // ---- the place: the building, its trash enclosure, the drive and kerb ----
  buildYard(S, r) {
    const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
    const box = (w, h, d, m, x, y, z, parent = S) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      parent.add(b);
      return b;
    };
    const flat = (w, d, m, x, y, z, rot = 0) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m);
      p.rotation.set(-Math.PI / 2, 0, rot);
      p.position.set(x, y, z);
      S.add(p);
      return p;
    };
    S.add(new THREE.HemisphereLight(0xfff3dc, 0x5a5048, 0.85));
    const sun = new THREE.DirectionalLight(0xfff0d2, 2.1);
    sun.position.set(-4, 9, 5);
    S.add(sun);
    const fill = new THREE.DirectionalLight(0xcfe0ff, 0.45);
    fill.position.set(5, 6, -3);
    S.add(fill);

    // The drive: asphalt, a few oil stains and patched cracks.
    const asphalt = loadTex(mat(0x9a9894, { roughness: 1 }), "Asphalt012", [4, 3]);
    flat(16, 12, asphalt, 0, 0, 1.0);
    const stains = canvasTexture(512, 512, (g, w, h) => {
      for (let i = 0; i < 9; i++) {
        const x = r() * w;
        const y = r() * h;
        const s = 20 + r() * 50;
        const grad = g.createRadialGradient(x, y, 0, x, y, s);
        grad.addColorStop(0, `rgba(10,10,12,${0.25 + r() * 0.25})`);
        grad.addColorStop(1, "rgba(10,10,12,0)");
        g.fillStyle = grad;
        g.beginPath();
        g.ellipse(x, y, s, s * (0.6 + r() * 0.4), r() * 3, 0, Math.PI * 2);
        g.fill();
      }
      g.strokeStyle = "rgba(15,15,15,0.35)";
      g.lineCap = "round";
      for (let i = 0; i < 3; i++) {
        let x = r() * w;
        let y = r() * h;
        g.lineWidth = 1.5 + r() * 1.5;
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 8; k++) g.lineTo((x += (r() - 0.5) * 30), (y += 6 + r() * 14));
        g.stroke();
      }
    });
    flat(10, 5, new THREE.MeshBasicMaterial({ map: stains, transparent: true, depthWrite: false }), 0, 0.003, 0.6);

    // The enclosure: a concrete pad inside three brick walls, two steel
    // gates swung open.
    const concrete = canvasTexture(512, 512, (g, w, h) => {
      g.fillStyle = "#a7a39b";
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 2600; i++) {
        const v = 120 + r() * 70;
        g.fillStyle = `rgba(${v},${v - 4},${v - 10},0.35)`;
        g.fillRect(r() * w, r() * h, 2 + r() * 3, 2 + r() * 3);
      }
      for (let i = 0; i < 5; i++) {
        const x = r() * w;
        const y = r() * h;
        const grad = g.createRadialGradient(x, y, 0, x, y, 40 + r() * 70);
        grad.addColorStop(0, "rgba(60,55,45,0.35)");
        grad.addColorStop(1, "rgba(60,55,45,0)");
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
      }
      g.fillStyle = "rgba(50,48,44,0.7)";
      g.fillRect(0, h / 2 - 2, w, 4);
      g.fillRect(w / 2 - 2, 0, 4, h);
    });
    const padD = ENC.front - ENC.back + 0.5;
    flat(ENC.x * 2 + 0.4, padD, mat(0xffffff, { map: concrete, roughness: 0.9 }), 0, 0.012, (ENC.back + ENC.front + 0.5) / 2);
    const brickMat = (len) => loadTex(mat(0xe8dcd2, { roughness: 0.95 }), "Bricks059", [len / 1.6, ENC.h / 1.6]);
    const capMat = mat(0xc9c3b8, { roughness: 0.8 });
    const wall = (w, d, x, z) => {
      box(w, ENC.h, d, brickMat(Math.max(w, d)), x, ENC.h / 2, z);
      box(w + 0.06, 0.06, d + 0.06, capMat, x, ENC.h + 0.03, z);
    };
    wall(ENC.x * 2 + 0.4, 0.2, 0, ENC.back - 0.1);
    for (const sx of [-1, 1]) wall(0.2, ENC.front - ENC.back, sx * (ENC.x + 0.1), (ENC.back + ENC.front) / 2);
    // Shade along the inside of the walls.
    const shade = canvasTexture(64, 64, (g, w, h) => {
      const grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, "rgba(0,0,0,0.5)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    });
    const shadeMat = new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false });
    flat(ENC.x * 2, 0.9, shadeMat, 0, 0.014, ENC.back + 0.45);
    flat(ENC.front - ENC.back, 0.7, shadeMat, -ENC.x + 0.35, 0.014, (ENC.back + ENC.front) / 2, -Math.PI / 2);
    flat(4.2, 1.1, shadeMat, -ENC.x - 0.75, 0.004, (ENC.back + ENC.front) / 2 + 0.2, -Math.PI / 2);
    // The gates: steel frames with slats, open against the wall ends.
    const steel = mat(0x4c5257, { metalness: 0.6, roughness: 0.45 });
    const slat = mat(0x6d7378, { metalness: 0.4, roughness: 0.55 });
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(sx * (ENC.x + 0.1), 0, ENC.front);
      g.rotation.y = sx * 2.5;
      S.add(g);
      const gw = ENC.x - 0.05;
      box(gw, 0.06, 0.05, steel, (-sx * gw) / 2, 0.25, 0, g);
      box(gw, 0.06, 0.05, steel, (-sx * gw) / 2, 1.5, 0, g);
      for (let k = 0; k <= 9; k++) box(0.1, 1.3, 0.03, k % 9 ? slat : steel, -sx * (0.06 + (k * (gw - 0.12)) / 9), 0.88, 0, g);
    }
    // Bollards at the enclosure's mouth.
    const yellow = mat(0xf2c230, { roughness: 0.5 });
    for (const sx of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.95, 18), yellow);
      b.position.set(sx * (ENC.x + 0.12), 0.475, ENC.front + 0.75);
      S.add(b);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), yellow);
      cap.position.set(b.position.x, 0.95, b.position.z);
      S.add(cap);
    }

    // The building behind: stucco, a service door with a lamp, a downspout.
    const stucco = loadTex(mat(0xe9dccb, { roughness: 0.95 }), "Plaster001", [6, 1.4], [["map", "Color", true], ["normalMap", "NormalGL", false]]);
    box(16, 3.4, 0.3, stucco, 0, 1.7, ENC.back - 0.55);
    const trim = mat(0x8a7a66, { roughness: 0.7 });
    box(16, 0.18, 0.4, trim, 0, 3.4, ENC.back - 0.5);
    const doorX = ENC.x + 1.6;
    box(1.0, 2.15, 0.06, mat(0x6b4a33, { roughness: 0.55 }), doorX, 1.075, ENC.back - 0.38);
    box(1.14, 0.08, 0.1, trim, doorX, 2.2, ENC.back - 0.38);
    box(1.3, 0.1, 0.8, mat(0xb8b3aa), doorX, 0.05, ENC.back - 0.0);
    box(0.24, 0.16, 0.12, mat(0xfff1d0, { emissive: 0xffd890, emissiveIntensity: 1.2 }), doorX, 2.45, ENC.back - 0.32);
    box(0.1, 3.3, 0.1, mat(0xd9d4ca, { roughness: 0.5 }), -ENC.x - 1.3, 1.65, ENC.back - 0.32);

    // Beds either side: grass, mulch and shrubs.
    const grass = canvasTexture(256, 256, (g, w, h) => {
      g.fillStyle = "#4f7a2f";
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 5000; i++) {
        const v = r();
        g.fillStyle = `rgba(${60 + v * 60},${100 + v * 70},${30 + v * 30},0.6)`;
        g.fillRect(r() * w, r() * h, 1.5, 3 + r() * 3);
      }
    }, 3, 4);
    const mulch = canvasTexture(256, 256, (g, w, h) => {
      g.fillStyle = "#5a3a24";
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 3000; i++) {
        const v = r();
        g.fillStyle = `rgba(${90 + v * 70},${55 + v * 40},${30 + v * 20},0.8)`;
        g.save();
        g.translate(r() * w, r() * h);
        g.rotate(r() * 3);
        g.fillRect(0, 0, 5 + r() * 5, 1.5);
        g.restore();
      }
    }, 2, 1);
    const curbMat = mat(0xcfcac0, { roughness: 0.75 });
    for (const sx of [-1, 1]) {
      const x0 = sx * 3.3;
      const cx = x0 + sx * 2.5;
      flat(5, KERB - ENC.back + 0.3, mat(0xffffff, { map: grass, roughness: 1 }), cx, 0.06, (KERB + ENC.back) / 2 - 0.1);
      flat(5, 1.4, mat(0xffffff, { map: mulch, roughness: 1 }), cx, 0.065, ENC.back + 0.3);
      box(0.15, 0.14, KERB - ENC.back + 0.25, curbMat, x0, 0.07, (KERB + ENC.back) / 2 - 0.1);
    }
    const leaves = new THREE.TextureLoader().load(BASE + "assets/tex/leaves.png");
    leaves.colorSpace = THREE.SRGBColorSpace;
    const shrubAt = [];
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 4; k++) shrubAt.push([sx * (3.8 + r() * 2.2), ENC.back + 0.2 + r() * 0.6, 0.45 + r() * 0.35]);
      for (let k = 0; k < 3; k++) shrubAt.push([sx * (3.9 + r() * 1.8), -1 + k * 1.5 + r() * 0.6, 0.3 + r() * 0.25]);
    }
    for (const [x, z, s] of shrubAt) {
      const blob = new THREE.Mesh(new THREE.CircleGeometry(s * 1.05, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }));
      blob.rotation.x = -Math.PI / 2;
      blob.position.set(x + 0.12, 0.07, z + 0.08);
      S.add(blob);
      for (let k = 0; k < 4; k++) {
        const tex = leaves.clone();
        const q = Math.floor(r() * 4);
        tex.repeat.set(0.5, 0.5);
        tex.offset.set((q % 2) * 0.5, Math.floor(q / 2) * 0.5);
        const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.4, roughness: 0.9, side: THREE.DoubleSide, color: new THREE.Color().setHSL(0.27, 0.35, 0.55 + k * 0.1) });
        const leaf = new THREE.Mesh(new THREE.PlaneGeometry(s * 2.2 * (1 - k * 0.15), s * 2.2 * (1 - k * 0.15)), m);
        leaf.rotation.set(-Math.PI / 2 + (r() - 0.5) * 0.3, 0, r() * 6);
        leaf.position.set(x + (r() - 0.5) * 0.1, 0.12 + k * s * 0.35, z + (r() - 0.5) * 0.1);
        S.add(leaf);
      }
    }

    // The kerb, the gutter and the street.
    box(16, 0.15, 0.2, curbMat, 0, 0.075, KERB + 0.1);
    box(16, 0.02, 0.2, mat(0xe8c23a, { roughness: 0.6 }), 0, 0.155, KERB + 0.1);
    flat(16, 0.45, mat(0xb9b4aa, { roughness: 0.85 }), 0, 0.008, KERB + 0.42);
    const road = loadTex(mat(0x6e6c69, { roughness: 1 }), "Asphalt012", [4, 2]);
    flat(16, 8, road, 0, 0.004, KERB + 4.6);
    const paint = mat(0xf4f1e6, { roughness: 0.6 });
    flat(16, 0.1, paint, 0, 0.01, KERB + 0.9);
    const amber = mat(0xe8b830, { roughness: 0.6 });
    flat(16, 0.1, amber, 0, 0.01, KERB + 3.6);
    flat(16, 0.1, amber, 0, 0.01, KERB + 3.8);

    // Odds and ends: a drum and boxes by the enclosure, a tyre left out.
    const things = [["Barrel_01", 0.9, -ENC.x - 0.7, ENC.back + 0.55, r() * 6], ["cardboard_box_01", 0.55, ENC.x + 0.6, ENC.back + 0.75, r() * 6], ["cardboard_box_01", 0.45, ENC.x + 0.95, ENC.back + 1.2, r() * 6], ["old_tyre", 0.7, -ENC.x - 0.75, ENC.back + 1.45, r() * 6]];
    for (const [id, size, x, z, turn] of things) {
      prop(id, size).then((o) => {
        if (this.cut.game !== this) return;
        o.position.set(x, 0, z);
        o.rotation.y = turn;
        S.add(o);
      });
    }
  }

  // The hauler's spot, painted on the drive: a dashed yellow outline of the
  // dumpster with a box for each wheel and a stencil.
  buildOutline(S, r) {
    const M = 0.55;
    const pw = W + M * 2;
    const pd = D + M * 2 + 0.5;
    const ppm = 220;
    const tex = canvasTexture(Math.round(pw * ppm), Math.round(pd * ppm), (g, w, h) => {
      const cx = w / 2;
      const cy = (M + 0.5 + D / 2) * ppm;
      g.strokeStyle = "#f3cf3a";
      g.fillStyle = "#f3cf3a";
      g.lineWidth = 0.05 * ppm;
      g.setLineDash([0.22 * ppm, 0.13 * ppm]);
      g.strokeRect(cx - (W / 2) * ppm, cy - (D / 2) * ppm, W * ppm, D * ppm);
      g.setLineDash([]);
      // Corner ticks.
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const x = cx + sx * (W / 2 + 0.12) * ppm;
        const y = cy + sy * (D / 2 + 0.12) * ppm;
        g.fillRect(x - (sx > 0 ? 0.3 * ppm : 0), y - 0.025 * ppm, 0.3 * ppm, 0.05 * ppm);
        g.fillRect(x - 0.025 * ppm, y - (sy > 0 ? 0.3 * ppm : 0), 0.05 * ppm, 0.3 * ppm);
      }
      // Wheel boxes.
      g.lineWidth = 0.035 * ppm;
      for (const [wx, wz] of WHEELS) g.strokeRect(cx + (wx - TOL) * ppm, cy + (wz - TOL) * ppm, TOL * 2 * ppm, TOL * 2 * ppm);
      g.font = `900 ${0.2 * ppm}px Impact, "Arial Black", sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("DUMPSTER STAGING", cx, cy - (D / 2 + 0.62) * ppm);
      g.font = `700 ${0.1 * ppm}px "Arial Black", sans-serif`;
      g.fillText("HAULER PICKUP · TUE / FRI", cx, cy - (D / 2 + 0.4) * ppm);
      // Worn paint: rub some out.
      g.globalCompositeOperation = "destination-out";
      for (let i = 0; i < 900; i++) {
        g.fillStyle = `rgba(0,0,0,${0.2 + r() * 0.6})`;
        g.beginPath();
        g.arc(r() * w, r() * h, 1 + r() * 4, 0, Math.PI * 2);
        g.fill();
      }
    });
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    this.paint = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.6, emissive: 0x000000 });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), this.paint);
    plane.rotation.x = -Math.PI / 2;
    // The painted plane's middle sits a little toward the kerb of the outline's.
    plane.position.z = pd / 2 - (M + 0.5 + D / 2);
    const g = new THREE.Group();
    g.add(plane);
    g.position.set(this.target.x, 0.009, this.target.z);
    g.rotation.y = this.target.a;
    S.add(g);
  }

  // The dumpster: a green front-load container, sloped black lids, fork
  // pockets on its sides and four swivel casters.
  buildDumpster(S, r) {
    const cart = (this.cart = new THREE.Group());
    S.add(cart);
    const tilt = (this.tilt = new THREE.Group());
    cart.add(tilt);
    const grime = canvasTexture(512, 512, (g, w, h) => {
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1400; i++) {
        const v = 200 + r() * 55;
        g.fillStyle = `rgba(${v},${v},${v},0.5)`;
        g.fillRect(r() * w, r() * h, 3 + r() * 8, 2 + r() * 5);
      }
      // Rust and drip streaks.
      for (let i = 0; i < 40; i++) {
        const x = r() * w;
        const y = r() * h;
        const len = 30 + r() * 140;
        const grad = g.createLinearGradient(0, y, 0, y + len);
        grad.addColorStop(0, `rgba(${120 + r() * 40},70,35,${0.35 + r() * 0.3})`);
        grad.addColorStop(1, "rgba(120,70,35,0)");
        g.fillStyle = grad;
        g.fillRect(x, y, 2 + r() * 5, len);
      }
      for (let i = 0; i < 18; i++) {
        g.fillStyle = `rgba(110,62,30,${0.3 + r() * 0.4})`;
        g.beginPath();
        g.ellipse(r() * w, r() * h, 3 + r() * 12, 2 + r() * 7, r() * 3, 0, Math.PI * 2);
        g.fill();
      }
    }, 1.5, 1.5);
    this.green = new THREE.MeshStandardMaterial({ color: 0x2f7440, map: grime, metalness: 0.35, roughness: 0.55, emissive: 0x000000 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1f2a22, metalness: 0.5, roughness: 0.6 });
    const add = (geo, m, x, y, z, parent = tilt) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      parent.add(o);
      return o;
    };
    // The body: a side profile run across its width.
    const B = 0.19; // its floor, above the casters
    const prof = [[-D / 2, B], [D / 2 - 0.2, B], [D / 2, 0.48], [D / 2, 1.0], [-D / 2, 1.26]];
    const shape = new THREE.Shape();
    prof.forEach(([z, y], i) => (i ? shape.lineTo(-z, y) : shape.moveTo(-z, y)));
    shape.closePath();
    const body = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 });
    body.rotateY(Math.PI / 2);
    body.translate(-W / 2, 0, 0);
    body.computeVertexNormals();
    const shell = add(body, this.green, 0, 0, 0);
    shell.scale.set(1, 1, 1);
    // Ribs down the front and sides, a rim round the top.
    for (const x of [-0.6, -0.2, 0.2, 0.6]) add(new THREE.BoxGeometry(0.07, 0.52, 0.04), this.green, x, 0.74, D / 2 + 0.02);
    for (const sx of [-1, 1]) {
      for (const z of [-0.35, 0.3]) add(new THREE.BoxGeometry(0.04, 0.72, 0.07), this.green, sx * (W / 2 + 0.02), 0.6, z);
      // Fork pockets.
      const pocket = add(new THREE.BoxGeometry(0.12, 0.17, D * 0.86), dark, sx * (W / 2 + 0.07), 0.82, -0.02);
      pocket.rotation.x = -0.04;
      add(new THREE.BoxGeometry(0.125, 0.11, 0.02), new THREE.MeshBasicMaterial({ color: 0x050505 }), sx * (W / 2 + 0.07), 0.82, D * 0.43 - 0.01);
    }
    const slope = Math.atan2(1.26 - 1.0, D);
    const rim = new THREE.Group();
    rim.position.set(0, (1.26 + 1.0) / 2, 0);
    rim.rotation.x = slope;
    tilt.add(rim);
    add(new THREE.BoxGeometry(W + 0.06, 0.05, 0.06), this.green, 0, 0.0, D / 2 + 0.0, rim);
    add(new THREE.BoxGeometry(W + 0.06, 0.05, 0.06), this.green, 0, 0.0, -D / 2, rim);
    // The lids: black plastic, ribbed, one a touch ajar.
    const lidMat = new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.42, metalness: 0.05 });
    this.lids = [];
    for (const sx of [-1, 1]) {
      const hinge = new THREE.Group();
      hinge.position.set(sx * (W / 4), 0.04, -D / 2 - 0.02);
      rim.add(hinge);
      const lid = add(new RoundedBoxGeometry(W / 2 - 0.05, 0.07, D + 0.08, 2, 0.03), lidMat, 0, 0.02, D / 2 + 0.03, hinge);
      for (const z of [-0.35, 0, 0.35]) add(new THREE.BoxGeometry(W / 2 - 0.2, 0.025, 0.05), lidMat, 0, 0.065, z, lid);
      add(new THREE.BoxGeometry(0.3, 0.04, 0.06), lidMat, 0, -0.01, D / 2 + 0.05, lid);
      const ajar = sx > 0 ? 0.05 + r() * 0.06 : 0;
      this.lids.push({ hinge, ajar, a: 0, v: 0 });
    }
    // The decal on its front.
    const decal = canvasTexture(512, 128, (g, w, h) => {
      g.fillStyle = "#f4f2ea";
      g.font = '900 64px "Arial Black", Impact, sans-serif';
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("ALLY WASTE", w / 2, h * 0.4);
      g.font = '700 24px "Arial", sans-serif';
      g.fillText("NO HAZARDOUS WASTE · KEEP LIDS CLOSED", w / 2, h * 0.82);
    });
    const plate = add(new THREE.PlaneGeometry(1.25, 0.31), new THREE.MeshStandardMaterial({ map: decal, transparent: true, roughness: 0.6 }), 0, 0.78, D / 2 + 0.045);
    plate.renderOrder = 1;
    add(new THREE.BoxGeometry(W - 0.1, 0.05, D - 0.3), dark, 0, B - 0.005, -0.05);
    // The casters: a plate, a swivel fork and a rubber wheel trailing it.
    const steel = new THREE.MeshStandardMaterial({ color: 0x8d9296, metalness: 0.8, roughness: 0.35 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x18191a, roughness: 0.85 });
    const hub = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, metalness: 0.7, roughness: 0.3 });
    const R = 0.075;
    this.casters = WHEELS.map(([x, z]) => {
      const c = new THREE.Group();
      c.position.set(x, 0, z);
      cart.add(c);
      add(new THREE.BoxGeometry(0.14, 0.016, 0.14), steel, 0, B - 0.01, 0, c);
      const swivel = new THREE.Group();
      c.add(swivel);
      add(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 12), steel, 0, B - 0.03, 0, swivel);
      add(new THREE.BoxGeometry(0.095, 0.016, 0.07), steel, 0, B - 0.045, -0.02, swivel);
      for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.012, 0.11, 0.06), steel, s * 0.042, R + 0.035, -0.04, swivel);
      const spin = new THREE.Group();
      spin.position.set(0, R, -0.045);
      swivel.add(spin);
      const tyre = add(new THREE.CylinderGeometry(R, R, 0.05, 20), rubber, 0, 0, 0, spin);
      tyre.rotation.z = Math.PI / 2;
      const h = add(new THREE.CylinderGeometry(R * 0.5, R * 0.5, 0.054, 12), hub, 0, 0, 0, spin);
      h.rotation.z = Math.PI / 2;
      add(new THREE.BoxGeometry(0.056, 0.02, R * 1.2), hub, 0, 0, 0, spin);
      return { swivel, spin, yaw: r() * 6, R };
    });
    // A soft shadow under it, moving with it.
    const blobTex = canvasTexture(128, 128, (g, w, h) => {
      const grad = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2);
      grad.addColorStop(0, "rgba(0,0,0,0.75)");
      grad.addColorStop(0.6, "rgba(0,0,0,0.5)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    });
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.35, D * 1.5), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2;
    blob.position.set(0.08, 0.016, 0.06);
    cart.add(blob);
  }

  // The marks drawn over everything, so the wheels can be lined up even
  // under the dumpster: a box at each wheel's spot and a dot at each wheel.
  buildMarks(S) {
    const over = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false });
    this.marks = WHEELS.map((w) => {
      const [x, z] = wheelAt(w, this.target.x, this.target.z, this.target.a);
      const g = new THREE.Group();
      g.position.set(x, 0.02, z);
      g.rotation.y = this.target.a;
      const m = over(0xffffff, 0.85);
      const s = TOL * 2;
      const t = 0.022;
      for (const [bw, bd, bx, bz] of [[s + t, t, 0, -s / 2], [s + t, t, 0, s / 2], [t, s, -s / 2, 0], [t, s, s / 2, 0]]) {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(bw, bd), m);
        bar.rotation.x = -Math.PI / 2;
        bar.position.set(bx, 0, bz);
        bar.renderOrder = 6;
        g.add(bar);
      }
      const fillM = over(0x6dff3a, 0);
      const fill = new THREE.Mesh(new THREE.PlaneGeometry(s, s), fillM);
      fill.rotation.x = -Math.PI / 2;
      fill.renderOrder = 5;
      g.add(fill);
      S.add(g);
      return { g, m, fillM, lit: 0 };
    });
    this.dots = WHEELS.map(() => {
      const g = new THREE.Group();
      const ringM = over(0x111111, 0.7);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.08, 24), ringM);
      const dotM = over(0xff8a2a, 0.95);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.06, 24), dotM);
      for (const o of [ring, dot]) {
        o.rotation.x = -Math.PI / 2;
        o.renderOrder = 7;
        g.add(o);
      }
      g.position.y = 0.03;
      S.add(g);
      return { g, dotM };
    });
  }

  // The whole yard from the enclosure's back wall to the kerb, from above
  // and in front; a tall phone looks more nearly straight down.
  frame(camera, aspect) {
    const tall = aspect < 0.9;
    const dir = (tall ? new THREE.Vector3(0, 0.93, 0.37) : new THREE.Vector3(0, 0.8, 0.6)).normalize();
    const target = new THREE.Vector3(0, 0, tall ? -0.2 : -0.35);
    const xs = tall ? 2.45 : 3.2;
    const pts = [];
    for (const x of [-xs, xs]) {
      pts.push(new THREE.Vector3(x, 0, KERB + 0.25));
      pts.push(new THREE.Vector3(x, tall ? 0 : ENC.h, ENC.back - 0.2));
    }
    const fits = (d) => {
      camera.position.copy(target).addScaledVector(dir, d);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      return pts.every((p) => {
        const v = p.clone().project(camera);
        return Math.abs(v.x) < 0.98 && v.y < 0.86 && v.y > -0.94;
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

  // The turn it takes on its own: from how it stood to the spot's, as it
  // gets there.
  turnAt(x, z) {
    const d = Math.hypot(x - this.target.x, z - this.target.z);
    const k = smooth(clamp01(1 - d / this.span));
    return this.start.a + wrap(this.target.a - this.start.a) * k;
  }

  // Which wheels sit in their boxes, as bits.
  inside() {
    let bits = 0;
    const c = Math.cos(this.target.a);
    const s = Math.sin(this.target.a);
    WHEELS.forEach((w, i) => {
      const [x, z] = wheelAt(w, this.pos.x, this.pos.y, this.ang);
      const [tx, tz] = wheelAt(w, this.target.x, this.target.z, this.target.a);
      // In the box's own frame.
      const dx = (x - tx) * c - (z - tz) * s;
      const dz = (x - tx) * s + (z - tz) * c;
      if (Math.abs(dx) <= TOL && Math.abs(dz) <= TOL) bits |= 1 << i;
    });
    return bits;
  }

  place() {
    this.cart.position.set(this.pos.x, 0, this.pos.y);
    this.cart.rotation.y = this.ang;
  }

  update(dt, view) {
    const all = (1 << this.n) - 1;
    const got = view.got & all;
    if (got === all && this.done === null) {
      this.done = 0;
      this.goal = { ...this.target };
      this.drag = null;
      this.spark(this.target.x, this.target.z);
    }
    // The big screen rolls after what the phone sends.
    if (!this.cut.play && this.done === null && view.aim) {
      const a = view.aim;
      if (!this.lastAim || a[0] !== this.lastAim[0] || a[1] !== this.lastAim[1] || a[2] !== this.lastAim[2]) this.hot = 0.25;
      this.lastAim = a;
      this.goal = { x: a[0], z: a[1], a: a[2] ?? this.turnAt(a[0], a[1]) };
    }
    // Heavy: a spring that lags and settles, no faster than it can roll.
    const step = Math.min(dt, 0.05);
    const w = 7.5;
    const ax = w * w * (this.goal.x - this.pos.x) - 2 * w * this.vel.x;
    const az = w * w * (this.goal.z - this.pos.y) - 2 * w * this.vel.y;
    this.acc.set(ax, az);
    this.vel.x += ax * step;
    this.vel.y += az * step;
    const top = 4.5;
    if (this.vel.length() > top) this.vel.setLength(top);
    this.pos.x += this.vel.x * step;
    this.pos.y += this.vel.y * step;
    const aa = w * w * wrap(this.goal.a - this.ang) - 2 * w * this.angVel;
    this.angVel += aa * step;
    this.ang += this.angVel * step;
    this.place();
    // It sways against the push, and the lids clap a little.
    const c = Math.cos(this.ang);
    const s = Math.sin(this.ang);
    const lx = ax * c - az * s;
    const lz = ax * s + az * c;
    const lim = 0.035;
    this.tilt.rotation.x = lerp(this.tilt.rotation.x, Math.max(-lim, Math.min(lim, lz * 0.0035)), 1 - Math.exp(-dt * 12));
    this.tilt.rotation.z = lerp(this.tilt.rotation.z, Math.max(-lim, Math.min(lim, -lx * 0.0035)), 1 - Math.exp(-dt * 12));
    for (const lid of this.lids) {
      lid.v += (-lz * 0.004 - lid.a * 160 - lid.v * 9) * step;
      lid.a += lid.v * step;
      lid.hinge.rotation.x = -Math.max(0, lid.ajar + lid.a);
    }
    // The casters swing round to trail the way they roll, and roll.
    WHEELS.forEach(([wx, wz], i) => {
      const k = this.casters[i];
      // Its velocity in the dumpster's own frame, the turn included.
      const vx = this.vel.x * c - this.vel.y * s + this.angVel * wz;
      const vz = this.vel.x * s + this.vel.y * c - this.angVel * wx;
      const sp = Math.hypot(vx, vz);
      if (sp > 0.03) {
        const want = Math.atan2(vx, vz);
        k.yaw += wrap(want - k.yaw) * (1 - Math.exp(-dt * Math.min(14, 3 + sp * 10)));
      }
      k.swivel.rotation.y = k.yaw;
      const along = vx * Math.sin(k.yaw) + vz * Math.cos(k.yaw);
      k.spin.rotation.x += (along * dt) / k.R;
    });
    // Which wheels are in their boxes, and the marks lit to match.
    const live = this.inside();
    WHEELS.forEach((w, i) => {
      const on = ((live >> i) & 1) || ((got >> i) & 1);
      const m = this.marks[i];
      m.lit = lerp(m.lit, on ? 1 : 0, 1 - Math.exp(-dt * 14));
      m.m.color.setRGB(lerp(1, 0.43, m.lit), 1, lerp(1, 0.23, m.lit));
      m.fillM.opacity = m.lit * 0.32;
      const [x, z] = wheelAt(w, this.pos.x, this.pos.y, this.ang);
      const d = this.dots[i];
      d.g.position.set(x, 0.03, z);
      d.dotM.color.setHex(on ? 0x7dff3a : 0xff8a2a);
      d.g.visible = this.done === null || this.done < 1.2;
    });
    const pulse = this.done !== null ? 1 : 0.5 + 0.5 * Math.sin(view.t * 5);
    this.paint.emissive.setRGB(0.25 * pulse * (this.done === null ? 0.6 : 0.2), 0.22 * pulse * (this.done === null ? 0.6 : 0.9), 0.02);
    // Glows while it is being moved.
    this.hot = Math.max(0, this.hot - dt);
    const glow = this.done !== null ? Math.max(0, 1 - this.done * 1.5) : this.drag || this.hot > 0 ? 1 : 0;
    this.glow = lerp(this.glow ?? 0, glow, 1 - Math.exp(-dt * 10));
    this.green.emissive.setRGB(0.05 * this.glow, 0.16 * this.glow, 0.03 * this.glow);
    if (this.done !== null) this.done += dt;
    // The phone: once the finger is off and it has come to rest, see if
    // it is in.
    if (this.cut.play) {
      if (this.pending && this.done === null && this.vel.length() < 0.02 && Math.abs(this.angVel) < 0.02 && Math.hypot(this.goal.x - this.pos.x, this.goal.z - this.pos.y) < 0.01) {
        this.pending = false;
        for (let i = 0; i < this.n; i++) if ((live >> i) & 1 && !((this.cut.got >> i) & 1)) this.cut.clear(i);
      }
      if (this.done === null) {
        const g = this.goal;
        const key = `${g.x.toFixed(2)},${g.z.toFixed(2)},${g.a.toFixed(3)}`;
        if (key !== this.sentKey) {
          this.sentKey = key;
          this.cut.aim(new THREE.Vector3(g.x, 0, g.z), g.a);
        }
      }
    }
    for (const sp of this.sparks) {
      sp.t += dt;
      const k = sp.t / 0.7;
      sp.mesh.scale.setScalar(0.6 + k * 2.4);
      sp.mesh.material.opacity = Math.max(0, 0.85 * (1 - k));
      sp.mesh.visible = k < 1;
    }
  }

  spark(x, z) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.08, 48), new THREE.MeshBasicMaterial({ color: 0xd7ff3a, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.05, z);
    mesh.renderOrder = 8;
    this.scene.add(mesh);
    this.sparks.push({ mesh, t: 0 });
  }

  floorAt(ndc) {
    this.ray.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), this.cut.camera);
    return this.ray.ray.intersectPlane(this.floor, new THREE.Vector3());
  }

  // A finger anywhere on the screen pushes the dumpster along with it (finer
  // near the spot); lifting it lets it roll to a stop.
  touch(ndc, px, down) {
    if (this.done !== null) return;
    if (!down) {
      if (this.drag) this.pending = true;
      this.drag = null;
      return;
    }
    if (!ndc) return;
    if (!this.drag) {
      this.drag = { x: ndc.x, y: ndc.y };
      this.pending = false;
      return;
    }
    // The finger's move on the screen, from where the dumpster is heading
    // on the screen, back down to the drive: it follows the finger as seen.
    const near = Math.hypot(this.goal.x - this.target.x, this.goal.z - this.target.z);
    const gain = lerp(0.55, 1, clamp01((near - 0.15) / SLOW));
    const at = new THREE.Vector3(this.goal.x, 0, this.goal.z).project(this.cut.camera);
    const p = this.floorAt({ x: at.x + (ndc.x - this.drag.x) * gain, y: at.y + (ndc.y - this.drag.y) * gain });
    this.drag = { x: ndc.x, y: ndc.y };
    if (!p) return;
    let x = p.x;
    let z = p.z;
    // Kept on the drive, and out of the enclosure's walls.
    x = Math.max(-BOUNDS.x, Math.min(BOUNDS.x, x));
    z = Math.max(BOUNDS.z0, Math.min(BOUNDS.z1, z));
    if (z < ENC.front + 0.55) x = Math.max(-0.45, Math.min(0.45, x));
    this.goal = { x, z, a: this.turnAt(x, z) };
  }
}
