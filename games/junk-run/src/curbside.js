// What waits at the curb: the item and a property manager waving beside it. While the crew loads, the item arcs
// from the curb into the open back of the box. At the transfer station the load flies out. Placeholder shapes, one
// draw each, for the art pass to replace.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// [width x, height y, depth z, centre x, centre y, centre z, colour]
const PARTS = {
  couch: [
    [2.0, 0.45, 0.9, 0, 0.32, 0, "#5f7a86"],
    [2.0, 0.55, 0.22, 0, 0.75, -0.34, "#5f7a86"],
    [0.22, 0.35, 0.9, -0.92, 0.6, 0, "#516a75"],
    [0.22, 0.35, 0.9, 0.92, 0.6, 0, "#516a75"],
    [1.7, 0.1, 0.65, 0, 0.6, 0.06, "#6f8b97"],
  ],
  fridge: [
    [0.8, 1.75, 0.72, 0, 0.88, 0, "#eceae2"],
    [0.06, 0.6, 0.05, 0.3, 1.25, 0.38, "#3a3a3a"],
    [0.06, 0.4, 0.05, 0.3, 0.45, 0.38, "#3a3a3a"],
  ],
  mattress: [
    [1.4, 0.26, 1.95, 0, 0.14, 0, "#e7dfc9"],
    [1.42, 0.06, 1.97, 0, 0.2, 0, "#c9d6e2"],
  ],
  pile: [
    [0.7, 0.6, 0.6, -0.4, 0.3, 0.1, "#2f3133"],
    [0.6, 0.5, 0.55, 0.35, 0.25, -0.15, "#2f3133"],
    [0.55, 0.45, 0.55, 0.1, 0.82, 0, "#b88a55"],
    [0.5, 0.4, 0.5, 0.45, 0.2, 0.45, "#a67b48"],
  ],
};
const MANAGER = [
  [0.22, 0.85, 0.24, -0.13, 0.43, 0, "#2d3440"],
  [0.22, 0.85, 0.24, 0.13, 0.43, 0, "#2d3440"],
  [0.56, 0.72, 0.3, 0, 1.22, 0, "#8ed53f"],
  [0.14, 0.62, 0.16, -0.36, 1.2, 0, "#8ed53f"],
  [0.3, 0.32, 0.3, 0, 1.78, 0, "#c99a78"],
];
const ARM = [[0.14, 0.62, 0.16, 0, 0.3, 0, "#8ed53f"]];

function build(parts) {
  const geometries = parts.map(([w, h, d, x, y, z, colour]) => {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
    const c = new THREE.Color(colour);
    g.setAttribute("color", new THREE.Float32BufferAttribute(new Array(g.attributes.position.count).fill([c.r, c.g, c.b]).flat(), 3));
    return g;
  });
  return mergeGeometries(geometries);
}

const FLYERS = 8;
const LOAD_ARC = 2.2; // m the item rises on its way into the box
const LINGER = 2.5; // s the manager stays to wave the truck off

export function createCurbside(scene, world) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const items = Object.fromEntries(Object.entries(PARTS).map(([name, parts]) => [name, new THREE.Mesh(build(parts), material)]));
  const manager = new THREE.Mesh(build(MANAGER), material);
  const arm = new THREE.Mesh(build(ARM), material);
  arm.position.set(0.36, 1.5, 0);
  manager.add(arm);
  const flyers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.6, 0.7), new THREE.MeshLambertMaterial({ color: "#a67b48" }), FLYERS);
  flyers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  flyers.frustumCulled = false;
  for (const mesh of [...Object.values(items), manager, flyers]) {
    mesh.castShadow = true;
    mesh.visible = false;
    scene.add(mesh);
  }

  let stop = null; // the pickup whose item is at the curb
  let waveFrom = null; // where the manager stands, which lags a loaded stop by LINGER
  let waveUntil = 0;
  let flight = null;
  const from = new THREE.Vector3();
  const into = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const none = new THREE.Vector3(0, 0, 0);
  const spin = new THREE.Vector3(1, 1, 0).normalize();
  const at = new THREE.Vector3();

  const curbPoint = (s, along, out) => {
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    const x = s.curb.x + s.out.x * out + fx * along;
    const z = s.curb.z + s.out.z * out + fz * along;
    return new THREE.Vector3(x, world.heightAt(x, z) + 0.15, z);
  };

  function show(s) {
    for (const mesh of Object.values(items)) mesh.visible = false;
    stop = s;
    if (!s) return;
    const mesh = items[s.item.name];
    mesh.visible = true;
    mesh.position.copy(curbPoint(s, 0, 1.2));
    mesh.rotation.set(0, s.heading, 0);
  }

  return {
    // events: what stepRun returned since the last frame. time in seconds.
    update(run, truck, events, time) {
      for (const e of events) {
        if (e.type === "loaded") {
          if (stop) items[stop.item.name].visible = false;
          waveFrom = e.stop;
          waveUntil = time + LINGER;
          stop = null;
        }
        if (e.type === "dumped") flight = { start: time, count: Math.min(FLYERS, e.units), x: truck.x, y: truck.y, z: truck.z, heading: truck.heading };
      }
      const target = run.target.kind === "pickup" && run.phase !== "over" ? run.target : null;
      if ((target?.name ?? null) !== (stop?.name ?? null)) show(target);
      if (stop) {
        const mesh = items[stop.item.name];
        from.copy(curbPoint(stop, 0, 1.2));
        const p = run.progress;
        if (p > 0) {
          const fx = Math.sin(truck.heading);
          const fz = Math.cos(truck.heading);
          into.set(truck.x - fx * 3.4, truck.y + 1.4, truck.z - fz * 3.4);
          const e = 1 - (1 - p) * (1 - p);
          mesh.position.lerpVectors(from, into, e);
          mesh.position.y += Math.sin(Math.PI * e) * LOAD_ARC;
          mesh.rotation.set(0, stop.heading + e * (truck.heading - stop.heading), Math.sin(Math.PI * e) * 0.3);
        } else {
          mesh.position.copy(from);
          mesh.rotation.set(0, stop.heading, 0);
        }
      }

      const standAt = waveFrom && time < waveUntil ? waveFrom : stop;
      manager.visible = Boolean(standAt);
      if (standAt) {
        manager.position.copy(curbPoint(standAt, 2.2, 1.8));
        manager.rotation.set(0, Math.atan2(-standAt.out.x, -standAt.out.z), 0);
        arm.rotation.set(0, 0, Math.PI - 0.5 + Math.sin(time * 9) * 0.45);
      }

      flyers.visible = Boolean(flight);
      if (flight) {
        const t = time - flight.start;
        if (t > 1.4) flight = null;
        else {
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
    },
  };
}
