// Everything a crew meets on the kerb, built from a few primitives. Bulk
// looks follow the bulk-tracking catalog in content.js; each is modelled
// with its front facing -x, the street side of an item on the right kerb.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { propModel } from "./assets.js";
import { IN_PLACE } from "../game/content.js";
import { buildTrashBag } from "../shared/trash-bag.js";
import { BAG_PILE_SCALE, BAG_PILES, BAG_SCALE } from "../shared/cargo.js";

const GREEN = 0x7eb141;

const mats = new Map();
function paint(color, opts = {}) {
  const key = `${color}|${JSON.stringify(opts)}`;
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...opts }));
  return mats.get(key);
}
const geos = new Map();
function geo(key, make) {
  if (!geos.has(key)) geos.set(key, make());
  return geos.get(key);
}
function mesh(geometry, material, x, y, z) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export const GREY = () => paint(0x77736c);

// Anything that ends up in the trailer is kept light, so a full load reads
// as a pile of separate things and not one dark mass. Dark colours are
// lifted to a pale version of themselves; light ones are left alone.
const hsl = { h: 0, s: 0, l: 0 };
const lifted = new Map();
function lift(color) {
  if (!lifted.has(color)) {
    const c = new THREE.Color(color);
    c.getHSL(hsl);
    lifted.set(color, hsl.l >= 0.55 ? color : c.setHSL(hsl.h, Math.min(hsl.s, 0.6), 0.5 + hsl.l * 0.2).getHex());
  }
  return lifted.get(color);
}

// One tied-off trash bag (see shared/trash-bag.js), pale so it shows up in
// the trailer. Leveling moves these between dumpsters by way of the trailer.
// Sized up a little inside its holder: dumpster heaps were laid out for it.
let bagCount = 0;
export function buildBag(color = 0x1b1b1b) {
  const holder = new THREE.Group();
  const bag = buildTrashBag(lift(color), bagCount++);
  bag.scale.setScalar(1.3);
  holder.add(bag);
  holder.userData.cargoScale = BAG_SCALE; // see shared/cargo.js
  return holder;
}
function put(obj, x, y, z) {
  obj.position.set(x, y, z);
  return obj;
}

// Builds a pickup group. userData.body is the part that greys out when missed;
// dumpsters also expose heap and lid for the leveling animation.
// wall: for a valet stop, where the building's front wall is (see
// World.frontAt): { face, along } in metres behind and along from this spot.
export function buildPickup(b, wall = null) {
  const g = new THREE.Group();
  // Dumpsters, compactors and excluded items stay on the kerb as they are.
  const loads = !IN_PLACE.has(b.kind) && b.kind !== "excluded";
  const mat = (color, opts) => paint(loads ? lift(color) : color, opts);
  // Anything chunky enough gets softened edges, like the rest of the world.
  const boxGeo = (w, h, d) => {
    const min = Math.min(w, h, d);
    return min < 0.14 ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 2, Math.min(0.09, min * 0.25));
  };
  const B = (w, h, d, color, x, y, z, opts) => g.add(mesh(geo(`b${w},${h},${d}`, () => boxGeo(w, h, d)), mat(color, opts), x, y, z)) && g.children.at(-1);
  const C = (rt, rb, h, color, x, y, z, opts) => g.add(mesh(geo(`c${rt},${rb},${h}`, () => new THREE.CylinderGeometry(rt, rb, h, 14)), mat(color, opts), x, y, z)) && g.children.at(-1);
  const S = (r, color, x, y, z, opts) => g.add(mesh(geo(`s${r}`, () => new THREE.SphereGeometry(r, 16, 12)), mat(color, opts), x, y, z)) && g.children.at(-1);
  const T = (r, tube, color, x, y, z) => g.add(mesh(geo(`t${r},${tube}`, () => new THREE.TorusGeometry(r, tube, 8, 16).rotateX(Math.PI / 2)), mat(color), x, y, z)) && g.children.at(-1);
  const legs = (w, d, h, color) => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B(0.06, h, 0.06, color, (sx * w) / 2, h / 2, (sz * d) / 2);
  };
  const bags = (n, spread) => {
    let bag;
    for (let i = 0; i < n; i++) bag = S(0.38, 0x1b1b1b, ((i % 3) - 1) * spread, 0.35 + (i > 2 ? 0.45 : 0), (Math.floor(i / 3) - 0.5) * spread, { roughness: 0.3 });
    return bag;
  };
  const wood = 0x8a5a35;
  const darkWood = 0x5b3a22;
  const white = 0xf2f2f2;
  const steel = { metalness: 0.6, roughness: 0.35 };
  const fabric = { roughness: 0.9 };

  let body;
  // A scanned model where there is one; the code-built shape otherwise.
  const real = propModel(b.look);
  if (real) {
    g.add(real);
    real.traverse((o) => (body ??= o.isMesh ? o : undefined));
    if (b.look === "callback") {
      g.add(mesh(geo("ring", () => new THREE.RingGeometry(1.1, 1.3, 24).rotateX(-Math.PI / 2)), mat(0xffd54f, { emissive: 0xffb300, emissiveIntensity: 1 }), 0, 0.03, 0));
      S(0.4, 0xffd54f, 0, 2, 0, { emissive: 0xffb300, emissiveIntensity: 1.2 }).userData.spin = true;
    }
  }
  switch (real ? null : b.look) {
    // ---- service pickups ----
    case "trashout":
      body = bags(5, 0.6);
      B(0.6, 0.5, 0.5, 0xb8875a, 0.5, 0.25, 0.5);
      break;
    case "cardboard":
      for (let i = 0; i < 5; i++) body = B(1.2, 0.06, 0.9, 0xb8875a, 0, 0.05 + i * 0.07, 0);
      B(0.6, 0.5, 0.6, 0xb8875a, 0.2, 0.6, 0.1).rotation.y = 0.4;
      B(0.5, 0.4, 0.5, 0xb8875a, -0.3, 0.55, -0.2);
      break;
    case "dumpster": {
      body = B(1.6, 1.4, 2.4, 0x3f6e2a, 0, 0.7, 0, { roughness: 0.5 });
      // heap: the bags that stay in the dumpster. loose: the ones on top and
      // on the ground that the crew takes away (see buildBag).
      const heap = new THREE.Group();
      const loose = [];
      const drop = b.level?.role === "drop";
      for (let i = 0; i < 6; i++) heap.add(put(buildBag(), ((i % 2) - 0.5) * 0.6, 1.5, (Math.floor(i / 2) - 1) * 0.65));
      if (drop) {
        // Room to spare: the bags sit well down inside.
        heap.scale.y = 0.25;
        heap.position.y = -0.6;
      } else {
        // Overflowing: a pile above the rim and more on the ground in front.
        const n = b.level?.bags ?? 0;
        const spots = [[-1.25, 0.3, 0.55], [-1.3, 0.3, -0.5], [0, 2.35, 0.3], [-0.1, 2.3, -0.45]];
        for (let i = 0; i < n; i++) loose.push(g.add(put(buildBag(), ...spots[i])) && g.children.at(-1));
        // More piled on than will be taken, so it is plainly overfull.
        for (const [x, y, z] of [[0.3, 1.95, 0.75], [-0.3, 1.95, 0], [0.3, 1.95, -0.75], [-0.3, 1.9, 0.8]]) heap.add(put(buildBag(), x, y, z));
      }
      g.add(heap);
      Object.assign(g.userData, { heap, loose });
      const lid = B(1.7, 0.08, 1.2, 0x2b2b2b, 0, 1.95, -0.6);
      lid.rotation.x = -1.2;
      g.userData.lid = lid;
      break;
    }
    case "compactor":
      // A self-contained compactor container, pulled to the kerb for the hauler.
      g.userData.slide = true;
      body = B(2.2, 2, 4, GREEN, 0.8, 1, 0, { roughness: 0.5 });
      B(1.4, 1.2, 1.2, 0x4a4f55, 0.8, 2.6, 1.2);
      B(2.3, 0.2, 0.2, 0xffc400, 0.8, 0.4, -2.05);
      break;
    case "callback": {
      body = bags(4, 0.6);
      g.add(mesh(geo("ring", () => new THREE.RingGeometry(1.1, 1.3, 24).rotateX(-Math.PI / 2)), mat(0xffd54f, { emissive: 0xffb300, emissiveIntensity: 1 }), 0, 0.03, 0));
      S(0.4, 0xffd54f, 0, 2, 0, { emissive: 0xffb300, emissiveIntensity: 1.2 }).userData.spin = true;
      break;
    }


    // ---- the rotating service lines ----
    // userData.loose: bags the loader lifts out and puts on the trailer.
    // userData.fade: mess that goes when the job is done where it stands.
    // userData.upright: a part set back upright. userData.slide: moved along the kerb.
    case "valet": {
      // A building's entrance and the dumpster on the kerb in front of it.
      // The loader goes in through the door, works the hallway (see
      // shared/valet-cut.js), and comes back out with the cart to empty it
      // into the dumpster. `wall` says where the building's front stands:
      // the door is set into it. With no wall to go on (a test, a street
      // with nothing at the pavement) a short stretch of wall stands in.
      const face = wall?.face ?? 1.4; // metres behind this spot, away from the road
      const dz = -(wall?.along ?? 0) * (b.side < 0 ? -1 : 1) - 0.9; // along the street, in this model's own frame
      if (!wall) B(0.3, 3.2, 2.4, 0xc9bfae, face + 0.15, 1.6, dz);
      B(0.1, 2.3, 1.34, 0xe6e2da, face - 0.02, 1.15, dz); // casing
      body = B(0.08, 2.1, 1.1, 0x3b2a1e, face - 0.07, 1.05, dz);
      B(0.04, 1.9, 0.9, 0xffe7b0, face - 0.12, 1.0, dz, { emissive: 0xffd27a, emissiveIntensity: 0.9 });
      B(1.1, 0.08, 1.7, GREEN, face - 0.55, 2.4, dz); // awning
      B(0.04, 0.3, 1.0, 0x1b1b1b, face - 0.13, 2.66, dz);
      const dumpster = B(1.4, 1.3, 2.0, 0x3f6e2a, 0.55, 0.65, 1.3, { roughness: 0.5 });
      const lid = B(1.5, 0.07, 1.0, 0x2b2b2b, 0.55, 1.35, 0.8);
      lid.rotation.x = -1.1;
      g.userData.door = new THREE.Vector3(face - 0.55, 0, dz);
      g.userData.bin = new THREE.Vector3(-0.55, 0, 1.3);
      g.userData.binTop = new THREE.Vector3(0.55, 1.45, 1.3);
      g.userData.dumpster = dumpster;
      break;
    }
    case "chute": {
      // The chute room: a doorway, the chute above, and its full cart pulled out.
      B(0.15, 2.6, 2.2, 0xb9b4aa, 1.0, 1.3, 0);
      B(0.5, 0.15, 2.2, 0xb9b4aa, 0.8, 2.55, 0);
      C(0.32, 0.32, 0.9, 0x8a8f99, 0.6, 2.1, 0, steel);
      body = B(0.8, 0.9, 1.0, 0x2e6fb3, 0.1, 0.5, 0);
      g.userData.loose = [[0, 1.2, -0.25], [0.2, 1.2, 0.25], [0.05, 1.55, 0]].map(([x, y, z]) => g.add(put(buildBag(), x, y, z)) && g.children.at(-1));
      break;
    }
    case "bluebag": {
      const colors = [0x2e86de, 0x3fa34d, 0x2e86de, 0x3fa34d];
      g.userData.loose = [[0, 0.35, -0.35], [0.1, 0.35, 0.35], [-0.2, 0.8, 0], [0.25, 0.75, 0.05]].map(([x, y, z], i) => g.add(put(buildBag(colors[i]), x, y, z)) && g.children.at(-1));
      body = g.userData.loose[0];
      break;
    }
    case "organics": {
      body = C(0.34, 0.3, 1.0, 0x6b4a2b, 0.1, 0.5, 0);
      B(0.72, 0.06, 0.72, 0x3fa34d, 0.1, 1.03, 0).rotation.z = 0.5;
      g.userData.loose = [g.add(put(buildBag(0x3fa34d), 0.05, 1.25, 0)) && g.children.at(-1)];
      break;
    }
    case "bulkplus": {
      // A subscription pile: a sofa, a cabinet, boxes and a gold PLUS flag.
      body = B(0.9, 0.5, 2.2, 0x6b7a8f, 0.1, 0.3, -0.2, fabric);
      B(0.3, 0.55, 2.2, 0x6b7a8f, 0.45, 0.8, -0.2, fabric);
      B(0.6, 1.2, 0.8, wood, 0.2, 0.6, 1.3);
      B(0.5, 0.45, 0.5, 0xb8875a, -0.1, 0.78, -0.6);
      B(0.45, 0.4, 0.45, 0xd9b48a, 0, 0.75, 0.25);
      B(0.05, 2.2, 0.05, 0x333333, -0.45, 1.1, 1.6);
      B(0.04, 0.4, 0.6, 0xffc400, -0.45, 2.0, 1.92, { emissive: 0xb38600, emissiveIntensity: 0.7 });
      break;
    }
    case "cleanup": {
      // A trash enclosure: three walls, and the mess inside it.
      body = B(0.18, 1.6, 3.2, 0xa39c8d, 1.2, 0.8, 0);
      for (const z of [-1.55, 1.55]) B(1.6, 1.6, 0.18, 0xa39c8d, 0.45, 0.8, z);
      B(1.3, 1.2, 1.6, 0x3f6e2a, 0.4, 0.6, 0.2, { roughness: 0.5 });
      g.userData.fade = [];
      const junk = [0xe9e4da, 0xb8875a, 0x1b1b1b, 0xd9b48a, 0x9fb7d6, 0x1b1b1b];
      for (let i = 0; i < 9; i++) {
        const piece = i % 3 ? B(0.3, 0.12, 0.25, junk[i % junk.length], -0.5 + ((i * 37) % 10) / 12, 0.06, -1.3 + ((i * 53) % 26) / 10) : S(0.28, junk[i % junk.length], -0.4 + ((i * 29) % 10) / 14, 0.25, -1.2 + ((i * 41) % 24) / 10);
        g.userData.fade.push(piece);
      }
      break;
    }
    case "wash": {
      // A grimy dumpster pad and the dumpster that sits on it.
      body = B(2.2, 0.06, 3.0, 0xa7a49c, 0.2, 0.03, 0);
      B(1.2, 1.2, 1.8, 0x3f6e2a, 0.6, 0.66, 0.2, { roughness: 0.5 });
      g.userData.fade = [[-0.5, -0.9, 0.55], [-0.2, 0.6, 0.45], [0.1, -0.2, 0.35], [-0.6, 1.1, 0.3]].map(([x, z, r]) => C(r, r * 1.1, 0.012, 0x4a3f2c, x, 0.065, z));
      // The washer's hose reel on the pad.
      T(0.3, 0.06, 0xffc400, -0.75, 0.1, -1.25);
      break;
    }
    case "odor": {
      body = B(1.6, 1.4, 2.4, 0x3f6e2a, 0.1, 0.7, 0, { roughness: 0.5 });
      B(1.7, 0.08, 2.5, 0x2b2b2b, 0.1, 1.44, 0);
      // Stink lines rising off it, until it is treated.
      g.userData.fade = [-0.7, 0, 0.7].map((z, i) => {
        const w = T(0.22, 0.04, 0x9bd65a, -0.1 + i * 0.1, 1.9 + i * 0.25, z);
        w.material = paint(0x9bd65a, { emissive: 0x5c9a20, emissiveIntensity: 0.6, transparent: true, opacity: 0.85 });
        w.userData.spin = true;
        return w;
      });
      break;
    }
    // ---- waste ----
    case "box spring":
      body = B(0.3, 1.9, 1.4, 0xd9cbb0, 0.2, 0.95, 0);
      body.rotation.z = -0.22;
      break;
    case "mattress":
      body = B(0.28, 1.9, 1.4, 0xe9e4da, 0.2, 0.95, 0);
      body.rotation.z = -0.2;
      B(0.3, 0.06, 1.42, 0x9fb7d6, 0.05, 1.6, 0).rotation.z = -0.2;
      break;
    case "couch":
    case "loveseat":
    case "sectional": {
      const color = { couch: 0x6b7a8f, loveseat: 0x9c6b5a, sectional: 0x7d8a6a }[b.look];
      const w = b.look === "loveseat" ? 1.5 : 2.2;
      body = B(0.9, 0.45, w, color, 0, 0.3, 0, fabric);
      B(0.3, 0.6, w, color, 0.35, 0.75, 0, fabric);
      for (const z of [-w / 2, w / 2]) B(0.9, 0.35, 0.2, color, 0, 0.65, z, fabric);
      if (b.look === "sectional") B(1.6, 0.45, 0.9, color, -0.4, 0.3, w / 2 + 0.45, fabric);
      break;
    }
    case "dresser":
      body = B(0.6, 1.1, 1.4, wood, 0, 0.55, 0);
      for (let i = 0; i < 3; i++) B(0.02, 0.28, 1.25, darkWood, -0.31, 0.25 + i * 0.33, 0);
      break;
    case "armoire":
      body = B(0.65, 2, 1.2, darkWood, 0, 1, 0);
      B(0.02, 1.8, 0.03, 0x2b1b10, -0.33, 1, 0);
      break;
    case "dining table":
      body = B(1, 0.08, 1.8, wood, 0, 0.75, 0);
      legs(0.85, 1.6, 0.72, darkWood);
      break;
    case "desk":
      body = B(0.7, 0.06, 1.4, 0x3d3d3d, 0, 0.75, 0);
      for (const z of [-0.65, 0.65]) B(0.68, 0.72, 0.05, 0x3d3d3d, 0, 0.36, z);
      break;
    case "entertainment center":
      body = B(0.5, 0.7, 2, darkWood, 0, 0.35, 0);
      for (const z of [-0.5, 0.5]) B(0.02, 0.45, 0.8, 0x1a1a1a, -0.26, 0.38, z);
      break;
    case "armchair":
      body = B(0.9, 0.45, 1, 0x8e6e53, 0, 0.3, 0, fabric);
      B(0.3, 0.65, 1, 0x8e6e53, 0.35, 0.78, 0, fabric);
      for (const z of [-0.5, 0.5]) B(0.9, 0.35, 0.18, 0x8e6e53, 0, 0.65, z, fabric);
      break;
    case "nightstand":
      body = B(0.45, 0.6, 0.5, wood, 0, 0.3, 0);
      B(0.02, 0.15, 0.4, darkWood, -0.23, 0.45, 0);
      break;
    case "end table":
      body = B(0.55, 0.05, 0.55, wood, 0, 0.6, 0);
      legs(0.45, 0.45, 0.58, darkWood);
      break;
    case "bookshelf":
      body = B(0.35, 1.8, 0.9, 0xd6c3a0, 0.1, 0.9, 0);
      for (let i = 0; i < 4; i++) B(0.3, 0.03, 0.85, 0xa48d68, -0.03, 0.3 + i * 0.42, 0);
      break;
    case "office chair":
      body = B(0.55, 0.1, 0.55, 0x222222, 0, 0.5, 0);
      B(0.08, 0.6, 0.5, 0x222222, 0.25, 0.85, 0);
      C(0.04, 0.04, 0.4, 0x888888, 0, 0.27, 0, steel);
      B(0.6, 0.04, 0.06, 0x333333, 0, 0.05, 0);
      B(0.06, 0.04, 0.6, 0x333333, 0, 0.05, 0);
      break;
    case "lamp":
      body = C(0.03, 0.03, 1.5, 0x777777, 0, 0.75, 0, steel);
      C(0.15, 0.3, 0.35, 0xf3e3c3, 0, 1.6, 0);
      C(0.2, 0.2, 0.04, 0x333333, 0, 0.02, 0);
      break;
    case "rolled rug":
      body = C(0.22, 0.22, 2, 0xa04040, 0, 0.22, 0);
      body.rotation.x = Math.PI / 2;
      break;
    case "toy bin":
      body = B(0.6, 0.45, 0.8, 0x3f8fd8, 0, 0.23, 0);
      S(0.15, 0xffc400, 0.05, 0.55, -0.15);
      S(0.12, 0xe53935, -0.1, 0.52, 0.2);
      B(0.25, 0.25, 0.25, GREEN, 0.12, 0.55, 0.15);
      break;
    case "bagged junk":
      body = S(0.35, 0xd5d8dc, 0, 0.33, -0.3, { roughness: 0.3 });
      S(0.3, 0xc9ced3, 0.1, 0.28, 0.35, { roughness: 0.3 });
      S(0.28, 0xe0e3e6, -0.1, 0.75, 0, { roughness: 0.3 });
      break;
    case "TV":
      body = B(0.08, 0.75, 1.3, 0x111111, 0, 0.62, 0, { roughness: 0.2 });
      B(0.35, 0.04, 0.4, 0x222222, 0, 0.02, 0);
      B(0.04, 0.22, 0.06, 0x222222, 0, 0.13, 0);
      break;
    case "monitor":
      body = B(0.06, 0.4, 0.65, 0x111111, 0, 0.45, 0, { roughness: 0.2 });
      B(0.04, 0.25, 0.06, 0x444444, 0.02, 0.15, 0);
      B(0.25, 0.03, 0.25, 0x444444, 0, 0.02, 0);
      break;
    case "desktop PC":
      body = B(0.45, 0.45, 0.2, 0x2b2b2b, 0, 0.23, -0.3);
      B(0.15, 0.03, 0.45, 0xdddddd, -0.15, 0.02, 0.25);
      B(0.06, 0.35, 0.5, 0x111111, 0.1, 0.3, 0.25);
      break;
    case "grill":
      body = B(0.55, 0.45, 1.1, 0x1c1c1c, 0, 0.95, 0, { roughness: 0.4 });
      B(0.5, 0.2, 1.05, 0x2b2b2b, 0.08, 1.25, 0);
      legs(0.45, 0.95, 0.72, 0x555555);
      break;
    case "bike":
      for (const z of [-0.5, 0.5]) T(0.33, 0.04, 0x222222, 0, 0.35, z).rotation.z = Math.PI / 2;
      body = B(0.05, 0.05, 1.0, 0xc0392b, 0, 0.6, 0);
      B(0.05, 0.45, 0.05, 0xc0392b, 0, 0.55, 0.1).rotation.x = 0.3;
      B(0.25, 0.05, 0.05, 0x333333, 0, 0.85, -0.45);
      break;
    case "treadmill":
      body = B(0.8, 0.22, 1.8, 0x333333, 0, 0.15, 0);
      B(0.6, 0.02, 1.4, 0x111111, 0, 0.27, 0.1);
      for (const x of [-0.35, 0.35]) B(0.05, 1.1, 0.05, 0x555555, x, 0.8, -0.8);
      B(0.8, 0.25, 0.25, 0x2b2b2b, 0, 1.35, -0.8);
      break;
    case "patio set":
      body = C(0.5, 0.5, 0.04, 0xe9e2d6, 0, 0.72, 0);
      C(0.04, 0.04, 0.7, 0x555555, 0, 0.36, 0);
      for (const z of [-0.85, 0.85]) {
        B(0.45, 0.05, 0.45, 0xe9e2d6, 0, 0.45, z);
        B(0.45, 0.5, 0.04, 0xe9e2d6, 0, 0.7, z + Math.sign(z) * 0.22);
      }
      break;

    // ---- recyclable ----
    case "washer":
    case "dryer": {
      body = B(0.7, 0.9, 0.7, white, 0, 0.45, 0, { roughness: 0.4 });
      C(0.24, 0.24, 0.04, b.look === "washer" ? 0x2b3a46 : 0x8b96a0, -0.36, 0.45, 0).rotation.z = Math.PI / 2;
      B(0.08, 0.12, 0.6, 0xdcdcdc, 0.3, 0.95, 0);
      break;
    }
    case "water heater":
      body = C(0.3, 0.3, 1.4, 0xd9dcdf, 0, 0.72, 0, { roughness: 0.4 });
      C(0.05, 0.05, 0.25, 0xb87333, 0, 1.5, 0.12, steel);
      break;
    case "fridge":
      body = B(0.75, 1.75, 0.8, white, 0, 0.88, 0, { roughness: 0.4 });
      B(0.02, 0.02, 0.7, 0x999999, -0.38, 1.15, 0);
      B(0.04, 0.4, 0.04, 0x999999, -0.4, 1.35, 0.3);
      break;
    case "stove":
      body = B(0.7, 0.9, 0.75, white, 0, 0.45, 0, { roughness: 0.4 });
      B(0.7, 0.02, 0.75, 0x1a1a1a, 0, 0.91, 0);
      for (const [x, z] of [[-0.15, -0.18], [-0.15, 0.18], [0.15, -0.18], [0.15, 0.18]]) C(0.1, 0.1, 0.02, 0x333333, x, 0.93, z);
      B(0.08, 0.25, 0.75, white, 0.32, 1.05, 0);
      B(0.02, 0.4, 0.55, 0x2b2b2b, -0.36, 0.4, 0);
      break;
    case "microwave":
      body = B(0.4, 0.3, 0.55, 0x2b2b2b, 0, 0.15, 0, { roughness: 0.3 });
      B(0.02, 0.22, 0.35, 0x111111, -0.21, 0.15, -0.05);
      break;
    case "dishwasher":
      body = B(0.6, 0.85, 0.6, 0xb8bec4, 0, 0.43, 0, steel);
      B(0.03, 0.04, 0.45, 0x777777, -0.31, 0.75, 0);
      break;
    case "bed frame":
      body = B(0.08, 0.15, 2, 0x4a4f55, 0.2, 0.9, 0, steel);
      body.rotation.z = -0.3;
      B(0.08, 0.15, 2, 0x4a4f55, 0.0, 0.25, 0, steel);
      for (const z of [-0.95, 0.95]) B(0.06, 1.1, 0.06, 0x4a4f55, 0.1, 0.55, z, steel).rotation.z = -0.3;
      break;
    case "metal shelving":
      for (const x of [-0.2, 0.2]) for (const z of [-0.45, 0.45]) B(0.03, 1.6, 0.03, 0x8d949b, x, 0.8, z, steel);
      for (let i = 0; i < 4; i++) body = B(0.42, 0.03, 0.92, 0x8d949b, 0, 0.1 + i * 0.48, 0, steel);
      break;

    // ---- excluded ----
    case "tires":
      for (let i = 0; i < 3; i++) body = T(0.38, 0.15, 0x1a1a1a, 0, 0.15 + i * 0.28, 0);
      break;
    case "paint cans":
      for (const [x, z, color] of [[0, -0.2, 0x2e86de], [0.1, 0.2, 0xe57373], [-0.25, 0.05, 0xffffff]]) {
        body = C(0.16, 0.16, 0.3, 0xb0b6bb, x, 0.15, z, steel);
        C(0.165, 0.165, 0.08, color, x, 0.26, z);
      }
      break;
    case "oil jugs":
      for (const [x, z] of [[0, -0.2], [0.05, 0.15], [-0.2, 0.05]]) body = B(0.18, 0.35, 0.25, 0xf1c40f, x, 0.18, z);
      break;
    case "chemical drum":
      body = C(0.3, 0.3, 0.9, 0x1f5fa8, 0, 0.45, 0, { roughness: 0.4 });
      B(0.02, 0.25, 0.25, 0xffffff, -0.31, 0.5, 0);
      break;
    case "car batteries":
      for (const z of [-0.2, 0.2]) {
        body = B(0.35, 0.25, 0.3, 0x1b1b1b, 0, 0.13, z);
        C(0.03, 0.03, 0.06, 0xe53935, -0.1, 0.28, z - 0.08);
        C(0.03, 0.03, 0.06, 0x333333, -0.1, 0.28, z + 0.08);
      }
      break;
    case "fluorescent tubes":
      body = B(0.3, 0.2, 1.3, 0xb8875a, 0, 0.1, 0);
      for (let i = 0; i < 4; i++) C(0.025, 0.025, 1.25, 0xf4f8ff, -0.08 + i * 0.05, 0.25, 0, { emissive: 0xffffff, emissiveIntensity: 0.15 }).rotation.x = Math.PI / 2;
      break;
    case "biohazard bag":
      body = S(0.38, 0xd32f2f, 0, 0.36, 0, { roughness: 0.3 });
      B(0.02, 0.2, 0.2, 0xffd54f, -0.37, 0.4, 0);
      break;
    case "drywall and lumber":
      body = B(0.08, 1.2, 1.4, 0xeeeeee, 0.15, 0.6, 0);
      body.rotation.z = -0.15;
      for (let i = 0; i < 4; i++) B(0.09, 0.04, 1.8, 0xd9b48a, -0.2, 0.04 + i * 0.05, -0.1 + i * 0.05).rotation.y = (i - 1.5) * 0.08;
      break;
    case "loose trash":
      for (let i = 0; i < 9; i++) body = B(0.18 + (i % 3) * 0.06, 0.08, 0.15, [0xe8e2d0, 0x9c7a4f, 0xd5d8dc, 0x6d8a5a][i % 4], ((i * 37) % 10) / 10 - 0.5, 0.04, ((i * 53) % 12) / 10 - 0.6);
      break;
    case "junk mountain": {
      const colors = [0x1b1b1b, 0x8e6e53, 0xb8875a, 0x6b7a8f, 0xe9e4da, 0x5b6166];
      for (let i = 0; i < 14; i++) {
        const x = ((i * 31) % 10) / 10 - 0.5;
        const z = ((i * 47) % 16) / 10 - 0.8;
        const y = 0.25 + Math.floor(i / 5) * 0.4;
        body = i % 2 ? S(0.3, colors[i % colors.length], x, y, z) : B(0.5, 0.4, 0.5, colors[i % colors.length], x, y, z);
      }
      break;
    }
    case null:
      break;
    default:
      body = B(0.6, 0.6, 0.6, 0xb8875a, 0, 0.3, 0);
  }

  if (b.kind === "excluded") {
    // The red flag the crew leaves with the photo.
    B(0.05, 1.5, 0.05, 0x333333, -0.45, 1.0, 0.6);
    B(0.04, 0.34, 0.5, 0xe53935, -0.45, 1.6, 0.85, { emissive: 0xb71c1c, emissiveIntensity: 0.6 });
  } else if (b.kind === "recyclable") {
    C(0.18, 0.18, 0.03, 0x2e86de, -0.4, 0.02, 0.7, { emissive: 0x1f5fa8, emissiveIntensity: 0.5 });
  }
  g.userData.body = body;
  if (BAG_PILES.has(b.look)) g.userData.cargoScale = BAG_PILE_SCALE;
  // Items face the street on both kerbs.
  if (b.side < 0) {
    if (b.kind === "compactor") g.scale.x = -1;
    else g.rotation.y = Math.PI;
  }
  return g;
}
