// Ports slop-sanfrancisco js/landmarks.js createParts (MIT, see NOTICE.md): geometry gathered per material and merged
// into one mesh each, so a landmark costs one draw per material. Changed from the source: no per-call paint override
// (its one caller, the Painted Ladies, is outside the art).
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

export function createParts() {
  const byMat = new Map();
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _s = new THREE.Vector3();
  const _p = new THREE.Vector3();
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
  const P = {
    // a geometry (cloned, non-indexed) under matrix m; a paint-mode facade material (facade-materials.js
    // createPreWarBuildingMaterial({ paint: true })) reads its userData.paint [wall rgb + surface, trim rgb + lit share]
    // from the paintWall / paintTrim attributes
    add(mat, geo, m = null) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (!g.attributes.normal) g.computeVertexNormals();
      if (m) g.applyMatrix4(m);
      if (mat.userData.paint) {
        const [wall, trim] = mat.userData.paint;
        const n = g.attributes.position.count;
        const a = new Float32Array(n * 4), b = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) {
          a.set(wall, i * 4);
          b.set(trim, i * 4);
        }
        g.setAttribute("paintWall", new THREE.Float32BufferAttribute(a, 4));
        g.setAttribute("paintTrim", new THREE.Float32BufferAttribute(b, 4));
      }
      if (!byMat.has(mat)) byMat.set(mat, []);
      byMat.get(mat).push(g);
      return P;
    },
    // matrix: translate (x, y, z), turn ry about y (then rx, rz), scale (sx, sy, sz)
    at(x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
      _e.set(rx, ry, rz, "YXZ");
      return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sx, sy, sz));
    },
    // a box standing on y (w along x, d along z), turned ry
    box(mat, x, y, z, w, h, d, ry = 0) {
      return P.add(mat, UNIT_BOX, P.at(x, y + h / 2, z, ry, w, h, d));
    },
    // a frustum standing on y (radii at the bottom and the top), n sides
    cyl(mat, x, y, z, rBottom, rTop, h, n = 24, ry = 0, open = false) {
      return P.add(mat, new THREE.CylinderGeometry(rTop, rBottom, h, n, 1, open), P.at(x, y + h / 2, z, ry));
    },
    // a lathe of [r, y] points about the vertical through (x, z), from y
    lathe(mat, pts, x, y, z, n = 32) {
      return P.add(mat, new THREE.LatheGeometry(pts.map(([r, yy]) => new THREE.Vector2(Math.max(0, r), yy)), n), P.at(x, y, z));
    },
    // a vertical prism over a local outline [[x, z], ...] (holes: more outlines) from y0 to y1
    prism(mat, outline, y0, y1, holes = []) {
      const area = (r) => {
        let a = 0;
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
        return Math.abs(a / 2);
      };
      if (outline.length < 3 || area(outline) < 0.01) return P;
      const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
      for (const h of holes) if (h.length >= 3 && area(h) > 0.25) shape.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
      let g;
      try {
        g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 });
      } catch {
        // a hole the triangulator can't place (OSM rings touching): drawn without its holes
        shape.holes.length = 0;
        g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 });
      }
      g.rotateX(-Math.PI / 2);
      g.translate(0, y0, 0);
      return P.add(mat, g);
    },
    // a member from p0 to p1 ([x, y, z]), a thick (up-ish) by b wide
    beam(mat, p0, p1, a, b = a) {
      X.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
      const len = X.length();
      if (len < 1e-4) return P;
      X.multiplyScalar(1 / len);
      Z.crossVectors(X, Math.abs(X.y) > 0.95 ? _p.set(1, 0, 0) : UP).normalize();
      Y.crossVectors(Z, X);
      _m.makeBasis(X.multiplyScalar(len), Y.multiplyScalar(a), Z.multiplyScalar(b));
      _m.setPosition((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2);
      return P.add(mat, UNIT_BOX, _m);
    },
    // one mesh per material under `parent`; returns { tris, draws }
    build(parent, name, { shadow = true } = {}) {
      let tris = 0, draws = 0;
      for (const [mat, geos] of byMat) {
        const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = name;
        mesh.castShadow = shadow && !mat.userData.noShadow;
        mesh.receiveShadow = true;
        parent.add(mesh);
        tris += geo.attributes.position.count / 3;
        draws++;
      }
      byMat.clear();
      return { tris, draws };
    },
  };
  return P;
}
