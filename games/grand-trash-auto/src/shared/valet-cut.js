// The valet run as a little film. While the truck waits at the kerb, the
// loader hops off and walks in at the building's door, pushes a cart down a
// hallway past five Ally Waste cans, some on each wall (lid up, white bag
// into the cart, lid down), comes back out, empties the cart into the
// dumpster and hops back on. The bag only comes out of a can the loader
// grabbed in time and from the right side; the rest stay where they are.
//
// The big screen shows only the hallway, as a cutaway: the outside parts
// play in its own street view. The loader's phone shows all of it, in step
// with the big screen, in place of the kerb view.

import * as THREE from "three";
import { VALET_CANS, VALET_IN, VALET_INSIDE, VALET_RUN } from "../game/content.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { buildCrewFigure, makeVestMark } from "./crew.js";
import { loadBuilding } from "./building.js";
import { buildRig, loadRig } from "./rig.js";
import { buildTrashBag } from "./trash-bag.js";
import { buildTiltTruck, TILT_SPOTS } from "./tilt-truck.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { BASE } from "./base.js";

// The valet can: rectangular, about 0.5 m by 0.6 m and a metre tall, built
// from its walls and floor with softened edges, open at the top.
const canWalls = new Map();
function canWall(w, h, d) {
  const key = `${w},${h},${d}`;
  if (!canWalls.has(key)) canWalls.set(key, new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.45));
  return canWalls.get(key);
}

const CEIL = 3.8; // a tall hallway ceiling

const HALL = 24; // metres of hallway
const CAN_Z = (i) => -3.2 - i * 4.2;
const X0 = 40; // the outside is built off to one side of the hallway
const CREW = 1.6; // the figure's scale, as on the truck
const VALET_OUT = VALET_RUN - VALET_IN - VALET_INSIDE;
const smooth = (x) => x * x * (3 - 2 * x);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, k) => a + (b - a) * k;

// Spots outside: the loader's place on the truck, the door, the dumpster.
const TRUCK_AT = new THREE.Vector3(X0 - 2.6, 0.82, 0.4);
const RIG_BED = 1.7; // how far behind the pickup's middle the loader rides
const BUILDING_HALF = 9.3; // half the apartment block's depth, front to back
const BUILDING_TURN = 0; // which way its front faces
const DOOR_AT = new THREE.Vector3(X0 + 2.7, 0, -1.2);
const BIN_AT = new THREE.Vector3(X0 + 1.0, 0, 1.6);
const BIN_TOP = new THREE.Vector3(X0 + 2.2, 1.5, 2.4);

export class ValetCut {
  constructor(el) {
    this.el = el;
    this.canvas = el.querySelector("canvas");
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 80);
    this.scene = new THREE.Scene();
    // Soft room light for every surface, so wood, brass and paint read right.
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.45;
    pm.dispose();
    this.mark = makeVestMark();
    this.figure = buildCrewFigure(this.mark);
    this.figure.group.scale.setScalar(CREW);
    this.build();
    this.t = -1;
  }

  build() {
    const S = this.scene;
    const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });
    const box = (w, h, d, m, x, y, z, parent = S) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      parent.add(b);
      return b;
    };
    S.add(new THREE.HemisphereLight(0xfff4e0, 0x5a4a3c, 0.9));
    this.buildHallway(mat, box);

    // Five Ally Waste cans against the walls: black, with the company mark
    // in green turned to face the camera coming down the hall, a white bag
    // inside and a lid hinged at the wall. Each is built for the right-hand
    // wall and mirrored when a run puts it on the left (see place()).
    const green = makeVestMark("#7eb141");
    this.cans = [];
    for (let i = 0; i < VALET_CANS; i++) {
      const can = new THREE.Group();
      can.position.set(1.0, 0, CAN_Z(i));
      S.add(can);
      // A rectangular can: a little narrower at the foot, rounded edges,
      // a rim round the top, the mark on its end and on its long side.
      // Open at the top, so the bag shows when the lid comes up.
      const black = mat(0x1b1c1e, { roughness: 0.4 });
      const wall = (w, h, d, x, y, z) => {
        const m = new THREE.Mesh(canWall(w, h, d), black);
        m.position.set(x, y, z);
        can.add(m);
      };
      for (const z of [-0.3, 0.3]) wall(0.52, 1.0, 0.035, 0, 0.5, z);
      for (const x of [-0.24, 0.24]) wall(0.035, 1.0, 0.6, x, 0.5, 0);
      wall(0.48, 0.04, 0.58, 0, 0.03, 0);
      // The rim: a frame round the open top, not a cover.
      const rim = mat(0x232427, { roughness: 0.4 });
      for (const z of [-0.315, 0.315]) box(0.56, 0.05, 0.05, rim, 0, 0.98, z, can);
      for (const x of [-0.255, 0.255]) box(0.05, 0.05, 0.68, rim, x, 0.98, 0, can);
      const logo = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), green);
      logo.position.set(0, 0.58, 0.32);
      can.add(logo);
      const side = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), green);
      side.position.set(-0.265, 0.58, 0);
      side.rotation.y = -Math.PI / 2;
      can.add(side);
      const hinge = new THREE.Group();
      hinge.position.set(0.28, 1.02, 0);
      can.add(hinge);
      const lid = new THREE.Mesh(new RoundedBoxGeometry(0.58, 0.06, 0.7, 2, 0.025), mat(0x2a2b2e, { roughness: 0.45 }));
      lid.position.set(-0.28, 0, 0);
      hinge.add(lid);
      // The bag sits down inside the can: sized to clear its walls (the can
      // narrows towards the foot, so with room to spare) and tucked under
      // the lid, so nothing shows until the lid comes up.
      const bag = buildTrashBag(0xf3f3f0, i);
      can.add(bag);
      bag.updateMatrixWorld(true);
      const size = new THREE.Box3().setFromObject(bag).getSize(new THREE.Vector3());
      bag.scale.setScalar(Math.min(1, 0.42 / size.x, 0.52 / size.z));
      bag.updateMatrixWorld(true);
      const fit = new THREE.Box3().setFromObject(bag);
      bag.position.y = 0.98 - (fit.max.y - can.position.y);
      this.cans.push({ can, hinge, bag, logo, flank: side, lid, home: bag.position.clone(), fit: bag.scale.x, side: 1, at: null });
    }

    // ---- outside: the kerb, the building's door, its dumpster, the truck ----
    const sun = new THREE.DirectionalLight(0xfff2dc, 1.6);
    sun.position.set(X0 - 10, 14, 8);
    sun.target.position.set(X0, 0, 0);
    S.add(sun, sun.target);
    box(30, 0.02, 30, mat(0x3a3d42), X0 - 4, 0, 0);
    box(3.2, 0.16, 30, mat(0xb9b4aa), X0 + 1.6, 0.08, 0);
    // The building the loader walks into: one of the kerbside apartment
    // blocks the big screen's streets are built with (shared/building.js),
    // its front along the back of the pavement, so the door is in its wall.
    // Valet runs only happen at buildings like this (see World.frontAt).
    loadBuilding("luxury").then((b) => {
      b.position.set(X0 + 3.2 + BUILDING_HALF, 0, 2);
      b.rotation.y = BUILDING_TURN;
      S.add(b);
    });
    box(0.06, 2.1, 1.2, mat(0x3b2a1e), X0 + 3.18, 1.05, -1.2);
    box(0.04, 1.9, 1.0, mat(0xffe7b0, { emissive: 0xffd27a, emissiveIntensity: 0.9 }), X0 + 3.15, 1.0, -1.2);
    box(1.0, 0.1, 1.8, mat(0x7eb141), X0 + 2.8, 2.4, -1.2);
    box(1.4, 1.3, 2.0, mat(0x3f6e2a, { roughness: 0.5 }), X0 + 2.2, 0.81, 2.4);
    const binLid = box(1.5, 0.07, 1.0, mat(0x2b2b2b), X0 + 2.2, 1.5, 1.9);
    binLid.rotation.x = -1.1;
    // The truck, waiting at the kerb, with its trailer behind: the same
    // pickup and dump trailer the big screen drives (shared/rig.js). It is
    // placed so the loader's spot (TRUCK_AT) is in its bed.
    const truck = new THREE.Group();
    truck.position.set(TRUCK_AT.x, 0, TRUCK_AT.z - RIG_BED);
    S.add(truck);
    this.truck = truck;
    this.setCargo(null);

    // The valet cart: down the hallway, then out to the dumpster.
    // A tilt truck, pushed by its handle (see tilt-truck.js).
    this.cart = buildTiltTruck();
    S.add(this.cart);
    S.add(this.figure.group);
    this.hallSky = new THREE.Color(0x1a1d22);
    this.outSky = new THREE.Color(0x8fb4d8);
  }

  // An apartment building's corridor: patterned carpet, painted wainscot
  // with a chair rail, warm plaster above, crown moulding, wood doors in
  // white casings with brass hardware and unit numbers, mats, framed
  // prints, wall sconces, a console with a plant, and a window at the end.
  buildHallway(mat, box) {
    const S = this.scene;
    const len = HALL + 6;
    const mid = -HALL / 2 + 4;
    const tex = (w, h, draw, rx = 1, ry = 1) => {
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
    };
    const rnd = (() => {
      let a = 7;
      return () => ((a = (a * 16807) % 2147483647) / 2147483647);
    })();

    // Carpet: a deep blue field with a fine gold lattice, and a darker border.
    const carpet = tex(512, 512, (g, W, H) => {
      g.fillStyle = "#2b3550";
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < 9000; i++) {
        g.fillStyle = `rgba(${rnd() < 0.5 ? "255,255,255" : "0,0,0"},${0.03 + rnd() * 0.04})`;
        g.fillRect(rnd() * W, rnd() * H, 2, 2);
      }
      g.strokeStyle = "rgba(196,170,110,0.55)";
      g.lineWidth = 3;
      const n = 4;
      for (let i = -n; i <= n * 2; i++) {
        g.beginPath();
        g.moveTo((i * W) / n, 0);
        g.lineTo((i * W) / n + W, H);
        g.moveTo((i * W) / n, H);
        g.lineTo((i * W) / n + W, 0);
        g.stroke();
      }
      g.fillStyle = "rgba(196,170,110,0.7)";
      for (let x = 0; x <= n; x++) for (let y = 0; y <= n; y++) {
        g.beginPath();
        g.arc((x * W) / n, (y * H) / n, 6, 0, Math.PI * 2);
        g.fill();
      }
    }, 2, len / 1.4);
    box(2.4, 0.02, len, mat(0xffffff, { map: carpet, roughness: 0.95 }), 0, 0.01, mid);
    for (const sx of [-1, 1]) box(0.3, 0.021, len, mat(0x1d2438, { roughness: 0.95 }), sx * 1.35, 0.011, mid);

    // Walls: painted wainscot to the chair rail, warm plaster above.
    const plaster = new THREE.TextureLoader();
    const wallMat = mat(0xeadfca, { roughness: 0.9 });
    for (const [slot, file, srgb] of [["map", "Color", true], ["normalMap", "NormalGL", false], ["roughnessMap", "Roughness", false]]) {
      plaster.load(`${BASE}assets/tex/Plaster001_${file}.jpg`, (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(len / 3, CEIL / 3);
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        wallMat[slot] = t;
        wallMat.needsUpdate = true;
      });
    }
    const white = mat(0xf4f1ea, { roughness: 0.45 });
    const brass = mat(0xc9a55a, { metalness: 0.85, roughness: 0.3 });
    for (const sx of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(len, CEIL), wallMat);
      wall.position.set(sx * 1.5, CEIL / 2, mid);
      wall.rotation.y = -sx * Math.PI / 2;
      S.add(wall);
      box(0.04, 0.95, len, mat(0xe9e5dc, { roughness: 0.55 }), sx * 1.48, 0.48, mid); // wainscot
      box(0.07, 0.06, len, white, sx * 1.46, 0.98, mid); // chair rail
      box(0.05, 0.16, len, white, sx * 1.47, 0.08, mid); // baseboard
      box(0.12, 0.12, len, white, sx * 1.44, CEIL - 0.06, mid); // crown moulding
      // Raised panels along the wainscot.
      for (let z = 5; z > -HALL - 2; z -= 1.1) box(0.015, 0.6, 0.85, mat(0xefebe2, { roughness: 0.5 }), sx * 1.455, 0.5, z);
    }
    // Ceiling with recessed lights, warm like home.
    box(3, 0.04, len, mat(0xf3f0ea, { roughness: 0.95 }), 0, CEIL, mid);
    for (let z = 3; z > -HALL; z -= 3.6) {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 20), mat(0xfff6e2, { emissive: 0xffe2b0, emissiveIntensity: 2.2 }));
      can.position.set(0, CEIL - 0.03, z);
      S.add(can);
      const p = new THREE.PointLight(0xffd9a8, 7, 8, 1.7);
      p.position.set(0, CEIL - 0.3, z);
      S.add(p);
    }

    // Doors: wood with six raised panels, white casing, brass lever,
    // kick plate and peephole, a number plaque, and a mat outside some.
    const wood = tex(256, 512, (g, W, H) => {
      g.fillStyle = "#6a4129";
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < 140; i++) {
        g.strokeStyle = `rgba(${rnd() < 0.5 ? "40,22,12" : "140,90,55"},${0.15 + rnd() * 0.25})`;
        g.lineWidth = 1 + rnd() * 2;
        const x = rnd() * W;
        g.beginPath();
        g.moveTo(x, 0);
        for (let y = 0; y <= H; y += 32) g.lineTo(x + Math.sin(y / 40 + i) * 4, y);
        g.stroke();
      }
    });
    const doorMat = mat(0xffffff, { map: wood, roughness: 0.55 });
    const panelMat = mat(0xdcc6b0, { map: wood, roughness: 0.5 });
    const plaque = (n) =>
      new THREE.MeshStandardMaterial({
        map: tex(128, 64, (g, W, H) => {
          g.fillStyle = "#c9a55a";
          g.fillRect(0, 0, W, H);
          g.fillStyle = "#2a2014";
          g.font = "700 40px Georgia, serif";
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText(String(n), W / 2, H / 2 + 2);
        }),
        metalness: 0.6,
        roughness: 0.35,
      });
    const matColors = [0x7a2e2e, 0x3e5a3a, 0x5b4a33, 0x2e3e5a];
    const door = (sx, z, n) => {
      const g = new THREE.Group();
      g.position.set(sx * 1.5, 0, z);
      g.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2; // facing into the hall
      S.add(g);
      const at = (w, h, d, m, x, y, zz) => box(w, h, d, m, x, y, zz, g);
      at(1.12, 2.24, 0.06, white, 0, 1.12, 0.02); // casing
      at(0.95, 2.1, 0.06, doorMat, 0, 1.05, 0.05);
      for (const y of [0.42, 1.05, 1.68]) for (const x of [-0.2, 0.2]) at(0.3, y === 1.05 ? 0.5 : 0.46, 0.02, panelMat, x, y, 0.09);
      at(0.16, 0.03, 0.05, brass, -0.33, 1.0, 0.12); // lever
      at(0.05, 0.14, 0.02, brass, -0.38, 1.0, 0.09);
      at(0.85, 0.22, 0.01, brass, 0, 0.13, 0.085); // kick plate
      at(0.04, 0.04, 0.02, brass, 0, 1.55, 0.09); // peephole
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.09), plaque(n));
      p.position.set(0, 1.9, 0.086);
      g.add(p);
      if (rnd() < 0.6) {
        const m = mat(matColors[Math.floor(rnd() * matColors.length)], { roughness: 1 });
        const mt = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.015, 0.8), m);
        mt.position.set(sx * 1.18, 0.03, z);
        S.add(mt);
      }
      // A warm sconce beside each door.
      const sc = new THREE.Group();
      sc.position.set(0.85, 1.75, 0.04);
      g.add(sc);
      box(0.12, 0.2, 0.03, brass, 0, 0, 0, sc);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.18, 16, 1, true), mat(0xfff1d6, { emissive: 0xffc98a, emissiveIntensity: 1.6, side: THREE.DoubleSide }));
      shade.position.set(0, 0.1, 0.1);
      sc.add(shade);
    };
    let unit = 201;
    for (let i = 0; i < VALET_CANS; i++) {
      door(1, CAN_Z(i) + 1.05, unit++);
      door(-1, CAN_Z(i) - 1.1, unit++);
    }
    door(-1, 2.6, unit++);

    // Framed prints between the doors: warm landscapes and soft abstracts.
    const art = (k) =>
      tex(256, 192, (g, W, H) => {
        const sky = g.createLinearGradient(0, 0, 0, H);
        const tones = [["#f3c98b", "#e98a5e"], ["#a9c6e0", "#e7d9c4"], ["#d9b8c4", "#f2dcc0"]][k % 3];
        sky.addColorStop(0, tones[0]);
        sky.addColorStop(1, tones[1]);
        g.fillStyle = sky;
        g.fillRect(0, 0, W, H);
        g.fillStyle = "rgba(255,240,200,0.8)";
        g.beginPath();
        g.arc(W * (0.3 + 0.4 * (k % 2)), H * 0.35, 18, 0, Math.PI * 2);
        g.fill();
        for (let l = 0; l < 3; l++) {
          g.fillStyle = ["#6f8a5a", "#4f6b44", "#3a4f35"][l];
          g.beginPath();
          g.moveTo(0, H);
          for (let x = 0; x <= W; x += 16) g.lineTo(x, H * (0.55 + l * 0.12) - Math.sin(x / (40 + l * 13) + k + l) * 14);
          g.lineTo(W, H);
          g.fill();
        }
      });
    const frameMat = mat(0x3b2a1c, { roughness: 0.5 });
    for (let i = 0; i < VALET_CANS; i++) {
      for (const [sx, z] of [[-1, CAN_Z(i) + 0.9], [1, CAN_Z(i) - 1.3]]) {
        const f = new THREE.Group();
        f.position.set(sx * 1.47, 1.65, z);
        f.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
        S.add(f);
        box(0.84, 0.66, 0.04, frameMat, 0, 0, 0, f);
        box(0.72, 0.54, 0.01, mat(0xf6f1e6), 0, 0, 0.022, f);
        const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.42), new THREE.MeshStandardMaterial({ map: art(i + (sx > 0 ? 1 : 0)), roughness: 0.6 }));
        pic.position.z = 0.03;
        f.add(pic);
      }
    }

    // A console with a lamp and a plant near the start, a fern further on.
    const plant = (x, z, h) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      S.add(g);
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.4, 18), mat(0xd8cbb6, { roughness: 0.6 }));
      pot.position.y = 0.2;
      g.add(pot);
      for (let i = 0; i < 14; i++) {
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.07, h * (0.6 + rnd() * 0.5), 6), mat(rnd() < 0.5 ? 0x4f7a3a : 0x3d6630, { roughness: 0.7 }));
        const a = rnd() * Math.PI * 2;
        leaf.position.set(Math.cos(a) * 0.08, 0.4 + h * 0.3, Math.sin(a) * 0.08);
        leaf.rotation.set(Math.cos(a) * 0.5, 0, Math.sin(a) * -0.5);
        g.add(leaf);
      }
    };
    const cx = -1.27;
    box(0.4, 0.05, 1.2, mat(0x5a3a24, { roughness: 0.4 }), cx, 0.8, 0.2);
    for (const z of [-0.35, 0.75]) box(0.05, 0.78, 0.05, mat(0x3b2716), cx, 0.39, z);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 0.22, 18, 1, true), mat(0xfff0d6, { emissive: 0xffc98a, emissiveIntensity: 1.3, side: THREE.DoubleSide }));
    lamp.position.set(cx, 1.17, 0.5);
    S.add(lamp);
    box(0.03, 0.3, 0.03, brass, cx, 0.97, 0.5);
    plant(cx + 0.05, -0.05, 0.5);
    plant(-1.2, -HALL + 3, 0.9);

    // The far end: a tall window with daylight, and a lit EXIT sign over it.
    box(1.3, 2.0, 0.04, mat(0xffffff, { emissive: 0xeaf3ff, emissiveIntensity: 1.5 }), 0, 1.45, -HALL + 1.05);
    box(1.44, 2.14, 0.06, white, 0, 1.45, -HALL + 1.0);
    box(0.04, 2.0, 0.07, white, 0, 1.45, -HALL + 1.08);
    box(1.3, 0.04, 0.07, white, 0, 1.45, -HALL + 1.08);
    const exit = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5, 0.18),
      new THREE.MeshBasicMaterial({
        map: tex(256, 96, (g, W, H) => {
          g.fillStyle = "#1a1a1a";
          g.fillRect(0, 0, W, H);
          g.fillStyle = "#ff3b30";
          g.font = "800 64px system-ui, sans-serif";
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText("EXIT", W / 2, H / 2 + 3);
        }),
      }),
    );
    exit.position.set(0, 2.85, -HALL + 1.02);
    S.add(exit);
    box(3, CEIL, 0.1, wallMat, 0, CEIL / 2, -HALL + 0.95);
  }

  get busy() {
    return this.t >= 0;
  }

  // full: the whole run, outside parts too (the phone); otherwise just the
  // hallway (the big screen). at: seconds already gone, to join part way in.
  // sides: which wall each can is on this run (-1 left, 1 right).
  // The trailer, and what's in it (shared/cargo.js), as it is on the street.
  setCargo(cargo) {
    const n = (this.cargoN = (this.cargoN ?? 0) + 1);
    loadRig().then(() => {
      if (n !== this.cargoN) return;
      this.truck.clear();
      const rig = buildRig(cargo?.size ?? 20);
      const trailer = rig.children[1];
      for (const it of cargo?.items ?? []) trailer.add(it);
      this.truck.add(rig);
    });
  }

  start(label, { full = false, at = 0, sides = null, cargo } = {}) {
    if (cargo !== undefined) this.setCargo(cargo);
    this.full = full;
    this.t = at;
    this.el.querySelector("b").textContent = label;
    this.results = null;
    this.cans.forEach((c, i) => {
      // The hallway camera looks back up the hall at the loader, so the
      // wall on the right of the screen is the left one in here: a can the
      // game calls right-hand (the GRAB ▶ button) goes on that wall.
      c.side = -(sides?.[i] ?? (i % 2 ? -1 : 1));
      c.at = null;
      // Against its wall, hinged there, with the mark turned to the hall.
      c.can.position.x = c.side * 1.15;
      c.hinge.position.x = c.side * 0.28;
      c.lid.position.x = -c.side * 0.28;
      // The mark on the end faces the camera coming down the hall; the one
      // on the long side faces across the hall.
      c.flank.position.x = -c.side * 0.265;
      c.flank.rotation.y = -c.side * Math.PI / 2;
      c.can.add(c.bag);
      c.bag.position.copy(c.home);
      c.bag.scale.setScalar(c.fit);
      c.bag.visible = true;
      c.hinge.rotation.z = 0;
    });
    this.el.classList.add("show");
    this.resize();
  }

  stop() {
    this.t = -1;
    this.el.classList.remove("show");
  }

  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w && h) this.frame(w, h);
  }

  // A tall frame (a phone) gets a wider lens and a camera further back, so
  // the loader doesn't fill it.
  frame(w, h) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.tall = w / h < 1.2;
    this.camera.fov = this.tall ? 68 : 52;
    this.camera.updateProjectionMatrix();
  }

  // at: where the run is, in seconds, when the game knows (so the film and
  // the grabs keep step); otherwise the film runs on its own clock.
  // results: what became of each can so far (1 taken, -1 left, 0 to come).
  tick(dt, at = null, results = null) {
    if (this.t < 0) return;
    this.t = at ?? this.t + dt;
    if (results) this.results = results;
    const T = this.t;
    if (!this.full) {
      if (T >= VALET_INSIDE) return this.stop();
      this.hallway(T / VALET_INSIDE);
    } else if (T < VALET_IN) this.walkIn(T / VALET_IN);
    else if (T < VALET_IN + VALET_INSIDE) this.hallway((T - VALET_IN) / VALET_INSIDE);
    else if (T < VALET_RUN) this.comeOut((T - VALET_IN - VALET_INSIDE) / VALET_OUT);
    else return this.stop();
    this.renderer.render(this.scene, this.camera);
  }

  pose(reach, turn = 0) {
    const f = this.figure;
    f.waist.rotation.y = turn;
    for (const a of f.arms) a.rotation.x = reach;
  }

  outsideCamera() {
    this.scene.background = this.outSky;
    // From up the sidewalk: the door on the right, the truck on the left,
    // the dumpster ahead.
    const back = this.tall ? 3 : 0;
    this.camera.position.set(X0 - 0.6 - back * 0.3, 3.1 + back * 0.4, -6.2 - back);
    this.camera.lookAt(X0 + 0.6, 0.8, 1.4);
  }

  // Off the truck and in at the door.
  walkIn(k) {
    this.outsideCamera();
    const f = this.figure.group;
    f.visible = true;
    this.cart.visible = false;
    const hop = clamp01(k / 0.4);
    const walk = clamp01((k - 0.4) / 0.6);
    const kerb = new THREE.Vector3(X0 + 0.4, 0, -0.6);
    if (hop < 1) {
      f.position.lerpVectors(TRUCK_AT, kerb, smooth(hop));
      f.position.y += Math.sin(hop * Math.PI) * 1.0;
    } else {
      f.position.lerpVectors(kerb, DOOR_AT, smooth(walk));
      f.position.y = Math.abs(Math.sin(walk * Math.PI * 3)) * 0.06;
    }
    const to = hop < 1 ? kerb : DOOR_AT;
    f.rotation.set(0, Math.atan2(f.position.x - to.x, f.position.z - to.z), 0);
    f.scale.setScalar(CREW * (1 - smooth(walk) * 0.15));
    this.pose(0.9);
  }

  // Down the hallway, can by can. u runs 0..1 over the time inside.
  hallway(u) {
    this.scene.background = this.hallSky;
    const f = this.figure;
    f.group.visible = true;
    f.group.scale.setScalar(CREW);
    this.cart.visible = true;
    const slot = 0.92 / VALET_CANS;
    const i = Math.min(VALET_CANS - 1, Math.floor(Math.max(0, u - 0.04) / slot));
    const k = clamp01((u - 0.04 - i * slot) / slot);
    const walk = clamp01(k / 0.45);
    const fromZ = i === 0 ? 1 : CAN_Z(i - 1);
    let z = u < 0.04 ? 1 : lerp(fromZ, CAN_Z(i), smooth(walk));
    if (u > 0.96) z = CAN_Z(VALET_CANS - 1) - (u - 0.96) * 60;
    f.group.position.set(0, 0, z + 0.2);
    f.group.rotation.set(0, 0, 0);
    this.cart.position.set(0, 0, z - 0.95);
    this.cart.rotation.set(0, 0, 0);
    const step = walk < 1 || u > 0.96 ? Math.sin(u * 160) : 0;
    f.group.position.y = Math.abs(step) * 0.05;
    const work = clamp01((k - 0.45) / 0.55);
    const c = this.cans[i];
    // With the game telling it what happened, a bag only moves once its can
    // was grabbed; with nobody saying (results null), every bag comes out.
    const taken = (j) => !this.results || this.results[j] > 0;
    const live = this.results ? this.results[i] > 0 : work > 0.15;
    if (live && c.at === null) c.at = this.t;
    const lift = c.at === null ? 0 : clamp01((this.t - c.at) / 0.8); // slow enough to see the bag come out
    const open = c.at !== null && lift < 1 ? Math.sin(lift * Math.PI) : 0;
    c.hinge.rotation.z = -c.side * open * 1.9; // up and back against the wall
    const spot = (j) => this.cart.localToWorld(TILT_SPOTS[j].clone());
    this.cart.updateMatrixWorld();
    // Any can already passed has its bag in the cart, even after a slow frame.
    for (let j = 0; j < i; j++) {
      const b = this.cans[j].bag;
      if (b.parent === this.cart || !taken(j)) continue;
      this.scene.add(b);
      b.position.copy(spot(j));
      b.scale.setScalar(1);
      this.cart.attach(b);
    }
    if (c.at !== null && c.bag.parent !== this.cart) {
      const from = c.can.localToWorld(c.home.clone());
      if (c.bag.parent !== this.scene) this.scene.add(c.bag);
      c.bag.position.lerpVectors(from, spot(i), smooth(lift));
      // Squeezed small to fit the can; full size once it's out.
      c.bag.scale.setScalar(lerp(c.fit, 1, smooth(Math.min(1, lift * 1.6))));
      c.bag.position.y += Math.sin(lift * Math.PI) * 0.6;
      if (lift >= 1) this.cart.attach(c.bag);
    }
    const reach = open;
    this.pose(1.0 + reach * 1.6, -c.side * reach * 1.3);
    // Up near the ceiling, ahead of the cart and looking back down at it:
    // the tub and the bags piling up in it, the loader pushing behind, and
    // the can they are working on either wall.
    const ahead = this.tall ? 3.6 : 3.1;
    // It stops short of the window at the end, so it never goes through it.
    this.camera.position.set(0.7, 3.55, Math.max(z - ahead, -HALL + 1.4));
    this.camera.lookAt(0, 0.45, z - 0.15);
  }

  // Out with the cart, the bags into the dumpster, back on the truck.
  comeOut(k) {
    this.outsideCamera();
    const f = this.figure.group;
    f.scale.setScalar(CREW);
    // Every bag that came down the hallway is in the cart.
    this.cart.updateMatrixWorld();
    const left = (j) => this.results && !(this.results[j] > 0);
    this.cans.forEach((c, j) => {
      if (left(j) || c.bag.parent === this.cart || c.bag.parent === this.scene) return;
      this.scene.add(c.bag);
      c.bag.position.copy(this.cart.localToWorld(TILT_SPOTS[this.cans.indexOf(c)].clone()));
      c.bag.scale.setScalar(1);
      this.cart.attach(c.bag);
    });
    const push = clamp01(k / 0.4);
    const toss = clamp01((k - 0.4) / 0.35);
    const back = clamp01((k - 0.75) / 0.25);
    this.cart.visible = back < 1;
    if (back <= 0) {
      const p = new THREE.Vector3().lerpVectors(DOOR_AT, BIN_AT, smooth(push));
      f.position.copy(p);
      f.position.y = push < 1 ? Math.abs(Math.sin(push * Math.PI * 3)) * 0.06 : 0;
      const ahead = new THREE.Vector3().subVectors(BIN_AT, DOOR_AT).normalize();
      f.rotation.set(0, Math.atan2(-ahead.x, -ahead.z), 0);
      this.cart.position.copy(p).addScaledVector(ahead, 1.15);
      this.cart.position.y = 0;
      this.cart.rotation.set(0, f.rotation.y, 0);
      this.cart.updateMatrixWorld();
      // The bags go over the dumpster's side one after another.
      const bags = this.cans.filter((c, j) => !left(j)).map((c) => c.bag);
      bags.forEach((b, j) => {
        const kk = clamp01(toss * 1.6 - j * 0.15);
        if (kk <= 0) return;
        if (b.parent === this.cart) {
          b.userData.from = b.getWorldPosition(new THREE.Vector3());
          this.scene.attach(b);
        } else b.userData.from ??= b.getWorldPosition(new THREE.Vector3()); // a film that jumped past the cart
        b.position.lerpVectors(b.userData.from, BIN_TOP, smooth(kk));
        b.position.y += Math.sin(kk * Math.PI) * 0.8;
        b.visible = kk < 1;
      });
      this.pose(toss > 0 ? 1.2 + Math.sin(toss * Math.PI * 5) ** 2 * 1.4 : 1.0, toss > 0 ? 0.9 : 0);
    } else {
      // A hop back up onto the truck.
      f.position.lerpVectors(BIN_AT, TRUCK_AT, smooth(back));
      f.position.y += Math.sin(back * Math.PI) * 1.2;
      f.rotation.set(0, Math.atan2(BIN_AT.x - TRUCK_AT.x, BIN_AT.z - TRUCK_AT.z), 0);
      this.pose(0.9);
    }
  }
}
