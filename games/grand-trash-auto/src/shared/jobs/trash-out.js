// Trash out: a resident has been vacated and left the unit full of
// everything: mattresses against the wall, a couch, dressers, a table and
// chairs, the kitchen in boxes, heaps of clothes and bags, toys and storage
// bins, a vacuum, litter all over a stained floor. That is what the crews'
// trash-out reports describe ("6 mattresses, 2 couches, full kitchen, lots of
// clothes, toys, plastic storage, 4 rolling cans of trash"). The loader
// rubs a finger over each thing to clear it, like a healing brush taking out
// a blemish, and it is whisked out of the door. Bigger things take more
// rubbing.

import * as THREE from "three";
import { JOBS } from "../../game/content.js";
import { prop } from "../props.js";
import { buildTrashBag } from "../trash-bag.js";
import { BASE } from "../base.js";

const ROOM_W = 8.4; // wall to wall
const ROOM_D = 5.6; // back wall to the open front
const WALL_H = 2.7;
const DOOR = new THREE.Vector3(-ROOM_W / 2 + 0.05, 0.9, 0.9); // the unit's door, in the left wall

// What can be left in a unit. against: stands at the back wall. size: its
// longest side in metres. build: made in code where there is no model.
const BACK = [
  { id: "Sofa_01", size: 2.0, name: "couch" },
  { id: "sofa_02", size: 1.6, name: "loveseat" },
  { id: "vintage_wooden_drawer_01", size: 1.15, name: "dresser" },
  { id: "wooden_bookshelf_worn", size: 1.7, name: "bookshelf" },
  { id: "painted_wooden_cabinet", size: 1.75, name: "armoire" },
  { id: "painted_wooden_cabinet_02", size: 1.6, name: "entertainment center" },
  { id: "electric_stove", size: 0.95, name: "stove" },
  { build: "fridge", name: "fridge" },
  { build: "mattress", name: "mattress" },
  { build: "boxspring", name: "box spring" },
  { build: "washer", name: "washer" },
];
const FRONT = [
  { id: "ArmChair_01", size: 0.95, name: "armchair" },
  { id: "modern_arm_chair_01", size: 0.9, name: "office chair" },
  { id: "Television_01", size: 0.8, name: "TV" },
  { id: "vintage_microwave", size: 0.5, name: "microwave" },
  { build: "bags", name: "bags" },
  { build: "clothes", name: "clothes" },
  { id: "cardboard_box_01", size: 0.6, name: "boxes", count: 4 },
  { build: "kitchen", name: "kitchen boxes" },
  { build: "bins", name: "storage bins" },
  { build: "toys", name: "toys" },
  { build: "vacuum", name: "vacuum" },
  { build: "chairs", name: "chairs" },
  { id: "side_table_01", size: 0.6, name: "end table" },
  { id: "ClassicNightstand_01", size: 0.6, name: "nightstand" },
  { id: "WoodenTable_01", size: 1.3, name: "dining table" },
  { build: "lamp", name: "lamp" },
  { build: "rug", name: "rolled rug" },
];
const BACK_X = [-2.95, -1.0, 1.0, 2.95];
const FRONT_AT = [[-3.05, 0.0], [-2.0, 1.55], [-0.95, 0.05], [0.1, 1.6], [1.1, 0.0], [2.1, 1.55], [3.15, 0.15], [-3.3, 1.9]];
// What every trash out has: a mattress against the wall, bags, clothes and
// boxes on the floor. The rest is the luck of the unit.
const ALWAYS_BACK = ["mattress"];
const ALWAYS_FRONT = ["bags", "clothes", "boxes"];

function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (list, r) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const smooth = (x) => x * x * (3 - 2 * x);
const clamp01 = (x) => Math.min(1, Math.max(0, x));

function canvasTexture(w, h, draw, rx = 1, ry = 1) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  return t;
}

export class TrashOut {
  build(cut, seed) {
    this.cut = cut;
    const S = (this.scene = cut.scene);
    S.background = new THREE.Color(0x15171a);
    const r = rng(seed);
    this.buildRoom(S, r);
    // The things to clear: four against the back wall, the rest all over the
    // floor.
    const n = JOBS.trashout.n;
    const deal = (list, must, k) => shuffle([...list.filter((p) => must.includes(p.name)), ...shuffle(list.filter((p) => !must.includes(p.name)), r).slice(0, k - must.length)], r);
    const picks = [...deal(BACK, ALWAYS_BACK, 4).map((p, i) => ({ ...p, x: BACK_X[i], back: true })), ...deal(FRONT, ALWAYS_FRONT, n - 4).map((p, i) => ({ ...p, x: FRONT_AT[i][0], z: FRONT_AT[i][1] }))];
    this.items = picks.map((p, i) => {
      const g = new THREE.Group();
      const yaw = p.back ? (r() - 0.5) * 0.1 : (r() - 0.5) * 1.2;
      g.rotation.y = yaw;
      S.add(g);
      const item = { i, g, name: p.name, rub: 0, need: 1, gone: null, box: new THREE.Box3(), mats: [], ready: false, p };
      const place = (obj) => {
        g.add(obj);
        g.updateMatrixWorld(true);
        const b = new THREE.Box3().setFromObject(obj);
        const d = b.max.z - b.min.z;
        // Against the back wall, or where it was left on the floor.
        g.position.set(p.x, 0, p.back ? -ROOM_D / 2 + 0.12 + d / 2 : p.z);
        g.updateMatrixWorld(true);
        g.traverse((o) => o.isMesh && item.mats.push(o.material));
        item.box.setFromObject(g);
        item.base = g.position.clone();
        item.ready = true;
        // A soft shadow under it.
        const s = item.box.getSize(new THREE.Vector3());
        const blob = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }));
        blob.rotation.x = -Math.PI / 2;
        blob.scale.set(s.x * 1.1, s.z * 1.1, 1);
        blob.position.set(item.box.getCenter(new THREE.Vector3()).x, 0.012, item.box.getCenter(new THREE.Vector3()).z);
        S.add(blob);
        item.blob = blob;
        item.blobOff = new THREE.Vector3(blob.position.x - g.position.x, 0, blob.position.z - g.position.z);
      };
      if (p.build) place(this.made(p.build, rng(seed + i * 101)));
      else if (p.count) {
        const heap = new THREE.Group();
        const turn = r(); // drawn now, so both screens draw the same dice
        Promise.all(Array.from({ length: p.count }, () => prop(p.id, p.size))).then((ones) => {
          ones.forEach((one, k) => {
            const a = k * 2.3 + turn;
            one.position.set(Math.cos(a) * p.size * 0.38, k >= 2 ? p.size * 0.45 : 0, Math.sin(a) * p.size * 0.32);
            one.rotation.y = a * 1.7;
            heap.add(one);
          });
          if (cut.game === this) place(heap);
        });
      } else prop(p.id, p.size).then((one) => cut.game === this && place(one));
      return item;
    });
    this.litter(S, r, picks);
    // Where the loader is working, on the big screen: a glowing brush.
    this.brush = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.42, 40), new THREE.MeshBasicMaterial({ color: 0xd7ff3a, transparent: true, opacity: 0.9, depthTest: false }));
    ring.rotation.x = -Math.PI / 2;
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.3, 32), new THREE.MeshBasicMaterial({ color: 0xd7ff3a, transparent: true, opacity: 0.25, depthTest: false }));
    dot.rotation.x = -Math.PI / 2;
    this.brush.add(ring, dot);
    this.brush.renderOrder = 5;
    this.brush.position.y = 0.05;
    this.brush.visible = false;
    S.add(this.brush);
    this.sparks = [];
    this.buildHint(S);
    this.ray = new THREE.Raycaster();
    this.floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  }

  // The unit: wood floor, painted walls with baseboards, a window with
  // daylight in the back wall and the open door the things go out of.
  buildRoom(S, r) {
    const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });
    const box = (w, h, d, m, x, y, z) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      S.add(b);
      return b;
    };
    S.add(new THREE.HemisphereLight(0xfff4e0, 0x4a3c30, 0.7));
    const sun = new THREE.DirectionalLight(0xfff0d8, 1.4);
    sun.position.set(-3, 7, 4);
    S.add(sun);
    const planks = canvasTexture(512, 512, (g, W, H) => {
      const rows = 8;
      for (let y = 0; y < rows; y++) {
        let x = -r() * 200;
        while (x < W) {
          const len = 140 + r() * 180;
          const tone = 150 + r() * 40;
          g.fillStyle = `rgb(${tone},${tone * 0.72},${tone * 0.48})`;
          g.fillRect(x, (y * H) / rows, len, H / rows);
          for (let k = 0; k < 8; k++) {
            g.strokeStyle = `rgba(80,50,25,${0.08 + r() * 0.12})`;
            g.beginPath();
            const yy = (y * H) / rows + r() * (H / rows);
            g.moveTo(x, yy);
            g.lineTo(x + len, yy + (r() - 0.5) * 4);
            g.stroke();
          }
          g.fillStyle = "rgba(40,25,12,0.6)";
          g.fillRect(x, (y * H) / rows, 2, H / rows);
          x += len;
        }
        g.fillStyle = "rgba(40,25,12,0.5)";
        g.fillRect(0, (y * H) / rows, W, 2);
      }
    }, 3, 2);
    box(ROOM_W, 0.04, ROOM_D + 1, mat(0xffffff, { map: planks, roughness: 0.55 }), 0, -0.02, 0.5);
    const wallMat = mat(0xece3d2, { roughness: 0.92 });
    const plaster = new THREE.TextureLoader();
    for (const [slot, file, srgb] of [["map", "Color", true], ["normalMap", "NormalGL", false]]) {
      plaster.load(`${BASE}assets/tex/Plaster001_${file}.jpg`, (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(3, 1);
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        wallMat[slot] = t;
        wallMat.needsUpdate = true;
      });
    }
    const white = mat(0xf6f3ec, { roughness: 0.5 });
    box(ROOM_W + 0.3, WALL_H, 0.15, wallMat, 0, WALL_H / 2, -ROOM_D / 2 - 0.075);
    // The right wall is left out when the camera looks in from that side
    // (a tall phone screen), like a dolls' house.
    this.nearWall = [];
    for (const sx of [-1, 1]) {
      const w = [box(0.15, WALL_H, ROOM_D + 1, wallMat, sx * (ROOM_W / 2 + 0.075), WALL_H / 2, 0.5), box(0.04, 0.12, ROOM_D + 1, white, sx * (ROOM_W / 2 - 0.02), 0.06, 0.5)];
      if (sx > 0) this.nearWall.push(...w);
    }
    box(ROOM_W, 0.12, 0.04, white, 0, 0.06, -ROOM_D / 2 + 0.02);
    // The window: daylight behind, a white frame and a sill.
    box(1.8, 1.3, 0.02, mat(0xffffff, { emissive: 0xdfeeff, emissiveIntensity: 1.3 }), -1.9, 1.55, -ROOM_D / 2 + 0.005);
    for (const [w, h, x, y] of [[1.96, 0.08, -1.9, 2.24], [1.96, 0.08, -1.9, 0.86], [0.08, 1.38, -2.86, 1.55], [0.08, 1.38, -0.94, 1.55], [0.05, 1.3, -1.9, 1.55]]) box(w, h, 0.06, white, x, y, -ROOM_D / 2 + 0.03);
    box(2.1, 0.05, 0.16, white, -1.9, 0.82, -ROOM_D / 2 + 0.08);
    // The open door in the left wall, a lit hallway beyond it.
    box(0.05, 2.15, 1.05, mat(0xfff3d6, { emissive: 0xffe2b0, emissiveIntensity: 1.0 }), -ROOM_W / 2 - 0.01, 1.08, DOOR.z);
    for (const [h, w, y, z] of [[2.25, 0.08, 1.12, DOOR.z - 0.56], [2.25, 0.08, 1.12, DOOR.z + 0.56], [0.08, 1.2, 2.2, DOOR.z]]) box(0.1, h, w, white, -ROOM_W / 2 + 0.02, y, z);
    const leaf = box(0.05, 2.1, 1.0, mat(0x7a5034, { roughness: 0.55 }), -ROOM_W / 2 + 0.5, 1.05, DOOR.z - 0.98);
    leaf.rotation.y = 1.2;
    // A ceiling light's warm pool on the floor, and an outlet or two.
    const pool = new THREE.Mesh(new THREE.CircleGeometry(2.6, 40), new THREE.MeshBasicMaterial({ color: 0xffe9c0, transparent: true, opacity: 0.08, depthWrite: false }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, 0.011, 0.2);
    S.add(pool);
    const lamp = new THREE.PointLight(0xffe0b0, 9, 9, 1.6);
    lamp.position.set(0, WALL_H - 0.1, 0.2);
    S.add(lamp);
    for (const x of [-3.4, 0.4, 3.0]) box(0.08, 0.12, 0.02, white, x, 0.3, -ROOM_D / 2 + 0.01);
    // Left in a bad way: stains and scuffs ground into the floor, marks and
    // a hole in the walls, the blinds hanging crooked.
    const grime = canvasTexture(1024, 768, (g, W, H) => {
      for (let i = 0; i < 16; i++) {
        const x = r() * W;
        const y = r() * H;
        const rad = 20 + r() * 70;
        const grd = g.createRadialGradient(x, y, 0, x, y, rad);
        const tone = r() < 0.5 ? "60,40,20" : "30,30,30";
        grd.addColorStop(0, `rgba(${tone},${0.35 + r() * 0.3})`);
        grd.addColorStop(0.7, `rgba(${tone},${0.15 + r() * 0.1})`);
        grd.addColorStop(1, `rgba(${tone},0)`);
        g.fillStyle = grd;
        g.beginPath();
        g.ellipse(x, y, rad, rad * (0.5 + r() * 0.6), r() * 3, 0, Math.PI * 2);
        g.fill();
      }
      // Scuffs and drag marks.
      for (let i = 0; i < 60; i++) {
        g.strokeStyle = `rgba(20,15,10,${0.08 + r() * 0.15})`;
        g.lineWidth = 1 + r() * 4;
        const x = r() * W;
        const y = r() * H;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (r() - 0.5) * 140, y + (r() - 0.5) * 30);
        g.stroke();
      }
      // Grime in the corners, along the walls.
      const edge = g.createLinearGradient(0, 0, 0, H * 0.25);
      edge.addColorStop(0, "rgba(40,30,20,0.45)");
      edge.addColorStop(1, "rgba(40,30,20,0)");
      g.fillStyle = edge;
      g.fillRect(0, 0, W, H * 0.25);
    });
    grime.wrapS = grime.wrapT = THREE.ClampToEdgeWrapping;
    const dirt = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_W, ROOM_D + 0.4), new THREE.MeshBasicMaterial({ map: grime, transparent: true, depthWrite: false }));
    dirt.rotation.x = -Math.PI / 2;
    dirt.position.set(0, 0.006, 0.2);
    S.add(dirt);
    const marks = canvasTexture(1024, 320, (g, W, H) => {
      for (let i = 0; i < 26; i++) {
        g.strokeStyle = `rgba(50,40,30,${0.1 + r() * 0.2})`;
        g.lineWidth = 2 + r() * 5;
        const x = r() * W;
        const y = H * 0.5 + r() * H * 0.5;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (r() - 0.5) * 80, y + (r() - 0.5) * 40);
        g.stroke();
      }
      // A fist-sized hole in the drywall, and a water stain.
      const hx = W * 0.72;
      const hy = H * 0.45;
      g.fillStyle = "rgba(30,25,20,0.9)";
      g.beginPath();
      for (let a = 0; a < Math.PI * 2; a += 0.4) g.lineTo(hx + Math.cos(a) * (14 + r() * 8), hy + Math.sin(a) * (12 + r() * 8));
      g.fill();
      const ws = g.createRadialGradient(W * 0.2, 20, 0, W * 0.2, 20, 120);
      ws.addColorStop(0, "rgba(140,110,60,0.35)");
      ws.addColorStop(1, "rgba(140,110,60,0)");
      g.fillStyle = ws;
      g.fillRect(0, 0, W, H);
    });
    marks.wrapS = marks.wrapT = THREE.ClampToEdgeWrapping;
    const wallDirt = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_W, WALL_H), new THREE.MeshBasicMaterial({ map: marks, transparent: true, depthWrite: false }));
    wallDirt.position.set(0, WALL_H / 2, -ROOM_D / 2 + 0.003);
    S.add(wallDirt);
    // Blinds hanging off one bracket.
    const blinds = box(1.8, 0.9, 0.02, mat(0xe9e4d8, { roughness: 0.7 }), -1.75, 1.75, -ROOM_D / 2 + 0.06);
    blinds.rotation.z = 0.22;
  }

  // Things there's no scanned model for, made in code.
  made(kind, r = Math.random) {
    const g = new THREE.Group();
    const m = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
    const add = (geo, mat, x, y, z) => {
      const o = new THREE.Mesh(geo, mat);
      o.position.set(x, y, z);
      g.add(o);
      return o;
    };
    if (kind === "fridge") {
      const steel = m(0xd9dcdf, { metalness: 0.55, roughness: 0.3 });
      add(new THREE.BoxGeometry(0.85, 1.75, 0.75), steel, 0, 0.875, 0);
      add(new THREE.BoxGeometry(0.86, 0.02, 0.76), m(0x9aa0a6), 0, 1.15, 0.001);
      for (const y of [0.6, 1.45]) add(new THREE.BoxGeometry(0.04, 0.4, 0.05), m(0x8a8f94, { metalness: 0.7 }), -0.33, y, 0.4);
    } else if (kind === "washer") {
      add(new THREE.BoxGeometry(0.7, 0.9, 0.68), m(0xf2f2f0, { roughness: 0.35 }), 0, 0.45, 0);
      const door = add(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 32), m(0x7f9bb0, { metalness: 0.3, roughness: 0.15 }), 0, 0.45, 0.35);
      door.rotation.x = Math.PI / 2;
      add(new THREE.BoxGeometry(0.7, 0.12, 0.05), m(0xcfd3d6), 0, 0.84, 0.33);
    } else if (kind === "mattress") {
      // Stood on its side against the wall.
      const quilt = canvasTexture(128, 256, (c, W, H) => {
        c.fillStyle = "#f1eee6";
        c.fillRect(0, 0, W, H);
        c.strokeStyle = "rgba(120,110,95,0.35)";
        c.lineWidth = 2;
        for (let i = -H; i < H * 2; i += 26) {
          c.beginPath();
          c.moveTo(0, i);
          c.lineTo(W, i + W);
          c.moveTo(W, i);
          c.lineTo(0, i + W);
          c.stroke();
        }
      });
      const mat = add(new THREE.BoxGeometry(1.4, 1.95, 0.24), m(0xffffff, { map: quilt, roughness: 0.95 }), 0, 0.98, 0);
      mat.rotation.x = -0.12;
    } else if (kind === "lamp") {
      add(new THREE.CylinderGeometry(0.14, 0.16, 0.04, 20), m(0x2c2c2c), 0, 0.02, 0);
      add(new THREE.CylinderGeometry(0.015, 0.015, 1.3, 8), m(0x2c2c2c, { metalness: 0.6 }), 0, 0.67, 0);
      add(new THREE.CylinderGeometry(0.16, 0.24, 0.3, 24, 1, true), m(0xf3e6c8, { side: THREE.DoubleSide, emissive: 0x5a4a2a }), 0, 1.4, 0);
    } else if (kind === "rug") {
      const rug = add(new THREE.CylinderGeometry(0.16, 0.16, 1.5, 20), m(0x8a3b2f, { roughness: 0.95 }), 0, 0.16, 0);
      rug.rotation.z = Math.PI / 2;
      for (const x of [-0.76, 0.76]) {
        const end = add(new THREE.CircleGeometry(0.16, 20), m(0xc9a46a, { roughness: 1 }), x, 0.16, 0);
        end.rotation.y = Math.sign(x) * Math.PI / 2;
      }
    } else if (kind === "boxspring") {
      // Leaning on the wall: fabric over a frame, a little scuffed.
      const b = add(new THREE.BoxGeometry(1.35, 1.9, 0.2), m(0xd9d2c3, { roughness: 0.95 }), 0, 0.94, 0);
      b.rotation.x = -0.18;
      const edge = add(new THREE.BoxGeometry(1.37, 0.06, 0.22), m(0x6b5a45, { roughness: 0.9 }), 0, 0.04, 0.17);
      edge.rotation.x = -0.18;
    } else if (kind === "bags") {
      // A heap of full black bags, some burst at the top.
      const k = 5 + Math.floor(r() * 3);
      for (let i = 0; i < k; i++) {
        const bag = buildTrashBag(r() < 0.25 ? 0xeeeeea : 0x18191b, Math.floor(r() * 6));
        const a = i * 2.1 + r();
        const ring = i < 4 ? 0.32 : 0.12;
        bag.position.set(Math.cos(a) * ring, i < 4 ? 0.27 : 0.62, Math.sin(a) * ring);
        bag.rotation.z = (r() - 0.5) * 0.5;
        bag.scale.setScalar(0.85 + r() * 0.3);
        g.add(bag);
      }
    } else if (kind === "clothes") {
      // A slumped pile of clothes and bedding: soft lumps in fabric colours.
      const fabric = [0x3b4a6b, 0x8a2f3a, 0xd8cdb8, 0x2f5a46, 0x6b6b6b, 0xc78a3b, 0x1f1f24, 0x9bb4cf];
      const lump = new THREE.SphereGeometry(1, 16, 12);
      const pos = lump.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const w = 1 + 0.18 * Math.sin(pos.getX(i) * 7) * Math.cos(pos.getZ(i) * 6);
        pos.setXYZ(i, pos.getX(i) * w, y * 0.45 * (y < 0 ? 0.4 : 1), pos.getZ(i) * w);
      }
      lump.computeVertexNormals();
      for (let i = 0; i < 11; i++) {
        const o = add(lump, m(fabric[Math.floor(r() * fabric.length)], { roughness: 0.97 }), (r() - 0.5) * 0.9, 0.05 + r() * (i > 6 ? 0.35 : 0.12), (r() - 0.5) * 0.7);
        o.scale.set(0.22 + r() * 0.25, 0.25 + r() * 0.2, 0.18 + r() * 0.22);
        o.rotation.y = r() * 6;
      }
      // A shoe or two, a hanger.
      for (let i = 0; i < 2; i++) add(new THREE.BoxGeometry(0.1, 0.08, 0.26), m(0x2a2522), (r() - 0.5) * 1.2, 0.04, 0.35 + r() * 0.2).rotation.y = r() * 3;
    } else if (kind === "kitchen") {
      // "Full kitchen": open boxes of pots, pans and dishes, a stack of plates.
      const card = m(0xb98a55, { roughness: 0.9 });
      for (const [x, z, h] of [[-0.25, 0, 0.42], [0.28, 0.1, 0.36]]) {
        add(new THREE.BoxGeometry(0.5, h, 0.42), card, x, h / 2, z);
        for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.02, 0.2, 0.42), card, x + sx * 0.3, h + 0.05, z).rotation.z = sx * 0.9;
      }
      const steel = m(0xb9bcc0, { metalness: 0.8, roughness: 0.3 });
      add(new THREE.CylinderGeometry(0.15, 0.13, 0.16, 20), steel, -0.25, 0.45, 0);
      add(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 20), m(0x222222, { metalness: 0.4, roughness: 0.4 }), 0.28, 0.4, 0.1);
      add(new THREE.BoxGeometry(0.04, 0.03, 0.3), m(0x222222), 0.28, 0.41, 0.35);
      for (let i = 0; i < 6; i++) add(new THREE.CylinderGeometry(0.13, 0.11, 0.018, 20), m(0xf4f1ea, { roughness: 0.2 }), 0.05, 0.01 + i * 0.02, 0.42);
    } else if (kind === "bins") {
      // Plastic storage totes, one on another, stuffed and lids askew.
      const tint = [0x6f8fb0, 0xd9d9d6, 0x47505c];
      for (let i = 0; i < 3; i++) {
        const t = tint[i % 3];
        const y = i < 2 ? 0 : 0.36;
        const x = i < 2 ? (i - 0.5) * 0.62 : 0.05;
        add(new THREE.BoxGeometry(0.58, 0.34, 0.42), m(t, { transparent: true, opacity: 0.78, roughness: 0.35 }), x, y + 0.17, 0);
        add(new THREE.BoxGeometry(0.48, 0.24, 0.32), m([0xc0392b, 0x2e86c1, 0xf1c40f, 0x7d5a3c][Math.floor(r() * 4)], { roughness: 0.9 }), x, y + 0.14, 0);
        const lid = add(new THREE.BoxGeometry(0.62, 0.035, 0.46), m(t, { roughness: 0.4 }), x, y + 0.36, 0);
        lid.rotation.set((r() - 0.5) * 0.3, (r() - 0.5) * 0.4, (r() - 0.5) * 0.2);
      }
    } else if (kind === "toys") {
      // Kids' things: a plastic ride-on, a ball, blocks, a toy bin.
      add(new THREE.SphereGeometry(0.16, 20, 14), m(0xe74c3c, { roughness: 0.4 }), 0.35, 0.16, 0.15);
      add(new THREE.BoxGeometry(0.45, 0.3, 0.3), m(0x27ae60, { roughness: 0.45 }), -0.2, 0.15, -0.05);
      for (let i = 0; i < 7; i++) add(new THREE.BoxGeometry(0.09, 0.09, 0.09), m([0xf1c40f, 0x3498db, 0xe67e22, 0x9b59b6][i % 4], { roughness: 0.5 }), (r() - 0.5) * 0.9, 0.045, 0.25 + (r() - 0.5) * 0.4).rotation.y = r() * 3;
      const car = add(new THREE.BoxGeometry(0.5, 0.2, 0.3), m(0xf39c12, { roughness: 0.4 }), 0.2, 0.22, -0.3);
      car.rotation.y = 0.4;
      for (const [dx, dz] of [[-0.18, -0.16], [0.18, -0.16], [-0.18, 0.16], [0.18, 0.16]]) {
        const w = add(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 14), m(0x222222), 0.2 + dx, 0.07, -0.3 + dz);
        w.rotation.x = Math.PI / 2;
      }
    } else if (kind === "vacuum") {
      add(new THREE.BoxGeometry(0.32, 0.1, 0.28), m(0x5c2d91, { roughness: 0.35 }), 0, 0.05, 0.05);
      add(new THREE.CylinderGeometry(0.1, 0.11, 0.6, 18), m(0x8e44ad, { roughness: 0.3 }), 0, 0.42, -0.05);
      add(new THREE.CylinderGeometry(0.018, 0.018, 0.55, 8), m(0x9aa0a6, { metalness: 0.7 }), 0, 0.98, -0.07);
      const cord = add(new THREE.TorusGeometry(0.12, 0.012, 6, 24), m(0x202020), 0.16, 0.5, -0.04);
      cord.rotation.y = Math.PI / 2;
    } else if (kind === "chairs") {
      // Dining chairs, one on its side.
      const wood = m(0x7a5132, { roughness: 0.6 });
      const chair = (x, z, tip) => {
        const c = new THREE.Group();
        c.position.set(x, 0, z);
        g.add(c);
        const put = (w, h, d, px, py, pz) => {
          const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wood);
          o.position.set(px, py, pz);
          c.add(o);
        };
        put(0.42, 0.05, 0.42, 0, 0.45, 0);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(0.04, 0.45, 0.04, sx * 0.18, 0.225, sz * 0.18);
        put(0.42, 0.45, 0.04, 0, 0.7, -0.19);
        if (tip) {
          c.rotation.z = Math.PI / 2;
          c.position.y = 0.22;
        }
        c.rotation.y = r() * 2;
      };
      chair(-0.3, 0, false);
      chair(0.35, 0.15, true);
    }
    return g;
  }

  // Litter all over the floor: crumpled paper, cans, bottles, mail, a pizza
  // box. Each bit belongs to the nearest thing to clear and goes with it.
  litter(S, r, picks) {
    const m = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
    const paper = new THREE.IcosahedronGeometry(0.06, 0);
    const can = new THREE.CylinderGeometry(0.033, 0.033, 0.12, 12);
    const bottle = new THREE.CylinderGeometry(0.035, 0.04, 0.24, 10);
    const sheet = new THREE.PlaneGeometry(0.21, 0.28);
    this.bits = [];
    for (let i = 0; i < 75; i++) {
      const x = (r() - 0.5) * (ROOM_W - 0.6);
      const z = -ROOM_D / 2 + 0.5 + r() * (ROOM_D + 0.2);
      const kind = r();
      let o;
      if (kind < 0.35) o = new THREE.Mesh(paper, m(r() < 0.7 ? 0xf2f0ea : 0xe8d9a8, { flatShading: true }));
      else if (kind < 0.55) {
        o = new THREE.Mesh(can, m([0xc0392b, 0x2471a3, 0xbdc3c7, 0x1e8449][Math.floor(r() * 4)], { metalness: 0.6, roughness: 0.35 }));
        o.rotation.z = Math.PI / 2;
      } else if (kind < 0.68) {
        o = new THREE.Mesh(bottle, m(0xcfe6ef, { transparent: true, opacity: 0.6, roughness: 0.1 }));
        o.rotation.z = Math.PI / 2;
      } else {
        o = new THREE.Mesh(sheet, m(r() < 0.5 ? 0xf7f5ef : 0xdbe4ee, { side: THREE.DoubleSide, roughness: 0.9 }));
        o.rotation.x = -Math.PI / 2;
      }
      o.rotation.y = r() * 6;
      o.position.set(x, kind < 0.68 && kind >= 0.35 ? 0.035 : 0.03, z);
      S.add(o);
      // Its owner: the nearest thing to clear.
      let owner = 0;
      let best = Infinity;
      picks.forEach((p, k) => {
        const pz = p.back ? -ROOM_D / 2 + 0.6 : p.z;
        const d = Math.hypot(p.x - x, pz - z);
        if (d < best) (best = d), (owner = k);
      });
      this.bits.push({ o, owner, t: null });
    }
    // A greasy pizza box on the floor too.
    const pizza = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.42), m(0xc9a06a, { roughness: 0.9 }));
    pizza.position.set((r() - 0.5) * 3, 0.02, 0.8);
    pizza.rotation.y = r();
    S.add(pizza);
    this.bits.push({ o: pizza, owner: Math.floor(r() * picks.length), t: null });
  }

  // The whole room in view, whatever shape the screen: from up front and
  // above, looking down into it.
  frame(camera, aspect) {
    // As close as it can be with the floor and the tops of the walls all in
    // the picture.
    // A wide screen looks in from the open front; a tall one from the right,
    // with that wall left out, so the room's long side runs up the screen.
    const tall = aspect < 0.9;
    for (const w of this.nearWall) w.visible = !tall;
    const dir = (tall ? new THREE.Vector3(0.42, 0.9, 0.04) : new THREE.Vector3(0, 0.78, 0.63)).normalize();
    const target = tall ? new THREE.Vector3(0.2, 0.5, 0) : new THREE.Vector3(0, 0.5, 0.25);
    const pts = [];
    for (const x of [-1, 1]) for (const z of [-1, 1]) pts.push(new THREE.Vector3((x * ROOM_W) / 2, 0, z > 0 ? ROOM_D / 2 + 0.2 : -ROOM_D / 2));
    for (const x of [-1, 1]) pts.push(new THREE.Vector3((x * ROOM_W) / 2, WALL_H, -ROOM_D / 2));
    if (tall) for (const z of [-1, 1]) pts.push(new THREE.Vector3(-ROOM_W / 2, WALL_H, (z * ROOM_D) / 2));
    const fits = (d) => {
      camera.position.copy(target).addScaledVector(dir, d);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      return pts.every((p) => {
        const v = p.clone().project(camera);
        return Math.abs(v.x) < 0.97 && Math.abs(v.y) < 0.93;
      });
    };
    let lo = 2;
    let hi = 40;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    fits(hi);
  }

  // At the start, a blinking arrow across the floor to the door, and a
  // finger swiping along it: this is how the junk goes. It stays until the
  // first thing is cleared.
  buildHint(S) {
    // Floating a little above the junk, so nothing hides it.
    const from = new THREE.Vector3(2.2, 1.1, 0.9);
    const to = new THREE.Vector3(DOOR.x + 0.8, 1.1, DOOR.z);
    const len = from.distanceTo(to);
    const g = new THREE.Group();
    g.position.copy(from);
    // Its +x runs from the junk to the door, the way the chevrons point.
    g.rotation.y = Math.atan2(-(to.z - from.z), to.x - from.x);
    g.renderOrder = 6;
    S.add(g);
    const lime = () => new THREE.MeshBasicMaterial({ color: 0xd7ff3a, transparent: true, depthTest: false, side: THREE.DoubleSide, toneMapped: false });
    // Chevrons along the way, each lighting up in turn towards the door.
    const chev = new THREE.Shape();
    chev.moveTo(-0.22, 0.32);
    chev.lineTo(0.12, 0);
    chev.lineTo(-0.22, -0.32);
    chev.lineTo(-0.06, -0.32);
    chev.lineTo(0.28, 0);
    chev.lineTo(-0.06, 0.32);
    chev.closePath();
    const chevGeo = new THREE.ShapeGeometry(chev).rotateX(-Math.PI / 2).scale(2.2, 1, 2.2);
    const backGeo = new THREE.ShapeGeometry(chev).rotateX(-Math.PI / 2).scale(2.8, 1, 2.8);
    this.chevrons = [];
    const count = Math.floor(len / 0.95);
    for (let i = 0; i < count; i++) {
      // Lime on a dark shadow, so it reads over the floor and the junk.
      const back = new THREE.Mesh(backGeo, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthTest: false }));
      back.position.set(0.5 + i * 0.95, -0.01, 0);
      back.renderOrder = 5;
      const c = new THREE.Mesh(chevGeo, lime());
      c.position.set(0.5 + i * 0.95, 0, 0);
      c.renderOrder = 6;
      g.add(back, c);
      c.userData.back = back;
      this.chevrons.push(c);
    }
    // A glowing ring round the doorway: out here.
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 40).rotateX(-Math.PI / 2), lime());
    ring.position.set(DOOR.x + 0.45, 0.06, DOOR.z);
    ring.renderOrder = 6;
    S.add(ring);
    // A fingertip swiping from the junk to the door.
    const finger = new THREE.Group();
    const tip = new THREE.Mesh(new THREE.CircleGeometry(0.34, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false, toneMapped: false }));
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.5, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthTest: false }));
    finger.add(tip, halo);
    finger.renderOrder = 7;
    S.add(finger);
    this.hint = { g, ring, finger, from, to, show: 0 };
  }

  hintTick(dt, view) {
    const h = this.hint;
    const want = view.got === 0 && view.end === null ? 1 : 0;
    h.show += (want - h.show) * Math.min(1, dt * 6);
    const t = performance.now() / 1000;
    const blink = 0.55 + 0.45 * Math.sin(t * 8);
    this.chevrons.forEach((c, i) => {
      const wave = (t * 2.2 - i * 0.18) % 1;
      c.material.opacity = h.show * (0.55 + 0.45 * Math.max(0, 1 - Math.abs(wave - 0.5) * 2)) * (0.75 + 0.25 * blink);
      c.userData.back.material.opacity = h.show * 0.55;
    });
    h.ring.material.opacity = h.show * blink;
    h.ring.scale.setScalar(1 + 0.1 * Math.sin(t * 8));
    const k = (t * 0.8) % 1;
    h.finger.position.lerpVectors(h.from, h.to, k * k * (3 - 2 * k));
    h.finger.position.y = 1.15;
    for (const m of h.finger.children) m.material.opacity = h.show * (k < 0.85 ? 0.85 : (1 - k) * 5);
    h.g.visible = h.ring.visible = h.finger.visible = h.show > 0.02;
  }

  // What still has to go, for the borders the cut draws round them.
  targets() {
    return this.items.filter((it) => it.ready && it.gone === null && !((this.cut.got >> it.i) & 1)).map((it) => it.g);
  }

  update(dt, view) {
    this.hintTick(dt, view);
    // Which thing the loader is holding, as the big screen hears it.
    const bigHeld = !this.cut.play && view.aim?.length === 3 && view.aim[2] >= 10 ? view.aim[2] - 10 : null;
    const t = view.t;
    // Cleared things, whoever cleared them, go: sucked down and out of the
    // door with a twist, like a genie into its lamp.
    for (const it of this.items) {
      const cleared = (view.got >> it.i) & 1;
      if (cleared && it.gone === null && it.ready) {
        it.gone = 0;
        it.from = it.g.position.clone();
        this.spark(it.box.getCenter(new THREE.Vector3()));
        if (it.blob) it.blob.visible = false;
      }
      if (it.gone !== null && it.g.visible) {
        it.gone += dt / 0.55;
        const k = smooth(clamp01(it.gone));
        it.g.position.lerpVectors(it.from, DOOR, k);
        it.g.position.y = Math.sin(k * Math.PI) * 0.6;
        it.g.rotation.y += dt * 9 * k;
        it.g.scale.set(1 - k * 0.95, 1 - k * 0.6, 1 - k * 0.95);
        if (it.gone >= 1) it.g.visible = false;
      } else if (it.ready && it.gone === null) {
        // Held: it rides the finger, lit up. The big screen follows the
        // phone's aim, which says which thing is held (see touch).
        const held = this.cut.play ? this.drag?.it === it : bigHeld === it.i;
        if (!this.cut.play && held) {
          it.want = new THREE.Vector3(view.aim[0], 0, view.aim[1]);
          it.g.position.lerp(it.want, 1 - Math.exp(-dt * 16));
        }
        if (held) it.wasHeld = true;
        else if (it.wasHeld) {
          // Let go short of the door: it slides back where it was.
          it.g.position.lerp(it.base, 1 - Math.exp(-dt * 9));
          if (it.g.position.distanceTo(it.base) < 0.01) {
            it.g.position.copy(it.base);
            it.wasHeld = false;
            it.hitBox = null;
          }
        }
        it.glow = (it.glow ?? 0) + ((held ? 1 : 0) - (it.glow ?? 0)) * Math.min(1, dt * 12);
        for (const m of it.mats) if (m.emissive) m.emissive.setRGB(0.25 * it.glow, 0.55 * it.glow, 0.05 * it.glow);
        it.g.position.y = held ? 0.12 + Math.sin(t * 9) * 0.02 : Math.max(0, it.g.position.y - dt);
        if (it.blob) {
          it.blob.position.x = it.g.position.x + (it.blobOff?.x ?? 0);
          it.blob.position.z = it.g.position.z + (it.blobOff?.z ?? 0);
        }
      }
    }
    // The litter round a cleared thing goes with it.
    for (const b of this.bits ?? []) {
      if (b.t === null && (view.got >> b.owner) & 1) b.t = 0;
      if (b.t === null || !b.o.visible) continue;
      b.t += dt / 0.35;
      b.o.scale.setScalar(Math.max(0.001, 1 - b.t));
      b.o.position.y += dt * 1.5;
      if (b.t >= 1) b.o.visible = false;
    }
    // The brush: where the loader's finger is, on the big screen.
    const aim = this.cut.play || bigHeld !== null ? null : view.aim;
    this.brush.visible = !!aim && view.end === null;
    if (aim) {
      this.brush.position.set(aim[0], 0.05, aim[1]);
      this.brush.scale.setScalar(1 + Math.sin(t * 14) * 0.06);
    }
    for (const s of this.sparks) {
      s.t += dt;
      const k = s.t / 0.5;
      s.mesh.scale.setScalar(0.4 + k * 2.2);
      s.mesh.material.opacity = Math.max(0, 0.8 * (1 - k));
      s.mesh.visible = k < 1;
    }
  }

  spark(at) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.55, 40), new THREE.MeshBasicMaterial({ color: 0xd7ff3a, transparent: true, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(at.x, 0.06, at.z);
    this.scene.add(mesh);
    this.sparks.push({ mesh, t: 0 });
  }

  // A finger on the screen: rubbing over a thing wears it away. ndc is the
  // touch in the canvas (-1..1), px how far it moved, in pixels.
  // Grab a thing and drag it to the door, or flick it that way: it's
  // gone. Let go short of the door and it slides back.
  touch(ndc, px, down) {
    const cam = this.cut.camera;
    const floor = ndc ? (this.ray.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), cam), this.ray.ray.intersectPlane(this.floor, new THREE.Vector3())) : null;
    const now = performance.now() / 1000;
    if (down && !this.drag && ndc) {
      // A new touch: what's under it (with a little give round each thing).
      const it = this.under();
      if (it && floor) {
        this.drag = { it, off: it.g.position.clone().sub(floor).setY(0), from: floor.clone(), v: new THREE.Vector3(), at: now, last: floor.clone() };
        it.hitBox = null;
      } else if (floor) this.cut.aim(floor);
      return;
    }
    const d = this.drag;
    if (!d) {
      if (!down) this.cut.aim(null);
      return;
    }
    const it = d.it;
    if (floor) {
      const p = floor.clone().add(d.off);
      p.x = Math.max(-ROOM_W / 2 + 0.2, Math.min(ROOM_W / 2 - 0.2, p.x));
      p.z = Math.max(-ROOM_D / 2 + 0.2, Math.min(ROOM_D / 2 + 0.4, p.z));
      const dt = Math.max(1 / 120, now - d.at);
      d.v.lerp(floor.clone().sub(d.last).divideScalar(dt), 0.5);
      d.last.copy(floor);
      d.at = now;
      it.g.position.x = p.x;
      it.g.position.z = p.z;
      this.cut.aim(it.g.position, 10 + it.i);
    }
    // Out of the door: close enough to it, or let go with a flick its way.
    const toDoor = new THREE.Vector3(DOOR.x - it.g.position.x, 0, DOOR.z - it.g.position.z);
    const near = toDoor.length() < 1.6;
    const flick = !down && d.v.dot(toDoor.clone().normalize()) > 2.2;
    const far = !down && it.g.position.distanceTo(it.base) > 1.8 && toDoor.length() < new THREE.Vector3(DOOR.x - it.base.x, 0, DOOR.z - it.base.z).length() - 1.2;
    if (near || flick || far) {
      this.drag = null;
      this.cut.aim(null);
      this.cut.clear(it.i);
      return;
    }
    if (!down) {
      this.drag = null;
      this.cut.aim(null);
    }
  }

  // The nearest thing still standing under the ray, with a little give
  // round each one so a finger doesn't have to be exact.
  under() {
    let hit = null;
    let best = Infinity;
    const cam = this.cut.camera;
    for (const it of this.items) {
      if (!it.ready || it.gone !== null || (this.cut.got >> it.i) & 1) continue;
      it.hitBox ??= new THREE.Box3().setFromObject(it.g).expandByScalar(0.22);
      const p = this.ray.ray.intersectBox(it.hitBox, new THREE.Vector3());
      if (!p) continue;
      const d = p.distanceTo(cam.position);
      if (d < best) (best = d), (hit = it);
    }
    return hit;
  }



}
