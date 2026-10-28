// Ported from slop-sanfrancisco js/buildings.js (buildSFMasses' meshes, the outline fallback, the cornice and HVAC
// pools streamed around the camera), js/sf-buildings.js (buildSFDetailMeshes) and js/scene-culling.js (the shadow
// stand-ins) (MIT, see NOTICE.md).
// buildBuildings(art, scene, { groundAt, covers }) draws every art building except the indices in `covers` (rebuilt
// as landmarks): one instanced facade-box mesh per facade material, the outlines of footprints no rectangles cover,
// four instanced meshes of front details for the whole core, and the cornices and bulkheads of the buildings within
// STREAM_RADIUS of the camera. The facade boxes, doors and steps cast their shadows through position-only stand-ins
// cut into CELL m squares, on a layer only the sun's cascade cameras render, so each cascade culls the cells it can't
// see instead of transforming every box of the core. Returns { drawn, update(camera), stats }.
import * as THREE from "three/webgpu";
import { Fn, abs, color, float, fract, length, max, min, mix, normalWorldGeometry, positionGeometry, smoothstep, step, uv, vec2, vec3 } from "three/tsl";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { FACADES, planBuildings } from "./building-plan.js";
import { createCurtainWallMaterial, createFacadeBoxes, createPreWarBuildingMaterial } from "./facade-materials.js";

const MAX_CORNICES = 7000;
const MAX_HVAC = 1600;
const STREAM_RADIUS = 560;
const STREAM_STEP = 18;
const CELL = 500;
const SHADOW_PROXY_LAYER = 3;

export function buildBuildings(art, scene, { groundAt, covers = new Set() }) {
  const t0 = performance.now();
  const group = new THREE.Group();
  group.name = "SFBuildings";
  const plan = planBuildings(art, { groundAt, covers });
  const planMs = performance.now() - t0;

  const materials = FACADES.map(({ kind, opts }) => (kind === "prewar" ? createPreWarBuildingMaterial : createCurtainWallMaterial)({ ...opts, boxLocal: true }));
  // The sun's cascade cameras render the stand-ins; without such a light the boxes cast their own shadows.
  let sun = null;
  scene.traverse((o) => {
    if (o.isLight && o.castShadow && typeof o.shadow?.getCamera === "function") sun = o;
  });
  const proxied = sun !== null;
  plan.buckets.forEach((boxes, k) => {
    if (!boxes.length) return;
    const mesh = createFacadeBoxes(materials[k], boxes);
    mesh.name = `SFFacades${k}`;
    mesh.castShadow = !proxied;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  });
  if (plan.outlines.length) group.add(outlineMesh(plan.outlines));
  for (const mesh of detailMeshes(plan.details, proxied)) group.add(mesh);
  const roofs = roofPools(group, plan.blocks);
  const proxies = proxied ? shadowProxies([...plan.buckets.flat(), ...plan.details.garages, ...plan.details.steps]) : [];
  for (const mesh of proxies) group.add(mesh);
  if (proxied) for (let i = 0; i < sun.shadow.getViewportCount(); i++) sun.shadow.getCamera(i).layers.enable(SHADOW_PROXY_LAYER);
  scene.add(group);

  const boxes = plan.buckets.reduce((n, b) => n + b.length, 0);
  return {
    drawn: true,
    update(camera) {
      roofs.update(camera.position.x, camera.position.z);
    },
    stats: {
      buildings: art.buildings.length - covers.size,
      masses: plan.masses,
      boxes,
      outlines: plan.outlines.length,
      shadowProxies: proxies.length,
      details: Object.fromEntries(Object.entries(plan.details).map(([k, v]) => [k, v.length])),
      roofs: roofs.counts,
      planMs: Math.round(planMs),
      buildMs: Math.round(performance.now() - t0),
    },
  };
}

// Footprints the rectangles cover badly: the outline itself, world-u facades counted from its base.
function outlineMesh(outlines) {
  const geos = outlines.map(({ ring, bottom, base, roof, paint }) => {
    const shape = new THREE.Shape();
    for (let k = 0; k < ring.length; k += 2) (k ? shape.lineTo(ring[k], -ring[k + 1]) : shape.moveTo(ring[k], -ring[k + 1]));
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: roof - bottom, bevelEnabled: false, curveSegments: 1 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, bottom, 0);
    const ng = g.index ? g.toNonIndexed() : g;
    ng.deleteAttribute("uv");
    const n = ng.attributes.position.count;
    const bb = new Float32Array(n * 3);
    const pw = new Float32Array(n * 4);
    const pt = new Float32Array(n * 4);
    const cw = new THREE.Color(paint[0]);
    const ct = new THREE.Color(paint[1]);
    for (let k = 0; k < n; k++) {
      bb[k * 3] = base;
      pw.set([cw.r, cw.g, cw.b, paint[2]], k * 4);
      pt.set([ct.r, ct.g, ct.b, paint[3]], k * 4);
    }
    ng.setAttribute("boxBase", new THREE.BufferAttribute(bb, 3));
    ng.setAttribute("paintWall", new THREE.BufferAttribute(pw, 4));
    ng.setAttribute("paintTrim", new THREE.BufferAttribute(pt, 4));
    return ng;
  });
  const mesh = new THREE.Mesh(mergeGeometries(geos, false), createPreWarBuildingMaterial({ ...FACADES[0].opts, groundBase: true }));
  mesh.name = "SFBuildingOutlines";
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Instanced meshes for the garage & roll-up doors (panelled), stoop steps, docks & colonnades, gables and spires.
function detailMeshes(details, proxied) {
  const prism = new THREE.BufferGeometry();
  {
    // a unit triangular prism: triangle (-0.5, 0) (0.5, 0) (0, 1) in x-y, from z -0.5 to 0.5
    const P = [[-0.5, 0], [0.5, 0], [0, 1]];
    const pos = [];
    const tri = (a, b, c) => pos.push(...a, ...b, ...c);
    const v = (k, z) => [P[k][0], P[k][1], z];
    tri(v(0, 0.5), v(1, 0.5), v(2, 0.5));
    tri(v(1, -0.5), v(0, -0.5), v(2, -0.5));
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      tri(v(a, -0.5), v(b, -0.5), v(b, 0.5));
      tri(v(a, -0.5), v(b, 0.5), v(a, 0.5));
    }
    prism.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    prism.computeVertexNormals();
  }
  const garageMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0.15 });
  // four horizontal panels with dark joints between them
  garageMat.colorNode = Fn(() => {
    const t = fract(positionGeometry.y.add(0.5).mul(4.0));
    const joint = float(1.0).sub(smoothstep(0.02, 0.05, float(0.5).sub(abs(t.sub(0.5)))));
    return vec3(1.0).mul(float(1.0).sub(joint.mul(0.45)));
  })();
  const spire = new THREE.ConeGeometry(0.5, 1, 4, 1);
  spire.translate(0, 0.5, 0);
  spire.rotateY(Math.PI / 4);
  const sets = [
    ["SFSpires", details.spires, spire, new THREE.MeshStandardNodeMaterial({ roughness: 0.35, metalness: 0.7 })],
    ["SFGarageDoors", details.garages, new THREE.BoxGeometry(1, 1, 1), garageMat],
    ["SFStoops", details.steps, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0.0 })],
    ["SFGables", details.gables, prism, new THREE.MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0.0 })],
  ];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();
  const out = [];
  for (const [name, items, geo, mat] of sets) {
    if (!items.length) continue;
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((it, k) => {
      mesh.setMatrixAt(k, m.compose(pos.set(it.x, it.y, it.z), q.setFromAxisAngle(up, it.ry), scl.set(it.w, it.h, it.d)));
      mesh.setColorAt(k, col.setHex(it.color));
    });
    mesh.name = name;
    // doors and steps cast through the shadow stand-ins
    mesh.castShadow = !proxied || items === details.spires || items === details.gables;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    out.push(mesh);
  }
  return out;
}

// Position-only unit boxes standing in for `boxes` ({x, y, z, w, h, d, ry}) in the shadow cascades, one instanced
// mesh per CELL m square, on SHADOW_PROXY_LAYER so the view never draws them.
function shadowProxies(boxes) {
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(unit.index);
  geometry.setAttribute("position", unit.attributes.position);
  const material = new THREE.MeshBasicNodeMaterial({ color: 0x000000 });
  material.name = "ShadowProxy";
  const cells = new Map();
  for (const b of boxes) {
    const key = `${Math.floor(b.x / CELL)},${Math.floor(b.z / CELL)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(b);
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  return [...cells.values()].map((list) => {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((b, k) => mesh.setMatrixAt(k, m.compose(pos.set(b.x, b.y, b.z), q.setFromAxisAngle(up, b.ry || 0), scl.set(b.w, b.h, b.d))));
    mesh.name = "ShadowProxy";
    mesh.layers.set(SHADOW_PROXY_LAYER);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.computeBoundingSphere();
    return mesh;
  });
}

// The roof pieces of the buildings near the camera, rewritten into fixed pools whenever the camera has moved
// STREAM_STEP m: projecting cornices over the masonry roofs, and mechanical penthouses / bulkheads.
function roofPools(group, blocks) {
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const corniceMat = new THREE.MeshStandardNodeMaterial({ color: 0xc8bca6, roughness: 0.78, metalness: 0.08 });
  const corniceInst = new THREE.InstancedMesh(unitBox, corniceMat, MAX_CORNICES);

  // Rooftop mechanical penthouses & HVAC chillers with top exhaust fans & side louvers
  const hvacMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.52, metalness: 0.45 });
  hvacMat.colorNode = Fn(() => {
    const u = uv();
    const isTop = step(0.7, normalWorldGeometry.y);
    const fan1 = length(u.sub(vec2(0.3, 0.5)));
    const fan2 = length(u.sub(vec2(0.7, 0.5)));
    const fanDist = min(fan1, fan2);
    const inFanWell = smoothstep(0.19, 0.17, fanDist);
    const fanRing = smoothstep(0.025, 0.008, abs(fract(fanDist.mul(16.0)).sub(0.5))).mul(inFanWell);
    const topCol = mix(color(0x889098), color(0x1b2026), inFanWell.mul(0.82).sub(fanRing.mul(0.45)));

    const inLouverBox = step(0.12, u.x).mul(step(u.x, 0.88)).mul(step(0.18, u.y)).mul(step(u.y, 0.82));
    const louverSlat = step(0.45, fract(u.y.mul(14.0))).mul(inLouverBox);
    const panelSeam = smoothstep(0.03, 0.0, abs(fract(u.x.mul(3.0)).sub(0.5)));
    const sideCol = mix(color(0x7c848c), color(0x282e36), max(louverSlat.mul(0.72), panelSeam.mul(0.35)));
    return mix(sideCol, topCol, isTop);
  })();
  const hvacInst = new THREE.InstancedMesh(unitBox, hvacMat, MAX_HVAC);
  for (const inst of [corniceInst, hvacInst]) {
    inst.name = inst === corniceInst ? "SFCornices" : "SFRoofUnits";
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.castShadow = inst.receiveShadow = true;
    inst.frustumCulled = false;
    inst.count = 0;
    group.add(inst);
  }

  const dummy = new THREE.Object3D();
  const counts = { cornices: 0, hvac: 0, blocks: 0 };
  let lastX = Infinity;
  let lastZ = Infinity;
  // Streaming rewrites only the active prefix; unused pool capacity need not cross the GPU queue.
  const flagRange = (attribute, count) => {
    if (count === 0) return;
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, count * attribute.itemSize);
    attribute.needsUpdate = true;
  };
  const near = [];
  function update(x, z) {
    const dx = x - lastX;
    const dz = z - lastZ;
    if (dx * dx + dz * dz < STREAM_STEP * STREAM_STEP) return;
    lastX = x;
    lastZ = z;
    near.length = 0;
    const r2 = STREAM_RADIUS * STREAM_RADIUS;
    for (const b of blocks) {
      const d2 = (b.cx - x) ** 2 + (b.cz - z) ** 2;
      if (d2 <= r2) near.push({ b, d2 });
    }
    // closest first, so when a pool runs out the buildings by the camera keep theirs
    near.sort((a, b) => a.d2 - b.d2);
    let nc = 0;
    let nh = 0;
    for (const { b } of near) {
      dummy.rotation.set(0, b.ry, 0);
      // hung just below their roof line (top 0.1 h under it) so roofs keep their own roofing instead of a stone lid
      for (let i = 0; i < b.cornices.length && nc < MAX_CORNICES; i++) {
        const c = b.cornices[i];
        dummy.position.set(c.x, c.y - c.h * 0.6, c.z);
        dummy.scale.set(c.w, c.h, c.d);
        dummy.updateMatrix();
        corniceInst.setMatrixAt(nc++, dummy.matrix);
      }
      for (let i = 0; i < b.hvacUnits.length && nh < MAX_HVAC; i++) {
        const u = b.hvacUnits[i];
        dummy.position.set(u.x, u.y + u.h * 0.5, u.z);
        dummy.scale.set(u.w, u.h, u.d);
        dummy.updateMatrix();
        hvacInst.setMatrixAt(nh++, dummy.matrix);
      }
    }
    corniceInst.count = nc;
    hvacInst.count = nh;
    flagRange(corniceInst.instanceMatrix, nc);
    flagRange(hvacInst.instanceMatrix, nh);
    Object.assign(counts, { cornices: nc, hvac: nh, blocks: near.length });
  }
  return { update, counts };
}
