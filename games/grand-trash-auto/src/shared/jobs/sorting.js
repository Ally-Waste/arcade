// Waste sorting: a steel work table in a building's trash room with a mix of
// what residents throw out on it, and three bins in front: Trash (black),
// Recycling (blue) and Organics (green), the streams Ally's apps use. The
// loader drags each thing off the table and drops it on its bin. The right
// bin takes it (cut.clear); the wrong one bounces it back to the table with a
// red flash (cut.miss).
//
// The big screen follows the drag through the aim: while a thing is held the
// phone sends cut.aim(point, i), so view.aim is [x, z, i]: where the held
// thing is over the floor, and in the third ("turn") slot WHICH thing it is
// (its index, a whole number, not an angle). A null aim means nothing is held.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { JOBS } from "../../game/content.js";
import { prop } from "../props.js";

const TOP = 0.9; // the table top
const LIFT = 1.12; // how high a held thing rides
const TABLE = { w: 1.6, d: 0.74, z: -0.5 };
const BIN = { w: 0.5, d: 0.42, h: 0.68, z: 0.36 };
const BIN_X = [-0.6, 0, 0.6];
// The three streams, left to right.
const BINS = [
  { name: "TRASH", color: 0x1e1f22, rim: 0x2b2c30, glow: 0x9aa0a8, icon: "trash" },
  { name: "RECYCLING", color: 0x1c5fb8, rim: 0x2369c7, glow: 0x5ab0ff, icon: "recycle" },
  { name: "ORGANICS", color: 0x2f7d32, rim: 0x3a8f3c, glow: 0x8fe36a, icon: "leaf" },
];
const T = 0;
const R = 1;
const O = 2;
// What turns up on the table, and which bin it goes in.
const STUFF = [
  { k: "box", bin: R },
  { k: "bottle", bin: R },
  { k: "can", bin: R },
  { k: "jar", bin: R },
  { k: "news", bin: R },
  { k: "banana", bin: O },
  { k: "apple", bin: O },
  { k: "coffee", bin: O },
  { k: "pizza", bin: T }, // greasy: it can't be recycled
  { k: "chips", bin: T },
  { k: "cup", bin: T },
  { k: "film", bin: T },
];
const SLOT_X = [-0.57, -0.19, 0.19, 0.57];
const SLOT_Z = [-0.7, -0.31];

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
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });

// The bin icons, drawn in white at (x, y), size s.
function drawIcon(g, icon, x, y, s, color = "#fff") {
  g.save();
  g.translate(x, y);
  g.scale(s / 100, s / 100);
  g.fillStyle = g.strokeStyle = color;
  g.lineJoin = g.lineCap = "round";
  if (icon === "trash") {
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(-30, -24);
    g.lineTo(-24, 44);
    g.lineTo(24, 44);
    g.lineTo(30, -24);
    g.closePath();
    g.stroke();
    g.fillRect(-40, -38, 80, 9);
    g.fillRect(-12, -48, 24, 8);
    for (const sx of [-12, 0, 12]) g.fillRect(sx - 3, -12, 6, 44);
  } else if (icon === "recycle") {
    // Three chasing arrows round a circle.
    g.lineWidth = 12;
    for (let k = 0; k < 3; k++) {
      const a0 = (k * 2 * Math.PI) / 3 - Math.PI / 2 + 0.25;
      const a1 = a0 + 1.55;
      g.beginPath();
      g.arc(0, 0, 36, a0, a1);
      g.stroke();
      const ex = Math.cos(a1) * 36;
      const ey = Math.sin(a1) * 36;
      const tx = -Math.sin(a1);
      const ty = Math.cos(a1);
      const nx = Math.cos(a1);
      const ny = Math.sin(a1);
      g.beginPath();
      g.moveTo(ex + tx * 18, ey + ty * 18);
      g.lineTo(ex + nx * 16, ey + ny * 16);
      g.lineTo(ex - nx * 16, ey - ny * 16);
      g.closePath();
      g.fill();
    }
  } else {
    // A leaf.
    g.beginPath();
    g.moveTo(-36, 40);
    g.bezierCurveTo(-46, -10, -10, -46, 42, -44);
    g.bezierCurveTo(44, 10, 10, 44, -36, 40);
    g.fill();
    g.globalCompositeOperation = "destination-out";
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(-30, 34);
    g.quadraticCurveTo(0, 0, 34, -36);
    g.stroke();
    g.globalCompositeOperation = "source-over";
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(-36, 40);
    g.lineTo(-46, 50);
    g.stroke();
  }
  g.restore();
}

export class Sorting {
  build(cut, seed) {
    this.cut = cut;
    const S = (this.scene = cut.scene);
    S.background = new THREE.Color(0x1b1d20);
    const r = rng(seed);
    this.shade = canvasTexture(128, 128, (g, W) => {
      const grad = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
      grad.addColorStop(0, "rgba(0,0,0,0.55)");
      grad.addColorStop(0.6, "rgba(0,0,0,0.25)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, W, W);
    });
    this.buildRoom(S, r);
    this.buildTable(S, r);
    this.bins = BINS.map((b, k) => this.buildBin(S, b, k));
    // The mix: three recycling, two organics and three trash, in random spots.
    const n = JOBS.cardboard.n;
    const of = (bin, k) => shuffle(STUFF.filter((s) => s.bin === bin), r).slice(0, k);
    const mix = shuffle([...of(R, 3), ...of(O, 2), ...of(T, n - 5)], r);
    this.items = mix.map((s, i) => {
      const g = new THREE.Group();
      const made = this.make(s.k, rng(seed * 31 + i * 7 + 1));
      made.g.scale.multiplyScalar(1.2);
      made.r *= 1.2;
      g.add(made.g);
      const home = new THREE.Vector3(SLOT_X[i % 4] + (r() - 0.5) * 0.05, TOP, SLOT_Z[Math.floor(i / 4) % 2] + (r() - 0.5) * 0.04);
      const yaw = (r() - 0.5) * 1.1;
      g.position.copy(home);
      g.rotation.y = yaw;
      S.add(g);
      const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.shade, transparent: true, depthWrite: false }));
      blob.rotation.x = -Math.PI / 2;
      blob.scale.setScalar(made.r * 2.6);
      blob.position.set(home.x, TOP + 0.003, home.z);
      S.add(blob);
      const mats = [];
      const grab = () => g.traverse((o) => o.isMesh && !mats.includes(o.material) && mats.push(o.material));
      grab();
      made.ready?.then(grab);
      return { i, g, bin: s.bin, k: s.k, home, yaw, r: made.r, blob, mats, state: "rest", t: 0, from: new THREE.Vector3(), target: home.clone(), red: 0, glow: 0 };
    });
    // Where the loader's finger is, on the big screen: a ring under what they hold.
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.11, 0.15, 40), new THREE.MeshBasicMaterial({ color: 0xd7ff3a, transparent: true, opacity: 0.85, depthTest: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.renderOrder = 5;
    this.ring.visible = false;
    S.add(this.ring);
    this.sparks = [];
    this.held = null;
    this.hover = null;
    this.lastAim = null;
    this.flashAt = -9;
    this.ray = new THREE.Raycaster();
    this.lift = new THREE.Plane(new THREE.Vector3(0, 1, 0), -LIFT);
  }

  // A trash room: sealed concrete floor, painted block walls, a fluorescent
  // light, a pipe run and a "sort it right" sign.
  buildRoom(S, r) {
    const box = (w, h, d, m, x, y, z) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      S.add(b);
      return b;
    };
    S.add(new THREE.HemisphereLight(0xf4f7ff, 0x4a4640, 0.75));
    const key = new THREE.DirectionalLight(0xfff6e6, 1.5);
    key.position.set(-1.5, 5, 3);
    S.add(key);
    const tube = new THREE.PointLight(0xeef6ff, 6, 7, 1.5);
    tube.position.set(0, 2.5, -0.2);
    S.add(tube);
    const concrete = canvasTexture(512, 512, (g, W, H) => {
      g.fillStyle = "#8d8a84";
      g.fillRect(0, 0, W, H);
      for (let k = 0; k < 2600; k++) {
        const v = 110 + r() * 50;
        g.fillStyle = `rgba(${v},${v - 2},${v - 6},${0.25 + r() * 0.3})`;
        g.fillRect(r() * W, r() * H, 1 + r() * 3, 1 + r() * 3);
      }
      for (let k = 0; k < 14; k++) {
        const grad = g.createRadialGradient(0, 0, 0, 0, 0, 60 + r() * 80);
        grad.addColorStop(0, `rgba(60,55,50,${0.08 + r() * 0.1})`);
        grad.addColorStop(1, "rgba(60,55,50,0)");
        g.save();
        g.translate(r() * W, r() * H);
        g.fillStyle = grad;
        g.fillRect(-150, -150, 300, 300);
        g.restore();
      }
      g.strokeStyle = "rgba(40,38,35,0.55)";
      g.lineWidth = 2;
      g.strokeRect(0, 0, W, H);
    }, 3, 3);
    box(7, 0.04, 6, mat(0xffffff, { map: concrete, roughness: 0.42 }), 0, -0.02, 0.6);
    // A yellow safety line on the floor round the bins.
    const yellow = mat(0xe8b82a, { roughness: 0.6 });
    box(2.2, 0.005, 0.06, yellow, 0, 0.003, 0.95);
    for (const sx of [-1, 1]) box(0.06, 0.005, 1.0, yellow, sx * 1.1, 0.003, 0.47);
    const blocks = canvasTexture(512, 512, (g, W, H) => {
      g.fillStyle = "#c9c6bd";
      g.fillRect(0, 0, W, H);
      const rows = 8;
      const bh = H / rows;
      for (let y = 0; y < rows; y++) {
        const off = y % 2 ? W / 4 : 0;
        for (let x = -W / 4 + off; x < W; x += W / 2) {
          const v = 196 + r() * 16;
          g.fillStyle = `rgb(${v},${v - 3},${v - 10})`;
          g.fillRect(x + 3, y * bh + 3, W / 2 - 6, bh - 6);
          for (let k = 0; k < 40; k++) {
            g.fillStyle = `rgba(120,115,105,${r() * 0.25})`;
            g.fillRect(x + 3 + r() * (W / 2 - 8), y * bh + 3 + r() * (bh - 8), 2, 2);
          }
        }
      }
    }, 4, 2);
    const wallMat = mat(0xffffff, { map: blocks, roughness: 0.85 });
    box(7, 3, 0.12, wallMat, 0, 1.5, -1.0);
    for (const sx of [-1, 1]) box(0.12, 3, 4, wallMat, sx * 3.0, 1.5, 0.9);
    // A grey painted band low on the wall, like a kick zone.
    box(7, 0.5, 0.01, mat(0x6d7178, { roughness: 0.7 }), 0, 0.25, -0.935);
    // The sign: what goes where.
    const sign = canvasTexture(768, 384, (g, W, H) => {
      g.fillStyle = "#f7f5ef";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#1d2b1a";
      g.font = "bold 60px system-ui, sans-serif";
      g.textAlign = "center";
      g.fillText("SORT IT RIGHT", W / 2, 72);
      const cols = ["#1e1f22", "#1c5fb8", "#2f7d32"];
      BINS.forEach((b, k) => {
        const x = 24 + k * 248;
        g.fillStyle = cols[k];
        g.fillRect(x, 100, 224, 260);
        drawIcon(g, b.icon, x + 112, 190, 110);
        g.fillStyle = "#fff";
        g.font = "bold 34px system-ui, sans-serif";
        g.fillText(b.name, x + 112, 320);
      });
      g.strokeStyle = "#7eb141";
      g.lineWidth = 10;
      g.strokeRect(5, 5, W - 10, H - 10);
    });
    box(1.1, 0.55, 0.02, mat(0xffffff, { map: sign, roughness: 0.5 }), 0, 1.72, -0.93);
    // The fluorescent fixture and a pipe run along the top of the wall.
    box(1.3, 0.06, 0.18, mat(0xd8d8d4, { roughness: 0.4 }), 0, 2.55, -0.55);
    box(1.2, 0.03, 0.1, mat(0xffffff, { emissive: 0xeef6ff, emissiveIntensity: 1.6 }), 0, 2.51, -0.55);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 7, 16), mat(0x9a9fa6, { metalness: 0.6, roughness: 0.35 }));
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(0, 2.25, -0.88);
    S.add(pipe);
    // A floor drain.
    const drain = new THREE.Mesh(new THREE.CircleGeometry(0.09, 24), mat(0x55575a, { metalness: 0.6, roughness: 0.4 }));
    drain.rotation.x = -Math.PI / 2;
    drain.position.set(1.5, 0.002, 0.6);
    S.add(drain);
  }

  // A stainless sorting table with a back splash and a lower shelf.
  buildTable(S, r) {
    const brushed = canvasTexture(512, 256, (g, W, H) => {
      g.fillStyle = "#c7cacd";
      g.fillRect(0, 0, W, H);
      for (let k = 0; k < 900; k++) {
        const v = 180 + r() * 60;
        g.strokeStyle = `rgba(${v},${v + 2},${v + 5},${0.15 + r() * 0.25})`;
        g.beginPath();
        const y = r() * H;
        const x = r() * W;
        g.moveTo(x, y);
        g.lineTo(x + 60 + r() * 200, y + (r() - 0.5));
        g.stroke();
      }
      // A few smudges.
      for (let k = 0; k < 6; k++) {
        const grad = g.createRadialGradient(0, 0, 0, 0, 0, 40);
        grad.addColorStop(0, "rgba(120,115,100,0.12)");
        grad.addColorStop(1, "rgba(120,115,100,0)");
        g.save();
        g.translate(r() * W, r() * H);
        g.fillStyle = grad;
        g.fillRect(-40, -40, 80, 80);
        g.restore();
      }
    });
    const steel = mat(0xffffff, { map: brushed, metalness: 0.65, roughness: 0.32 });
    const leg = mat(0xb4b8bc, { metalness: 0.7, roughness: 0.35 });
    const add = (geo, m, x, y, z) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      S.add(o);
      return o;
    };
    add(new RoundedBoxGeometry(TABLE.w, 0.04, TABLE.d, 2, 0.012), steel, 0, TOP - 0.02, TABLE.z);
    add(new THREE.BoxGeometry(TABLE.w, 0.12, 0.02), steel, 0, TOP + 0.06, TABLE.z - TABLE.d / 2 + 0.01);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(new THREE.BoxGeometry(0.04, TOP - 0.04, 0.04), leg, sx * (TABLE.w / 2 - 0.06), (TOP - 0.04) / 2, TABLE.z + sz * (TABLE.d / 2 - 0.06));
    add(new THREE.BoxGeometry(TABLE.w - 0.1, 0.025, TABLE.d - 0.1), steel, 0, 0.2, TABLE.z);
    // A couple of things kept on the shelf: a roll of bags and a spray bottle.
    const roll = add(new THREE.CylinderGeometry(0.07, 0.07, 0.22, 20), mat(0x2a2a2c, { roughness: 0.5 }), -0.4, 0.29, TABLE.z);
    roll.rotation.z = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.04, 0.045, 0.2, 16), mat(0x3b8ed0, { roughness: 0.3 }), 0.45, 0.31, TABLE.z + 0.05);
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.shade, transparent: true, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2;
    blob.scale.set(TABLE.w * 1.3, TABLE.d * 1.6, 1);
    blob.position.set(0, 0.002, TABLE.z);
    S.add(blob);
  }

  // A sorting bin: a rounded tub, its colour, a dark open top and a sloped
  // label on the front lip with the stream's icon and name.
  buildBin(S, b, k) {
    const g = new THREE.Group();
    g.position.set(BIN_X[k], 0, BIN.z);
    S.add(g);
    const body = mat(b.color, { roughness: 0.45 });
    const rimMat = mat(b.rim, { roughness: 0.4, emissive: 0x000000 });
    const tub = new THREE.Mesh(new RoundedBoxGeometry(BIN.w, BIN.h, BIN.d, 3, 0.04), body);
    tub.position.y = BIN.h / 2;
    g.add(tub);
    // The lid: an opening at the back, the stream's label printed on the flat front.
    const LW = BIN.w + 0.03;
    const LD = BIN.d + 0.03;
    const rim = new THREE.Mesh(new RoundedBoxGeometry(LW, 0.05, LD, 2, 0.02), rimMat);
    rim.position.y = BIN.h;
    g.add(rim);
    const hole = canvasTexture(256, 128, (c, W, H) => {
      c.fillStyle = "#000";
      c.fillRect(0, 0, W, H);
      const grad = c.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, "rgba(60,62,66,0.9)");
      grad.addColorStop(0.35, "rgba(10,10,12,0)");
      c.fillStyle = grad;
      c.fillRect(0, 0, W, H);
      // The liner bag's edge showing round the opening.
      c.strokeStyle = b.icon === "leaf" ? "#8fbf63" : b.icon === "recycle" ? "#a9cdf0" : "#3a3b40";
      c.lineWidth = 10;
      c.strokeRect(5, 5, W - 10, H - 10);
    });
    const OD = 0.2;
    const open = new THREE.Mesh(new THREE.PlaneGeometry(LW - 0.08, OD), new THREE.MeshBasicMaterial({ map: hole }));
    open.rotation.x = -Math.PI / 2;
    open.position.set(0, BIN.h + 0.026, -LD / 2 + 0.035 + OD / 2);
    g.add(open);
    const fill = b.icon === "trash" ? "#2a2c31" : b.icon === "recycle" ? "#1b58ab" : "#2a7230";
    const ink = b.icon === "trash" ? "#1e1f22" : b.icon === "recycle" ? "#1c5fb8" : "#2f7d32";
    const label = (W, H) =>
      canvasTexture(W, H, (c) => {
        c.fillStyle = fill;
        c.fillRect(0, 0, W, H);
        const rr = H * 0.36;
        c.fillStyle = "#ffffff";
        c.beginPath();
        c.arc(rr + 18, H / 2, rr, 0, Math.PI * 2);
        c.fill();
        drawIcon(c, b.icon, rr + 18, H / 2, rr * 1.45, ink);
        c.fillStyle = "#fff";
        c.textAlign = "left";
        c.textBaseline = "middle";
        let size = Math.round(H * 0.5);
        const room = W - (rr * 2 + 40) - 14;
        c.font = `900 ${size}px system-ui, sans-serif`;
        while (c.measureText(b.name).width > room && size > 20) c.font = `900 ${--size}px system-ui, sans-serif`;
        c.fillText(b.name, rr * 2 + 40, H / 2 + 3);
      });
    const SD = LD - OD - 0.075;
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(LW - 0.04, SD), new THREE.MeshBasicMaterial({ map: label(512, Math.round((512 * SD) / (LW - 0.04))) }));
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(0, BIN.h + 0.026, LD / 2 - 0.02 - SD / 2);
    g.add(strip);
    this.binHole = -LD / 2 + 0.035 + OD / 2;
    // And on the front, for the big screen's lower view.
    const face = new THREE.Mesh(new THREE.PlaneGeometry(BIN.w - 0.06, (BIN.w - 0.06) * 0.42), new THREE.MeshBasicMaterial({ map: label(512, 215), color: 0xdddddd }));
    face.position.set(0, BIN.h * 0.6, BIN.d / 2 + 0.002);
    g.add(face);
    // Feet and a soft shadow.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 12), mat(0x222222));
      foot.position.set(sx * (BIN.w / 2 - 0.06), 0.015, sz * (BIN.d / 2 - 0.06));
      g.add(foot);
    }
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.shade, transparent: true, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2;
    blob.scale.set(BIN.w * 1.6, BIN.d * 1.7, 1);
    blob.position.y = 0.003;
    g.add(blob);
    return { g, rimMat, glow: new THREE.Color(b.glow), color: new THREE.Color(b.glow), hot: 0, red: 0, bump: 0 };
  }

  // The things, made in code with their print as canvas textures. Each one
  // stands on y = 0 with its middle at x = z = 0; r is its rough radius.
  make(kind, r) {
    const g = new THREE.Group();
    const add = (geo, m, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      g.add(o);
      return o;
    };
    const lathe = (pts, segs = 32) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), segs);
    let rad = 0.1;
    let ready = null;
    if (kind === "box") {
      // A shipping box, flattened ready: from the scanned model, a bit squashed.
      ready = prop("cardboard_box_01", 0.26).then((one) => {
        one.scale.y *= 0.55;
        g.add(one);
      });
      rad = 0.14;
    } else if (kind === "bottle") {
      const glass = new THREE.MeshPhysicalMaterial({ color: 0xcfeaff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.55, clearcoat: 1, side: THREE.DoubleSide });
      const body = new THREE.Group();
      const prof = [[0.001, 0], [0.036, 0.002], [0.04, 0.012], [0.04, 0.17], [0.036, 0.19], [0.016, 0.225], [0.014, 0.245]];
      body.add(new THREE.Mesh(lathe(prof), glass));
      const lbl = canvasTexture(256, 64, (c, W, H) => {
        c.fillStyle = "#1d7fd1";
        c.fillRect(0, 0, W, H);
        c.fillStyle = "#fff";
        c.font = "bold 30px system-ui";
        c.fillText("SPRING", 20, 42);
        c.fillText("SPRING", 148, 42);
        c.fillStyle = "#9fd3ff";
        c.fillRect(0, 52, W, 5);
      });
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0408, 0.0408, 0.07, 32, 1, true), mat(0xffffff, { map: lbl, roughness: 0.35 }));
      band.position.y = 0.1;
      body.add(band);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.022, 20), mat(0x1d7fd1, { roughness: 0.4 }));
      cap.position.y = 0.255;
      body.add(cap);
      body.rotation.z = Math.PI / 2;
      body.position.set(0.125, 0.04, 0);
      g.add(body);
      rad = 0.13;
    } else if (kind === "can") {
      const lbl = canvasTexture(256, 128, (c, W, H) => {
        c.fillStyle = "#c8161d";
        c.fillRect(0, 0, W, H);
        c.fillStyle = "#fff";
        c.beginPath();
        c.moveTo(0, 80);
        c.bezierCurveTo(60, 50, 120, 110, 256, 70);
        c.lineTo(256, 84);
        c.bezierCurveTo(120, 124, 60, 64, 0, 94);
        c.fill();
        c.font = "italic 900 40px system-ui";
        c.fillText("FIZZ", 30, 54);
        c.fillText("FIZZ", 158, 54);
      });
      const side = mat(0xffffff, { map: lbl, metalness: 0.5, roughness: 0.3 });
      const alu = mat(0xd8dadc, { metalness: 0.85, roughness: 0.25 });
      add(new THREE.CylinderGeometry(0.034, 0.034, 0.11, 32), [side, alu, alu], 0, 0.065, 0);
      add(new THREE.CylinderGeometry(0.028, 0.034, 0.012, 32), alu, 0, 0.126, 0);
      add(new THREE.CylinderGeometry(0.03, 0.026, 0.01, 32), alu, 0, 0.005, 0);
      add(new THREE.TorusGeometry(0.028, 0.003, 8, 32), alu, 0, 0.132, 0).rotation.x = Math.PI / 2;
      add(new THREE.BoxGeometry(0.014, 0.002, 0.022), alu, 0, 0.133, 0.006);
      g.scale.setScalar(1.25);
      rad = 0.06;
    } else if (kind === "jar") {
      const glass = new THREE.MeshPhysicalMaterial({ color: 0xe8f2ea, roughness: 0.05, transparent: true, opacity: 0.45, clearcoat: 1, side: THREE.DoubleSide });
      add(lathe([[0.001, 0], [0.045, 0.002], [0.05, 0.015], [0.05, 0.11], [0.04, 0.125], [0.04, 0.14]]), glass);
      // A last smear of sauce inside.
      add(lathe([[0.001, 0.004], [0.044, 0.006], [0.046, 0.025], [0.001, 0.02]]), mat(0xa8321c, { roughness: 0.4 }));
      const lid = canvasTexture(256, 32, (c, W, H) => {
        c.fillStyle = "#c9a33c";
        c.fillRect(0, 0, W, H);
        for (let x = 0; x < W; x += 6) {
          c.fillStyle = "rgba(90,60,10,0.4)";
          c.fillRect(x, 0, 2, H);
        }
      });
      add(new THREE.CylinderGeometry(0.044, 0.044, 0.022, 32), [mat(0xffffff, { map: lid, metalness: 0.8, roughness: 0.3 }), mat(0xd8b048, { metalness: 0.8, roughness: 0.3 }), mat(0xd8b048)], 0, 0.15, 0);
      const lbl = canvasTexture(256, 64, (c, W, H) => {
        c.fillStyle = "#f4ead2";
        c.fillRect(0, 0, W, H);
        c.fillStyle = "#a8321c";
        c.font = "italic bold 30px Georgia, serif";
        c.fillText("Marinara", 10, 42);
        c.fillText("Marinara", 136, 42);
        c.fillStyle = "#3e6b2e";
        c.fillRect(0, 0, W, 6);
        c.fillRect(0, H - 6, W, 6);
      });
      add(new THREE.CylinderGeometry(0.0505, 0.0505, 0.06, 32, 1, true), mat(0xffffff, { map: lbl, roughness: 0.6 }), 0, 0.065, 0);
      g.scale.setScalar(1.25);
      rad = 0.07;
    } else if (kind === "news") {
      const front = canvasTexture(256, 352, (c, W, H) => {
        c.fillStyle = "#eeeae0";
        c.fillRect(0, 0, W, H);
        c.fillStyle = "#151515";
        c.font = "bold 34px Georgia, serif";
        c.textAlign = "center";
        c.fillText("The Daily Post", W / 2, 40);
        c.fillRect(10, 50, W - 20, 3);
        c.font = "bold 26px Georgia, serif";
        c.fillText("RECYCLING UP", W / 2, 86);
        c.fillText("ACROSS TOWN", W / 2, 114);
        c.fillStyle = "#8b8f94";
        c.fillRect(14, 130, 120, 90);
        c.fillStyle = "#6e7378";
        c.fillRect(24, 170, 40, 50);
        for (let y = 134; y < H - 10; y += 9) {
          for (const [x0, x1] of y < 225 ? [[142, W - 14]] : [[14, 122], [134, W - 14]]) {
            c.fillStyle = "rgba(40,40,40,0.55)";
            c.fillRect(x0, y, (x1 - x0) * (0.8 + r() * 0.2), 4);
          }
        }
      });
      const paper = mat(0xe6e2d8, { roughness: 0.9 });
      const top = mat(0xffffff, { map: front, roughness: 0.85 });
      add(new THREE.BoxGeometry(0.2, 0.022, 0.275), [paper, paper, top, paper, paper, paper], 0, 0.011, 0);
      rad = 0.15;
    } else if (kind === "banana") {
      const skin = canvasTexture(128, 64, (c, W, H) => {
        c.fillStyle = "#f2cf3a";
        c.fillRect(0, 0, W, H);
        for (let k = 0; k < 60; k++) {
          c.fillStyle = `rgba(90,55,15,${0.3 + r() * 0.5})`;
          c.beginPath();
          c.arc(r() * W, r() * H, 1 + r() * 2.5, 0, Math.PI * 2);
          c.fill();
        }
        c.fillStyle = "rgba(120,80,20,0.25)";
        c.fillRect(0, 0, 14, H);
      });
      const peel = mat(0xffffff, { map: skin, roughness: 0.55, side: THREE.DoubleSide });
      const turn = r() * 6;
      for (let k = 0; k < 4; k++) {
        const a = turn + (k * Math.PI) / 2 + (r() - 0.5) * 0.4;
        const len = 0.1 + r() * 0.03;
        const dx = Math.cos(a);
        const dz = Math.sin(a);
        const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(dx * len * 0.4, 0.035, dz * len * 0.4), new THREE.Vector3(dx * len * 0.8, 0.012, dz * len * 0.8), new THREE.Vector3(dx * len, 0.01, dz * len)]);
        const strip = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.017, 8), peel);
        // Flatten it into a strip of peel.
        const pos = strip.geometry.attributes.position;
        for (let v = 0; v < pos.count; v++) pos.setY(v, 0.01 + (pos.getY(v) - 0.01) * 0.75);
        strip.scale.set(1, 1, 1);
        g.add(strip);
      }
      add(new THREE.CylinderGeometry(0.012, 0.018, 0.04, 10), mat(0x6b4a1f, { roughness: 0.8 }), 0, 0.068, 0);
      add(new THREE.SphereGeometry(0.022, 16, 10), peel, 0, 0.045, 0);
      g.scale.setScalar(1.25);
      rad = 0.14;
    } else if (kind === "apple") {
      const tex = canvasTexture(64, 256, (c, W, H) => {
        const grad = c.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, "#b3221d");
        grad.addColorStop(0.14, "#c9342a");
        grad.addColorStop(0.2, "#efe0b6");
        grad.addColorStop(0.5, "#e4cf98");
        grad.addColorStop(0.8, "#efe0b6");
        grad.addColorStop(0.86, "#c9342a");
        grad.addColorStop(1, "#8f1a16");
        c.fillStyle = grad;
        c.fillRect(0, 0, W, H);
        for (let k = 0; k < 40; k++) {
          c.fillStyle = `rgba(150,100,40,${r() * 0.3})`;
          c.fillRect(r() * W, 60 + r() * 130, 3, 3);
        }
      });
      const core = new THREE.Group();
      const prof = [[0.001, 0], [0.024, 0.004], [0.036, 0.016], [0.022, 0.032], [0.016, 0.05], [0.022, 0.068], [0.034, 0.082], [0.022, 0.094], [0.001, 0.096]];
      core.add(new THREE.Mesh(lathe(prof), mat(0xffffff, { map: tex, roughness: 0.55 })));
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.004, 0.03, 6), mat(0x4a3018));
      stem.position.y = 0.11;
      core.add(stem);
      for (const a of [0, 2.1, 4.2]) {
        const seed = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), mat(0x3a2210, { roughness: 0.3 }));
        seed.scale.set(1, 1.6, 0.7);
        seed.position.set(Math.cos(a) * 0.017, 0.048, Math.sin(a) * 0.017);
        core.add(seed);
      }
      core.rotation.z = Math.PI / 2 - 0.15;
      core.position.set(0.048, 0.03, 0);
      g.add(core);
      g.scale.setScalar(1.35);
      rad = 0.08;
    } else if (kind === "coffee") {
      // A used paper filter of coffee grounds.
      const geo = new THREE.CylinderGeometry(0.07, 0.038, 0.075, 48, 3, true);
      const pos = geo.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const x = pos.getX(v);
        const z = pos.getZ(v);
        const a = Math.atan2(z, x);
        const k = 1 + Math.sin(a * 14) * 0.06;
        pos.setX(v, x * k);
        pos.setZ(v, z * k);
      }
      geo.computeVertexNormals();
      const paper = canvasTexture(128, 64, (c, W, H) => {
        c.fillStyle = "#f3ead8";
        c.fillRect(0, 0, W, H);
        const grad = c.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, "rgba(140,95,50,0.0)");
        grad.addColorStop(1, "rgba(120,80,40,0.5)");
        c.fillStyle = grad;
        c.fillRect(0, 0, W, H);
      });
      add(geo, mat(0xffffff, { map: paper, roughness: 0.95, side: THREE.DoubleSide }), 0, 0.0375, 0);
      add(new THREE.CircleGeometry(0.038, 32), mat(0xc8a878, { roughness: 1 }), 0, 0.001, 0).rotation.x = -Math.PI / 2;
      const grounds = canvasTexture(128, 128, (c, W, H) => {
        c.fillStyle = "#3a2516";
        c.fillRect(0, 0, W, H);
        for (let k = 0; k < 900; k++) {
          const v = 30 + r() * 50;
          c.fillStyle = `rgb(${v + 20},${v},${v * 0.6})`;
          c.fillRect(r() * W, r() * H, 2, 2);
        }
      });
      const mound = add(new THREE.SphereGeometry(0.064, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffffff, { map: grounds, roughness: 0.95 }), 0, 0.058, 0);
      mound.scale.y = 0.35;
      g.scale.setScalar(1.3);
      rad = 0.1;
    } else if (kind === "pizza") {
      const lid = canvasTexture(256, 256, (c, W, H) => {
        c.fillStyle = "#d9b98a";
        c.fillRect(0, 0, W, H);
        for (let k = 0; k < 300; k++) {
          c.fillStyle = `rgba(150,110,60,${r() * 0.2})`;
          c.fillRect(r() * W, r() * H, 3, 1);
        }
        c.fillStyle = "#c8281e";
        c.beginPath();
        c.arc(W / 2, 112, 64, 0, Math.PI * 2);
        c.lineWidth = 8;
        c.strokeStyle = "#c8281e";
        c.stroke();
        c.font = "900 44px system-ui";
        c.textAlign = "center";
        c.fillText("PIZZA", W / 2, 128);
        c.font = "bold 20px system-ui";
        c.fillText("HOT & FRESH", W / 2, 214);
        // Grease soaked through.
        for (let k = 0; k < 5; k++) {
          const x = 30 + r() * (W - 60);
          const y = 30 + r() * (H - 60);
          const grad = c.createRadialGradient(x, y, 0, x, y, 18 + r() * 26);
          grad.addColorStop(0, "rgba(110,70,20,0.55)");
          grad.addColorStop(0.7, "rgba(120,80,25,0.35)");
          grad.addColorStop(1, "rgba(120,80,25,0)");
          c.fillStyle = grad;
          c.fillRect(0, 0, W, H);
        }
      });
      const kraft = mat(0xcfae7e, { roughness: 0.9 });
      add(new THREE.BoxGeometry(0.29, 0.04, 0.29), [kraft, kraft, mat(0xffffff, { map: lid, roughness: 0.85 }), kraft, kraft, kraft], 0, 0.02, 0);
      rad = 0.18;
    } else if (kind === "chips") {
      const geo = new THREE.BoxGeometry(0.16, 0.05, 0.21, 12, 2, 12);
      const pos = geo.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const x = pos.getX(v) / 0.08;
        const z = pos.getZ(v) / 0.105;
        const puff = Math.sqrt(Math.max(0, (1 - x ** 4) * (1 - z ** 8)));
        pos.setY(v, Math.sign(pos.getY(v)) * (0.003 + 0.022 * puff) + 0.025);
        pos.setX(v, pos.getX(v) * (1 - 0.06 * (1 - Math.abs(z))));
      }
      geo.computeVertexNormals();
      const lbl = canvasTexture(256, 320, (c, W, H) => {
        c.fillStyle = "#f08a12";
        c.fillRect(0, 0, W, H);
        c.fillStyle = "#c21f1f";
        c.fillRect(0, 0, W, 30);
        c.fillRect(0, H - 30, W, 30);
        c.fillStyle = "#ffd84a";
        c.beginPath();
        c.ellipse(W / 2, 205, 70, 46, -0.3, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#fff";
        c.font = "italic 900 54px system-ui";
        c.textAlign = "center";
        c.fillText("CRUNCH", W / 2, 110);
        c.font = "bold 26px system-ui";
        c.fillText("POTATO CHIPS", W / 2, 145);
      });
      const foil = mat(0xffffff, { map: lbl, metalness: 0.45, roughness: 0.28 });
      const back = mat(0xd9d9d9, { metalness: 0.8, roughness: 0.25 });
      add(geo, [back, back, foil, back, back, back]);
      for (const sz of [-1, 1]) add(new THREE.BoxGeometry(0.15, 0.006, 0.018), mat(0xc21f1f, { metalness: 0.4, roughness: 0.4 }), 0, 0.025, sz * 0.105);
      rad = 0.13;
    } else if (kind === "cup") {
      const foam = mat(0xf6f5f0, { roughness: 0.95, side: THREE.DoubleSide });
      const cup = new THREE.Group();
      cup.add(new THREE.Mesh(lathe([[0.001, 0], [0.028, 0], [0.03, 0.004], [0.042, 0.11]]), foam));
      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.004, 8, 32), foam);
      lip.rotation.x = Math.PI / 2;
      lip.position.y = 0.11;
      cup.add(lip);
      const stain = new THREE.Mesh(new THREE.CircleGeometry(0.026, 24), mat(0x5a3a22, { roughness: 0.4 }));
      stain.rotation.x = -Math.PI / 2;
      stain.position.y = 0.006;
      cup.add(stain);
      // Tipped over on its side.
      cup.rotation.z = Math.PI / 2 - 0.11;
      cup.position.set(0.055, 0.035, 0);
      g.add(cup);
      g.scale.setScalar(1.3);
      rad = 0.1;
    } else if (kind === "film") {
      // A crumpled wad of plastic wrap.
      const film = new THREE.MeshPhysicalMaterial({ color: 0xf2f6f8, roughness: 0.25, transparent: true, opacity: 0.6, clearcoat: 0.6, side: THREE.DoubleSide });
      for (const [s, x, z] of [[0.075, 0, 0], [0.05, 0.07, 0.03], [0.04, -0.06, 0.04]]) {
        const geo = new THREE.IcosahedronGeometry(s, 2);
        const pos = geo.attributes.position;
        const seen = new Map();
        for (let v = 0; v < pos.count; v++) {
          const key = `${pos.getX(v).toFixed(4)},${pos.getY(v).toFixed(4)},${pos.getZ(v).toFixed(4)}`;
          if (!seen.has(key)) seen.set(key, 0.7 + r() * 0.5);
          const k = seen.get(key);
          pos.setXYZ(v, pos.getX(v) * k, pos.getY(v) * k * 0.55, pos.getZ(v) * k);
        }
        geo.computeVertexNormals();
        add(geo, film, x, s * 0.5, z);
      }
      rad = 0.12;
    }
    return { g, r: rad, ready };
  }

  // The table and the bins in view, whatever shape the screen. A tall phone
  // looks down more steeply, so the table sits at the top and the bins at
  // the bottom, where a thumb can drag down to them.
  frame(camera, aspect) {
    const tall = aspect < 0.9;
    const dir = (tall ? new THREE.Vector3(0, 0.9, 0.44) : new THREE.Vector3(0, 0.62, 0.79)).normalize();
    const target = tall ? new THREE.Vector3(0, 0.55, -0.1) : new THREE.Vector3(0, 0.75, -0.15);
    const pts = [];
    for (const x of [-1, 1]) {
      pts.push(new THREE.Vector3(x * (TABLE.w / 2 + 0.04), TOP + 0.12, TABLE.z - TABLE.d / 2));
      pts.push(new THREE.Vector3(x * (BIN_X[2] + BIN.w / 2 + 0.04), 0, BIN.z + BIN.d / 2 + 0.05));
      pts.push(new THREE.Vector3(x * (BIN_X[2] + BIN.w / 2 + 0.04), BIN.h, BIN.z + BIN.d / 2 + 0.05));
      if (!tall) pts.push(new THREE.Vector3(x * 1.15, 2.02, -0.94));
    }
    const fits = (d) => {
      camera.position.copy(target).addScaledVector(dir, d);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      return pts.every((p) => {
        const v = p.clone().project(camera);
        return Math.abs(v.x) < 0.96 && v.y < 0.84 && v.y > -0.94;
      });
    };
    // As close as it fits, then centred up and down, and again.
    for (let pass = 0; pass < 3; pass++) {
      let lo = 0.5;
      let hi = 30;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) hi = mid;
        else lo = mid;
      }
      fits(hi);
      const ys = pts.map((p) => p.clone().project(camera).y);
      const off = (Math.max(...ys) - 0.84 + (Math.min(...ys) + 0.94)) / 2;
      if (Math.abs(off) < 0.01) break;
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      target.addScaledVector(up, off * hi * Math.tan((camera.fov * Math.PI) / 360));
    }
  }

  // Which bin a held thing at (x, z) is over: anything out in front of the
  // table is over the bin in that third; over the table, none.
  binAt(x, z) {
    if (z < TABLE.z + TABLE.d / 2 + 0.04) return null;
    return x < -0.3 ? 0 : x > 0.3 ? 2 : 1;
  }

  update(dt, view) {
    const t = view.t;
    const live = view.end === null;
    // The big screen: what the phone holds, from the aim ([x, z, i]).
    if (!this.cut.play) {
      const aim = live ? view.aim : null;
      const it = aim && aim.length > 2 ? this.items[Math.round(aim[2])] : null;
      if (it && !((view.got >> it.i) & 1)) {
        if (this.held && this.held !== it) this.goHome(this.held);
        if (this.held !== it) {
          it.state = "drag";
          this.held = it;
        }
        it.target.set(aim[0], LIFT, aim[1]);
        this.lastAim = { i: it.i, x: aim[0], z: aim[1] };
      } else if (this.held) {
        if (!((view.got >> this.held.i) & 1)) this.goHome(this.held);
        this.held = null;
      }
      this.hover = this.held ? this.binAt(this.held.g.position.x, this.held.g.position.z) : null;
      this.ring.visible = !!this.held;
      if (this.held) {
        const p = this.held.g.position;
        const over = this.hover === null ? (p.z < TABLE.z + TABLE.d / 2 ? TOP : 0) : BIN.h;
        this.ring.position.set(p.x, over + 0.02, p.z);
        this.ring.scale.setScalar(1 + Math.sin(t * 14) * 0.08);
      }
    }
    for (const it of this.items) {
      const got = (view.got >> it.i) & 1;
      if (got && it.state !== "drop" && it.state !== "gone") this.drop(it);
      const p = it.g.position;
      if (it.state === "drag") {
        p.lerp(it.target, 1 - Math.exp(-dt * (this.cut.play ? 40 : 14)));
        it.g.rotation.x = Math.sin(t * 6 + it.i) * 0.08;
        it.g.rotation.z = Math.cos(t * 5 + it.i) * 0.08;
        it.glow = Math.min(1, it.glow + dt * 6);
      } else if (it.state === "home") {
        it.t += dt / 0.42;
        const k = smooth(clamp01(it.t));
        p.lerpVectors(it.from, it.home, k);
        p.y += Math.sin(k * Math.PI) * 0.18;
        it.g.rotation.x *= 1 - k;
        it.g.rotation.z *= 1 - k;
        if (it.t >= 1) {
          it.state = "rest";
          p.copy(it.home);
          it.blob.visible = true;
        }
      } else if (it.state === "drop") {
        const bin = this.bins[it.bin];
        it.t += dt / 0.5;
        const k = clamp01(it.t);
        const over = new THREE.Vector3(bin.g.position.x, BIN.h + 0.25, bin.g.position.z + this.binHole);
        if (k < 0.55) {
          const u = smooth(k / 0.55);
          p.lerpVectors(it.from, over, u);
          p.y += Math.sin(u * Math.PI) * 0.12;
        } else {
          const u = (k - 0.55) / 0.45;
          p.set(over.x, over.y - u * u * 0.6, over.z);
          it.g.scale.setScalar(1 - u * 0.5);
          if (!it.landed && p.y < BIN.h) {
            it.landed = true;
            this.spark(bin);
          }
        }
        it.g.rotation.y += dt * 4;
        if (k >= 1) {
          it.state = "gone";
          it.g.visible = false;
        }
      }
      if (it.state !== "drag") it.glow = Math.max(0, it.glow - dt * 4);
      it.red = Math.max(0, it.red - dt * 1.6);
      for (const m of it.mats) {
        if (!m.emissive) continue;
        const red = it.red > 0 ? Math.abs(Math.sin(it.red * 18)) * it.red : 0;
        m.emissive.setRGB(0.16 * it.glow + red * 0.8, 0.2 * it.glow, 0.04 * it.glow);
      }
      if (it.state === "drag" || it.state === "home") it.blob.visible = false;
    }
    // The bins: the one under a held thing glows; a wrong drop flashes red;
    // a right one makes it hop.
    this.bins.forEach((b, k) => {
      b.hot += ((this.hover === k ? 1 : 0) - b.hot) * Math.min(1, dt * 12);
      b.red = Math.max(0, b.red - dt * 1.6);
      const red = b.red > 0 ? Math.abs(Math.sin(b.red * 18)) * b.red : 0;
      b.rimMat.emissive.copy(b.color).multiplyScalar(b.hot * 0.6).add(new THREE.Color(red, 0, 0));
      b.bump = Math.max(0, b.bump - dt * 3);
      const s = 1 + b.hot * 0.04 + Math.sin(b.bump * 14) * b.bump * 0.05;
      b.g.scale.set(s, 1 + Math.sin(b.bump * 14) * b.bump * 0.06, s);
      b.g.position.x = BIN_X[k] + (b.red > 0 ? Math.sin(b.red * 40) * 0.015 * b.red : 0);
    });
    for (const s of this.sparks) {
      s.t += dt;
      const k = s.t / 0.5;
      s.mesh.scale.setScalar(0.5 + k * 1.8);
      s.mesh.material.opacity = Math.max(0, 0.9 * (1 - k));
      s.mesh.visible = k < 1;
    }
  }

  goHome(it) {
    it.state = "home";
    it.t = 0;
    it.from.copy(it.g.position);
  }

  drop(it) {
    it.state = "drop";
    it.t = 0;
    it.landed = false;
    it.from.copy(it.g.position);
    it.blob.visible = false;
    if (this.held === it) this.held = null;
  }

  spark(bin) {
    bin.bump = 1;
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.22, 40), new THREE.MeshBasicMaterial({ color: 0xd7ff3a, transparent: true, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(bin.g.position.x, BIN.h + 0.04, bin.g.position.z + this.binHole);
    this.scene.add(mesh);
    this.sparks.push({ mesh, t: 0 });
  }

  flash(it, k) {
    this.flashAt = performance.now();
    if (it) it.red = 1;
    if (k !== null && k !== undefined) this.bins[k].red = 1;
  }

  onMiss() {
    // The phone flashed at once when it dropped; the big screen flashes what
    // was last held and the bin it was over.
    if (performance.now() - this.flashAt < 1200) return;
    const a = this.lastAim;
    if (!a) return this.flash(null, null);
    this.flash(this.items[a.i], this.binAt(a.x, a.z));
  }

  // The finger: press on a thing to pick it up, drag it over a bin, let go.
  touch(p, px, down) {
    const cam = this.cut.camera;
    if (down && !this.held) {
      if (px) return; // only a fresh press picks something up
      const rect = { width: this.cut.canvas.clientWidth, height: this.cut.canvas.clientHeight }; // its own size, however it lies on the screen
      let best = null;
      let bestD = Math.max(46, rect.width * 0.12);
      for (const it of this.items) {
        if (it.state !== "rest" && it.state !== "home") continue;
        if ((this.cut.got >> it.i) & 1) continue;
        const c = it.g.position.clone();
        c.y += 0.04;
        c.project(cam);
        const d = Math.hypot(((c.x - p.x) * rect.width) / 2, ((c.y - p.y) * rect.height) / 2);
        if (d < bestD) (bestD = d), (best = it);
      }
      if (!best) return;
      this.held = best;
      best.state = "drag";
      best.target.copy(best.g.position);
      best.target.y = LIFT;
    }
    const it = this.held;
    if (!it) return;
    this.ray.setFromCamera(new THREE.Vector2(p.x, p.y), cam);
    const at = this.ray.ray.intersectPlane(this.lift, new THREE.Vector3());
    if (at) {
      at.x = Math.max(-1.1, Math.min(1.1, at.x));
      at.z = Math.max(TABLE.z - TABLE.d / 2 + 0.05, Math.min(1.0, at.z));
      it.target.copy(at);
    }
    if (down) {
      this.hover = this.binAt(it.target.x, it.target.z);
      this.cut.aim(it.target, it.i);
      return;
    }
    // Let go.
    const k = this.binAt(it.target.x, it.target.z);
    this.held = null;
    this.hover = null;
    this.cut.aim(null);
    if (k === null) return this.goHome(it);
    it.g.position.copy(it.target);
    if (k === it.bin) {
      this.cut.clear(it.i);
      this.drop(it);
    } else {
      this.cut.miss();
      this.flash(it, k);
      this.goHome(it);
    }
  }
}
