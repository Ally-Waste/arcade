// Placeholder junk models: plain coloured boxes with the art pass's API, which replaces this file at merge.
// createJunkItem(kind) returns a model standing on y = 0, centred on x and z, its long side along x.
import * as THREE from "three";

export const JUNK_KINDS = {
  couch: { lb: 150, units: 3 },
  fridge: { lb: 250, units: 3 },
  mattress: { lb: 60, units: 2 },
  armchair: { lb: 70, units: 2 },
  dresser: { lb: 120, units: 2 },
  tv: { lb: 40, units: 1 },
  boxes: { lb: 30, units: 1 },
  bags: { lb: 20, units: 1 },
};

// [width x, height y, depth z, centre x, centre y, centre z, colour]
const SHAPES = {
  couch: [
    [2.0, 0.45, 0.9, 0, 0.32, 0, "#5f7a86"],
    [2.0, 0.55, 0.22, 0, 0.75, -0.34, "#5f7a86"],
    [0.22, 0.35, 0.9, -0.92, 0.6, 0, "#516a75"],
    [0.22, 0.35, 0.9, 0.92, 0.6, 0, "#516a75"],
  ],
  fridge: [
    [0.8, 1.75, 0.72, 0, 0.88, 0, "#eceae2"],
    [0.06, 0.6, 0.05, 0.3, 1.25, 0.38, "#3a3a3a"],
  ],
  mattress: [[1.95, 0.26, 1.4, 0, 0.13, 0, "#e7dfc9"]],
  armchair: [
    [0.9, 0.45, 0.85, 0, 0.3, 0, "#8a5a44"],
    [0.9, 0.5, 0.2, 0, 0.75, -0.32, "#8a5a44"],
  ],
  dresser: [
    [1.2, 0.95, 0.5, 0, 0.48, 0, "#7b5a3c"],
    [1.1, 0.04, 0.02, 0, 0.62, 0.26, "#4a3524"],
    [1.1, 0.04, 0.02, 0, 0.32, 0.26, "#4a3524"],
  ],
  tv: [
    [1.0, 0.6, 0.12, 0, 0.42, 0, "#222428"],
    [0.3, 0.12, 0.25, 0, 0.06, 0, "#222428"],
  ],
  boxes: [
    [0.6, 0.5, 0.5, -0.2, 0.25, 0, "#b88a55"],
    [0.5, 0.4, 0.45, 0.35, 0.2, 0.1, "#a67b48"],
    [0.45, 0.4, 0.4, 0, 0.7, 0, "#c29660"],
  ],
  bags: [
    [0.6, 0.55, 0.55, -0.3, 0.28, 0, "#2f3133"],
    [0.55, 0.5, 0.5, 0.3, 0.25, 0.1, "#2f3133"],
    [0.5, 0.45, 0.45, 0, 0.7, 0, "#3a3d40"],
  ],
};

const materials = new Map();
const material = (colour) => {
  if (!materials.has(colour)) materials.set(colour, new THREE.MeshLambertMaterial({ color: colour }));
  return materials.get(colour);
};

export function createJunkItem(kind) {
  const group = new THREE.Group();
  for (const [w, h, d, x, y, z, colour] of SHAPES[kind]) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material(colour));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    group.add(mesh);
  }
  return group;
}
