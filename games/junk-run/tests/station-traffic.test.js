import test from "node:test";
import assert from "node:assert/strict";
import { course, district, setup } from "../tools/simulate.mjs";
import { TRAFFIC, createTraffic, pointOn } from "../src/traffic.js";
import { STEP } from "../src/truck.js";

const site = course.transfer.station;

test("no lane runs through the transfer station's yard", () => {
  const { traffic } = setup({ cars: false });
  const at = { x: 0, z: 0 };
  for (const e of traffic.net.edges)
    for (const off of e.lanes)
      for (let s = 0; s <= e.len; s += 1) {
        pointOn(e, s, off, at);
        assert.ok(!site.inside(at.x, at.z), `${e.name} crosses the station at ${at.x.toFixed(0)}, ${at.z.toFixed(0)}`);
      }
});

test("a car whose queue would leave it standing in a keep-clear box waits short of the box instead", () => {
  const run = (keepClear) => {
    const probe = createTraffic(district, { heightAt: () => 0, signalNodes: new Set(), rules: { ...TRAFFIC, cars: [2, 2], buses: 0 } });
    const e = probe.net.edges.find((x) => !x.alley && x.len > 160 && x.lanes.length === 1 && x.next !== null);
    const centre = pointOn(e, 80, 0, {});
    const traffic = createTraffic(district, {
      heightAt: () => 0,
      signalNodes: new Set(),
      rules: { ...TRAFFIC, cars: [2, 2], buses: 0 },
      keepClear: keepClear ? [{ x: centre.x, z: centre.z, r: 15 }] : [],
    });
    const edge = traffic.net.edges[e.id];
    const [leader, follower] = traffic.vehicles.filter((v) => v.kind !== "cable" && v.kind !== "bus");
    // The leader stands just past the box; the follower comes up behind it.
    traffic.place(leader, edge, 0, 95 + leader.half + 2);
    leader.v = 0;
    leader.v0 = 0;
    traffic.place(follower, edge, 0, 20);
    follower.v = 10;
    // The truck parked 40 m off the street, so traffic stays around (it is recycled far from the truck).
    const side = { x: centre.x - Math.cos(centre.heading) * 40, z: centre.z + Math.sin(centre.heading) * 40, y: 0, heading: 0, vx: 0, vz: 0, yawRate: 0 };
    for (let i = 0; i < 15 / STEP; i++) {
      traffic.step(STEP, side);
      leader.v = 0;
      leader.s = Math.min(leader.s, 95 + leader.half + 2);
    }
    return { front: follower.edge === edge ? follower.s + follower.half : Infinity, v: follower.v, leaderAt: leader.s, sameEdge: follower.edge === edge };
  };
  const kept = run(true);
  assert.ok(kept.v < 0.3, `it stopped: ${JSON.stringify(kept)}`);
  assert.ok(kept.front <= 65.5, `it waits short of the box: front at ${kept.front.toFixed(1)} m, box from 65 m`);
  const without = run(false);
  assert.ok(without.front > 66, `without the box it would have stood in it: front at ${without.front.toFixed(1)} m`);
});
