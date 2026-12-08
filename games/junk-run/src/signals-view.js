// The traffic lights, live: each signal head the art put up (streets.js) lights the lamp its approach shows now
// (traffic.js signalAt), the same clock the drivers and the examiner read. One instanced draw for the lit lenses and
// one for their glow; a head moves only when its light changes.
import * as THREE from "three";
import { signalAt } from "./traffic.js";

const LAMP = { red: [0.31, "#ff3b2f"], amber: [0, "#ffb21f"], green: [-0.31, "#3dff7a"] };
const LENS = 0.12; // m
const GLOW = 0.5; // m

// heads: city.signals; net: traffic.net; of: matchSignals(...).of, art node → district node.
export function createSignalsView(scene, heads, net, of) {
  // Each head's approach: the signalled edge into its junction that arrives most nearly the way the head faces.
  const lit = [];
  for (const h of heads) {
    const node = of.get(h.node);
    if (node === undefined) continue;
    let best = null, bestDot = 0.7;
    for (const e of net.into[node]) {
      if (!e.signal) continue;
      const dot = Math.sin(e.arrive) * h.dx + Math.cos(e.arrive) * h.dz;
      if (dot > bestDot) [best, bestDot] = [e, dot];
    }
    if (best) lit.push({ ...h, edge: best, state: null });
  }
  const lensGeo = new THREE.CircleGeometry(LENS, 14);
  const glowGeo = new THREE.CircleGeometry(GLOW, 20);
  const lens = new THREE.InstancedMesh(lensGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), lit.length);
  const glow = new THREE.InstancedMesh(
    glowGeo,
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    lit.length,
  );
  glow.renderOrder = 2;
  for (const m of [lens, glow]) {
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(m);
  }
  const o = new THREE.Object3D();
  const colour = new THREE.Color();
  const glowColour = new THREE.Color();
  function show(k) {
    const h = lit[k];
    const [y, hex] = LAMP[h.state];
    // In front of the head's lenses, facing its approach.
    const fx = Math.sin(h.facing), fz = Math.cos(h.facing);
    o.rotation.set(0, h.facing, 0);
    o.position.set(h.x + fx * 0.16, h.y + y, h.z + fz * 0.16);
    o.updateMatrix();
    lens.setMatrixAt(k, o.matrix);
    o.position.set(h.x + fx * 0.2, h.y + y, h.z + fz * 0.2);
    o.updateMatrix();
    glow.setMatrixAt(k, o.matrix);
    colour.set(hex);
    lens.setColorAt(k, colour.clone().multiplyScalar(1.6));
    glowColour.copy(colour);
    glow.setColorAt(k, glowColour);
  }
  return {
    count: lit.length,
    update(time) {
      let changed = false;
      for (let k = 0; k < lit.length; k++) {
        const state = signalAt(lit[k].edge, time);
        if (state === lit[k].state) continue;
        lit[k].state = state;
        show(k);
        changed = true;
      }
      if (!changed) return;
      for (const m of [lens, glow]) {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    },
  };
}
