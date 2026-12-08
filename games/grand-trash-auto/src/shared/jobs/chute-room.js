// Chute room: the loader opens an apartment door off the hallway and it is
// the building's chute room. Two stainless chutes come down through the
// ceiling, one for trash and one for recycling, each ending in a hopper over
// a wheeled cart. First, a few things left on the floor are rubbed away, as
// in trash out, and whisked out of the door. Then the main event: one chute
// is clogged, bags and boxes jammed in its hopper. The loader drags a broom
// over, its handle up in the chute's mouth, and wiggles it to work the jam
// loose a stage at a time, until the lot comes down into the cart.
//
// Bits: 0..n-4 the floor things, then STAGES for the clog, in order.

import * as THREE from "three";
import { prop } from "../props.js";
import { buildTrashBag } from "../trash-bag.js";
import { sfx } from "../audio.js";
import { BASE } from "../base.js";

const ROOM_W = 5.0; // wall to wall
const ROOM_D = 4.6; // back wall to the open front
const WALL_H = 3.0;
const BACK_Z = -ROOM_D / 2;
const CART_X = 1.15; // the carts, either side of the middle
const CART_Z = BACK_Z + 0.62;
const CART_TOP = 1.2;
const STAGES = 3; // bits it takes to free the clog
const STAGE_PX = 700; // pixels of wiggling a stage takes
const BROOM_L = 2.2; // the broom's length, bristles to handle tip
const BROOM_Z = -0.45; // the broom stands no further back than this (the carts)
const EXIT = new THREE.Vector3(0, 0.9, ROOM_D / 2 + 1.6); // out of the door we came in by
const bitsIn = (x) => {
  let n = 0;
  for (; x; x &= x - 1) n++;
  return n;
};
const DOOR_OPEN = 0.55; // seconds the door takes to swing open in the intro

// What gets left in a chute room.
export const MESS = [
  { make: "bag", color: 0x1b1c1e, to: "trash", name: "black bag", must: true },
  { make: "bagTipped", color: 0x1b1c1e, to: "trash", name: "split bag" },
  { make: "bag", color: 0xeeeeea, to: "trash", name: "kitchen bag", must: true },
  { make: "pizza", to: "trash", name: "pizza boxes" },
  { make: "litter", to: "trash", name: "litter", must: true },
  { make: "takeout", to: "trash", name: "takeout" },
  { make: "spill", to: null, name: "puddle", must: true },
  { make: "box", to: "recycle", name: "box", must: true },
  { make: "flat", to: "recycle", name: "flattened boxes", must: true },
  { make: "bottles", to: "recycle", name: "bottles", must: true },
  { make: "cans", to: "recycle", name: "cans" },
  { make: "glass", to: "recycle", name: "glass bottles" },
];
// Where things lie, left to right across the floor in front of the carts.
const SLOTS = [
  [-1.85, -1.05], [-1.8, 0.55], [-1.15, 1.6], [-0.95, -0.35], [-0.25, 0.75],
  [0.05, -1.45], [0.4, 1.75], [0.85, -0.35], [1.75, 0.5], [1.8, -1.05], [1.3, 1.45],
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
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });

// The recycling arrows, three chasing round a triangle.
function arrows(g, cx, cy, s, color) {
  g.save();
  g.translate(cx, cy);
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = s * 0.16;
  g.lineCap = "round";
  for (let k = 0; k < 3; k++) {
    g.save();
    g.rotate((k * Math.PI * 2) / 3);
    g.beginPath();
    g.moveTo(-s * 0.32, -s * 0.38);
    g.lineTo(s * 0.18, -s * 0.38);
    g.stroke();
    g.beginPath();
    g.moveTo(s * 0.36, -s * 0.38);
    g.lineTo(s * 0.14, -s * 0.54);
    g.lineTo(s * 0.14, -s * 0.22);
    g.closePath();
    g.fill();
    g.restore();
  }
  g.restore();
}

// Text squeezed to fit a width.
function fitText(g, text, x, y, maxW) {
  const w = g.measureText(text).width;
  g.save();
  g.translate(x, y);
  if (w > maxW) g.scale(maxW / w, 1);
  g.fillText(text, 0, 0);
  g.restore();
}

// A sign: a canvas with text on it, as a flat panel.
function sign(w, h, draw) {
  const tex = canvasTexture(Math.round(w * 400), Math.round(h * 400), draw);
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }));
}

export class ChuteRoom {
  build(cut, seed) {
    this.cut = cut;
    const S = (this.scene = cut.scene);
    S.background = new THREE.Color(0x121416);
    const r = rng(seed);
    this.buildRoom(S, r);
    // One of the two chutes is jammed; its cart sits nearly empty under it.
    this.clogSide = r() < 0.5 ? "trash" : "recycle";
    this.carts = { trash: this.buildCart(S, -CART_X, false, r, this.clogSide === "trash"), recycle: this.buildCart(S, CART_X, true, r, this.clogSide === "recycle") };
    this.chutes = { trash: this.buildChute(S, -CART_X, "TRASH", 0x2b2d30), recycle: this.buildChute(S, CART_X, "RECYCLE", 0x1f5fae) };
    this.portal = this.buildPortal(S);
    this.shadowTex = canvasTexture(128, 128, (g, W, H) => {
      const gr = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2);
      gr.addColorStop(0, "rgba(255,255,255,0.8)");
      gr.addColorStop(0.55, "rgba(255,255,255,0.45)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
    });
    this.nf = cut.spec.n - STAGES; // floor things; the last STAGES bits are the clog
    this.buildMess(S, r);
    this.buildClog(S, r);
    this.buildBroom(S);
    this.buildHints(S);

    // Where the loader is rubbing, on the big screen: a glowing brush.
    this.brush = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.4, 40), new THREE.MeshBasicMaterial({ color: 0xd7ff3a, transparent: true, opacity: 0.9, depthTest: false }));
    ring.rotation.x = -Math.PI / 2;
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.28, 32), new THREE.MeshBasicMaterial({ color: 0xd7ff3a, transparent: true, opacity: 0.25, depthTest: false }));
    dot.rotation.x = -Math.PI / 2;
    this.brush.add(ring, dot);
    this.brush.renderOrder = 5;
    this.brush.visible = false;
    S.add(this.brush);
    this.sparks = [];
    this.falling = [];
    this.ray = new THREE.Raycaster();
    this.floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  }

  // Phase one: a few things left on the floor, a bag and a box among them.
  buildMess(S, r) {
    const bags = MESS.filter((m) => m.make.startsWith("bag"));
    const boxes = MESS.filter((m) => m.make === "box" || m.make === "flat");
    const first = [bags[Math.floor(r() * bags.length)], boxes[Math.floor(r() * boxes.length)]];
    const picks = [...first, ...shuffle(MESS.filter((m) => !first.includes(m)), r)].slice(0, this.nf);
    const slots = shuffle(SLOTS, r);
    this.items = picks.map((p, i) => {
      const [sx, sz] = slots[i];
      const g = new THREE.Group();
      g.position.set(sx * 0.88 + (r() - 0.5) * 0.2, 0, sz + (r() - 0.5) * 0.2);
      g.rotation.y = r() * Math.PI * 2;
      S.add(g);
      const item = { i, g, p, name: p.name, rub: 0, need: 1, gone: null, box: new THREE.Box3(), mats: [], ready: false };
      const place = (obj) => {
        g.add(obj);
        g.updateMatrixWorld(true);
        g.traverse((o) => {
          if (!o.isMesh) return;
          o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
          item.mats.push(...[o.material].flat());
        });
        item.box.setFromObject(g);
        // Small flat things are still easy to put a finger on.
        const c = item.box.getCenter(new THREE.Vector3());
        const s = item.box.getSize(new THREE.Vector3());
        item.box.expandByVector(new THREE.Vector3(Math.max(0, 0.7 - s.x) / 2, 0, Math.max(0, 0.7 - s.z) / 2));
        item.box.max.y = Math.max(item.box.max.y, 0.4);
        item.box.min.y = 0;
        item.base = g.position.clone();
        item.ready = true;
        if (p.make !== "spill") {
          const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.shadowTex, color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }));
          blob.rotation.x = -Math.PI / 2;
          blob.scale.set(s.x * 1.3, s.z * 1.3, 1);
          blob.position.set(c.x, 0.006, c.z);
          S.add(blob);
          item.blob = blob;
        }
      };
      const made = this.made(p, r);
      // Small things are drawn a size up, so a finger finds them on a phone.
      if (["litter", "bottles", "cans", "glass", "pizza", "takeout"].includes(p.make)) made.scale.setScalar(1.5);
      if (made instanceof Promise) made.then((o) => this.cut.game === this && place(o));
      else place(made);
      return item;
    });
  }

  // Phase two: the jam. Bags and boxes wedged in the hopper and hanging out
  // of its mouth, one more bulging out of the open access hatch up the
  // chute, and a red CLOGGED tag.
  buildClog(S, r) {
    const ch = this.chutes[this.clogSide];
    const recycle = this.clogSide === "recycle";
    ch.pivot.rotation.x = -1.0; // the door forced wide open by the jam
    const jam = new THREE.Group();
    jam.position.set(ch.x, ch.low, ch.z);
    S.add(jam);
    const bagColor = (k) => (recycle ? [0x9cc7e6, 0x9cc7e6, 0xeeeeea][k % 3] : [0x1b1c1e, 0xeeeeea, 0x1b1c1e][k % 3]);
    const card = (w, d) => new THREE.Mesh(new THREE.BoxGeometry(w, 0.02, d), mat(0xa9794a, { roughness: 0.9 }));
    // The pieces that come loose a stage at a time, then the core.
    const pieces = [];
    const p0 = buildTrashBag(bagColor(0), 2);
    p0.scale.set(0.78, 0.7, 0.78);
    p0.position.set(-0.12, -0.26, 0.16);
    p0.rotation.set(0.35, 0.4, 0.3);
    const p1 = card(0.56, 0.4);
    p1.position.set(0.16, -0.16, 0.2);
    p1.rotation.set(1.1, 0.3, 0.5);
    const core = new THREE.Group();
    const c0 = buildTrashBag(bagColor(1), 4);
    c0.scale.set(0.8, 0.72, 0.8);
    c0.position.set(0.12, -0.2, -0.04);
    c0.rotation.set(-0.3, 1.2, -0.35);
    const c1 = card(0.6, 0.42);
    c1.position.set(-0.22, -0.14, 0.2);
    c1.rotation.set(-0.9, 0.2, -0.6);
    const c2 = buildTrashBag(bagColor(2), 5);
    c2.scale.set(0.7, 0.6, 0.7);
    c2.position.set(-0.05, -0.1, 0.24);
    c2.rotation.set(0.6, 0.3, 0.2);
    core.add(c0, c1, c2);
    pieces.push(p0, p1, core);
    for (const p of pieces) jam.add(p);
    // Up the chute: its access hatch hangs open, a bag stuck in the opening.
    const hy = 2.62;
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.36), new THREE.MeshBasicMaterial({ color: 0x0b0b0c }));
    hole.position.set(ch.x, hy, ch.z + 0.292);
    S.add(hole);
    const hatch = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.36, 0.015), ch.steel);
    hatch.geometry.translate(0.15, 0, 0);
    hatch.position.set(ch.x + 0.15, hy, ch.z + 0.3);
    hatch.rotation.y = -1.9;
    S.add(hatch);
    const stuck = buildTrashBag(bagColor(2), 1);
    stuck.scale.setScalar(0.55);
    stuck.position.set(ch.x, hy - 0.16, ch.z + 0.24);
    stuck.rotation.set(0.5, 0.6, 0.2);
    S.add(stuck);
    // The tag, wired to the hopper's front corner.
    const tag = sign(0.5, 0.22, (g, W, H) => {
      g.fillStyle = "#d8261c";
      g.fillRect(0, 0, W, H);
      g.strokeStyle = "#ffe14a";
      g.lineWidth = 8;
      g.strokeRect(6, 6, W - 12, H - 12);
      g.fillStyle = "#ffffff";
      g.font = `900 ${H * 0.52}px Arial, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      fitText(g, "CLOGGED", W / 2, H * 0.54, W * 0.82);
    });
    tag.material.side = THREE.DoubleSide;
    const tagPivot = new THREE.Group();
    tagPivot.position.set(ch.x - 0.02, hy - 0.3, ch.z + 0.33);
    tag.position.y = -0.13;
    tagPivot.add(tag);
    S.add(tagPivot);
    // How far the work has got: a ring round the hopper's mouth.
    const meterBack = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.47, 48), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthTest: false }));
    const meter = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.47, 48, 1, 0, 0.001), new THREE.MeshBasicMaterial({ color: 0xd7ff3a, depthTest: false }));
    const meterG = new THREE.Group();
    meterG.add(meterBack, meter);
    meterG.position.set(ch.x, ch.low - 0.02, ch.z + 0.36);
    meterG.renderOrder = 6;
    meterBack.renderOrder = 6;
    meter.renderOrder = 7;
    meterG.visible = false;
    S.add(meterG);
    // Where to stand the broom: a ring on the floor in front of the cart.
    const spot = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.38, 40), new THREE.MeshBasicMaterial({ color: 0xd7ff3a, transparent: true, opacity: 0.8, depthWrite: false }));
    spot.rotation.x = -Math.PI / 2;
    spot.position.set(ch.x, 0.02, -0.2);
    spot.visible = false;
    S.add(spot);
    this.clog = { ch, jam, pieces, stuck, tag, tagPivot, meter, meterG, spot, shown: 0, shake: 0, work: 0, show: 0, bagColor, fill: 0 };
    // Where the broom's handle pokes in: the hopper's front lip.
    this.mouth = new THREE.Vector3(ch.x, ch.low, ch.z + 0.31);
  }

  // A push broom, held upside down: bristles on the floor, the long handle
  // up into the chute.
  buildBroom(S) {
    const g = new THREE.Group();
    S.add(g);
    const wood = mat(0xc49a62, { roughness: 0.6 });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1, 12), wood);
    shaft.geometry.translate(0, 0.5, 0);
    g.add(shaft);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.08), mat(0xc0392b, { roughness: 0.5 }));
    head.position.y = 0.13;
    g.add(head);
    const bristle = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.07), mat(0x2b2724, { roughness: 1 }));
    bristle.position.y = 0.05;
    g.add(bristle);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), mat(0x333333));
    g.add(cap);
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.35), new THREE.MeshBasicMaterial({ map: this.shadowTex, color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2;
    S.add(blob);
    const mats = [wood, head.material];
    this.broom = { g, shaft, cap, blob, mats, at: new THREE.Vector3(this.mouth.x * 0.7, 0, 1.3), shown: null, reach: false };
  }

  // Hints, like trash out's. Phase one: blinking chevrons across the floor
  // to the door we came in by, and a finger swiping along them, until the
  // first thing is cleared. Phase two: a small left-right arrow at the
  // clogged hopper's mouth: wiggle the broom here.
  buildHints(S) {
    const lime = () => new THREE.MeshBasicMaterial({ color: 0xd7ff3a, transparent: true, depthTest: false, side: THREE.DoubleSide, toneMapped: false });
    const dark = () => new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthTest: false, side: THREE.DoubleSide });
    const chev = new THREE.Shape();
    chev.moveTo(-0.22, 0.32);
    chev.lineTo(0.12, 0);
    chev.lineTo(-0.22, -0.32);
    chev.lineTo(-0.06, -0.32);
    chev.lineTo(0.28, 0);
    chev.lineTo(-0.06, 0.32);
    chev.closePath();
    const flat = (k) => new THREE.ShapeGeometry(chev).rotateX(-Math.PI / 2).scale(k, 1, k);
    // To the door: from the middle of the floor towards the front, floating
    // above the mess.
    const from = new THREE.Vector3(0, 0.9, -0.3);
    const to = new THREE.Vector3(0, 0.9, ROOM_D / 2 + 0.2);
    const g = new THREE.Group();
    g.position.copy(from);
    g.rotation.y = Math.atan2(-(to.z - from.z), to.x - from.x);
    S.add(g);
    const len = from.distanceTo(to);
    this.chevrons = [];
    for (let i = 0; i * 0.62 + 0.3 < len; i++) {
      const back = new THREE.Mesh(flat(1.75), dark());
      const c = new THREE.Mesh(flat(1.35), lime());
      back.position.set(0.3 + i * 0.62, -0.01, 0);
      c.position.set(0.3 + i * 0.62, 0, 0);
      back.renderOrder = 5;
      c.renderOrder = 6;
      c.userData.back = back;
      g.add(back, c);
      this.chevrons.push(c);
    }
    const finger = new THREE.Group();
    for (const [geo, o] of [[new THREE.CircleGeometry(0.2, 32), 0.85], [new THREE.RingGeometry(0.23, 0.3, 32), 0.5]]) {
      const m = new THREE.Mesh(geo.rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: o, depthTest: false, toneMapped: false }));
      m.renderOrder = 7;
      m.userData.o = o;
      finger.add(m);
    }
    S.add(finger);
    // Wiggle here: two small chevrons pointing apart, upright in front of
    // the hopper's mouth, rocking side to side.
    const up = (k) => new THREE.ShapeGeometry(chev).scale(k, k, k);
    const wig = new THREE.Group();
    for (const sx of [-1, 1]) {
      const back = new THREE.Mesh(up(0.62), dark());
      const c = new THREE.Mesh(up(0.48), lime());
      for (const m of [back, c]) {
        m.position.x = sx * 0.2;
        m.rotation.z = sx > 0 ? 0 : Math.PI;
      }
      back.renderOrder = 5;
      c.renderOrder = 6;
      wig.add(back, c);
    }
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.05), lime());
    bar.renderOrder = 6;
    wig.add(bar);
    wig.position.copy(this.mouth).add(new THREE.Vector3(0, -0.42, 0.2));
    S.add(wig);
    this.hint = { g, finger, from, to, wig, door: 0, wiggle: 0 };
  }

  hintTick(dt, view) {
    const h = this.hint;
    const floorBits = view.got & ((1 << this.nf) - 1);
    const done = view.end !== null;
    const wantDoor = !floorBits && !done && view.t > DOOR_OPEN + 0.4 ? 1 : 0;
    const wantWig = (this.floorDone(view.got) || this.broom.touched || this.broomSeen) && this.stagesIn(view.got) < STAGES && !done ? 1 : 0;
    h.door += (wantDoor - h.door) * Math.min(1, dt * 6);
    h.wiggle += (wantWig - h.wiggle) * Math.min(1, dt * 6);
    const t = performance.now() / 1000;
    const blink = 0.75 + 0.25 * Math.sin(t * 8);
    this.chevrons.forEach((c, i) => {
      const wave = (t * 2.2 - i * 0.18) % 1;
      c.material.opacity = h.door * (0.55 + 0.45 * Math.max(0, 1 - Math.abs(wave - 0.5) * 2)) * blink;
      c.userData.back.material.opacity = h.door * 0.55;
    });
    const k = (t * 0.8) % 1;
    h.finger.position.lerpVectors(h.from, h.to, k * k * (3 - 2 * k));
    h.finger.position.y = 0.95;
    for (const m of h.finger.children) m.material.opacity = h.door * m.userData.o * (k < 0.85 ? 1 : (1 - k) * 6);
    h.g.visible = h.finger.visible = h.door > 0.02;
    // Rocking side to side, the way the broom should go.
    h.wig.visible = h.wiggle > 0.02;
    h.wig.position.x = this.mouth.x + Math.sin(t * 9) * 0.12;
    h.wig.quaternion.copy(this.cut.camera.quaternion);
    h.wig.traverse((m) => m.material && (m.material.opacity = h.wiggle * (m.material.color.r < 0.1 ? 0.55 : blink)));
  }

  // A concrete-floored utility room: painted block walls, a floor drain,
  // a fluorescent strip light, a sprinkler line and the signs.
  buildRoom(S, r) {
    const box = (w, h, d, m, x, y, z) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      S.add(b);
      return b;
    };
    S.add(new THREE.HemisphereLight(0xeef3ff, 0x4a4844, 0.75));
    const key = new THREE.DirectionalLight(0xf4f7ff, 1.25);
    key.position.set(-2, 8, 6);
    S.add(key);
    const tube = new THREE.PointLight(0xe8f0ff, 10, 9, 1.4);
    tube.position.set(0, WALL_H - 0.35, BACK_Z + 0.6);
    S.add(tube);

    // Sealed concrete, one canvas for the whole floor: speckle, saw cuts,
    // tyre marks and rust rings under the carts, yellow bays, the drain.
    const PX = 220; // pixels a metre
    const floorTex = canvasTexture(ROOM_W * PX, ROOM_D * PX, (g, W, H) => {
      g.fillStyle = "#9c9b96";
      g.fillRect(0, 0, W, H);
      for (let k = 0; k < 40; k++) {
        const x = r() * W;
        const y = r() * H;
        const rad = 60 + r() * 220;
        const gr = g.createRadialGradient(x, y, 0, x, y, rad);
        const v = r() < 0.5 ? "60,58,54" : "190,188,182";
        gr.addColorStop(0, `rgba(${v},${0.05 + r() * 0.08})`);
        gr.addColorStop(1, `rgba(${v},0)`);
        g.fillStyle = gr;
        g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      for (let k = 0; k < 9000; k++) {
        const v = r() < 0.5 ? 70 + r() * 40 : 170 + r() * 50;
        g.fillStyle = `rgba(${v},${v},${v - 6},${0.25 + r() * 0.35})`;
        g.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2);
      }
      const m = (x) => (x + ROOM_W / 2) * PX;
      const mz = (z) => (z + ROOM_D / 2) * PX;
      // Saw-cut control joints.
      g.strokeStyle = "rgba(50,50,48,0.55)";
      g.lineWidth = 3;
      for (const x of [0]) {
        g.beginPath();
        g.moveTo(m(x), 0);
        g.lineTo(m(x), H);
        g.stroke();
      }
      g.beginPath();
      g.moveTo(0, mz(0.3));
      g.lineTo(W, mz(0.3));
      g.stroke();
      // The cart bays: grime under them, yellow lines round them.
      for (const sx of [-1, 1]) {
        const cx = m(sx * CART_X);
        const cz = mz(CART_Z);
        const gr = g.createRadialGradient(cx, cz, 10, cx, cz, 300);
        gr.addColorStop(0, "rgba(70,55,35,0.45)");
        gr.addColorStop(1, "rgba(70,55,35,0)");
        g.fillStyle = gr;
        g.fillRect(cx - 300, cz - 300, 600, 600);
        g.strokeStyle = "rgba(226,180,30,0.9)";
        g.lineWidth = 14;
        g.strokeRect(cx - 0.68 * PX, cz - 0.55 * PX, 1.36 * PX, 1.1 * PX);
        // Wheel tracks out of the bay.
        g.strokeStyle = "rgba(40,38,36,0.18)";
        g.lineWidth = 16;
        for (const dx of [-0.38, 0.38]) {
          g.beginPath();
          g.moveTo(cx + dx * PX, cz);
          g.bezierCurveTo(cx + dx * PX, cz + 260, cx + dx * PX + sx * 60, cz + 500, cx + dx * PX + sx * 140, H);
          g.stroke();
        }
      }
      // The floor drain, between the bays.
      const dx = m(0);
      const dz = mz(BACK_Z + 1.55);
      g.fillStyle = "rgba(60,58,55,0.35)";
      g.beginPath();
      g.arc(dx, dz, 62, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#4b4d4f";
      g.beginPath();
      g.arc(dx, dz, 42, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#1b1c1d";
      for (let k = -3; k <= 3; k++) g.fillRect(dx - 34, dz + k * 10 - 3, 68, 5);
      g.strokeStyle = "#7d8083";
      g.lineWidth = 5;
      g.beginPath();
      g.arc(dx, dz, 42, 0, Math.PI * 2);
      g.stroke();
    });
    const floor = box(ROOM_W, 0.06, ROOM_D, mat(0xffffff, { map: floorTex, roughness: 0.55, metalness: 0.02 }), 0, -0.03, 0);
    floor.name = "floor";
    // The corridor floor outside the open front, seen through the doorway.
    box(ROOM_W + 0.4, 0.06, 3, mat(0x6e6c68, { roughness: 0.8 }), 0, -0.035, ROOM_D / 2 + 1.5);
    box(ROOM_W + 0.4, 0.02, 0.12, mat(0x8d8f91, { metalness: 0.6, roughness: 0.4 }), 0, 0.005, ROOM_D / 2);

    // Painted concrete block: 400 x 200 blocks in running bond.
    const blockDraw = (g, W, H) => {
      const cols = 5;
      const rows = 10;
      const bw = W / cols;
      const bh = H / rows;
      g.fillStyle = "#8f8c86";
      g.fillRect(0, 0, W, H);
      for (let y = 0; y < rows; y++) {
        for (let c = -1; c <= cols; c++) {
          const x = c * bw + (y % 2 ? bw / 2 : 0);
          const tone = 214 + (r() - 0.5) * 14;
          g.fillStyle = `rgb(${tone},${tone - 3},${tone - 9})`;
          g.fillRect(x + 3, y * bh + 3, bw - 6, bh - 6);
          for (let k = 0; k < 60; k++) {
            g.fillStyle = `rgba(90,88,82,${0.15 + r() * 0.25})`;
            g.fillRect(x + 3 + r() * (bw - 8), y * bh + 3 + r() * (bh - 8), 1.5, 1.5);
          }
        }
      }
    };
    const blockTex = canvasTexture(512, 512, blockDraw);
    const wallMat = (w) => {
      const t = blockTex.clone();
      t.needsUpdate = true;
      t.repeat.set(w / 2, WALL_H / 2);
      return mat(0xffffff, { map: t, roughness: 0.88, bumpMap: t, bumpScale: 0.6 });
    };
    box(ROOM_W + 0.4, WALL_H, 0.2, wallMat(ROOM_W), 0, WALL_H / 2, BACK_Z - 0.1);
    for (const sx of [-1, 1]) {
      box(0.2, WALL_H, ROOM_D, wallMat(ROOM_D), sx * (ROOM_W / 2 + 0.1), WALL_H / 2, 0);
      // A grey painted base along the bottom of the wall, and a cut edge on top.
      box(0.02, 0.12, ROOM_D, mat(0x55585b, { roughness: 0.6 }), sx * (ROOM_W / 2 - 0.01), 0.06, 0);
      box(0.22, 0.04, ROOM_D, mat(0x4a4c4e), sx * (ROOM_W / 2 + 0.1), WALL_H + 0.02, 0);
    }
    box(ROOM_W, 0.12, 0.02, mat(0x55585b, { roughness: 0.6 }), 0, 0.06, BACK_Z + 0.01);
    // The floor above, cut away, that the chutes come down through.
    const slab = box(ROOM_W + 0.4, 0.28, 0.9, mat(0x76736d, { roughness: 0.95 }), 0, WALL_H + 0.14, BACK_Z + 0.35);
    slab.name = "slab";

    // Galvanized guard plates on the wall behind each cart.
    const galv = mat(0xb9bdc0, { metalness: 0.7, roughness: 0.45 });
    for (const sx of [-1, 1]) box(1.2, 1.0, 0.02, galv, sx * CART_X, 0.62, BACK_Z + 0.012);

    // The fluorescent strip light on the back wall between the chutes.
    box(1.25, 0.1, 0.14, mat(0xeeeeec, { roughness: 0.4 }), 0, WALL_H - 0.3, BACK_Z + 0.08);
    const lit = box(1.18, 0.05, 0.06, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeef4ff, emissiveIntensity: 2.2 }), 0, WALL_H - 0.36, BACK_Z + 0.1);
    lit.name = "tube";
    const glowTex = canvasTexture(256, 128, (g, W, H) => {
      const gr = g.createRadialGradient(W / 2, H / 2, 4, W / 2, H / 2, W / 2);
      gr.addColorStop(0, "rgba(240,246,255,0.55)");
      gr.addColorStop(1, "rgba(240,246,255,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
    });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.4), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.position.set(0, WALL_H - 0.45, BACK_Z + 0.02);
    S.add(glow);

    // The sprinkler main along the top of the back wall, a pendant head over
    // each chute and one in the middle, and its hangers.
    const red = mat(0xb3261e, { roughness: 0.45 });
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, ROOM_W, 16), red);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(0, WALL_H - 0.08, BACK_Z + 0.95);
    S.add(pipe);
    const brass = mat(0xc9a24a, { metalness: 0.8, roughness: 0.3 });
    for (const x of [-1.9, 0, 1.9]) {
      const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 10), red);
      drop.position.set(x, WALL_H - 0.16, BACK_Z + 0.95);
      S.add(drop);
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.05, 12), brass);
      head.position.set(x, WALL_H - 0.24, BACK_Z + 0.95);
      S.add(head);
    }

    // Signs: TRASH and RECYCLE on the wall outboard of each chute, and the
    // building's chute room rules between them.
    const tSign = sign(0.6, 0.32, (g, W, H) => {
      g.fillStyle = "#f4f3ee";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#1d1e20";
      g.fillRect(8, 8, W - 16, H - 16);
      g.fillStyle = "#ffffff";
      g.font = `900 ${H * 0.42}px Arial, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("TRASH", W / 2, H * 0.44);
      g.font = `600 ${H * 0.14}px Arial, sans-serif`;
      fitText(g, "BAGGED WASTE ONLY", W / 2, H * 0.78, W * 0.85);
    });
    tSign.position.set(-ROOM_W / 2 + 0.42, 1.75, BACK_Z + 0.012);
    S.add(tSign);
    const rSign = sign(0.6, 0.32, (g, W, H) => {
      g.fillStyle = "#f4f3ee";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#1f5fae";
      g.fillRect(8, 8, W - 16, H - 16);
      arrows(g, H * 0.42, H * 0.5, H * 0.52, "#ffffff");
      g.fillStyle = "#ffffff";
      g.font = `900 ${H * 0.3}px Arial, sans-serif`;
      g.textAlign = "left";
      g.textBaseline = "middle";
      g.fillText("RECYCLE", H * 0.78, H * 0.42);
      g.font = `600 ${H * 0.12}px Arial, sans-serif`;
      fitText(g, "CANS · BOTTLES · BOXES", H * 0.8, H * 0.74, W - H * 0.8 - 14);
    });
    rSign.position.set(ROOM_W / 2 - 0.42, 1.75, BACK_Z + 0.012);
    S.add(rSign);
    const rules = sign(0.5, 0.62, (g, W, H) => {
      g.fillStyle = "#fbfaf5";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#b3261e";
      g.fillRect(0, 0, W, H * 0.2);
      g.fillStyle = "#ffffff";
      g.font = `800 ${H * 0.085}px Arial, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("CHUTE ROOM", W / 2, H * 0.1);
      g.fillStyle = "#222";
      g.font = `600 ${H * 0.055}px Arial, sans-serif`;
      ["Bag all trash", "Break down boxes", "No bulk items", "Rinse recyclables", "Keep door closed"].forEach((s, k) => g.fillText(s, W / 2, H * (0.32 + k * 0.13)));
    });
    rules.position.set(0, 1.55, BACK_Z + 0.012);
    S.add(rules);
    // A fire extinguisher on the left wall.
    const ext = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.46, 20), mat(0xc0201a, { roughness: 0.35 }));
    ext.position.set(-ROOM_W / 2 + 0.1, 1.0, 1.4);
    S.add(ext);
    const extTop = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.1, 12), mat(0x222222, { metalness: 0.5 }));
    extTop.position.set(-ROOM_W / 2 + 0.1, 1.28, 1.4);
    S.add(extTop);
    // A hose bib and a yellow mop bucket in the right-hand corner.
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.32, 24), mat(0xf2c418, { roughness: 0.5 }));
    bucket.position.set(ROOM_W / 2 - 0.28, 0.24, 1.95);
    S.add(bucket);
    const wheelsB = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.08, 0.44), mat(0xe0b010));
    wheelsB.position.set(ROOM_W / 2 - 0.28, 0.06, 1.95);
    S.add(wheelsB);
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.18, 24), mat(0x6f6a55, { roughness: 0.15 }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(ROOM_W / 2 - 0.28, 0.37, 1.95);
    S.add(water);
    const mop = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.3, 8), mat(0x3a6fb0));
    mop.position.set(ROOM_W / 2 - 0.22, 0.85, 1.9);
    mop.rotation.z = 0.22;
    S.add(mop);
  }

  // A wheeled chute cart: open top, thick plastic walls, casters, a label
  // moulded on the front and a load already in it.
  buildCart(S, x, recycle, r, empty = false) {
    const g = new THREE.Group();
    g.position.set(x, 0, CART_Z);
    S.add(g);
    const W = 1.08;
    const D = 0.86;
    const B = 0.16; // the body's bottom, above the floor
    const H = CART_TOP - B;
    const color = recycle ? 0x1f5fae : 0x232527;
    const body = mat(color, { roughness: 0.55 });
    const front = canvasTexture(512, 400, (c, w, h) => {
      c.fillStyle = recycle ? "#1f5fae" : "#232527";
      c.fillRect(0, 0, w, h);
      // Moulded ribs and scuffs.
      c.fillStyle = "rgba(0,0,0,0.18)";
      c.fillRect(0, h * 0.08, w, 10);
      c.fillRect(0, h * 0.92, w, 10);
      for (let k = 0; k < 40; k++) {
        c.strokeStyle = `rgba(255,255,255,${0.04 + r() * 0.06})`;
        c.lineWidth = 1 + r() * 2;
        c.beginPath();
        const sx = r() * w;
        const sy = h * 0.4 + r() * h * 0.6;
        c.moveTo(sx, sy);
        c.lineTo(sx + (r() - 0.5) * 60, sy + (r() - 0.5) * 10);
        c.stroke();
      }
      c.fillStyle = "#ffffff";
      c.textAlign = "center";
      c.textBaseline = "middle";
      if (recycle) {
        arrows(c, w / 2, h * 0.38, 150, "#ffffff");
        c.font = `900 ${h * 0.17}px Arial, sans-serif`;
        c.fillText("RECYCLE", w / 2, h * 0.74);
      } else {
        c.font = `900 ${h * 0.22}px Arial, sans-serif`;
        c.fillText("TRASH", w / 2, h * 0.45);
        c.font = `700 ${h * 0.07}px Arial, sans-serif`;
        c.fillText("CHUTE CART · 2 YD", w / 2, h * 0.68);
      }
    });
    const faceMat = mat(0xffffff, { map: front, roughness: 0.55 });
    const add = (geo, m, px, py, pz) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(px, py, pz);
      g.add(o);
      return o;
    };
    const t = 0.05;
    add(new THREE.BoxGeometry(W, H, t), [body, body, body, body, faceMat, body], 0, B + H / 2, D / 2 - t / 2);
    add(new THREE.BoxGeometry(W, H, t), body, 0, B + H / 2, -D / 2 + t / 2);
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(t, H, D), body, (sx * (W - t)) / 2, B + H / 2, 0);
    add(new THREE.BoxGeometry(W, t, D), body, 0, B + t / 2, 0);
    // The rolled rim.
    const rim = mat(color, { roughness: 0.45 });
    for (const sz of [-1, 1]) add(new THREE.BoxGeometry(W + 0.06, 0.06, 0.08), rim, 0, CART_TOP - 0.02, (sz * (D - 0.02)) / 2);
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.08, 0.06, D + 0.06), rim, (sx * (W - 0.02)) / 2, CART_TOP - 0.02, 0);
    // Casters: a steel fork and a grey wheel at each corner.
    const steel = mat(0x8a8d90, { metalness: 0.75, roughness: 0.4 });
    const tyre = mat(0x2b2b2b, { roughness: 0.8 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        add(new THREE.BoxGeometry(0.1, 0.06, 0.1), steel, sx * (W / 2 - 0.1), B - 0.03, sz * (D / 2 - 0.1));
        const w = add(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 18), tyre, sx * (W / 2 - 0.1), 0.055, sz * (D / 2 - 0.1));
        w.rotation.z = Math.PI / 2;
      }
    }
    // A load already in it: bags in the trash, boxes and bottles in the
    // recycling, under a dark inside.
    add(new THREE.BoxGeometry(W - 2 * t, 0.02, D - 2 * t), mat(recycle ? 0x173f72 : 0x141516), 0, empty ? B + 0.06 : CART_TOP - 0.3, 0);
    // Under a clogged chute, nothing has come down: it's empty.
    if (empty) return { g, bump: 0 };
    const load = new THREE.Group();
    load.position.y = CART_TOP - 0.3;
    g.add(load);
    if (recycle) {
      const card = mat(0xa77b4f, { roughness: 0.9 });
      for (let k = 0; k < 4; k++) {
        const c = add(new THREE.BoxGeometry(0.5, 0.02, 0.38), card, (r() - 0.5) * 0.4, CART_TOP - 0.26 + k * 0.03, (r() - 0.5) * 0.3);
        c.rotation.set((r() - 0.5) * 0.4, r() * 3, (r() - 0.5) * 0.4);
      }
      for (let k = 0; k < 5; k++) {
        const b = add(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 12), mat(k % 2 ? 0x9fd3e8 : 0xc7cbd0, { roughness: 0.2, metalness: k % 2 ? 0 : 0.7 }), (r() - 0.5) * 0.7, CART_TOP - 0.18, (r() - 0.5) * 0.5);
        b.rotation.set(Math.PI / 2, 0, r() * 3);
      }
    } else {
      for (let k = 0; k < 4; k++) {
        const b = buildTrashBag(k === 2 ? 0xeeeeea : 0x1b1c1e, k + 1);
        b.scale.setScalar(0.62);
        b.position.set((k % 2 ? 0.22 : -0.22) + (r() - 0.5) * 0.08, 0.1, (k < 2 ? 0.17 : -0.17));
        b.rotation.z = (r() - 0.5) * 0.8;
        load.add(b);
      }
    }
    return { g, load, bump: 0 };
  }

  // A stainless chute down through the ceiling, ending in a hopper with its
  // discharge door propped open over the cart.
  buildChute(S, x, label, tint) {
    const brushed = canvasTexture(256, 256, (g, W, H) => {
      g.fillStyle = "#c9ccd0";
      g.fillRect(0, 0, W, H);
      for (let k = 0; k < 600; k++) {
        const v = 170 + Math.floor(((k * 97) % 70));
        g.strokeStyle = `rgba(${v},${v + 2},${v + 6},0.35)`;
        g.lineWidth = 1;
        const xx = (k * 53) % W;
        g.beginPath();
        g.moveTo(xx, 0);
        g.lineTo(xx + ((k % 7) - 3), H);
        g.stroke();
      }
    }, 2, 1);
    const steel = mat(0xffffff, { map: brushed, metalness: 0.82, roughness: 0.32 });
    const add = (geo, m, px, py, pz) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(px, py, pz);
      S.add(o);
      return o;
    };
    const z = CART_Z - 0.06;
    const top = WALL_H + 0.2;
    const bottom = 2.2;
    add(new THREE.CylinderGeometry(0.29, 0.29, top - bottom, 40), steel, x, (top + bottom) / 2, z);
    // Flanged joints along it, and the collar where it leaves the slab.
    for (const y of [2.42, 2.85]) add(new THREE.CylinderGeometry(0.31, 0.31, 0.035, 40), steel, x, y, z);
    add(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 40), mat(0x9a9da0, { metalness: 0.6, roughness: 0.5 }), x, WALL_H - 0.02, z);
    // The hopper: a square box, sloped in at the top to the round chute.
    add(new THREE.CylinderGeometry(0.3, 0.42, 0.14, 4, 1), steel, x, bottom - 0.05, z).rotation.y = Math.PI / 4;
    add(new THREE.BoxGeometry(0.62, 0.46, 0.62), steel, x, bottom - 0.35, z);
    // Its label, stencilled on the front.
    const plate = sign(0.46, 0.13, (g, W, H) => {
      g.fillStyle = tint === 0x1f5fae ? "#1f5fae" : "#1d1e20";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#fff";
      g.font = `900 ${H * 0.62}px Arial, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(label, W / 2, H * 0.54);
    });
    plate.position.set(x, bottom - 0.26, z + 0.312);
    S.add(plate);
    // The discharge door: hinged along the top of the opening at the
    // hopper's bottom, swung down and out over the cart.
    const pivot = new THREE.Group();
    pivot.position.set(x, bottom - 0.58, z + 0.31);
    S.add(pivot);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.02, 0.42), steel);
    door.position.set(0, 0, -0.21);
    pivot.add(door);
    pivot.rotation.x = -0.45;
    // Straps holding it to the wall.
    for (const y of [2.3, 2.75]) add(new THREE.BoxGeometry(0.06, 0.05, 0.32), mat(0x6d7073, { metalness: 0.6 }), x, y, BACK_Z + 0.16);
    return { x, z, low: bottom - 0.58, pivot, steel };
  }

  // The hallway side of the door the loader opens, held in front of the
  // camera during the intro: a beige corridor wall, a painted metal door
  // with a TRASH ROOM plate, which swings open before we step through.
  buildPortal(S) {
    const g = new THREE.Group();
    g.visible = false;
    S.add(g);
    const DW = 0.95;
    const DH = 2.1;
    const y0 = -1.2; // the threshold, below the middle of the screen
    const wallMat = mat(0xe6dac4, { roughness: 0.9 });
    new THREE.TextureLoader().load(BASE + "assets/tex/Plaster001_Color.jpg", (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(4, 4);
      wallMat.map = t;
      wallMat.needsUpdate = true;
    });
    const add = (geo, m, x, y, z, parent = g) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      parent.add(o);
      return o;
    };
    const big = 12;
    add(new THREE.BoxGeometry(big, big, 0.1), wallMat, -big / 2 - DW / 2, 0, -0.05);
    add(new THREE.BoxGeometry(big, big, 0.1), wallMat, big / 2 + DW / 2, 0, -0.05);
    add(new THREE.BoxGeometry(DW, big, 0.1), wallMat, 0, y0 + DH + big / 2, -0.05);
    // The corridor carpet below the threshold, and the baseboard.
    const carpet = canvasTexture(256, 256, (c, w, h) => {
      c.fillStyle = "#4a3d4a";
      c.fillRect(0, 0, w, h);
      for (let k = 0; k < 8; k++) {
        for (let j = 0; j < 8; j++) {
          c.fillStyle = (k + j) % 2 ? "rgba(120,96,70,0.35)" : "rgba(30,24,34,0.3)";
          c.fillRect(k * 32 + 6, j * 32 + 6, 20, 20);
        }
      }
    }, 8, 4);
    add(new THREE.BoxGeometry(big * 2, big, 0.12), mat(0xffffff, { map: carpet, roughness: 1 }), 0, y0 - big / 2, -0.04);
    const trim = mat(0xf6f3ec, { roughness: 0.45 });
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(big, 0.14, 0.14), trim, sx * (big / 2 + DW / 2 + 0.06), y0 + 0.07, 0.03);
    // The casing round the door.
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.09, DH + 0.09, 0.04), trim, sx * (DW / 2 + 0.045), y0 + DH / 2 + 0.045, 0.02);
    add(new THREE.BoxGeometry(DW + 0.18, 0.09, 0.04), trim, 0, y0 + DH + 0.045, 0.02);
    // The door, hung from its left edge.
    const hinge = new THREE.Group();
    hinge.position.set(-DW / 2, y0 + DH / 2, -0.02);
    g.add(hinge);
    const paint = mat(0x5d6873, { roughness: 0.4, metalness: 0.25 });
    add(new THREE.BoxGeometry(DW, DH, 0.045), paint, DW / 2, 0, 0, hinge);
    for (const y of [0.45, -0.45]) add(new THREE.BoxGeometry(DW - 0.24, 0.7, 0.01), mat(0x56616b, { roughness: 0.45, metalness: 0.25 }), DW / 2, y, 0.026, hinge);
    const chrome = mat(0xd8dadc, { metalness: 0.9, roughness: 0.2 });
    add(new THREE.BoxGeometry(DW - 0.04, 0.22, 0.008), chrome, DW / 2, -DH / 2 + 0.13, 0.027, hinge);
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.04, 16), chrome, DW - 0.1, -0.05, 0.04, hinge).rotation.x = Math.PI / 2;
    add(new THREE.BoxGeometry(0.15, 0.025, 0.03), chrome, DW - 0.16, -0.05, 0.06, hinge);
    const plate = sign(0.42, 0.14, (c, w, h) => {
      c.fillStyle = "#1f2226";
      c.fillRect(0, 0, w, h);
      c.strokeStyle = "#d8d2c0";
      c.lineWidth = 6;
      c.strokeRect(8, 8, w - 16, h - 16);
      c.fillStyle = "#f2ede0";
      c.font = `800 ${h * 0.46}px Arial, sans-serif`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      fitText(c, "TRASH ROOM", w / 2, h * 0.54, w * 0.82);
    });
    plate.position.set(DW / 2, 0.35, 0.034);
    hinge.add(plate);
    // A warm hallway sconce beside the door.
    add(new THREE.BoxGeometry(0.14, 0.24, 0.06), new THREE.MeshStandardMaterial({ color: 0xfff2d8, emissive: 0xffd9a0, emissiveIntensity: 1.2 }), DW / 2 + 0.45, y0 + 1.75, 0.03);
    const lamp = new THREE.PointLight(0xffe2b8, 3, 3, 1.5);
    lamp.position.set(0, y0 + 1.6, 1.0);
    g.add(lamp);
    return { g, hinge };
  }

  // Things left on the floor, made in code (or the scanned box).
  made(p, r) {
    const g = new THREE.Group();
    const add = (geo, m, x, y, z) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      g.add(o);
      return o;
    };
    const cardboard = (w, h, print = true) =>
      canvasTexture(256, 256 * (h / w), (c, W, H) => {
        c.fillStyle = "#b08353";
        c.fillRect(0, 0, W, H);
        for (let k = 0; k < 400; k++) {
          c.fillStyle = `rgba(${90 + r() * 60},${60 + r() * 40},30,${0.1 + r() * 0.15})`;
          c.fillRect(r() * W, r() * H, 2, 2);
        }
        c.fillStyle = "rgba(200,170,110,0.75)";
        c.fillRect(W * 0.45, 0, W * 0.1, H);
        if (print) {
          c.strokeStyle = "rgba(40,30,20,0.6)";
          c.lineWidth = 4;
          c.strokeRect(W * 0.1, H * 0.12, W * 0.28, H * 0.3);
          c.fillStyle = "rgba(40,30,20,0.6)";
          c.font = `700 ${W * 0.07}px Arial`;
          c.fillText("THIS SIDE UP", W * 0.6, H * 0.8);
        }
      });
    if (p.make === "bag" || p.make === "bagTipped") {
      const bag = buildTrashBag(p.color, Math.floor(r() * 6));
      bag.scale.setScalar(1.05);
      bag.position.y = 0.27 * 1.05;
      if (p.make === "bagTipped") {
        // Fallen over and split: a few things spilling out of it.
        bag.rotation.z = 1.35;
        bag.position.set(0, 0.24, 0);
        g.add(bag);
        for (let k = 0; k < 4; k++) {
          const s = add(new THREE.IcosahedronGeometry(0.05 + r() * 0.04, 0), mat([0xf2efe6, 0xd34b3b, 0x8d6e48, 0xe9d36a][k], { roughness: 0.85, flatShading: true }), 0.48 + r() * 0.3, 0.05, (r() - 0.5) * 0.4);
          s.scale.y = 0.6;
        }
        return g;
      }
      g.add(bag);
      // A second, smaller bag slumped against the first.
      if (r() < 0.6) {
        const b2 = buildTrashBag(p.color, Math.floor(r() * 6));
        b2.scale.setScalar(0.8);
        b2.position.set(0.42, 0.27 * 0.8, 0.12);
        b2.rotation.z = -0.25;
        g.add(b2);
      }
      return g;
    }
    if (p.make === "box") {
      const n = 1 + (r() < 0.6 ? 1 : 0);
      const turn = r();
      return Promise.all(Array.from({ length: n }, () => prop("cardboard_box_01", 0.55))).then((ones) => {
        ones.forEach((one, k) => {
          one.position.set(k * 0.18, k * 0.38, k * 0.05);
          one.rotation.y = turn * 2 + k * 0.7;
          g.add(one);
        });
        return g;
      });
    }
    if (p.make === "flat") {
      // Boxes broken down and left in a slipping pile.
      for (let k = 0; k < 3; k++) {
        const w = 0.85 - k * 0.1;
        const d = 0.6 - k * 0.05;
        const tex = cardboard(w, d, k === 2);
        const s = add(new THREE.BoxGeometry(w, 0.018, d), mat(0xffffff, { map: tex, roughness: 0.9 }), (r() - 0.5) * 0.15, 0.01 + k * 0.02, (r() - 0.5) * 0.15);
        s.rotation.y = (r() - 0.5) * 0.6;
      }
      return g;
    }
    if (p.make === "pizza") {
      const top = canvasTexture(256, 256, (c, W, H) => {
        c.fillStyle = "#f1ece0";
        c.fillRect(0, 0, W, H);
        c.fillStyle = "#c8362b";
        c.beginPath();
        c.arc(W / 2, H / 2, W * 0.32, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#f1ece0";
        c.font = `900 ${W * 0.14}px Georgia, serif`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText("PIZZA", W / 2, H / 2);
        c.fillStyle = "rgba(150,110,40,0.35)";
        c.beginPath();
        c.ellipse(W * 0.75, H * 0.75, 30, 22, 0.4, 0, Math.PI * 2);
        c.fill();
      });
      const side = mat(0xe2dccd, { roughness: 0.9 });
      for (let k = 0; k < 2; k++) {
        const b = add(new THREE.BoxGeometry(0.42, 0.045, 0.42), [side, side, mat(0xffffff, { map: top, roughness: 0.85 }), side, side, side], k * 0.07, 0.023 + k * 0.046, k * 0.05);
        b.rotation.y = k * 0.35;
      }
      return g;
    }
    if (p.make === "litter") {
      // Crumpled paper, a coffee cup on its side, a chip bag.
      const paper = mat(0xf3f1ea, { roughness: 0.95, flatShading: true });
      for (let k = 0; k < 4; k++) {
        const ball = add(new THREE.IcosahedronGeometry(0.07, 1), paper, (r() - 0.5) * 0.5, 0.06, (r() - 0.5) * 0.45);
        const pos = ball.geometry.attributes.position;
        for (let v = 0; v < pos.count; v++) pos.setXYZ(v, pos.getX(v) * (0.8 + r() * 0.4), pos.getY(v) * (0.8 + r() * 0.4), pos.getZ(v) * (0.8 + r() * 0.4));
        ball.geometry.computeVertexNormals();
      }
      const cup = add(new THREE.CylinderGeometry(0.05, 0.038, 0.16, 18), mat(0xffffff, { roughness: 0.6 }), 0.12, 0.05, 0.1);
      cup.rotation.z = Math.PI / 2;
      cup.rotation.y = r() * 3;
      const sleeve = add(new THREE.CylinderGeometry(0.048, 0.044, 0.06, 18), mat(0x8a5a34, { roughness: 0.9 }), 0, 0, 0);
      cup.add(sleeve);
      sleeve.position.set(0, 0, 0);
      const chips = add(new THREE.SphereGeometry(0.12, 16, 10), mat(0xe0a12a, { metalness: 0.5, roughness: 0.3 }), -0.15, 0.025, -0.12);
      chips.scale.set(1.0, 0.2, 1.4);
      return g;
    }
    if (p.make === "takeout") {
      // A plastic grocery bag of trash and a foam clamshell.
      const bag = buildTrashBag(0xf5f5f2, Math.floor(r() * 6));
      bag.scale.setScalar(0.62);
      bag.position.y = 0.27 * 0.62;
      g.add(bag);
      const foam = mat(0xf7f6f1, { roughness: 0.75 });
      const shell = add(new THREE.BoxGeometry(0.24, 0.07, 0.22), foam, 0.28, 0.035, 0.1);
      shell.rotation.y = 0.5;
      const lid = add(new THREE.BoxGeometry(0.24, 0.02, 0.22), foam, 0.28, 0.12, -0.04);
      lid.rotation.set(-0.9, 0.5, 0);
      return g;
    }
    if (p.make === "bottles") {
      // Plastic bottles, a couple lying down, and a milk jug.
      const label = [0x2a7fd4, 0x2fae5c, 0xd93b2f];
      for (let k = 0; k < 3; k++) {
        const b = new THREE.Group();
        const glassy = new THREE.MeshPhysicalMaterial({ color: 0xcfe8f2, roughness: 0.12, transmission: 0.6, thickness: 0.02, transparent: true, opacity: 0.75 });
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.2, 16), glassy);
        b.add(body);
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.04, 0.05, 16), glassy);
        neck.position.y = 0.125;
        b.add(neck);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.02, 12), mat(label[k], { roughness: 0.4 }));
        cap.position.y = 0.16;
        b.add(cap);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.07, 16), mat(label[k], { roughness: 0.5 }));
        b.add(band);
        if (k < 2) {
          b.rotation.z = Math.PI / 2;
          b.rotation.y = r() * 3;
          b.position.set((r() - 0.5) * 0.4, 0.04, (k - 0.5) * 0.25);
        } else b.position.set(-0.2, 0.1, 0.12);
        g.add(b);
      }
      const jug = add(new THREE.BoxGeometry(0.15, 0.22, 0.15), mat(0xf2f1ea, { roughness: 0.4 }), 0.22, 0.11, -0.05);
      jug.rotation.y = 0.4;
      add(new THREE.CylinderGeometry(0.025, 0.025, 0.03, 12), mat(0xd93b2f), 0.22, 0.235, -0.05);
      return g;
    }
    if (p.make === "cans") {
      const look = [0xc8202a, 0xc9ced3, 0x1d6b3a, 0x1f4aa0, 0xc8202a];
      for (let k = 0; k < 5; k++) {
        const can = add(new THREE.CylinderGeometry(0.033, 0.033, 0.12, 18), mat(look[k], { metalness: 0.65, roughness: 0.3 }), (r() - 0.5) * 0.45, 0.06, (r() - 0.5) * 0.4);
        const top = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.005, 18), mat(0xd5d8dc, { metalness: 0.9, roughness: 0.25 }));
        top.position.y = 0.062;
        can.add(top);
        if (k % 2) {
          can.rotation.z = Math.PI / 2;
          can.rotation.y = r() * 3;
          can.position.y = 0.033;
        }
        if (k === 4) can.scale.y = 0.45; // stamped flat
      }
      return g;
    }
    if (p.make === "glass") {
      const tones = [0x2f6b2e, 0x6a3b12, 0x2f6b2e];
      for (let k = 0; k < 3; k++) {
        const b = new THREE.Group();
        const glass = new THREE.MeshPhysicalMaterial({ color: tones[k], roughness: 0.08, metalness: 0.1, clearcoat: 1, transparent: true, opacity: 0.88 });
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.2, 18), glass);
        b.add(body);
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.036, 0.1, 18), glass);
        neck.position.y = 0.15;
        b.add(neck);
        const lab = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.08, 18), mat(0xefe3c2, { roughness: 0.8 }));
        b.add(lab);
        b.rotation.z = Math.PI / 2;
        b.rotation.y = k * 0.9 + r();
        b.position.set((k - 1) * 0.16, 0.038, (r() - 0.5) * 0.3);
        g.add(b);
      }
      return g;
    }
    if (p.make === "spill") {
      // A wet, dirty puddle leaking from a bag that was set down here.
      const tex = canvasTexture(256, 256, (c, W, H) => {
        c.clearRect(0, 0, W, H);
        for (let k = 0; k < 9; k++) {
          const x = W / 2 + (r() - 0.5) * W * 0.45;
          const y = H / 2 + (r() - 0.5) * H * 0.45;
          const rad = W * (0.12 + r() * 0.14);
          const gr = c.createRadialGradient(x, y, rad * 0.4, x, y, rad);
          gr.addColorStop(0, "rgba(74,66,48,0.6)");
          gr.addColorStop(0.8, "rgba(70,60,42,0.5)");
          gr.addColorStop(1, "rgba(70,60,42,0)");
          c.fillStyle = gr;
          c.beginPath();
          c.arc(x, y, rad, 0, Math.PI * 2);
          c.fill();
        }
      });
      const puddle = add(new THREE.PlaneGeometry(0.95, 0.75), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.05, metalness: 0.2, depthWrite: false }), 0, 0.008, 0);
      puddle.rotation.x = -Math.PI / 2;
      return g;
    }
    return g;
  }

  // The room in view, whatever shape the screen: from up front and above,
  // looking down at the floor and the chutes. A tall screen looks down more
  // steeply and lets the side walls go off the edges.
  frame(camera, aspect) {
    const tall = aspect < 0.9;
    const dir = (tall ? new THREE.Vector3(0, 0.74, 0.67) : new THREE.Vector3(0, 0.66, 0.75)).normalize();
    const target = tall ? new THREE.Vector3(0, 0.55, 0.05) : new THREE.Vector3(0, 0.9, -0.05);
    const pts = [];
    const fx = tall ? 1.95 : ROOM_W / 2;
    for (const x of [-1, 1]) pts.push(new THREE.Vector3(x * fx, 0, ROOM_D / 2), new THREE.Vector3(x * fx, 0, -ROOM_D / 2));
    for (const x of [-1, 1]) pts.push(new THREE.Vector3(x * (tall ? 1.5 : ROOM_W / 2), WALL_H, BACK_Z));
    const fits = (d) => {
      camera.position.copy(target).addScaledVector(dir, d);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      return pts.every((p) => {
        const v = p.clone().project(camera);
        return Math.abs(v.x) < 0.98 && Math.abs(v.y) < 0.94;
      });
    };
    // As close as it can be with all of it in, then slid so it sits in the
    // middle of the screen, a few times over.
    for (let pass = 0; pass < 4; pass++) {
      let lo = 2;
      let hi = 40;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) hi = mid;
        else lo = mid;
      }
      fits(hi);
      const ys = pts.map((p) => p.clone().project(camera).y);
      const off = (Math.max(...ys) + Math.min(...ys)) / 2;
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      const half = hi * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      target.addScaledVector(up, off * half * 0.9);
    }
    this.home = { pos: camera.position.clone(), quat: camera.quaternion.clone(), dir: dir.clone().negate() };
  }

  // The intro: the hallway door swings open, then the camera steps in
  // through it to where it plays from.
  intro(t) {
    const cam = this.cut.camera;
    if (!this.home) return;
    const end = this.cut.spec.intro;
    const open = smooth(clamp01(t / DOOR_OPEN));
    const step = smooth(clamp01((t - DOOR_OPEN * 0.7) / (end - DOOR_OPEN * 0.7)));
    // Step back along the view from the playing spot, and in again.
    cam.position.copy(this.home.pos).addScaledVector(this.home.dir, -(1 - step) * 1.2);
    cam.quaternion.copy(this.home.quat);
    cam.updateMatrixWorld();
    const d = 2.9 - step * 3.4;
    const { g, hinge } = this.portal;
    g.visible = d > 0.12;
    if (!g.visible) return;
    const aspect = cam.aspect;
    // The doorway fills most of the height on any screen.
    const fit = Math.min(1, (aspect * 2 * 2.9 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) / 1.3);
    g.position.copy(cam.position).addScaledVector(this.home.dir, d / fit);
    g.quaternion.copy(cam.quaternion);
    hinge.rotation.y = open * 1.85;
  }

  // How many of the clog's stages are done, from the bits.
  stagesIn(got) {
    return bitsIn((got >> this.nf) & ((1 << STAGES) - 1));
  }

  floorDone(got) {
    return (got & ((1 << this.nf) - 1)) === (1 << this.nf) - 1;
  }

  // Where the broom stands (base, on the floor) and so where its handle
  // reaches: into the hopper's mouth when it is close enough.
  poseBroom(base, jiggle) {
    const b = this.broom;
    const to = this.mouth.clone().sub(base);
    const dist = to.length();
    b.reach = dist <= BROOM_L + 0.05;
    const dir = to.normalize();
    // Out of reach it leans at most 55 degrees towards the chute.
    const tilt = Math.acos(dir.y);
    if (tilt > 0.96) {
      const h = Math.hypot(dir.x, dir.z);
      dir.set((dir.x / h) * Math.sin(0.96), Math.cos(0.96), (dir.z / h) * Math.sin(0.96));
    }
    if (jiggle) dir.add(new THREE.Vector3((Math.random() - 0.5) * jiggle, 0, (Math.random() - 0.5) * jiggle)).normalize();
    const len = b.reach ? dist + 0.14 : BROOM_L;
    b.g.position.copy(base);
    b.g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    b.shaft.scale.y = len;
    b.cap.position.y = len;
    b.blob.position.set(base.x + dir.x * 0.3, 0.008, base.z + dir.z * 0.3);
  }

  // Something drops out of the hopper into the cart below.
  drop(obj, delay = 0) {
    const ch = this.clog.ch;
    this.scene.attach(obj);
    const cart = this.carts[this.clogSide];
    const c = this.clog;
    // It lands on the pile: its bottom on what's already in there, inside
    // the cart's walls.
    const bb = new THREE.Box3().setFromObject(obj);
    const mid = bb.getCenter(new THREE.Vector3());
    const half = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const room = (w) => Math.max(0, w - 0.06);
    const floor = Math.min(CART_TOP - 0.2 - half.y, 0.24 + c.fill * 0.07);
    const land = new THREE.Vector3(
      ch.x + (Math.random() - 0.5) * 2 * room(0.5 - half.x) + (obj.position.x - mid.x),
      floor + (obj.position.y - bb.min.y),
      CART_Z + (Math.random() - 0.5) * 2 * room(0.4 - half.z) + (obj.position.z - mid.z),
    );
    c.fill++;
    obj.visible = delay <= 0;
    this.falling.push({ obj, v: new THREE.Vector3((land.x - obj.position.x) * 1.5, 0.4, (land.z - obj.position.z) * 1.5), land, delay, spin: (Math.random() - 0.5) * 8, cart });
  }

  // What still has to go (the floor, then the clog), for the borders the
  // cut draws round them.
  targets() {
    const got = this.cut.got;
    const out = this.items.filter((it) => it.ready && it.gone === null && !((got >> it.i) & 1)).map((it) => it.g);
    if (this.stagesIn(got) < STAGES) out.push(this.clog.jam);
    return out;
  }

  update(dt, view) {
    const t = view.t;
    // Which floor thing the loader is holding, as the big screen hears it.
    const bigHeld = !this.cut.play && view.aim?.length === 3 && view.aim[2] >= 10 ? view.aim[2] - 10 : null;
    this.intro(t);
    this.hintTick(dt, view);
    const got = view.got;
    const floorDone = this.floorDone(got);
    // Phase one: cleared things are whisked away out of the door.
    for (const it of this.items) {
      const cleared = (got >> it.i) & 1;
      if (cleared && it.gone === null && it.ready) {
        it.gone = 0;
        it.from = it.g.position.clone();
        this.spark(it.box.getCenter(new THREE.Vector3()), 0xd7ff3a);
        if (it.blob) it.blob.visible = false;
        for (const m of it.mats) if (m.emissive) m.emissive.setRGB(0.25, 0.55, 0.05);
      }
      if (it.gone !== null && it.g.visible) {
        it.gone += dt / 0.55;
        const k = smooth(clamp01(it.gone));
        if (it.p.make === "spill") {
          it.g.scale.setScalar(1 - k * 0.8);
          for (const m of it.mats) m.opacity = 1 - k;
        } else {
          it.g.position.lerpVectors(it.from, EXIT, k);
          it.g.position.y = it.from.y + (EXIT.y - it.from.y) * k + Math.sin(k * Math.PI) * 0.6;
          it.g.rotation.y += dt * 9 * k;
          it.g.scale.set(1 - k * 0.9, 1 - k * 0.6, 1 - k * 0.9);
        }
        if (it.gone >= 1) it.g.visible = false;
      } else if (it.ready && it.gone === null) {
        // Held: it rides the finger, lit up; the big screen follows the
        // phone's aim, which says which thing is held (see touch).
        const held = this.cut.play ? this.drag?.it === it : bigHeld === it.i;
        if (!this.cut.play && held) it.g.position.lerp(new THREE.Vector3(view.aim[0], it.g.position.y, view.aim[1]), 1 - Math.exp(-dt * 16));
        if (held) it.wasHeld = true;
        else if (it.wasHeld) {
          // Let go short of the door: back where it was.
          it.g.position.lerp(it.base, 1 - Math.exp(-dt * 9));
          if (it.g.position.distanceTo(it.base) < 0.01) {
            it.g.position.copy(it.base);
            it.wasHeld = false;
            it.hitBox = null;
          }
        }
        it.glow = (it.glow ?? 0) + ((held ? 1 : 0) - (it.glow ?? 0)) * Math.min(1, dt * 12);
        for (const m of it.mats) if (m.emissive) m.emissive.setRGB(0.25 * it.glow, 0.55 * it.glow, 0.05 * it.glow);
        it.g.position.y = it.base.y + (held ? 0.12 + Math.sin(t * 9) * 0.02 : Math.max(0, it.g.position.y - it.base.y - dt));
        if (it.blob) {
          it.blobOff ??= new THREE.Vector3(it.blob.position.x - it.base.x, 0, it.blob.position.z - it.base.z);
          it.blob.position.x = it.g.position.x + it.blobOff.x;
          it.blob.position.z = it.g.position.z + it.blobOff.z;
        }
      }
    }

    // Phase two: the clog. Each stage the bits report shakes a piece loose;
    // the last brings the whole lot down.
    const c = this.clog;
    const stage = this.stagesIn(got);
    while (c.shown < stage) {
      const s = c.shown++;
      c.shake = 1;
      this.spark(this.mouth, 0xd7ff3a);
      if (s < STAGES - 1) {
        this.drop(c.pieces[s]);
        c.jam.position.y += 0.05; // what's left rides up a little
      } else {
        // Free: the core, the bag up the chute and the backlog behind it
        // all come down into the cart.
        this.drop(c.pieces[STAGES - 1]);
        c.stuck.position.set(c.ch.x, c.ch.low - 0.1, c.ch.z);
        this.drop(c.stuck, 0.12);
        for (let k = 0; k < 6; k++) {
          const bag = buildTrashBag(c.bagColor(k), k);
          bag.scale.setScalar(0.55);
          bag.position.set(c.ch.x + (Math.random() - 0.5) * 0.1, c.ch.low - 0.05, c.ch.z);
          bag.rotation.set(Math.random() * 3, Math.random() * 3, 0);
          this.scene.add(bag);
          this.drop(bag, 0.25 + k * 0.13);
        }
        c.freed = 0;
      }
    }
    // The jam shudders while it is worked, and with each stage.
    // The broom can be used any time; the floor can be cleared in any order
    // too. The phone marks broom moves with a third number in the aim.
    const broomAim = view.aim && view.aim[2] === 1;
    if (broomAim) this.broomSeen = true;
    const broomOut = floorDone || this.broom.touched || this.broomSeen;
    const bigAim = !this.cut.play && broomAim ? view.aim : null;
    let act = this.cut.play ? (this.act ?? 0) : 0;
    if (bigAim) {
      const a = new THREE.Vector3(bigAim[0], 0, bigAim[1]);
      if (this.lastAim && this.broom.reach) act = Math.max(act, clamp01(a.distanceTo(this.lastAim) * 6));
      this.lastAim = a;
      this.broom.at.lerp(a, 1 - Math.exp(-dt * 14));
      this.bigAct = Math.max((this.bigAct ?? 0) - dt * 3, act);
      act = this.bigAct;
    } else if (!this.cut.play) act = this.bigAct = Math.max(0, (this.bigAct ?? 0) - dt * 3);
    this.act = Math.max(0, (this.act ?? 0) - dt * 4);
    c.shake = Math.max(0, c.shake - dt * 2.5);
    const sh = stage < STAGES ? Math.max(act * 0.6, c.shake) : 0;
    c.jam.position.x = c.ch.x + (Math.random() - 0.5) * sh * 0.07;
    c.jam.position.z = c.ch.z + (Math.random() - 0.5) * sh * 0.05;
    c.stuck.rotation.z = 0.2 + (stage < STAGES ? Math.sin(t * 40) * sh * 0.12 : 0);
    if (stage < STAGES) c.tagPivot.rotation.z = Math.sin(t * 3) * 0.12 + Math.sin(t * 31) * sh * 0.4;
    else if (c.tag.visible) {
      // The tag drops off and is gone.
      c.tagPivot.position.y -= dt * 3;
      c.tagPivot.rotation.z += dt * 6;
      if (c.tagPivot.position.y < CART_TOP) c.tag.visible = false;
    }
    // The meter: stages done, plus the phone's own work towards the next.
    const want = this.cut.play ? Math.max(stage / STAGES, Math.min((stage + 1) / STAGES - 0.02, c.work / (STAGE_PX * STAGES))) : stage / STAGES;
    c.show += (want - c.show) * (1 - Math.exp(-dt * 10));
    if (c.freed !== undefined) c.freed += dt;
    c.meterG.visible = broomOut && (stage < STAGES || c.freed < 0.6);
    if (c.meterG.visible) {
      c.meterG.quaternion.copy(this.cut.camera.quaternion);
      const th = Math.max(0.001, c.show * Math.PI * 2);
      if (Math.abs(th - (c.th ?? 0)) > 0.005) {
        c.th = th;
        c.meter.geometry.dispose();
        c.meter.geometry = new THREE.RingGeometry(0.4, 0.47, 48, 1, Math.PI / 2 - th, th);
      }
    }

    // The broom: leaning in the corner until the floor is clear, then
    // wherever the loader drags it.
    const b = this.broom;
    if (!broomOut) {
      b.g.position.set(-ROOM_W / 2 + 0.25, 0, 1.95);
      b.g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-0.22, 1, 0.05).normalize());
      b.shaft.scale.y = 1.6;
      b.cap.position.y = 1.6;
      b.blob.position.set(-ROOM_W / 2 + 0.35, 0.008, 1.95);
      b.reach = false;
    } else this.poseBroom(b.at, b.reach && stage < STAGES ? act * 0.05 : 0);
    // Until it's picked up it glows, to say "use me".
    const idle = (floorDone || t > 6) && stage < STAGES && !b.touched && !this.broomSeen;
    const glow = idle ? 0.5 + 0.5 * Math.sin(t * 8) : 0;
    for (const m of b.mats) m.emissive.setRGB(0.25 * glow, 0.5 * glow, 0.05 * glow);
    c.spot.visible = broomOut && stage < STAGES && !b.reach;
    c.spot.material.opacity = 0.5 + 0.35 * Math.sin(t * 6);

    // Things falling into the cart.
    for (const f of this.falling) {
      if (f.done) continue;
      if (f.delay > 0) {
        f.delay -= dt;
        f.obj.visible = f.delay <= 0;
        continue;
      }
      f.v.y -= 9.8 * dt;
      f.obj.position.addScaledVector(f.v, dt);
      f.obj.rotation.x += f.spin * dt;
      if (f.obj.position.y <= f.land.y) {
        f.obj.position.copy(f.land);
        f.done = true;
        f.cart.bump = 1;
      }
    }
    for (const cart of Object.values(this.carts)) {
      if (cart.bump <= 0) continue;
      cart.bump = Math.max(0, cart.bump - dt * 3);
      const s = Math.sin((1 - cart.bump) * Math.PI * 3) * cart.bump;
      cart.g.scale.set(1 + s * 0.03, 1 - s * 0.05, 1 + s * 0.03);
      cart.g.rotation.z = s * 0.03;
    }
    // The brush: where the loader's finger is, on the big screen, while
    // they rub the floor clear.
    const aim = this.cut.play || broomAim || bigHeld !== null ? null : view.aim;
    this.brush.visible = !!aim && view.end === null;
    if (aim) {
      this.brush.position.set(aim[0], 0.05, aim[1]);
      this.brush.scale.setScalar(1 + Math.sin(t * 14) * 0.06);
    }
    for (const s of this.sparks) {
      s.t += dt;
      const k = s.t / 0.5;
      s.mesh.scale.setScalar(0.4 + k * 2.0);
      s.mesh.material.opacity = Math.max(0, 0.8 * (1 - k));
      s.mesh.visible = k < 1;
    }
  }

  spark(at, color) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.48, 40), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(at.x, at.y > 0.5 ? at.y : 0.06, at.z);
    this.scene.add(mesh);
    this.sparks.push({ mesh, t: 0 });
  }

  // A finger on the screen. While there is mess on the floor, rubbing over
  // a thing clears it, as in trash out. Then it drags the broom, and
  // wiggling it with the handle up in the chute works the clog loose.
  // A stroke that starts on something on the floor picks it up, to drag
  // out of the door; one that starts anywhere else takes the broom. Either
  // can come first.
  touch(ndc, px, down) {
    const cam = this.cut.camera;
    let floor = null;
    if (ndc) {
      this.ray.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), cam);
      floor = this.ray.ray.intersectPlane(this.floor, new THREE.Vector3());
    }
    const got = this.cut.got;
    if (down && !this.stroke) {
      const onThing = this.under();
      this.stroke = onThing ? "drag" : this.stagesIn(got) < STAGES ? "broom" : "none";
      if (onThing && floor) this.drag = { it: onThing, off: onThing.g.position.clone().sub(floor).setY(0), v: new THREE.Vector3(), at: performance.now() / 1000, last: floor.clone() };
    }
    const stroke = this.stroke;
    if (!down) this.stroke = null;
    if (stroke === "broom" && down) {
      if (!floor) return;
      const at = new THREE.Vector3(Math.max(-2.2, Math.min(2.2, floor.x)), 0, Math.max(BROOM_Z, Math.min(2.1, floor.z)));
      const b = this.broom;
      b.at.copy(at);
      b.touched = true;
      this.cut.aim(at, 1);
      this.poseBroom(at, 0);
      const stage = this.stagesIn(got);
      if (!b.reach || !px || stage >= STAGES) return;
      const c = this.clog;
      c.work = Math.max(c.work, stage * STAGE_PX) + px;
      this.act = 1;
      // The bristles scrape as the broom works, a burst at most every 70 ms.
      const now = performance.now();
      if (now - (this.scrapedAt ?? 0) > 70) {
        this.scrapedAt = now;
        sfx.scrape(px / 40);
      }
      if (c.work >= (stage + 1) * STAGE_PX) {
        this.cut.clear(this.nf + stage);
        // A knock as the jam gives; the crash down the chute as it lets go.
        if (stage + 1 === STAGES) sfx.unclog();
        else sfx.thunk();
      }
      return;
    }
    const d = this.drag;
    if (stroke !== "drag" || !d) {
      if (!down) this.cut.aim(null);
      return;
    }
    // Holding a floor thing: it follows the finger. Out of the door (the
    // front of the room, nearest the camera) when it's dragged there or
    // flicked that way; back where it was if it's let go short.
    const it = d.it;
    const now = performance.now() / 1000;
    if (floor && down) {
      const p = floor.clone().add(d.off);
      p.x = Math.max(-ROOM_W / 2 + 0.2, Math.min(ROOM_W / 2 - 0.2, p.x));
      p.z = Math.max(BROOM_Z, Math.min(ROOM_D / 2 + 0.6, p.z));
      const dt = Math.max(1 / 120, now - d.at);
      d.v.lerp(floor.clone().sub(d.last).divideScalar(dt), 0.5);
      d.last.copy(floor);
      d.at = now;
      it.g.position.x = p.x;
      it.g.position.z = p.z;
      this.cut.aim(it.g.position, 10 + it.i);
    }
    const out = it.g.position.z > ROOM_D / 2 - 0.5 || (!down && d.v.z > 2.2) || (!down && it.g.position.z - it.base.z > 1.4);
    if (out || !down) {
      this.drag = null;
      this.cut.aim(null);
      if (out) this.cut.clear(it.i);
    }
  }

  // The nearest thing still on the floor under the ray, with a little give
  // round each one so a finger doesn't have to be exact.
  under() {
    let hit = null;
    let best = Infinity;
    for (const it of this.items) {
      if (!it.ready || it.gone !== null || (this.cut.got >> it.i) & 1) continue;
      it.hitBox ??= it.box.clone().expandByScalar(0.18);
      const p = this.ray.ray.intersectBox(it.hitBox, new THREE.Vector3());
      if (!p) continue;
      const d = p.distanceTo(this.cut.camera.position);
      if (d < best) (best = d), (hit = it);
    }
    return hit;
  }

}
