import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { seededRandom } from "./model.js";

export { THREE };
const geometries = new Map(),
  materials = new Map(),
  textures = new Map();
const textureLoads = [];
export const materialsReady = () => Promise.all(textureLoads);
export const animatedMaterials = [];
export function mat(color, roughness = 0.65, metalness = 0) {
  const key = `${color}/${roughness}/${metalness}`;
  if (!materials.has(key))
    materials.set(
      key,
      new THREE.MeshStandardMaterial({ color, roughness, metalness }),
    );
  return materials.get(key);
}
export function glow(color, intensity = 2) {
  const key = `glow/${color}/${intensity}`;
  if (!materials.has(key))
    materials.set(
      key,
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: intensity,
        roughness: 0.4,
      }),
    );
  return materials.get(key);
}
export function physical(name, params) {
  if (!materials.has(name))
    materials.set(name, new THREE.MeshPhysicalMaterial(params));
  return materials.get(name);
}
function tex(path, color = false) {
  if (!textures.has(path)) {
    let complete;
    textureLoads.push(new Promise((resolve) => (complete = resolve)));
    const t = new THREE.TextureLoader().load(
      path,
      complete,
      undefined,
      complete,
    );
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    textures.set(path, t);
  }
  return textures.get(path);
}
export function surface(name, color, scale = 1, normal = 0.2) {
  const key = `surface/${name}/${color}/${scale}`;
  if (!materials.has(key)) {
    const base = `/assets/textures/${name}`;
    const m = new THREE.MeshStandardMaterial({
      color,
      map: name === "concrete_pavement" ? null : tex(`${base}/diff.webp`, true),
      normalMap: tex(`${base}/nor.webp`),
      roughnessMap: tex(`${base}/arm.webp`),
      roughness: 0.9,
      normalScale: new THREE.Vector2(normal, normal),
    });
    m.userData.uvScale = scale;
    materials.set(key, m);
  }
  return materials.get(key);
}
export function plaster(color) {
  const key = `plaster/${color}`;
  if (materials.has(key)) return materials.get(key);
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d"),
    data = ctx.createImageData(128, 128),
    rand = seededRandom(9);
  for (let i = 0; i < data.data.length; i += 4) {
    const n = 180 + rand() * 70;
    data.data[i] = data.data[i + 1] = data.data[i + 2] = n;
    data.data[i + 3] = 255;
  }
  ctx.putImageData(data, 0, 0);
  const bump = new THREE.CanvasTexture(c);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.85,
    bumpMap: bump,
    bumpScale: 0.018,
  });
  m.userData.uvScale = 2;
  materials.set(key, m);
  return m;
}
export function brick() {
  const key = "brick";
  if (materials.has(key)) return materials.get(key);
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#b4a798";
  ctx.fillRect(0, 0, 512, 512);
  const rand = seededRandom(14);
  for (let row = 0; row < 8; row++)
    for (let col = -1; col < 5; col++) {
      const x = col * 128 + (row % 2) * 64,
        y = row * 64;
      const lum = 38 + rand() * 13;
      ctx.fillStyle = `hsl(${15 + rand() * 10} 35% ${lum}%)`;
      ctx.beginPath();
      ctx.roundRect(x + 3, y + 3, 122, 58, 3);
      ctx.fill();
      ctx.fillStyle = "#ffffff0b";
      ctx.fillRect(x + 7, y + 6, 114, 3);
      for (let j = 0; j < 70; j++) {
        ctx.fillStyle = j % 2 ? "#0000000b" : "#ffffff0b";
        ctx.fillRect(x + rand() * 122, y + rand() * 58, rand() * 7 + 1, 1);
      }
    }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  const bump = texture.clone();
  bump.colorSpace = THREE.NoColorSpace;
  const m = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    map: texture,
    bumpMap: bump,
    bumpScale: 0.035,
    roughness: 0.8,
  });
  m.userData.uvScale = 0.8;
  materials.set(key, m);
  return m;
}
function geometryBox(w, h, d, r) {
  const key = `box/${w}/${h}/${d}/${r}`;
  if (!geometries.has(key)) {
    const geom =
      r > 0
        ? new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 3, h / 3, d / 3))
        : new THREE.BoxGeometry(w, h, d);
    const p = geom.attributes.position,
      n = geom.attributes.normal,
      uv = geom.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(n.getX(i)),
        y = Math.abs(n.getY(i)),
        z = Math.abs(n.getZ(i));
      if (y > x && y > z) uv.setXY(i, p.getX(i), p.getZ(i));
      else if (x > z) uv.setXY(i, p.getZ(i), p.getY(i));
      else uv.setXY(i, p.getX(i), p.getY(i));
    }
    geometries.set(key, geom);
  }
  return geometries.get(key);
}
function getMaterial(value) {
  return typeof value === "string" ? mat(value) : value;
}
export function box(group, m, x, y, z, w, h, d, r = 0.025) {
  m = getMaterial(m);
  let geometry = geometryBox(w, h, d, r);
  if (m.userData.uvScale && m.userData.uvScale !== 1) {
    const key = geometry.uuid + ":" + m.userData.uvScale;
    if (!geometries.has(key)) {
      const copy = geometry.clone();
      const uv = copy.attributes.uv;
      for (let i = 0; i < uv.count; i++)
        uv.setXY(
          i,
          uv.getX(i) * m.userData.uvScale,
          uv.getY(i) * m.userData.uvScale,
        );
      geometries.set(key, copy);
    }
    geometry = geometries.get(key);
  }
  const mesh = new THREE.Mesh(geometry, m);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}
export function ellipsoid(group, m, x, y, z, rx, ry = rx, rz = rx) {
  const key = "sphere14";
  if (!geometries.has(key))
    geometries.set(key, new THREE.SphereGeometry(1, 14, 9));
  const mesh = new THREE.Mesh(geometries.get(key), getMaterial(m));
  mesh.position.set(x, y, z);
  mesh.scale.set(rx, ry, rz);
  group.add(mesh);
  return mesh;
}
// A closed, gently cupped blade: 56 triangles, UVs, a pointed tip, a raised
// midrib and curled edges. Closed film avoids double-sided shadow artifacts.
// Local Z follows the blade, with its stem at -1 and its tip at +1.
function leafGeometry(shape = "broad", vein = false) {
  const key = `crafted-leaf/${shape}/${vein}`;
  if (geometries.has(key)) return geometries.get(key);
  const positions = [],
    uv = [],
    indices = [];
  const rows = 4,
    cols = vein ? 1 : 2;
  const blade = (t, u, layer = 0) => {
    const envelope = Math.sin(Math.PI * t);
    const width = Math.pow(
      Math.max(0.002, envelope),
      shape === "spear" ? 1.12 : shape === "petal" ? 0.52 : 0.74,
    );
    const x = u * width * (1 - 0.18 * t);
    const center = 0.52 * envelope - 0.26 * t * t;
    const cup = -0.26 * Math.pow(Math.abs(u), 1.25) * envelope;
    const curl = 0.07 * Math.sin(t * Math.PI * 2) * u;
    return [x, center + cup + curl + (vein ? 0.026 : layer * 0.012), t * 2 - 1];
  };
  const layers = vein ? 1 : 2;
  for (let layer = 0; layer < layers; layer++) {
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const t = j / rows;
        const u = ((i / cols) * 2 - 1) * (vein ? 0.035 : 1);
        positions.push(...blade(t, u, layer ? -1 : 1));
        uv.push(i / cols, t);
      }
    }
  }
  const layerSize = (rows + 1) * (cols + 1);
  for (let layer = 0; layer < layers; layer++) {
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a = layer * layerSize + j * (cols + 1) + i;
        // +Y upper surface. The lower surface has reversed winding.
        const quad = [
          a,
          a + cols + 1,
          a + 1,
          a + 1,
          a + cols + 1,
          a + cols + 2,
        ];
        indices.push(
          ...(layer
            ? [quad[0], quad[2], quad[1], quad[3], quad[5], quad[4]]
            : quad),
        );
      }
    }
  }
  if (!vein) {
    const edge = [];
    for (let i = 0; i <= cols; i++) edge.push(i);
    for (let j = 1; j <= rows; j++) edge.push(j * (cols + 1) + cols);
    for (let i = cols - 1; i >= 0; i--) edge.push(rows * (cols + 1) + i);
    for (let j = rows - 1; j > 0; j--) edge.push(j * (cols + 1));
    for (let i = 0; i < edge.length; i++) {
      const a = edge[i],
        b = edge[(i + 1) % edge.length];
      indices.push(a, b, a + layerSize, b, b + layerSize, a + layerSize);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometries.set(key, geometry);
  return geometry;
}
export function leafMesh(group, material, shape = "broad") {
  const mesh = new THREE.Mesh(leafGeometry(shape), getMaterial(material));
  group.add(mesh);
  return mesh;
}
function palmLeaf(group, m, x, y, z, rx, ry, rz) {
  const mesh = leafMesh(group, m, "spear");
  mesh.position.set(x, y, z);
  mesh.scale.set(rx, ry, rz);
  return mesh;
}
export function cylinder(group, m, x, y, z, top, bottom, h, segments = 16) {
  segments = Math.min(segments, 16);
  const key = `cyl/${top}/${bottom}/${h}/${segments}`;
  if (!geometries.has(key))
    geometries.set(key, new THREE.CylinderGeometry(top, bottom, h, segments));
  const mesh = new THREE.Mesh(geometries.get(key), getMaterial(m));
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}
export function tube(group, m, points, r = 0.035) {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(...p)),
  );
  const geometry = new THREE.TubeGeometry(curve, 8, r, r < 0.02 ? 3 : 6, false);
  const mesh = new THREE.Mesh(geometry, getMaterial(m));
  group.add(mesh);
  return mesh;
}
export function textSign(
  group,
  text,
  x,
  y,
  z,
  w,
  h,
  {
    bg = "#253528",
    color = "#eee9cf",
    rotation = 0,
    font = "bold",
    size = 48,
  } = {},
) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = Math.round((512 * h) / w);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#ffffff20";
  ctx.lineWidth = 3;
  ctx.strokeRect(7, 7, canvas.width - 14, canvas.height - 14);
  ctx.fillStyle = color;
  ctx.font = `${font} ${size}px Geist, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width - 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.6 }),
  );
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotation;
  group.add(mesh);
  return mesh;
}
// Plain coloured standard materials share one material per roughness step,
// with the colour baked into a vertex attribute, so a community strip is a
// handful of draws instead of one per colour. Textured, emissive, transparent
// and physical materials keep their own batch.
const classMaterials = new Map();
function batchClass(material) {
  if (
    !material.isMeshStandardMaterial ||
    material.isMeshPhysicalMaterial ||
    material.map ||
    material.normalMap ||
    material.roughnessMap ||
    material.transparent ||
    material.side !== THREE.FrontSide ||
    material.emissive?.getHex() !== 0 ||
    material.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile
  )
    return null;
  const roughness = Math.round(material.roughness * 10) / 10;
  const key = `class/${roughness}/${material.metalness}`;
  if (!classMaterials.has(key))
    classMaterials.set(
      key,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness,
        metalness: material.metalness,
      }),
    );
  return { key, material: classMaterials.get(key) };
}
// Quantized glTF exports store positions as normalized 16-bit integers.
// Transforming those in place clamps them to the unit range, so widen the
// attributes to float before applying any matrix.
export function widen(geometry, names = ["position", "normal", "uv"]) {
  for (const name of names) {
    const attr = geometry.attributes[name];
    if (!attr || (attr.array instanceof Float32Array && !attr.normalized)) continue;
    const count = attr.count;
    const wide = new THREE.Float32BufferAttribute(count * attr.itemSize, attr.itemSize);
    for (let i = 0; i < count; i++)
      for (let c = 0; c < attr.itemSize; c++) wide.setComponent(i, c, attr.getComponent(i, c));
    geometry.setAttribute(name, wide);
  }
  return geometry;
}
export function bake(group) {
  group.updateMatrixWorld(true);
  const batches = new Map();
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const shared = batchClass(mesh.material);
    const key = shared ? shared.key : mesh.material.uuid;
    let geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    if (geometry.index) {
      const old = geometry;
      geometry = geometry.toNonIndexed();
      old.dispose();
    }
    for (const attr of Object.keys(geometry.attributes))
      if (!["position", "normal", "uv"].includes(attr))
        geometry.deleteAttribute(attr);
    const count = geometry.attributes.position.count;
    if (!geometry.attributes.uv)
      geometry.setAttribute(
        "uv",
        new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2),
      );
    if (shared) {
      const { r, g, b } = mesh.material.color;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
      geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    }
    if (!batches.has(key))
      batches.set(key, {
        material: shared ? shared.material : mesh.material,
        geometries: [],
      });
    batches.get(key).geometries.push(geometry);
  });
  const result = new THREE.Group();
  for (const { material, geometries: geos } of batches.values()) {
    const geom = mergeGeometries(geos);
    if (!geom) throw new Error("Could not merge architecture geometry");
    const mesh = new THREE.Mesh(geom, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    result.add(mesh);
    geos.forEach((g) => g.dispose());
  }
  return result;
}
export function plant(group, x, z, scale = 1, flower = false) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  group.add(g);
  const key = "terracotta-thrown-pot";
  if (!geometries.has(key)) {
    const profile = [
      [0, 0.015],
      [0.205, 0.015],
      [0.227, 0.03],
      [0.236, 0.09],
      [0.31, 0.475],
      [0.325, 0.505],
      [0.349, 0.511],
      [0.357, 0.532],
      [0.355, 0.558],
      [0.343, 0.578],
      [0.322, 0.58],
      [0.308, 0.565],
      [0.303, 0.535],
      [0.28, 0.39],
      [0.235, 0.1],
      [0, 0.1],
    ];
    geometries.set(
      key,
      new THREE.LatheGeometry(
        profile.map(([r, h]) => new THREE.Vector2(r, h)),
        18,
      ),
    );
  }
  g.add(new THREE.Mesh(geometries.get(key), mat("#b77c57", 0.88)));
  cylinder(g, mat("#433c2d", 0.96), 0, 0.523, 0, 0.301, 0.301, 0.018, 24);
  // A fine incised line under the rolled lip reads as pottery at close range.
  cylinder(g, mat("#986345", 0.9), 0, 0.488, 0, 0.317, 0.315, 0.012, 32);
  const rand = seededRandom(Math.floor((x + 50) * 1000 + z * 100));
  const foliage = ["#497244", "#5f8c4d", "#769d51", "#3e6644"];
  const stemMaterial = mat("#627942", 0.79);
  const spear = !flower && rand() > 0.52;
  const stalks = flower ? 3 : 4;
  for (let i = 0; i < stalks; i++) {
    const angle = i * 2.399 + rand() * 0.35;
    const top = new THREE.Vector3(
      Math.cos(angle) * 0.105,
      (flower ? 1.03 : 1.27) + rand() * 0.22,
      Math.sin(angle) * 0.105,
    );
    tube(
      g,
      stemMaterial,
      [[0, 0.52, 0], [top.x * 0.6, top.y * 0.72, top.z * 0.6], top.toArray()],
      0.009,
    );
    for (let j = 0; j < 4; j++) {
      const a = angle + j * 2.1;
      const start = new THREE.Vector3(
        top.x * 0.65,
        0.67 + j * 0.13,
        top.z * 0.65,
      );
      const rise = spear ? 0.29 + rand() * 0.19 : 0.12 + rand() * 0.1;
      const reach = spear ? 0.25 + rand() * 0.13 : 0.3 + rand() * 0.17;
      const end = new THREE.Vector3(
        start.x + Math.cos(a) * reach,
        start.y + rise,
        start.z + Math.sin(a) * reach,
      );
      tube(
        g,
        stemMaterial,
        [
          start.toArray(),
          [(start.x + end.x) * 0.5, start.y + 0.05, (start.z + end.z) * 0.5],
          end.toArray(),
        ],
        0.004,
      );
      const blade = leafMesh(
        g,
        mat(foliage[(i + j) % foliage.length], 0.72),
        spear ? "spear" : "broad",
      );
      blade.position.copy(start).lerp(end, 0.56);
      blade.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        end.clone().sub(start).normalize(),
      );
      // Tapered blades overlap into a lush crown without becoming a solid blob.
      blade.scale.set(
        spear ? 0.065 : 0.105 + rand() * 0.035,
        0.18,
        start.distanceTo(end) * 0.58,
      );
    }
    const shootBase = top.clone().add(new THREE.Vector3(0, -0.16, 0));
    const shootTip = top
      .clone()
      .add(
        new THREE.Vector3(Math.cos(angle) * 0.13, 0.12, Math.sin(angle) * 0.13),
      );
    const shoot = leafMesh(g, mat("#769d51", 0.72), "spear");
    shoot.position.copy(shootBase).lerp(shootTip, 0.5);
    shoot.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      shootTip.clone().sub(shootBase).normalize(),
    );
    shoot.scale.set(0.07, 0.17, shootBase.distanceTo(shootTip) * 0.5);
  }
  if (flower) {
    for (let i = 0; i < 6; i++) {
      const a = i * 2.399;
      const head = new THREE.Vector3(
        Math.cos(a) * (0.12 + rand() * 0.11),
        1.15 + rand() * 0.24,
        Math.sin(a) * (0.12 + rand() * 0.11),
      );
      tube(
        g,
        stemMaterial,
        [
          [0, 0.61, 0],
          [head.x * 0.75, head.y - 0.22, head.z * 0.75],
          head.toArray(),
        ],
        0.005,
      );
      const bloom = new THREE.Group();
      bloom.position.copy(head);
      bloom.rotation.set(0.2 * Math.sin(a), a, 0.17 * Math.cos(a));
      g.add(bloom);
      for (let p = 0; p < 5; p++) {
        const angle = (p * Math.PI * 2) / 5;
        const petal = leafMesh(
          bloom,
          mat(
            i % 3 === 0 ? "#f1d7bb" : i % 3 === 1 ? "#dc8e99" : "#c56881",
            0.78,
          ),
          "petal",
          false,
        );
        petal.position.set(Math.sin(angle) * 0.053, 0, Math.cos(angle) * 0.053);
        petal.rotation.y = angle;
        petal.scale.set(0.038, 0.09, 0.068);
      }
      const pollenKey = "flower-pollen";
      if (!geometries.has(pollenKey))
        geometries.set(pollenKey, new THREE.IcosahedronGeometry(0.024, 1));
      const pollen = new THREE.Mesh(
        geometries.get(pollenKey),
        mat("#d7ae55", 0.8),
      );
      pollen.position.y = 0.012;
      pollen.scale.y = 0.65;
      bloom.add(pollen);
    }
  }
}
export function palm(group, x, z, height = 5.6) {
  const bark = surface("palm_bark", "#b39a77", 1, 0.3);
  tube(
    group,
    bark,
    [
      [x, 0, z],
      [x - 0.12, height * 0.45, z + 0.1],
      [x + 0.15, height, z],
    ],
    0.15,
  );
  for (let i = 0; i < 9; i++) {
    const angle = (i * Math.PI * 2) / 9;
    const g = new THREE.Group();
    g.position.set(x + 0.15, height, z);
    g.rotation.y = angle;
    group.add(g);
    const points = [];
    for (let j = 0; j <= 10; j++) {
      const q = j / 10;
      points.push([0, 0.7 * Math.sin(q * Math.PI) - q * 0.65, q * 2.75]);
    }
    tube(g, mat("#647546", 0.75), points, 0.025);
    for (let j = 1; j <= 11; j++) {
      const q = j / 12,
        y = 0.7 * Math.sin(q * Math.PI) - q * 0.65;
      for (const side of [-1, 1]) {
        const leaf = palmLeaf(
          g,
          mat(j % 2 ? "#6f9847" : "#8aa950", 0.65),
          side * (0.08 + Math.sin(q * Math.PI) * 0.35),
          y - 0.04,
          q * 2.75,
          0.055,
          0.026,
          0.52 * Math.sin(q * Math.PI) + 0.08,
        );
        leaf.rotation.y = side * 0.85;
        leaf.rotation.z = side * 0.15;
      }
    }
  }
}
export function tree(group, x, z, height = 4) {
  cylinder(
    group,
    mat("#8b6953", 0.85),
    x,
    height * 0.36,
    z,
    0.12,
    0.2,
    height * 0.72,
    12,
  );
  const rand = seededRandom(Math.floor((x + 30) * 120 + z * 10));
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4,
      r = rand() * 1.1;
    ellipsoid(
      group,
      mat(["#6b934d", "#88a65a", "#557d43"][i % 3], 0.72),
      x + Math.cos(a) * r,
      height * 0.75 + rand() * 0.85,
      z + Math.sin(a) * r,
      0.6,
      0.68,
      0.6,
    );
  }
}
export function waterMaterial() {
  const m = physical("water", {
    color: "#45b4be",
    roughness: 0.14,
    metalness: 0.28,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.4,
  });
  const time = { value: 0 };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.waterTime = time;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 ripplePosition;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nripplePosition=position;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float waterTime;varying vec3 ripplePosition;",
      )
      .replace(
        "#include <normal_fragment_maps>",
        "#include <normal_fragment_maps>\nnormal=normalize(normal+vec3(sin(ripplePosition.x*5.0+waterTime)*.06,0.,cos(ripplePosition.z*6.0+waterTime*.8)*.06));",
      );
  };
  animatedMaterials.push(time);
  return m;
}
