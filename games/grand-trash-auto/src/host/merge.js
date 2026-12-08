// A street's standing scenery is hundreds of small meshes that never move:
// kerbs, lamps, wall panels, window frames. Drawing each one separately costs
// far more than the triangles in them, so once a street is laid out its
// meshes are folded together, one per material for each stretch of street.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// A plain copy of an attribute, whatever it was packed as.
function plain(attr, size) {
  if (!attr.isInterleavedBufferAttribute && attr.array instanceof Float32Array && attr.itemSize === size) return new THREE.BufferAttribute(attr.array.slice(), size);
  const out = new Float32Array(attr.count * size);
  const get = ["getX", "getY", "getZ"];
  for (let i = 0; i < attr.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = attr[get[k]](i);
  return new THREE.BufferAttribute(out, size);
}

// Fold the meshes under `group` together, leaving out anything under `keep`
// (the things that move). `stretch` is how many metres of street go into one
// mesh, so what is behind the camera can still be skipped.
export function mergeStatic(group, keep = [], stretch = 70) {
  group.updateMatrixWorld(true);
  const toLocal = group.matrixWorld.clone().invert();
  const moving = new Set();
  for (const k of keep) k.traverse((o) => moving.add(o));
  const buckets = new Map();
  const at = new THREE.Vector3();
  group.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || moving.has(o) || Array.isArray(o.material)) return;
    const m = o.material;
    if (m.transparent || m.vertexColors || !o.visible || o.renderOrder || !o.geometry.attributes.position) return;
    const matrix = new THREE.Matrix4().multiplyMatrices(toLocal, o.matrixWorld);
    if (matrix.determinant() < 0) return; // mirrored: its faces would turn inside out
    at.setFromMatrixPosition(matrix);
    const key = `${m.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}|${Math.floor(at.z / stretch)}|${Math.floor(at.x / stretch)}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push({ o, matrix });
  });
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const parts = list.map(({ o, matrix }) => {
      const src = o.geometry;
      const g = new THREE.BufferGeometry();
      const count = src.attributes.position.count;
      g.setAttribute("position", plain(src.attributes.position, 3));
      g.setAttribute("uv", src.attributes.uv ? plain(src.attributes.uv, 2) : new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      g.setIndex(src.index ? new THREE.BufferAttribute(src.index.array.slice(), 1) : [...Array(count).keys()]);
      if (src.attributes.normal) g.setAttribute("normal", plain(src.attributes.normal, 3));
      else g.computeVertexNormals();
      return g.applyMatrix4(matrix);
    });
    const merged = mergeGeometries(parts);
    if (!merged) continue;
    const first = list[0].o;
    const mesh = new THREE.Mesh(merged, first.material);
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.userData.merged = true; // its geometry belongs to this street alone
    for (const { o } of list) o.removeFromParent();
    group.add(mesh);
  }
}
