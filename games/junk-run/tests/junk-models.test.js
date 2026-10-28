import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { JUNK_KINDS, JUNK_SIZES, createJunkItem, createJunkPile } from "../src/junk-models.js";

const SEEDS = [1, 2, 3, 7, 11, 19, 42, 99];
// Rough real-world sizes [w, h, d] with the slack each kind's variants need (antennas, pulled drawers, stacks).
const PLAUSIBLE = {
  couch: [[1.8, 2.2], [0.75, 0.95], [0.8, 1.0]],
  fridge: [[0.65, 0.85], [1.6, 1.85], [0.6, 0.85]],
  mattress: [[1.9, 2.1], [0.2, 0.36], [1.4, 1.6]],
  armchair: [[0.8, 1.05], [0.8, 1.05], [0.8, 1.0]],
  dresser: [[1.0, 1.3], [0.85, 1.1], [0.45, 0.8]],
  tv: [[0.5, 0.7], [0.45, 0.95], [0.4, 0.6]],
  boxes: [[0.35, 1.3], [0.5, 1.1], [0.3, 0.85]],
  bags: [[0.9, 1.5], [0.6, 1.15], [0.5, 1.35]],
};
// Curbside heaps the loop is likely to ask for: one to three big items with the small stuff around them.
// The third is the heaviest heap: four big items and three bag clusters overfill the kerb now and then.
const MIXES = [
  ["couch", "mattress", "boxes", "bags", "tv", "boxes", "bags"],
  ["fridge", "dresser", "mattress", "bags", "boxes", "bags", "tv", "boxes"],
  ["armchair", "couch", "mattress", "fridge", "bags", "boxes", "bags", "boxes", "tv", "bags"],
  ["dresser", "armchair", "tv", "boxes", "bags", "boxes"],
  ["mattress", "boxes", "bags", "bags", "boxes", "tv"],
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
    boxes: { lb: 30, units: 1 },
    bags: { lb: 20, units: 1 },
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
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const pile = createJunkPile(kinds, seed);
      const b = boundsOf(pile);
      const { width, depth, height } = pile.userData.footprint;
      const label = `${kinds.join(",")} seed ${seed}`;
      const [w, d] = kinds === MIXES[2] ? [5.3, 2.8] : [5, 2.5];
      assert.ok(width <= w && depth <= d, `${label} footprint ${width.toFixed(2)} x ${depth.toFixed(2)}`);
      assert.ok(Math.abs(width - (b.max.x - b.min.x)) < 1e-4 && Math.abs(depth - (b.max.z - b.min.z)) < 1e-4 && Math.abs(height - b.max.y) < 1e-4);
      assert.ok(Math.abs(b.min.y) < 1e-4 && Math.abs(b.min.x + b.max.x) < 1e-3 && Math.abs(b.min.z + b.max.z) < 1e-3, `${label} centred on the ground`);
      assert.deepEqual([...pile.userData.kinds].sort(), [...kinds].sort(), `${label} keeps every item`);
      const meshes = meshesOf(pile);
      assert.ok(meshes.length <= 5, `${label} has ${meshes.length} meshes`);
      assert.ok(meshes.reduce((n, m) => n + triangles(m), 0) < 25000, `${label} triangles`);
    }
  }
});

test("an unknown kind is refused", () => {
  assert.throws(() => createJunkItem("piano"), /unknown junk kind/);
});
