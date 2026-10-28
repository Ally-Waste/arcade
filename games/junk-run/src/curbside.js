// The pile waiting at the curb for the assigned stop, built from the junk models and heaped on the sidewalk edge. While the crew loads, the pile clears into the open back of the box one piece after another,
// each on an arc. At the transfer station the load flies out.
import * as THREE from "three";
import { JUNK_KINDS, createJunkItem } from "./junk-models.js";

const GAP = 0.25; // m between pieces along the curb
const BACK = 0.6; // m from the curb line to the near edge of the pile
const ARC = 2.2; // m a piece rises on its way into the box
const STAGGER = 0.6; // share of the load over which the pieces set off, one after another
const FLYERS = 8;

export function createCurbside(scene, world) {
  let stop = null; // the pickup whose pile is at the curb
  let pieces = []; // [{ object, home: Vector3, yaw }]
  let flight = null;
  const into = new THREE.Vector3();
  const box = new THREE.Box3();
  const size = new THREE.Vector3();

  const flyers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.6, 0.7), new THREE.MeshLambertMaterial({ color: "#a67b48" }), FLYERS);
  flyers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  flyers.frustumCulled = false;
  flyers.visible = false;
  scene.add(flyers);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const at = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const none = new THREE.Vector3(0, 0, 0);
  const spin = new THREE.Vector3(1, 1, 0).normalize();

  function clear() {
    for (const p of pieces) scene.remove(p.object);
    pieces = [];
    stop = null;
  }

  // Lays the pile along the curb, the street direction each model's long side: the big pieces in a row on the
  // sidewalk, the one-unit pieces (bags, boxes, a TV) heaped on top of them, so a stop reads as one mound.
  function lay(s) {
    clear();
    stop = s;
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    const made = s.pile.items.map((kind) => {
      const object = createJunkItem(kind);
      box.setFromObject(object).getSize(size);
      return { object, kind, length: size.x, depth: size.z, height: size.y, small: JUNK_KINDS[kind].units < 2 };
    });
    const base = made.filter((p) => !p.small);
    const heap = made.filter((p) => p.small);
    if (!base.length) base.push(heap.shift());
    const total = base.reduce((n, p) => n + p.length, 0) + GAP * (base.length - 1);
    const place = (p, centre, out, lift, i) => {
      const x = s.curb.x + s.out.x * out + fx * centre;
      const z = s.curb.z + s.out.z * out + fz * centre;
      const home = new THREE.Vector3(x, world.heightAt(x, z) + 0.15 + lift, z);
      const yaw = s.heading - Math.PI / 2 + (i % 2 ? 0.12 : -0.08);
      p.object.position.copy(home);
      p.object.rotation.set(0, yaw, 0);
      scene.add(p.object);
      return { object: p.object, home, yaw, kind: p.kind, landed: false };
    };
    let along = -total / 2;
    const laid = base.map((p, i) => {
      const piece = place(p, along + p.length / 2, BACK + p.depth / 2, 0, i);
      piece.centre = along + p.length / 2;
      piece.top = p.height;
      piece.out = BACK + p.depth / 2;
      along += p.length + GAP;
      return piece;
    });
    const heaped = heap.map((p, i) => {
      const under = laid[i % laid.length];
      const piece = place(p, under.centre + (i % 2 ? 0.3 : -0.3), under.out, under.top, i + 1);
      under.top += p.height * 0.8;
      return piece;
    });
    pieces = [...heaped.reverse(), ...laid]; // the top of the heap goes first
  }

  return {
    // events: what stepRun returned since the last frame. time in seconds. Returns what landed this frame, for the
    // sound: [{ kind }] for a piece reaching the box, [{ station: i }] for the i-th piece out at the station.
    update(run, truck, events, time) {
      const landed = [];
      for (const e of events) {
        if (e.type === "loaded") clear();
        if (e.type === "dumped") flight = { start: time, count: Math.min(FLYERS, e.units), down: 0, x: truck.x, y: truck.y, z: truck.z, heading: truck.heading };
      }
      const target = run.target.kind === "pickup" && run.phase !== "over" ? run.target : null;
      if ((target?.name ?? null) !== (stop?.name ?? null)) {
        if (target) lay(target);
        else clear();
      }
      if (stop) {
        const fx = Math.sin(truck.heading);
        const fz = Math.cos(truck.heading);
        into.set(truck.x - fx * 3.4, truck.y + 1.4, truck.z - fz * 3.4);
        const n = pieces.length;
        pieces.forEach((p, i) => {
          const begin = (i / n) * STAGGER;
          const t = Math.min(1, Math.max(0, (run.progress - begin) / (1 - STAGGER)));
          const e = 1 - (1 - t) * (1 - t);
          p.object.visible = t < 1;
          if (t >= 1 && !p.landed) landed.push({ kind: p.kind });
          p.landed = t >= 1;
          p.object.position.lerpVectors(p.home, into, e);
          p.object.position.y += Math.sin(Math.PI * e) * ARC;
          p.object.rotation.set(0, p.yaw + e * (truck.heading - p.yaw), Math.sin(Math.PI * e) * 0.3);
        });
      }

      flyers.visible = Boolean(flight);
      if (flight) {
        const t = time - flight.start;
        if (t > 1.4) flight = null;
        else {
          // A piece is down in the bay as its arc falls back through the height it left at.
          while (flight.down < flight.count && t - flight.down * 0.06 >= 0.9) landed.push({ station: flight.down++ });
          const fx = Math.sin(flight.heading);
          const fz = Math.cos(flight.heading);
          for (let i = 0; i < FLYERS; i++) {
            const delay = i * 0.06;
            const s = Math.max(0, t - delay);
            const spread = (i / (FLYERS - 1) - 0.5) * 1.6;
            const back = 3.6 + s * 6;
            const x = flight.x - fx * back - fz * spread * s * 3;
            const z = flight.z - fz * back + fx * spread * s * 3;
            const y = flight.y + 1.6 + s * 5 - 5 * s * s;
            q.setFromAxisAngle(spin, s * 6 + i);
            m.compose(at.set(x, y, z), q, i < flight.count && t > delay ? one : none);
            flyers.setMatrixAt(i, m);
          }
          flyers.instanceMatrix.needsUpdate = true;
        }
      }
      return landed;
    },
  };
}
