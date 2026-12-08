// Green/Blue Bag: a San Francisco apartment's trash room in the garage, the
// three carts side by side against the brick: BLUE recycling, GREEN compost,
// BLACK landfill, the way Recology sorts it. Residents' bags come in one at a
// time on the floor in front, and the loader flicks each one toward its cart.
// The right cart pops its lid and takes it; the wrong one knocks it back
// (a miss) and it waits there until it goes in the right one.
//
// The rules the bags test: bottles, cans, paper and cardboard go blue, loose
// or in a clear bag (plastic bags only bundled into one). Food scraps and
// yard trimmings go green in a compostable or paper bag, never plastic, so a
// plastic bag of food is landfill. Everything else goes black.
//
// The phone sends the bag's place as it is flicked (cut.aim([x, z], bag)),
// so the big screen moves it too; when a bag's bit arrives, both screens send
// it into its own cart.

import * as THREE from "three";
import { JOBS } from "../../game/content.js";
import { buildTrashBag } from "../trash-bag.js";
import { BASE } from "../base.js";

const BLUE = 0;
const GREEN = 1;
const BLACK = 2;
const CART_X = [-0.95, 0, 0.95];
const CART_Z = -0.78; // the carts' middles
const CART_W = 0.6;
const CART_D = 0.7;
const CART_H = 0.95;
const WALL_Z = -1.2;
const SPOT = new THREE.Vector3(0, 0, 1.3); // where the bag to sort sits
const LIME = 0xd7ff3a;

// What residents leave. cart: where it belongs; why: its caption.
const KINDS = [
  { make: "cans", cart: BLUE, why: "Bottles & cans · clear bag" },
  { make: "compost", cart: GREEN, why: "Food scraps · compostable bag" },
  { make: "yard", cart: GREEN, why: "Leaves · paper yard bag" },
  { make: "cardboard", cart: BLUE, why: "Flattened cardboard" },
  { make: "black", cart: BLACK, why: "Trash · black bag" },
  { make: "plasticfood", cart: BLACK, why: "Food in a PLASTIC bag" },
  { make: "paper", cart: BLUE, why: "Mixed paper" },
  { make: "bags", cart: BLUE, why: "Plastic bags, bundled in one" },
];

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
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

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
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// Little pictures for the cart decals: what goes in each.
function icon(g, kind, x, y, s, col) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.fillStyle = col;
  g.strokeStyle = col;
  g.lineWidth = 3;
  if (kind === "bottle") {
    roundRect(g, -9, -6, 18, 30, 4);
    g.fill();
    g.fillRect(-4, -18, 8, 13);
  } else if (kind === "can") {
    roundRect(g, -11, -16, 22, 36, 4);
    g.fill();
  } else if (kind === "box") {
    g.fillRect(-16, -10, 32, 26);
    g.beginPath();
    g.moveTo(-16, -10);
    g.lineTo(-8, -20);
    g.lineTo(24, -20);
    g.lineTo(16, -10);
    g.fill();
  } else if (kind === "apple") {
    g.beginPath();
    g.arc(-6, 4, 12, 0, Math.PI * 2);
    g.arc(6, 4, 12, 0, Math.PI * 2);
    g.fill();
    g.fillRect(-1, -16, 3, 10);
  } else if (kind === "leaf") {
    g.beginPath();
    g.moveTo(0, -20);
    g.quadraticCurveTo(20, 0, 0, 20);
    g.quadraticCurveTo(-20, 0, 0, -20);
    g.fill();
  } else if (kind === "bag") {
    g.beginPath();
    g.moveTo(-16, 20);
    g.quadraticCurveTo(-20, -4, -6, -10);
    g.lineTo(-3, -20);
    g.lineTo(3, -20);
    g.lineTo(6, -10);
    g.quadraticCurveTo(20, -4, 16, 20);
    g.closePath();
    g.fill();
  }
  g.restore();
}

const CARTS = [
  { color: 0x1f63b8, ink: "#ffffff", word: "RECYCLE", sub: "loose · no bag liners", icons: ["bottle", "can", "box"] },
  { color: 0x2f8a3a, ink: "#ffffff", word: "COMPOST", sub: "food · plants · paper bags", icons: ["apple", "leaf"] },
  { color: 0x232527, ink: "#e8e8e8", word: "LANDFILL", sub: "trash · plastic-bagged food", icons: ["bag"] },
];

// A rounded label in the air (a caption over a bag, a tick or a cross).
function textSprite(text, { w = 512, h = 96, bg = "rgba(14,17,20,0.84)", fg = "#ffffff", font = 44, width = 1.3 } = {}) {
  const tex = canvasTexture(w, h, (g) => {
    g.fillStyle = bg;
    roundRect(g, 4, 4, w - 8, h - 8, (h - 8) / 2);
    g.fill();
    g.fillStyle = fg;
    let size = font;
    do g.font = `700 ${size}px system-ui, -apple-system, Segoe UI, sans-serif`;
    while (g.measureText(text).width > w - h * 0.8 && --size > 12);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, w / 2, h / 2 + 2);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(width, (width * h) / w, 1);
  s.renderOrder = 10;
  return s;
}

export class BlueBag {
  build(cut, seed) {
    this.cut = cut;
    const S = (this.scene = cut.scene);
    S.background = new THREE.Color(0x141618);
    const r = rng(seed);
    this.t = 0;
    this.buildRoom(S, r);
    this.carts = CARTS.map((c, k) => this.buildCart(S, c, k));
    // The bags, in a seeded order: each of the eight sorts once.
    const n = JOBS.bluebag.n;
    const order = shuffle(KINDS, r).slice(0, n);
    while (order.length < n) order.push(KINDS[Math.floor(r() * KINDS.length)]);
    this.bags = order.map((k, i) => {
      const g = new THREE.Group();
      const inner = this.makeBag(k.make, r, i);
      inner.scale.multiplyScalar(1.2);
      g.add(inner);
      const yaw = (r() - 0.5) * 0.9;
      inner.rotation.y += yaw;
      // Off to the right where they come in from the garage, until their turn.
      g.position.set(3.6 + i * 0.75, 0, 1.75);
      S.add(g);
      const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.33, 28), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false }));
      shadow.rotation.x = -Math.PI / 2;
      S.add(shadow);
      const caption = textSprite(k.why);
      caption.visible = false;
      S.add(caption);
      const mats = [];
      inner.traverse((o) => o.isMesh && o.material.emissive && mats.push(o.material));
      return { i, kind: k, g, inner, shadow, caption, mats, mode: "queue", fly: null, squash: 0, glow: 0 };
    });
    // The ring under the bag being sorted: where the loader is working.
    this.ring = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.48, 48), new THREE.MeshBasicMaterial({ color: LIME, transparent: true, opacity: 0.9, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.4, 40), new THREE.MeshBasicMaterial({ color: LIME, transparent: true, opacity: 0.16, depthWrite: false }));
    dot.rotation.x = -Math.PI / 2;
    this.ring.add(ring, dot);
    this.ring.position.y = 0.015;
    this.ring.renderOrder = 4;
    S.add(this.ring);
    // Painted arrows on the floor from the bag's spot to each cart: flick it there.
    const arrowTex = canvasTexture(128, 256, (g, W, H) => {
      g.fillStyle = "#ffffff";
      for (let k = 0; k < 3; k++) {
        const y = H - 40 - k * 72;
        g.globalAlpha = 0.45 + k * 0.25;
        g.beginPath();
        g.moveTo(W / 2, y - 46);
        g.lineTo(W - 14, y);
        g.lineTo(W - 40, y + 8);
        g.lineTo(W / 2, y - 24);
        g.lineTo(40, y + 8);
        g.lineTo(14, y);
        g.closePath();
        g.fill();
      }
    });
    this.arrows = CART_X.map((x) => {
      const from = new THREE.Vector2(SPOT.x, SPOT.z - 0.5);
      const to = new THREE.Vector2(x * 0.92, CART_Z + CART_D / 2 + 0.25);
      const len = from.distanceTo(to);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.34, len), new THREE.MeshBasicMaterial({ map: arrowTex, color: LIME, transparent: true, opacity: 0.4, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = Math.atan2(-(to.x - from.x), -(to.y - from.y));
      m.position.set((from.x + to.x) / 2, 0.012, (from.y + to.y) / 2);
      S.add(m);
      return m;
    });
    this.sparks = [];
    this.ray = new THREE.Raycaster();
    this.floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.hold = null;
    this.lastCart = null;
  }

  // The trash room: a concrete garage floor with painted bays, a brick back
  // wall, a painted side wall, a strip light, conduit and the rules sign.
  buildRoom(S, r) {
    S.add(new THREE.HemisphereLight(0xeef2ff, 0x3a342c, 0.75));
    const key = new THREE.DirectionalLight(0xfff3e0, 1.5);
    key.position.set(-2.5, 6, 5);
    S.add(key);
    const strip = new THREE.PointLight(0xe8f4ff, 7, 7, 1.5);
    strip.position.set(0, 2.3, -0.6);
    S.add(strip);
    const warm = new THREE.PointLight(0xffd8a0, 4, 6, 1.6);
    warm.position.set(2.5, 2.0, 1.8);
    S.add(warm);
    const box = (w, h, d, m, x, y, z) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      S.add(b);
      return b;
    };
    // Sealed concrete with saw-cut joints, tyre marks and old stains.
    const concrete = canvasTexture(1024, 1024, (g, W, H) => {
      g.fillStyle = "#9c9a94";
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < 9000; i++) {
        const v = 120 + r() * 70;
        g.fillStyle = `rgba(${v},${v - 2},${v - 6},${0.12 + r() * 0.2})`;
        g.fillRect(r() * W, r() * H, 1 + r() * 3, 1 + r() * 3);
      }
      for (let i = 0; i < 26; i++) {
        const x = r() * W;
        const y = r() * H;
        const rad = 20 + r() * 110;
        const grd = g.createRadialGradient(x, y, 0, x, y, rad);
        const dark = r() < 0.6;
        grd.addColorStop(0, dark ? `rgba(40,36,30,${0.12 + r() * 0.15})` : "rgba(230,228,220,0.12)");
        grd.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = grd;
        g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      g.strokeStyle = "rgba(30,30,30,0.07)";
      for (let i = 0; i < 6; i++) {
        g.lineWidth = 14 + r() * 10;
        g.beginPath();
        const x = r() * W;
        g.moveTo(x, 0);
        g.bezierCurveTo(x + 80, H * 0.3, x - 80, H * 0.6, x + r() * 60, H);
        g.stroke();
      }
      g.strokeStyle = "rgba(40,38,34,0.55)";
      g.lineWidth = 3;
      for (const k of [0, 0.5]) {
        g.beginPath();
        g.moveTo(0, k * H + 1);
        g.lineTo(W, k * H + 1);
        g.moveTo(k * W + 1, 0);
        g.lineTo(k * W + 1, H);
        g.stroke();
      }
    }, 2, 2);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 8), std(0xffffff, { map: concrete, roughness: 0.78 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, 2.6);
    S.add(floor);
    // Yellow bay lines between the carts and a line across in front.
    const paint = std(0xe7b416, { roughness: 0.6 });
    for (const x of [-1.42, -0.475, 0.475, 1.42]) box(0.06, 0.004, 1.0, paint, x, 0.003, -0.72);
    box(2.9, 0.004, 0.06, paint, 0, 0.003, -0.2);
    // A floor drain.
    const drain = new THREE.Mesh(new THREE.CircleGeometry(0.11, 24), std(0x3a3b3c, { metalness: 0.6, roughness: 0.5 }));
    drain.rotation.x = -Math.PI / 2;
    drain.position.set(-1.55, 0.004, 0.75);
    S.add(drain);
    // The back wall: brick, with a painted concrete curb along its foot.
    const brick = std(0xd9cfc6, { roughness: 0.9 });
    const side = std(0xdad6cc, { roughness: 0.92 });
    const load = new THREE.TextureLoader();
    for (const [mat, name, rx, ry] of [[brick, "Bricks059", 2.5, 1.3], [side, "Plaster001", 2, 1]]) {
      for (const [slot, file, srgb] of [["map", "Color", true], ["normalMap", "NormalGL", false]]) {
        load.load(`${BASE}assets/tex/${name}_${file}.jpg`, (t) => {
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.repeat.set(rx, ry);
          t.anisotropy = 8;
          if (srgb) t.colorSpace = THREE.SRGBColorSpace;
          mat[slot] = t;
          mat.needsUpdate = true;
        });
      }
    }
    box(6.2, 2.8, 0.2, brick, 0, 1.4, WALL_Z - 0.1);
    // The garage beyond the column: painted block, dimmer.
    box(5, 2.8, 0.2, std(0xa4a7aa, { roughness: 0.95, emissive: 0x1c1e20 }), 5.6, 1.4, WALL_Z - 0.1);
    box(0.2, 2.8, 6, std(0x6d7073, { roughness: 0.95 }), 8, 1.4, 1.5);
    box(6.2, 0.16, 0.12, std(0x8f9294, { roughness: 0.85 }), 0, 0.08, WALL_Z + 0.06);
    box(0.2, 2.8, 4.4, side, -3.1, 1.4, 0.9);
    box(0.06, 0.14, 4.4, std(0x6e7377), -2.99, 0.07, 0.9);
    // A concrete column at the garage opening on the right.
    box(0.4, 2.8, 0.4, std(0xb5b2aa, { roughness: 0.9 }), 3.0, 1.4, WALL_Z + 0.1);
    // The strip light, conduit and a pipe.
    box(1.4, 0.06, 0.14, std(0xdedede), 0, 2.42, WALL_Z + 0.07);
    box(1.32, 0.035, 0.1, std(0xffffff, { emissive: 0xf2f8ff, emissiveIntensity: 2.2 }), 0, 2.38, WALL_Z + 0.08);
    const pipeMat = std(0x9aa0a4, { metalness: 0.7, roughness: 0.35 });
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 6.2, 12), pipeMat);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(0, 2.62, WALL_Z + 0.05);
    S.add(pipe);
    const red = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.8, 14), std(0xb3261e, { roughness: 0.45 }));
    red.position.set(-2.7, 1.4, WALL_Z + 0.08);
    S.add(red);
    // The rules sign above the carts.
    const sign = canvasTexture(768, 300, (g, W, H) => {
      g.fillStyle = "#f7f5ef";
      roundRect(g, 0, 0, W, H, 18);
      g.fill();
      g.fillStyle = "#1d2326";
      g.font = "800 44px system-ui, -apple-system, sans-serif";
      g.textAlign = "center";
      g.fillText("SF · Recology rules", W / 2, 58);
      const rows = [
        ["#1f63b8", "BLUE", "Recycling loose · plastic bags only bundled"],
        ["#2f8a3a", "GREEN", "Food, plants, paper · never plastic bags"],
        ["#232527", "BLACK", "Landfill · everything else"],
      ];
      rows.forEach(([c, w, s], k) => {
        const y = 96 + k * 66;
        g.fillStyle = c;
        roundRect(g, 30, y, 130, 50, 10);
        g.fill();
        g.fillStyle = "#fff";
        g.font = "800 28px system-ui, sans-serif";
        g.textAlign = "center";
        g.fillText(w, 95, y + 35);
        g.fillStyle = "#1d2326";
        g.font = "600 27px system-ui, sans-serif";
        g.textAlign = "left";
        g.fillText(s, 180, y + 35);
      });
    });
    const signM = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.586), std(0xffffff, { map: sign, roughness: 0.5 }));
    signM.position.set(0, 1.72, WALL_Z + 0.012);
    S.add(signM);
    for (const x of [-0.7, 0.7]) box(0.03, 0.03, 0.02, std(0x888888, { metalness: 0.8 }), x, 1.98, WALL_Z + 0.02);
    // A hose bib with a coiled hose on the side wall, a broom leaning by it.
    const hose = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 10, 40), std(0x2f6b3a, { roughness: 0.5 }));
    hose.position.set(-2.97, 0.75, -0.5);
    hose.rotation.y = Math.PI / 2;
    S.add(hose);
    const hose2 = hose.clone();
    hose2.position.z = -0.47;
    hose2.position.y = 0.72;
    hose2.scale.setScalar(0.88);
    S.add(hose2);
    box(0.06, 0.06, 0.06, std(0xb08a3a, { metalness: 0.8, roughness: 0.3 }), -2.97, 1.0, -0.5);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.3, 8), std(0xc89c62));
    stick.position.set(-2.82, 0.66, 0.35);
    stick.rotation.z = -0.22;
    S.add(stick);
    box(0.32, 0.06, 0.08, std(0x2a2a2a), -2.68, 0.04, 0.35).rotation.z = -0.05;
    // A warm pool of light on the floor.
    const pool = new THREE.Mesh(new THREE.CircleGeometry(2.4, 40), new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0.07, depthWrite: false }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, 0.006, 0.3);
    S.add(pool);
  }

  // One 64-gallon cart: tapered body, a lip round the top, a lid hinged at
  // the back with the decal on it, a handle and two wheels.
  buildCart(S, c, k) {
    const g = new THREE.Group();
    g.position.set(CART_X[k], 0, CART_Z);
    S.add(g);
    const body = std(c.color, { roughness: 0.5 });
    const geo = new THREE.BoxGeometry(CART_W, CART_H, CART_D, 2, 4, 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = (pos.getY(i) + CART_H / 2) / CART_H;
      const s = 0.84 + 0.16 * t;
      pos.setX(i, pos.getX(i) * s);
      pos.setZ(i, pos.getZ(i) * s);
    }
    geo.computeVertexNormals();
    const shell = new THREE.Mesh(geo, body);
    shell.position.y = CART_H / 2 + 0.06;
    g.add(shell);
    // Its dark open mouth, seen when the lid is up.
    const mouth = new THREE.Mesh(new THREE.PlaneGeometry(CART_W - 0.06, CART_D - 0.06), new THREE.MeshBasicMaterial({ color: 0x0b0c0d }));
    mouth.rotation.x = -Math.PI / 2;
    mouth.position.y = CART_H + 0.065;
    g.add(mouth);
    const rimMat = std(c.color, { roughness: 0.45, emissive: LIME, emissiveIntensity: 0 });
    const top = CART_H + 0.06;
    for (const [w, d, x, z] of [[CART_W + 0.04, 0.04, 0, CART_D / 2], [CART_W + 0.04, 0.04, 0, -CART_D / 2], [0.04, CART_D, CART_W / 2, 0], [0.04, CART_D, -CART_W / 2, 0]]) {
      const lip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), rimMat);
      lip.position.set(x, top - 0.02, z);
      g.add(lip);
    }
    // The front: a moulded grip ledge and the stamped word.
    const ledge = new THREE.Mesh(new THREE.BoxGeometry(CART_W * 0.92, 0.05, 0.05), body);
    ledge.position.set(0, top - 0.12, CART_D / 2 + 0.005);
    g.add(ledge);
    const front = canvasTexture(256, 256, (cx, W, H) => {
      cx.fillStyle = "rgba(0,0,0,0)";
      cx.clearRect(0, 0, W, H);
      cx.fillStyle = c.ink;
      cx.font = "800 40px system-ui, sans-serif";
      cx.textAlign = "center";
      cx.fillText(c.word, W / 2, 70);
      c.icons.forEach((ic, j) => icon(cx, ic, W / 2 + (j - (c.icons.length - 1) / 2) * 62, 140, 1.4, c.ink));
      cx.font = "600 20px system-ui, sans-serif";
      cx.globalAlpha = 0.85;
      cx.fillText("SF", W / 2, 218);
    });
    const tilt = Math.atan((CART_D / 2) * 0.16 / CART_H);
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), new THREE.MeshStandardMaterial({ map: front, transparent: true, roughness: 0.6, depthWrite: false }));
    decal.position.set(0, 0.06 + CART_H * 0.56, CART_D / 2 * (0.84 + 0.16 * 0.56) + 0.004);
    decal.rotation.x = tilt;
    g.add(decal);
    // Wheels and axle at the back, the handle bar above them.
    const tyre = std(0x161616, { roughness: 0.85 });
    for (const sx of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 22), tyre);
      w.rotation.z = Math.PI / 2;
      w.position.set(sx * (CART_W / 2 - 0.02), 0.11, -CART_D / 2 + 0.06);
      g.add(w);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.065, 14), std(0x55585b, { metalness: 0.4 }));
      hub.rotation.z = Math.PI / 2;
      hub.position.copy(w.position);
      g.add(hub);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, CART_W * 0.9, 12), body);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, top - 0.06, -CART_D / 2 - 0.06);
    g.add(bar);
    // The lid, hinged along the back.
    const hinge = new THREE.Group();
    hinge.position.set(0, top + 0.005, -CART_D / 2 - 0.02);
    g.add(hinge);
    const lidMat = std(c.color, { roughness: 0.42, emissive: LIME, emissiveIntensity: 0 });
    const lid = new THREE.Mesh(new THREE.BoxGeometry(CART_W + 0.07, 0.035, CART_D + 0.06), lidMat);
    lid.position.set(0, 0.0175, (CART_D + 0.06) / 2);
    hinge.add(lid);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(CART_W + 0.07, 0.06, 0.025), lidMat);
    lip.position.set(0, -0.01, CART_D + 0.05);
    hinge.add(lip);
    // The decal on the lid: what goes in, readable from above.
    const top2 = canvasTexture(512, 512, (cx, W, H) => {
      cx.fillStyle = "#f4f2ea";
      roundRect(cx, 10, 10, W - 20, H - 20, 30);
      cx.fill();
      const col = `#${c.color.toString(16).padStart(6, "0")}`;
      cx.fillStyle = col;
      roundRect(cx, 10, 10, W - 20, 150, 30);
      cx.fill();
      cx.fillRect(10, 120, W - 20, 40);
      cx.fillStyle = "#fff";
      cx.font = "900 92px system-ui, -apple-system, sans-serif";
      cx.textAlign = "center";
      cx.fillText(c.word, W / 2, 118);
      c.icons.forEach((ic, j) => icon(cx, ic, W / 2 + (j - (c.icons.length - 1) / 2) * 130, 290, 3.0, col));
      cx.fillStyle = "#30363a";
      cx.font = "600 34px system-ui, sans-serif";
      cx.fillText(c.sub, W / 2, 440);
    });
    const sticker = new THREE.Mesh(new THREE.PlaneGeometry(CART_W * 0.92, CART_W * 0.92), new THREE.MeshStandardMaterial({ map: top2, roughness: 0.5 }));
    sticker.rotation.x = -Math.PI / 2;
    sticker.position.set(0, 0.036, (CART_D + 0.06) / 2 + 0.02);
    hinge.add(sticker);
    // A soft shadow under it.
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(CART_W * 1.25, CART_D * 1.3), new THREE.MeshBasicMaterial({ map: this.blobTex(), transparent: true, opacity: 0.55, depthWrite: false, color: 0x000000 }));
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.008;
    g.add(blob);
    const tick = textSprite("✓", { w: 128, h: 128, bg: "rgba(60,140,40,0.95)", font: 92, width: 0.36 });
    const cross = textSprite("✕", { w: 128, h: 128, bg: "rgba(200,40,40,0.95)", font: 84, width: 0.36 });
    for (const s of [tick, cross]) {
      s.position.set(CART_X[k], 1.55, CART_Z + 0.2);
      s.visible = false;
      S.add(s);
    }
    return { k, g, hinge, rimMat, lidMat, open: 0, want: 0, shut: 0, shake: 0, flash: 0, tick, cross, tickT: 9, crossT: 9, glow: 0 };
  }

  blobTex() {
    return (this.blob ??= canvasTexture(128, 128, (g, W) => {
      const grd = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
      grd.addColorStop(0, "rgba(255,255,255,1)");
      grd.addColorStop(0.55, "rgba(255,255,255,0.6)");
      grd.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grd;
      g.fillRect(0, 0, W, W);
    }));
  }

  // ---- the bags ----
  // A buildTrashBag in a given plastic: clear, tinted or opaque.
  plasticBag(color, opacity, variant) {
    const bag = buildTrashBag(color, variant);
    bag.traverse((o) => {
      if (!o.isMesh || !o.material.isMeshPhysicalMaterial) return;
      o.material = o.material.clone();
      o.material.color.set(color);
      if (opacity < 1) {
        o.material.transparent = true;
        o.material.opacity = opacity;
        o.material.depthWrite = false;
        o.material.roughness = 0.2;
        o.renderOrder = 2;
      }
    });
    bag.position.y = 0.27;
    bag.scale.setScalar(0.95);
    return bag;
  }

  // Things inside a see-through bag, packed in its belly (bag coordinates,
  // the floor at 0).
  fill(g, r, count, one) {
    for (let i = 0; i < count; i++) {
      const y = 0.05 + r() * 0.26;
      const room = y < 0.22 ? 0.2 : 0.2 - (y - 0.22) * 1.4;
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * room;
      const m = one(i);
      m.position.set(Math.cos(a) * d, y, Math.sin(a) * d);
      m.rotation.set(r() * 6, r() * 6, r() * 6);
      g.add(m);
    }
  }

  food(r) {
    const kinds = [
      () => new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), std(0xf08a1c, { roughness: 0.6 })), // orange
      () => new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), std(0xc8281e, { roughness: 0.4 })), // tomato
      () => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), std(0x6fae3a, { roughness: 0.8 })); // lettuce
        m.scale.set(1, 0.35, 0.8);
        return m;
      },
      () => new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 8, 16, Math.PI), std(0xe8c63a, { roughness: 0.7 })), // banana peel
      () => new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.06), std(0xc79a5c, { roughness: 0.9 })), // bread crust
      () => {
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.04, 0), std(0x3a2618, { roughness: 1 })); // coffee grounds
        m.scale.set(1.4, 0.6, 1.2);
        return m;
      },
      () => new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8, 0, Math.PI), std(0xf2ead8, { roughness: 0.5, side: THREE.DoubleSide })), // eggshell
      () => new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.07, 10), std(0xe6d6a0, { roughness: 0.8 })), // apple core
    ];
    return () => kinds[Math.floor(r() * kinds.length)]();
  }

  makeBag(make, r, i) {
    const v = i + Math.floor(r() * 6);
    if (make === "cans" || make === "plasticfood" || make === "compost" || make === "paper" || make === "bags") {
      const look = {
        cans: [0xf2f5f7, 0.28],
        plasticfood: [0xf1f0ea, 0.42],
        compost: [0x9fd36a, 0.5],
        paper: [0x5a9be8, 0.42],
        bags: [0xf2f5f7, 0.3],
      }[make];
      const g = new THREE.Group();
      const stuff = new THREE.Group();
      g.add(stuff);
      if (make === "cans") {
        const can = new THREE.CylinderGeometry(0.033, 0.033, 0.12, 16);
        const bottle = new THREE.CylinderGeometry(0.036, 0.036, 0.15, 14);
        const neck = new THREE.CylinderGeometry(0.012, 0.03, 0.06, 12);
        const cols = [0xc9ced2, 0xd0262b, 0x2f5fb4, 0xe0e3e6, 0xf2c230];
        this.fill(stuff, r, 16, (k) => {
          if (k % 3 === 2) {
            const glass = std([0x2f6b2a, 0x7a4a14, 0xd8eef0][k % 3 === 2 ? Math.floor(r() * 3) : 0], { roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.85 });
            const b = new THREE.Mesh(bottle, glass);
            const n = new THREE.Mesh(neck, glass);
            n.position.y = 0.105;
            b.add(n);
            return b;
          }
          return new THREE.Mesh(can, std(cols[Math.floor(r() * cols.length)], { metalness: 0.75, roughness: 0.3 }));
        });
      } else if (make === "plasticfood" || make === "compost") {
        this.fill(stuff, r, 18, this.food(r));
      } else if (make === "paper") {
        const cols = [0xf6f6f2, 0xd9d5c8, 0xe9d9b8, 0xf6f6f2, 0xc9dff0];
        this.fill(stuff, r, 14, (k) => {
          if (k % 3 === 0) return new THREE.Mesh(new THREE.IcosahedronGeometry(0.045, 0), std(0xf3f3ee, { roughness: 0.9, flatShading: true }));
          return new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.004, 0.21), std(cols[k % cols.length], { roughness: 0.85 }));
        });
      } else {
        const cols = [0xf6f6f4, 0xa9c8ec, 0xf2dd5a, 0xf6f6f4, 0xe9a3b8, 0xbde0b0];
        this.fill(stuff, r, 13, (k) => {
          const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 1), std(cols[k % cols.length], { roughness: 0.35, flatShading: true }));
          m.scale.set(1, 0.7 + r() * 0.4, 0.8);
          return m;
        });
      }
      g.add(this.plasticBag(look[0], look[1], v));
      if (make === "compost") g.add(this.bagPrint("COMPOSTABLE", "#2c6b1f"));
      if (make === "plasticfood") g.add(this.bagPrint("PLASTIC", "#b3261e"));
      return g;
    }
    if (make === "black") return this.plasticBag(0x1d1e20, 1, v);
    if (make === "yard") return this.yardBag(r);
    return this.cardboard(r);
  }

  // A printed word on the side of a bag, facing the camera.
  bagPrint(word, ink) {
    const tex = canvasTexture(256, 64, (g, W, H) => {
      g.fillStyle = ink;
      g.font = "800 40px system-ui, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(word, W / 2, H / 2 + 2);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.085), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.9 }));
    m.position.set(0, 0.2, 0.33);
    m.rotation.x = -0.25;
    m.renderOrder = 3;
    return m;
  }

  // A kraft-paper yard waste sack, its top cuffed over, full of leaves.
  yardBag(r) {
    const g = new THREE.Group();
    const W = 0.42;
    const D = 0.3;
    const H = 0.6;
    const kraft = canvasTexture(256, 384, (c, w, h) => {
      c.fillStyle = "#b98d58";
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 2500; i++) {
        c.fillStyle = `rgba(${r() < 0.5 ? "90,60,30" : "230,200,150"},${0.05 + r() * 0.1})`;
        c.fillRect(r() * w, r() * h, 1 + r() * 4, 1);
      }
      c.strokeStyle = "rgba(80,55,30,0.25)";
      c.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        c.beginPath();
        const x = r() * w;
        c.moveTo(x, 0);
        c.lineTo(x + (r() - 0.5) * 30, h);
        c.stroke();
      }
      c.fillStyle = "#2f6b2a";
      c.font = "800 34px system-ui, sans-serif";
      c.textAlign = "center";
      c.fillText("YARD", w / 2, 170);
      c.fillText("WASTE", w / 2, 210);
      icon(c, "leaf", w / 2, 270, 1.6, "#2f6b2a");
      c.font = "600 18px system-ui, sans-serif";
      c.fillText("100% compostable paper", w / 2, 330);
    });
    const paper = new THREE.MeshStandardMaterial({ map: kraft, roughness: 0.95, side: THREE.DoubleSide });
    const geo = new THREE.BoxGeometry(W, H, D, 3, 6, 3);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const bulge = 1 + 0.08 * Math.cos((y / H) * Math.PI) + (r() - 0.5) * 0.03;
      pos.setX(i, pos.getX(i) * bulge);
      pos.setZ(i, pos.getZ(i) * bulge);
    }
    geo.computeVertexNormals();
    const none = new THREE.MeshBasicMaterial({ visible: false });
    const sack = new THREE.Mesh(geo, [paper, paper, none, paper, paper, paper]);
    sack.position.y = H / 2;
    g.add(sack);
    // The cuff folded down round the top.
    const cuffMat = std(0xa97f4c, { roughness: 0.95 });
    for (const [w, d, x, z] of [[W + 0.03, 0.02, 0, D / 2 + 0.01], [W + 0.03, 0.02, 0, -D / 2 - 0.01], [0.02, D + 0.03, W / 2 + 0.01, 0], [0.02, D + 0.03, -W / 2 - 0.01, 0]]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, d), cuffMat);
      c.position.set(x, H - 0.03, z);
      g.add(c);
    }
    // Leaves heaped in the top and spilling over the cuff.
    const leaf = new THREE.Shape();
    leaf.moveTo(0, -0.05);
    leaf.quadraticCurveTo(0.035, 0, 0, 0.05);
    leaf.quadraticCurveTo(-0.035, 0, 0, -0.05);
    const leafGeo = new THREE.ShapeGeometry(leaf, 6);
    const cols = [0xc9561e, 0xe0a030, 0x9a3a1a, 0x8a7a2a, 0xd88a2a, 0x6e8a2a, 0xb0401a];
    for (let i = 0; i < 70; i++) {
      const m = new THREE.Mesh(leafGeo, std(cols[Math.floor(r() * cols.length)], { roughness: 0.8, side: THREE.DoubleSide }));
      const spill = i > 58;
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r());
      m.position.set(Math.cos(a) * d * (spill ? W * 0.7 : W * 0.48), spill ? H - 0.02 - r() * 0.25 : H - 0.06 + (1 - d) * 0.1 + r() * 0.05, Math.sin(a) * d * (spill ? D * 0.75 : D * 0.48));
      m.rotation.set(-Math.PI / 2 + (r() - 0.5) * 1.6, r() * 6, (r() - 0.5) * 1.2);
      m.scale.setScalar(0.8 + r() * 0.7);
      g.add(m);
    }
    for (let i = 0; i < 5; i++) {
      const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.22, 5), std(0x4a3420));
      twig.position.set((r() - 0.5) * W * 0.6, H + 0.04, (r() - 0.5) * D * 0.6);
      twig.rotation.set((r() - 0.5) * 1.2, 0, (r() - 0.5) * 1.2);
      g.add(twig);
    }
    return g;
  }

  // Flattened boxes stacked and tied with twine.
  cardboard(r) {
    const g = new THREE.Group();
    const side = canvasTexture(64, 16, (c, w, h) => {
      c.fillStyle = "#a9804e";
      c.fillRect(0, 0, w, h);
      c.fillStyle = "#c8a070";
      for (let x = 0; x < w; x += 4) c.fillRect(x, 4, 2, h - 8);
    }, 6, 1);
    const sideMat = std(0xffffff, { map: side, roughness: 0.95 });
    for (let k = 0; k < 5; k++) {
      const W = 0.62 - r() * 0.12;
      const D = 0.46 - r() * 0.1;
      const print = k % 2 ? "THIS SIDE UP" : "FRAGILE";
      const face = canvasTexture(256, 192, (c, w, h) => {
        c.fillStyle = ["#c49a63", "#b88d58", "#cfa874"][k % 3];
        c.fillRect(0, 0, w, h);
        for (let i = 0; i < 800; i++) {
          c.fillStyle = `rgba(90,60,30,${r() * 0.08})`;
          c.fillRect(r() * w, r() * h, 2 + r() * 6, 1);
        }
        c.strokeStyle = "rgba(90,60,30,0.35)";
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(w * 0.33, 0);
        c.lineTo(w * 0.33, h);
        c.moveTo(w * 0.66, 0);
        c.lineTo(w * 0.66, h);
        c.stroke();
        c.fillStyle = "rgba(170,190,215,0.55)";
        c.fillRect(0, h * 0.44, w, h * 0.12);
        c.fillStyle = "rgba(40,30,20,0.7)";
        c.font = "700 20px system-ui, sans-serif";
        c.fillText(print, 20 + r() * 40, 40 + r() * 20);
        icon(c, "box", w * 0.8, h * 0.78, 1, "rgba(40,30,20,0.6)");
      });
      const top = std(0xffffff, { map: face, roughness: 0.9 });
      const b = new THREE.Mesh(new THREE.BoxGeometry(W, 0.03, D), [sideMat, sideMat, top, top, sideMat, sideMat]);
      b.position.set((r() - 0.5) * 0.06, 0.016 + k * 0.032, (r() - 0.5) * 0.05);
      b.rotation.y = (r() - 0.5) * 0.2;
      g.add(b);
    }
    const twine = std(0xe6d6a8, { roughness: 0.9 });
    for (const [w, d, x, z] of [[0.012, 0.5, 0.12, 0], [0.012, 0.5, -0.14, 0], [0.64, 0.012, 0, 0.04]]) {
      // A thin strap over the top of the stack.
      const strap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.004, 0.006, d + 0.004), twine);
      strap.position.set(x, 0.165, z);
      g.add(strap);
    }
    return g;
  }

  // ---- placing and moving ----
  // How high a bag is lifted for where it is: up over the carts' rims as it
  // nears them (the big screen's view of a flick, from the aim alone).
  lift(z) {
    return smooth(clamp01((SPOT.z - 0.15 - z) / (SPOT.z - 0.15 - (CART_Z + 0.5)))) * 1.25;
  }

  slot(rank) {
    if (rank === 0) return SPOT.clone();
    return new THREE.Vector3(0.95 + (rank - 1) * 0.72, 0, 1.75 + (rank - 1) * 0.1);
  }

  // Which cart a push from the spot toward (dx, dz) on the floor means.
  cartFor(dx, dz) {
    if (dz > -0.12) return null;
    const ang = Math.atan2(dx, -dz);
    let best = null;
    let bd = 0.9;
    CART_X.forEach((x, k) => {
      const a = Math.atan2(x - SPOT.x, -(CART_Z + 0.3 - SPOT.z));
      const d = Math.abs(a - ang);
      if (d < bd) (bd = d), (best = k);
    });
    return best;
  }

  launch(b, k) {
    const right = k === b.kind.cart;
    b.mode = "fly";
    b.fly = { k, right, t: 0, from: b.g.position.clone(), dur: 0.42 };
    b.squash = 0;
    if (right) this.carts[k].want = 1;
  }

  frame(camera, aspect) {
    const tall = aspect < 0.9;
    camera.fov = tall ? 50 : 42;
    camera.updateProjectionMatrix();
    const dir = (tall ? new THREE.Vector3(0, 0.66, 0.75) : new THREE.Vector3(0, 0.55, 0.84)).normalize();
    const target = tall ? new THREE.Vector3(0, 0.5, 0.3) : new THREE.Vector3(0, 0.75, 0.35);
    const pts = [];
    for (const x of [-1, 1]) {
      pts.push(new THREE.Vector3(x * 1.42, 0, WALL_Z + 0.2), new THREE.Vector3(x * 1.42, CART_H + 0.1, WALL_Z + 0.2), new THREE.Vector3(x * 0.75, 0, SPOT.z + 0.45), new THREE.Vector3(x * 0.7, 1.1, SPOT.z));
      if (!tall) pts.push(new THREE.Vector3(x * 1.9, 2.1, WALL_Z), new THREE.Vector3(x * 1.9, 0, SPOT.z + 0.6));
    }
    const fits = (d) => {
      camera.position.copy(target).addScaledVector(dir, d);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      return pts.every((p) => {
        const v = p.clone().project(camera);
        return Math.abs(v.x) < 0.96 && Math.abs(v.y) < 0.92;
      });
    };
    let lo = 1;
    let hi = 40;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    fits(hi);
  }

  update(dt, view) {
    this.t = view.t;
    const play = this.cut.play;
    const intro = JOBS.bluebag.intro;
    // A bag whose bit has come goes into its own cart, from wherever it is.
    for (const b of this.bags) {
      const got = (view.got >> b.i) & 1;
      if (got && (b.mode === "queue" || b.mode === "bounce" || (b.mode === "fly" && !b.fly.right))) {
        if (this.hold?.b === b) this.hold = null;
        this.launch(b, b.kind.cart);
      }
    }
    const waiting = this.bags.filter((b) => !((view.got >> b.i) & 1) && b.mode !== "in" && b.mode !== "drop");
    const cur = waiting[0] ?? null;
    this.cur = cur;
    const aim = !play && view.aim && cur && view.aim[2] === cur.i && view.end === null ? view.aim : null;
    let targetCart = null;
    waiting.forEach((b, rank) => {
      if (b.mode === "queue") {
        let want = this.slot(rank);
        let y = 0;
        if (b === cur && this.hold?.b === b) {
          want = this.hold.at.clone();
          y = this.lift(want.z);
        } else if (b === cur && aim) {
          want = new THREE.Vector3(aim[0], 0, aim[1]);
          y = this.lift(aim[1]);
        }
        // Bags waiting their turn come in only once the intro has begun.
        const k = 1 - Math.exp(-dt * (b === cur && (this.hold?.b === b || aim) ? 18 : rank === 0 ? 9 : 5));
        b.g.position.x += (want.x - b.g.position.x) * k;
        b.g.position.z += (want.z - b.g.position.z) * k;
        b.g.position.y += (y - b.g.position.y) * k;
        if (b === cur && (this.hold?.b === b || aim)) targetCart = this.cartFor(b.g.position.x - SPOT.x, b.g.position.z - SPOT.z);
      }
    });
    if (aim && !this.cut.play && targetCart !== null) this.lastCart = targetCart;
    // Flights: up in an arc and down into the cart, or off its shut lid.
    for (const b of this.bags) {
      if (b.mode === "fly") {
        const f = b.fly;
        f.t += dt / f.dur;
        const k = clamp01(f.t);
        const cx = CART_X[f.k];
        const to = new THREE.Vector3(cx, CART_H + (f.right ? 0.35 : 0.22), CART_Z + (f.right ? 0 : 0.28));
        const e = smooth(k);
        b.g.position.set(f.from.x + (to.x - f.from.x) * e, f.from.y + (to.y - f.from.y) * k + Math.sin(k * Math.PI) * 0.55, f.from.z + (to.z - f.from.z) * e);
        b.inner.rotation.x = -k * 0.6;
        if (f.right && k > 0.3) this.carts[f.k].want = 1;
        if (k >= 1) {
          if (f.right) {
            b.mode = "drop";
            b.fly.t = 0;
            this.spark(f.k);
          } else {
            b.mode = "bounce";
            b.fly = { t: 0, from: b.g.position.clone(), k: f.k };
            const c = this.carts[f.k];
            c.shake = 1;
            if (play) {
              c.flash = 1;
              c.crossT = 0;
              this.cut.miss();
            }
          }
        }
        if (play && !f.right) this.cut.aim({ x: b.g.position.x, z: b.g.position.z }, b.i);
      } else if (b.mode === "drop") {
        b.fly.t += dt / 0.22;
        const k = clamp01(b.fly.t);
        b.g.position.y = CART_H + 0.35 - k * 0.7;
        b.g.scale.setScalar(1 - k * 0.3);
        if (k >= 1) {
          b.mode = "in";
          b.g.visible = false;
          this.carts[b.fly.k].want = 0;
          this.carts[b.fly.k].shut = 0.25;
        }
      } else if (b.mode === "bounce") {
        // Knocked back off the lid to the spot, with a bump.
        b.fly.t += dt / 0.5;
        const k = clamp01(b.fly.t);
        const e = smooth(k);
        b.g.position.set(b.fly.from.x + (SPOT.x - b.fly.from.x) * e, b.fly.from.y * (1 - k) + Math.abs(Math.sin(k * Math.PI * 1.6)) * 0.3 * (1 - k), b.fly.from.z + (SPOT.z - b.fly.from.z) * e);
        b.inner.rotation.x = -0.6 * (1 - k);
        b.inner.rotation.z = Math.sin(k * 18) * 0.25 * (1 - k);
        if (play) this.cut.aim({ x: b.g.position.x, z: b.g.position.z }, b.i);
        if (k >= 1) {
          b.mode = "queue";
          b.inner.rotation.z = 0;
          if (play) this.cut.aim(null);
        }
      }
      // Its shadow on the floor, fainter the higher it is.
      const sh = b.shadow;
      sh.visible = b.g.visible && b.g.position.x < 3.3;
      sh.position.set(b.g.position.x, 0.01, b.g.position.z);
      const hgt = b.g.position.y;
      sh.material.opacity = 0.38 * Math.max(0, 1 - hgt / 1.3);
      sh.scale.setScalar(1 + hgt * 0.3);
      if (b.g.position.y > CART_H && Math.abs(b.g.position.z - CART_Z) < 0.4) sh.visible = false;
      // Glow while held or flicked.
      const hot = this.hold?.b === b || (aim && b === cur) ? 1 : 0;
      b.glow += (hot - b.glow) * Math.min(1, dt * 12);
      for (const m of b.mats) m.emissive.setRGB(0.22 * b.glow, 0.32 * b.glow, 0.02 * b.glow);
      // The caption over the bag to sort.
      const show = b === cur && b.mode === "queue" && view.end === null && b.g.position.distanceTo(SPOT) < 0.9 && view.t > intro * 0.5;
      b.caption.visible = show;
      if (show) b.caption.position.set(b.g.position.x, b.g.position.y + 0.95, b.g.position.z);
    }
    // The ring under the bag being sorted, and the arrows showing the way.
    this.ring.visible = !!cur && cur.mode === "queue" && view.end === null && cur.g.position.distanceTo(SPOT) < 1.6;
    if (this.ring.visible) {
      this.ring.position.x = cur.g.position.x;
      this.ring.position.z = cur.g.position.z;
      this.ring.scale.setScalar(1 + Math.sin(view.t * 8) * 0.06);
    }
    const busy = !!this.hold || !!aim;
    this.arrows.forEach((a, k) => {
      const lit = targetCart === k;
      a.visible = !!cur && view.end === null;
      a.material.opacity = lit ? 0.85 : busy ? 0.18 : 0.28 + 0.14 * Math.sin(view.t * 5 - k * 0.4);
    });
    // Carts: the targeted one's rim glows, lids pop open and fall shut.
    for (const c of this.carts) {
      const glow = targetCart === c.k ? 1 : 0;
      c.glow += (glow - c.glow) * Math.min(1, dt * 14);
      c.flash = Math.max(0, c.flash - dt * 2.2);
      c.rimMat.emissive.setRGB(0.84 * c.glow + c.flash, 1 * c.glow, 0.23 * c.glow);
      c.rimMat.emissiveIntensity = 0.7;
      c.lidMat.emissive.setRGB(0.3 * c.glow + 0.6 * c.flash, 0.36 * c.glow, 0.08 * c.glow);
      c.lidMat.emissiveIntensity = 1;
      if (c.shut > 0) {
        c.shut -= dt;
        if (c.shut <= 0) c.want = 0;
      }
      const goal = c.want ? -1.95 : 0;
      c.open += (goal - c.open) * Math.min(1, dt * (c.want ? 16 : 9));
      c.shake = Math.max(0, c.shake - dt * 3);
      c.hinge.rotation.x = c.open - Math.sin(c.shake * 20) * 0.12 * c.shake;
      c.g.position.x = CART_X[c.k] + Math.sin(c.shake * 30) * 0.03 * c.shake;
      c.tickT += dt;
      c.crossT += dt;
      for (const [s, tt] of [[c.tick, c.tickT], [c.cross, c.crossT]]) {
        s.visible = tt < 0.7;
        if (s.visible) {
          s.position.y = 1.5 + tt * 0.4;
          s.material.opacity = 1 - smooth(clamp01((tt - 0.4) / 0.3));
        }
      }
    }
    for (const s of this.sparks) {
      s.t += dt;
      const k = s.t / 0.5;
      s.mesh.scale.setScalar(0.5 + k * 1.6);
      s.mesh.material.opacity = Math.max(0, 0.9 * (1 - k));
      s.mesh.visible = k < 1;
    }
  }

  spark(k) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.42, 40), new THREE.MeshBasicMaterial({ color: LIME, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(CART_X[k], CART_H + 0.12, CART_Z);
    this.scene.add(mesh);
    this.sparks.push({ mesh, t: 0 });
    this.carts[k].tickT = 0;
  }

  // On the big screen a miss knocks the bag off whichever cart it was aimed
  // at (the phone has already shown its own).
  onMiss() {
    if (this.cut.play || this.lastCart === null) return;
    const c = this.carts[this.lastCart];
    c.flash = 1;
    c.shake = 1;
    c.crossT = 0;
  }

  // Press anywhere, drag toward a cart and let go: the bag goes where the
  // push points. A short push or one back toward the camera puts it down.
  touch(p, px, down) {
    const cur = this.cur;
    if (this.t < JOBS.bluebag.intro || !cur || cur.mode !== "queue") {
      if (!down) this.hold = null;
      return;
    }
    this.ray.setFromCamera(new THREE.Vector2(p.x, p.y), this.cut.camera);
    const at = this.ray.ray.intersectPlane(this.floor, new THREE.Vector3());
    if (!at) return;
    if (down && (!this.hold || this.hold.b !== cur)) {
      this.hold = { b: cur, start: at.clone(), sx: p.px, sy: p.py, at: SPOT.clone() };
      return;
    }
    if (!this.hold) return;
    const h = this.hold;
    // Clamped to the floor in front of the carts, so it can't go through them.
    const dx = at.x - h.start.x;
    const dz = (at.z - h.start.z) * 1.15;
    h.at.set(clamp(SPOT.x + dx, -1.4, 1.4), 0, clamp(SPOT.z + dz, CART_Z + 0.55, SPOT.z + 0.5));
    this.cut.aim({ x: h.at.x, z: h.at.z }, cur.i);
    if (down) return;
    this.hold = null;
    const moved = Math.hypot(p.px - h.sx, p.py - h.sy);
    const k = moved > 24 ? this.cartFor(h.at.x - SPOT.x, h.at.z - SPOT.z) : null;
    if (k === null) {
      this.cut.aim(null);
      return;
    }
    this.launch(cur, k);
    if (k === cur.kind.cart) {
      this.cut.clear(cur.i);
      this.cut.aim(null);
    }
  }
}
