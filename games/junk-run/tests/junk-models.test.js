import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { JUNK_KINDS, JUNK_SIZES, createJunkItem, createJunkPile, layJunkPile } from "../src/junk-models.js";
import { interpenetrations } from "../tools/junk-overlap.mjs";

const SEEDS = [1, 2, 3, 7, 11, 19, 42, 99];
// Rough real-world sizes [w, h, d] with the slack each kind's variants need (antennas, pulled drawers, a propped
// washer lid, short and tall bookcases).
const PLAUSIBLE = {
  couch: [[1.8, 2.2], [0.75, 0.95], [0.8, 1.0]],
  fridge: [[0.65, 0.85], [1.6, 1.85], [0.6, 0.85]],
  mattress: [[1.9, 2.1], [0.2, 0.36], [1.4, 1.6]],
  armchair: [[0.8, 1.05], [0.8, 1.05], [0.8, 1.0]],
  dresser: [[1.0, 1.3], [0.85, 1.1], [0.45, 0.8]],
  tv: [[0.5, 0.7], [0.45, 0.95], [0.4, 0.6]],
  desk: [[1.1, 1.55], [0.72, 0.8], [0.58, 0.9]],
  washer: [[0.65, 0.72], [1.0, 1.4], [0.6, 0.7]],
  dryer: [[0.7, 0.78], [1.0, 1.15], [0.6, 0.76]],
  boxspring: [[1.95, 2.05], [0.12, 0.25], [1.45, 1.6]],
  bookshelf: [[0.7, 0.95], [0.95, 1.9], [0.25, 0.38]],
  recliner: [[0.9, 1.1], [0.9, 1.05], [0.85, 0.95]],
};
// Bulky heaps like the game's stops: eight or nine pieces, a few scored ones topped up with more furniture.
const MIXES = [
  ["couch", "mattress", "dresser", "desk", "tv", "boxspring", "armchair", "washer", "dryer"],
  ["couch", "mattress", "boxspring", "tv", "armchair", "desk", "dresser", "tv"],
  ["fridge", "dresser", "mattress", "boxspring", "recliner", "tv", "bookshelf", "desk"],
  ["washer", "dryer", "armchair", "mattress", "tv", "desk", "dresser", "recliner"],
  ["desk", "bookshelf", "recliner", "tv", "mattress", "armchair", "boxspring", "dresser"],
];
// The kerb the game gives a pile: 6 m along it, as deep as the sidewalk allows. A full pile on the narrowest
// sidewalk may spread a little along the kerb.
const FOOTPRINTS = [
  { width: 6, depth: 3, slack: [0, 0] },
  { width: 6, depth: 2.2, slack: [0, 0] },
  { width: 6, depth: 1.6, slack: [0.7, 0.25] },
];
// The stop ring #8ed53f in sRGB: chroma (max - min) 0.59, HSV saturation 0.70.
const RING = { chroma: 0.59, saturation: 0.7 };

const boundsOf = (object) => new THREE.Box3().setFromObject(object);
const meshesOf = (object) => {
  const list = [];
  object.traverse((o) => o.isMesh && list.push(o));
  return list;
};
const triangles = (mesh) => (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3;

test("the module imports and builds in plain node, without a DOM", () => {
  assert.equal(typeof document, "undefined");
  assert.doesNotThrow(() => createJunkItem("couch"));
});

test("junk kinds carry the scored weights and box units", () => {
  assert.deepEqual(JUNK_KINDS, {
    couch: { lb: 150, units: 3 },
    fridge: { lb: 250, units: 3 },
    mattress: { lb: 60, units: 2 },
    armchair: { lb: 70, units: 2 },
    dresser: { lb: 120, units: 2 },
    tv: { lb: 40, units: 1 },
    desk: { lb: 90, units: 2 },
    washer: { lb: 170, units: 3 },
    dryer: { lb: 120, units: 2 },
    boxspring: { lb: 45, units: 2 },
    bookshelf: { lb: 60, units: 2 },
    recliner: { lb: 90, units: 2 },
  });
  assert.deepEqual(Object.keys(JUNK_SIZES).sort(), Object.keys(JUNK_KINDS).sort());
});

test("every kind builds at real-world size, long side along x, sitting on y = 0 and centred on its footprint", () => {
  for (const kind of Object.keys(JUNK_KINDS)) {
    for (const seed of SEEDS) {
      const item = createJunkItem(kind, seed);
      const b = boundsOf(item);
      const size = b.getSize(new THREE.Vector3()).toArray();
      assert.ok(Math.abs(b.min.y) < 1e-4, `${kind} ${seed} bottom at ${b.min.y}`);
      assert.ok(size[0] >= size[2], `${kind} ${seed} is ${size[0].toFixed(2)} along x but ${size[2].toFixed(2)} along z`);
      assert.ok(Math.abs(b.min.x + b.max.x) < 1e-3 && Math.abs(b.min.z + b.max.z) < 1e-3, `${kind} ${seed} centred`);
      size.forEach((v, i) => {
        const [lo, hi] = PLAUSIBLE[kind][i];
        assert.ok(v >= lo && v <= hi, `${kind} ${seed} axis ${i} is ${v.toFixed(2)} m, expected ${lo}..${hi}`);
        assert.ok(v <= JUNK_SIZES[kind][i] + 1e-3, `${kind} ${seed} axis ${i} ${v.toFixed(3)} exceeds JUNK_SIZES`);
      });
      assert.deepEqual(item.userData.size.map((v) => +v.toFixed(4)), size.map((v) => +v.toFixed(4)));
      assert.equal(item.userData.kind, kind);
      assert.equal(item.userData.lb, JUNK_KINDS[kind].lb);
    }
  }
});

test("an item is one shadowed draw that shares its material with every other item", () => {
  const items = Object.keys(JUNK_KINDS).map((kind) => createJunkItem(kind, 5));
  for (const item of items) {
    const meshes = meshesOf(item);
    assert.equal(meshes.length, 1, `${item.userData.kind} draws`);
    assert.ok(meshes[0].castShadow && meshes[0].receiveShadow);
    assert.ok(triangles(meshes[0]) < 6000, `${item.userData.kind} has ${triangles(meshes[0])} triangles`);
    assert.equal(meshes[0].material, meshesOf(items[0])[0].material);
  }
});

test("seeds vary an item and repeat exactly", () => {
  const a = createJunkItem("couch", 3).geometry.attributes.color.array;
  const b = createJunkItem("couch", 3).geometry.attributes.color.array;
  const c = createJunkItem("couch", 4).geometry.attributes.color.array;
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test("junk colours stay well under the stop ring's saturation", () => {
  const c = new THREE.Color();
  for (const kind of Object.keys(JUNK_KINDS)) {
    for (const seed of SEEDS) {
      const colours = createJunkItem(kind, seed).geometry.attributes.color;
      let chroma = 0, saturation = 0;
      for (let i = 0; i < colours.count; i++) {
        c.setRGB(colours.getX(i), colours.getY(i), colours.getZ(i)).convertLinearToSRGB();
        const max = Math.max(c.r, c.g, c.b), min = Math.min(c.r, c.g, c.b);
        chroma = Math.max(chroma, max - min);
        // Near-black grime has a high ratio but no colour to speak of; judge saturation where there is light.
        if (max > 0.35) saturation = Math.max(saturation, (max - min) / max);
      }
      assert.ok(chroma < RING.chroma * 0.7, `${kind} ${seed} reaches chroma ${chroma.toFixed(2)}`);
      assert.ok(saturation < RING.saturation - 0.1, `${kind} ${seed} reaches saturation ${saturation.toFixed(2)}`);
    }
  }
});

test("a pile repeats exactly for its seed and differs across seeds", () => {
  const shape = (pile) => {
    const b = boundsOf(pile);
    return { vertices: pile.geometry.attributes.position.count, min: b.min.toArray(), max: b.max.toArray() };
  };
  assert.deepEqual(shape(createJunkPile(MIXES[2], 8)), shape(createJunkPile(MIXES[2], 8)));
  assert.notDeepEqual(shape(createJunkPile(MIXES[2], 8)), shape(createJunkPile(MIXES[2], 9)));
});

test("a pile fits the kerb footprint, sits on the ground centred, and is a handful of draws", () => {
  for (const kinds of MIXES) {
    for (const [i, { width: w, depth: d, slack }] of FOOTPRINTS.entries()) {
      const seed = 1 + i + MIXES.indexOf(kinds) * 3;
      const pile = createJunkPile(kinds, seed, { width: w, depth: d });
      const b = boundsOf(pile);
      const { width, depth, height } = pile.userData.footprint;
      const label = `${kinds.join(",")} seed ${seed} in ${w} x ${d}`;
      assert.ok(width <= w + slack[0] + 1e-3 && depth <= d + slack[1] + 1e-3, `${label} footprint ${width.toFixed(2)} x ${depth.toFixed(2)}`);
      assert.ok(Math.abs(width - (b.max.x - b.min.x)) < 1e-4 && Math.abs(depth - (b.max.z - b.min.z)) < 1e-4 && Math.abs(height - b.max.y) < 1e-4);
      assert.ok(Math.abs(b.min.y) < 1e-4 && Math.abs(b.min.x + b.max.x) < 1e-3 && Math.abs(b.min.z + b.max.z) < 1e-3, `${label} centred on the ground`);
      assert.deepEqual([...pile.userData.kinds].sort(), [...kinds].sort(), `${label} keeps every item`);
      const meshes = meshesOf(pile);
      assert.ok(meshes.length <= 5, `${label} has ${meshes.length} meshes`);
      assert.ok(meshes.reduce((n, m) => n + triangles(m), 0) < 30000, `${label} triangles`);
    }
  }
});

test("no piece of a pile passes through another", () => {
  const { pieces } = layJunkPile(MIXES[0], 1, FOOTPRINTS[0]);
  const moved = pieces.map((p, i) => (i === 1 ? { ...p, matrix: pieces[0].matrix.clone() } : p));
  assert.notDeepEqual(interpenetrations(moved), [], "a piece moved onto another is caught");
  for (const kinds of MIXES) {
    for (const footprint of FOOTPRINTS) {
      for (const seed of [1, 2]) {
        const hits = interpenetrations(layJunkPile(kinds, seed, footprint).pieces);
        assert.deepEqual(hits, [], `${kinds.join(",")} seed ${seed} in ${footprint.width} x ${footprint.depth}`);
      }
    }
  }
});

// Where a piece stands: its footprint centre, the way its front faces, and which way its own axes point.
const pose = (piece) => {
  piece.geometry.computeBoundingBox();
  const centre = piece.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(piece.matrix);
  const axis = (k) => new THREE.Vector3().setFromMatrixColumn(piece.matrix, k).normalize();
  const world = new THREE.Box3().setFromBufferAttribute(piece.geometry.attributes.position).applyMatrix4(piece.matrix);
  return { centre, x: axis(0), y: axis(1), z: axis(2), world };
};

test("a washer and a dryer in one pile stand side by side, fronts to the street", () => {
  for (const kinds of MIXES.filter((m) => m.includes("washer") && m.includes("dryer"))) {
    for (const footprint of FOOTPRINTS) {
      for (const seed of [1, 2, 3, 4]) {
        const { pieces } = layJunkPile(kinds, seed, footprint);
        const pair = ["washer", "dryer"].map((k) => pieces.find((p) => p.kind === k));
        const [w, d] = pair.map(pose);
        const label = `${kinds.join(",")} seed ${seed} in ${footprint.width} x ${footprint.depth}`;
        assert.ok(w.world.min.y < 1e-3 && d.world.min.y < 1e-3, `${label} both on the ground`);
        assert.ok(w.z.dot(d.z) > 0.999 && w.z.z > 0.9, `${label} fronts parallel, toward the street`);
        const apart = d.centre.clone().sub(w.centre);
        const gap = Math.abs(apart.dot(w.x)) - (pair[0].size[0] + pair[1].size[0]) / 2, across = Math.abs(apart.dot(w.z));
        assert.ok(gap > 0 && gap < 0.08 && across < 0.06, `${label} ${gap.toFixed(2)} m between their sides, ${across.toFixed(2)} out of line`);
      }
    }
  }
});

test("a mattress or box spring either lies flat or stands leaning a little off upright", () => {
  for (const kinds of MIXES) {
    for (const footprint of FOOTPRINTS) {
      for (const seed of [1, 2, 3]) {
        for (const piece of layJunkPile(kinds, seed, footprint).pieces.filter((p) => p.kind === "mattress" || p.kind === "boxspring")) {
          const { y, world } = pose(piece);
          const label = `${piece.kind} in ${kinds.join(",")} seed ${seed} in ${footprint.width} x ${footprint.depth}`;
          const tilt = Math.acos(Math.min(1, Math.abs(y.y)));
          const flat = tilt < 0.1;
          const leaning = tilt > Math.PI / 2 - 0.4 && tilt < Math.PI / 2 - 0.1 && world.min.y < 1e-3;
          assert.ok(flat || leaning, `${label} faces ${tilt.toFixed(2)} rad off up`);
        }
      }
    }
  }
});

test("an unknown kind is refused", () => {
  assert.throws(() => createJunkItem("piano"), /unknown junk kind/);
});
