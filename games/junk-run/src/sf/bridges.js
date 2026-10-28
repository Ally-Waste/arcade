// Ports slop-sanfrancisco js/sf-bridges.js, the Bay Bridge half (MIT, see NOTICE.md): the west span's four OSM towers
// (cross-braced steel legs), the OSM centre anchorage, two double-deck suspension spans with their cables, the Yerba
// Buena Island portal, and the east span's single OSM tower, its cable loop and the decks to Oakland along the OSM deck
// ways. Far away only the towers and main cables show: the suspenders, truss members and lamps hide beyond FAR_DETAIL m.
// Changed from the source: the deck's reach comes from the OSM deck ways along the span's axis (not the road graph's
// I-80 links); no colliders or deck heights for traffic.
import * as THREE from "three/webgpu";
import { cityUniforms } from "./tsl-common.js";

const FAR_DETAIL = 3000;
const SUSPENDER_STEP = 15.24; // m (50 ft) between suspender pairs: ESTIMATE
// Bay Bridge west span: 67 m navigation clearance, upper deck 18 m between curbs; the truss 20 m wide, the lower
// roadway 2 m over the truss bottom, the upper 9.5 m over the lower, 4 m of camber down to the towers, the cables
// 0.73 m (28.75 in): ESTIMATES except the clearance and the cable
const BB = { clear: 67, width: 20, lowerOverBottom: 2, upperOverLower: 9.5, camber: 4, cable: 0.73, shoreUpper: 58, portalUpper: 70, saddleBelowTop: 4, cableLowAboveRoad: 4, eastDeckWidth: 31, sasRoad: 48, oaklandRoad: 8 };

export function buildBayBridge(art, scene, { waterLevel: W, createParts }) {
  const group = new THREE.Group();
  group.name = "SFBridges";
  const detail = [];
  const bb = art.bayBridge;
  const std = (c, roughness, metalness) => new THREE.MeshStandardNodeMaterial({ color: c, roughness, metalness });
  const mats = {
    grey: std(0x9aa1a6, 0.5, 0.55), // the Bay Bridge's grey steel
    white: std(0xdcdcd6, 0.55, 0.3), // the east span
    concrete: std(0xb8b4aa, 0.85, 0.0),
    road: std(0x3d3f42, 0.9, 0.0),
    lamp: new THREE.MeshBasicNodeMaterial({ color: 0xffd9a0 }),
  };
  mats.lamp.userData.noShadow = true;
  const flatPts = (f) => {
    const o = [];
    for (let i = 0; i + 1 < f.length; i += 2) o.push([f[i], f[i + 1]]);
    return o;
  };
  // A bridge frame: origin o, unit axis (ux, uz), side (sx, sz) = to the axis' right; at(t, s, y) -> [x, y, z]
  const frame = (o, ux, uz) => ({ o, ux, uz, sx: -uz, sz: ux, at: (t, s, y) => [o[0] + ux * t - uz * s, y, o[1] + uz * t + ux * s], t: (p) => (p[0] - o[0]) * ux + (p[1] - o[1]) * uz, s: (p) => -(p[0] - o[0]) * uz + (p[1] - o[1]) * ux });
  // Cable from point to point in segments; tube of radius r
  function cable(P, mat, pts, r) {
    const path = new THREE.CurvePath();
    for (let i = 0; i + 1 < pts.length; i++) path.add(new THREE.LineCurve3(new THREE.Vector3(...pts[i]), new THREE.Vector3(...pts[i + 1])));
    P.add(mat, new THREE.TubeGeometry(path, pts.length * 2, r, 8, false));
  }
  // A truss deck between stations t0 < t1 of frame F with roadway height road(t): chords, deck plate, side verticals and
  // diagonals every `panel` m (detail), lamps every 50 m (detail)
  function trussDeck(P, D, F, t0, t1, road, width, depth, mat, { panel = 7.6, lamps = true, roadInset = 2 } = {}) {
    const n = Math.max(2, Math.ceil((t1 - t0) / 30));
    for (let i = 0; i < n; i++) {
      const a = t0 + ((t1 - t0) * i) / n, b = t0 + ((t1 - t0) * (i + 1)) / n;
      for (const s of [-width / 2, width / 2]) {
        P.beam(mat, F.at(a, s, road(a) + 0.6), F.at(b, s, road(b) + 0.6), 1.2, 0.9); // top chord
        P.beam(mat, F.at(a, s, road(a) - depth), F.at(b, s, road(b) - depth), 1.2, 0.9); // bottom chord
      }
      P.beam(mats.road, F.at(a, 0, road(a) - 0.38), F.at(b, 0, road(b) - 0.38), 0.6, width - roadInset);
      P.beam(mat, F.at(a, 0, road(a) - depth + 0.5), F.at(b, 0, road(b) - depth + 0.5), 0.5, width); // lower lateral plate
    }
    for (let t = t0; t < t1; t += panel) {
      const t2 = Math.min(t1, t + panel);
      for (const s of [-width / 2, width / 2]) {
        D.beam(mat, F.at(t, s, road(t) - depth), F.at(t, s, road(t) + 0.6), 0.5, 0.5);
        D.beam(mat, F.at(t, s, road(t) - depth), F.at(t2, s, road(t2) + 0.6), 0.35, 0.35);
      }
      if (lamps && Math.round(t / panel) % 7 === 0) {
        for (const s of [-width / 2 + 0.4, width / 2 - 0.4]) {
          D.beam(mats.grey, F.at(t, s, road(t)), F.at(t, s, road(t) + 7), 0.22, 0.22);
          D.box(mats.lamp, ...F.at(t, s * 0.97, road(t) + 7), 0.8, 0.3, 0.5);
        }
      }
    }
  }
  // suspenders from a cable y(t) down to the deck's top chord
  function suspenders(D, F, tA, tB, cableY, road, offsets, mat) {
    for (let t = tA + SUSPENDER_STEP / 2; t < tB; t += SUSPENDER_STEP) {
      const yc = cableY(t), yr = road(t) + 0.6;
      if (yc - yr < 1.5) continue;
      for (const s of offsets) D.beam(mat, F.at(t, s, yr), F.at(t, s, yc), 0.18, 0.4);
    }
  }
  function finish(P, D, name, centre) {
    const g = new THREE.Group();
    g.name = name;
    const a = P.build(g, name);
    const dg = new THREE.Group();
    dg.name = `${name}:detail`;
    const b = D.build(dg, `${name}:detail`, { shadow: false });
    g.add(dg);
    detail.push({ dg, centre });
    group.add(g);
    return { tris: a.tris + b.tris, draws: a.draws + b.draws };
  }
  let stats = null;

  if (bb && bb.towers.length >= 4) {
    const P = createParts(), D = createParts();
    const ca = bb.supports.find((s) => s.name === "Center Anchorage");
    const west = bb.towers.filter((t) => t.c[0] < (ca ? ca.c[0] + 1200 : 3200)).map((t) => t.c).sort((p, q) => p[0] - q[0]);
    const east = bb.towers.filter((t) => !west.includes(t.c));
    // the west span's axis: W1 -> W4 (straight), stations t from W1
    const L = Math.hypot(west[3][0] - west[0][0], west[3][1] - west[0][1]);
    const F = frame(west[0], (west[3][0] - west[0][0]) / L, (west[3][1] - west[0][1]) / L);
    const tw = west.map((c) => F.t(c));
    const tCA = ca ? F.t(ca.c) : (tw[1] + tw[2]) / 2;
    // the deck's reach: the OSM deck ways on the span's axis from the SF shore to Yerba Buena Island's west portal
    const deckEnds = (() => {
      let lo = Infinity, hi = -Infinity;
      for (const d of bb.decks) {
        for (const p of flatPts(d.pts)) {
          const t = F.t(p);
          if (Math.abs(F.s(p)) > 40 || t > tw[3] + 600) continue;
          lo = Math.min(lo, t);
          hi = Math.max(hi, t);
        }
      }
      return Number.isFinite(lo) ? [lo, hi] : [tw[0] - 360, tw[3] + 480];
    })();
    const [tShore, tPortal] = deckEnds;
    // the upper roadway: the crown of each main span at clearance + lower deck + upper over lower, camber down to the
    // towers, the side spans eased to the shore and the portal heights (ESTIMATES)
    const crown = W + BB.clear + BB.lowerOverBottom + BB.upperOverLower;
    const atTower = crown - BB.camber;
    const knots = [[tShore, W + BB.shoreUpper], [tw[0], atTower], [(tw[0] + tw[1]) / 2, crown], [tw[1], atTower], [tCA, atTower], [tw[2], atTower], [(tw[2] + tw[3]) / 2, crown], [tw[3], atTower], [tPortal, W + BB.portalUpper]];
    const upper = (t) => {
      if (t <= knots[0][0]) return knots[0][1];
      for (let k = 0; k + 1 < knots.length; k++) {
        const [a, ya] = knots[k], [b, yb] = knots[k + 1];
        if (t <= b) {
          const u = (t - a) / (b - a), e = u * u * (3 - 2 * u);
          return ya + (yb - ya) * (k === 0 || k === knots.length - 2 ? u : e);
        }
      }
      return knots[knots.length - 1][1];
    };
    const lower = (t) => upper(t) - BB.upperOverLower;
    const depth = BB.upperOverLower + BB.lowerOverBottom;
    trussDeck(P, D, F, tShore, tPortal, upper, BB.width, depth, mats.grey, { panel: 9 });
    // the lower deck's roadway inside the truss
    for (let t = tShore; t < tPortal; t += 30) {
      const t2 = Math.min(tPortal, t + 30);
      P.beam(mats.road, F.at(t, 0, lower(t) - 0.38), F.at(t2, 0, lower(t2) - 0.38), 0.6, BB.width - 2);
    }
    // towers: two legs tapering to the top with cross bracing (ESTIMATE: legs 6 m square at the water, 4 m at the top;
    // four X panels), a cap, concrete piers
    const legs = [-BB.width / 2 - 1, BB.width / 2 + 1];
    west.forEach((c, i) => {
      const t = tw[i], top = W + 160;
      for (const s of legs) {
        P.beam(mats.grey, F.at(t, s, W + 8), F.at(t, s * 0.92, top), 6, 5);
        P.box(mats.concrete, ...F.at(t, s, W - 2), 9, 10, 9, -Math.atan2(F.uz, F.ux));
      }
      const levels = [W + 10, lower(t) - depth - 1, lower(t) + 14, (lower(t) + 14 + top) / 2, top - 6];
      for (let k = 0; k + 1 < levels.length; k++) {
        const y0 = levels[k], y1 = levels[k + 1];
        const s0 = legs[0] + legs[0] * -0.08 * ((y0 - W) / 160), s1 = legs[1] - legs[1] * 0.08 * ((y0 - W) / 160);
        const r0 = legs[0] + legs[0] * -0.08 * ((y1 - W) / 160), r1 = legs[1] - legs[1] * 0.08 * ((y1 - W) / 160);
        P.beam(mats.grey, F.at(t, s0, y0), F.at(t, r1, y1), 1.2, 1.2);
        P.beam(mats.grey, F.at(t, s1, y0), F.at(t, r0, y1), 1.2, 1.2);
        P.beam(mats.grey, F.at(t, r0, y1), F.at(t, r1, y1), 2.2, 2.4);
      }
      P.beam(mats.grey, F.at(t, legs[0] * 0.92, top - 1.5), F.at(t, legs[1] * 0.92, top - 1.5), 3, 4);
    });
    // the centre anchorage: OSM outline, 67 m (OSM height), a cable housing on top up to the deck (ESTIMATE)
    if (ca) {
      P.prism(mats.concrete, flatPts(ca.ring), W - 2, W + ca.h);
      const [x, , z] = F.at(tCA, 0, 0);
      P.box(mats.concrete, x, W + ca.h, z, 20, upper(tCA) + 6 - (W + ca.h), 30, -Math.atan2(F.uz, F.ux));
    }
    // cables: shore anchorage -> W1 -> W2 -> centre anchorage -> W3 -> W4 -> island anchorage
    const saddle = W + 160 - BB.saddleBelowTop;
    const anchorY = (t) => upper(t) + 2;
    const spans = [[tShore, tw[0], "side"], [tw[0], tw[1], "main"], [tw[1], tCA, "side"], [tCA, tw[2], "side"], [tw[2], tw[3], "main"], [tw[3], tPortal, "side"]];
    const cableY = (t) => {
      for (const [a, b, kind] of spans) {
        if (t < a || t > b) continue;
        const u = (t - a) / (b - a);
        if (kind === "main") {
          const low = upper((a + b) / 2) + BB.cableLowAboveRoad;
          return saddle - (saddle - low) * (1 - (2 * u - 1) ** 2);
        }
        const ya = a === tShore || a === tCA ? anchorY(a) : saddle, yb = b === tPortal || b === tCA ? anchorY(b) : saddle;
        return ya + (yb - ya) * u - 8 * u * (1 - u);
      }
      return anchorY(t);
    };
    for (const s of [legs[0] * 0.92, legs[1] * 0.92]) {
      const pts = [];
      for (const [a, b] of spans) {
        for (let k = pts.length ? 1 : 0; k <= 16; k++) {
          const t = a + ((b - a) * k) / 16;
          pts.push(F.at(t, s, cableY(t)));
        }
      }
      cable(P, mats.grey, pts, BB.cable / 2);
    }
    suspenders(D, F, tShore, tPortal, cableY, upper, [legs[0] * 0.92, legs[1] * 0.92], mats.grey);
    // Yerba Buena Island tunnel portal (the deck runs into the island here; 23 m wide x 18 m high bore)
    {
      const y = lower(tPortal) - BB.lowerOverBottom;
      const [x, , z] = F.at(tPortal + 2, 0, 0);
      P.box(mats.concrete, x, y, z, 4, 22, 30, -Math.atan2(F.uz, F.ux));
    }

    // east span: the single tower (OSM, 160 m) as four columns (ESTIMATE spacing), decks along the OSM deck ways east of
    // the island descending from the self-anchored span to Oakland (ESTIMATE heights), the cable loop over the tower
    if (east.length) {
      const tower = east[0].c;
      const ways = bb.decks.map((d) => flatPts(d.pts)).filter((pts) => pts.some(([x]) => x > tower[0] - 450));
      let xEnd = -Infinity;
      for (const pts of ways) for (const [x] of pts) xEnd = Math.max(xEnd, x);
      const eastY = (x) => {
        const u = Math.min(1, Math.max(0, (x - (tower[0] + 300)) / (xEnd - tower[0] - 300)));
        return W + BB.sasRoad + (BB.oaklandRoad - BB.sasRoad) * u;
      };
      for (const pts of ways) {
        for (let i = 0; i + 1 < pts.length; i++) {
          const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
          if (Math.max(ax, bx) < tower[0] - 450) continue;
          const ya = eastY(ax), yb = eastY(bx);
          P.beam(mats.white, [ax, ya - 2.5, az], [bx, yb - 2.5, bz], 5, BB.eastDeckWidth);
          P.beam(mats.road, [ax, ya, az], [bx, yb, bz], 0.4, BB.eastDeckWidth - 2);
          const L2 = Math.hypot(bx - ax, bz - az);
          for (let s = 0; s < L2; s += 160) {
            const x = ax + ((bx - ax) * s) / L2, z = az + ((bz - az) * s) / L2;
            if (Math.abs(x - tower[0]) < 300) continue;
            P.cyl(mats.concrete, x, W - 2, z, 4, 3.5, eastY(x) - 5 - (W - 2), 12);
          }
        }
      }
      for (const [dx, dz] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) P.beam(mats.white, [tower[0] + dx, W, tower[1] + dz], [tower[0] + dx * 0.6, W + 160, tower[1] + dz * 0.6], 5, 5);
      for (let y = W + 30; y < W + 150; y += 30) P.box(mats.white, tower[0], y, tower[1], 14, 2, 14);
      // the cable loop: from the island side over the tower top to the far end of the self-anchored span (ESTIMATE:
      // 300 m either side, anchored in the deck ends)
      const loop = [];
      for (let k = 0; k <= 24; k++) {
        const u = k / 24, x = tower[0] - 300 + 600 * u;
        const top = W + 160 - 4, end = W + BB.sasRoad + 2;
        loop.push([x, end + (top - end) * (1 - Math.abs(2 * u - 1)) ** 1.6, tower[1]]);
      }
      cable(P, mats.white, loop, 0.4);
    }
    const mid = F.at((tShore + tPortal) / 2, 0, 0);
    stats = { name: "bay-bridge", tShore: Math.round(tShore), tPortal: Math.round(tPortal), ...finish(P, D, "bridge:bay", { x: mid[0], z: mid[2], r: (tPortal - tShore) / 2 + 1500 }) };
  }

  scene.add(group);
  const c = new THREE.Vector3();
  return {
    group,
    stats,
    update(camera) {
      const glow = cityUniforms.uInteriorGlow.value;
      mats.lamp.color.setHex(0xffd9a0).multiplyScalar(0.25 + Math.max(0, glow - 0.5) * 2.5);
      camera.getWorldPosition(c);
      for (const { dg, centre } of detail) dg.visible = Math.hypot(c.x - centre.x, c.z - centre.z) - centre.r < FAR_DETAIL;
    },
  };
}
