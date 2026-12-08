import * as THREE from "three";
import { box, cylinder, mat } from "./world-kit.js";
import { seededRandom } from "./model.js";
import { routeTheme, COMMUNITIES } from "./route.js";
import { hash } from "./pickup-looks.js";

// Obstacle variants are a renderer concern: the sim only knows box (jump),
// bar (slide) and cart (dodge). docs/design/changes/obstacles.md sets the
// height band each class must keep and the accent that codes it by shape:
// a horizontal cream band to jump, overhead hazard stripes to slide,
// vertical orange-red straps to dodge.
const MATTE = 0.9,
  SATIN = 0.6;
const CREAM = "#efe6cf",
  YELLOW = "#dfb956",
  INK = "#3d4036",
  STRAP = "#c9542e",
  STEEL = "#3a3d40";

function hazardBeam(g, y, w, h, z = 0) {
  box(g, mat(YELLOW, SATIN), 0, y, z, w, h, 0.14, 0);
  for (let x = -w / 2 + 0.22; x < w / 2 - 0.12; x += 0.36)
    box(g, mat(INK, SATIN), x, y, z + 0.072, 0.11, h * 0.8, 0.012, 0).rotation.z = -0.5;
}

function parcels(g) {
  box(g, mat("#b98a52", MATTE), -0.36, 0.3, 0, 0.7, 0.6, 0.95, 0.02);
  box(g, mat("#c9a06a", MATTE), 0.37, 0.3, 0.05, 0.7, 0.6, 0.85, 0.02);
  box(g, mat("#a97c47", MATTE), -0.06, 0.83, 0, 0.98, 0.46, 0.78, 0.02);
  box(g, mat("#e9e4d8", MATTE), 0.585, 0.65, 0.1, 0.27, 0.1, 0.5, 0);
  box(g, mat(CREAM, MATTE), -0.06, 0.98, 0.395, 0.99, 0.09, 0.012, 0);
  box(g, mat(CREAM, MATTE), -0.36, 0.52, 0.48, 0.71, 0.08, 0.012, 0);
  for (const [x, y, z, w] of [
    [-0.5, 0.3, 0.481, 0.24],
    [0.25, 0.26, 0.481, 0.2],
    [0.12, 0.78, 0.396, 0.22],
  ])
    box(g, mat("#f6f3ea", MATTE), x, y, z, w, 0.15, 0.01, 0);
}

function planter(g) {
  box(g, mat("#8b6a4c", MATTE), 0, 0.3, 0, 1.45, 0.6, 0.62, 0.02);
  for (const y of [0.2, 0.4])
    box(g, mat("#6c5038", MATTE), 0, y, 0.316, 1.42, 0.02, 0.01, 0);
  box(g, mat(CREAM, MATTE), 0, 0.625, 0, 1.5, 0.05, 0.68, 0);
  box(g, mat("#58763f", MATTE), 0, 0.84, 0, 1.36, 0.42, 0.52, 0.06);
  box(g, mat("#66874b", MATTE), -0.35, 1.0, 0.02, 0.5, 0.14, 0.42, 0.06);
  box(g, mat("#66874b", MATTE), 0.3, 0.99, -0.02, 0.55, 0.12, 0.4, 0.05);
}

function cooler(g) {
  box(g, mat("#3f7f9a", SATIN), 0, 0.29, 0, 1.35, 0.54, 0.68, 0.03);
  box(g, mat(CREAM, SATIN), 0, 0.6, 0, 1.38, 0.08, 0.7, 0.02);
  box(g, mat("#4f9a8a", SATIN), -0.05, 0.82, 0, 0.95, 0.36, 0.58, 0.03);
  box(g, mat(CREAM, SATIN), -0.05, 1.04, 0, 0.98, 0.08, 0.6, 0.02);
  box(g, mat(INK, SATIN), -0.05, 1.1, 0, 0.36, 0.04, 0.06, 0);
  for (const side of [-1, 1]) {
    box(g, mat(INK, SATIN), side * 0.7, 0.42, 0, 0.05, 0.06, 0.32, 0);
    box(g, mat(INK, SATIN), side * 0.4, 0.5, 0.345, 0.09, 0.1, 0.02, 0);
  }
}

function laundry(g) {
  box(g, mat("#8fb6cf", SATIN), 0, 0.24, 0, 1.3, 0.48, 0.75, 0.03);
  box(g, mat(CREAM, SATIN), 0, 0.47, 0, 1.34, 0.05, 0.78, 0);
  box(g, mat("#eef0ee", SATIN), 0.03, 0.7, 0, 1.24, 0.42, 0.7, 0.03);
  box(g, mat(CREAM, SATIN), 0.03, 0.9, 0, 1.28, 0.05, 0.73, 0);
  for (const [y, z, w] of [[0.3, 0.376, 1.0], [0.72, 0.351, 0.92]])
    for (const x of [-0.25, 0.25])
      box(g, mat("#5c7487", SATIN), x, y, z, w / 2 - 0.12, 0.05, 0.01, 0);
  box(g, mat("#c97f6b", MATTE), -0.25, 0.97, 0.02, 0.6, 0.14, 0.5, 0.05);
  box(g, mat("#6f8fb0", MATTE), 0.28, 0.99, -0.04, 0.5, 0.14, 0.44, 0.05);
}

function hose(g) {
  const frame = mat("#2f3a33", SATIN);
  box(g, frame, 0, 0.03, 0, 1.3, 0.06, 0.5, 0);
  cylinder(g, mat("#4f8a3c", MATTE), 0, 0.5, 0, 0.455, 0.455, 0.96, 14).rotation.z = Math.PI / 2;
  for (const side of [-1, 1]) {
    cylinder(g, frame, side * 0.52, 0.5, 0, 0.5, 0.5, 0.05, 14).rotation.z = Math.PI / 2;
    box(g, frame, side * 0.6, 0.5, 0, 0.05, 1.0, 0.08, 0);
    cylinder(g, frame, side * 0.62, 0.1, 0.22, 0.1, 0.1, 0.06, 8).rotation.z = Math.PI / 2;
  }
  box(g, mat(CREAM, SATIN), 0, 1.02, 0, 1.3, 0.07, 0.08, 0);
  for (const y of [0.32, 0.52, 0.72])
    box(g, mat("#3f7330", MATTE), 0, y, 0.456, 0.94, 0.025, 0.01, 0);
  box(g, mat("#d9a441", SATIN), 0.36, 0.25, 0.47, 0.2, 0.06, 0.06, 0);
}

function banner(g) {
  for (const side of [-1, 1]) {
    cylinder(g, mat("#3d4d44", SATIN), side * 0.98, 1.25, 0, 0.045, 0.05, 2.5, 10);
    box(g, mat("#3d4d44", SATIN), side * 0.98, 0.06, 0, 0.3, 0.12, 0.5, 0);
    box(g, mat(YELLOW, SATIN), side * 0.98, 2.53, 0, 0.12, 0.06, 0.12, 0);
  }
  hazardBeam(g, 1.68, 1.92, 0.19);
  box(g, mat("#3f6f73", SATIN), 0, 2.08, 0, 1.86, 0.56, 0.03, 0);
  for (const x of [-0.6, -0.2, 0.2, 0.6])
    box(g, mat(CREAM, SATIN), x, 2.08, 0.018, 0.2, 0.2, 0.01, 0).rotation.z =
      Math.PI / 4;
}

function plank(g) {
  const alloy = mat("#a9aeb1", 0.5, 0.6);
  for (const side of [-1, 1]) {
    const x = side * 0.9;
    for (const dx of [-0.17, 0.17])
      for (const z of [0.18, -0.18])
        box(g, alloy, x + dx, 0.79, z, 0.05, 1.6, 0.04, 0).rotation.x =
          z > 0 ? -0.12 : 0.12;
    for (const y of [0.45, 0.85, 1.25])
      box(g, alloy, x, y, 0.18 - (y - 0.79) * 0.12, 0.38, 0.035, 0.1, 0);
    box(g, mat(STEEL, SATIN), x, 1.6, 0, 0.38, 0.06, 0.3, 0);
  }
  hazardBeam(g, 1.72, 2.16, 0.17);
  cylinder(g, mat("#d9d4c8", SATIN), 0.45, 1.92, 0, 0.11, 0.11, 0.22, 12);
  box(g, mat("#6f8f9a", SATIN), 0.45, 1.98, 0.112, 0.15, 0.08, 0.01, 0);
  box(g, mat(STEEL, SATIN), -0.4, 1.84, 0, 0.36, 0.07, 0.24, 0);
}

function hangers(g) {
  for (const side of [-1, 1]) {
    cylinder(g, mat("#2f3a33", SATIN), side * 0.98, 1.2, 0, 0.05, 0.055, 2.4, 10);
    box(g, mat("#2f3a33", SATIN), side * 0.98, 0.05, 0, 0.3, 0.1, 0.46, 0);
  }
  hazardBeam(g, 2.32, 2.1, 0.18);
  for (const [i, x] of [-0.62, 0, 0.62].entries()) {
    box(g, mat(STEEL, SATIN), x, 2.08, 0, 0.015, 0.3, 0.015, 0);
    cylinder(g, mat("#7a5a3a", MATTE), x, 1.83, 0, 0.27, 0.17, 0.22, 10);
    box(g, mat("#5d8a45", MATTE), x, 1.98, 0, 0.5, 0.16, 0.5, 0);
    box(g, mat(i === 1 ? "#f2efe4" : "#d9748a", MATTE), x + 0.08, 2.08, 0.1, 0.16, 0.06, 0.14, 0);
    for (const dx of [-0.16, 0.14])
      box(g, mat("#4f7a3c", MATTE), x + dx, 1.69, 0.12, 0.06, 0.18, 0.06, 0);
  }
}

function umbrella(g) {
  const frame = mat("#3a3f3b", SATIN);
  cylinder(g, frame, 0.98, 1.3, -0.1, 0.05, 0.06, 2.6, 10);
  box(g, frame, 0.96, 0.06, -0.1, 0.44, 0.12, 0.5, 0);
  box(g, frame, 0.5, 2.55, -0.1, 1.1, 0.06, 0.06, 0);
  box(g, frame, 0.78, 2.32, -0.1, 0.6, 0.05, 0.05, 0).rotation.z = 0.7;
  cylinder(g, mat("#2f7f86", MATTE), 0, 2.0, 0, 0.06, 1.0, 0.5, 16);
  box(g, frame, 0, 2.3, 0, 0.08, 0.14, 0.08, 0);
  const segments = 12,
    radius = 0.99,
    width = 2 * radius * Math.sin(Math.PI / segments);
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    box(
      g,
      mat(i % 2 ? INK : YELLOW, SATIN),
      Math.cos(a) * radius,
      1.68,
      Math.sin(a) * radius,
      width,
      0.16,
      0.02,
      0,
    ).rotation.y = -a - Math.PI / 2;
  }
}

function vending(g) {
  for (const side of [-1, 1]) {
    const x = side * 0.47;
    box(g, mat(side < 0 ? "#2c3a4a" : "#2f6b8a", SATIN), x, 0.99, 0, 0.9, 1.98, 0.8, 0.03);
    box(g, mat("#dfe8e8", SATIN), x - 0.1, 1.15, 0.401, 0.6, 1.2, 0.01, 0);
    box(g, mat(STEEL, SATIN), x - 0.1, 0.3, 0.405, 0.5, 0.14, 0.01, 0);
    box(g, mat(STEEL, SATIN), x + 0.32, 1.25, 0.405, 0.14, 0.5, 0.01, 0);
    box(g, mat(STRAP, SATIN), side * 0.06, 0.98, 0.404, 0.05, 1.8, 0.012, 0);
  }
  const products = ["#d9748a", "#e7b04a", "#6aa05a", "#4d7fb8"];
  for (let row = 0; row < 4; row++)
    for (let col = 0; col < 3; col++)
      box(g, mat(products[(row + col) % 4], SATIN), -0.76 + col * 0.19, 0.7 + row * 0.27, 0.41, 0.13, 0.14, 0.01, 0);
  for (let row = 0; row < 4; row++)
    box(g, mat(products[(row + 2) % 4], SATIN), 0.37, 0.75 + row * 0.25, 0.41, 0.48, 0.12, 0.01, 0);
}

function fridge(g) {
  const steel = mat(STEEL, SATIN);
  for (const side of [-1, 1]) {
    box(g, steel, side * 0.55, 1.1, -0.47, 0.06, 2.2, 0.06, 0);
    cylinder(g, steel, side * 0.62, 0.14, -0.45, 0.14, 0.14, 0.08, 12).rotation.z =
      Math.PI / 2;
  }
  box(g, steel, 0, 2.18, -0.47, 1.16, 0.06, 0.06, 0);
  box(g, steel, 0, 0.03, 0.05, 1.2, 0.06, 0.95, 0);
  box(g, mat("#e9e7e1", SATIN), 0, 1.0, 0, 1.2, 1.9, 0.82, 0.03);
  box(g, mat("#9ea3a6", SATIN), 0, 1.0, 0.411, 0.012, 1.86, 0.01, 0);
  for (const side of [-1, 1])
    box(g, mat("#8d9296", SATIN), side * 0.07, 1.15, 0.43, 0.03, 0.7, 0.04, 0);
  box(g, steel, -0.3, 1.25, 0.412, 0.24, 0.32, 0.01, 0);
  for (const x of [-0.38, 0.38]) {
    box(g, mat(STRAP, SATIN), x, 1.0, 0.416, 0.07, 1.92, 0.012, 0);
    box(g, mat(STRAP, SATIN), x, 1.96, 0, 0.07, 0.02, 0.84, 0);
    box(g, steel, x, 1.1, 0.43, 0.1, 0.12, 0.03, 0);
  }
}

function armoire(g) {
  const dolly = mat("#4a5a6a", SATIN);
  box(g, dolly, 0, 0.1, 0, 1.3, 0.06, 0.7, 0);
  for (const x of [-0.55, 0.55])
    for (const z of [-0.25, 0.25])
      cylinder(g, mat(STEEL, SATIN), x, 0.035, z, 0.035, 0.035, 0.05, 8);
  box(g, mat("#7a5236", SATIN), 0, 1.13, 0, 1.4, 2.0, 0.65, 0.03);
  box(g, mat("#5e3f29", SATIN), 0, 2.17, 0, 1.5, 0.08, 0.72, 0);
  box(g, mat("#5e3f29", SATIN), 0, 0.2, 0, 1.46, 0.08, 0.7, 0);
  for (const x of [-0.34, 0.34])
    box(g, mat("#8a6142", SATIN), x, 1.3, 0.327, 0.52, 1.25, 0.01, 0);
  box(g, mat("#4a3020", SATIN), 0, 1.13, 0.327, 0.015, 1.9, 0.01, 0);
  for (const x of [-0.06, 0.06])
    box(g, mat(CREAM, SATIN), x, 1.2, 0.34, 0.04, 0.04, 0.03, 0);
  for (const x of [-0.42, 0.42]) {
    box(g, mat(STRAP, SATIN), x, 1.15, 0.336, 0.07, 2.04, 0.012, 0);
    box(g, mat(STRAP, SATIN), x, 2.215, 0, 0.07, 0.012, 0.74, 0);
  }
}

// Half a cylinder along x, open towards +z, with an inward-facing lining so
// the inside of an open hood shades without a double-sided material.
function hood(g, m, lining, r, y, z) {
  for (const [radius, material, flip] of [
    [r, m, false],
    [r * 0.94, lining, true],
  ]) {
    const geometry = new THREE.CylinderGeometry(radius, radius, 1.02, 12, 1, true, Math.PI / 2, Math.PI);
    if (flip) {
      const index = geometry.index.array;
      for (let i = 0; i < index.length; i += 3) [index[i], index[i + 2]] = [index[i + 2], index[i]];
      const normal = geometry.attributes.normal.array;
      for (let i = 0; i < normal.length; i++) normal[i] = -normal[i];
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.z = Math.PI / 2;
    mesh.position.set(0, y, z);
    g.add(mesh);
  }
}

function grill(g) {
  const body = mat("#2b2e30", SATIN),
    trim = mat("#a7adb0", SATIN),
    wood = mat("#9a7350", SATIN);
  box(g, body, 0, 0.515, 0, 1.0, 0.87, 0.6, 0);
  box(g, mat(INK, SATIN), 0, 0.515, 0.301, 0.012, 0.79, 0.01, 0);
  for (const side of [-1, 1]) {
    box(g, trim, side * 0.12, 0.78, 0.32, 0.03, 0.28, 0.03, 0);
    box(g, mat(STRAP, SATIN), side * 0.46, 0.515, 0.302, 0.05, 0.8, 0.012, 0);
    cylinder(g, body, side * 0.42, 0.08, -0.22, 0.08, 0.08, 0.06, 8).rotation.z = Math.PI / 2;
    box(g, body, side * 0.42, 0.04, 0.22, 0.06, 0.08, 0.06, 0);
    box(g, wood, side * 0.73, 1.17, 0, 0.46, 0.05, 0.55, 0);
    box(g, body, side * 0.94, 0.6, 0.22, 0.04, 1.15, 0.04, 0);
  }
  box(g, body, 0, 1.08, 0, 1.04, 0.26, 0.62, 0);
  box(g, trim, 0, 1.05, 0.311, 0.9, 0.12, 0.01, 0);
  for (const x of [-0.3, -0.1, 0.1, 0.3])
    box(g, mat(INK, SATIN), x, 1.05, 0.325, 0.07, 0.07, 0.03, 0);
  hood(g, body, mat("#55595d", SATIN), 0.4, 1.61, -0.29);
  box(g, trim, 0, 1.61, -0.71, 0.6, 0.05, 0.05, 0);
  for (const x of [-0.36, -0.12, 0.12, 0.36])
    box(g, trim, x, 1.215, 0.02, 0.03, 0.02, 0.5, 0);
  for (const [x, z] of [[-0.26, 0.08], [0.02, -0.06], [0.28, 0.1]])
    box(g, mat("#6b3f2a", SATIN), x, 1.24, z, 0.17, 0.04, 0.17, 0);
  cylinder(g, mat("#e9e7e1", SATIN), 0.73, 0.3, 0.02, 0.17, 0.17, 0.5, 10);
  cylinder(g, mat("#e9e7e1", SATIN), 0.73, 0.59, 0.02, 0.08, 0.17, 0.08, 10);
  box(g, trim, 0.73, 0.66, 0.02, 0.05, 0.06, 0.05, 0);
  const puff = new THREE.IcosahedronGeometry(1, 0);
  for (const [x, y, z, r] of [[-0.1, 1.68, -0.02, 0.21], [0.1, 1.9, -0.1, 0.2], [-0.04, 2.12, -0.18, 0.17]]) {
    const mesh = new THREE.Mesh(puff, mat("#dcd9d2", MATTE));
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(r);
    mesh.rotation.set(x * 5, y, 0);
    g.add(mesh);
  }
}

function maintenance(g) {
  const frame = mat(STEEL, SATIN),
    kraft = mat("#b98a52", SATIN);
  box(g, frame, 0, 1.04, -0.3, 1.5, 1.86, 0.02, 0);
  for (const x of [-0.75, 0.75]) {
    box(g, mat(STRAP, SATIN), x, 1.04, 0.31, 0.05, 1.96, 0.05, 0);
    box(g, frame, x, 1.04, -0.31, 0.05, 1.96, 0.05, 0);
    for (const z of [-0.27, 0.27])
      cylinder(g, frame, x - Math.sign(x) * 0.06, 0.05, z, 0.05, 0.05, 0.05, 8);
  }
  for (const y of [0.12, 0.72, 1.32]) box(g, frame, 0, y, 0, 1.5, 0.04, 0.66, 0);
  box(g, frame, 0, 1.99, 0, 1.56, 0.06, 0.7, 0);
  cylinder(g, mat("#5d7f99", SATIN), -0.42, 0.34, 0.04, 0.22, 0.18, 0.4, 12);
  box(g, mat("#f6f5f1", SATIN), 0.3, 0.39, 0, 0.72, 0.5, 0.56, 0);
  box(g, kraft, 0, 1.0, -0.12, 1.4, 0.5, 0.3, 0);
  box(g, mat("#a8342a", SATIN), -0.36, 0.9, 0.12, 0.6, 0.3, 0.3, 0);
  box(g, mat(INK, SATIN), -0.36, 1.08, 0.12, 0.3, 0.05, 0.05, 0);
  for (const x of [0.22, 0.5])
    cylinder(g, mat("#d9d4c8", SATIN), x, 0.88, 0.12, 0.12, 0.12, 0.28, 12);
  box(g, mat("#f6f5f1", SATIN), -0.4, 1.57, 0, 0.56, 0.46, 0.5, 0);
  box(g, kraft, 0.3, 1.5, 0, 0.8, 0.32, 0.5, 0);
  box(g, mat("#d9cfb8", SATIN), 0.3, 1.74, 0, 0.7, 0.16, 0.44, 0);
  box(g, mat("#8a8f92", SATIN), -0.83, 1.18, 0.2, 0.03, 2.1, 0.03, 0);
  box(g, mat("#d8d2c2", SATIN), -0.83, 0.12, 0.2, 0.16, 0.2, 0.16, 0.05);
}

// The classic prototypes are `makeItem(type)` in cinematic-world.js and keep
// the bare type as their key; a variant pools under `type:id`.
// Each class has one shared core variant, the classic, that appears in every
// community so the clearance read is learned once. The rest belong to the
// communities they would really stand in (`fits`, by community id).
export const OBSTACLES = {
  box: [
    { id: "box" },
    { id: "parcels", fits: ["lofts", "interior", "modern"], build: parcels },
    { id: "planter", fits: ["terrace", "resort"], build: planter },
    { id: "hose", fits: ["terrace"], build: hose },
    { id: "cooler", fits: ["resort", "modern"], build: cooler },
    { id: "laundry", fits: ["lofts", "interior"], build: laundry },
  ],
  bar: [
    { id: "bar" },
    { id: "banner", fits: ["lofts", "resort", "interior", "modern"], build: banner },
    { id: "plank", fits: ["lofts", "interior", "modern"], build: plank },
    { id: "hangers", fits: ["terrace"], build: hangers },
    { id: "umbrella", fits: ["terrace", "resort"], build: umbrella },
  ],
  cart: [
    { id: "cart" },
    { id: "vending", fits: ["lofts", "resort", "interior"], build: vending },
    { id: "fridge", fits: ["lofts", "interior", "modern"], build: fridge },
    { id: "armoire", fits: ["terrace", "modern"], build: armoire },
    { id: "maintenance", fits: ["lofts", "interior"], build: maintenance },
    { id: "grill", fits: ["terrace", "resort"], build: grill },
  ],
};
// Share of picks that draw the core variant rather than the community's own.
export const CORE_SHARE = 0.3;
const keyOf = (type, id) => (id === type ? type : `${type}:${id}`);

// Every built variant as [pool key, unbaked group].
export function obstacleVariants() {
  return Object.entries(OBSTACLES).flatMap(([type, variants]) =>
    variants
      .filter((v) => v.build)
      .map((v) => {
        const g = new THREE.Group();
        v.build(g);
        return [keyOf(type, v.id), g];
      }),
  );
}

// Picks a pool key per item the first time the renderer meets it. Items
// arrive in route order, so the pick depends only on the item and the last
// pick of its type, and a seed replays identically.
export class ObstacleDealer {
  constructor() {
    this.forced = {};
    this.reset();
  }
  reset() {
    this.last = {};
  }
  force(ids) {
    this.forced = {};
    for (const id of ids)
      for (const [type, variants] of Object.entries(OBSTACLES))
        if (variants.some((v) => v.id === id)) this.forced[type] = keyOf(type, id);
  }
  deal(item, startTheme = 0) {
    const variants = OBSTACLES[item.type];
    if (!variants) return item.type;
    if (this.forced[item.type]) return this.forced[item.type];
    const row = item.routeDistance ?? item.id;
    const last = this.last[item.type];
    // A row of boxes or bars is one obstacle across the walk.
    if (item.type !== "cart" && last?.row === row) return last.key;
    // The community the obstacle stands in, which is not always the one the
    // player is in: the walk ahead can cross a boundary.
    const community = COMMUNITIES[routeTheme(item.routeDistance ?? 0, startTheme)].id;
    const local = variants
      .filter((v) => v.fits?.includes(community))
      .map((v) => keyOf(item.type, v.id))
      .filter((key) => key !== last?.key);
    const random = seededRandom(hash(`${item.type}/${row}/${item.lane}`));
    const core = random() < CORE_SHARE && last?.key !== item.type;
    const key = core || !local.length ? item.type : local[Math.floor(random() * local.length)];
    this.last[item.type] = { row, key };
    return key;
  }
}
