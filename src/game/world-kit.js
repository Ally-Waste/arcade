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
        ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 3, h / 3, d / 3))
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
  const key = "sphere24";
  if (!geometries.has(key))
    geometries.set(key, new THREE.SphereGeometry(1, 24, 16));
  const mesh = new THREE.Mesh(geometries.get(key), getMaterial(m));
  mesh.position.set(x, y, z);
  mesh.scale.set(rx, ry, rz);
  group.add(mesh);
  return mesh;
}
function palmLeaf(group, m, x, y, z, rx, ry, rz) {
  const key = "palm-leaf";
  if (!geometries.has(key))
    geometries.set(key, new THREE.SphereGeometry(1, 10, 6));
  const mesh = new THREE.Mesh(geometries.get(key), m);
  mesh.position.set(x, y, z);
  mesh.scale.set(rx, ry, rz);
  group.add(mesh);
  return mesh;
}
export function cylinder(group, m, x, y, z, top, bottom, h, segments = 16) {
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
  const geometry = new THREE.TubeGeometry(curve, 12, r, 6, false);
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
export function bake(group) {
  group.updateMatrixWorld(true);
  const batches = new Map();
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const key = mesh.material.uuid;
    let geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    if (geometry.index) {
      const old = geometry;
      geometry = geometry.toNonIndexed();
      old.dispose();
    }
    for (const attr of Object.keys(geometry.attributes))
      if (!["position", "normal", "uv"].includes(attr))
        geometry.deleteAttribute(attr);
    if (!geometry.attributes.uv)
      geometry.setAttribute(
        "uv",
        new THREE.Float32BufferAttribute(
          new Float32Array(geometry.attributes.position.count * 2),
          2,
        ),
      );
    if (!batches.has(key))
      batches.set(key, { material: mesh.material, geometries: [] });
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
  cylinder(
    group,
    mat("#ad7754", 0.75),
    x,
    0.28 * scale,
    z,
    0.33 * scale,
    0.23 * scale,
    0.56 * scale,
    20,
  );
  cylinder(
    group,
    "#c99970",
    x,
    0.55 * scale,
    z,
    0.36 * scale,
    0.36 * scale,
    0.09 * scale,
    20,
  );
  cylinder(
    group,
    "#4e4930",
    x,
    0.575 * scale,
    z,
    0.3 * scale,
    0.3 * scale,
    0.015,
    20,
  );
  const rand = seededRandom(Math.floor((x + 50) * 1000 + z * 100));
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4;
    const r = 0.13 + rand() * 0.25;
    ellipsoid(
      group,
      mat(i % 3 === 0 ? "#97b15c" : i % 3 === 1 ? "#75984c" : "#4d773b", 0.75),
      x + Math.cos(a) * r * scale,
      (0.75 + rand() * 0.5) * scale,
      z + Math.sin(a) * r * scale,
      0.18 * scale,
      0.27 * scale,
      0.18 * scale,
    );
  }
  if (flower)
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      ellipsoid(
        group,
        i % 2 ? "#e79f9e" : "#b95a80",
        x + Math.cos(a) * 0.3 * scale,
        1.25 * scale,
        z + Math.sin(a) * 0.3 * scale,
        0.1 * scale,
        0.07 * scale,
        0.1 * scale,
      );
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
