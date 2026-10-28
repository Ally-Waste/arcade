// A generic cab-over box truck, 7.2 m long and 3.5 m (11.5 ft) tall: a rounded charcoal cab with a raked
// windscreen, a ribbed Ally Green box with the Ally lockup on a charcoal band down each side and on the roof, a
// yellow-green pinstripe, a translucent white roof, and the roll-up door closed with the lockup on it, which the
// chase camera sees all the time. The door rolls up while the crew loads and at the station. No maker's marks. Nose
// along +z, wheels on y = 0.
//
// Parts are vertex coloured and merged by material, so the truck is a handful of draws.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import logoSvg from "../../../public/ally-logo.svg?raw";

export const COLOURS = {
  box: "#5f9a2e",
  accent: "#d6e21e",
  charcoal: "#2f3432",
  trim: "#1d201f",
  alloy: "#c3c8ca",
  glass: "#1f2a31",
  tyre: "#1a1a1a",
  rim: "#b9bdbf",
  wood: "#b08c62",
  floor: "#7d6044",
};
const BOX = { x: 1.225, y0: 1.02, y1: 3.45, z0: -3.55, z1: 1.72 };
const WHEEL_R = 0.46;

const box = (w, h, d, x, y, z, colour) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), colour);
function paint(g, colour) {
  const geo = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(colour);
  const col = new Float32Array(geo.attributes.position.count * 3);
  for (let k = 0; k < col.length; k += 3) c.toArray(col, k);
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  if (!geo.attributes.uv) geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
  return geo;
}

// The cab in side view (z forward, y up), extruded across with rounded edges.
function cabShell() {
  const s = new THREE.Shape();
  s.moveTo(1.84, 0.95);
  s.lineTo(2.06, 0.95);
  s.quadraticCurveTo(2.38, 1.26, 2.7, 0.95);
  s.lineTo(3.0, 0.95);
  s.lineTo(3.0, 0.8);
  s.lineTo(3.56, 0.8);
  s.lineTo(3.6, 1.42);
  s.lineTo(3.52, 2.02);
  s.lineTo(3.36, 2.66);
  s.quadraticCurveTo(3.3, 2.84, 3.08, 2.86);
  s.lineTo(1.84, 2.86);
  s.closePath();
  const bevel = 0.09;
  const width = 2.24;
  const g = new THREE.ExtrudeGeometry(s, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 6 });
  g.rotateY(-Math.PI / 2).translate(width / 2 - bevel, 0, 0);
  g.deleteAttribute("uv");
  return paint(g, COLOURS.charcoal);
}

// A flat panel facing along `normal`, from corner a across to b and up to c (a quad a, b, b + c - a, c).
function panel(a, b, c, colour, normal) {
  const d = [b[0] + c[0] - a[0], b[1] + c[1] - a[1], b[2] + c[2] - a[2]];
  const pos = [a, b, d, a, d, c].flat();
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const n = g.attributes.normal;
  if (n.getX(0) * normal[0] + n.getY(0) * normal[1] + n.getZ(0) * normal[2] < 0) {
    const p = g.attributes.position.array;
    for (let k = 0; k < p.length; k += 9) for (let j = 0; j < 3; j++) [p[k + 3 + j], p[k + 6 + j]] = [p[k + 6 + j], p[k + 3 + j]];
    g.computeVertexNormals();
  }
  return paint(g, colour);
}

export function buildTruck() {
  const root = new THREE.Group();
  const body = new THREE.Group(); // squats and rolls on the springs; the wheels stay put
  root.add(body);
  const { x: bx, y0, y1, z0, z1 } = BOX;
  const len = z1 - z0;
  const zc = (z0 + z1) / 2;
  const hy = (y0 + y1) / 2;

  const A = COLOURS.alloy;
  // Painted body: the cab and the box skin, with the yellow-green pinstripes.
  const painted = mergeGeometries([
    cabShell(),
    box(0.05, y1 - y0, len, -bx, hy, zc, COLOURS.box),
    box(0.05, y1 - y0, len, bx, hy, zc, COLOURS.box),
    // Proud vertical ribs down the box sides.
    ...[-1, 1].flatMap((s) => Array.from({ length: 12 }, (_, k) => box(0.012, y1 - y0 - 0.3, 0.05, s * (bx + 0.03), hy + 0.05, z0 + 0.25 + k * 0.42, COLOURS.box))),
    box(2 * bx, y1 - y0, 0.06, 0, hy, z1, COLOURS.box),
    ...[-1, 1].flatMap((s) => [
      box(0.012, 0.05, len - 0.3, s * (bx + 0.035), y0 + 0.3, zc, COLOURS.accent),
      box(0.012, 0.06, 1.6, s * 1.126, 1.62, 2.7, COLOURS.accent),
    ]),
  ]);
  // Bright metal: corner posts and rub rails, the door header and its tracks, steps, fuel tank.
  const metal = mergeGeometries([
    ...[-1, 1].flatMap((s) => [
      paint(new RoundedBoxGeometry(0.11, y1 - y0 + 0.05, 0.11, 2, 0.03).translate(s * (bx + 0.01), hy, z0 + 0.05), A),
      paint(new RoundedBoxGeometry(0.11, y1 - y0 + 0.05, 0.11, 2, 0.03).translate(s * (bx + 0.01), hy, z1 - 0.05), A),
      box(0.08, 0.1, len, s * (bx + 0.02), y1 - 0.04, zc, A),
      box(0.1, 0.16, len, s * (bx + 0.02), y0 + 0.08, zc, A),
      box(0.05, 0.08, len - 0.2, s * (bx + 0.045), hy - 0.55, zc, COLOURS.charcoal), // rub rail
      box(0.5, 0.05, 0.36, s * 1.0, 0.5, 1.95, A),
      box(0.06, y1 - y0 - 0.4, 0.05, s * (bx - 0.1), hy - 0.1, z0 + 0.06, "#8e9496"),
    ]),
    box(2 * bx, 0.06, 0.18, 0, y1 - 0.02, z0 + 0.1, A),
    box(2 * bx - 0.2, 0.12, 0.05, 0, y1 - 0.42, z0 + 0.06, "#dfe3e4"),
    paint(new THREE.CylinderGeometry(0.28, 0.28, 1.1, 16).rotateX(Math.PI / 2).translate(-1.0, 0.68, 0.55), A),
  ]);
  // Matte: chassis, rubber, grille, mirrors, and the plywood inside the box.
  const matte = mergeGeometries([
    box(2 * bx - 0.1, y1 - y0 - 0.1, 0.02, 0, hy, z1 - 0.045, COLOURS.wood),
    box(0.02, y1 - y0 - 0.1, len - 0.12, -bx + 0.035, hy, zc, COLOURS.wood),
    box(0.02, y1 - y0 - 0.1, len - 0.12, bx - 0.035, hy, zc, COLOURS.wood),
    box(2 * bx - 0.1, 0.02, len - 0.12, 0, y1 - 0.07, zc, "#cbb48f"),
    box(2 * bx - 0.06, 0.05, len - 0.06, 0, y0 + 0.07, zc, COLOURS.floor),
    ...[-1, 1].flatMap((s) => [0.75, 1.55].map((h) => box(0.01, 0.07, len - 0.2, s * (bx - 0.05), y0 + h, zc, "#6c6f70"))),
    box(0.3, 0.05, 0.05, 0, y1 - 0.5, z0 + 0.03, COLOURS.trim),
    box(2 * bx, 0.34, 0.16, 0, y1 - 0.2, z0 + 0.1, COLOURS.charcoal),
    box(0.9, 0.24, 6.7, 0, 0.74, -0.1, COLOURS.trim),
    box(2.5, 0.1, len, 0, y0 - 0.04, zc, COLOURS.charcoal),
    box(2.3, 0.14, 0.14, 0, 0.6, z0 - 0.02, COLOURS.trim),
    ...[-1, 1].map((s) => box(0.08, 0.42, 0.08, s * 0.9, 0.78, z0 + 0.04, COLOURS.trim)),
    box(0.46, 0.5, 0.7, 1.0, 0.68, 0.7, COLOURS.charcoal),
    paint(new RoundedBoxGeometry(2.4, 0.3, 0.26, 2, 0.05).translate(0, 0.66, 3.7), COLOURS.trim),
    box(1.3, 0.46, 0.03, 0, 1.2, 3.69, COLOURS.trim),
    ...[1.06, 1.19, 1.32].map((y) => box(1.22, 0.035, 0.03, 0, y, 3.705, "#4b5150")),
    ...[-1, 1].flatMap((s) => [
      box(0.05, 0.05, 0.42, s * 1.26, 2.34, 3.18, COLOURS.trim),
      box(0.05, 0.05, 0.42, s * 1.26, 1.66, 3.18, COLOURS.trim),
      paint(new RoundedBoxGeometry(0.09, 0.64, 0.22, 2, 0.03).translate(s * 1.44, 2.0, 3.36), COLOURS.trim),
      box(0.66, 0.05, 1.3, s * 0.86, y0 - 0.12, -1.75, COLOURS.trim),
      box(0.6, 0.55, 0.03, s * 0.86, 0.5, -2.5, COLOURS.trim),
    ]),
  ]);
  const glass = mergeGeometries([
    panel([-1.0, 2.06, 3.605], [1.0, 2.06, 3.605], [-0.96, 2.6, 3.47], COLOURS.glass, [0, 0.25, 1]),
    ...[-1, 1].flatMap((s) => [
      panel([s * 1.128, 1.86, 2.34], [s * 1.128, 1.86, 3.36], [s * 1.128, 2.64, 2.34], COLOURS.glass, [s, 0, 0]),
      panel([s * 1.49, 1.74, 3.27], [s * 1.49, 1.74, 3.45], [s * 1.49, 2.26, 3.27], "#9fb2bf", [s, 0, 0]),
    ]),
  ]);
  // Lamps are brighter than white so the bloom picks them out.
  const lamps = mergeGeometries([
    ...[-1, 1].flatMap((s) => [
      box(0.36, 0.22, 0.04, s * 0.84, 1.5, 3.69, "#fff4d8"),
      box(0.12, 0.22, 0.04, s * 1.07, 1.5, 3.68, "#f7a531"),
      box(0.1, 0.42, 0.04, s * (bx + 0.01), 1.42, z0 - 0.01, "#d22a1e"),
      box(0.1, 0.12, 0.04, s * (bx + 0.01), 1.12, z0 - 0.01, "#f7a531"),
    ]),
    ...[-0.6, -0.3, 0, 0.3, 0.6].map((x) => box(0.12, 0.06, 0.06, x, 2.97, 3.1, "#f7a531")),
    ...[-0.4, 0, 0.4].map((x) => box(0.1, 0.05, 0.04, x, y1 - 0.1, z0 - 0.03, "#d22a1e")),
  ]);
  const hdr = lamps.attributes.color;
  for (let k = 0; k < hdr.count; k++) hdr.setXYZ(k, hdr.getX(k) * 2.4, hdr.getY(k) * 2.4, hdr.getZ(k) * 2.4);

  const shadowed = (geometry, material) => {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = true;
    m.receiveShadow = true;
    body.add(m);
    return m;
  };
  shadowed(painted, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.18 }));
  shadowed(metal, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.85 }));
  shadowed(matte, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }));
  shadowed(glass, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.04, metalness: 0.1, clearcoat: 1, envMapIntensity: 1.4 }));
  // The roof: translucent white fibreglass, as box trucks have.
  shadowed(new RoundedBoxGeometry(2 * bx + 0.04, 0.1, len + 0.02, 3, 0.05).translate(0, y1 - 0.02, zc), new THREE.MeshStandardMaterial({ color: "#e8eae4", roughness: 0.55 }));
  body.add(new THREE.Mesh(lamps, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true })));
  body.add(logoPanels(len, zc));
  body.add(roofLockup(zc));
  body.add(rearDecal(z0));
  const door = rollUpDoor(z0);
  body.add(door);

  // Wheels: two steerable fronts and one spinning set of rear duals, each a tyre with a steel rim and hub.
  const wheelGeo = (outer) =>
    mergeGeometries([
      paint(new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.3, 22).rotateZ(Math.PI / 2), COLOURS.tyre),
      paint(new THREE.CylinderGeometry(WHEEL_R * 0.74, WHEEL_R * 0.74, 0.31, 22).rotateZ(Math.PI / 2), "#2a2a2a"),
      paint(new THREE.CylinderGeometry(0.27, 0.27, 0.32, 10).rotateZ(Math.PI / 2), COLOURS.rim),
      paint(new THREE.CylinderGeometry(0.1, 0.13, 0.08, 8).rotateZ(Math.PI / 2).translate(outer * 0.18, 0, 0), "#8d9294"),
    ]);
  const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.15 });
  const fronts = [-0.98, 0.98].map((x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, WHEEL_R, 2.38);
    const m = new THREE.Mesh(wheelGeo(Math.sign(x)), wheelMat);
    m.castShadow = true;
    pivot.add(m);
    root.add(pivot);
    return { pivot, mesh: m };
  });
  const rear = new THREE.Mesh(mergeGeometries([-1.02, -0.7, 0.7, 1.02].map((x) => wheelGeo(Math.sign(x) * (Math.abs(x) > 0.9 ? 1 : -1)).translate(x, 0, 0))), wheelMat);
  rear.position.set(0, WHEEL_R, -1.75);
  rear.castShadow = true;
  root.add(rear);

  let spin = 0;
  let open = 0;
  return {
    root,
    body,
    // want 0 (closed) to 1 (rolled up); the door takes about half a second either way.
    setDoor(want, dt) {
      open += Math.max(-dt * 2.2, Math.min(dt * 2.2, want - open));
      door.scale.y = 1 - 0.9 * open;
    },
    // steer -1..1, distance rolled this frame in metres
    animate(steer, rolled) {
      spin += rolled / WHEEL_R;
      for (const f of fronts) {
        f.pivot.rotation.y = -steer * 0.5;
        f.mesh.rotation.x = spin;
      }
      rear.rotation.x = spin;
    },
  };
}

// The Ally lockup, leaf mark in Ally Green and wordmark in white, on a charcoal band edged in yellow-green down
// each side of the box, and the same lockup small on the door header at the back, where the chase camera sees it.
// ground: the band's colour, or null for the lockup alone on a transparent ground.
function lockup(width, height, band, ground = "#2b2f2c") {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ground) {
    ctx.fillStyle = ground;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = COLOURS.accent;
    ctx.fillRect(0, 0, width, band);
    ctx.fillRect(0, height - band, width, band);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const viewBox = logoSvg.match(/viewBox="([^"]+)"/)[1];
  const [mark, ...word] = logoSvg.match(/<path\b[^>]*\/>/g);
  const image = (paths, fill) => {
    const img = new Image();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${paths.map((p) => p.replace(/fill="[^"]*"/, `fill="${fill}"`)).join("")}</svg>`;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    return img.decode().then(() => img);
  };
  Promise.all([image([mark], "#7eb141"), image(word, ground ? "#ffffff" : COLOURS.charcoal)]).then((imgs) => {
    const h = height * 0.56;
    const w = (h * 955) / 178;
    for (const img of imgs) ctx.drawImage(img, (width - w) / 2, (height - h) / 2, w, h);
    texture.needsUpdate = true;
  });
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.45 });
}

function logoPanels(len, zc) {
  const material = lockup(2048, 512, 26);
  const geometry = new THREE.PlaneGeometry(len - 0.6, 1.2);
  const group = new THREE.Group();
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(side * (BOX.x + 0.03), 2.3, zc);
    m.rotation.y = side * (Math.PI / 2);
    group.add(m);
  }
  return group;
}

// The lockup on the roof, leaf and wordmark on the white, for the chase camera above and behind.
function roofLockup(zc) {
  const material = lockup(2048, 640, 0, null);
  material.transparent = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.12), material);
  m.position.set(0, BOX.y1 + 0.035, zc);
  m.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
  return m;
}

// The roll-up door: ribbed panels in Ally Green with the lockup big across them. Its group hangs from the header,
// so scaling it in y rolls it up.
function rollUpDoor(z0) {
  const top = BOX.y1 - 0.42;
  const h = top - BOX.y0 - 0.06;
  const w = 2 * BOX.x - 0.12;
  const group = new THREE.Group();
  group.position.set(0, top, z0 - 0.03);
  const panels = mergeGeometries([box(w, h, 0.04, 0, -h / 2, 0, COLOURS.box), ...Array.from({ length: 9 }, (_, k) => box(w, 0.025, 0.05, 0, -0.1 - k * (h / 9), -0.005, "#4f8226"))]);
  const mesh = new THREE.Mesh(panels, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
  mesh.castShadow = true;
  group.add(mesh);
  const decal = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.2, (w - 0.2) * 0.3), lockup(1024, 307, 10));
  decal.position.set(0, -h * 0.42, -0.035);
  decal.rotation.y = Math.PI;
  group.add(decal);
  return group;
}

function rearDecal(z0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * BOX.x - 0.04, 0.3), lockup(1024, 128, 8));
  m.position.set(0, BOX.y1 - 0.2, z0 - 0.005);
  m.rotation.y = Math.PI;
  return m;
}
