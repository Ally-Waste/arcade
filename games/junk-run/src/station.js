// The transfer station, where the shift ends: an open tipping-floor shed on the lot behind Harrison St's curb. A
// concrete floor with a driveway across the sidewalk, concrete push walls with ribbed metal cladding above on three
// sides, steel columns and a roof on long trusses so the open side is wide enough to drive in, strip lights under
// the roof, the Ally lockup on the fascia over the opening, yellow bollards, and two old heaps on the floor so it
// reads as a tipping floor before the truck adds its own. The lot of the building it replaces is paved as a yard.
// Each material is one merged draw. The shed's solid parts are walls in the world (dispatch.js stationSite).
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import logoSvg from "../../../public/ally-logo.svg?raw";
import { STATION } from "./dispatch.js";
import { createJunkPile } from "./junk-models.js";

const { roof: ROOF, wall: THICK, columns: COLUMNS } = STATION;
const PUSH = 3.2; // m: the concrete push walls

function painted(g, colour) {
  const geo = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(colour);
  const col = new Float32Array(geo.attributes.position.count * 3);
  for (let k = 0; k < col.length; k += 3) c.toArray(col, k);
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.deleteAttribute("uv");
  return geo;
}

// site from dispatch.js stationSite; heightAt(x, z); removed: rings of the buildings the station replaced.
export function buildStation(scene, site, heightAt, removed = []) {
  const { width: W, depth: D } = STATION;
  const front = site.at(0, 0);
  const y0 = heightAt(front.x, front.z);
  const group = new THREE.Group();
  group.position.set(front.x, y0, front.z);
  group.rotation.y = site.yaw;
  scene.add(group);
  // Local to the group: z is o, and x is a on whichever hand the street runs.
  const L = (a, o) => [a * site.hand, o];
  const box = (a0, a1, y0b, y1, o0, o1, colour) => {
    const [x0, z0] = L(a0, o0), [x1, z1] = L(a1, o1);
    return painted(new THREE.BoxGeometry(Math.abs(x1 - x0), y1 - y0b, Math.abs(z1 - z0)).translate((x0 + x1) / 2, (y0b + y1) / 2, (z0 + z1) / 2), colour);
  };

  const concrete = [
    box(-W / 2, W / 2, -0.4, 0.12, 0, D, "#b8b3aa"), // the tipping floor
    box(-W / 2 + 1, 4, -0.4, 0.1, -site.sidewalk - 0.3, 0, "#aaa59c"), // the driveway across the sidewalk
    box(-W / 2, W / 2, 0, PUSH, D - THICK, D, "#a39e94"), // push walls
    box(-W / 2, -W / 2 + THICK, 0, PUSH, 0, D, "#a39e94"),
    box(W / 2 - THICK, W / 2, 0, PUSH, 0, D, "#a39e94"),
  ];
  // Ribbed metal cladding above the push walls, with a rib every metre.
  const cladding = [
    box(-W / 2, W / 2, PUSH, ROOF, D - 0.25, D - 0.05, "#c9ceca"),
    box(-W / 2, -W / 2 + 0.2, PUSH, ROOF, 0.6, D, "#c9ceca"),
    box(W / 2 - 0.2, W / 2, PUSH, ROOF, 0.6, D, "#c9ceca"),
  ];
  for (let a = -W / 2 + 0.5; a < W / 2; a += 1) cladding.push(box(a - 0.04, a + 0.04, PUSH, ROOF, D - 0.32, D - 0.25, "#b3b8b5"));
  for (let o = 1; o < D; o += 1) for (const side of [-1, 1]) cladding.push(box(side * (W / 2 - 0.27) - 0.04, side * (W / 2 - 0.27) + 0.04, PUSH, ROOF, o - 0.04, o + 0.04, "#b3b8b5"));
  // Steel: columns at the front and back, trusses across, the roof deck.
  const steel = [];
  for (const a of COLUMNS) steel.push(box(a - 0.22, a + 0.22, 0, ROOF, 0.2, 0.64, "#3f4a46"));
  for (let a = -W / 2; a <= W / 2 + 0.01; a += W / 4) steel.push(box(a - 0.22, a + 0.22, 0, ROOF, D - 0.7, D - 0.26, "#3f4a46"));
  for (let a = -W / 2; a <= W / 2 + 0.01; a += W / 8) steel.push(box(a - 0.12, a + 0.12, ROOF - 1.1, ROOF, 0.2, D, "#4b5652"));
  steel.push(box(-W / 2 - 0.6, W / 2 + 0.6, ROOF - 1.2, ROOF - 0.9, -0.4, 0.7, "#4b5652"));
  const roof = [box(-W / 2 - 0.8, W / 2 + 0.8, ROOF, ROOF + 0.3, -1.2, D + 0.4, "#8d9492")];
  // The recycling bay in the back right corner: low concrete walls round a patch of floor painted green.
  const [ra, ro] = STATION.recycle;
  const [rw, rd] = STATION.recycleSize;
  concrete.push(
    box(ra - rw / 2, ra + rw / 2, 0, 1.3, ro - rd / 2, ro - rd / 2 + THICK, "#a39e94"),
    box(ra - rw / 2, ra - rw / 2 + THICK, 0, 1.3, ro - rd / 2, ro + rd / 2, "#a39e94"),
    box(ra - rw / 2 + THICK, ra + rw / 2, 0.12, 0.14, ro - rd / 2 + THICK, ro + rd / 2, "#4f7d3a"),
  );
  const yellow = COLUMNS.flatMap((a) => [-0.9, 0.9].map((d) => painted(new THREE.CylinderGeometry(0.16, 0.16, 1.1, 10).translate(L(a + d, 0)[0], 0.55, -0.25), "#e8c02a")));
  // The yard: the lot of the building the station replaced, paved.
  const yard = removed.map((ring) => {
    const pts = [];
    for (let k = 0; k < ring.length; k += 2) {
      const [a, o] = site.local(ring[k], ring[k + 1]);
      const [x, z] = L(a, o);
      pts.push(new THREE.Vector2(x, -z));
    }
    const g = new THREE.ShapeGeometry(new THREE.Shape(pts)).rotateX(-Math.PI / 2);
    return painted(g.translate(0, 0.06, 0), "#9e998f");
  });

  const add = (parts, material, shadows = true) => {
    if (!parts.length) return;
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  add([...concrete, ...yard], new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  add(cladding, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.55 }));
  add([...steel, ...roof], new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.4 }));
  add(yellow, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
  // Strip lights under the trusses.
  const strips = [];
  for (let a = -W / 2 + W / 8; a < W / 2; a += W / 4) strips.push(box(a - 0.1, a + 0.1, ROOF - 1.25, ROOF - 1.15, 2, D - 2, "#fff4dc"));
  add(strips, new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.2, 2.2, 2.2) }), false);

  // The fascia over the opening, with the lockup.
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.62, W * 0.62 * 0.2), signMaterial());
  sign.position.set(0, ROOF - 1.05, -0.42);
  sign.rotation.y = Math.PI;
  group.add(sign);

  // The bay's sign on its front wall, facing the open side of the shed.
  const bay = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), recycleSign());
  const [bx, bz] = L(ra, ro - rd / 2 - 0.02);
  bay.position.set(bx, 1.85, bz);
  bay.rotation.y = Math.PI;
  group.add(bay);

  // Two old heaps against the back wall.
  for (const [a, kinds, seed] of [[-11, ["couch", "mattress", "boxspring", "tv", "desk"], 41], [12, ["dresser", "armchair", "tv", "bookshelf", "mattress"], 43]]) {
    const heap = createJunkPile(kinds, seed, { width: 7, depth: 3 });
    const [x, z] = L(a, D - 2.4);
    heap.position.set(x, 0.12, z);
    heap.rotation.y = Math.PI;
    group.add(heap);
  }
  group.updateMatrixWorld(true);

  return group;
}

function recycleSign() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#3f7a33";
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 64px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("RECYCLING", 256, 68);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.6 });
}

function signMaterial() {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 410;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#2b2f2c";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#d6e21e";
  ctx.fillRect(0, 0, canvas.width, 14);
  ctx.fillRect(0, canvas.height - 14, canvas.width, 14);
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
  Promise.all([image([mark], "#7eb141"), image(word, "#ffffff")]).then((imgs) => {
    const h = canvas.height * 0.36;
    const w = (h * 955) / 178;
    for (const img of imgs) ctx.drawImage(img, 80, canvas.height * 0.2, w, h);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 84px Arial, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText("TRANSFER STATION", canvas.width - 90, canvas.height * 0.38);
    ctx.fillStyle = "#d6e21e";
    ctx.font = "600 50px Arial, sans-serif";
    ctx.fillText("BULK ITEMS · ALL COMMUNITIES", canvas.width - 90, canvas.height * 0.72);
    texture.needsUpdate = true;
  });
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.5, emissive: "#ffffff", emissiveMap: texture, emissiveIntensity: 0.25 });
}
