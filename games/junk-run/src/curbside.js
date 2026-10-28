// The junk at the curb and at the station. The assigned stop's pile (built at load, piles.js) waits on the sidewalk;
// while the crew loads, it clears into the top of the truck's box one piece after another, the top of the heap first,
// each on an arc. At the transfer station, the finale, everything hauled tumbles out of the box onto the tipping
// floor and stays there in a heap, the appliances peeling off to the recycling bay.
import * as THREE from "three";

const ARC = 2.4; // m a piece rises on its way into the box
const STAGGER = 0.6; // share of the load over which the pieces set off, one after another
const DUMP_GAP = 0.025; // s between pieces leaving the box at the station: the whole shift's load in about 2 s
const DUMP_FLIGHT = 0.8; // s each is in the air
const HEAP_CELL = 0.3; // m: the grid the station heap settles on

// piles from piles.js; floors { tipping, recycle } as {x, z, yaw, width, depth}: where the dump lands, the
// appliances in the recycling bay and everything else on the tipping floor.
const APPLIANCES = new Set(["fridge", "washer", "dryer"]);
export function createCurbside(scene, world, piles, floors) {
  for (const pile of piles)
    for (const p of pile.pieces) {
      p.mesh.matrixAutoUpdate = false;
      p.mesh.visible = false;
      p.size = new THREE.Box3().setFromBufferAttribute(p.mesh.geometry.attributes.position).getSize(new THREE.Vector3());
      scene.add(p.mesh);
    }
  let run = null;
  let shown = null; // the pile at the curb now
  let dump = null; // { start, pieces: [{ piece, from, to, spin, scored }] }

  const door = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const homeQuat = new THREE.Quaternion();
  const homePos = new THREE.Vector3();
  const homeScale = new THREE.Vector3();
  const truckQuat = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);

  const place = (p, matrix) => {
    p.mesh.matrix.copy(matrix);
    p.mesh.matrixWorldNeedsUpdate = true;
    p.mesh.visible = true;
  };
  const hide = (pile) => pile.pieces.forEach((p) => (p.mesh.visible = false));
  const pileOf = (target) => piles.find((p) => p.job.name === target?.name) ?? null;
  // The top of the box at the back, where the load goes in over the closed door.
  const doorOf = (truck, out) => out.set(truck.x - Math.sin(truck.heading) * 3.0, truck.y + 3.1, truck.z - Math.cos(truck.heading) * 3.0);

  // Settles the pieces on a heap in the middle of the tipping floor: each takes the best of a few spots near the
  // middle, low but close in, so the heap mounds up there.
  function heapOn(pieces, floor) {
    const nx = Math.ceil(floor.width / HEAP_CELL), nz = Math.ceil(floor.depth / HEAP_CELL);
    const height = new Float32Array(nx * nz);
    let r = 7;
    const rand = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    const cos = Math.cos(floor.yaw), sin = Math.sin(floor.yaw);
    return pieces.map((p) => {
      const cw = Math.min(nx, Math.ceil(p.size.x / HEAP_CELL)), cd = Math.min(nz, Math.ceil(p.size.z / HEAP_CELL));
      let best = null;
      for (let k = 0; k < 10; k++) {
        const i = Math.max(0, Math.min(nx - cw, Math.round(nx / 2 - cw / 2 + (rand() + rand() - 1) * nx * 0.3)));
        const j = Math.max(0, Math.min(nz - cd, Math.round(nz / 2 - cd / 2 + (rand() + rand() - 1) * nz * 0.3)));
        let base = 0;
        for (let a = i; a < i + cw; a++) for (let b = j; b < j + cd; b++) base = Math.max(base, height[b * nx + a]);
        const score = base + 0.35 * Math.hypot(i + cw / 2 - nx / 2, j + cd / 2 - nz / 2) * HEAP_CELL;
        if (!best || score < best.score) best = { i, j, base, score };
      }
      for (let a = best.i; a < best.i + cw; a++) for (let b = best.j; b < best.j + cd; b++) height[b * nx + a] = best.base + p.size.y * 0.8;
      const lx = (best.i + cw / 2) * HEAP_CELL - floor.width / 2, lz = (best.j + cd / 2) * HEAP_CELL - floor.depth / 2;
      const x = floor.x + lx * cos + lz * sin, z = floor.z - lx * sin + lz * cos;
      const yaw = floor.yaw + (rand() - 0.5) * 1.2;
      return new THREE.Matrix4().compose(new THREE.Vector3(x, world.heightAt(x, z) + best.base, z), new THREE.Quaternion().setFromAxisAngle(UP, yaw), new THREE.Vector3(1, 1, 1));
    });
  }

  function startDump(e, time, truck) {
    const loaded = e.piles.map((pile) => piles.find((p) => p.job.pile === pile)).filter(Boolean);
    const all = loaded.flatMap((p) => p.pieces);
    const recycled = all.filter((p) => APPLIANCES.has(p.kind));
    const pieces = [...all.filter((p) => !APPLIANCES.has(p.kind)), ...recycled];
    const ends = [...heapOn(pieces.slice(0, pieces.length - recycled.length), floors.tipping), ...heapOn(recycled, floors.recycle)];
    dump = {
      start: time,
      from: doorOf(truck, new THREE.Vector3()),
      pieces: pieces.map((piece, i) => ({ piece, to: ends[i], spin: new THREE.Vector3(Math.sin(i * 7.1), 0.6, Math.cos(i * 3.3)).normalize(), turns: 1.5 + (i % 3), station: i, down: false })),
    };
  }

  return {
    get dumping() {
      return Boolean(dump && dump.pieces.some((p) => !p.down));
    },
    // events: what stepRun returned since the last frame; time in seconds. Returns what landed this frame, for the
    // sound and the tally: [{ kind, last }] for a piece reaching the box (last: the pile's last piece), [{ kind,
    // station: i }] for the i-th piece landing on the tipping floor.
    update(r, truck, events, time) {
      const landed = [];
      if (r !== run) {
        run = r;
        for (const pile of piles) hide(pile);
        shown = null;
        dump = null;
      }
      for (const e of events) {
        if (e.type === "loaded") {
          const pile = pileOf(e.stop);
          if (pile) hide(pile);
          if (pile === shown) shown = null;
        }
        if (e.type === "dumped") startDump(e, time, truck);
      }

      // The assigned stop's pile, waiting or flying into the box as the crew loads.
      const want = run.target.kind === "pickup" && run.phase !== "over" ? pileOf(run.target) : null;
      if (want !== shown) {
        if (shown) hide(shown);
        shown = want;
        if (shown) for (const p of shown.pieces) place(p, p.home);
      }
      if (shown) {
        doorOf(truck, door);
        truckQuat.setFromAxisAngle(UP, truck.heading);
        const n = shown.pieces.length;
        shown.pieces.forEach((p, i) => {
          const begin = (i / n) * STAGGER;
          const t = Math.min(1, Math.max(0, (run.progress - begin) / (1 - STAGGER)));
          if (t >= 1) {
            if (p.mesh.visible) landed.push({ kind: p.kind, last: i === n - 1 });
            p.mesh.visible = false;
            return;
          }
          p.home.decompose(homePos, homeQuat, homeScale);
          const e = 1 - (1 - t) * (1 - t);
          pos.lerpVectors(homePos, door, e);
          pos.y += Math.sin(Math.PI * e) * ARC;
          quat.slerpQuaternions(homeQuat, truckQuat, e);
          // Into the box: the piece shrinks away as it drops in, rather than passing through the walls.
          scale.setScalar(1 - Math.max(0, (e - 0.6) / 0.4));
          p.mesh.matrix.compose(pos, quat, scale);
          p.mesh.matrixWorldNeedsUpdate = true;
          p.mesh.visible = true;
        });
      }

      // The dump: up out of the top of the box, over, and down onto the heap.
      if (dump) {
        for (const [i, d] of dump.pieces.entries()) {
          const t = (time - dump.start - i * DUMP_GAP) / DUMP_FLIGHT;
          if (t < 0) continue;
          if (t >= 1) {
            if (!d.down) {
              d.down = true;
              place(d.piece, d.to);
              landed.push({ kind: d.piece.kind, station: d.station });
            }
            continue;
          }
          d.to.decompose(homePos, homeQuat, homeScale);
          pos.lerpVectors(dump.from, homePos, t);
          pos.y += Math.sin(Math.PI * t) * 3 * (1 - t * 0.3);
          quat.setFromAxisAngle(d.spin, (1 - t) * d.turns * Math.PI).premultiply(homeQuat);
          scale.setScalar(Math.min(1, t * 4));
          d.piece.mesh.matrix.compose(pos, quat, scale);
          d.piece.mesh.matrixWorldNeedsUpdate = true;
          d.piece.mesh.visible = true;
        }
      }
      return landed;
    },
  };
}
