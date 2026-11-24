// Ports slop-sanfrancisco js/landmarks.js (MIT, see NOTICE.md): San Francisco's landmarks as models built from
// primitives on their real sites. A site is an OpenStreetMap outline (art.landmarks) with `base`, the lowest ground
// under it, and `topH`, its OSM height. Every model is built in metres around a local origin on its site (y = 0 at the
// base, +x along the outline's long axis unless a model says otherwise) and placed by its frame. Estimates and
// sources are the source project's (docs/landmarks/<slug>.md there).
// Changed from the source: only the models whose sites are in the art core; no colliders (the district's own
// footprints collide); the base is the lower of the site's and the drawn ground under the outline; the Transit
// Center's street openings come from the art's ground classes (asphalt under its centreline) instead of the road
// graph; roofUnder reads art.buildings; the Bay Bridge (bridges.js) is built and updated here too.
import * as THREE from "three/webgpu";
import { buildBayBridge } from "./bridges.js";
import { UNIT_BOX, createParts } from "./landmark-parts.js";
import { createCurtainWallMaterial, createPreWarBuildingMaterial } from "./facade-materials.js";
import { coveredBuildings, landmarkFrames, orientedBox, roofUnder, toLocal, toWorld, transitOpenings, waterLevelOf } from "./landmark-sites.js";

export function buildLandmarks(art, scene, { groundAt }) {
  const t0 = performance.now();
  const group = new THREE.Group();
  group.name = "SFLandmarks";
  const site = (name) => art.landmarks[name];

  // ---------------------------------------------------------------------------------------------------------------
  // Materials (shared across landmarks: one pipeline each)
  // ---------------------------------------------------------------------------------------------------------------
  const std = (c, roughness = 0.7, metalness = 0.05, extra = {}) => new THREE.MeshStandardNodeMaterial({ color: c, roughness, metalness, ...extra });
  const rgb = (c) => {
    const k = new THREE.Color(c);
    return [k.r, k.g, k.b];
  };
  // paint-mode masonry (windows, panel joints and night lights by world position): userData.paint is the default
  // [wall rgb + surface (3 stone/concrete panels, 1 stucco), trim rgb + lit-window share]
  // (a seed of its own keeps it apart from the buildings' cached paint material)
  let paintSeed = 501;
  const paintMat = (wall, trim, surface = 3, lit = 0.35, opts = {}) => {
    const m = createPreWarBuildingMaterial({ paint: true, seed: paintSeed++, ...opts });
    m.userData.paint = [[...rgb(wall), surface], [...rgb(trim), lit]];
    return m;
  };
  const mats = {
    steelGrey: std(0x8e959c, 0.55, 0.55),
    concrete: std(0xb9b5ab, 0.85, 0.0),
    stoneLight: std(0xe2ddd1, 0.72, 0.02),
    copperGreen: std(0x5d8f7c, 0.55, 0.3),
    glassDark: std(0x2a3a48, 0.12, 0.85),
    roofDark: std(0x3b3f44, 0.8, 0.1),
    grass: std(0x5d7f45, 0.95, 0.0),
  };

  const localRing = (f, flat) => {
    const o = [];
    for (let i = 0; i + 1 < flat.length; i += 2) o.push(toLocal(f, flat[i], flat[i + 1]));
    return o;
  };
  // the model-frame axis nearest a world direction (wx, wz): [axis 'x' | 'z', sign]
  const nearestAxis = (f, wx, wz) => {
    const lx = wx * f.cs + wz * f.sn, lz = -wx * f.sn + wz * f.cs;
    return Math.abs(lx) >= Math.abs(lz) ? ["x", Math.sign(lx)] : ["z", Math.sign(lz)];
  };
  const colourMats = new Map();
  const matOfColour = (c, fallback) => {
    if (!c) return fallback;
    if (!colourMats.has(c)) colourMats.set(c, std(c, 0.7, /#61c1c3|#f2e923/i.test(c) ? 0.6 : 0.05));
    return colourMats.get(c);
  };
  // OSM building parts as drawn (rings in world xz, heights above the site's base) with their roof shapes: dome (a half
  // ellipsoid over the part's box), pyramidal (to an apex over its centre), gabled (ridge along its long side), else
  // flat; `matOf(part, isRoof)` picks the material. Returns the highest top
  function renderParts(P, s, f, matOf, parts = s.parts) {
    let top = 0;
    for (const part of parts) {
      const rings = part.rings.map((r) => localRing(f, r));
      const roofH = part.roof === "dome" || part.roof === "pyramidal" || part.roof === "gabled" ? Math.min(part.h - part.min, part.roofH ?? part.h - part.min) : 0;
      const wallTop = part.h - roofH;
      if (wallTop - part.min > 0.05) P.prism(matOf(part, false), rings[0], part.min, wallTop, rings.slice(1));
      if (roofH > 0) {
        const xs = rings[0].map((p) => p[0]), zs = rings[0].map((p) => p[1]);
        const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
        const rx = (Math.max(...xs) - Math.min(...xs)) / 2, rz = (Math.max(...zs) - Math.min(...zs)) / 2;
        if (part.roof === "dome") {
          P.add(matOf(part, true), new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), P.at(cx, wallTop, cz, 0, rx, roofH, rz));
        } else if (part.roof === "pyramidal") {
          const pos = [];
          for (let i = 0; i < rings[0].length; i++) {
            const [ax, az] = rings[0][i], [bx, bz] = rings[0][(i + 1) % rings[0].length];
            // wound so the face looks outwards and up: (B - A) x (C - A) has y > 0
            const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
            if (ny >= 0) pos.push(ax, wallTop, az, bx, wallTop, bz, cx, part.h, cz);
            else pos.push(ax, wallTop, az, cx, part.h, cz, bx, wallTop, bz);
          }
          const g = new THREE.BufferGeometry();
          g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
          g.computeVertexNormals();
          P.add(matOf(part, true), g);
        } else {
          const ob = orientedBox(rings[0].flat());
          const shape = new THREE.Shape([new THREE.Vector2(-ob.wid / 2, 0), new THREE.Vector2(ob.wid / 2, 0), new THREE.Vector2(0, roofH)]);
          const g = new THREE.ExtrudeGeometry(shape, { depth: ob.len, bevelEnabled: false });
          g.translate(0, 0, -ob.len / 2);
          g.rotateY(Math.PI / 2 - ob.ang);
          g.translate(ob.cx, wallTop, ob.cz);
          P.add(matOf(part, true), g);
        }
      }
      top = Math.max(top, part.h);
    }
    return top;
  }

  const MODELS = {};
  const model = (name, build) => (MODELS[name] = build);

  // Square frustum (4-sided, turned so its sides run along x and z) of widths w0 -> w1 from y0 to y1
  const frustum = (P, mat, x, z, y0, y1, w0, w1) => P.add(mat, new THREE.CylinderGeometry(w1 / Math.SQRT2, w0 / Math.SQRT2, y1 - y0, 4, 1), P.at(x, (y0 + y1) / 2, z, Math.PI / 4));
  // A loft of rounded squares: [y, width, corner radius] levels, n points per corner arc; closed top
  function roundedLoft(P, mat, levels, n = 6) {
    const ring = (w, r) => {
      const pts = [];
      const h = w / 2 - r;
      for (const [cx, cz, a0] of [[h, h, 0], [-h, h, Math.PI / 2], [-h, -h, Math.PI], [h, -h, Math.PI * 1.5]]) {
        for (let i = 0; i <= n; i++) {
          const a = a0 + (Math.PI / 2) * (i / n);
          pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
        }
      }
      return pts;
    };
    const pos = [];
    for (let k = 0; k + 1 < levels.length; k++) {
      const [y0, w0, r0] = levels[k], [y1, w1, r1] = levels[k + 1];
      const a = ring(w0, r0), b = ring(w1, r1);
      for (let i = 0; i < a.length; i++) {
        const j = (i + 1) % a.length;
        pos.push(a[i][0], y0, a[i][1], b[j][0], y1, b[j][1], a[j][0], y0, a[j][1]);
        pos.push(a[i][0], y0, a[i][1], b[i][0], y1, b[i][1], b[j][0], y1, b[j][1]);
      }
    }
    const [yt, wt, rt] = levels[levels.length - 1];
    const t = ring(wt, rt);
    for (let i = 0; i < t.length; i++) {
      const j = (i + 1) % t.length;
      pos.push(0, yt, 0, t[j][0], yt, t[j][1], t[i][0], yt, t[i][1]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    P.add(mat, g);
    return ring;
  }

  // ===== Transamerica Pyramid: a square pyramid 53 m at the base (OSM 54 m) to the 48th floor at 212 m, 15 m across
  // there (OSM's top part), the aluminium spire to 260 m; the wings (east: lifts, west: stairs) as vertical faces 14 m
  // out from the axis, 10.7 m wide, from where the pyramid's face falls behind them to their gable at 215 m; a 4-storey
  // base behind a colonnade (ESTIMATE: 8 columns a side, the truss band over it). White quartz precast panels =====
  const quartz = paintMat(0xece8df, 0xc4beb2, 3, 0.4, { floorHeight: 4.4, windowWidth: 2.2, windowRatioX: 0.42, windowRatioY: 0.5 });
  const aluminium = std(0xd9dde0, 0.35, 0.8);
  model("Transamerica Pyramid", (P, s, f) => {
    const W0 = 53, W1 = 15, TOP = 212, TIP = s.topH || 260, BASE = 16, WING_OUT = 13.95, WING_W = 10.7, WING_TOP = 215;
    const half = (y) => (W0 - (W0 - W1) * (y / TOP)) / 2;
    P.box(mats.glassDark, 0, 0, 0, W0 - 6, BASE, W0 - 6);
    frustum(P, quartz, 0, 0, BASE, TOP, half(BASE) * 2, W1);
    frustum(P, aluminium, 0, 0, TOP, TIP, W1, 0.6);
    // the colonnade and the truss band over it
    for (const sd of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        const u = -W0 / 2 + 3 + ((W0 - 6) * i) / 7;
        P.beam(quartz, [u, 0, sd * (W0 / 2 - 1)], [u * 0.97, BASE, sd * (half(BASE) - 0.5)], 1.6, 1.6);
        P.beam(quartz, [sd * (W0 / 2 - 1), 0, u], [sd * (half(BASE) - 0.5), BASE, u * 0.97], 1.6, 1.6);
      }
      P.box(quartz, 0, BASE - 2.5, sd * (half(BASE) - 0.6), W0, 2.5, 1.4);
      P.box(quartz, sd * (half(BASE) - 0.6), BASE - 2.5, 0, 1.4, 2.5, W0);
    }
    // wings on the faces nearest world east and west
    const yW = (TOP * (W0 / 2 - WING_OUT)) / ((W0 - W1) / 2);
    for (const wx of [1, -1]) {
      const [axis, sg] = nearestAxis(f, wx, 0);
      const mid = (sg * (WING_OUT + W1 / 2)) / 2, depth = WING_OUT - W1 / 2;
      if (axis === "x") {
        P.box(quartz, mid, yW, 0, depth, WING_TOP - yW, WING_W);
        P.add(quartz, new THREE.CylinderGeometry(0.01, WING_W / 2, 6, 3, 1), P.at(sg * (WING_OUT - depth / 2), WING_TOP, 0, 0, (depth / WING_W) * 1.6, 1, 1));
      } else {
        P.box(quartz, 0, yW, mid, WING_W, WING_TOP - yW, depth);
      }
    }
  });

  // ===== Salesforce Tower: square in plan with rounded corners (54 m, OSM's outline), tapering softly in its top
  // third to the roof at 296 m, the crown to 326 m: glass and white aluminium fins. ESTIMATES: the corner radius (9 m),
  // the widths at the roof (41 m) and the crown top (33 m), the taper's start (196 m), 30 fins round the crown =====
  const sfGlass = createCurtainWallMaterial({ glassTint: 0x4f6a7e, frameTint: 0xe6ebee, windowWidth: 1.5, floorHeight: 4.2, mullionThickness: 0.12, spandrelRatio: 0.28, litProbability: 0.5, reflectivity: 0.9, seed: 61.3 });
  const finWhite = std(0xeef1f2, 0.45, 0.4);
  model("Salesforce Tower", (P, s) => {
    const W0 = 54, ROOF = 296, TIP = s.topH || 326;
    const levels = [[0, W0, 9], [196, W0, 9]];
    for (let k = 1; k <= 6; k++) {
      const u = k / 6;
      levels.push([196 + (ROOF - 196) * u, W0 - (W0 - 41) * (1 - Math.cos((u * Math.PI) / 2)), 9 - 2 * u]);
    }
    roundedLoft(P, sfGlass, levels);
    // the crown: a dark core and the fins round it, rising to the top
    roundedLoft(P, mats.glassDark, [[ROOF, 36, 6], [TIP - 6, 28, 5]]);
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      const r0 = (41 / 2 / Math.max(Math.abs(c), Math.abs(sn))) * 0.97, r1 = (33 / 2 / Math.max(Math.abs(c), Math.abs(sn))) * 0.97;
      P.beam(finWhite, [c * r0, ROOF - 1, sn * r0], [c * r1, TIP, sn * r1], 0.6, 1.4);
    }
    P.box(finWhite, 0, ROOF - 1.5, 0, 42, 1.5, 42);
  });

  // ===== Ferry Building: the hall as OSM outlines it (16.1 m), the clock tower from OSM's stages (16 m square shaft to
  // 43.5 m, the belfry stages and the cupola to 70 m, the pole to 83 m), four 6.7 m clock dials, 22 arches a side along
  // the nave. ESTIMATES: the dials' centre height (36 m), the stone colour, the arches' size =====
  const ferryStone = paintMat(0xddd5c3, 0xb3a991, 3, 0.35, { floorHeight: 5.2, windowWidth: 3.0 });
  const dialMat = std(0xf3efe2, 0.5, 0.0);
  model("San Francisco Ferry Building", (P, s, f) => {
    const hall = s.parts.find((p) => p.h < 20) || { rings: [s.ring], min: 0, h: 16.1 };
    const tower = s.parts.filter((p) => p !== hall);
    renderParts(P, s, f, (p, roof) => (roof ? mats.copperGreen : p.h > 80 ? mats.steelGrey : ferryStone), [hall, ...tower]);
    // arcade along the hall's long sides: on the outline itself, where a line across the hall's long axis meets it
    const hr = localRing(f, hall.rings[0]);
    const ob = orientedBox(hr.flat());
    const ux = Math.cos(ob.ang), uz = Math.sin(ob.ang);
    for (let i = 0; i < 22; i++) {
      const u = -ob.len / 2 + 12 + ((ob.len - 24) * (i + 0.5)) / 22;
      const px = ob.cx + ux * u, pz = ob.cz + uz * u;
      // crossings of the line p + v (-uz, ux) with the outline's edges: the nearest either side are the two fronts
      let lo = -Infinity, hi = Infinity;
      for (let k = 0; k < hr.length; k++) {
        const [ax, az] = hr[k], [bx, bz] = hr[(k + 1) % hr.length];
        const den = (bx - ax) * ux + (bz - az) * uz;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((px - ax) * ux + (pz - az) * uz) / den;
        if (t < 0 || t > 1) continue;
        const v = -(ax + (bx - ax) * t - px) * uz + (az + (bz - az) * t - pz) * ux;
        if (v < 0) lo = Math.max(lo, v);
        else hi = Math.min(hi, v);
      }
      for (const v of [lo, hi]) {
        if (!Number.isFinite(v)) continue;
        const sg = Math.sign(v), x = px - uz * (v + sg * 0.05), z = pz + ux * (v + sg * 0.05), ry = -ob.ang;
        P.box(mats.glassDark, x, 0.6, z, 4.2, 6.2, 0.3, ry);
        P.add(mats.glassDark, new THREE.CylinderGeometry(2.1, 2.1, 0.3, 12, 1, false, 0, Math.PI), P.at(x, 6.8, z, ry, 1, 1, 1, Math.PI / 2));
      }
    }
    // clock dials on the shaft
    const shaft = tower.find((p) => p.h > 40 && p.h < 45);
    if (shaft) {
      const r = localRing(f, shaft.rings[0]);
      const xs = r.map((p) => p[0]), zs = r.map((p) => p[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2, hw = (Math.max(...xs) - Math.min(...xs)) / 2 + 0.15;
      for (const [dx, dz, ry] of [[1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2], [0, 1, 0], [0, -1, Math.PI]]) {
        P.add(dialMat, new THREE.CircleGeometry(3.35, 32), P.at(cx + dx * hw, 36, cz + dz * hw, ry));
        P.add(mats.roofDark, UNIT_BOX, P.at(cx + dx * (hw + 0.05), 36.8, cz + dz * (hw + 0.05), ry, 0.25, 2.2, 0.1));
        P.add(mats.roofDark, UNIT_BOX, P.at(cx + dx * (hw + 0.05), 36, cz + dz * (hw + 0.05), ry, 2.6, 0.25, 0.1));
      }
    }
  });

  // ===== Coit Tower: OSM's parts (the base terrace and rotunda, the 11 m shaft to 50 m, the 9 m top to 64 m),
  // unpainted concrete, red tile roofs on the rotunda (OSM roof:colour); the fluting as ribs round the shaft and the
  // arcade of the observation level under the top (ESTIMATE: 16 flutes, 8 arches at 50-58 m) =====
  const coitConcrete = std(0xe0e0e0, 0.85, 0.0), coitTile = std(0x8e5448, 0.8, 0.0);
  model("Coit Tower", (P, s, f) => {
    renderParts(P, s, f, () => coitConcrete);
    for (const p of s.parts.filter((q) => q.roofColour && q.h <= 12)) P.prism(coitTile, localRing(f, p.rings[0]), p.h, p.h + 0.3);
    const shaft = s.parts.find((p) => p.h === 50);
    if (shaft) {
      const r = localRing(f, shaft.rings[0]);
      const xs = r.map((p) => p[0]), zs = r.map((p) => p[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2, R = (Math.max(...xs) - Math.min(...xs)) / 2;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        P.box(coitConcrete, cx + Math.cos(a) * R, 12, cz + Math.sin(a) * R, 0.7, 38, 0.7, -a);
      }
      for (let i = 0; i < 8; i++) {
        const a = ((i + 0.5) / 8) * Math.PI * 2, R2 = R * 0.83;
        P.box(mats.glassDark, cx + Math.cos(a) * R2, 52, cz + Math.sin(a) * R2, 0.3, 5, 2.2, -a);
      }
    }
  });

  // ===== City Hall: OSM's 19 parts as drawn (the two-block base to 30 m, the central block, the drum stages, the dome
  // 60-75 m, the lantern and its gilded finial to 93 m; OSM colours); granite walls with windows; a colonnade round the
  // drum (ESTIMATE: 32 columns on the 46-56 m stage) =====
  const granite = paintMat(0xe3e3de, 0xb9b8b0, 3, 0.4, { floorHeight: 6.0, windowWidth: 2.6 });
  model("San Francisco City Hall", (P, s, f) => {
    renderParts(P, s, f, (p, roof) => (/#61c1c3|#f2e923/i.test(p.colour) || roof ? matOfColour(p.colour || p.roofColour || "#61c1c3", mats.copperGreen) : p.h - p.min > 8 ? granite : matOfColour(p.colour, mats.stoneLight)));
    const drum = s.parts.find((p) => p.min === 46 && p.h === 56);
    if (drum) {
      const r = localRing(f, drum.rings[0]);
      const xs = r.map((p) => p[0]), zs = r.map((p) => p[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2, R = (Math.max(...xs) - Math.min(...xs)) / 2 + 1.2;
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2;
        P.cyl(mats.stoneLight, cx + Math.cos(a) * R, 46, cz + Math.sin(a) * R, 0.7, 0.6, 9.2, 10);
      }
      P.cyl(mats.stoneLight, cx, 55.2, cz, R + 1, R + 1, 1, 40);
    }
  });

  // ===== Oracle Park: the field as OSM maps it (home plate on its west side, centre field 119 m east-south-east,
  // right field along McCovey Cove to the south, left field to the bay); the stands as a ring sector round home plate
  // behind a brick wall, the 24 ft (7.3 m) brick wall in right field, the two 122 ft (37 m) clock towers, the Coca-Cola
  // bottle (24 m) and the glove (8 x 9.75 m) behind left field. ESTIMATES: the grandstand's height (32 m), the clock
  // towers' plan (9 m) and places, the light towers =====
  const brick = paintMat(0x9c4a32, 0xd8cfc0, 0, 0.3, { floorHeight: 5.0, windowWidth: 3.2 });
  const seats = std(0x2b3a4a, 0.7, 0.1), fieldGrass = std(0x4f8a3a, 0.9, 0.0), clay = std(0xa86a42, 0.95, 0.0);
  model("Oracle Park", (P, s, f) => {
    // the frame: origin on home plate, +x towards centre field, +z to its right (right field, the cove)
    const out = localRing(f, s.ring), field = localRing(f, s.field);
    // the distance along the ray at angle a from home plate to the farthest crossing of a ring
    const ray = (ring, a) => {
      const dx = Math.cos(a), dz = Math.sin(a);
      let best = 0;
      for (let i = 0; i < ring.length; i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
        const ex = bx - ax, ez = bz - az, den = dx * ez - dz * ex;
        if (Math.abs(den) < 1e-9) continue;
        const t = (ax * ez - az * ex) / den, u = (ax * dz - az * dx) / den;
        if (t > 0 && u >= 0 && u <= 1) best = Math.max(best, t);
      }
      return best;
    };
    const N = 72, H = 32;
    const pos = [];
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2 - Math.PI, a1 = ((i + 1) / N) * Math.PI * 2 - Math.PI, am = (a0 + a1) / 2;
      const rf0 = Math.max(18, ray(field, a0)), rf1 = Math.max(18, ray(field, a1)), ro0 = ray(out, a0), ro1 = ray(out, a1);
      const foul = Math.abs(am) > Math.PI / 4 + 0.08;
      const inner0 = foul ? rf0 + 4 : rf0, inner1 = foul ? rf1 + 4 : rf1;
      const pt = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
      if (foul && ro0 > inner0 + 8 && ro1 > inner1 + 8) {
        // the grandstand: rising from the field's edge to the outline, a brick wall at its back
        const q = [pt(a0, inner0, 2), pt(a1, inner1, 2), pt(a1, ro1 - 2, H), pt(a0, ro0 - 2, H)];
        pos.push(...q[0], ...q[2], ...q[1], ...q[0], ...q[3], ...q[2]);
        const rm = (ro0 + ro1) / 2 - 1.2, L = Math.hypot(...[0, 2].map((k) => pt(a1, ro1, 0)[k] - pt(a0, ro0, 0)[k])) + 0.3;
        P.box(brick, Math.cos(am) * rm, 0, Math.sin(am) * rm, 1.4, H + 4, L, Math.PI / 2 - Math.atan2(pt(a1, ro1, 0)[2] - pt(a0, ro0, 0)[2], pt(a1, ro1, 0)[0] - pt(a0, ro0, 0)[0]));
        P.box(mats.concrete, Math.cos(am) * inner0, 0, Math.sin(am) * inner0, 1, 2.5, ((Math.PI * 2) / N) * inner0 + 0.3, -am);
      } else if (!foul) {
        // the outfield fence: the 24 ft (7.3 m) brick wall in right field (+z), elsewhere 2.5 m (ESTIMATE)
        const h = am > 0.05 ? 7.3 : 2.5;
        P.beam(am > 0.05 ? brick : mats.roofDark, pt(a0, rf0, h / 2), pt(a1, rf1, h / 2), h, 0.8);
        // left and centre field bleachers between the fence and the outline (ESTIMATE: 10 m)
        if (am < -0.05 && ro0 > rf0 + 10) {
          const q = [pt(a0, rf0 + 1, 2.5), pt(a1, rf1 + 1, 2.5), pt(a1, Math.min(ro1, rf1 + 30), 10), pt(a0, Math.min(ro0, rf0 + 30), 10)];
          pos.push(...q[0], ...q[2], ...q[1], ...q[0], ...q[3], ...q[2]);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const nrm = g.attributes.normal;
    for (let k = 0; k < nrm.count; k++) if (nrm.getY(k) < 0) nrm.setXYZ(k, -nrm.getX(k), -nrm.getY(k), -nrm.getZ(k));
    P.add(seats, g);
    // the field: OSM's pitch in grass, the infield dirt and its grass square (a 90 ft = 27.4 m diamond)
    P.prism(fieldGrass, field, 0.1, 0.3);
    P.add(clay, new THREE.CircleGeometry(29, 24, -Math.PI / 4, Math.PI / 2).rotateX(-Math.PI / 2), P.at(0, 0.32, 0));
    P.add(fieldGrass, new THREE.PlaneGeometry(19.4, 19.4).rotateX(-Math.PI / 2), P.at(19.4 * Math.SQRT1_2, 0.34, 0, Math.PI / 4));
    // clock towers (37 m) where the grandstand's back meets the outline behind home plate (ESTIMATE: 9 m square)
    for (const a of [Math.PI - 0.9, -Math.PI + 0.9]) {
      const r = ray(out, a) + 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
      P.box(brick, x, 0, z, 9, 34, 9, -a);
      P.add(mats.copperGreen, new THREE.ConeGeometry(6.5, 5, 4), P.at(x, 36.5, z, Math.PI / 4 - a));
    }
    // the Coca-Cola bottle and the glove behind left field (-z)
    const lf = -(Math.PI / 4 + 0.12), rb = Math.min(ray(out, lf) - 8, ray(field, lf) + 22);
    const bx = Math.cos(lf) * rb, bz = Math.sin(lf) * rb;
    P.lathe(std(0xc8102e, 0.4, 0.1), [[0, 0], [3.2, 0], [3.4, 6], [3.2, 12], [1.6, 17], [1.2, 22], [1.3, 24], [0, 24]], bx, 8, bz, 20);
    P.add(std(0x8a5a32, 0.8, 0.0), new THREE.SphereGeometry(1, 16, 12), P.at(bx + 10, 12, bz + 6, 0, 4.9, 4, 3));
    // light towers on the grandstand's back (ESTIMATE: six, 60 m)
    for (const a of [Math.PI / 2 + 0.25, Math.PI * 0.75, Math.PI - 0.25, -Math.PI + 0.25, -Math.PI * 0.75, -Math.PI / 2 - 0.25]) {
      const r = ray(out, a) - 3, x = Math.cos(a) * r, z = Math.sin(a) * r;
      P.cyl(mats.steelGrey, x, 0, z, 0.9, 0.7, 56, 8);
      P.box(mats.steelGrey, x, 54, z, 10, 5, 1.2, -a + Math.PI / 2);
    }
  });

  // ===== Grace Cathedral: OSM's parts (the body to 28 m, the two towers to 53 m, the flèche to 75 m); ferroconcrete;
  // ESTIMATES: the nave's pitched roof (9 m), the flèche's spire from 48 m, the towers' pinnacles =====
  const concreteWarm = paintMat(0xc9c1b0, 0x9e9686, 1, 0.25, { floorHeight: 11, windowWidth: 3.2, windowRatioX: 0.3, windowRatioY: 0.7 });
  model("Grace Cathedral", (P, s, f) => {
    const body = s.parts.find((p) => p.h === 28), spire = s.parts.find((p) => p.h === 75), towers = s.parts.filter((p) => p.h === 53);
    if (body) {
      renderParts(P, s, f, () => concreteWarm, [body]);
      // the nave's roof along the body's long axis, 26 m wide and 10 m short of its ends (ESTIMATE)
      const ob = orientedBox(localRing(f, body.rings[0]).flat());
      const c = Math.cos(ob.ang), sn = Math.sin(ob.ang), hl = ob.len / 2 - 5, hw = 13;
      const roofRing = [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]].map(([u, v]) => [ob.cx + u * c - v * sn, ob.cz + u * sn + v * c]);
      const toW = roofRing.map(([x, z]) => toWorld(f, x, z)).flat();
      renderParts(P, s, f, () => mats.roofDark, [{ rings: [toW], min: 28, h: 37, roof: "gabled", roofH: 9 }]);
    }
    renderParts(P, s, f, () => concreteWarm, towers);
    for (const t of towers) {
      const r = localRing(f, t.rings[0]);
      const xs = r.map((p) => p[0]), zs = r.map((p) => p[1]);
      for (const x of [Math.min(...xs) + 1, Math.max(...xs) - 1]) for (const z of [Math.min(...zs) + 1, Math.max(...zs) - 1]) P.cyl(concreteWarm, x, 53, z, 0.9, 0.1, 5, 6);
    }
    if (spire) {
      const r = localRing(f, spire.rings[0]);
      const x = r.reduce((a, p) => a + p[0], 0) / r.length, z = r.reduce((a, p) => a + p[1], 0) / r.length;
      P.cyl(mats.roofDark, x, 37, z, 3.4, 3.0, 11, 8);
      P.cyl(mats.copperGreen, x, 48, z, 3.0, 0.15, 27, 8);
    }
  });

  // ===== Chase Center: OSM's outline (a ~155 m drum) to its 38.1 m height; white aluminium panels over a glass base;
  // ESTIMATES: the glass base (to 9 m), the three set-back tiers =====
  const panelWhite = std(0xeef0ee, 0.45, 0.35);
  model("Chase Center", (P, s, f) => {
    const r = localRing(f, s.ring), H = s.topH || 38.1;
    const shrink = (k) => r.map(([x, z]) => [x * k, z * k]);
    P.prism(mats.glassDark, shrink(0.97), 0, 9);
    P.prism(panelWhite, r, 9, 22);
    P.prism(panelWhite, shrink(0.96), 22, 31);
    P.prism(panelWhite, shrink(0.92), 31, H);
  });

  // ===== Salesforce Transit Center and Park: the centre from OSM's outline to its OSM height (30 m), the park on its
  // roof: OSM's outline and a lawn, its trees drawn with the street trees (trees.js, roofParkSites) (ESTIMATES: the park level at the OSM height, the white skin, tree count and
  // size). The streets that run under it (1st St, Fremont St) pass through openings TC_CLEAR m high, as wide as the
  // roadway and TC_SIDEWALK m each side (ESTIMATES) =====
  const skinWhite = paintMat(0xe9ebe8, 0xcfd3d2, 3, 0.2, { floorHeight: 7.5, windowWidth: 1.4, windowRatioX: 0.6, windowRatioY: 0.75 });
  model("Salesforce Transit Center", (P, s, f) => {
    // the roof at the site's base + its OSM height, where Salesforce Park's lawn and trees stand
    const top = s.base + (s.topH || 30) - f.y;
    const ring = localRing(f, s.ring);
    const xs = ring.map((p) => p[0]);
    const xMin = Math.min(...xs), xMax = Math.max(...xs);
    const openings = transitOpenings(art, f, ring, groundAt);
    // the outline cut to xa <= x <= xb (Sutherland-Hodgman, one side at a time)
    const clip = (r, keep, cut) => {
      const out = [];
      for (let i = 0; i < r.length; i++) {
        const p = r[i], q = r[(i + 1) % r.length];
        if (keep(p)) out.push(p);
        if (keep(p) !== keep(q)) out.push(cut(p, q));
      }
      return out;
    };
    const at = (x) => (p, q) => [x, p[1] + ((x - p[0]) * (q[1] - p[1])) / (q[0] - p[0])];
    const piece = (xa, xb, y0) => {
      if (xb - xa < 0.1) return;
      P.prism(skinWhite, clip(clip(ring, (p) => p[0] >= xa, at(xa)), (p) => p[0] <= xb, at(xb)), y0, top);
    };
    let x = xMin;
    for (const [x0, x1, y0] of openings) {
      piece(x, Math.max(x, x0), 0);
      piece(Math.max(x, x0), Math.min(xMax, x1), y0);
      x = Math.max(x, Math.min(xMax, x1));
    }
    piece(x, xMax, 0);
    return { cover: false, openings: openings.length };
  });
  model("Salesforce Park", (P, s, f) => {
    const tc = site("Salesforce Transit Center");
    const roof = tc ? tc.base + (tc.topH || 30) : roofUnder(art.buildings, s.ring);
    if (roof == null) return { cover: false };
    const y = roof - f.y;
    const r = localRing(f, s.ring);
    P.prism(mats.grass, r, y, y + 0.4);
    return { cover: false };
  });

  // ===== Ghirardelli Square's sign: GHIRARDELLI, 46 x 5.8 m, facing the waterfront (north), on the highest roof of the
  // square (ESTIMATE: which roof); white lit letters =====
  model("Ghirardelli Square", (P, s, f) => {
    const roof = roofUnder(art.buildings, s.ring);
    if (roof == null) return { cover: false };
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 128;
    const g = c.getContext("2d");
    g.fillStyle = "#1b1a18";
    g.fillRect(0, 0, 1024, 128);
    g.fillStyle = "#fff8ec";
    g.font = "700 104px Georgia, serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("GHIRARDELLI", 512, 68);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.MeshStandardNodeMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 0.6 });
    // on the outline's north edge: the face looks north (-z world)
    const r = localRing(f, s.ring);
    const zs = r.map((p) => p[1]);
    const zN = Math.min(...zs) + 18, y = roof - f.y + 1;
    P.add(sign, new THREE.PlaneGeometry(46, 5.8), P.at(0, y + 2.9, zN, Math.PI));
    for (const x of [-20, -7, 7, 20]) P.beam(mats.steelGrey, [x, y - 1, zN + 0.4], [x, y + 5.8, zN + 0.4], 0.3, 0.3);
    return { cover: false };
  });

  // ===== The Powell & Market cable car turntable: a redwood-faced revolving platform at OSM's node. ESTIMATE: its
  // diameter (8.5 m, room for a car); the rails across it =====
  const redwood = std(0x7a4a32, 0.8, 0.0);
  model("Cable Car Turntable (Powell & Market)", (P, s, f) => {
    const g = groundAt(s.x, s.z) - f.y;
    P.cyl(redwood, 0, g - 0.1, 0, 4.25, 4.25, 0.25, 32);
    P.cyl(mats.steelGrey, 0, g - 0.12, 0, 4.4, 4.4, 0.2, 32, 0, true);
    for (const sx of [-0.76, 0.76]) P.box(mats.steelGrey, sx, g + 0.15, 0, 0.08, 0.05, 8.4);
    return { cover: false };
  });

  // ---------------------------------------------------------------------------------------------------------------
  // Build every model whose site resolved
  // ---------------------------------------------------------------------------------------------------------------
  const stats = [];
  const coverRings = [];
  for (const { name, s, f } of landmarkFrames(art, groundAt)) {
    const P = createParts();
    const res = MODELS[name](P, s, f) || {};
    const obj = new THREE.Group();
    const st = P.build(obj, `landmark:${s.slug}`);
    obj.position.set(f.cx, f.y, f.cz);
    obj.rotation.y = -f.ang;
    obj.name = `landmark:${s.slug}`;
    group.add(obj);
    if (res.cover !== false) coverRings.push(s.ring);
    stats.push({ name, slug: s.slug, ...st, ...(res.openings !== undefined ? { openings: res.openings } : {}) });
  }
  scene.add(group);

  const bridge = buildBayBridge(art, scene, { waterLevel: waterLevelOf(art.terrain), createParts });
  const covers = coveredBuildings(art.buildings, coverRings);
  const total = stats.reduce((a, s) => ({ tris: a.tris + s.tris, draws: a.draws + s.draws }), { tris: 0, draws: 0 });
  return {
    drawn: true,
    covers,
    update(camera) {
      bridge.update(camera);
    },
    stats: { models: stats.length, ...total, covers: covers.size, bridge: bridge.stats, buildMs: Math.round(performance.now() - t0), each: stats },
  };
}
