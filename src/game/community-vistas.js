import {
  THREE,
  box,
  cylinder,
  tube,
  leafMesh,
  mat,
  physical,
  surface,
  waterMaterial,
  animatedMaterials,
} from "./world-kit.js";
import { seededRandom } from "./model.js";

// These strips occupy the landscape beyond a guarded breezeway. Each is exactly
// fourteen metres deep so instanced route segments meet without terrain gaps.
const tau = Math.PI * 2;
const stone = mat("#d4c8ad", 0.87);
const stoneLight = mat("#eee2c6", 0.8);
const steel = mat("#354b43", 0.48, 0.45);
const soil = mat("#675743", 0.98);
const bark = mat("#80654b", 0.91);
const foliage = ["#375f45", "#527b4b", "#729456", "#91a965"].map((c) =>
  mat(c, 0.87),
);
const lowRock = new THREE.IcosahedronGeometry(1, 1);
const broadCrown = new THREE.SphereGeometry(1, 20, 14);
// Smooth, irregular inner leaf masses close distant canopy gaps. Individual
// leaves form the silhouette; the core never reads as faceted polygon balls.
const crownPositions = broadCrown.attributes.position;
for (let i = 0; i < crownPositions.count; i++) {
  const x = crownPositions.getX(i),
    y = crownPositions.getY(i),
    z = crownPositions.getZ(i);
  const n =
    1 +
    0.09 * Math.sin(x * 5.3 + z * 4.1) * Math.cos(y * 4.6 - z * 2.7) +
    0.055 * Math.sin(z * 8.2 + y * 5.2);
  crownPositions.setXYZ(i, x * n, y * n, z * n);
}
broadCrown.computeVertexNormals();

function rock(g, x, z, scale = 1, y = -0.12) {
  const mesh = new THREE.Mesh(lowRock, mat("#9b9d86", 0.93));
  mesh.position.set(x, y, z);
  mesh.scale.set(scale * 0.62, scale * 0.38, scale * 0.48);
  mesh.rotation.set(0.13, x + z, 0.08);
  g.add(mesh);
}
function shrub(g, x, z, scale = 1, flowers = false) {
  const random = seededRandom(Math.round((x + 20) * 131 + z * 89));
  const foliageMat = foliage[2];
  for (let i = 0; i < 20; i++) {
    const angle = i * 2.399,
      r = Math.sqrt(random()) * 0.41 * scale;
    const leaf = leafMesh(g, i % 3 ? foliageMat : foliage[1], "broad", false);
    leaf.position.set(
      x + Math.cos(angle) * r,
      0.06 + random() * 0.31 * scale,
      z + Math.sin(angle) * r,
    );
    leaf.rotation.set(0.4 + random(), angle, random() * 0.6);
    leaf.scale.set(0.15 * scale, 0.17 * scale, 0.24 * scale);
  }
  if (flowers) {
    const petalMat = mat("#c68a9b", 0.85);
    for (let i = 0; i < 5; i++) {
      const a = i * 2.399;
      const flower = new THREE.Group();
      flower.position.set(
        x + Math.cos(a) * 0.3 * scale,
        0.45 * scale,
        z + Math.sin(a) * 0.3 * scale,
      );
      g.add(flower);
      for (let p = 0; p < 5; p++) {
        const blade = leafMesh(flower, petalMat, "petal", false);
        blade.rotation.y = (p * tau) / 5;
        blade.position.set(
          Math.sin(blade.rotation.y) * 0.055,
          0,
          Math.cos(blade.rotation.y) * 0.055,
        );
        blade.scale.set(0.055, 0.09, 0.08);
      }
      cylinder(
        flower,
        mat("#e5c67a", 0.8),
        0,
        0.025,
        0,
        0.025,
        0.025,
        0.025,
        8,
      );
    }
  }
}
function grassTuft(g, x, z, scale = 1) {
  for (let i = 0; i < 6; i++) {
    const a = i * 2.399;
    const blade = leafMesh(g, foliage[(i % 2) + 1], "spear", false);
    blade.position.set(
      x + Math.cos(a) * 0.11,
      0.06 + scale * 0.2,
      z + Math.sin(a) * 0.11,
    );
    blade.rotation.set(-0.8, a, 0.15 * Math.sin(a));
    blade.scale.set(0.045 * scale, 0.16 * scale, 0.32 * scale);
  }
}
function bench(g, x, z, rotation = 0) {
  const b = new THREE.Group();
  b.position.set(x, 0, z);
  b.rotation.y = rotation;
  g.add(b);
  const wood = surface("oak_wood_planks", "#b5a078", 0.9, 0.12);
  for (const dx of [-0.72, 0.72]) {
    box(b, steel, dx, 0.24, 0, 0.09, 0.48, 0.49, 0.018);
    box(b, steel, dx, 0.68, -0.26, 0.065, 0.81, 0.07, 0.012).rotation.x = -0.09;
  }
  for (let i = 0; i < 4; i++)
    box(b, wood, 0, 0.51, -0.21 + i * 0.14, 1.85, 0.075, 0.115, 0.018);
  for (let i = 0; i < 3; i++)
    box(b, wood, 0, 0.73 + i * 0.14, -0.29, 1.85, 0.105, 0.065, 0.012);
}
function broadleaf(g, x, z, height = 5, seed = 1) {
  const random = seededRandom(seed);
  tube(
    g,
    bark,
    [
      [x, -0.2, z],
      [x + 0.09, height * 0.48, z + 0.06],
      [x - 0.1, height * 0.8, z],
    ],
    0.13,
  );
  for (let i = 0; i < 5; i++) {
    const angle = i * 2.399;
    const cx = x + Math.cos(angle) * 0.83,
      cz = z + Math.sin(angle) * 0.83;
    const cy = height * (0.68 + random() * 0.18);
    tube(
      g,
      bark,
      [
        [x, height * 0.46, z],
        [(x + cx) / 2, cy - 0.5, (z + cz) / 2],
        [cx, cy, cz],
      ],
      0.055,
    );
    const crown = new THREE.Mesh(broadCrown, foliage[i % 2]);
    crown.position.set(cx, cy, cz);
    crown.scale.set(0.88, 0.77, 0.82);
    crown.rotation.y = angle;
    g.add(crown);
    // Fibonacci coverage fills every side of a crown with shaped, cupped leaves.
    // Their separate silhouettes and tones supply depth rather than polygon facets.
    for (let j = 0; j < 50; j++) {
      const a = j * 2.399 + angle,
        yy = 1 - (2 * (j + 0.5)) / 50,
        rr = Math.sqrt(1 - yy * yy);
      const normal = new THREE.Vector3(Math.cos(a) * rr, yy, Math.sin(a) * rr);
      const leaf = leafMesh(g, foliage[(i + j * 3) % 4], "broad", false);
      const ripple = 1 + 0.075 * Math.sin(a * 3 + yy * 9);
      leaf.position.set(
        cx + normal.x * 0.92 * ripple,
        cy + normal.y * 0.82 * ripple,
        cz + normal.z * 0.87 * ripple,
      );
      leaf.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      leaf.rotateY(random() * tau);
      leaf.scale.set(0.18 + random() * 0.065, 0.16, 0.25 + random() * 0.11);
    }
  }
}

// A closed serrated branch spray. The silhouette is made from small lobes,
// with a raised central spine and tapering droop, rather than a lathed cone.
const firSpray = (() => {
  const positions = [],
    uv = [],
    indices = [],
    rows = 12;
  for (let layer = 0; layer < 2; layer++)
    for (let i = 0; i <= rows; i++) {
      const t = i / rows,
        envelope = Math.pow(Math.sin(Math.PI * t), 0.65);
      const width = 0.42 * envelope * (i % 2 ? 0.66 : 1) * (1 - 0.25 * t);
      for (let j = -1; j <= 1; j++) {
        positions.push(
          j * width,
          0.15 * Math.sin(Math.PI * t) -
            0.13 * t -
            0.08 * Math.abs(j) * envelope +
            (layer ? -0.018 : 0.018),
          t,
        );
        uv.push((j + 1) / 2, t);
      }
    }
  const layerSize = (rows + 1) * 3;
  for (let layer = 0; layer < 2; layer++)
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < 2; j++) {
        const a = layer * layerSize + i * 3 + j;
        const face = [a, a + 3, a + 1, a + 1, a + 3, a + 4];
        indices.push(
          ...(layer
            ? [face[0], face[2], face[1], face[3], face[5], face[4]]
            : face),
        );
      }
  for (let i = 0; i < rows; i++)
    for (const side of [0, 2]) {
      const a = i * 3 + side,
        b = (i + 1) * 3 + side;
      indices.push(a, b, a + layerSize, b, b + layerSize, a + layerSize);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
})();
function fir(g, x, z, height = 6, seed = 0) {
  const random = seededRandom(Math.round(x * 87 + z * 23 + seed * 11));
  cylinder(g, bark, x, height * 0.43, z, 0.065, 0.22, height * 0.91, 10);
  for (let tier = 0; tier < 7; tier++) {
    const fraction = tier / 7,
      radius = height * 0.215 * (1 - fraction * 0.83);
    const count = 9 - Math.floor(tier / 2);
    for (let j = 0; j < count; j++) {
      const a = (j * tau) / count + tier * 1.57 + seed * 0.6;
      const length = radius * (0.8 + random() * 0.3);
      const spray = new THREE.Mesh(firSpray, foliage[(tier + j) % 2]);
      spray.position.set(
        x + Math.sin(a) * 0.07,
        height * (0.23 + fraction * 0.69) + (random() - 0.5) * 0.22,
        z + Math.cos(a) * 0.07,
      );
      spray.rotation.set(
        0.22 + (random() - 0.5) * 0.24,
        a,
        (random() - 0.5) * 0.12,
      );
      spray.scale.set(length * 0.92, length * 0.7, length);
      g.add(spray);
      const direction = new THREE.Vector3(
        Math.sin(a) * length,
        -length * 0.18,
        Math.cos(a) * length,
      );
      const branch = cylinder(
        g,
        bark,
        x + direction.x * 0.4,
        spray.position.y + direction.y * 0.4,
        z + direction.z * 0.4,
        0.014,
        0.045,
        direction.length() * 0.8,
        6,
      );
      branch.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        direction.normalize(),
      );
    }
  }
  // Upward growing terminal shoot finishes the irregular spire.
  for (let i = 0; i < 5; i++) {
    const spray = new THREE.Mesh(firSpray, foliage[i % 2]);
    spray.position.set(x, height * 0.85, z);
    spray.rotation.set(-1.0, (i * tau) / 5, 0);
    spray.scale.set(height * 0.06, height * 0.08, height * 0.15);
    g.add(spray);
  }
}

function vistaPalm(g, x, z, height = 6.6) {
  const trunk = surface("palm_bark", "#b39a77", 1, 0.3);
  tube(
    g,
    trunk,
    [
      [x, -0.2, z],
      [x - 0.12, height * 0.45, z + 0.1],
      [x + 0.15, height, z],
    ],
    0.16,
  );
  for (let i = 0; i < 11; i++) {
    const frond = new THREE.Group();
    frond.position.set(x + 0.15, height, z);
    frond.rotation.y = (i * tau) / 11 + 0.12 * Math.sin(i * 3);
    g.add(frond);
    const length = 2.6 + 0.13 * Math.sin(i * 2.1),
      rise = 0.68 + 0.15 * Math.sin(i * 1.4);
    const points = [];
    for (let j = 0; j <= 10; j++) {
      const t = j / 10;
      points.push([0, rise * Math.sin(t * Math.PI) - t * 0.73, t * length]);
    }
    tube(frond, foliage[1], points, 0.025);
    for (let j = 1; j <= 13; j++) {
      const t = j / 14,
        y = rise * Math.sin(t * Math.PI) - t * 0.73;
      for (const side of [-1, 1]) {
        const leaf = leafMesh(
          frond,
          foliage[((i + j) % 3) + 1],
          "spear",
          false,
        );
        const base = new THREE.Vector3(0, y, t * length);
        const reach = (0.18 + 0.63 * Math.sin(t * Math.PI)) * (1 - 0.22 * t);
        const tip = new THREE.Vector3(
          side * reach,
          y - 0.12 - 0.28 * t,
          t * length + 0.22,
        );
        leaf.position.copy(base).lerp(tip, 0.52);
        leaf.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 0, 1),
          tip.clone().sub(base).normalize(),
        );
        leaf.scale.set(
          0.09 + 0.025 * Math.sin(t * Math.PI),
          0.11,
          base.distanceTo(tip) * 0.63,
        );
      }
    }
    const tip = leafMesh(frond, foliage[2], "spear", false);
    tip.position.set(0, -0.66, length - 0.04);
    tip.rotation.x = 0.6;
    tip.scale.set(0.11, 0.1, 0.24);
  }
}

// Terrain continues beyond the camera's visible range. Height is independent
// of variant and periodic at strip edges, so adjacent sections cannot crack.
const VISTA_REACH = 180;
function landHeight(kind, x, z = 0) {
  const start = kind === "forest" ? 35 : 58;
  const t = Math.max(
    0,
    Math.min(1, (x - start) / (kind === "forest" ? 75 : 85)),
  );
  const ease = t * t * (3 - 2 * t);
  const ridge =
    kind === "forest"
      ? 4.5 + 3.5 * Math.sin((x - 34) * 0.034) + 1.25 * Math.sin(x * 0.087)
      : 1.8 + 0.9 * Math.sin(x * 0.043);
  const ripple = Math.sin(((z + 7) * Math.PI) / 14) ** 2;
  return -0.175 + ease * (ridge + ripple * (kind === "forest" ? 0.65 : 0.22));
}
function landscapeGround(g, kind) {
  const positions = [],
    uv = [],
    indices = [],
    columns = 44,
    rows = 6;
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= columns; i++) {
      const x = 4 + ((VISTA_REACH - 4) * i) / columns,
        z = -7 + (14 * j) / rows;
      positions.push(x, landHeight(kind, x, z), z);
      uv.push(x / 8, z / 8);
    }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) {
      const a = j * (columns + 1) + i,
        b = a + columns + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(
    geo,
    mat(kind === "forest" ? "#657a50" : "#879b65", 0.99),
  );
  ground.name = `Continuous_${kind}_terrain`;
  g.add(ground);
}
function distantTree(g, kind, x, z, height, seed = 0) {
  // Distance detail uses the same smooth canopy language with no tiny leaves.
  // Separate trunks and overlapping irregular crowns provide parallax cheaply.
  const base = landHeight(kind, x, z);
  const trunk = cylinder(
    g,
    bark,
    x,
    base + height * 0.35,
    z,
    0.07,
    0.22,
    height * 0.7,
    8,
  );
  trunk.rotation.z = 0.025 * Math.sin(seed);
  const farFoliage = [mat("#526b4d", 0.94), mat("#667d59", 0.94)];
  for (let i = 0; i < 3; i++) {
    const a = i * 2.399 + seed,
      radius = height * (0.085 + i * 0.015);
    const cx = x + Math.cos(a) * radius,
      cz = z + Math.sin(a) * radius;
    const cy = base + height * (0.65 + i * 0.09);
    const crown = new THREE.Mesh(broadCrown, farFoliage[i % 2]);
    crown.position.set(cx, cy, cz);
    crown.scale.set(height * 0.17, height * 0.18, height * 0.14);
    crown.rotation.y = a;
    g.add(crown);
    const direction = new THREE.Vector3(cx - x, height * 0.23, cz - z);
    const branch = cylinder(
      g,
      bark,
      (x + cx) / 2,
      cy - height * 0.115,
      (z + cz) / 2,
      0.035,
      0.08,
      direction.length(),
      6,
    );
    branch.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.normalize(),
    );
  }
}
function courtyardWing(g, variant) {
  // A three-storey, twelve-metre-deep apartment volume beyond the garden.
  // Setbacks expose end walls and roofs instead of presenting another flat set.
  const front = variant ? 39 : 34,
    depth = 12,
    length = 13.8;
  const centre = front + depth / 2;
  const wall = mat("#d9c7a9", 0.89),
    trim = stoneLight;
  const glass = physical("courtyard-wing-windows", {
    color: "#72908e",
    roughness: 0.32,
    metalness: 0.18,
    clearcoat: 0.7,
  });
  box(g, wall, centre, 4.1, 0, depth, 8.55, length, 0);
  box(g, mat("#b3a48c", 0.92), centre, 0.12, 0, depth + 0.15, 0.6, length, 0);
  for (const y of [2.8, 5.6, 8.4])
    box(g, trim, centre, y, 0, depth + 0.3, 0.16, length, 0);
  for (const y of [1.55, 4.35, 7.15])
    for (const z of [-4.5, 0, 4.5]) {
      box(g, trim, front - 0.08, y, z, 0.2, 1.85, 2.15, 0);
      box(g, glass, front - 0.195, y, z, 0.035, 1.59, 1.89, 0);
      box(g, trim, front - 0.23, y, z, 0.045, 1.61, 0.055, 0);
      box(g, trim, front - 0.23, y, z, 0.045, 0.055, 1.89, 0);
      box(g, trim, front - 0.23, y - 0.98, z, 0.3, 0.12, 2.32, 0);
    }
  // Visible return walls receive windows too; the first units are not a facade.
  for (const side of [-1, 1])
    for (const y of [1.55, 4.35, 7.15])
      for (const x of [front + 2, front + 7.8]) {
        box(g, trim, x, y, side * 6.925, 1.8, 1.85, 0.1, 0);
        box(g, glass, x, y, side * 6.985, 1.55, 1.59, 0.02, 0);
      }
  // The ridge roof has real depth and two sloping planes, including end caps.
  const points = [
    front - 0.35,
    8.52,
    -7,
    centre,
    10.05,
    -7,
    front + depth + 0.35,
    8.52,
    -7,
    front - 0.35,
    8.52,
    7,
    centre,
    10.05,
    7,
    front + depth + 0.35,
    8.52,
    7,
  ];
  const roof = new THREE.BufferGeometry();
  roof.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  roof.setIndex([
    0, 1, 3, 1, 4, 3, 1, 2, 4, 2, 5, 4, 0, 2, 1, 3, 4, 5, 0, 3, 2, 2, 3, 5,
  ]);
  for (let i = 0; i < roof.index.count; i += 3) {
    const second = roof.index.getX(i + 1);
    roof.index.setX(i + 1, roof.index.getX(i + 2));
    roof.index.setX(i + 2, second);
  }
  const flatRoof = roof.toNonIndexed();
  roof.dispose();
  flatRoof.computeVertexNormals();
  g.add(new THREE.Mesh(flatRoof, mat("#a07e62", 0.85)));
  box(g, stone, centre, 10.1, 0, 0.22, 0.14, 14, 0);
  // Rear walks and another layer of planting anchor the building in real ground.
  box(g, stone, front + depth + 1.2, -0.1, 0, 1.8, 0.12, 14, 0);
}

function courtyard(g, variant = 0) {
  landscapeGround(g, "courtyard");
  courtyardWing(g, variant);
  for (const [x, z, h] of [
    [61, -2.5, 6.7],
    [82, 2.2, 7.5],
    [112, -1.6, 8.2],
    [145, 2.0, 9.1],
  ])
    distantTree(g, "courtyard", x, variant ? -z : z, h, Math.round(x));
  box(g, stone, 6.05, -0.13, 0, 4.1, 0.13, 14, 0);
  box(g, stoneLight, 9.4, -0.11, 0, 3.2, 0.12, 14, 0);
  // Garden path stone joints, edged lawn beds and clipped flowering shrubs.
  for (let z = -6.3; z < 7; z += 1.7) {
    box(g, mat("#b8ad94", 0.95), 6.05, -0.059, z, 4.1, 0.012, 0.025, 0);
  }
  for (const z of variant ? [-2.8, 4.5] : [-4.9, 4.8]) {
    box(g, stoneLight, 6.35, 0.12, z, 3.65, 0.42, 1.6, 0.12);
    box(g, soil, 6.35, 0.34, z, 3.3, 0.025, 1.26, 0.02);
    const planting = new THREE.Group();
    planting.position.y = 0.29;
    g.add(planting);
    for (const x of [5.3, 6.25, 7.2]) shrub(planting, x, z, 0.9, true);
  }
  bench(g, 6.05, variant ? 0.6 : -1.75, Math.PI / 2);
  if (!variant) {
    // Low circular fountain with a sculpted central bubbler, below the sightline.
    cylinder(g, stone, 12.1, 0.04, 1.4, 1.7, 1.76, 0.32, 48);
    cylinder(g, stoneLight, 12.1, 0.23, 1.4, 1.74, 1.74, 0.12, 48);
    cylinder(g, waterMaterial(), 12.1, 0.3, 1.4, 1.48, 1.48, 0.035, 48);
    cylinder(g, stoneLight, 12.1, 0.58, 1.4, 0.23, 0.34, 0.56, 24);
    cylinder(g, waterMaterial(), 12.1, 0.93, 1.4, 0.035, 0.09, 0.35, 10);
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(1.56, 0.055, 6, 48),
      stoneLight,
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.set(12.1, 0.32, 1.4);
    g.add(rim);
    // Timber pergola makes the view read as a designed communal garden.
    const oak = surface("oak_wood_planks", "#af926c", 0.8, 0.1);
    for (const x of [16, 19.6])
      for (const z of [-5.3, -1.8]) {
        box(g, oak, x, 1.3, z, 0.17, 3, 0.17, 0.018);
        box(g, stone, x, -0.05, z, 0.34, 0.3, 0.34, 0.02);
      }
    for (const x of [15.85, 19.75])
      box(g, oak, x, 2.82, -3.55, 0.16, 0.23, 4.5, 0.018);
    for (let z = -5.6; z < -1.3; z += 0.42)
      box(g, oak, 17.8, 2.96, z, 4.5, 0.16, 0.1, 0.015);
    bench(g, 17.8, -4.6);
  } else {
    // Quiet lawn intervals give the fountain/pergola room to be landmarks.
    box(g, stoneLight, 12.5, -0.14, -2.5, 3.2, 0.12, 3.1, 0.08);
    bench(g, 12.5, -3.35, 0.18);
    for (const [x, z] of [
      [13.8, 3.4],
      [16.0, -4.8],
      [20.4, 4.7],
    ])
      shrub(g, x, z, 1.05, true);
  }
  broadleaf(
    g,
    variant ? 18.4 : 20.8,
    variant ? -3.2 : 3.7,
    variant ? 5.3 : 4.7,
    variant ? 29 : 15,
  );
  broadleaf(
    g,
    variant ? 24.7 : 25.4,
    variant ? 3.7 : -3.6,
    variant ? 4.8 : 5.3,
    variant ? 31 : 23,
  );
  for (const [x, z] of [
    [14.8, 5.5],
    [21.8, -5.9],
    [23.9, 1.2],
  ])
    shrub(g, x, z, 1.2);
}

let ocean;
function oceanMaterial() {
  if (ocean) return ocean;
  ocean = physical("open-vista-ocean", {
    color: "#448f9b",
    roughness: 0.24,
    metalness: 0.25,
    clearcoat: 1,
    clearcoatRoughness: 0.2,
    envMapIntensity: 1.25,
  });
  const time = { value: 0 };
  animatedMaterials.push(time);
  ocean.onBeforeCompile = (shader) => {
    shader.uniforms.vistaTime = time;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 seaPoint;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nseaPoint = position;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 seaPoint; uniform float vistaTime;",
      )
      .replace(
        "#include <normal_fragment_maps>",
        "#include <normal_fragment_maps>\nfloat swell=sin(seaPoint.x*1.7-vistaTime*0.8+sin(seaPoint.z*0.8976)*0.35); normal=normalize(normal+vec3(swell*.09,0.,cos(seaPoint.z*2.6928+vistaTime*.4)*.04));",
      )
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\nfloat coast=1.-smoothstep(20.,29.,abs(seaPoint.x)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.64,.61),coast*.55); float crest=pow(max(0.,sin(seaPoint.x*1.7-vistaTime*.8+sin(seaPoint.z*.8976)*.35)),24.); diffuseColor.rgb+=crest*.055;",
      );
  };
  ocean.customProgramCacheKey = () => "ally-open-ocean-v1";
  return ocean;
}
function lounge(g, x, z, rotation = 0) {
  const group = new THREE.Group();
  group.position.set(x, -0.14, z);
  group.rotation.y = rotation;
  g.add(group);
  box(group, steel, 0, 0.32, 0, 0.7, 0.12, 1.85, 0.025);
  for (const dx of [-0.27, 0.27])
    for (const dz of [-0.55, 0.55])
      box(group, steel, dx, 0.17, dz, 0.055, 0.33, 0.055, 0.008);
  box(group, mat("#f0e3c7", 0.91), 0, 0.42, 0.22, 0.65, 0.15, 1.35, 0.06);
  box(
    group,
    mat("#e8d9b9", 0.9),
    0,
    0.7,
    -0.65,
    0.65,
    0.84,
    0.14,
    0.06,
  ).rotation.x = -0.48;
  box(group, mat("#89a99b", 0.94), 0, 0.505, 0.45, 0.61, 0.025, 0.51, 0.008);
}
function umbrella(g, x, z) {
  cylinder(g, stoneLight, x, 1.18, z, 0.025, 0.04, 2.64, 10);
  cylinder(g, stone, x, -0.06, z, 0.33, 0.4, 0.16, 16);
  const positions = [];
  for (let segment = 0; segment < 12; segment++) {
    const a = (segment * tau) / 12,
      b = ((segment + 1) * tau) / 12;
    positions.push(
      0,
      0.4,
      0,
      Math.cos(a) * 1.25,
      -0.06,
      Math.sin(a) * 1.25,
      Math.cos(b) * 1.25,
      -0.06,
      Math.sin(b) * 1.25,
    );
  }
  // Materials are split into alternate sectors because the world baker keeps
  // position/normal/UV attributes only (not vertex colors).
  for (let segment = 0; segment < 12; segment++) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(
        [
          ...positions.slice(segment * 9, segment * 9 + 9),
          ...positions.slice(segment * 9, segment * 9 + 9),
        ],
        3,
      ),
    );
    geo.setIndex([0, 2, 1, 3, 4, 5]);
    geo.computeVertexNormals();
    const canopy = new THREE.Mesh(
      geo,
      mat(Math.floor(segment / 2) % 2 ? "#8aa99a" : "#eadcc0", 0.86),
    );
    canopy.position.set(x, 2.43, z);
    g.add(canopy);
  }
}
function coast(g, variant = 0) {
  box(g, stone, 8.55, -0.29, 0, 9.1, 0.31, 14, 0);
  box(g, mat("#d5c29a", 0.97), 16.5, -0.43, 0, 7, 0.22, 14, 0);
  box(g, mat("#bcae8b", 0.95), 19.2, -0.41, 0, 1.6, 0.12, 14, 0);
  if (!variant) {
    // A finite residential pool, with visible end walls and coping on all four
    // sides. The other three route strips are dry deck, not more pool water.
    const poolLength = 8.2,
      outerLength = 9.0;
    box(g, stoneLight, 7.25, -0.11, 0, 5.05, 0.18, outerLength, 0.06);
    for (const x of [4.82, 9.68]) {
      box(g, stoneLight, x, 0.055, 0, 0.19, 0.15, outerLength, 0.025);
    }
    for (const z of [-4.4, 4.4]) {
      const wall = box(
        g,
        mat("#4e949d", 0.55),
        7.25,
        -0.13,
        z,
        4.86,
        0.5,
        0.22,
        0.018,
      );
      wall.name = "Resort_pool_end_wall";
      box(g, stoneLight, 7.25, 0.055, z, 5.05, 0.15, 0.22, 0.025);
    }
    box(
      g,
      mat("#4e949d", 0.55),
      7.25,
      -0.012,
      0,
      4.55,
      0.045,
      poolLength + 0.2,
      0.035,
    );
    const water = box(
      g,
      waterMaterial(),
      7.25,
      0.015,
      0,
      4.38,
      0.025,
      poolLength,
      0.025,
    );
    water.name = "Resort_pool_water";
    const tile = mat("#80b7bb", 0.42);
    for (const dx of [-2.25, 2.25])
      for (let z = -3.9; z <= 4; z += 0.5) {
        box(g, tile, 7.25 + dx, 0.037, z, 0.12, 0.025, 0.41, 0.008);
      }
    for (const z of [-4.17, 4.17])
      for (let x = 5.2; x < 9.5; x += 0.5) {
        box(g, tile, x, 0.037, z, 0.41, 0.025, 0.12, 0.008);
      }
    // Curved stainless ladder is present only beside an actual pool.
    for (const z of [-3.2, -2.65])
      tube(
        g,
        steel,
        [
          [4.85, -0.08, z],
          [4.9, 0.65, z],
          [5.25, 0.76, z],
          [5.6, 0.42, z],
          [5.6, -0.2, z],
        ],
        0.038,
      );
    for (const y of [0.03, 0.27]) {
      const rung = cylinder(g, steel, 5.59, y, -2.925, 0.025, 0.025, 0.56, 10);
      rung.rotation.x = Math.PI / 2;
    }
  } else {
    // Broad dry resort gardens separate the pool landmarks. Floor height is
    // continuous at each strip boundary and planting stays below the sea view.
    const seating = new THREE.Group();
    seating.name = "Resort_dry_deck_garden";
    seating.position.y = -0.135;
    g.add(seating);
    for (const z of [-4.65, 4.65]) {
      box(seating, stoneLight, 6.35, 0.22, z, 2.9, 0.44, 1.7, 0.12);
      box(seating, soil, 6.35, 0.446, z, 2.58, 0.025, 1.38, 0.02);
      const planting = new THREE.Group();
      planting.position.y = 0.42;
      seating.add(planting);
      for (const x of [5.7, 6.8]) shrub(planting, x, z, 0.85, true);
    }
    bench(seating, 6.3, 0, Math.PI / 2);
    cylinder(seating, steel, 7.5, 0.28, 0.65, 0.045, 0.055, 0.56, 10);
    cylinder(seating, stoneLight, 7.5, 0.59, 0.65, 0.4, 0.4, 0.075, 24);
    for (const z of [-6.3, -2.1, 2.1, 6.3]) {
      box(seating, mat("#b8ad94", 0.95), 7.5, 0.003, z, 6.7, 0.008, 0.022, 0);
    }
  }
  for (const dz of variant ? [-3.7, 3.8] : [-1.5, 2.7]) {
    lounge(g, variant ? 10.8 : 11.15, dz, variant ? 0.12 : -0.12);
    umbrella(g, 12.0, dz - (variant ? 0.3 : 0.5));
  }
  vistaPalm(
    g,
    variant ? 18.3 : 16.8,
    variant ? 3.4 : -3.8,
    variant ? 7.3 : 6.6,
  );
  grassTuft(g, 14.3, -5.9, 1.1);
  grassTuft(g, 17.7, 4.3, 1.3);
  grassTuft(g, 18.8, 5.7, 0.9);
  rock(g, 18.8, -3.9, 0.75, -0.26);
  // Ocean extends to the horizon, and meets at z ±7 without visible joins.
  box(
    g,
    oceanMaterial(),
    (20 + VISTA_REACH) / 2,
    -0.33,
    0,
    VISTA_REACH - 20,
    0.025,
    14,
    0,
  );
  // Shore foam follows an irregular ribbon rather than a ruler-straight stripe.
  const pts = [],
    uv = [],
    idx = [];
  for (let i = 0; i <= 40; i++) {
    const z = -7 + (14 * i) / 40;
    const x =
      20.15 +
      0.22 * Math.sin((z * tau) / 14) +
      0.11 * Math.sin((z * tau * 3) / 14);
    pts.push(
      x,
      -0.305,
      z,
      x + 0.19 + 0.08 * Math.cos((z * tau) / 14),
      -0.305,
      z,
    );
    uv.push(0, i / 40, 1, i / 40);
    if (i < 40) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const foamGeo = new THREE.BufferGeometry();
  foamGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  foamGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  foamGeo.setIndex(idx);
  foamGeo.computeVertexNormals();
  g.add(new THREE.Mesh(foamGeo, mat("#d7e6d8", 0.62)));
}
function forest(g, variant = 0) {
  landscapeGround(g, "forest");
  // Woodland rises behind the detailed foreground, with successive layers of
  // less expensive tree crowns rather than a hard termination at the last fir.
  for (const [x, z, h] of [
    [43, -2.6, 10.5],
    [52, 2.7, 11.8],
    [65, -1.9, 12.5],
    [79, 2.2, 13.4],
    [94, -2.1, 12.1],
    [112, 2.4, 14.0],
    [133, -1.5, 13.3],
    [158, 2.0, 14.8],
  ]) {
    distantTree(
      g,
      "forest",
      x,
      variant ? -z : z,
      h,
      Math.round(x) + (variant ? 5 : 0),
    );
  }
  box(g, soil, 5.05, -0.16, 0, 2.1, 0.06, 14, 0);
  // Clear foreground undergrowth, a meandering gravel path, then layered trees.
  box(g, mat("#b5b39a", 0.97), 7.1, -0.16, 0, 1.8, 0.055, 14, 0);
  for (const [x, z, s] of [
    [4.6, -5, 0.75],
    [5.2, 0.1, 1.0],
    [4.7, 5.6, 0.7],
    [8.7, -4.3, 1.0],
    [10.1, 3.9, 1.1],
  ])
    grassTuft(g, x, z, s);
  for (const [x, z, s] of [
    [5.35, -2.1, 0.85],
    [9.3, 5.8, 0.7],
    [12.8, -5.2, 1.25],
    [17.4, 1, 1.3],
  ])
    shrub(g, x, z, s);
  for (const [x, z, s] of [
    [5.3, 2.7, 1.1],
    [9.1, -1.6, 1.0],
    [15.4, 4.6, 1.4],
  ])
    rock(g, x, z, s);
  const trees = variant
    ? [
        [10.8, 3.0, 5.4, 41],
        [15.1, -3.6, 6.7, 49],
      ]
    : [
        [10.5, -3.4, 5.8, 37],
        [13.9, 3.1, 6.3, 45],
      ];
  for (const [x, z, h, seed] of trees) broadleaf(g, x, z, h, seed);
  const evergreens = variant
    ? [
        [19.6, 4.0, 9.1, 1],
        [25.0, -4.0, 10.7, 0],
        [29.4, 2.1, 12.0, 1],
        [34.2, -3.8, 10.5, 0],
      ]
    : [
        [18.8, -3.6, 8.3, 1],
        [22.3, 3.8, 10.2, 0],
        [29.5, -1.8, 11.8, 1],
        [34.2, 4.5, 9.0, 0],
      ];
  for (const [x, z, h, seed] of evergreens) fir(g, x, z, h, seed);
  // A low log and short visible branches add woodland structure at eye level.
  tube(
    g,
    bark,
    [
      [10.5, 0, 3.8],
      [11.2, 0.1, 4.1],
      [12.9, 0.14, 4.35],
    ],
    0.18,
  );
  tube(
    g,
    bark,
    [
      [11.3, 0.15, 4.1],
      [11.8, 0.45, 4.7],
      [12.1, 0.55, 4.9],
    ],
    0.045,
  );
}

export function addVista(parent, kind, side = 1, variant = 0) {
  const create = { courtyard, coast, forest }[kind];
  if (!create) throw new Error(`Unknown community vista: ${kind}`);
  const group = new THREE.Group();
  group.name = `Vista_${kind}`;
  // A real rotation preserves face winding and normal-map handedness.
  if (side < 0) group.rotation.y = Math.PI;
  parent.add(group);
  create(group, variant);
  return group;
}
