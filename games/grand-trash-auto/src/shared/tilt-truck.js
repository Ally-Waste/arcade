// The valet's cart: a tilt truck. A grey plastic tub with a sloped nose and a
// lip round the top, on a black steel frame with two big wheels in the
// middle, two casters under the nose and a push handle at the back. It
// faces -z (the nose leads); the bags ride in the tub.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const W = 0.84; // tub width
const FLOOR = 0.36; // tub floor height
const TOP = 0.98; // rim height
const BACK = 0.62; // back wall, z
const NOSE_LOW = -0.28; // where the floor meets the sloped nose
const NOSE_TOP = -0.78; // the nose's top edge

// Where five bags sit in the tub (local to the cart), for a bag of about
// 0.6 m across with its origin 0.27 m above its base.
export const TILT_SPOTS = [
  [-0.2, 0.3], [0.2, 0.32], [-0.18, -0.08], [0.2, -0.06], [0.0, 0.12, 0.34],
].map(([x, z, up = 0]) => new THREE.Vector3(x, FLOOR + 0.25 + up, z));

let parts = null;
function build() {
  if (parts) return parts;
  const grey = new THREE.MeshStandardMaterial({ color: 0x5f6467, roughness: 0.55 });
  const darkGrey = new THREE.MeshStandardMaterial({ color: 0x4d5154, roughness: 0.6 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.45, metalness: 0.5 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
  const hub = new THREE.MeshStandardMaterial({ color: 0x9a9ea2, roughness: 0.4, metalness: 0.6 });
  // A side wall: the tub's profile, thin, with rounded edges.
  const side = new THREE.Shape();
  side.moveTo(BACK, FLOOR);
  side.lineTo(NOSE_LOW, FLOOR);
  side.lineTo(NOSE_TOP, TOP);
  side.lineTo(BACK + 0.04, TOP);
  side.closePath();
  const sideGeo = new THREE.ExtrudeGeometry(side, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.012, bevelSegments: 2 });
  sideGeo.rotateY(-Math.PI / 2); // profile in (z, y), thickness along x
  // The moulded panel on each side.
  const panel = new THREE.Shape();
  panel.moveTo(BACK - 0.08, FLOOR + 0.12);
  panel.lineTo(NOSE_LOW + 0.02, FLOOR + 0.12);
  panel.lineTo(NOSE_TOP + 0.24, TOP - 0.16);
  panel.lineTo(BACK - 0.08, TOP - 0.16);
  panel.closePath();
  const panelGeo = new THREE.ExtrudeGeometry(panel, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.01, bevelSegments: 2 });
  panelGeo.rotateY(-Math.PI / 2);
  const noseLen = Math.hypot(NOSE_TOP - NOSE_LOW, TOP - FLOOR);
  parts = {
    grey, darkGrey, steel, rubber, hub, sideGeo, panelGeo, noseLen,
    floor: new RoundedBoxGeometry(W, 0.035, BACK - NOSE_LOW, 2, 0.012),
    back: new RoundedBoxGeometry(W, TOP - FLOOR, 0.035, 2, 0.012),
    nose: new RoundedBoxGeometry(W, 0.035, noseLen, 2, 0.012),
    lipLong: new RoundedBoxGeometry(0.07, 0.05, BACK - NOSE_TOP + 0.1, 2, 0.018),
    lipEnd: new RoundedBoxGeometry(W + 0.12, 0.05, 0.08, 2, 0.018),
    tube: new THREE.CylinderGeometry(0.018, 0.018, 1, 10),
    tyre: new THREE.CylinderGeometry(0.2, 0.2, 0.09, 24),
    hubGeo: new THREE.CylinderGeometry(0.1, 0.1, 0.1, 18),
    caster: new THREE.CylinderGeometry(0.06, 0.06, 0.04, 14),
  };
  return parts;
}

export function buildTiltTruck() {
  const P = build();
  const g = new THREE.Group();
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    o.castShadow = true;
    o.receiveShadow = true;
    g.add(o);
    return o;
  };
  // The tub.
  add(P.floor, P.grey, 0, FLOOR, (BACK + NOSE_LOW) / 2);
  add(P.back, P.grey, 0, (FLOOR + TOP) / 2, BACK);
  const slope = Math.atan2(TOP - FLOOR, NOSE_LOW - NOSE_TOP);
  add(P.nose, P.grey, 0, (FLOOR + TOP) / 2, (NOSE_LOW + NOSE_TOP) / 2, slope, 0, 0);
  for (const sx of [-1, 1]) {
    add(P.sideGeo, P.grey, sx * (W / 2) + (sx > 0 ? 0.035 : 0), 0, 0);
    add(P.panelGeo, P.darkGrey, sx * (W / 2 + 0.035) + (sx > 0 ? 0.012 : 0), 0, 0);
    add(P.lipLong, P.grey, sx * (W / 2 + 0.02), TOP, (BACK + NOSE_TOP) / 2);
  }
  add(P.lipEnd, P.grey, 0, TOP, BACK + 0.03);
  add(P.lipEnd, P.grey, 0, TOP, NOSE_TOP - 0.02);
  // The frame: rails under the tub, a cross bar, the axle, and the handle.
  const tube = (x, y, z, len, rx, rz) => {
    const t = add(P.tube, P.steel, x, y, z, rx, 0, rz);
    t.scale.y = len;
    return t;
  };
  for (const sx of [-1, 1]) {
    tube(sx * (W / 2 + 0.03), FLOOR - 0.04, 0.12, 1.0, Math.PI / 2, 0);
    // Up the back to the handle.
    tube(sx * (W / 2 + 0.03), FLOOR + 0.34, BACK + 0.11, 0.76, 0.3, 0);
  }
  tube(0, FLOOR + 0.68, BACK + 0.22, W + 0.06, 0, Math.PI / 2); // handle bar
  tube(0, FLOOR - 0.04, -0.36, W + 0.06, 0, Math.PI / 2);
  tube(0, 0.2, 0.12, W + 0.22, 0, Math.PI / 2); // axle
  // Two big wheels in the middle.
  for (const sx of [-1, 1]) {
    add(P.tyre, P.rubber, sx * (W / 2 + 0.1), 0.2, 0.12, 0, 0, Math.PI / 2);
    add(P.hubGeo, P.hub, sx * (W / 2 + 0.1), 0.2, 0.12, 0, 0, Math.PI / 2);
    tube(sx * (W / 2 + 0.05), 0.27, 0.12, 0.16, 0, 0);
  }
  // Two casters under the nose.
  for (const sx of [-1, 1]) {
    add(P.caster, P.rubber, sx * 0.28, 0.06, -0.42, 0, 0, Math.PI / 2);
    tube(sx * 0.28, 0.2, -0.42, 0.26, 0, 0);
  }
  g.userData.spots = TILT_SPOTS;
  return g;
}
