import {
  THREE,
  box,
  ellipsoid,
  cylinder,
  tube,
  textSign,
  bake,
  mat,
  glow,
  physical,
  plaster,
  brick,
  surface,
  plant,
  leafMesh,
  palm,
  tree,
  waterMaterial,
} from "./world-kit.js";

export { COMMUNITIES } from "./route.js";

const metal = mat("#2d3b36", 0.42, 0.58),
  bronze = mat("#b79558", 0.33, 0.7),
  white = plaster("#efe8d6");
const glass = physical("architectural-glass", {
  color: "#8faeb0",
  metalness: 0.32,
  roughness: 0.16,
  clearcoat: 1,
  clearcoatRoughness: 0.12,
  envMapIntensity: 1.25,
});
const light = glow("#ffd993", 3.5),
  dark = mat("#33473f", 0.58);
function localFace(parent, side, x, z) {
  const face = new THREE.Group();
  face.position.set(side * x, 0, z);
  face.rotation.y = (-side * Math.PI) / 2;
  parent.add(face);
  return face;
}
function lantern(parent, x, y, z, modern = false) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  parent.add(group);
  box(group, metal, 0, 0, -0.04, 0.18, 0.48, 0.12, 0.035);
  if (modern) {
    box(group, light, 0, 0, 0.025, 0.09, 0.31, 0.035, 0.015);
  } else {
    box(group, bronze, 0, -0.2, 0.09, 0.28, 0.07, 0.28);
    box(group, bronze, 0, 0.2, 0.09, 0.28, 0.07, 0.28);
    box(group, light, 0, 0, 0.09, 0.18, 0.3, 0.16);
    for (const dx of [-0.105, 0.105])
      box(group, metal, dx, 0, 0.2, 0.025, 0.37, 0.025, 0.006);
  }
}
function doorway(parent, side, z, style = "garden", number = "101") {
  const face = localFace(parent, side, 3.93, z);
  const modern = style === "modern" || style === "interior";
  const urban = style === "loft";
  const frame = modern
    ? mat("#857456", 0.54)
    : urban
      ? mat("#494c43", 0.55, 0.25)
      : plaster("#f6e4c6");
  box(face, frame, 0, 1.43, -0.02, 1.72, 2.86, 0.27, 0.055);
  box(face, mat("#25382f", 0.75), 0, 1.4, 0.14, 1.46, 2.65, 0.04, 0.02);
  const door =
    style === "interior"
      ? surface("oak_wood_planks", "#b8a180", 0.85, 0.1)
      : mat(modern ? "#4c5d53" : urban ? "#53666b" : "#568378", 0.43);
  box(face, door, 0, 1.4, 0.19, 1.36, 2.61, 0.095, 0.04);
  if (!modern) {
    for (const y of [0.55, 1.65]) {
      box(
        face,
        mat(urban ? "#42545a" : "#497469", 0.5),
        0,
        y,
        0.248,
        1.07,
        y === 0.55 ? 0.64 : 1.25,
        0.035,
        0.025,
      );
      box(
        face,
        door,
        0,
        y,
        0.272,
        0.96,
        y === 0.55 ? 0.53 : 1.14,
        0.018,
        0.018,
      );
    }
  } else {
    for (const x of [-0.5, 0.5])
      box(face, mat("#7a6c54", 0.5), x, 1.4, 0.25, 0.018, 2.4, 0.018, 0.006);
  }
  box(face, bronze, 0.48, 1.18, 0.28, 0.09, 0.25, 0.035, 0.02);
  const handle = cylinder(
    face,
    bronze,
    0.41,
    1.17,
    0.33,
    0.025,
    0.025,
    0.18,
    12,
  );
  handle.rotation.z = Math.PI / 2;
  cylinder(face, bronze, 0, 1.94, 0.27, 0.027, 0.027, 0.018, 12).rotation.x =
    Math.PI / 2;
  textSign(face, number, 0, 2.41, 0.25, 0.28, 0.12, {
    bg: modern ? "#665943" : "#34554a",
    size: 70,
  });
  lantern(face, -1.1, 2.1, 0.08, modern);
  textSign(face, number, 1.03, 1.67, 0.035, 0.28, 0.18, {
    bg: "#3c4637",
    color: "#edddbb",
    size: 70,
  });
  box(face, mat("#8d7a57", 0.96), 0, 0.04, 0.77, 1.5, 0.065, 0.71, 0.04);
  for (let i = -6; i <= 6; i++)
    box(
      face,
      mat("#a9966e", 0.9),
      i * 0.1,
      0.077,
      0.77,
      0.025,
      0.009,
      0.55,
      0.003,
    );
  if (style === "garden" || style === "modern") {
    plant(parent, side * 3.22, z + 1.7, 0.75, style === "garden");
  }
  return face;
}
function windowPanel(
  parent,
  side,
  x,
  y,
  z,
  { arched = false, wide = 1.7, tall = 1.8, warm = false } = {},
) {
  const face = localFace(parent, side, x, z);
  face.position.y = y;
  box(face, white, 0, 0, -0.04, wide + 0.22, tall + 0.22, 0.2, 0.03);
  box(
    face,
    mat(warm ? "#ad8863" : "#809b99", 0.9),
    0,
    0,
    0.073,
    wide,
    tall,
    0.04,
    0.005,
  );
  // Blinds and curtains remain visible as part of the window's readable interior.
  for (const sign of [-1, 1]) {
    box(
      face,
      mat(warm ? "#d6bd95" : "#b8c7b5", 0.92),
      sign * wide * 0.37,
      0,
      0.09,
      wide * 0.2,
      tall,
      0.03,
      0.015,
    );
    for (let j = 0; j < 4; j++)
      box(
        face,
        mat(warm ? "#c7aa80" : "#a5b7a7", 0.85),
        sign * wide * 0.37 + j * 0.035 - 0.05,
        0,
        0.112,
        0.015,
        tall,
        0.018,
        0.004,
      );
  }
  const pane = box(face, glass, 0, 0, 0.13, wide, tall, 0.035, 0.006);
  pane.material = glass;
  box(face, white, 0, 0, 0.17, 0.055, tall, 0.08, 0.008);
  box(face, white, 0, 0, 0.17, wide, 0.06, 0.08, 0.008);
  box(
    face,
    plaster("#d4c3a8"),
    0,
    -tall / 2 - 0.15,
    0.15,
    wide + 0.38,
    0.14,
    0.4,
    0.035,
  );
  if (arched) {
    const frame = new THREE.Mesh(
      new THREE.TorusGeometry(wide / 2 + 0.05, 0.085, 8, 24, Math.PI),
      white,
    );
    frame.position.set(0, tall / 2 - 0.03, 0.02);
    face.add(frame);
    const shape = new THREE.Shape();
    shape.absarc(0, 0, wide / 2, 0, Math.PI, false);
    shape.lineTo(-wide / 2, 0);
    const arch = new THREE.Mesh(new THREE.ShapeGeometry(shape, 16), glass);
    arch.position.set(0, tall / 2 - 0.03, 0.02);
    face.add(arch);
  }
}
function railing(parent, side, x, z, length = 14, y = 0.4, style = "metal") {
  const material = style === "white" ? mat("#ddd6bf", 0.45) : metal;
  box(parent, material, side * x, y + 1.03, z, 0.12, 0.08, length, 0.025);
  box(parent, material, side * x, y + 0.13, z, 0.07, 0.06, length, 0.012);
  for (let dz = -length / 2 + 0.2; dz < length / 2; dz += 0.62)
    box(
      parent,
      material,
      side * x,
      y + 0.58,
      z + dz,
      0.045,
      0.91,
      0.045,
      0.008,
    );
  for (const dz of [-length / 2 + 0.06, length / 2 - 0.06])
    box(parent, material, side * x, y + 0.55, z + dz, 0.14, 1.2, 0.14, 0.02);
}
function floor(parent, theme) {
  const color = ["#dbcfb7", "#a7a69b", "#d8d8c7", "#b9aa8c", "#bdc3b3"][theme];
  box(parent, mat("#7e8573", 0.95), 0, -0.3, 0, 28, 0.4, 14, 0);
  const m =
    theme === 3
      ? surface("oak_wood_planks", "#cabaa1", 0.5, 0.08)
      : surface("concrete_pavement", color, 0.34, 0.18);
  box(parent, m, 0, -0.065, 0, 7.8, 0.2, 14, 0.025);
  for (const x of [-3.72, 3.72])
    box(
      parent,
      mat(theme === 3 ? "#95846b" : "#cbc2ac", 0.7),
      x,
      0.045,
      0,
      0.12,
      0.04,
      14,
      0.008,
    );
  for (const z of [-6, -3, 0, 3, 6]) {
    for (const x of [-1.125, 1.125])
      box(parent, mat("#e8dfc8", 0.65), x, 0.042, z, 0.035, 0.01, 0.34, 0.004);
    if (theme !== 3)
      box(
        parent,
        mat("#9e9e8b", 0.9),
        0,
        0.037,
        z + 1.45,
        7.5,
        0.012,
        0.015,
        0,
      );
  }
}
function flowerBox(parent, side, x, y, z) {
  const planter = new THREE.Group();
  planter.position.set(side * x, y, z);
  parent.add(planter);
  const clay = mat("#ad7959", 0.83),
    rim = mat("#c08d65", 0.8);
  box(planter, clay, 0, 0, 0, 0.42, 0.35, 1.9, 0.045);
  box(planter, mat("#433c2d", 0.96), 0, 0.178, 0, 0.34, 0.012, 1.78, 0);
  for (const dx of [-0.2, 0.2])
    box(planter, rim, dx, 0.18, 0, 0.045, 0.055, 1.93, 0.012);
  for (const dz of [-0.935, 0.935])
    box(planter, rim, 0, 0.18, dz, 0.42, 0.055, 0.045, 0.012);
  const stem = mat("#627942", 0.79);
  const colors = ["#497244", "#5f8c4d", "#769d51", "#3e6644"];
  const sprig = (points, radius = 0.0035) => {
    const curve = new THREE.CatmullRomCurve3(
      points.map((p) => new THREE.Vector3(...p)),
    );
    const mesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 4, radius, 4, false),
      stem,
    );
    planter.add(mesh);
  };
  for (let j = -4; j <= 4; j++) {
    const origin = new THREE.Vector3(0, 0.19, j * 0.2);
    for (let i = 0; i < 4; i++) {
      const angle = i * 2.399 + j * 0.74;
      const hanging = i === 3 && j % 2 === 0;
      const end = new THREE.Vector3(
        hanging ? -side * 0.31 : Math.cos(angle) * 0.21,
        hanging ? 0.05 : 0.3 + 0.095 * Math.sin(i * 1.73 + j) ** 2,
        origin.z + Math.sin(angle) * 0.19,
      );
      sprig(
        [
          origin.toArray(),
          [(origin.x + end.x) * 0.52, 0.28, (origin.z + end.z) * 0.5],
          end.toArray(),
        ],
        0.0035,
      );
      const blade = leafMesh(
        planter,
        mat(colors[(i + j + 8) % colors.length], 0.72),
        i % 3 === 0 ? "spear" : "broad",
      );
      blade.position.copy(origin).lerp(end, 0.67);
      blade.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        end.clone().sub(origin).normalize(),
      );
      blade.scale.set(0.052, 0.12, origin.distanceTo(end) * 0.48);
    }
    if (j % 2 === 0) {
      const bloom = new THREE.Group();
      bloom.position.set(
        -side * (0.08 + 0.05 * Math.sin(j)),
        0.43 + 0.035 * Math.cos(j),
        origin.z,
      );
      bloom.rotation.z = -side * 0.34;
      planter.add(bloom);
      sprig(
        [
          origin.toArray(),
          [-side * 0.04, 0.34, origin.z],
          bloom.position.toArray(),
        ],
        0.004,
      );
      for (let p = 0; p < 5; p++) {
        const angle = (p * Math.PI * 2) / 5;
        const petal = leafMesh(
          bloom,
          mat(j % 3 ? "#dc8e99" : "#f1d7bb", 0.78),
          "petal",
          false,
        );
        petal.position.set(Math.sin(angle) * 0.043, 0, Math.cos(angle) * 0.043);
        petal.rotation.y = angle;
        petal.scale.set(0.032, 0.08, 0.055);
      }
      cylinder(bloom, mat("#d7ae55", 0.8), 0, 0.012, 0, 0.019, 0.019, 0.018, 8);
    }
  }
}
function garden(g, variant) {
  const stucco = plaster(variant ? "#dfb898" : "#e7ccb0"),
    clay = mat("#b57857", 0.82);
  for (const side of [-1, 1]) {
    box(g, stucco, side * 5.35, 3.8, 0, 2.8, 7.6, 14, 0.06);
    box(g, white, side * 3.97, 0.19, 0, 0.23, 0.38, 14, 0.025);
    box(g, plaster("#f4debb"), side * 3.91, 3.35, 0, 0.4, 0.2, 14, 0.025);
    box(g, white, side * 3.82, 4.05, 0, 0.65, 0.2, 14, 0.035);
    box(g, clay, side * 5.3, 7.68, 0, 3.2, 0.2, 14, 0.035);
    for (let z = -6.8; z < 7; z += 0.28) {
      const tile = cylinder(
        g,
        clay,
        side * 4.1,
        7.8,
        z,
        0.115,
        0.115,
        1.15,
        10,
      );
      tile.rotation.z = side * 0.2;
      tile.rotation.x = Math.PI / 2;
    }
    for (const [i, z] of [-4.2, 2.8].entries()) {
      doorway(g, side, z, "garden", `${side < 0 ? "A" : "B"}-${101 + i}`);
      windowPanel(g, side, 3.9, 5.55, z, { arched: true, tall: 1.45 });
      flowerBox(g, side, 3.66, 4.58, z);
    }
    for (const z of [-6.8, 6.8]) {
      box(g, white, side * 3.7, 1.95, z, 0.35, 3.9, 0.35, 0.035);
      box(g, plaster("#d0b694"), side * 3.7, 0.3, z, 0.52, 0.6, 0.52, 0.04);
      box(g, white, side * 3.7, 3.85, z, 0.55, 0.16, 0.55, 0.03);
    }
    palm(g, side * 9, 1, 7);
    tree(g, side * 8, -4, 4.5);
    // Ribbed terracotta planters and small community details.
    plant(g, side * 3.1, -0.8, 1.05, true);
    const face = localFace(g, side, 3.9, -0.2);
    textSign(face, "PALM TERRACE", 0, 3.42, 0.25, 2.3, 0.28, {
      bg: "#466653",
      color: "#f7e8c7",
      size: 48,
    });
    if (variant) {
      for (let y = 1; y < 3.3; y += 0.33) {
        ellipsoid(
          g,
          mat("#5e8844", 0.8),
          side * 3.71,
          y,
          6.5,
          0.13,
          0.24,
          0.24,
        );
        ellipsoid(
          g,
          mat("#bd6388", 0.7),
          side * 3.57,
          y + 0.1,
          6.45,
          0.08,
          0.09,
          0.09,
        );
      }
    }
  }
  if (variant) {
    for (const z of [-6.7, 6.7]) {
      box(g, mat("#8d7256", 0.7), 0, 5.35, z, 7.9, 0.13, 0.17, 0.025);
      for (let x = -3.4; x < 3.5; x += 0.68) {
        const h = 5.1 - 0.35 * (1 - Math.abs(x) / 3.5);
        cylinder(g, metal, x, h + 0.1, z, 0.009, 0.009, 0.2, 6);
        ellipsoid(g, light, x, h, z, 0.055, 0.085, 0.055);
      }
    }
  }
}
function lofts(g, variant) {
  for (const side of [-1, 1]) {
    box(g, brick(), side * 5.4, 5, 0, 3, 10, 14, 0.02);
    box(g, mat("#8f9186", 0.8), side * 3.87, 0.3, 0, 0.2, 0.6, 14, 0.02);
    for (const y of [3.4, 6.8, 9.95])
      box(g, mat("#b6b3a4", 0.76), side * 3.87, y, 0, 0.35, 0.23, 14, 0.035);
    for (const z of [-4, 3]) {
      doorway(g, side, z, "loft", side < 0 ? "12" : "14");
      for (const y of [4.95, 8.2]) {
        windowPanel(g, side, 3.86, y, z, {
          wide: 2.25,
          tall: 2.05,
          warm: variant === 1,
        });
        const face = localFace(g, side, 3.68, z);
        face.position.y = y;
        for (const x of [-0.75, -0.37, 0.37, 0.75])
          box(face, metal, x, 0, 0.04, 0.045, 2.08, 0.1, 0.004);
      }
      const face = localFace(g, side, 3.8, z);
      box(face, metal, 0, 2.95, 0.65, 2.1, 0.1, 1.35, 0.025);
      for (const x of [-0.92, 0.92])
        tube(
          face,
          metal,
          [
            [x, 2.7, 0],
            [x, 2.8, 1.05],
            [x, 2.95, 1.05],
          ],
          0.025,
        );
    }
    // Fire-escape landings, ladders, steel mullions, and exposed utility lines.
    box(g, metal, side * 3.37, 6.65, 0, 1.1, 0.13, 3.2, 0.015);
    railing(g, side, 2.85, 0, 3.2, 6.65);
    for (let y = 3.5; y <= 9.8; y += 0.32)
      box(g, metal, side * 3.55, y, 0.1, 0.55, 0.045, 0.05, 0.006);
    for (const z of [-0.2, 0.4])
      box(g, metal, side * 3.55, 6.6, z, 0.055, 6.4, 0.055, 0.008);
    cylinder(
      g,
      mat("#6f7975", 0.55, 0.5),
      side * 3.75,
      4.8,
      -6.2,
      0.05,
      0.05,
      9.5,
      10,
    );
    box(
      g,
      mat("#9faba4", 0.5, 0.3),
      side * 3.62,
      4.2,
      5.7,
      0.45,
      0.66,
      1.05,
      0.045,
    );
    for (let j = 0; j < 7; j++)
      box(
        g,
        mat("#46534e", 0.5),
        side * 3.38,
        4.04 + j * 0.055,
        5.7,
        0.015,
        0.018,
        0.88,
        0.004,
      );
    const face = localFace(g, side, 3.75, 0.9);
    textSign(face, "THE FOUNDRY", 0, 2.4, 0.04, 1.65, 0.45, {
      bg: "#34494b",
      color: "#e9c79c",
      size: 46,
    });
    plant(g, side * 3.15, 5.1, 0.9);
  }
  // Overhead utility cable stays well above the camera and road.
  tube(
    g,
    metal,
    [
      [-4, 6.6, -1],
      [0, 5.65, -1],
      [4, 6.6, -1],
    ],
    0.015,
  );
}
function resort(g, variant) {
  for (const side of [-1, 1]) {
    box(g, mat("#8dba96", 0.9), side * 7, -0.05, 0, 6, 0.2, 14, 0.02);
    box(g, plaster("#e3ded0"), side * 10.4, 4.6, 0, 2.6, 9.2, 14, 0.08);
    for (const y of [2, 5.4, 8])
      for (const z of [-4, 2.8])
        windowPanel(g, side, 9.05, y, z, { wide: 2.8, tall: 2.4 });
    // Turquoise pools with a warm stone surround, mosaics, and reflective ripples.
    box(g, plaster("#eee3ca"), side * 6.3, 0.02, 0, 3.9, 0.3, 11.8, 0.08);
    box(g, mat("#629b9f", 0.35), side * 6.3, 0.09, 0, 3.4, 0.05, 11.25, 0.04);
    box(g, waterMaterial(), side * 6.3, 0.12, 0, 3.3, 0.035, 11.1, 0.03);
    for (const edge of [-1, 1])
      for (let z = -5.4; z < 5.5; z += 0.3)
        box(
          g,
          mat("#8abdc0", 0.4),
          side * 6.3 + edge * 1.66,
          0.14,
          z,
          0.12,
          0.045,
          0.25,
          0.01,
        );
    railing(g, side, 3.99, 0, 14, 0.1);
    for (const z of [-5.7, 5.8]) {
      palm(g, side * 4.7, z, 6.3);
      plant(g, side * 8.5, z, 0.9, true);
    }
    // Lounge furniture and parasols are visible through the poolside rail.
    for (const z of [-2.7, 2.7]) {
      box(
        g,
        surface("oak_wood_planks", "#c8ad7e", 0.8, 0.1),
        side * 8.65,
        0.38,
        z,
        0.7,
        0.12,
        1.8,
        0.06,
      );
      box(g, mat("#eee2c2", 0.92), side * 8.65, 0.5, z, 0.63, 0.18, 1.5, 0.085);
      const back = box(
        g,
        mat("#e0d4b9", 0.9),
        side * 8.65,
        0.88,
        z - 0.6,
        0.64,
        0.7,
        0.12,
        0.06,
      );
      back.rotation.x = -0.4;
      cylinder(
        g,
        mat("#d2b785", 0.5),
        side * 7.9,
        1.45,
        z,
        0.025,
        0.035,
        2.9,
        12,
      );
      const umbrella = new THREE.Mesh(
        new THREE.ConeGeometry(1.25, 0.42, 24, 1, true),
        mat(variant ? "#b4d0b8" : "#e7c287", 0.8),
      );
      umbrella.position.set(side * 7.9, 2.85, z);
      g.add(umbrella);
    }
    const face = localFace(g, side, 4, 6.4);
    box(face, white, 0, 1.6, 0, 0.55, 3.2, 0.55, 0.04);
    lantern(face, 0, 2.6, 0.3, true);
  }
  if (variant) {
    for (const z of [-6.6, 6.6]) {
      box(g, mat("#a8916e", 0.7), 0, 5.8, z, 8.4, 0.16, 0.2, 0.03);
      for (let x = -3.6; x < 3.7; x += 0.45)
        box(g, mat("#c4ac83", 0.75), x, 5.92, z, 0.16, 0.12, 1.4, 0.025);
    }
  }
}
function interior(g, variant) {
  const wall = plaster(variant ? "#ddd4bf" : "#d6d0bf"),
    oak = surface("oak_wood_planks", "#ae9470", 1, 0.12);
  for (const side of [-1, 1]) {
    box(g, wall, side * 5.3, 2.75, 0, 2.7, 5.5, 14, 0.035);
    box(g, oak, side * 3.92, 0.66, 0, 0.13, 1.32, 14, 0.02);
    box(g, mat("#8a7555", 0.5), side * 3.82, 1.36, 0, 0.12, 0.09, 14, 0.012);
    box(g, mat("#72644f", 0.5), side * 3.84, 0.14, 0, 0.15, 0.28, 14, 0.015);
    for (const z of [-4.4, 2.7])
      doorway(
        g,
        side,
        z,
        "interior",
        `${side < 0 ? "3" : "4"}0${z < 0 ? "1" : "2"}`,
      );
    const face = localFace(g, side, 3.89, -0.9);
    box(face, mat("#887757", 0.5), 0, 2.45, 0.03, 1.05, 1.4, 0.1, 0.035);
    box(face, mat("#ece1c8", 0.9), 0, 2.45, 0.095, 0.9, 1.25, 0.02, 0.005);
    // An original abstract botanical print, built as dimensional shapes.
    for (let i = 0; i < 5; i++) {
      const leaf = ellipsoid(
        face,
        mat(i % 2 ? "#8d9c77" : "#546e53", 0.9),
        Math.sin(i * 3) * 0.17,
        2.12 + i * 0.14,
        0.12,
        0.18,
        0.075,
        0.008,
      );
      leaf.rotation.z = i % 2 ? 0.4 : -0.4;
    }
    tube(
      face,
      mat("#637651", 0.8),
      [
        [0, 2, 0.12],
        [0.03, 2.4, 0.12],
        [-0.02, 2.85, 0.12],
      ],
      0.009,
    );
    plant(g, side * 3.12, 5.3, 1.15);
  }
  box(g, plaster("#eae3d3"), 0, 5.45, 0, 10, 0.22, 14, 0.025);
  box(g, plaster("#c6bfae"), 0, 5.3, 0, 5.5, 0.15, 14, 0.035);
  for (const side of [-1, 1])
    box(g, glow("#ffdc9b", 2.2), side * 2.78, 5.22, 0, 0.055, 0.035, 14, 0.01);
  for (const z of [-5, 2]) {
    box(g, mat("#957e55", 0.5, 0.5), 0, 4.98, z, 1.15, 0.18, 0.7, 0.08);
    box(g, glow("#ffe5b2", 2), 0, 4.87, z, 0.95, 0.04, 0.5, 0.02);
  }
  // A central runner makes interior communities unmistakably different.
  box(
    g,
    mat(variant ? "#72816b" : "#788675", 0.98),
    0,
    0.046,
    0,
    6.3,
    0.025,
    14,
    0.01,
  );
  for (const x of [-3.06, 3.06])
    box(g, mat("#b4b797", 0.9), x, 0.064, 0, 0.06, 0.01, 14, 0);
  for (const z of [-6, -3, 0, 3, 6])
    for (const x of [-1.125, 1.125])
      box(g, mat("#b8c0a3", 0.9), x, 0.064, z, 0.035, 0.008, 0.3, 0);
}
function modern(g, variant) {
  const oak = surface("oak_wood_planks", "#b29b78", 1, 0.12),
    concrete = plaster("#c9cfc5");
  for (const side of [-1, 1]) {
    box(g, concrete, side * 5.5, 5, 0, 3.2, 10, 14, 0.06);
    for (const y of [3.4, 6.8, 10]) {
      box(g, plaster("#eceadf"), side * 3.6, y, 0, 1, 0.22, 14, 0.035);
      railing(g, side, 3.22, 0, 14, y + 0.08);
    }
    for (const z of [-4.3, 2.8]) {
      doorway(g, side, z, "modern", z < 0 ? "201" : "202");
      for (const y of [5, 8.4])
        windowPanel(g, side, 3.87, y, z, { wide: 2.3, tall: 2.5 });
      flowerBox(g, side, 3.28, 3.68, z);
      flowerBox(g, side, 3.28, 7.08, z);
    }
    for (let z = -0.8; z < 0.9; z += 0.18)
      box(g, oak, side * 3.84, 5.1, z, 0.18, 9.5, 0.085, 0.015);
    box(g, metal, side * 3.8, 2.99, 0, 0.4, 0.14, 14, 0.025);
    box(g, glow("#ffdfae", 2), side * 3.58, 2.91, 0, 0.045, 0.025, 14, 0.006);
    tree(g, side * 8, 0, 6);
    plant(g, side * 3.1, 5.4, 1.2);
    const face = localFace(g, side, 3.66, -0.1);
    textSign(face, "CEDAR & GLASS", 0, 2.1, 0.1, 1.4, 0.26, {
      bg: "#48564a",
      color: "#f4e5c6",
      size: 43,
    });
  }
  if (variant) {
    box(g, metal, 0, 6.7, 0, 8, 0.18, 1.8, 0.04);
    for (let x = -3.5; x < 3.6; x += 0.3)
      box(g, oak, x, 6.58, 0, 0.11, 0.12, 1.85, 0.015);
  }
}

export function createCommunity(theme, variant = 0) {
  const group = new THREE.Group();
  floor(group, theme);
  [garden, lofts, resort, interior, modern][theme](group, variant);
  return bake(group);
}
