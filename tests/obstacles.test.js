import test from "node:test";
import assert from "node:assert/strict";
import { OBSTACLES, CORE_SHARE, ObstacleDealer, obstacleVariants } from "../src/game/obstacles.js";
import { bake } from "../src/game/world-kit.js";
import { SequenceDirector } from "../src/game/sequences.js";
import { seededRandom } from "../src/game/model.js";
import { routeTheme, COMMUNITIES } from "../src/game/route.js";

// Axis-aligned bounds of every baked triangle, in the variant's own frame.
function triangles(group) {
  const baked = bake(group);
  const out = [];
  for (const mesh of baked.children) {
    const p = mesh.geometry.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      const xs = [0, 1, 2].map((k) => p.getX(i + k)),
        ys = [0, 1, 2].map((k) => p.getY(i + k));
      out.push({ x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) });
    }
  }
  return { draws: baked.children.length, tris: out };
}
const top = (tris) => Math.max(...tris.map((t) => t.y1));
const width = (tris) => Math.max(...tris.map((t) => t.x1)) - Math.min(...tris.map((t) => t.x0));
// True when geometry within 0.3 m of the centre covers every height in [from, to].
const solidCentre = (tris, from, to) => {
  for (let y = from; y <= to; y += 0.05)
    if (!tris.some((t) => t.x1 > -0.3 && t.x0 < 0.3 && t.y0 <= y && t.y1 >= y)) return false;
  return true;
};

test("every new obstacle keeps its class's silhouette band and the draw budget", () => {
  const variants = obstacleVariants();
  assert.equal(variants.length, 14);
  for (const [key, group] of variants) {
    const { draws, tris } = triangles(group);
    const type = key.split(":")[0];
    assert.ok(tris.length <= 600, `${key} has ${tris.length} triangles`);
    assert.ok(draws <= 3, `${key} bakes into ${draws} draws`);
    assert.ok(Math.min(...tris.map((t) => t.y0)) > -0.02, `${key} sits on the ground`);
    assert.ok(width(tris) <= 2.28, `${key} is wider than a lane`);
    if (type === "box") {
      assert.ok(top(tris) >= 0.95 && top(tris) <= 1.15, `${key} top ${top(tris)}`);
      assert.ok(width(tris) >= 1.2, `${key} is too narrow to read as a barrier`);
      assert.ok(solidCentre(tris, 0.05, 0.95), `${key} has a gap a slide could take`);
    } else if (type === "bar") {
      assert.ok(top(tris) <= 2.7, `${key} top ${top(tris)}`);
      const low = tris.filter((t) => t.x1 > -0.7 && t.x0 < 0.7 && t.y0 < 1.55);
      assert.equal(low.length, 0, `${key} has geometry in the slide gap`);
      for (let x = -0.6; x <= 0.6; x += 0.05)
        assert.ok(
          tris.some((t) => t.x0 <= x && t.x1 >= x && t.y0 < 2.3),
          `${key} leaves the overhead open at x ${x.toFixed(2)}`,
        );
    } else {
      assert.ok(top(tris) >= 1.95, `${key} top ${top(tris)}`);
      assert.ok(width(tris) >= 1.2, `${key} is too narrow to read as a wall`);
      assert.ok(solidCentre(tris, 0.3, 1.7), `${key} has a gap in the centre`);
    }
  }
});

const runItems = (seed, distance = 3000) => {
  const director = new SequenceDirector(seededRandom(seed));
  return director
    .takeThrough(distance)
    .filter((e) => OBSTACLES[e.type])
    .map((e) => ({ id: e.id, type: e.type, lane: e.lane, routeDistance: e.distance }));
};
const deal = (items, startTheme = 0) => {
  const dealer = new ObstacleDealer();
  return items.map((item) => dealer.deal(item, startTheme));
};

test("the dealer replays a seed, keeps a row on one variant, and never repeats a beat", () => {
  for (const seed of [1, 42, 420, 929]) {
    const items = runItems(seed);
    const keys = deal(items);
    assert.deepEqual(keys, deal(items));
    assert.ok(keys.every((key, i) => key.split(":")[0] === items[i].type));
    const rows = new Map();
    items.forEach((item, i) => {
      const id = `${item.type}@${item.routeDistance}`;
      if (!rows.has(id)) rows.set(id, []);
      rows.get(id).push(keys[i]);
    });
    for (const [id, row] of rows) {
      // A forced row of boxes or bars is one obstacle; two sofas side by side are two.
      if (!id.startsWith("cart")) assert.equal(new Set(row).size, 1, id);
      else assert.equal(new Set(row).size, row.length, id);
    }
    for (const type of Object.keys(OBSTACLES)) {
      const sequence = [...rows]
        .filter(([id]) => id.startsWith(`${type}@`))
        .map(([, row]) => row);
      for (let i = 1; i < sequence.length; i++)
        assert.notEqual(sequence[i][0], sequence[i - 1].at(-1), `${type} repeats at row ${i}`);
    }
  }
});

test("each obstacle comes from the community it stands in, with the shared core mixed in", () => {
  const items = [1, 42, 420, 929].flatMap((seed) => runItems(seed, 6000));
  const used = new Set();
  let core = 0;
  for (let startTheme = 0; startTheme < COMMUNITIES.length; startTheme++) {
    const keys = deal(items, startTheme);
    keys.forEach((key, i) => {
      used.add(key);
      const [type, id = type] = key.split(":");
      if (id === type) return core++;
      const community = COMMUNITIES[routeTheme(items[i].routeDistance, startTheme)].id;
      assert.ok(OBSTACLES[type].find((v) => v.id === id).fits.includes(community), `${key} in ${community}`);
    });
  }
  const share = core / (items.length * COMMUNITIES.length);
  assert.ok(Math.abs(share - CORE_SHARE) < 0.08, `core share ${share}`);
  for (const [type, variants] of Object.entries(OBSTACLES))
    for (const v of variants) assert.ok(used.has(v.id === type ? type : `${type}:${v.id}`), v.id);
  for (const community of COMMUNITIES)
    for (const variants of Object.values(OBSTACLES))
      assert.ok(variants.filter((v) => v.fits?.includes(community.id)).length >= 2, community.id);
});

test("a forced variant replaces only its own class", () => {
  const dealer = new ObstacleDealer();
  dealer.force(["grill"]);
  assert.equal(dealer.deal({ type: "cart", lane: 0, routeDistance: 300 }), "cart:grill");
  assert.ok(dealer.deal({ type: "box", lane: 0, routeDistance: 300 }).startsWith("box"));
  assert.equal(dealer.deal({ type: "bag", lane: 0, routeDistance: 300 }), "bag");
});
