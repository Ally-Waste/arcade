// The closed course as the player sees it: water-filled barriers in white and Ally Green along every curb and across
// every side street, a fence on top of them hung with Ally banners, chevron boards where a barricade stands straight
// ahead of a turn, the start gantry with its five start lights, a numbered checkpoint arch at each bulk stop and the
// finish arch over the station's driveway. Barriers, fences and banners are instanced, a draw each.
//
// course from course.js; heightAt(x, z). update(run, time) lights the start lights through the countdown and the
// next checkpoint's arch.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { COLOURS, lockupTexture } from "./truck-model.js";

const UNIT = 2; // m: one water-filled barrier
const BARRIER_H = 1.0;
const FENCE_H = 1.05; // m of fence above a barrier
const WHITE = "#e9ebe6";
const GREEN = COLOURS.box;
const STEEL = "#3d4442";

// A water-filled barrier's section, x across and y up: a wide foot, a sloped face and a narrow top.
function barrierGeometry() {
  const s = new THREE.Shape();
  const pts = [[-0.3, 0], [0.3, 0], [0.3, 0.1], [0.2, 0.34], [0.12, 0.92], [0.08, BARRIER_H], [-0.08, BARRIER_H], [-0.12, 0.92], [-0.2, 0.34], [-0.3, 0.1]];
  s.moveTo(...pts[0]);
  for (const p of pts.slice(1)) s.lineTo(...p);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: UNIT - 0.06, bevelEnabled: false });
  g.translate(0, 0, -(UNIT - 0.06) / 2);
  return g;
}

const painted = (g, colour) => {
  const geo = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(colour);
  const col = new Float32Array(geo.attributes.position.count * 3);
  for (let k = 0; k < col.length; k += 3) c.toArray(col, k);
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.deleteAttribute("uv");
  return geo;
};
const box = (w, h, d, x, y, z, colour) => painted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), colour);

// The fence on a barrier: two posts, a top rail and a kick rail, unit-long, standing on its top.
const fenceGeometry = () =>
  mergeGeometries([
    box(0.05, FENCE_H, 0.05, 0, BARRIER_H + FENCE_H / 2, -UNIT / 2 + 0.04, STEEL),
    box(0.05, FENCE_H, 0.05, 0, BARRIER_H + FENCE_H / 2, UNIT / 2 - 0.04, STEEL),
    box(0.04, 0.04, UNIT, 0, BARRIER_H + FENCE_H, 0, STEEL),
  ]);

// Text on a charcoal panel edged in the HUD's yellow-green, in the house pixel face once it has loaded.
function textTexture(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const paint = () => {
    ctx.fillStyle = "#2b2f2c";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = COLOURS.accent;
    const band = Math.round(height * 0.06);
    ctx.fillRect(0, 0, width, band);
    ctx.fillRect(0, height - band, width, band);
    draw(ctx);
    texture.needsUpdate = true;
  };
  paint();
  document.fonts?.load(`${height}px "Geist Pixel"`).then(paint, () => {});
  return texture;
}
const pixelText = (ctx, text, x, y, size, colour = "#fff") => {
  ctx.font = `${size}px "Geist Pixel", monospace`;
  ctx.fillStyle = colour;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
};

// Chevrons pointing right across a charcoal board; mirrored for a left turn.
function chevronTexture(dir) {
  return textTexture(512, 160, (ctx) => {
    ctx.fillStyle = COLOURS.accent;
    for (let k = 0; k < 4; k++) {
      const x = 70 + k * 120;
      ctx.beginPath();
      const p = dir > 0 ? [[x, 30], [x + 50, 80], [x, 130], [x + 30, 130], [x + 80, 80], [x + 30, 30]] : [[x + 80, 30], [x + 30, 80], [x + 80, 130], [x + 50, 130], [x, 80], [x + 50, 30]];
      ctx.moveTo(...p[0]);
      for (const q of p.slice(1)) ctx.lineTo(...q);
      ctx.closePath();
      ctx.fill();
    }
  });
}

// Units along every barrier line: position, yaw, pitch to the ground, and which line they belong to. Barricades are
// laid first, and a unit that would stand on one already laid is left out, so lines that meet do not overlap.
function layUnits(course, heightAt) {
  const units = [];
  const taken = new Map();
  const cell = (x, z) => Math.round(x) * 100000 + Math.round(z);
  const free = (x, z) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const u of taken.get(cell(x + i, z + j)) ?? []) if (Math.hypot(u.x - x, u.z - z) < UNIT * 0.7) return false;
    return true;
  };
  const lines = [...course.barriers.filter((b) => b.kind === "barricade"), ...course.barriers.filter((b) => b.kind === "curb")];
  for (const b of lines) {
    // Evenly along the whole line, a unit to every UNIT metres or so, each along the piece it stands on.
    const p = b.pts;
    const cum = [0];
    for (let k = 2; k < p.length; k += 2) cum.push(cum.at(-1) + Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]));
    const total = cum.at(-1);
    if (total < 0.3) continue;
    const n = Math.max(1, Math.round(total / UNIT));
    let k = 1;
    for (let i = 0; i < n; i++) {
      const s = ((i + 0.5) * total) / n;
      while (k < cum.length - 1 && cum[k] < s) k++;
      const len = cum[k] - cum[k - 1] || 1e-6;
      const ax = p[2 * k - 2], az = p[2 * k - 1];
      const ux = (p[2 * k] - ax) / len, uz = (p[2 * k + 1] - az) / len;
      const x = ax + ux * (s - cum[k - 1]), z = az + uz * (s - cum[k - 1]);
      if (!free(x, z)) continue;
      const h0 = heightAt(x - ux * UNIT * 0.5, z - uz * UNIT * 0.5), h1 = heightAt(x + ux * UNIT * 0.5, z + uz * UNIT * 0.5);
      const u = { x, z, y: Math.min(h0, h1) + Math.abs(h1 - h0) / 2, yaw: Math.atan2(ux, uz), pitch: -Math.atan2(h1 - h0, UNIT), barrier: b };
      units.push(u);
      const c = cell(x, z);
      taken.set(c, [...(taken.get(c) ?? []), u]);
    }
  }
  return units;
}

function instanced(geometry, material, items, place, { shadow = false } = {}) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, items.length));
  mesh.count = items.length;
  const m = new THREE.Matrix4();
  items.forEach((it, i) => mesh.setMatrixAt(i, place(it, m)));
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

export function createCourseView(scene, course, heightAt) {
  const group = new THREE.Group();
  scene.add(group);
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const pose = (u, m, lift = 0, scale = one) => m.compose(v.set(u.x, u.y + lift, u.z), q.setFromEuler(e.set(u.pitch, u.yaw, 0, "YXZ")), scale);

  const units = layUnits(course, heightAt);
  const barriers = instanced(barrierGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.55 }), units, (u, m) => pose(u, m), { shadow: true });
  const colour = new THREE.Color();
  units.forEach((u, i) => barriers.setColorAt(i, colour.set(i % 2 ? WHITE : GREEN)));
  group.add(barriers);

  // Fences on every barrier; on curb lines every third panel is the Ally lockup and the rest an Ally Green scrim,
  // and across side streets every panel faces the course with the lockup or, straight ahead of a turn, chevrons.
  const fenced = units;
  group.add(instanced(fenceGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.4 }), fenced, (u, m) => pose(u, m)));
  const panel = new THREE.PlaneGeometry(UNIT - 0.1, FENCE_H - 0.12).translate(0, BARRIER_H + FENCE_H / 2, 0).rotateY(Math.PI / 2);
  const facing = (u) => {
    // Turn each panel's face toward the course: the side of its line the course lies on.
    const b = u.barrier;
    if (b.kind === "barricade") return b.facing;
    const to = course.toward(u.x, u.z);
    return to.x * Math.cos(u.yaw) - to.z * Math.sin(u.yaw) > 0 ? u.yaw + Math.PI / 2 : u.yaw - Math.PI / 2;
  };
  const panelPose = (u, m) => m.compose(v.set(u.x, u.y, u.z), q.setFromEuler(e.set(0, facing(u) - Math.PI / 2, 0, "YXZ")), one);
  const kinds = { lockup: [], scrim: [], right: [], left: [] };
  units.forEach((u, i) => {
    const b = u.barrier;
    if (b.chevron) kinds[b.chevron > 0 ? "right" : "left"].push(u);
    else if (b.kind === "barricade" || i % 3 === 0) kinds.lockup.push(u);
    else kinds.scrim.push(u);
  });
  const bannerMat = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.8, ...extra });
  group.add(instanced(panel, bannerMat(lockupTexture(1024, 512, 30)), kinds.lockup, panelPose));
  group.add(instanced(panel, new THREE.MeshStandardMaterial({ color: GREEN, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.88 }), kinds.scrim, panelPose));
  for (const dir of ["right", "left"]) if (kinds[dir].length) group.add(instanced(panel, bannerMat(chevronTexture(dir === "right" ? 1 : -1), { emissive: "#ffffff", emissiveIntensity: 0.12 }), kinds[dir], panelPose));
  // The printed panels' backs, plain, so no banner reads backwards from the far side of its fence.
  const back = panel.clone().rotateY(Math.PI);
  group.add(instanced(back, new THREE.MeshStandardMaterial({ color: "#2b2f2c", roughness: 0.9 }), [...kinds.lockup, ...kinds.right, ...kinds.left], panelPose));

  // The gantry and the arches: two towers at the curbs and a beam across with a panel facing the way in.
  const arches = [];
  const towerMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3 });
  function arch({ x, z, heading, left, right, height, panel: map, panelWidth, panelHeight }) {
    const ux = Math.sin(heading), uz = Math.cos(heading);
    // Right of travel is (-uz, ux).
    const pl = { x: x + uz * left, z: z - ux * left }, pr = { x: x - uz * right, z: z + ux * right };
    const base = Math.min(heightAt(pl.x, pl.z), heightAt(pr.x, pr.z));
    const top = Math.max(heightAt(pl.x, pl.z), heightAt(pr.x, pr.z)) + height;
    const span = left + right;
    const g = new THREE.Group();
    g.position.set(x, base, z);
    g.rotation.y = heading;
    const parts = [];
    for (const [side, p] of [[1, pl], [-1, pr]]) {
      const h = top - heightAt(p.x, p.z);
      const off = side > 0 ? left : -right;
      const yb = heightAt(p.x, p.z) - base;
      parts.push(box(0.55, h + 0.6, 0.55, off, yb + (h + 0.6) / 2, 0, GREEN), box(0.9, 0.25, 0.9, off, yb + 0.12, 0, STEEL));
      // A truss's diagonals, as thin bars up the tower's face.
      for (let y = 0.6; y < h - 0.4; y += 1.1) parts.push(box(0.6, 0.06, 0.06, off, yb + y, 0.3, STEEL), box(0.6, 0.06, 0.06, off, yb + y, -0.3, STEEL));
    }
    parts.push(box(span + 0.55, 0.7, 0.7, (left - right) / 2, top - base + 0.25, 0, GREEN), box(span + 0.55, 0.12, 0.74, (left - right) / 2, top - base - 0.12, 0, STEEL));
    const frame = new THREE.Mesh(mergeGeometries(parts), towerMat);
    frame.castShadow = true;
    frame.receiveShadow = true;
    g.add(frame);
    const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.6, emissive: "#ffffff", emissiveMap: map, emissiveIntensity: 0.18 });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(panelWidth, panelHeight), mat);
    sign.position.set((left - right) / 2, top - base - 0.35 - panelHeight / 2, -0.38);
    sign.rotation.y = Math.PI;
    const back = sign.clone();
    back.position.z = 0.38;
    back.rotation.y = 0;
    g.add(sign, back);
    group.add(g);
    return { group: g, mat, top: top - base, mid: (left - right) / 2 };
  }

  const [start, ...rest] = course.gates;
  const startArch = arch({
    ...start,
    height: 7,
    panelWidth: 7,
    panelHeight: 1.7,
    panel: textTexture(1024, 248, (ctx) => pixelText(ctx, "START", 512, 128, 150)),
  });
  // Five start lights under the beam, lit red one by one through the countdown and all green at GO.
  const lightMat = Array.from({ length: 5 }, () => new THREE.MeshStandardMaterial({ color: "#1b1d1c", emissive: "#000000", roughness: 0.3 }));
  const pod = new THREE.SphereGeometry(0.26, 14, 10);
  lightMat.forEach((m, i) => {
    const lamp = new THREE.Mesh(pod, m);
    // Left to right as the driver sees them: the arch's local +x is the driver's left.
    lamp.position.set(startArch.mid + (2 - i) * 0.75, startArch.top - 2.55, -0.25);
    startArch.group.add(lamp);
  });
  const checkpoints = rest
    .filter((g) => g.kind === "checkpoint")
    .map((g) => {
      // From the street's centre: `near` metres to the stop's curb, `far` to the curb across.
      const outRight = g.out.x * -Math.cos(g.heading) + g.out.z * Math.sin(g.heading) > 0;
      const [left, right] = outRight ? [g.far + 0.9, g.near + 0.9] : [g.near + 0.9, g.far + 0.9];
      return arch({
        x: g.x,
        z: g.z,
        heading: g.heading,
        left,
        right,
        height: 5.8,
        panelWidth: 2.6,
        panelHeight: 1.7,
        panel: textTexture(400, 262, (ctx) => pixelText(ctx, String(g.n), 200, 136, 190)),
      });
    });
  const fin = rest.find((g) => g.kind === "finish");
  const finish = textTexture(1024, 248, (ctx) => {
    const sq = 31;
    for (let i = 0; i < 1024 / sq; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2 === 0) for (const y of [16, 248 - 16 - 2 * sq]) ctx.fillRect(i * sq, y + j * sq, sq, sq);
    pixelText(ctx, "FINISH", 512, 124, 110);
  });
  arch({ x: fin.x, z: fin.z, heading: fin.heading, left: fin.span / 2, right: fin.span / 2, height: 6.4, panelWidth: 8, panelHeight: 1.9, panel: finish });

  const RED = new THREE.Color("#e3120b"), GO = new THREE.Color("#3ee82a"), OFF = new THREE.Color("#000000");
  return {
    units: units.length,
    update(run, time) {
      const lit = run.phase === "countdown" ? Math.floor(((run.rules.countdown - run.countdown) / run.rules.countdown) * 6) : 0;
      const green = run.phase === "driving" && run.time < 2.5;
      lightMat.forEach((m, i) => {
        m.emissive.copy(green ? GO : i < lit ? RED : OFF);
        m.emissiveIntensity = green || i < lit ? 1.4 : 0;
      });
      checkpoints.forEach((c, i) => {
        const next = run.phase !== "title" && i === run.next;
        c.mat.emissiveIntensity = next ? 0.45 + 0.25 * Math.sin(time * 5) : 0.12;
      });
    },
  };
}
