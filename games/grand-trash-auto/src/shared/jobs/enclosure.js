// Trash area cleanup, sold with valet: after the hallway the crew drives
// the truck round the corner of the same building to the trash enclosure
// out back, the loader hops out of the bed and walks to the gate (the
// intro), and the camera comes in behind them. The block-walled enclosure
// is the one odor reduction uses, but shut: first the loader swipes the two
// gate leaves open, then flicks the trash lying round the pad into the open
// dumpster at the back.
//
// Bits: 0 and 1 the gate leaves (left, right), then the things on the pad.

import * as THREE from "three";
import { Odor, sprites } from "./odor.js";
import { ChuteRoom, MESS } from "./chute-room.js";
import { buildCrewFigure, makeVestMark, stride } from "../crew.js";
import { buildPickup, buildTrailer, loadRig, trailerOffset } from "../rig.js";
import { sfx } from "../audio.js";

const W = 6.4; // the enclosure, as odor.js builds it
const D = 4.6;
const H = 2.0;
const GATES = 2;
const OPEN = 1.75; // how far a leaf swings, radians
const BIN = new THREE.Vector3(0.8, 1.15, -1.62); // the open dumpster's mouth
const BIN_Z = -0.75; // dragged this far back, near the open dumpster, it goes in
const CREW = 1.0; // the figure's scale: life size, here everything is in metres
const WALK_TO = new THREE.Vector3(-1.2, 0, D / 2 + 1.0); // in front of the gate
// The drive: down the building's side, round its back corner and along the
// lot to stop in front of the enclosure (the pickup's middle, at a steady
// pace along it). The first point is far enough back for the trailer.
const ROUTE = new THREE.CatmullRomCurve3([
  [-19, -44], [-19, -22], [-19, -6], [-18, 2.4], [-15.4, 6.3], [-11, 7.4], [-5.5, 7.4],
].map(([x, z]) => new THREE.Vector3(x, 0, z)));
const ROUTE_L = ROUTE.getLength();
const DRIVE_FROM = 30; // metres along the route the drive starts at
const BED = new THREE.Vector3(0, 0.82, 1.7); // where the loader rides, in the pickup's frame
// The intro's beats, in seconds.
const DRIVE = 3.0; // round the corner and pull up
const HOP = [3.25, 3.75]; // out of the bed
const WALK = [3.85, 7.4]; // to the gate
// Where things lie on the pad, in front of the dumpsters.
const SLOTS = [
  [-2.45, -0.35], [-1.55, 0.85], [-0.65, -0.25], [0.25, 1.15], [1.25, 0.0],
  [2.35, 0.75], [-2.4, 1.65], [1.85, 1.75], [-0.35, 1.95], [2.55, -0.55],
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
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => x * x * (3 - 2 * x);

export class Enclosure extends Odor {
  build(cut, seed) {
    this.cut = cut;
    const S = (this.scene = cut.scene);
    const sky = 0x22303f;
    S.background = new THREE.Color(sky);
    S.fog = new THREE.Fog(sky, 30, 70);
    const r = rng(seed);
    this.tex = sprites();
    this.near = [];
    this.gateShut = true;
    this.plain = true;
    this.buildPlace(S, r);
    this.buildSurroundings(S);
    // The leaves, left (sx -1) then right, as buildPlace made them.
    this.gates = this.leaves.map((l, i) => ({ ...l, i, open: 0, shown: 0 }));
    this.nf = cut.spec.n - GATES;
    this.buildMess(S, r);
    this.buildWalker(S);
    this.buildHints(S);
    this.sparks = [];
    this.t = 0;
    this.ray = new THREE.Raycaster();
    this.floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  }

  // What the fly-in sees round the enclosure: the rest of the building it
  // stands behind (odor.js only builds its back wall) and the lot.
  buildSurroundings(S) {
    const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...o });
    const add = (geo, m, x, y, z) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      S.add(o);
      return o;
    };
    const backZ = -D / 2 - 1.55; // the building's back wall
    add(new THREE.BoxGeometry(30, 9, 14), mat(0xcfc2aa), 0, 4.5, backZ - 7);
    add(new THREE.BoxGeometry(30.4, 0.35, 14.4), mat(0x8c8a86), 0, 9.1, backZ - 7);
    // Rooftop units.
    for (const [x, z] of [[-8, -4], [3, -6], [9, -3.5]]) add(new THREE.BoxGeometry(1.6, 1, 1.2), mat(0xb9bcc0, { metalness: 0.4, roughness: 0.5 }), x, 9.8, backZ + z);
    // Windows along the back, lit.
    const glass = mat(0x2a3545, { emissive: 0xffd9a0, emissiveIntensity: 0.35, roughness: 0.3 });
    for (let x = -13; x <= 13; x += 3.25) for (const y of [3.4, 6.6]) if (Math.abs(x) > 4.4 || y > 5) add(new THREE.BoxGeometry(1.3, 1.1, 0.05), glass, x, y, backZ + 0.18);
    // The lot beyond the pad, with parking stripes.
    const lot = add(new THREE.PlaneGeometry(120, 120), mat(0x34373b, { roughness: 1 }), 0, -0.05, 20);
    lot.rotation.x = -Math.PI / 2;
    const paint = mat(0xe8e6df, { roughness: 0.8 });
    for (let k = 0; k < 9; k++) {
      const st = add(new THREE.PlaneGeometry(0.12, 5), paint, -14 + k * 3.2, -0.035, D / 2 + 9);
      st.rotation.x = -Math.PI / 2;
    }
  }

  // ---- what's on the pad ----
  buildMess(S, r) {
    const pool = MESS.filter((m) => m.make !== "spill");
    const bags = pool.filter((m) => m.make.startsWith("bag"));
    const first = bags[Math.floor(r() * bags.length)];
    const picks = [first, ...shuffle(pool.filter((m) => m !== first), r)].slice(0, this.nf);
    const slots = shuffle(SLOTS, r);
    this.items = picks.map((p, k) => {
      const [sx, sz] = slots[k];
      const g = new THREE.Group();
      g.position.set(sx + (r() - 0.5) * 0.2, 0, sz + (r() - 0.5) * 0.2);
      g.rotation.y = r() * Math.PI * 2;
      S.add(g);
      const item = { i: GATES + k, k, g, p, gone: null, box: new THREE.Box3(), mats: [], ready: false };
      const place = (obj) => {
        g.add(obj);
        g.updateMatrixWorld(true);
        g.traverse((o) => {
          if (!o.isMesh) return;
          o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
          item.mats.push(...[o.material].flat());
        });
        item.box.setFromObject(g);
        const c = item.box.getCenter(new THREE.Vector3());
        const s = item.box.getSize(new THREE.Vector3());
        item.box.expandByVector(new THREE.Vector3(Math.max(0, 0.7 - s.x) / 2, 0, Math.max(0, 0.7 - s.z) / 2));
        item.box.max.y = Math.max(item.box.max.y, 0.4);
        item.box.min.y = 0;
        item.base = g.position.clone();
        const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.tex.glow, color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false }));
        blob.rotation.x = -Math.PI / 2;
        blob.scale.set(s.x * 1.4, s.z * 1.4, 1);
        blob.position.set(c.x, 0.006, c.z);
        S.add(blob);
        item.blob = blob;
        item.blobOff = new THREE.Vector3(c.x - item.base.x, 0, c.z - item.base.z);
        item.ready = true;
      };
      const made = ChuteRoom.prototype.made.call(this, p, r);
      // Small things are drawn a size up, so a finger finds them on a phone.
      if (["litter", "bottles", "cans", "glass", "pizza", "takeout"].includes(p.make)) made.scale?.setScalar(1.5);
      if (made instanceof Promise) made.then((o) => this.cut.game === this && place(o));
      else place(made);
      return item;
    });
  }

  // ---- the truck and the loader, round the back ----
  buildWalker(S) {
    this.mark = makeVestMark();
    this.walker = buildCrewFigure(this.mark);
    this.walker.group.scale.setScalar(CREW);
    S.add(this.walker.group);
    this.pickup = new THREE.Group();
    this.trailer = new THREE.Group();
    S.add(this.pickup, this.trailer);
    // The same trailer, with the same load in it, as on the street.
    const cargo = this.cut.cargo;
    this.size = cargo?.size ?? 20;
    loadRig().then(() => {
      if (this.cut.game !== this) return;
      this.pickup.add(buildPickup());
      const t = buildTrailer(this.size);
      for (const it of cargo?.items ?? []) t.add(it);
      this.trailer.add(t);
    });
  }

  // A point on the drive and the heading there (the rig faces -z), by
  // metres along it; before its start, straight on back.
  along(m) {
    const u = m / ROUTE_L;
    if (u >= 0) return { at: ROUTE.getPointAt(Math.min(1, u)), tan: ROUTE.getTangentAt(Math.min(1, u)) };
    const tan = ROUTE.getTangentAt(0);
    return { at: ROUTE.getPointAt(0).addScaledVector(tan, m), tan };
  }

  // Where the truck is at time t: easing to a stop at the end of the route.
  driveTo(t) {
    const k = clamp01(t / DRIVE);
    const m = DRIVE_FROM + (ROUTE_L - DRIVE_FROM) * (1 - (1 - k) * (1 - k));
    const place = (o, at) => {
      const { at: p, tan } = this.along(at);
      o.position.copy(p);
      o.rotation.set(0, Math.atan2(-tan.x, -tan.z), 0);
    };
    place(this.pickup, m);
    // The trailer follows the pickup's path, its middle the hitch's
    // distance back along it.
    place(this.trailer, m - trailerOffset(this.size));
    this.pickup.updateMatrixWorld(true);
    return this.pickup.localToWorld(BED.clone());
  }

  walk(t) {
    const f = this.walker;
    const g = f.group;
    const bed = this.driveTo(t);
    // Once the camera arrives, the loader is the player: off the screen.
    g.visible = t < this.cut.spec.intro - 0.2;
    // Where they land: beside the bed, on the enclosure's side of the truck.
    const land = bed.clone().setY(0).add(new THREE.Vector3(0, 0, -1.5));
    const face = (to) => g.rotation.set(0, Math.atan2(g.position.x - to.x, g.position.z - to.z), 0);
    if (t < HOP[0]) {
      // Riding in the bed, facing forward with the truck.
      g.position.copy(bed);
      g.rotation.set(0, this.pickup.rotation.y, 0);
      stride(f, 0, 0);
    } else if (t < HOP[1]) {
      // Over the side and down.
      const k = (t - HOP[0]) / (HOP[1] - HOP[0]);
      g.position.lerpVectors(bed, land, smooth(k));
      g.position.y += Math.sin(k * Math.PI) * 0.55;
      face(land.clone().add(new THREE.Vector3(0, 0, -1)));
      stride(f, 0, 0);
      // Knees tuck on the way down.
      for (const l of f.legs) l.knee.rotation.x = -Math.sin(k * Math.PI) * 0.9;
    } else {
      // Walking to the gate at a steady pace, easing off at the end; the
      // legs keep time with the ground covered, so the feet don't slide.
      const k = clamp01((t - WALK[0]) / (WALK[1] - WALK[0]));
      const e = k < 0.85 ? k / 0.85 * 0.92 : 0.92 + smooth((k - 0.85) / 0.15) * 0.08;
      g.position.lerpVectors(land, WALK_TO, e);
      const dist = land.distanceTo(WALK_TO) * e;
      const moving = k < 1;
      if (moving) face(WALK_TO);
      else face(new THREE.Vector3(WALK_TO.x, 0, -D));
      const amount = moving ? Math.min(1, k * 8, (1 - k) * 6) : 0;
      g.position.y = stride(f, (dist / (0.62 * CREW)) * Math.PI, amount);
    }
  }


  // ---- hints ----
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
    const chevron = (parent, x, k) => {
      const back = new THREE.Mesh(new THREE.ShapeGeometry(chev).scale(k * 1.3, k * 1.3, 1), dark());
      const c = new THREE.Mesh(new THREE.ShapeGeometry(chev).scale(k, k, 1), lime());
      back.position.x = c.position.x = x;
      back.position.z = -0.01;
      back.renderOrder = 5;
      c.renderOrder = 6;
      c.userData.back = back;
      parent.add(back, c);
      return c;
    };
    // On the gate: chevrons running out from the middle to each side.
    this.gateHint = this.gates.map((g) => {
      const grp = new THREE.Group();
      grp.position.set(0, H * 0.55, D / 2 + 0.25);
      grp.scale.x = g.sx;
      S.add(grp);
      const list = [0, 1, 2].map((j) => chevron(grp, 0.45 + j * 0.5, 0.75));
      return { grp, list };
    });
    // From the pad to the open dumpster, flat over the mess.
    const from = new THREE.Vector3(0.2, 0.9, 1.3);
    const to = BIN.clone().setY(0.9).add(new THREE.Vector3(0, 0, 0.7));
    const grp = new THREE.Group();
    grp.position.copy(from);
    grp.rotation.set(-Math.PI / 2, 0, Math.atan2(to.z - from.z, to.x - from.x) * -1);
    S.add(grp);
    const len = from.distanceTo(to);
    const list = [];
    for (let j = 0; j * 0.6 + 0.3 < len; j++) list.push(chevron(grp, 0.3 + j * 0.6, 1));
    this.binHint = { grp, list, on: 0 };
    this.gateOn = 0;
  }

  hintTick(dt, view) {
    const got = view.got;
    const gatesOpen = (got & 3) === 3;
    const done = view.end !== null;
    const live = view.t >= this.cut.spec.intro && !done;
    const itemsDone = (got >> GATES) === (1 << this.nf) - 1;
    const anyItem = (got >> GATES) !== 0;
    this.gateOn += ((live && !gatesOpen ? 1 : 0) - this.gateOn) * Math.min(1, dt * 6);
    this.binHint.on += ((live && gatesOpen && !anyItem && !itemsDone ? 1 : 0) - this.binHint.on) * Math.min(1, dt * 6);
    const t = performance.now() / 1000;
    const blink = 0.75 + 0.25 * Math.sin(t * 8);
    const wave = (list, on, speed) =>
      list.forEach((c, j) => {
        const w = (t * speed - j * 0.2) % 1;
        c.material.opacity = on * (0.55 + 0.45 * Math.max(0, 1 - Math.abs(w - 0.5) * 2)) * blink;
        c.userData.back.material.opacity = on * 0.55;
      });
    this.gates.forEach((g, n) => {
      const h = this.gateHint[n];
      const shut = !((got >> g.i) & 1);
      h.grp.visible = this.gateOn > 0.02 && shut;
      wave(h.list, this.gateOn, 2.2);
    });
    this.binHint.grp.visible = this.binHint.on > 0.02;
    wave(this.binHint.list, this.binHint.on, 2.2);
  }

  // ---- the camera ----
  // From the lot in front of the gate, up and looking down into the pad.
  frame(camera, aspect) {
    const tall = aspect < 0.9;
    const dir = (tall ? new THREE.Vector3(0, 0.8, 0.6) : new THREE.Vector3(0, 0.7, 0.72)).normalize();
    const target = new THREE.Vector3(0, 0.6, 0.2);
    const pts = [];
    for (const x of [-1, 1]) pts.push(new THREE.Vector3((x * W) / 2, 0, D / 2 + 0.35), new THREE.Vector3((x * W) / 2, H, -D / 2), new THREE.Vector3((x * W) / 2, H, D / 2 + 0.1));
    const fits = (d) => {
      camera.position.copy(target).addScaledVector(dir, d);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      return pts.every((p) => {
        const v = p.clone().project(camera);
        return Math.abs(v.x) < 0.98 && Math.abs(v.y) < 0.9;
      });
    };
    for (let pass = 0; pass < 3; pass++) {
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
      target.addScaledVector(up, off * hi * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.9);
    }
    this.home = { pos: camera.position.clone(), quat: camera.quaternion.clone() };
    // The intro opens on the lot from up and off to the side, watching the
    // truck come round the building's corner.
    this.away = new THREE.Vector3(1, 9.5, 19);
  }

  // The intro: the truck pulls round, the loader gets out and walks to the
  // gate, and the camera, having watched the truck, comes in behind them.
  intro(t) {
    this.walk(t);
    if (!this.home) return;
    const cam = this.cut.camera;
    const end = this.cut.spec.intro;
    const look = (from, to) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(from, to, new THREE.Vector3(0, 1, 0)));
    // Watching the truck (a little ahead of it), then where the loader lands.
    const truckAt = this.pickup.position.clone().add(new THREE.Vector3(1.5, 0.8, 0));
    const hopAt = this.walker.group.position.clone().setY(1);
    const watch = truckAt.lerp(hopAt, smooth(clamp01((t - DRIVE + 0.4) / 1.2)));
    const k = smooth(clamp01((t - HOP[0]) / (end - HOP[0] - 0.1)));
    cam.position.lerpVectors(this.away, this.home.pos, k);
    cam.quaternion.copy(look(cam.position, watch)).slerp(this.home.quat, k);
    cam.updateMatrixWorld();
  }

  // ---- each frame ----
  targets() {
    const got = this.cut.got;
    if ((got & 3) !== 3) return this.gates.filter((g) => !((got >> g.i) & 1)).map((g) => g.leaf);
    return this.items.filter((it) => it.ready && it.gone === null && !((got >> it.i) & 1)).map((it) => it.g);
  }

  update(dt, view) {
    const t = (this.t = view.t);
    const got = view.got;
    this.intro(t);
    this.hintTick(dt, view);
    // The gate leaves: open as the bits say, or as far as the finger has
    // swung them (the phone's own, or what it reports in the aim).
    const bigGate = !this.cut.play && view.aim?.length === 3 && (view.aim[2] === 5 || view.aim[2] === 6) ? view.aim[2] - 5 : null;
    for (const g of this.gates) {
      const done = (got >> g.i) & 1;
      if (done && !g.done) {
        g.done = true;
        this.spark(new THREE.Vector3(g.sx * W * 0.3, 0, D / 2 + 0.3), 0xd7ff3a);
        sfx.thunk();
      }
      const want = done ? 1 : this.cut.play ? g.open : bigGate === g.i ? view.aim[0] : 0;
      g.shown += (want - g.shown) * (1 - Math.exp(-dt * (done ? 5 : 14)));
      g.leaf.rotation.y = g.sx * -OPEN * g.shown;
    }
    const bigHeld = !this.cut.play && view.aim?.length === 3 && view.aim[2] >= 10 ? view.aim[2] - 10 : null;
    for (const it of this.items) {
      const cleared = (got >> it.i) & 1;
      if (cleared && it.gone === null && it.ready) {
        it.gone = 0;
        it.from = it.g.position.clone();
        it.to = BIN.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.3));
        if (it.blob) it.blob.visible = false;
        for (const m of it.mats) if (m.emissive) m.emissive.setRGB(0.25, 0.55, 0.05);
      }
      if (it.gone !== null && it.g.visible) {
        // Up and over into the dumpster.
        it.gone += dt / 0.6;
        const k = clamp01(it.gone);
        it.g.position.lerpVectors(it.from, it.to, k);
        it.g.position.y = it.from.y + (it.to.y - it.from.y) * k + Math.sin(k * Math.PI) * 1.3;
        it.g.rotation.x += dt * 6;
        it.g.scale.setScalar(1 - smooth(k) * 0.35);
        if (it.gone >= 1) {
          it.g.visible = false;
          this.spark(BIN, 0xd7ff3a);
        }
      } else if (it.ready && it.gone === null) {
        const held = this.cut.play ? this.drag?.it === it : bigHeld === it.k;
        if (!this.cut.play && held) it.g.position.lerp(new THREE.Vector3(view.aim[0], it.g.position.y, view.aim[1]), 1 - Math.exp(-dt * 16));
        if (held) it.wasHeld = true;
        else if (it.wasHeld) {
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
        it.blob.position.x = it.g.position.x + it.blobOff.x;
        it.blob.position.z = it.g.position.z + it.blobOff.z;
      }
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

  // A finger on the screen. While the gate is shut, swiping outward on
  // either half swings that leaf open. Then a stroke that starts on a thing
  // on the pad picks it up: dragged back to the dumpster, or flicked that
  // way, it goes in; let go short, it drops back where it was.
  touch(ndc, px, down) {
    if (this.t < this.cut.spec.intro) return;
    const cam = this.cut.camera;
    let floor = null;
    if (ndc) {
      this.ray.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), cam);
      floor = this.ray.ray.intersectPlane(this.floor, new THREE.Vector3());
    }
    const got = this.cut.got;
    const gatesOpen = (got & 3) === 3;
    if (down && !this.stroke) {
      const onThing = gatesOpen ? this.under() : null;
      this.stroke = onThing ? "drag" : !gatesOpen ? "gate" : "none";
      this.last = ndc;
      if (onThing && floor) this.drag = { it: onThing, off: onThing.g.position.clone().sub(floor).setY(0), v: new THREE.Vector3(), at: performance.now() / 1000, last: floor.clone() };
    }
    const stroke = this.stroke;
    if (!down) this.stroke = null;
    if (stroke === "gate") {
      if (down && ndc && this.last) {
        const dx = ndc.x - this.last.x;
        const g = this.gates[ndc.x < 0 ? 0 : 1];
        if (!((got >> g.i) & 1) && Math.sign(dx) === g.sx) {
          g.open = Math.min(1, g.open + Math.abs(dx) * 2.4);
          this.cut.aim({ x: g.open, z: 0 }, 5 + g.i);
          if (g.open >= 1) this.cut.clear(g.i);
        }
        this.last = ndc;
      } else {
        // Let go part way: the leaf swings back shut.
        for (const g of this.gates) if (!((got >> g.i) & 1)) g.open = 0;
        this.cut.aim(null);
      }
      return;
    }
    const d = this.drag;
    if (stroke !== "drag" || !d) {
      if (!down) this.cut.aim(null);
      return;
    }
    const it = d.it;
    const now = performance.now() / 1000;
    if (floor && down) {
      const p = floor.clone().add(d.off);
      p.x = Math.max(-W / 2 + 0.3, Math.min(W / 2 - 0.3, p.x));
      p.z = Math.max(BIN_Z - 0.2, Math.min(D / 2 + 0.3, p.z));
      const dt = Math.max(1 / 120, now - d.at);
      d.v.lerp(floor.clone().sub(d.last).divideScalar(dt), 0.5);
      d.last.copy(floor);
      d.at = now;
      it.g.position.x = p.x;
      it.g.position.z = p.z;
      this.cut.aim(it.g.position, 10 + it.k);
    }
    const inBin = it.g.position.z < BIN_Z || (!down && d.v.z < -2.2) || (!down && it.base.z - it.g.position.z > 1.4);
    if (inBin || !down) {
      this.drag = null;
      this.cut.aim(null);
      if (inBin) this.cut.clear(it.i);
    }
  }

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

  stop() {}
}
