// The big-screen 3D view. It reads the Sim every frame and never changes it.
//
// Each area is a THREE.Group placed at the area's origin and turned to its
// heading, so inside the group the sim's (x, s) maps to (x, 0, -s). The
// street is the same everywhere; what lines it changes with the property:
// garden walk-ups and carports, luxury mid-rise blocks, or city towers.
// Scenery keeps clear of the junctions at both ends (SETBACK), so no block
// ever stands on a street the truck can turn onto.
//
// The look aims at a real street seen from a high chase camera: photo-based
// asphalt, paving and building facades, real car models, lit windows, and
// the route drawn on the road as a blue ribbon. After dark it is a street
// racer's city: wet roads that mirror the lamps and the neon, glow round
// every light, neon under the truck (see fx.js, wet.js, neon.js).

import * as THREE from "three";
import { CARGO_SCALE, cargoSlot } from "../shared/cargo.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { clockAt, forward, RING, ROAD, TRAILER_LENGTH, TRUCK } from "../game/sim.js";
import { IN_PLACE, JOBS, VALET_IN, VALET_INSIDE } from "../game/content.js";
import { buildCrewFigure, makeVestMark } from "../shared/crew.js";
import { buildTiltTruck, TILT_SPOTS } from "../shared/tilt-truck.js";
import { TEAMS } from "../shared/teams.js";


// The valet cart that comes out of the building, loaded with five white bags.
function buildCart() {
  // The tilt truck from the valet cutaway, loaded with five white bags.
  const g = buildTiltTruck();
  g.userData.bags = TILT_SPOTS.map((spot, i) => {
    const bag = buildBag(0xffffff);
    bag.scale.setScalar(1 / 1.3); // buildBag sizes its bag up for dumpsters
    bag.position.copy(spot);
    bag.rotation.y = i * 1.3;
    g.add(bag);
    return bag;
  });
  return g;
}
import { building, builtMaterials, glows, grassMaps, model, personModel, skyTexture, surface } from "./assets.js";
import { buildCar } from "./cars.js";
import { dimmer, env, FinalPass, glowPoints, groundGlow, lampFx, lampFxMaterials, Sparks, underTexture, updateDimmers } from "./fx.js";
import { groundMaterial, plantVerges } from "./greens.js";
import { BILLBOARDS, NEON_BLADES, NEON_SHOPS, signMesh } from "./neon.js";
import { Mirror, wetMaterial, wetUniforms } from "./wet.js";
import { buildBag, buildPickup, GREY } from "./items.js";
import { mergeStatic } from "./merge.js";
import { Stripes, stripeRes } from "./stripes.js";
import { Sky } from "./sky.js";

const PAL = { green: 0x7eb141, greenDeep: 0x598227, forest: 0x222e18, asphalt: 0x383b40, walk: 0xdedbd4, grass: 0xbfdba2, route: 0x4aa3ff };
const GROUND = { garden: 0x5f7d48, luxury: 0x6f7b62, urban: 0x4b4e52, commute: 0x66695a };
const TURF = { garden: 1, luxury: 0.92, urban: 0.1, commute: 0.6 }; // how much of that ground is lawn
// Buildings with a flat roof worth dressing: a water tank, plant, a mast.
const FLAT_ROOFS = new Set(["luxury", "luxury_b", "tower_a", "tower_b", "tower_c", "tower_d", "apt_modern", "apt_student"]);
const ROOF_SPOTS = {}; // building name -> places on its roof, found once
const FACADES = { garden: ["Facade018A"], luxury: ["Facade020B"], urban: ["Facade017", "Facade013", "Facade001", "Facade017"] };
const STUCCO = [0xefe2c8, 0xe6d3b8, 0xd9e2e8, 0xf0e6da, 0xe3dccd, 0xd6dcc8];
const ROOF_COLORS = [0x5a4a42, 0x3e4a57, 0x6b3f36, 0x4a5a3a];
const CAR_COLORS = [0xf2f2f0, 0xd9dcdf, 0x9aa3ab, 0x3d4349, 0xb5433c, 0x3f6ea8, 0x1f2326];
const SHOPS = [["COFFEE", 0x6f4e37], ["NOODLES", 0xd35400], ["LAUNDRY", 0x2e86de], ["PHARMACY", 0x27ae60], ["BANK", 0x1d4f9e], ["DONUTS", 0xe84393], ["GYM", 0x34495e], ["BOOKS", 0x7a4b2a], ["DENTIST", 0x1f8f8a]];
// The businesses along the public roads. Each is its own building, so a
// taco shop looks like a taco shop and the hardware store is a big orange
// box. The names are the real chains', as the crew would see them in town. d is how deep the building is; sign is [text, background, text
// colour, width, height, how high, how far it stands off the front wall].
const LOTS = [
  { model: "shop_taco", d: 10, w: 3, sign: ["FILIBERTO'S MEXICAN FOOD", "#c8231d", "#ffd23a", 9, 1.0, 4.0, 0.2], pylon: "FILIBERTO'S · 24 HRS" },
  { model: "shop_hardware", d: 16, w: 2, sign: ["THE HOME DEPOT", "#f26a1b", "#ffffff", 11, 2.0, 9.2, 2.45], pylon: "THE HOME DEPOT" },
  { model: "shop_grocery", d: 16, w: 1, sign: ["FRY'S FOOD & DRUG", "#c8231d", "#ffffff", 8, 1.5, 6.3, 3.85], pylon: "FRY'S · PHARMACY" },
  { model: "shop_grocery", d: 16, w: 1, sign: ["TARGET", "#c8231d", "#ffffff", 8, 1.5, 6.3, 3.85], pylon: "TARGET" },
  { model: "shop_strip", d: 12, w: 3, strip: ["LAUNDRY", "NAILS", "PIZZA", "DONUTS", "VAPE", "CELL REPAIR", "PHARMACY", "BARBER", "PHO", "TAX PREP"], pylon: "PLAZA" },
  { model: "shop_gas", d: 15, w: 2, sign: ["FUEL STOP", "#1d4f9e", "#ffffff", 7, 0.8, 5.45, 0.06], pylon: "REGULAR 3.49" },
  { model: "shop_auto", d: 12, w: 2, sign: ["TIRE & LUBE", "#1d4f9e", "#ffd23a", 9, 1.0, 4.75, 0.2], pylon: "TIRES · OIL CHANGE" },
  { model: "shop_coffee", d: 8, w: 2, sign: ["DRIVE-THRU COFFEE", "#1f5f4a", "#ffffff", 6, 0.8, 3.5, 0.2], pylon: "COFFEE" },
];
// Ways to live in a garden-style neighbourhood; every street leans to one.
const HOMES = [
  { model: "garden", d: 12 },
  { model: "apt_motel", d: 11 },
  { model: "apt_student", d: 14 },
  { model: "apt_modern", d: 13 },
  { model: "apt_town", d: 10 },
];
const SETBACK = 21;
const FOOTPRINTS = {}; // building name -> its bounds, measured once
const KERBSIDE = 5; // a front wall within this many metres of the kerb is at the pavement
const SIGHT = 250; // streets this close have their scenery standing (the fog ends about here)

const mats = new Map();
function mat(color, opts = {}) {
  const key = `${color}|${JSON.stringify(opts)}`;
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...opts }));
  return mats.get(key);
}
const geos = new Map();
function geo(key, make) {
  if (!geos.has(key)) geos.set(key, make());
  return geos.get(key);
}
// Boxes get softened edges unless they are thin enough to be paint or trim.
function box(w, h, d, material, shadow = true, radius) {
  const min = Math.min(w, h, d);
  const r = radius ?? (min < 0.2 ? 0 : Math.min(0.14, min * 0.22));
  const m = new THREE.Mesh(geo(`b${w},${h},${d},${r}`, () => (r ? new RoundedBoxGeometry(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d))), material);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}
function cyl(rt, rb, h, material, seg = 14) {
  const m = new THREE.Mesh(geo(`c${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg)), material);
  m.castShadow = true;
  return m;
}
function ball(r, material) {
  const m = new THREE.Mesh(geo(`s${r}`, () => new THREE.SphereGeometry(r, 18, 12)), material);
  m.castShadow = true;
  return m;
}
function plane(w, d, material) {
  const m = new THREE.Mesh(geo(`p${w},${d}`, () => new THREE.PlaneGeometry(w, d)), material);
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}
function put(parent, obj, x, y, z) {
  obj.position.set(x, y, z);
  parent.add(obj);
  return obj;
}
function seeded(seed) {
  let a = seed * 2654435761;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pickOf = (r, list) => list[Math.floor(r() * list.length)];

function textTexture(draw, w = 512, h = 128) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function signBoard(text, { bg = "#1f6b3a", fg = "#fff", w = 4, h = 1 } = {}) {
  const tex = textTexture((g, W, H) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = "rgba(255,255,255,0.85)";
    g.lineWidth = 8;
    g.strokeRect(8, 8, W - 16, H - 16);
    g.fillStyle = fg;
    g.font = "700 64px Geist, system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, W / 2, H / 2 + 4, W - 40);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
}

// Car parks and yards are the same wet tarmac as the road, less the reflections' detail.
let tarmac = null;
const wetTarmac = () => (tarmac ??= wetMaterial(new THREE.MeshStandardMaterial({ color: 0x4a4d52, roughness: 0.8 }), { damp: 0.85 }));
// ---- depots: what the transfer station and the equipment yard are made of ----
// These last the whole session and are shared by every depot street.
const depotKit = {};
const kit = (key, make) => (depotKit[key] ??= make());
function kitTexture(w, h, draw, repeat) {
  const tex = textTexture(draw, w, h);
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(...repeat);
  }
  return tex;
}
// Ribbed steel cladding.
function corrugated(colour) {
  return kit(`rib${colour}`, () => {
    const map = kit("ribs", () => kitTexture(64, 8, (g, W, H) => {
      for (let x = 0; x < W; x++) {
        const v = 150 + Math.round(105 * (0.5 + 0.5 * Math.sin((x / W) * Math.PI * 8)));
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(x, 0, 1, H);
      }
    }, [10, 1]));
    const m = new THREE.MeshStandardMaterial({ color: colour, map, roughness: 0.55, metalness: 0.35 });
    m.userData.shared = true;
    return m;
  });
}
const hazard = () => kit("hazard", () => {
  const map = kitTexture(64, 64, (g, W) => {
    g.fillStyle = "#f4c020";
    g.fillRect(0, 0, W, W);
    g.strokeStyle = "#16181a";
    g.lineWidth = 15;
    for (let i = -W; i < W * 2; i += 32) {
      g.beginPath();
      g.moveTo(i, W);
      g.lineTo(i + W, 0);
      g.stroke();
    }
  }, [1, 6]);
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.6 });
  m.userData.shared = true;
  return m;
});
const chainLink = () => kit("fence", () => {
  const map = kitTexture(64, 64, (g, W) => {
    g.clearRect(0, 0, W, W);
    g.strokeStyle = "#ffffff";
    g.lineWidth = 5;
    for (const [a, b, c, d] of [[0, 0, W, W], [W, 0, 0, W], [-W / 2, W / 2, W / 2, W * 1.5], [W / 2, -W / 2, W * 1.5, W / 2], [W / 2, W * 1.5, W * 1.5, W / 2], [-W / 2, W / 2, W / 2, -W / 2]]) {
      g.beginPath();
      g.moveTo(a, b);
      g.lineTo(c, d);
      g.stroke();
    }
  }, [1, 1]);
  const m = new THREE.MeshStandardMaterial({ map, color: 0xaab2b8, alphaTest: 0.4, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.45 });
  m.userData.shared = true;
  return m;
});
// A run of chain-link, `len` metres long, standing on the ground.
function fencePanel(len, h = 2.6) {
  const g = new THREE.PlaneGeometry(len, h);
  const uv = g.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * len) / 0.7, (uv.getY(k) * h) / 0.7);
  const m = new THREE.Mesh(g, chainLink());
  m.userData.merged = true;
  return m;
}
// Looking into a working bay: a lit floor, a back wall, what is piled inside.
const bayInside = (what) => kit(`bay-${what}`, () => {
  const map = kitTexture(512, 384, (g, W, H) => {
    const wall = g.createLinearGradient(0, 0, 0, H);
    wall.addColorStop(0, "#0d0f10");
    wall.addColorStop(0.55, "#3a3327");
    wall.addColorStop(1, "#6b5a3c");
    g.fillStyle = wall;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = "rgba(0,0,0,0.35)";
    g.lineWidth = 3;
    for (let x = 32; x < W; x += 64) g.strokeRect(x, -4, 64, H * 0.62);
    g.fillStyle = "#857252";
    g.fillRect(0, H * 0.62, W, H * 0.38);
    for (const x of [96, 256, 416]) {
      const lamp = g.createRadialGradient(x, 26, 2, x, 60, 150);
      lamp.addColorStop(0, "rgba(255,236,190,1)");
      lamp.addColorStop(0.12, "rgba(255,214,150,0.55)");
      lamp.addColorStop(1, "rgba(255,200,120,0)");
      g.fillStyle = lamp;
      g.fillRect(x - 160, 0, 320, 260);
    }
    if (what === "tip") {
      // The tipping floor: a hill of bags and broken furniture.
      const heap = ["#23262a", "#3b3f44", "#5a4632", "#2f4a28", "#6b6f75", "#7a5a3a", "#1b1d20", "#8a7f6a"];
      for (let i = 0; i < 150; i++) {
        const x = Math.random() * W;
        const top = H * (0.9 - 0.42 * Math.exp(-(((x - W * 0.56) / (W * 0.3)) ** 2)));
        const y = top + Math.random() * (H - top);
        g.fillStyle = heap[i % heap.length];
        g.beginPath();
        g.ellipse(x, y, 16 + Math.random() * 24, 12 + Math.random() * 16, Math.random() * 3, 0, Math.PI * 2);
        g.fill();
      }
    } else {
      // A service bay: a trailer on stands, a tool chest, a tyre rack.
      g.fillStyle = "#1c1f21";
      g.fillRect(120, H * 0.5, 270, 20);
      g.fillStyle = "#4f7a22";
      g.fillRect(120, H * 0.3, 270, H * 0.2);
      g.fillStyle = "#101214";
      for (const x of [170, 340]) {
        g.beginPath();
        g.arc(x, H * 0.62, 30, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = "#b3261e";
      g.fillRect(30, H * 0.52, 62, H * 0.22);
      g.fillStyle = "#16181a";
      for (let i = 0; i < 4; i++) g.fillRect(424, H * 0.3 + i * 34, 64, 24);
    }
  });
  return dimmer(new THREE.MeshBasicMaterial({ map }), 0.5, 1.25);
});
const shutter = () => kit("shutter", () => {
  const map = kitTexture(8, 64, (g, W, H) => {
    for (let y = 0; y < H; y++) {
      const v = 120 + Math.round(70 * (0.5 + 0.5 * Math.sin((y / H) * Math.PI * 16)));
      g.fillStyle = `rgb(${v},${v + 4},${v + 8})`;
      g.fillRect(0, y, W, 1);
    }
  }, [1, 3]);
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0.4 });
  m.userData.shared = true;
  return m;
});
// A depot's own signs: dark boards with lit neon lettering, like the game's menus.
function depotSign(text, w, h, colour = "#19e3ff") {
  const material = kit(`sign-${text}-${colour}-${Math.round((w / h) * 10)}`, () => {
    const W = 1024, H = Math.max(64, Math.round((1024 * h) / w));
    const map = kitTexture(W, H, (g) => {
      g.fillStyle = "#12081f";
      g.fillRect(0, 0, W, H);
      g.strokeStyle = colour;
      g.lineWidth = Math.max(6, H * 0.05);
      g.strokeRect(g.lineWidth, g.lineWidth, W - g.lineWidth * 2, H - g.lineWidth * 2);
      g.fillStyle = colour;
      g.shadowColor = colour;
      g.shadowBlur = H * 0.16;
      g.font = `400 ${Math.round(H * 0.5)}px "Montserrat Heavy", Geist, system-ui, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, W / 2, H / 2 + H * 0.04, W - H * 0.5);
    });
    return dimmer(new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }), 0.8, 1.35);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
}
const litWindow = () => kit("window", () => {
  const m = new THREE.MeshStandardMaterial({ color: 0x3a342a, emissive: 0xffd09a, emissiveIntensity: 0.1, roughness: 0.2 });
  m.userData.shared = true;
  glows.push({ material: m, day: 0.1, night: 2.2 });
  return m;
});
const CONTAINER_PAINT = [0x598227, 0x598227, 0x7eb141, 0x2f5f8a, 0x8a4b2a, 0x4a4f55];

// A street lamp's head: barely on by day, bright enough to bloom at night.
let head = null;
function lampHead() {
  if (!head) {
    head = new THREE.MeshStandardMaterial({ color: 0xffe0a8, emissive: 0xffc070, emissiveIntensity: 0.2 });
    // A lamp head is a few pixels from mid-distance, and a few bright pixels
    // flicker as they cross the pixel grid (and the bloom flickers with
    // them). Its halo is soft and steady, so out there the halo carries it.
    head.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - 0.85 * smoothstep(30.0, 75.0, length(vViewPosition));");
    };
    glows.push({ material: head, day: 0.2, night: 3.4 });
  }
  return head;
}

// Materials whose windows light up after dark.
const nightMats = new Set();

// A building: photo facade on the four walls (windows that light up after
// dark), a plain roof.
function facadeBlock(kind, r, w, h, d) {
  const id = pickOf(r, FACADES[kind]);
  const ends = surface(id, d, h, { lit: nightMats });
  const sides = surface(id, w, h, { lit: nightMats });
  const roof = mat(0x45484d);
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [ends, ends, roof, roof, sides, sides]);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

const arrows = new Map();
function arrowTexture(turn) {
  if (arrows.has(turn)) return arrows.get(turn);
  const tex = textTexture((g, W, H) => {
    g.fillStyle = "#fff";
    if (turn === 0) {
      g.fillRect(52, 96, 24, 150);
      g.beginPath();
      g.moveTo(64, 10);
      g.lineTo(22, 104);
      g.lineTo(106, 104);
      g.fill();
    } else {
      if (turn > 0) {
        g.translate(W, 0);
        g.scale(-1, 1);
      }
      g.fillRect(70, 100, 24, 146);
      g.fillRect(44, 100, 50, 24);
      g.beginPath();
      g.moveTo(6, 112);
      g.lineTo(54, 66);
      g.lineTo(54, 158);
      g.fill();
    }
  }, 128, 256);
  arrows.set(turn, tex);
  return tex;
}

const easeOut = (t) => 1 - (1 - t) ** 3;
// How much larger than life the loader is drawn, to read from the chase camera.
const CREW = 1.6;
const smooth = (x) => x * x * (3 - 2 * x);

// What each truck on screen has of its own: the rig and what is in its
// trailer, the chase camera behind it and the route drawn ahead of it.
// World reads and writes these on the truck in hand (this.cur), so the code
// for one truck draws any of them.
const OWN = ["sim", "rig", "trailerSize", "trailerHeading", "lean", "camHeading", "cargo", "lastFill", "pouring", "cam", "camBack", "shake", "pace", "surge", "rush", "camera", "ribbon"];
const truckState = (team, paint = false) => ({ team, paint, trailerSize: null, trailerHeading: null, lean: 0, camHeading: null, cargo: [], lastFill: 0, pouring: [], cam: null, camBack: 18, shake: 0, pace: null, surge: 0, rush: 0 });

// Split screen draws the town once per view, so all of them together get
// fewer pixels than one full-screen view (and no contact shading).
const SPLIT_BUDGET = 1.25e6;
// Split, each view's mirror is redrawn once in this many frames, taking turns.
const SPLIT_MIRROR_EVERY = 4;

export class World {
  constructor(canvas) {
    this.cur = truckState(0);
    this.trucks = [this.cur];
    this.views = 1;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 1.5, 700);
    this.sky = new Sky(this.scene);

    // Soft all-round light for the matte surfaces, and the passes that give
    // the render its depth: contact shading where things meet, and a gentle
    // glow on lamps and headlights.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromEquirectangular(skyTexture).texture;
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) }));
    // Only the buffer the town is drawn into needs smoothed edges. The other
    // is written by full-screen passes, where resolving four samples a pixel
    // after each one cost more than the passes themselves.
    this.composer.renderTarget1.samples = 0;
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.ao = new GTAOPass(this.scene, this.camera, 1, 1);
    this.ao.output = GTAOPass.OUTPUT.Default;
    this.ao.blendIntensity = 0.75;
    this.ao.updateGtaoMaterial({ radius: 1.1, thickness: 1, distanceExponent: 1, scale: 1, samples: 8, distanceFallOff: 1 });
    this.ao.updatePdMaterial({ radius: 4, rings: 2, samples: 8 });
    // Contact shading is soft by nature: working it out at half size costs a
    // quarter as much and looks the same.
    const aoSize = this.ao.setSize.bind(this.ao);
    this.ao.setSize = (w, h) => aoSize(Math.ceil(w / 2), Math.ceil(h / 2));
    // It reads the depth the main render just wrote, rather than drawing the
    // whole town a second time to find it. The composer's two buffers take
    // turns, so each frame it is pointed at the one just drawn.
    this.ao.setGBuffer(this.composer.renderTarget2.depthTexture);
    const aoRender = this.ao.render.bind(this.ao);
    this.ao.render = (renderer, writeBuffer, readBuffer, ...rest) => {
      this.ao.gtaoMaterial.uniforms.tDepth.value = this.ao.pdMaterial.uniforms.tDepth.value = readBuffer.depthTexture;
      aoRender(renderer, writeBuffer, readBuffer, ...rest);
    };
    this.composer.addPass(this.ao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.2, 0.45, 1.6);
    // The pass as shipped ends by adding the glow onto the whole picture, a
    // full-screen pass of its own. This stops one step short and leaves the
    // glow in a small buffer for the final pass to add as it goes.
    this.bloom.render = (renderer, writeBuffer, readBuffer) => {
      const b = this.bloom;
      const quad = b._fsQuad;
      const autoClear = renderer.autoClear;
      renderer.getClearColor(b._oldClearColor);
      const alpha = renderer.getClearAlpha();
      renderer.autoClear = false;
      renderer.setClearColor(b.clearColor, 0);
      const draw = (material, target) => {
        quad.material = material;
        renderer.setRenderTarget(target);
        renderer.clear();
        quad.render(renderer);
      };
      b.highPassUniforms.tDiffuse.value = readBuffer.texture;
      b.highPassUniforms.luminosityThreshold.value = b.threshold;
      draw(b.materialHighPassFilter, b.renderTargetBright);
      let input = b.renderTargetBright;
      for (let i = 0; i < b.nMips; i++) {
        const blur = b.separableBlurMaterials[i];
        blur.uniforms.colorTexture.value = input.texture;
        blur.uniforms.direction.value = UnrealBloomPass.BlurDirectionX;
        draw(blur, b.renderTargetsHorizontal[i]);
        blur.uniforms.colorTexture.value = b.renderTargetsHorizontal[i].texture;
        blur.uniforms.direction.value = UnrealBloomPass.BlurDirectionY;
        draw(blur, b.renderTargetsVertical[i]);
        input = b.renderTargetsVertical[i];
      }
      b.compositeMaterial.uniforms.bloomStrength.value = b.strength;
      b.compositeMaterial.uniforms.bloomRadius.value = b.radius;
      b.compositeMaterial.uniforms.bloomTintColors.value = b.bloomTintColors;
      draw(b.compositeMaterial, b.renderTargetsHorizontal[0]);
      renderer.setClearColor(b._oldClearColor, alpha);
      renderer.autoClear = autoClear;
    };
    this.composer.addPass(this.bloom);
    // Last of all: to screen colours, with the grade, the speed blur and the
    // sun's shafts (fx.js). The HUD is page content over the canvas and is untouched.
    this.final = new FinalPass();
    this.final.uniforms.tBloom.value = this.bloom.renderTargetsHorizontal[0].texture;
    this.composer.addPass(this.final);
    // The town upside down, for the wet road to show (full quality only).
    this.mirror = new Mirror();
    this.mirrors = [this.mirror]; // one for each view
    this.camera.layers.enable(1); // layer 1 is what the mirror leaves out

    this.ground = plane(5000, 5000, groundMaterial(grassMaps));
    this.ground.position.y = -0.05;
    this.scene.add(this.ground);

    this.ribbon = this.buildRibbon();
    this.sparks = new Sparks(this.scene);
    this.pace = null; // the truck's speed, smoothed, and how fast that is changing
    this.surge = 0;
    this.rush = 0; // 0 to 1: how much the picture streaks with speed

    this.blocks = new Map(); // street key -> its standing scenery
    this.town = null;
    this.areas = new Map(); // segment -> { group, bins, obstacles, signs, seg }; keyed by the object, since a new shift reuses ids
    // A town several crews share draws each street's contents once, in the
    // street's own frame (streets), and each crew's lights, route boards and
    // traffic in the frame it is driving (lanes).
    this.streets = new Map(); // street key -> what is on it
    this.lanes = new Map(); // a crew's segment -> its own things on that street
    this.gotBy = new Map(); // pickup id -> the team that took it
    this.flying = [];
    this.rig = this.buildTruck();
    this.scene.add(this.rig.group);
    this.trailerSize = null;
    this.trailerHeading = null;
    this.lean = 0;
    this.camHeading = null;
    this.cargo = []; // what has been loaded, sitting in the trailer
    this.lastFill = 0;
    this.pouring = []; // cargo on its way out of the trailer at the transfer station
    this.cam = null;
    this.camBack = 18;
    this.shake = 0;

    this.quality = 0;
    this.suns = [this.sky.sun]; // one for each view
    this.frustum = new THREE.Frustum();
    this.viewProj = new THREE.Matrix4();
    this.resize();
    addEventListener("resize", () => this.resize());
  }

  // 0 is everything on; 1 drops contact shading, the mirrored town in the
  // wet road and the sun's shafts, and renders at screen pixels; 2 also
  // drops shadows, the whole glow-and-grade chain, the lit air under the
  // lamps and a quarter of the resolution.
  // The town behind the lobby card: mostly hidden, so it skips contact
  // shading and is drawn with fewer pixels.
  setAttract(on) {
    if (this.attract === on) return;
    this.attract = on;
    this.setQuality(this.quality);
  }

  setQuality(q) {
    this.quality = q;
    this.ao.enabled = q === 0 && !this.attract && this.views === 1;
    for (const m of this.mirrors) m.on = q < 2;
    lampFxMaterials.cone.visible = q < 2;
    for (const sun of this.suns) sun.castShadow = q < 2;
    this.resize();
  }

  // How many views side by side: 1 (Friendly) or one per truck (VS).
  // Split, each view has its own sun, shadowing the streets round its own
  // truck; only the view being drawn has its sun on, and the views take
  // turns to have their shadows redrawn, so the town's shadows cost a frame
  // what one view's do.
  setViews(n) {
    if (this.views === n) return;
    this.views = n;
    while (this.mirrors.length < n) this.mirrors.push(new Mirror());
    for (const sun of this.suns.splice(1)) this.scene.remove(sun, sun.target);
    const main = this.sky.sun;
    for (let i = 1; i < n; i++) {
      const sun = new THREE.DirectionalLight(0xffffff, 0);
      sun.shadow.mapSize.copy(main.shadow.mapSize);
      Object.assign(sun.shadow.camera, { left: main.shadow.camera.left, right: main.shadow.camera.right, top: main.shadow.camera.top, bottom: main.shadow.camera.bottom, near: main.shadow.camera.near, far: main.shadow.camera.far });
      sun.shadow.bias = main.shadow.bias;
      this.scene.add(sun, sun.target);
      this.suns.push(sun);
    }
    for (const sun of this.suns) sun.shadow.autoUpdate = n === 1;
    this.setQuality(this.quality);
  }

  resize() {
    // Each quality has a budget of pixels to shade, so a full-screen retina
    // window costs no more than a small one.
    const views = this.views ?? 1;
    const budget = Math.min([2.6e6, 1.6e6, 0.9e6][this.quality ?? 0], this.attract ? 1.5e6 : Infinity, views > 1 ? SPLIT_BUDGET : Infinity);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5, Math.sqrt(budget / (innerWidth * innerHeight))));
    this.renderer.setSize(innerWidth, innerHeight, false);
    // Each view is a slice of the screen; the post chain is sized to one.
    const w = innerWidth / views;
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, innerHeight);
    const ratio = this.renderer.getPixelRatio();
    stripeRes.value.set(w * ratio, innerHeight * ratio);
    for (const m of this.mirrors ?? [this.mirror]) m.setSize((w * ratio) / 2.5, (innerHeight * ratio) / 2.5); // it is only ever seen blurred
    this.final.uniforms.uAspect.value = w / innerHeight;
    for (const t of this.trucks) {
      t.camera.aspect = w / innerHeight;
      t.camera.updateProjectionMatrix();
    }
  }

  // The route ahead, drawn on the road: from the truck, into the lane for
  // the next turn, and round the corner onto the street beyond.
  buildRibbon() {
    const POINTS = 44;
    const ribbonGeo = new THREE.BufferGeometry();
    ribbonGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(POINTS * 2 * 3), 3));
    const fade = new Float32Array(POINTS * 2 * 4);
    const index = [];
    for (let i = 0; i < POINTS; i++) {
      const a = Math.min(1, i / 4) * Math.min(1, (POINTS - 1 - i) / 12) * 0.78;
      for (const k of [0, 1]) fade.set([1, 1, 1, a], (i * 2 + k) * 4);
      if (i < POINTS - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    ribbonGeo.setAttribute("color", new THREE.BufferAttribute(fade, 4));
    ribbonGeo.setIndex(index);
    const ribbon = new THREE.Mesh(ribbonGeo, new THREE.MeshBasicMaterial({ color: PAL.route, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    ribbon.frustumCulled = false;
    ribbon.renderOrder = 1;
    ribbon.layers.set(1);
    this.scene.add(ribbon);
    return ribbon;
  }

  // One truck per crew, each in its team's colours when `paint` is on (VS).
  // Friendly is truck 0 alone, unpainted, exactly as it always was.
  setTrucks(n, paint) {
    while (this.trucks.length > n) this.dropTruck(this.trucks.pop());
    const was = this.cur;
    for (let i = 0; i < n; i++) {
      let t = this.trucks[i];
      if (t && t.paint === paint) continue;
      if (t) this.dropTruck(t, true);
      else {
        t = this.trucks[i] = truckState(i);
        t.camera = new THREE.PerspectiveCamera(50, this.trucks[0].camera.aspect, 1.5, 700);
        t.camera.layers.enable(1);
        this.cur = t;
        t.ribbon = this.buildRibbon();
      }
      Object.assign(t, truckState(i, paint), { camera: t.camera, ribbon: t.ribbon, sim: t.sim });
      this.cur = t;
      t.rig = this.buildTruck(i);
      this.scene.add(t.rig.group);
    }
    this.cur = was;
  }

  // Take a truck off the street (keep: its camera and route stay for a repaint).
  dropTruck(t, keep = false) {
    for (const p of t.pouring) this.scene.remove(p.puller);
    t.rig.loader.group.removeFromParent(); // in case they were off the truck
    this.discard(t.rig.group);
    if (!keep) this.discard(t.ribbon);
  }

  // ---- truck and trailer ----

  // A white crew-cab pickup, Ally Waste on the front doors. It faces -z.
  buildTruck(team = 0) {
    const paint = this.cur.paint;
    const colour = TEAMS[team].hex;
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);
    const W = TRUCK.halfW * 2 - 0.1;
    body.add(model("pickup"));

    // The door mark: the green leaf, the name, and a fleet number by the mirror.
    const logo = textTexture((g, CW, CH) => {
      g.clearRect(0, 0, CW, CH);
      g.fillStyle = "#7eb141";
      g.beginPath();
      g.moveTo(60, 150);
      g.bezierCurveTo(40, 60, 130, 30, 190, 40);
      g.bezierCurveTo(190, 110, 140, 170, 60, 150);
      g.fill();
      g.strokeStyle = "#f7f8f8";
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(70, 142);
      g.quadraticCurveTo(110, 100, 170, 58);
      g.stroke();
      g.fillStyle = "#30363a";
      g.font = "700 76px Geist, system-ui, sans-serif";
      g.textBaseline = "middle";
      g.fillText("Ally Waste", 215, 100);
      g.font = "600 30px Geist, system-ui, sans-serif";
      g.fillStyle = "#59636a";
      g.fillText("118", 40, 30);
    }, 640, 192);
    const decal = new THREE.MeshStandardMaterial({ map: logo, transparent: true, roughness: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const vestMark = makeVestMark();
    for (const sx of [-1, 1]) {
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.285), decal);
      mark.rotation.y = (sx * Math.PI) / 2;
      put(body, mark, sx * (W / 2 + 0.006), 0.98, -0.5);
    }
    const beacon = put(body, box(0.7, 0.09, 0.16, mat(0xffa000, { emissive: 0xff8800, emissiveIntensity: 1 }), false), 0, 2.02, 0.1);

    const wheels = [];
    for (const z of [-1.72, 1.72]) {
      for (const sx of [-1, 1]) {
        const w = model("wheel");
        w.scale.setScalar(0.4 / 0.55);
        w.position.set(sx * (W / 2 - 0.12), 0.4, z);
        body.add(w);
        wheels.push(w);
      }
    }

    // The loader rides in the bed behind the cab and does the grabbing.
    const loader = this.buildLoader(vestMark);
    put(body, loader.group, loader.home.x, loader.home.y, loader.home.z).scale.setScalar(CREW);

    // Headlights for the 3 AM start.
    const lampMat = builtMaterials.lamp;
    const spot = new THREE.SpotLight(0xfff0d0, 0, 90, 0.55, 0.6, 1.2);
    spot.position.set(0, 1.2, -2.5);
    spot.target.position.set(0, 0, -30);
    body.add(spot, spot.target);

    // Neon under the sills, and a halo on every lamp.
    const under = groundGlow(underTexture, colour, 6, 9.6, 0.14, 1.9);
    under.position.y = 0.045;
    group.add(under);
    // A team's truck wears its colour: a band down each side under the door
    // mark, and a light bar on the roof.
    if (paint) {
      const accent = new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: 0.35, roughness: 0.35 });
      accent.userData.owned = true;
      for (const sx of [-1, 1]) put(body, box(0.03, 0.16, 4.3, accent, false), sx * (W / 2 + 0.012), 0.74, 0.1);
      put(body, box(1.36, 0.04, 0.9, accent, false), 0, 1.99, 0.62);
    }
    // (The truck hides its own reflection: only its lights are in the mirror.)
    body.traverse((o) => o.isMesh && o.layers.set(1));
    body.add(glowPoints([[-0.76, 1.05, -2.76, 0xfff0d2, 2.2], [0.76, 1.05, -2.76, 0xfff0d2, 2.2], [-0.9, 1.15, 2.72, 0xff2a16, 1.1], [0.9, 1.15, 2.72, 0xff2a16, 1.1]], 0.2));

    // The trailer pivots at the hitch.
    const trailer = new THREE.Group();
    trailer.position.set(0, 0, TRUCK.back + 0.2);
    group.add(trailer);
    return { group, body, wheels, loader, beacon, lampMat, spot, trailer, bed: null, trailerWheels: [], load: null, loadH: 0, wall: 1.2 };
  }

  // The second person on the truck (see shared/crew.js).
  buildLoader(logo) {
    return buildCrewFigure(logo);
  }

  // An open-top dump trailer; its length follows the yards it holds.
  buildTrailer(size) {
    const pivot = this.rig.trailer;
    for (const c of [...pivot.children]) pivot.remove(c);
    const len = TRAILER_LENGTH[size];
    const wall = 1.2 + (size - 14) * 0.03;
    const t = new THREE.Group();
    t.position.set(0, 0, TRUCK.hitch - 0.2 + len / 2);
    pivot.add(t);
    this.rig.bed = t;
    const shell = model(`trailer_${size}`);
    t.add(shell);
    const paint = this.cur.paint && TEAMS[this.cur.team];
    const label = signBoard(`${size} YD`, paint ? { bg: paint.colour, fg: "#0b0f0c", w: 1.3, h: 0.4 } : { bg: "#222e18", fg: "#daecc8", w: 1.3, h: 0.4 });
    put(t, label, 0.68, 1.1 + wall - 0.3, len / 2 + 0.005);
    this.rig.trailerWheels = [];
    const axles = size >= 30 ? [-0.6, 0.6] : size >= 20 ? [0, 0.9] : [0.3];
    for (const z of axles) {
      for (const sx of [-1, 1]) {
        const w = model("wheel");
        w.scale.setScalar(0.45 / 0.55);
        this.rig.trailerWheels.push(put(t, w, sx * 1.05, 0.45, len / 2 - 1.6 + z));
      }
    }
    // Neon under the trailer too; tail lights with a halo, and a bigger
    // flare over them while the truck is slowing.
    const under = groundGlow(underTexture, TEAMS[this.cur.team].hex, 6, len + 4, 0.14, 1.9);
    under.position.y = 0.045;
    t.add(under);
    // Trimmed along the top of both walls in the team's colour.
    if (paint) {
      const trim = new THREE.MeshStandardMaterial({ color: paint.hex, emissive: paint.hex, emissiveIntensity: 0.35, roughness: 0.35 });
      trim.userData.owned = true;
      const edge = new THREE.Box3().setFromObject(shell);
      for (const sx of [-1, 1]) put(t, box(0.04, 0.3, len - 0.4, trim, false), sx * (edge.max.x + 0.02), edge.max.y - 0.2, 0);
      put(t, box(edge.max.x * 2, 0.12, 0.12, trim, false), 0, edge.max.y - 0.06, len / 2 - 0.02);
    }
    t.traverse((o) => o.isMesh && o.layers.set(1));
    const tails = [-1, 1].map((sx) => [sx * 1.08, 0.98, len / 2 + 0.06]);
    t.add(glowPoints(tails.map((p) => [...p, 0xff2a16, 1.5]), 0.25));
    this.rig.brake = glowPoints(tails.map((p) => [...p, 0xff3a20, 3.6]), 0.5);
    t.add(this.rig.brake);
    // What gets loaded sits here: the actual couch, fridge or bags.
    this.cargo = [];
    this.rig.bedLength = len;
    this.rig.wall = wall;
    this.trailerSize = size;
  }

  // ---- areas ----

  // A street's standing scenery: road, markings, pavements, buildings, the
  // people on them. It is laid out northbound/eastbound and seeded by the
  // street, so it is the same whichever way the truck comes, and it can be
  // built long before the truck gets there.
  buildBlock(e, sim, swap = e.swap ?? sim.swapSize) {
    const r = seeded([...e.key].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 100000, 7));
    const group = new THREE.Group();
    const origin = sim.node(e);
    group.position.set(origin.x, 0, origin.z);
    group.rotation.y = e.o === "h" ? -Math.PI / 2 : 0;
    const at = (obj, x, s, y = 0) => put(group, obj, x, y, -s);
    const L = e.L;
    const stage = e.stage;
    const H = ROAD.half;

    // Slightly glossy asphalt, so signs and lamps streak across it at night.
    // The strip runs through the junction square at each end.
    at(plane(H * 2, L + H * 2, wetMaterial(surface("Asphalt012", H * 2, L + H * 2, { roughness: 0.58, color: 0x74777c }))), 0, L / 2, e.o === "h" ? 0.004 : 0.002);

    // Two-way, one wide lane each way: a double yellow down the middle and
    // solid white at the kerbs.
    const run = L - H * 2 - 12; // between the two stop lines
    const white = new Stripes(0xf1f1ee);
    const yellow = new Stripes(0xe9c44a);
    for (const x of [-0.22, 0.22]) yellow.add(x, L / 2, 0.011, 0.16, run);
    for (const x of [-(H - 0.3), H - 0.3]) white.add(x, L / 2, 0.011, 0.14, run);
    white.add(H / 2, L - H - 5.5, 0.011, H - 0.6, 0.5);
    white.add(-H / 2, H + 5.5, 0.011, H - 0.6, 0.5);
    for (const lines of [white, yellow]) at(lines.mesh(), 0, 0);

    const walkW = stage === "urban" ? 4.5 : 2.6;
    for (const sx of [-1, 1]) {
      const paving = new THREE.Mesh(new THREE.BoxGeometry(walkW, 0.16, L - H * 2), surface("PavingStones070", walkW, L - H * 2));
      paving.receiveShadow = true;
      at(paving, sx * (H + walkW / 2), L / 2, 0.08);
      at(box(0.25, 0.22, L - H * 2, mat(0xe8e6df), false), sx * (H + 0.12), L / 2, 0.11);
    }
    if (stage === "urban" || e.kind === "commute") {
      for (const s of [H + 2.6, L - H - 2.6]) for (let i = -(H - 1); i <= H - 1; i += 1.2) at(box(0.6, 0.02, 3, mat(0xf4f4f4), false), i, s, 0.012);
    }

    const walkers = [];
    if (e.kind === "area") {
      // People out on the pavement, going about their day.
      const n = 2 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) {
        const sx = r() < 0.5 ? -1 : 1;
        const s = SETBACK + r() * (L - SETBACK * 2);
        const mesh = at(this.person(r), sx * (H + walkW * 0.6), s, 0.16);
        walkers.push({ mesh, s, dir: r() < 0.5 ? -1 : 1, pace: 1 + r() * 0.6, phase: r() * 6 });
      }
    }

    this.areaLength = L;
    this.fronts = [];
    this.lampSpots = []; // where this street's lamp heads are
    this.verges = []; // strips of it to plant
    // The dressing added on top of the old layout draws its own dice, so
    // the streets themselves are laid out exactly as they always were.
    this.r2 = seeded([...e.key].reduce((n, ch) => (n * 37 + ch.charCodeAt(0)) % 100000, 11));
    if (e.kind === "transfer") this.buildTransfer(at, L);
    else if (e.kind === "yard") this.buildYard(at, L, swap);
    else if (e.kind === "commute") this.buildCommute(at, L, r);
    else if (stage === "garden") this.buildGarden(at, L, r);
    else if (stage === "luxury") this.buildLuxury(at, L, r);
    else this.buildUrban(at, L, r);

    // The street's name, at each end for whoever turns in.
    const post = mat(0x6b7178, { metalness: 0.5, roughness: 0.4 });
    for (const [sx, s, turn] of [[1, SETBACK + 2, 0], [-1, L - SETBACK - 2, Math.PI]]) {
      at(box(0.15, 4.4, 0.15, post), sx * (H + 1.6), s, 2.2);
      at(signBoard(e.name, { w: 3.4, h: 0.8 }), sx * (H + 1.6), s, 4.2).rotation.y = turn;
    }
    // Nothing here moves but the people, so the rest is folded into a few
    // big meshes and its transforms are worked out once.
    mergeStatic(group, walkers.map((w) => w.mesh));
    group.updateMatrixWorld(true);
    group.traverse((obj) => (obj.matrixAutoUpdate = false));
    for (const w of walkers) w.mesh.traverse((obj) => (obj.matrixAutoUpdate = true));
    // What the lamps do to the night, and the planting: a few meshes for the whole street.
    const plants = this.verges.length ? plantVerges(this.r2, this.verges) : [];
    for (const extra of [...lampFx(this.lampSpots), ...plants]) {
      extra.matrixAutoUpdate = false;
      group.add(extra);
      extra.updateMatrixWorld(true);
    }
    this.lampSpots = this.verges = null;
    // Small things have no place in the mirrored town (see wet.js): people,
    // plants, and any loose piece of scenery under a couple of metres across.
    for (const small of [...plants, ...walkers.map((w) => w.mesh)]) small.traverse((o) => o.layers.set(1));
    for (const o of group.children) {
      if (!o.isMesh || o.isInstancedMesh || o.userData.merged) continue;
      o.geometry.boundingSphere ?? o.geometry.computeBoundingSphere();
      if (o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) < 2.2) o.layers.set(1);
    }
    this.scene.add(group);
    const fronts = this.fronts;
    this.fronts = null;
    // Its extent, a little generous (shadows fall in from just out of shot).
    const bounds = new THREE.Box3().setFromObject(group).expandByScalar(24);
    return { group, walkers, L, swap, fronts, bounds, x: origin.x + (e.o === "h" ? L / 2 : 0), z: origin.z - (e.o === "h" ? 0 : L / 2) };
  }

  // What changes with each drive along a street: the pickups, what is in the
  // way, the stoplight and the route boards, laid out the way the truck faces.
  // In a shared town it comes in two parts: "town", what is on the street,
  // drawn once in the street's own frame (seg is then the street seen
  // northbound or eastbound, see streetFrame); and "lane", one crew's own
  // stoplight, route boards and traffic, in the frame it is driving. `priv`
  // holds what only that crew's view shows.
  buildArea(seg, part = "all") {
    const r = seeded(seg.id + 17);
    const group = new THREE.Group();
    group.position.set(seg.origin.x, 0, seg.origin.z);
    group.rotation.y = -seg.heading;
    const at = (obj, x, s, y = 0) => put(group, obj, x, y, -s);
    const priv = part === "lane" ? put(group, new THREE.Group(), 0, 0, 0) : group;
    const own = (obj, x, s, y = 0) => put(priv, obj, x, y, -s);
    const town = part !== "lane";
    const lane = part !== "town";
    const L = seg.L;
    const H = ROAD.half;
    if (lane && !seg.roads[1]) own(box(H * 2 + 6, 0.22, 0.4, mat(0xe8e6df), false), 0, L + H + 0.2, 0.11);
    const light = lane && seg.kind === "commute" ? this.buildLight(own, L) : null;
    const post = mat(0x6b7178, { metalness: 0.5, roughness: 0.4 });

    if (town && seg.hazard === "closed") {
      const stripe = textTexture((g, W, H) => {
        for (let i = -H; i < W; i += 64) {
          g.fillStyle = (i / 64) % 2 ? "#ffffff" : "#ff6a00";
          g.beginPath();
          g.moveTo(i, 0);
          g.lineTo(i + 32, 0);
          g.lineTo(i + 32 + H, H);
          g.lineTo(i + H, H);
          g.fill();
        }
      }, 512, 64);
      const bar = new THREE.MeshStandardMaterial({ map: stripe });
      for (let s = 30; s < L - 20; s += 22) {
        at(box(5.5, 0.5, 0.2, bar), -5.25, s, 1.0);
        at(box(0.15, 1.0, 0.15, post), -7.25, s, 0.5);
        at(box(0.15, 1.0, 0.15, post), -3.25, s, 0.5);
      }
      at(signBoard(seg.note || "DETOUR", { bg: "#ff6a00", w: 5, h: 0.9 }), -5.25, H + 4, 2.4);
    }
    if (town && seg.hazard === "traffic") {
      at(signBoard(seg.note || "SLOW", { bg: "#ff6a00", w: 5, h: 0.9 }), -(H + 1.4), H + 4, 2.6);
      // Oncoming cars queue well clear of anything waiting on that kerb.
      for (let s = 30; s < L - 20; s += 34 + r() * 16) if (!seg.bins.some((b) => b.side < 0 && Math.abs(b.s - s) < 24)) at(this.car(r(), { lit: true }), -3.2, s).rotation.y = Math.PI;
    }

    const bins = new Map();
    // What was loaded (or logged) on an earlier pass is gone.
    // A valet stop's door is set into the front of the building it serves.
    for (const b of town ? seg.bins : []) if (b.state !== "got" && b.state !== "skipped") bins.set(b.id, at(buildPickup(b, b.kind === "valet" ? this.frontAt(seg, b) : null), b.side * ROAD.binX, b.s, 0.16));
    // A leveling run says what each dumpster wants: bags taken off, or dropped in.
    const tags = new Map();
    for (const b of town ? seg.bins : []) {
      if (!b.level || !bins.has(b.id)) continue;
      const take = b.level.role === "take";
      const text = `${take ? "GRAB" : "DROP"} ${b.level.bags} BAG${b.level.bags === 1 ? "" : "S"}`;
      tags.set(b.id, at(signBoard(text, { bg: take ? "#c2410c" : "#1d4ed8", w: 3, h: 0.7 }), b.side * ROAD.binX, b.s, 3.7));
    }
    // A ring on the road around each pickup: touch it with the truck and the
    // loader can reach. It lights up when the truck is in range.
    const rings = new Map();
    // Sized so that the truck is in reach exactly when its side touches the
    // ring: the rule measures to the truck's centre, the eye to its edge.
    const R = ROAD.binX - ROAD.reach - TRUCK.halfW;
    for (const b of town ? seg.bins : []) {
      if (!bins.has(b.id) || b.kind === "excluded") continue;
      const ring = new THREE.Group();
      const line = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false });
      const wash = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, depthWrite: false });
      ring.add(new THREE.Mesh(geo("reachRing", () => new THREE.RingGeometry(R - 0.16, R, 56).rotateX(-Math.PI / 2)), line));
      ring.add(new THREE.Mesh(geo("reachWash", () => new THREE.CircleGeometry(R - 0.16, 40).rotateX(-Math.PI / 2)), wash));
      line.userData.owned = wash.userData.owned = true; // freed with the street
      ring.userData = { line, wash };
      rings.set(b.id, at(ring, b.side * ROAD.binX, b.s, 0.03));
    }
    const obstacles = new Map();
    // A crew's lane has only its own traffic: the car ahead of it on a commute leg.
    const things = part === "all" ? seg.obstacles : part === "town" ? (seg.kind === "commute" ? [] : seg.obstacles) : seg.light ? seg.obstacles : [];
    for (const o of things) {
      const mesh = this.obstacle(o, r);
      if (o.kind === "side") mesh.rotation.y = o.x < 0 ? Math.PI : 0;
      obstacles.set(o.id, at(mesh, o.x, o.s, o.kind === "ped" && Math.abs(o.x) > ROAD.half ? 0.16 : 0));
    }

    // Three boards on the far side of the junction show where the route goes.
    const signs = new THREE.Group();
    if (lane) {
      own(box(0.18, 7.2, 0.18, post), H + 3.4, L + H + 3, 3.6);
      own(signs, H + 3.4 - 2.7, L + H + 3, 0);
    }
    // Nor have the pickups, their rings and tags, or anything in the road but the cars.
    for (const list of [bins, rings, tags]) for (const o of list.values()) o.traverse((it) => it.layers.set(1));
    for (const o of things) if (!["parked car", "taxi", "delivery van"].includes(o.what)) obstacles.get(o.id)?.traverse((it) => it.layers.set(1));
    this.scene.add(group);
    return { group, priv, bins, rings, tags, obstacles, signs, signKey: "", seg, light, hazard: seg.hazard, n: seg.bins.length };
  }

  // A street of a shared town as buildArea's "town" part reads it: in its own
  // frame, northbound or eastbound, with the town's pickups and obstacles.
  streetFrame(e) {
    const dir = e.o === "h" ? 1 : 0;
    const id = [...e.key].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 100000, 3);
    return { key: e.key, edge: e, id, canon: true, L: e.L, kind: e.kind, stage: e.stage, hazard: e.hazard, note: e.note, bins: e.bins, obstacles: e.obstacles, origin: this.trucks[0].sim.node(e), heading: (dir * Math.PI) / 2, roads: [] };
  }

  // Take a street's meshes out of the scene and free what only it used.
  discard(group) {
    this.scene.remove(group);
    group.traverse((o) => {
      if (o.userData.merged) o.geometry.dispose();
      if (o.isInstancedMesh) o.dispose();
      for (const m of [o.material ?? []].flat()) {
        nightMats.delete(m);
        if (m.userData.owned) {
          for (const slot of ["map", "normalMap", "roughnessMap", "emissiveMap", "metalnessMap"]) m[slot]?.dispose();
          m.dispose();
        } else if (m.map?.isTexture && !m.userData.shared && m.isMeshBasicMaterial) m.map.dispose();
      }
    });
  }

  // Keep the scenery standing for every street within sight of the truck,
  // well before it is driven, and the live contents of the streets in play.
  stock(sim) {
    const live = new Set(sim.segments.map((seg) => seg.key));
    this.stockBlocks([sim], live);
    // Streets whose valet stop turned into plain bags once the shift's one
    // valet run was done: built again, so the door and dumpster go.
    if (sim.restocked?.size) {
      for (const [seg, area] of this.areas) {
        if (seg === sim.seg || !sim.restocked.has(seg.edge?.key)) continue;
        this.discard(area.group);
        this.areas.delete(seg);
      }
      sim.restocked.clear();
    }
    for (const seg of sim.segments) if (!this.areas.has(seg)) this.areas.set(seg, this.buildArea(seg));
    for (const [seg, area] of this.areas) {
      if (sim.segments.includes(seg)) continue;
      this.discard(area.group);
      this.areas.delete(seg);
    }
  }

  // The standing scenery near any of the trucks. `live` are the streets in play.
  stockBlocks(crews, live) {
    const near = (x, z) => Math.min(...crews.map((c) => Math.hypot(x - c.truck.wx, z - c.truck.wz)));
    // The yard shows the trailer waiting for whichever crew is heading there.
    const swapFor = (e) => e.swap ?? (crews.find((c) => c.segments.some((sg) => sg.key === e.key)) ?? crews[0]).swapSize;
    let spare = 1; // at most one distant street is built per frame
    for (const e of crews[0].edges.values()) {
      const have = this.blocks.get(e.key);
      if (have && e.kind === "yard" && live.has(e.key) && have.swap !== swapFor(e)) {
        this.discard(have.group);
        this.blocks.delete(e.key);
      }
      if (this.blocks.has(e.key)) continue;
      const o = crews[0].node(e);
      const d = near(o.x + (e.o === "h" ? e.L / 2 : 0), o.z - (e.o === "h" ? 0 : e.L / 2));
      if (live.has(e.key) || (d < SIGHT && spare-- > 0)) this.blocks.set(e.key, this.buildBlock(e, crews[0], swapFor(e)));
    }
    for (const [key, block] of this.blocks) {
      if (live.has(key) || near(block.x, block.z) < SIGHT + 50) continue;
      this.discard(block.group);
      this.blocks.delete(key);
    }
  }

  // The same for a shared town: each street in anyone's play drawn once, and
  // each crew's own things on the streets it has in play.
  stockShared(crews) {
    const live = new Set(crews.flatMap((c) => c.segments.map((seg) => seg.key)));
    this.stockBlocks(crews, live);
    const stale = new Set();
    for (const c of crews) {
      for (const key of c.restocked ?? []) stale.add(key);
      c.restocked?.clear();
    }
    for (const [key, area] of this.streets) {
      const e = area.seg.edge;
      // Gone out of play, restocked, closed or opened, or with something new on it.
      if (live.has(key) && !stale.has(key) && area.hazard === e.hazard && area.n === e.bins.length) continue;
      this.discard(area.group);
      this.streets.delete(key);
    }
    for (const key of live) if (!this.streets.has(key)) this.streets.set(key, this.buildArea(this.streetFrame(crews[0].edges.get(key)), "town"));
    const segs = new Map(crews.flatMap((c) => c.segments.map((seg) => [seg, c])));
    for (const [seg, c] of segs) if (!this.lanes.has(seg)) this.lanes.set(seg, Object.assign(this.buildArea(seg, "lane"), { team: c.team }));
    for (const [seg, lane] of this.lanes) {
      if (segs.has(seg)) continue;
      this.discard(lane.group);
      this.lanes.delete(seg);
    }
  }

  // A stoplight over the far side of the junction, and the line to stop at.
  buildLight(at, L) {
    const dark = mat(0x1d1f21);
    at(box(0.25, 7.4, 0.25, dark), ROAD.half + 1.2, L + ROAD.half + 1.5, 3.7);
    at(box(ROAD.half + 2, 0.22, 0.22, dark), ROAD.half / 2 + 0.2, L + ROAD.half + 1.5, 7.2);
    const lamps = {};
    for (const [name, color] of [["red", 0xff2a1a], ["yellow", 0xffc400], ["green", 0x2bff5a]]) {
      lamps[name] = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, emissive: color, emissiveIntensity: 0 });
    }
    for (const x of [5.25, 8.75]) {
      at(box(1, 3, 0.6, dark), x, L + ROAD.half + 1.5, 5.6);
      ["red", "yellow", "green"].forEach((name, i) => at(new THREE.Mesh(geo("lamp", () => new THREE.SphereGeometry(0.36, 14, 10)), lamps[name]), x, L + ROAD.half + 1.2, 6.55 - i * 0.95));
    }
    // The head nearest the centre line is the left-turn signal: arrows, not discs.
    at(box(1, 3, 0.6, dark), 1.75, L + ROAD.half + 1.5, 5.6);
    const signal = {};
    const leftArrow = (this.leftArrow ??= textTexture((g, W, H) => {
      g.fillStyle = "#fff";
      g.fillRect(W * 0.42, H * 0.38, W * 0.5, H * 0.24);
      g.beginPath();
      g.moveTo(W * 0.06, H * 0.5);
      g.lineTo(W * 0.5, H * 0.1);
      g.lineTo(W * 0.5, H * 0.9);
      g.fill();
    }, 128, 128));
    for (const [name, color] of [["red", 0xff2a1a], ["yellow", 0xffc400], ["green", 0x2bff5a]]) {
      const arrow = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, map: leftArrow, emissive: color, emissiveMap: leftArrow, emissiveIntensity: 0, transparent: true });
      const i = ["red", "yellow", "green"].indexOf(name);
      const face = new THREE.Mesh(geo("arrowLamp", () => new THREE.PlaneGeometry(0.86, 0.86)), arrow);
      at(face, 1.75, L + ROAD.half + 1.18, 6.55 - i * 0.95);
      signal[name] = [lamps[name], arrow];
    }
    return signal;
  }

  // A stretch of public road: strip malls behind their parking lots.
  buildCommute(at, L, r) {
    const bays = new Stripes(0xe6e6e0);
    for (const sx of [-1, 1]) {
      // One business after another, each on its own lot: parking out front,
      // a pylon sign at the kerb, the name over the door.
      const FRONT = 24; // metres from the centre line to the shopfronts
      const bag = LOTS.flatMap((lot) => Array(lot.w).fill(lot));
      let last = null;
      for (let s = SETBACK + 1; ; ) {
        let lot = pickOf(r, bag);
        if (lot === last) lot = pickOf(r, bag);
        last = lot;
        const len = this.place(at, lot.model, sx, FRONT + lot.d / 2, s, true);
        if (len === null) {
          if (lot.d > 10 && s + 14 < L - SETBACK) continue; // too long for what is left: try for something smaller
          break;
        }
        const mid = s + len / 2;
        const board = (text, bg, fg, w, h, y, out, along = mid) => {
          const sign = signBoard(text, { bg, fg, w, h });
          sign.rotation.y = (-sx * Math.PI) / 2;
          at(sign, sx * (FRONT - out), along, y);
        };
        if (lot.sign) board(...lot.sign);
        if (lot.strip) {
          for (let i = 0; i < 6; i++) {
            const [, colour] = pickOf(r, SHOPS);
            board(pickOf(r, lot.strip), `#${colour.toString(16).padStart(6, "0")}`, "#ffffff", 4.6, 0.75, 4.05, 0.3, s + len / 2 + (sx > 0 ? 1 : -1) * (i - 2.5) * 6);
          }
        }
        // The lot: tarmac, painted bays, a car or two, the pylon by the road.
        at(plane(FRONT - ROAD.half - 3.4, len + 2, wetTarmac()), sx * (ROAD.half + 3.4 + (FRONT - ROAD.half - 3.4) / 2), mid, 0.012);
        for (let k = 0; k < len - 3; k += 2.8) bays.add(sx * (ROAD.half + 6.4), s + 1.5 + k, 0.016, 4.6, 0.12);
        for (let k = 0; k < len - 6; k += 5.6) if (r() < 0.28) at(this.car(r(), { under: true }), sx * (ROAD.half + 6.4), s + 2.9 + k).rotation.y = Math.PI / 2;
        const post = mat(0x3b3f44, { metalness: 0.5, roughness: 0.4 });
        at(box(0.35, 7, 0.35, post), sx * (ROAD.half + 3.6), s + 2, 3.5);
        const pylon = signBoard(lot.pylon, { bg: lot.sign?.[1] ?? "#2f3a2a", fg: lot.sign?.[2] ?? "#ffffff", w: 3.6, h: 1.5 });
        at(pylon, sx * (ROAD.half + 3.6), s + 2, 7.2);
        s += len + 4 + r() * 3;
      }
      for (let s = SETBACK + 4; s < L - SETBACK; s += 22) this.lamp(at, sx, s);
      // A rough grass strip between the pavement and the lots.
      this.verges.push({ x0: sx > 0 ? 13.2 : -13.85, x1: sx > 0 ? 13.85 : -13.2, s0: SETBACK, s1: L - SETBACK, tufts: 1.4 });
    }
    const bayLines = bays.mesh();
    if (bayLines) at(bayLines, 0, 0);
  }

  lamp(at, sx, s) {
    const lamp = at(new THREE.Group(), sx * (ROAD.half + 0.6), s, 0.16);
    put(lamp, cyl(0.08, 0.1, 5, mat(0x3b3f44)), 0, 2.5, 0);
    put(lamp, box(1.2, 0.12, 0.3, mat(0x3b3f44)), -sx * 0.5, 5, 0);
    put(lamp, box(0.5, 0.1, 0.25, lampHead(), false), -sx * 0.9, 4.92, 0);
    this.lampSpots?.push([sx * (ROAD.half - 0.3), 5.03, -s]);
  }

  // Three-story walk-ups with outside stairs, carports and dumpster corrals.
  buildGarden(at, L, r) {
    for (const sx of [-1, 1]) {
      for (let s = SETBACK + 8; s < L - SETBACK - 8; s += 16) {
        if (r() < 0.3) at(this.car(r(), { under: true }), sx * 16, s).rotation.y = Math.PI / 2;
        if ((s - SETBACK - 8) % 32 < 16) {
          at(box(6.5, 0.2, 16, mat(0x55595e)), sx * 16, s, 3);
          for (const ds of [-7, 7]) at(box(0.15, 3, 0.15, mat(0x6b7178)), sx * 18.9, s + ds, 1.5);
        }
      }
      // Each side of a street is mostly one kind of housing, with the odd
      // different neighbour, the way a town fills in over the years.
      const main = pickOf(r, HOMES);
      for (let s = SETBACK; ; ) {
        const home = r() < 0.65 ? main : pickOf(r, HOMES);
        const len = this.place(at, home.model, sx, 21 + home.d / 2, s, true);
        if (len === null) break;
        s += len + 5 + r() * 5;
      }
      // A second row behind the first, so the blocks are built up rather
      // than a single line of buildings in front of open grass.
      for (let s = SETBACK + 6; ; ) {
        const home = r() < 0.5 ? main : pickOf(r, HOMES);
        const len = this.place(at, home.model, sx, 46 + home.d / 2, s, true);
        if (len === null) break;
        s += len + 8 + r() * 8;
      }
      for (let s = 40; s < L - 20; s += 70) {
        const corral = at(new THREE.Group(), sx * 14.3, s, 0);
        put(corral, box(0.3, 1.8, 4.5, mat(0xb8a98f)), sx * 1.5, 0.9, 0);
        put(corral, box(3, 1.8, 0.3, mat(0xb8a98f)), 0, 0.9, 2.2);
        put(corral, box(3, 1.8, 0.3, mat(0xb8a98f)), 0, 0.9, -2.2);
      }
      for (let s = 20; s < L - SETBACK; s += 22 + r() * 10) at(this.tree(r), sx * (13.3 + r()), s);
      for (let s = SETBACK + 10; s < L - SETBACK; s += 44) this.lamp(at, sx, s);
      // The verge: longer grass along the pavement's edge, and bushes and
      // flower beds in front of the buildings, clear of the corrals.
      const strip = (a, b, rest) => ({ x0: Math.min(sx * a, sx * b), x1: Math.max(sx * a, sx * b), s0: SETBACK + 1, s1: L - SETBACK - 1, ...rest });
      // Beds and bushes on the verge itself only where there is neither a carport nor a parking space.
      const corral = (x, s) => Math.abs((((s - 40) % 70) + 105) % 70 - 35) < 3.6;
      const open = (x, s) => corral(x, s) || (((s - SETBACK) % 32) + 32) % 32 < 17 || Math.abs((((s - SETBACK) % 16) + 16) % 16 - 8) < 2.6;
      this.verges.push(strip(13.25, 13.85, { tufts: 1.9, skip: corral }), strip(13.45, 14.55, { tufts: 0, features: true, skip: open }), strip(19.45, 20.5, { tufts: 1, features: true }));
    }
  }

  // Five-story interior-corridor blocks on a garage podium, close to the drive.
  buildLuxury(at, L, r) {
    for (const sx of [-1, 1]) {
      for (let s = SETBACK; ; ) {
        const len = this.place(at, r() < 0.55 ? "luxury" : "luxury_b", sx, ROAD.half + 3.2 + 8, s, true);
        if (len === null) break;
        this.dress(at, sx, s, len, "luxury");
        s += len + 4 + r() * 4;
      }
      for (let s = SETBACK + 10; ; ) {
        const len = this.place(at, r() < 0.5 ? "luxury_b" : "apt_modern", sx, ROAD.half + 3.2 + 16 + 9 + 8, s, true);
        if (len === null) break;
        s += len + 10 + r() * 10;
      }
      for (let s = SETBACK + 30; s < L - SETBACK; s += 42) this.lamp(at, sx, s);
      for (let s = SETBACK; s < L - SETBACK; s += 14) {
        const planter = at(new THREE.Group(), sx * (ROAD.half + 1.6), s, 0.16);
        put(planter, box(1.2, 0.6, 1.2, mat(0xb9b6ae)), 0, 0.3, 0);
        put(planter, cyl(0.12, 0.16, 3, mat(0x8a6b4f)), 0, 2, 0);
        put(planter, ball(1.1, mat(0x7ab46e, { roughness: 0.95 })), 0, 3.6, 0);
      }
    }
  }

  // Stand a Blender-built building beside the street, front to the road. With
  // `fromStart` the position is where it begins; it returns the length used,
  // or null when it would not fit before the junction.
  place(at, name, sx, x, s, fromStart = false) {
    const { model, length } = building(name);
    if (fromStart && s + length > this.areaLength - SETBACK) return null;
    // Where its front wall stands and how much street it runs along, for
    // anything that has to be set into that wall (a valet door).
    const box = (FOOTPRINTS[name] ??= new THREE.Box3().setFromObject(model));
    this.lastPlaced = name;
    const mid = fromStart ? s + length / 2 : s;
    this.fronts?.push({ sx, face: x + box.min.x, s0: mid + box.min.z, s1: mid + box.max.z });
    if (FLAT_ROOFS.has(name) && this.r2) this.dressRoof(name, model, box);
    if (sx < 0) model.rotation.y = Math.PI;
    at(model, sx * x, mid, 0);
    return length;
  }

  // The front wall nearest a spot on a kerb of the street being driven: how
  // far it stands behind that spot, and how far along the street to go to be
  // squarely in front of it (not at a corner or in a gap between buildings).
  // Only walls that stand at the pavement count. Null where there is none.
  frontAt(seg, b) {
    const fronts = this.blocks.get(seg.key)?.fronts;
    if (!fronts) return null;
    // Scenery is laid out northbound or eastbound; the street may be driven the other way.
    const flip = seg.canon === false;
    const s = flip ? seg.L - b.s : b.s;
    const sx = flip ? -b.side : b.side;
    let best = null;
    for (const f of fronts) {
      if (f.sx !== sx || f.face - ROAD.binX > KERBSIDE || f.s1 - f.s0 < 6) continue;
      const to = Math.min(f.s1 - 2.6, Math.max(f.s0 + 2.6, s));
      if (!best || Math.abs(to - s) < Math.abs(best.to - s)) best = { f, to };
    }
    if (!best || Math.abs(best.to - s) > 12) return null;
    return { face: best.f.face - ROAD.binX, along: (flip ? -1 : 1) * (best.to - s) };
  }

  // What stands on a flat roof: a wooden water tank on legs, more plant, a
  // mast with a red light. `model` still faces the way it was built.
  dressRoof(name, model, bounds) {
    const r = this.r2;
    if (!ROOF_SPOTS[name]) {
      // Look straight down at a few places to find the roof itself (the
      // lowest thing hit: not the top of a plant room).
      model.updateMatrixWorld(true);
      const ray = new THREE.Raycaster();
      const hits = [];
      for (const [u, v] of [[0.3, 0.25], [0.7, 0.3], [0.5, 0.5], [0.3, 0.72], [0.7, 0.75], [0.5, 0.15], [0.5, 0.86]]) {
        const x = bounds.min.x + (bounds.max.x - bounds.min.x) * u;
        const z = bounds.min.z + (bounds.max.z - bounds.min.z) * v;
        ray.set(new THREE.Vector3(x, bounds.max.y + 4, z), new THREE.Vector3(0, -1, 0));
        const hit = ray.intersectObject(model, true)[0];
        if (hit) hits.push({ x, z, y: hit.point.y });
      }
      const roof = Math.max(...hits.map((h) => h.y).filter((y) => y > bounds.max.y * 0.6));
      const low = Math.min(...hits.filter((h) => h.y > roof - 4).map((h) => h.y));
      ROOF_SPOTS[name] = hits.filter((h) => Math.abs(h.y - low) < 0.4);
    }
    const spots = [...ROOF_SPOTS[name]];
    const take = () => spots.splice(Math.floor(r() * spots.length), 1)[0];
    // Made of what the buildings are already made of, so all of it folds
    // into meshes the street has anyway; only the tanks' wood is new.
    const steel = builtMaterials.metal;
    const wood = mat(0x6b4a32, { roughness: 0.9 });
    if (spots.length && r() < 0.8) {
      const p = take();
      const tank = put(model, new THREE.Group(), p.x, p.y, p.z);
      for (const [dx, dz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) put(tank, box(0.14, 1.8, 0.14, steel), dx, 0.9, dz);
      put(tank, box(2.2, 0.14, 2.2, steel), 0, 1.8, 0);
      put(tank, cyl(1.35, 1.25, 2.5, wood, 14), 0, 3.12, 0);
      put(tank, cyl(0.08, 1.5, 0.7, wood, 14), 0, 4.72, 0);
    }
    if (spots.length && r() < 0.7) {
      const p = take();
      put(model, box(2.6, 1.3, 1.8, builtMaterials.metal_light), p.x, p.y + 0.65, p.z);
      put(model, cyl(0.5, 0.5, 0.3, steel, 12), p.x, p.y + 1.42, p.z);
    }
    if (spots.length && /^tower/.test(name) && r() < 0.6) {
      const p = take();
      put(model, cyl(0.05, 0.09, 7, steel, 6), p.x, p.y + 3.5, p.z);
      put(model, box(0.22, 0.22, 0.22, builtMaterials.beacon, false), p.x, p.y + 7, p.z);
    }
  }

  // Night life on the building just placed (the last of this.fronts): a
  // neon shop sign on the wall, a blade sign hung out over the pavement,
  // and now and then a lit billboard. Billboards hang above the height of
  // the camera, or on the roof, so nothing on the ground is ever behind one.
  dress(at, sx, s, len, stage) {
    const r = this.r2;
    const front = this.fronts.at(-1);
    const face = front.face;
    const mid = s + len / 2;
    const frame = builtMaterials.metal;
    const pick = (list) => Math.floor(r() * list.length);
    // Two faces back to back, square across the street, so it reads from both ways.
    const twoFaced = (kind, i, w, h, x, along, y) => {
      at(box(w + 0.16, h + 0.16, 0.12, frame, false), sx * x, along, y);
      at(signMesh(kind, i, w, h), sx * x, along - 0.07, y);
      at(signMesh(kind, i, w, h), sx * x, along + 0.07, y).rotation.y = Math.PI;
    };
    if (stage === "urban" || r() < 0.7) {
      const w = Math.min(stage === "urban" ? 8 : 6.4, len - 6);
      const board = at(signMesh("shop", pick(NEON_SHOPS), w, w / 4), sx * (face - 0.22), mid, stage === "urban" ? 5.5 : 4.6);
      board.rotation.y = (-sx * Math.PI) / 2;
    }
    if (r() < (stage === "urban" ? 0.75 : 0.55)) {
      const along = s + 3 + r() * (len - 6);
      twoFaced("blade", pick(NEON_BLADES), 1.25, 5, face - 0.95, along, 7.4 + r() * 2.5);
      at(box(0.5, 0.12, 0.12, frame, false), sx * (face - 0.2), along, 9.2);
    }
    if (r() < (stage === "urban" ? 0.34 : 0.3)) {
      const which = pick(BILLBOARDS);
      const along = s + 4 + r() * (len - 8);
      if (stage === "urban") {
        // Hung off the tower, over the pavement and the kerb lane, above the camera.
        twoFaced("board", which, 9, 4.5, face - 4.3, along, 17.4);
        for (const y of [15.6, 19.2]) at(box(0.9, 0.16, 0.16, frame, false), sx * (face + 0.2), along, y);
      } else {
        // On the roof's edge.
        const top = FOOTPRINTS[this.lastPlaced].max.y;
        twoFaced("board", which, 9, 4.5, face + 4.9, along, top + 3.1);
        for (const dx of [1.5, 8.3]) at(box(0.2, 1.4, 0.2, frame, false), sx * (face + dx), along, top + 0.2);
      }
    }
  }

  // City towers shoulder to shoulder, street lamps and a lot of glass.
  buildUrban(at, L, r) {
    for (const sx of [-1, 1]) {
      for (let s = SETBACK; ; ) {
        const name = pickOf(r, ["tower_a", "tower_b", "tower_c", "tower_d"]);
        const len = this.place(at, name, sx, ROAD.half + 4.5 + 10, s, true);
        if (len === null) break;
        pickOf(r, SHOPS); // (the old painted sign's dice, still rolled so the street stays the same)
        this.dress(at, sx, s, len, "urban");
        s += len + 1.5;
      }
      for (let s = SETBACK; s < L - SETBACK; s += 20) this.lamp(at, sx, s);
    }
  }

  // A steel shed on the far side of the pavement, its front wall at x0 and
  // facing the road. doors: [offset along the street, width, height, what is inside or null for shut].
  shed(at, { x0, s, depth, width, height, doors, title, titleW, wall = 0x98a2a9, band = PAL.green }) {
    const cx = x0 + depth / 2;
    at(box(depth, height, width, corrugated(wall)), cx, s, height / 2);
    at(box(depth + 0.5, 1.9, width + 0.5, mat(band, { roughness: 0.6 }), false), cx, s, height - 1.5);
    at(box(depth + 1.4, 0.5, width + 1.4, mat(0x33373c)), cx, s, height + 0.25);
    at(box(depth * 0.3, 1.3, width * 0.8, corrugated(0x767f86)), cx, s, height + 1.1);
    for (const k of [-0.32, 0, 0.32]) at(cyl(0.75, 0.75, 1.2, mat(0xb9bdc2, { metalness: 0.5, roughness: 0.5 })), cx + depth * 0.32, s + k * width, height + 1.1);
    const face = (mesh, ds, y, off) => {
      mesh.rotation.y = -Math.PI / 2;
      return at(mesh, x0 - off, s + ds, y);
    };
    doors.forEach(([ds, dw, dh, inside], i) => {
      face(new THREE.Mesh(geo(`p${dw},${dh}v`, () => new THREE.PlaneGeometry(dw, dh)), inside ? bayInside(inside) : shutter()), ds, dh / 2, 0.06);
      at(box(0.6, 1, dw + 0.8, mat(0x4d555c, { metalness: 0.4, roughness: 0.5 })), x0 - 0.25, s + ds, dh + 0.5);
      for (const e of [-1, 1]) {
        at(box(0.4, dh, 0.55, hazard(), false), x0 - 0.2, s + ds + e * (dw / 2 + 0.28), dh / 2);
        at(cyl(0.2, 0.2, 1.2, mat(0xf4c020, { roughness: 0.5 })), x0 - 1.6, s + ds + e * (dw / 2 + 1), 0.6);
      }
      face(depotSign(String(i + 1), 1.5, 1.5), ds, dh + 1.9, 0.1);
    });
    // Wall lights between the doors, hung at street-lamp height so they light the apron the same way.
    const edges = doors.map(([ds, dw]) => [ds - dw / 2, ds + dw / 2]);
    const piers = [edges[0][0] - 2.2, ...edges.slice(1).map((e, i) => (e[0] + edges[i][1]) / 2), edges.at(-1)[1] + 2.2];
    for (const ds of piers) {
      at(box(1.3, 0.12, 0.2, mat(0x3b3f44)), x0 - 0.65, s + ds, 5.1);
      at(box(0.5, 0.1, 0.3, lampHead(), false), x0 - 1.2, s + ds, 5);
      this.lampSpots?.push([x0 - 1.2, 5.03, -(s + ds)]);
    }
    if (title) face(depotSign(title, titleW, 2.2), 0, height - 1.5, 0.3);
  }

  // A parked trailer of one of the three sizes, wheels and all.
  spareTrailer(size) {
    const len = TRAILER_LENGTH[size];
    const t = new THREE.Group();
    t.add(model(`trailer_${size}`));
    for (const z of size >= 30 ? [-0.6, 0.6] : size >= 20 ? [0, 0.9] : [0.3]) {
      for (const sx of [-1, 1]) {
        const w = model("wheel");
        w.scale.setScalar(0.45 / 0.55);
        put(t, w, sx * 1.05, 0.45, len / 2 - 1.6 + z);
      }
    }
    return t;
  }

  // A fleet pickup with no trailer on.
  spareTruck() {
    const t = new THREE.Group();
    t.add(model("pickup"));
    for (const z of [-1.72, 1.72]) {
      for (const sx of [-1, 1]) {
        const w = model("wheel");
        w.scale.setScalar(0.4 / 0.55);
        put(t, w, sx * (TRUCK.halfW - 0.17), 0.4, z);
      }
    }
    return t;
  }

  // A roll-off container, lying along the street.
  container(r) {
    const c = new THREE.Group();
    const paint = mat(pickOf(r, CONTAINER_PAINT), { roughness: 0.55, metalness: 0.2 });
    put(c, box(2.5, 1.9, 6, paint), 0, 1.15, 0);
    put(c, box(2.66, 0.16, 6.16, paint, false), 0, 2.08, 0);
    put(c, box(2.2, 0.06, 5.7, mat(r() < 0.5 ? 0x1b1d20 : pickOf(r, [0x6b5a44, 0x4a4f55, 0x7a6a52]), { roughness: 1 }), false), 0, 2.16, 0);
    for (const z of [-2, 0, 2]) put(c, box(2.62, 1.7, 0.14, paint, false), 0, 1.15, z);
    put(c, box(2.3, 0.2, 6.3, mat(0x1d1f21)), 0, 0.12, 0);
    return c;
  }

  // A run of chain-link with its posts: along the street at x, or across it at s.
  fence(at, { x, s0, s1, across = null }) {
    const post = mat(0x8e979d, { metalness: 0.6, roughness: 0.4 });
    if (across) {
      const [x0, x1] = across;
      const panel = fencePanel(x1 - x0);
      at(panel, (x0 + x1) / 2, s0, 1.3);
      at(box(x1 - x0, 0.08, 0.08, post, false), (x0 + x1) / 2, s0, 2.62);
      for (let px = x0; px <= x1 + 0.01; px += (x1 - x0) / Math.round((x1 - x0) / 4)) at(cyl(0.06, 0.06, 2.8, post, 6), px, s0, 1.4);
      return;
    }
    const panel = fencePanel(s1 - s0);
    panel.rotation.y = Math.PI / 2;
    at(panel, x, (s0 + s1) / 2, 1.3);
    at(box(0.08, 0.08, s1 - s0, post, false), x, (s0 + s1) / 2, 2.62);
    for (let ps = s0; ps <= s1 + 0.01; ps += (s1 - s0) / Math.round((s1 - s0) / 4)) at(cyl(0.06, 0.06, 2.8, post, 6), x, ps, 1.4);
  }

  // The lot across the road from a depot: fenced rows of roll-off containers.
  containerLot(at, L, r) {
    const S = L / 2, edge = ROAD.half + 2.6;
    at(plane(34, 104, wetTarmac()), -(edge + 17), S, 0.03);
    this.fence(at, { x: -(edge + 0.5), s0: S - 52, s1: S + 52 });
    this.fence(at, { x: -(edge + 34), s0: S - 52, s1: S + 52 });
    for (const s of [S - 52, S + 52]) this.fence(at, { s0: s, across: [-(edge + 34), -(edge + 0.5)] });
    for (const x of [edge + 6, edge + 11, edge + 20, edge + 25]) {
      for (let s = S - 46; s <= S + 46; s += 7.4) {
        if (r() < 0.22) continue;
        at(this.container(r), -x, s);
        if (r() < 0.18) at(this.container(r), -x, s, 2.05);
      }
    }
    at(depotSign("CONTAINER STORAGE", 14, 1.4), -(edge + 0.7), S, 3.6).rotation.y = Math.PI / 2;
    for (const k of [-1, 1]) at(box(0.2, 4.3, 0.2, mat(0x6b7178, { metalness: 0.5 })), -(edge + 0.7), S + k * 6.6, 2.15);
    for (let s = S - 44; s <= S + 44; s += 22) at(this.tree(r), -(edge + 40), s);
  }

  // The transfer station: a tipping hall the trailer empties into, a weigh
  // booth, sorted piles in concrete bunkers and the loader that feeds them.
  buildTransfer(at, L) {
    const r = this.r2, S = L / 2, edge = ROAD.half + 2.6, X0 = edge + 9;
    at(plane(62, 116, wetTarmac()), edge + 31, S, 0.03);
    this.shed(at, { x0: X0, s: S, depth: 30, width: 46, height: 13, doors: [[-14.5, 11, 8, "tip"], [0, 11, 8, "tip"], [14.5, 11, 8, null]], title: "TRANSFER STATION", titleW: 26 });
    // Painted guides from the road into each bay.
    const yellow = new Stripes(0xe9c44a);
    for (const ds of [-14.5, 0, 14.5]) for (const e of [-1, 1]) yellow.add(edge + 4.5, S + ds + e * 5.5, 0.045, 9, 0.2);
    at(yellow.mesh(), 0, 0);

    // The scale house and its weighbridge, on the way in.
    const SW = S - 36;
    at(box(4.4, 0.14, 14, mat(0x6b7178, { metalness: 0.6, roughness: 0.45 }), false), edge + 5, SW, 0.1);
    for (const e of [-1, 1]) at(box(0.25, 0.18, 14, hazard(), false), edge + 5 + e * 2.3, SW, 0.12);
    at(box(3.2, 3.1, 4.6, mat(0xe8e6df)), edge + 10.4, SW, 1.55);
    at(box(3.5, 0.5, 4.9, mat(PAL.green, { roughness: 0.6 }), false), edge + 10.4, SW, 3.1);
    at(box(0.08, 1.2, 3.4, litWindow(), false), edge + 8.78, SW, 1.9);
    const scale = depotSign("SCALE", 3.4, 0.9);
    scale.rotation.y = -Math.PI / 2;
    at(scale, edge + 8.6, SW, 3.9);
    at(box(0.3, 1.2, 0.3, hazard(), false), edge + 7.6, SW + 7.6, 0.6);
    const arm = at(box(0.14, 0.14, 5, mat(0xd9342b), false), edge + 7.6, SW + 7.6, 2.9);
    arm.rotation.x = -1.1;

    // Bunkers of sorted material, with a wheel loader parked at them.
    const SB = S + 27;
    const concrete = mat(0x9c9c98, { roughness: 0.9 });
    const piles = [["CARDBOARD", 0xa9865a], ["SCRAP METAL", 0x6a747b], ["GREEN WASTE", 0x4d6a33]];
    at(box(0.8, 3, 26.8, concrete), X0 + 10.4, SB + 13.4, 1.5);
    piles.forEach(([name, colour], i) => {
      const s = SB + 4.5 + i * 8.6;
      at(box(10, 3, 0.8, concrete), X0 + 5, s - 4.3, 1.5);
      if (i === piles.length - 1) at(box(10, 3, 0.8, concrete), X0 + 5, s + 4.3, 1.5);
      const paint = mat(colour, { roughness: 1 });
      for (const [dx, ds, size] of [[1.5, 0, 3.4], [-1.6, 1.2, 2.3], [-1.2, -1.6, 2.1], [3.4, 1.6, 1.9]]) {
        const heap = at(ball(size, paint), X0 + 5.4 + dx, s + ds, 0);
        heap.scale.set(1, 0.62 + r() * 0.2, 1);
      }
      const label = depotSign(name, 6.4, 0.95);
      label.rotation.y = -Math.PI / 2;
      at(label, X0 + 9.95, s, 3.7);
    });
    const loader = at(new THREE.Group(), X0 - 3.5, SB + 13, 0);
    loader.rotation.y = 0.5;
    const cat = mat(0xf2b01e, { roughness: 0.5 });
    put(loader, box(2.3, 1.1, 5, cat), 0, 1.45, 0);
    put(loader, box(2, 1.5, 1.9, cat), 0, 2.6, 1.3);
    put(loader, box(1.7, 1.25, 1.6, mat(0x16222e, { roughness: 0.06, metalness: 0.9 })), 0, 2.95, -0.1);
    put(loader, box(1.9, 0.14, 1.9, mat(0x2a2d30)), 0, 3.65, -0.1);
    for (const sx of [-1, 1]) {
      const boom = put(loader, box(0.22, 0.32, 3.4, cat), sx * 0.95, 1.7, -3.1);
      boom.rotation.x = 0.3;
      for (const z of [-1.5, 1.5]) put(loader, model("wheel"), sx * 1.25, 0.82, z).scale.setScalar(1.5);
    }
    const bucket = put(loader, box(3, 1.2, 1.3, mat(0x3b3f44, { metalness: 0.5, roughness: 0.4 })), 0, 0.75, -4.9);
    bucket.rotation.x = -0.25;
    put(loader, box(0.5, 0.2, 0.3, mat(0xffa000, { emissive: 0xff8800, emissiveIntensity: 1.6 }), false), 0, 3.82, -0.1);

    // Loaded trailers waiting for the haul out.
    [30, 30, 20].forEach((size, i) => {
      const t = at(this.spareTrailer(size), X0 + 4 + i * 4.2, S - 31 - (size === 20 ? 0.8 : 0));
      t.rotation.y = Math.PI;
    });
    for (let s = SETBACK; s < L - SETBACK; s += 20) for (const sx of [-1, 1]) this.lamp(at, sx, s);
    this.containerLot(at, L, r);
  }

  // The equipment yard: a fenced lot of spare trailers in marked bays (the
  // one the crew will take is lit), fleet trucks and the service shed.
  buildYard(at, L, swap) {
    const r = this.r2, S = L / 2, edge = ROAD.half + 2.6, back = edge + 52;
    at(plane(52, 100, wetTarmac()), edge + 26, S, 0.03);
    // Fenced all round, with the gate standing open in the middle.
    const GATE = 9;
    this.fence(at, { x: edge + 0.5, s0: S - 50, s1: S - GATE });
    this.fence(at, { x: edge + 0.5, s0: S + GATE, s1: S + 50 });
    this.fence(at, { x: edge + 1.1, s0: S + GATE + 0.5, s1: S + GATE * 2.6 });
    this.fence(at, { x: back, s0: S - 50, s1: S + 50 });
    for (const s of [S - 50, S + 50]) this.fence(at, { s0: s, across: [edge + 0.5, back] });
    for (const e of [-1, 1]) at(box(0.5, 6.4, 0.5, hazard(), false), edge + 0.5, S + e * GATE, 3.2);
    at(box(0.5, 0.6, GATE * 2 + 0.5, mat(0x2a2d30, { metalness: 0.5, roughness: 0.4 })), edge + 0.5, S, 6.5);
    const name = depotSign("EQUIPMENT YARD", GATE * 2 - 1.5, 1.8);
    name.rotation.y = -Math.PI / 2;
    at(name, edge + 0.2, S, 7.7);
    this.lampSpots?.push([edge - 0.6, 5.03, -(S - GATE + 1.5)], [edge - 0.6, 5.03, -(S + GATE - 1.5)]);
    for (const e of [-1, 1]) at(box(0.5, 0.1, 0.3, lampHead(), false), edge - 0.6, S + e * (GATE - 1.5), 5);

    // The front row: one of each size, nose to the road, in painted bays.
    const white = new Stripes(0xf1f1ee);
    const ROW = edge + 11;
    [14, 20, 30].forEach((size, i) => {
      const s = S + (i - 1) * 5.4;
      const t = at(this.spareTrailer(size), ROW + (TRAILER_LENGTH[size] - 7.5) / 2, s);
      t.rotation.y = -Math.PI / 2;
      const ready = size === swap;
      const tag = depotSign(ready ? `${size} YD READY` : `${size} YD`, ready ? 4.6 : 2.4, 0.9, ready ? "#19e3ff" : "#8a959c");
      tag.rotation.y = -Math.PI / 2;
      at(tag, ROW - 4.4, s, 3.9);
      for (const e of [-1, 1]) at(box(0.12, 4.3, 0.12, mat(0x6b7178, { metalness: 0.5 })), ROW - 4.4, s + e * (ready ? 2.2 : 1.1), 2.15);
      if (ready) {
        const glow = at(groundGlow(underTexture, 0xa0ff28, 5.4, 11, 0.3, 2.2), ROW, s, 0.06);
        glow.rotation.y = Math.PI / 2;
      }
    });
    for (let k = -1.5; k <= 1.5; k++) white.add(ROW, S + k * 5.4, 0.045, 9.5, 0.14);
    for (const e of [-1, 1]) for (let k = -0.5; k <= 4.5; k++) white.add(ROW, S + e * (13.5 + k * 5.4), 0.045, 9.5, 0.14);
    // More of the fleet either side of the gate lane.
    for (const e of [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        const s = S + e * (13.5 + k * 5.4);
        if (r() < 0.2) continue;
        if (k < 2 && e > 0) {
          at(this.spareTruck(), ROW, s).rotation.y = Math.PI / 2;
          continue;
        }
        const size = pickOf(r, [14, 20, 20, 30]);
        at(this.spareTrailer(size), ROW + (TRAILER_LENGTH[size] - 7.5) / 2, s).rotation.y = -Math.PI / 2;
      }
    }
    at(white.mesh(), 0, 0);

    // The service shed across the back, with a fuel island and tyre stacks beside it.
    this.shed(at, { x0: edge + 30, s: S, depth: 16, width: 40, height: 8.5, doors: [[-12.5, 9, 5.6, "shop"], [0, 9, 5.6, null], [12.5, 9, 5.6, "shop"]], title: "FLEET SERVICE", titleW: 18, band: PAL.greenDeep });
    const tankSpot = S + 36;
    at(box(5, 0.3, 10, mat(0x9c9c98, { roughness: 0.9 })), edge + 36, tankSpot, 0.15);
    for (const dx of [-1.2, 1.2]) {
      const tank = at(cyl(1, 1, 7, mat(0xf1f1ee, { roughness: 0.4, metalness: 0.2 }), 18), edge + 36 + dx, tankSpot, 1.5);
      tank.rotation.x = Math.PI / 2;
    }
    at(box(0.8, 1.7, 0.6, mat(0xd9342b, { roughness: 0.5 })), edge + 32.4, tankSpot, 0.85);
    const tyre = mat(0x16181a, { roughness: 0.95 });
    for (const [dx, ds, n] of [[0, 0, 5], [1.3, 0.3, 4], [0.5, 1.4, 6], [1.9, 1.5, 3], [-0.9, 1.2, 2]]) for (let k = 0; k < n; k++) at(cyl(0.55, 0.55, 0.3, tyre, 16), edge + 33 + dx, S - 38 + ds, 0.15 + k * 0.31);
    for (let s = S - 44; s <= S - 30; s += 2.6) {
      at(box(1.6, 1.4, 2.2, mat(0x3f6e2a, { roughness: 0.5 })), back - 2.2, s, 0.7);
      at(box(1.7, 0.1, 2.3, mat(0x1d1f21)), back - 2.2, s, 1.45);
    }
    for (let s = SETBACK; s < L - SETBACK; s += 20) for (const sx of [-1, 1]) this.lamp(at, sx, s);
    this.containerLot(at, L, r);
  }

  // A street tree: one of three Blender-built shapes, turned and sized a little.
  tree(r) {
    const t = model(["tree_a", "tree_b", "tree_c"][Math.floor(r() * 3)]);
    t.rotation.y = r() * Math.PI * 2;
    t.scale.setScalar(0.85 + r() * 0.3);
    return t;
  }

  // ---- pickups and obstacles ----

  obstacle(o, r) {
    const g = new THREE.Group();
    switch (o.what) {
      case "parked car":
        // The one rolling along in the lane has its lights on; the ones at
        // the kerb are parked, a few with neon under them.
        return this.car(o.look, o.kind === "traffic" ? { lit: true } : { under: true });
      case "taxi": {
        const car = this.car(o.look, { style: "saloon", paint: 0xf2b705 });
        put(car, box(0.7, 0.2, 0.3, mat(0xffffff, { emissive: 0xfff2c0, emissiveIntensity: 1.8 }), false), 0, 1.55, 0.25);
        for (const sx of [-1, 1]) put(car, box(0.012, 0.12, 2.2, mat(0x17191b), false), sx * 0.93, 0.78, 0.1); // the stripe along the doors
        return car;
      }
      case "delivery van":
        return this.car(o.look, { style: "van", paint: 0xf2f2f2 });
      case "resident":
        return this.person(r, true);
      case "scooter":
        put(g, box(0.15, 0.08, 1.0, mat(0x2b2b2b)), 0, 0.15, 0);
        put(g, cyl(0.03, 0.03, 1.1, mat(0x888888)), 0, 0.7, -0.45);
        g.add(this.person(r).translateY(0.15));
        return g;
      case "pothole": {
        const hole = new THREE.Mesh(geo("hole", () => new THREE.CircleGeometry(0.95, 16).rotateX(-Math.PI / 2)), mat(0x151617));
        hole.scale.set(1, 1, 0.75);
        put(g, hole, 0, 0.015, 0);
        return g;
      }
      default:
        put(g, cyl(0.06, 0.34, 0.95, mat(0xff6a00, { roughness: 0.5 })), 0, 0.5, 0);
        put(g, cyl(0.2, 0.25, 0.14, mat(0xffffff)), 0, 0.55, 0);
        return g;
    }
  }

  // A simple rounded figure: two legs that stride, a body and a head.
  // Residents who cross the road wear something that shows up in headlights.
  person(r, bright = false) {
    return personModel(r(), 1.58 + r() * 0.28, bright);
  }

  car(look, opts) {
    return buildCar(look, opts);
  }

  updateSigns(area, sim) {
    if (area.seg !== sim.seg) return;
    const key = JSON.stringify([sim.opts.map((o) => o && [o.edge.name, o.edge.hazard, o.edge.kind, sim.swapSize]), sim.choice, sim.locked]);
    if (key === area.signKey) return;
    area.signKey = key;
    for (const child of [...area.signs.children]) {
      child.material.map.dispose();
      child.material.dispose();
      area.signs.remove(child);
    }
    const arrows = ["←", "↑", "→"];
    sim.opts.forEach((o, i) => {
      if (!o) return;
      const e = o.edge;
      const chosen = i === sim.choice;
      const what = e.kind === "yard" ? `Yard · ${sim.swapSize} yd trailer` : e.name;
      const label = `${arrows[i]}  ${what}${e.hazard === "closed" ? "  ⛔" : ""}`;
      const bg = chosen ? (sim.locked ? "#598227" : "#7eb141") : e.hazard === "closed" ? "#7a2a22" : "#2f3a2a";
      const board = signBoard(label, { bg, w: 5.2, h: 1.05 });
      board.position.y = 6.6 - i * 1.2;
      board.scale.setScalar(chosen ? 1.08 : 1);
      area.signs.add(board);
    });
  }

  // ---- per frame ----

  // The suggested route on the road: from the truck, along its side of the
  // street, and round into the street the GPS suggests. A hint, not a rail.
  updateRibbon(sim) {
    const seg = sim.seg;
    const tr = sim.truck;
    const next = sim.next;
    const point = (on, s, x) => {
      const f = forward(on.heading);
      return new THREE.Vector3(on.origin.x + f.x * s - f.z * x, 0, on.origin.z + f.z * s + f.x * x);
    };
    const lane = 5.25;
    const stop = seg.L - ROAD.half - 4;
    const pts = [new THREE.Vector3(tr.wx, 0, tr.wz)];
    for (let s = tr.s + 14; s < stop; s += 14) pts.push(point(seg, s, lane));
    if (tr.s + 4 < stop) pts.push(point(seg, stop, lane));
    if (next) for (const s of [ROAD.half + 4, ROAD.half + 20, ROAD.half + 40, ROAD.half + 60]) pts.push(point(next, s, lane));
    if (pts.length < 2) pts.push(point(seg, tr.s + 20, lane));
    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
    const pos = this.ribbon.geometry.attributes.position;
    const n = pos.count / 2;
    const reach = Math.min(1, 110 / curve.getLength());
    for (let k = 0; k < n; k++) {
      const u = (k / (n - 1)) * reach;
      const p = curve.getPointAt(u);
      const t = curve.getTangentAt(u);
      for (const side of [-1, 1]) pos.setXYZ(k * 2 + (side > 0 ? 1 : 0), p.x - t.z * side * 0.9, 0.035, p.z + t.x * side * 0.9);
    }
    pos.needsUpdate = true;
  }

  // Where the nth thing loaded sits in the trailer bed: two abreast, in
  // rows, then layers. Null once it is heaped as high as it goes.
  slot(n) {
    return cargoSlot(n, this.rig.bedLength);
  }

  // A copy of what is in the trailer right now, for the cut scenes (see
  // shared/cargo.js): the same meshes, at rest where they sit in the bed.
  // The copies share geometry and materials with these, so the cut scenes
  // leave them undisposed (userData.keep).
  cargoCopy(team = null) {
    const t = this.trucks[team] ?? this.cur;
    const items = t.cargo.map((m) => {
      // userData can hold other meshes (a pile's loose bags): not copied.
      const ud = m.userData;
      m.userData = {};
      const c = m.clone(true);
      m.userData = ud;
      c.scale.setScalar(ud.size ?? m.scale.x);
      c.traverse((o) => {
        o.layers.set(0);
        o.userData.keep = true;
      });
      return c;
    });
    return { size: t.trailerSize ?? 20, items };
  }

  // ---- the loader's errands ----

  // Everything the loader handles is done by hand: they hop off the truck to
  // the kerb, pick the thing up, carry it back over their head and drop it
  // in the trailer. Leveling is the same with armfuls of bags, out of one
  // dumpster and (off the trailer again) into the next. Nothing floats.
  // Jobs queue, and a job waiting hurries the one in hand.
  crewJob(kind, mesh, b, then = null) {
    this.rig.loader.jobs.push({ kind, mesh, b, then });
  }

  // Back on the truck with empty hands, whatever was going on.
  crewReset() {
    const L = this.rig.loader;
    L.jobs.length = 0;
    L.job = null;
    L.carry.clear();
    L.group.visible = true;
    this.onValet?.(0, this.cur.team);
    this.rig.body.add(L.group);
    L.group.position.copy(L.home);
    L.group.rotation.set(0, 0, 0);
    L.group.scale.setScalar(CREW);
    L.want = { lift: 0.12, lean: 0 };
  }

  // The steps of one job: { dur, begin, run(k), end }, done in order.
  crewPlan({ kind, mesh, b, then }) {
    if (!mesh.parent) return []; // its street has been cleared away
    const rig = this.rig;
    const L = rig.loader;
    const me = L.group;
    const ZERO = new THREE.Vector3();
    const home = () => rig.body.localToWorld(L.home.clone());
    const bed = () => rig.bed.localToWorld(new THREE.Vector3(0, 1.7, 0));
    // Beside the thing, on its street side.
    const there = () => mesh.localToWorld(new THREE.Vector3(-1.6, 0, 0)).setY(0);
    const pose = (lift, lean) => (L.want = { lift, lean });
    const dock = (turn) => {
      rig.body.attach(me);
      me.position.copy(L.home);
      me.rotation.set(0, turn, 0);
      me.scale.setScalar(CREW);
    };
    // A hop from wherever they are to a point that may itself be moving.
    const leap = (dur, to, height, begin, end) => {
      let from;
      return {
        dur,
        begin: () => {
          begin?.();
          from = me.getWorldPosition(new THREE.Vector3());
          this.scene.attach(me);
        },
        run: (k) => {
          const p = to();
          me.position.lerpVectors(from, p, smooth(k));
          me.position.y += Math.sin(k * Math.PI) * height;
          if (Math.hypot(p.x - me.position.x, p.z - me.position.z) > 0.6) me.rotation.set(0, Math.atan2(me.position.x - p.x, me.position.z - p.z), 0);
        },
        end,
      };
    };
    // Handle several things one after another, overlapping a little.
    const each = (list, gap, { begin, move, end }, before, after) => {
      let things;
      return {
        dur: 0,
        begin() {
          before?.();
          things = (typeof list === "function" ? list() : list).map((o) => ({ o, k: -1 }));
          this.dur = gap * (things.length + 0.6);
        },
        run(k) {
          const t = k * this.dur;
          things.forEach((it, i) => {
            const at = Math.min(1, (t - i * gap) / (gap * 1.6));
            if (at <= 0 || it.k >= 1) return;
            if (it.k < 0) begin?.(it.o, i);
            it.k = at;
            move(it.o, smooth(at), i);
            if (at >= 1) end?.(it.o, i);
          });
        },
        end() {
          for (const it of things) if (it.k < 1) (it.k < 0 && begin?.(it.o, things.indexOf(it)), move(it.o, 1, things.indexOf(it)), end?.(it.o, things.indexOf(it)));
          after?.();
        },
      };
    };
    // Into their arms: from where it lies to its place in the armful.
    const slot = (i) => new THREE.Vector3(((i % 2) - 0.5) * 0.42 * Math.min(1, i + (i % 2)), Math.floor(i / 2) * 0.36, 0);
    const take = (single) => ({
      begin: (o) => {
        L.carry.attach(o);
        o.userData.from = o.position.clone();
      },
      move: (o, k, i) => o.position.lerpVectors(o.userData.from, single ? ZERO : slot(i), k),
    });
    // Out of their arms to a spot close by, with a short lob.
    const put = (to, end) => ({
      begin: (o) => {
        this.scene.attach(o);
        o.userData.from = o.position.clone();
      },
      move: (o, k, i) => {
        o.position.lerpVectors(o.userData.from, to(i), k);
        o.position.y += Math.sin(k * Math.PI) * 0.55;
      },
      end,
    });
    const rest = { dur: 0.1, begin: () => pose(0.12, 0), end: () => me.parent === rig.body && me.rotation.set(0, 0, 0) };
    const out = () => leap(0.22, there, 1.1, () => pose(1.0, 0.3));
    const back = (turn) => leap(0.28, home, 1.5, null, () => dock(turn));

    if (kind === "valet") {
      // Hop off, walk in at the door (the hallway plays as a cutaway, see
      // valet.js), come back out pushing the cart, empty its five bags into
      // the dumpster, and hop back on. The truck waits the whole time.
      const at = (v) => () => mesh.localToWorld(v.clone());
      const door = mesh.userData.door;
      const inside = door.clone().add(new THREE.Vector3(0.6, 0, 0));
      const front = door.clone().add(new THREE.Vector3(-0.7, 0, 0));
      const bin = mesh.userData.bin;
      let cart = null;
      const walk = (dur, from, to, run) => ({
        dur,
        begin: () => this.scene.attach(me),
        run: (k) => {
          const a = from();
          const p = to();
          me.position.lerpVectors(a, p, smooth(k));
          me.position.y = Math.abs(Math.sin(k * Math.PI * 4)) * 0.06;
          me.rotation.set(0, Math.atan2(a.x - p.x, a.z - p.z), 0);
          run?.(k);
        },
      });
      return [
        leap(VALET_IN * 0.4, at(front), 1.1, () => pose(0.9, 0)),
        walk(VALET_IN * 0.6, at(front), at(inside), (k) => me.scale.setScalar(CREW * (1 - k * 0.3))),
        { dur: 0, begin: () => ((me.visible = false), this.onValet?.(VALET_INSIDE, this.cur.team)) },
        { dur: VALET_INSIDE },
        {
          dur: 0,
          begin: () => {
            me.visible = true;
            me.scale.setScalar(CREW);
            cart = buildCart();
            this.scene.add(cart);
          },
        },
        walk(0.6, at(door), at(bin), (k) => {
          // The cart rolls out ahead of them.
          const a = mesh.localToWorld(door.clone().add(new THREE.Vector3(-0.6, 0, 0)));
          const p = mesh.localToWorld(bin.clone().add(new THREE.Vector3(-0.3, 0, -1.0)));
          cart.position.lerpVectors(a, p, smooth(k));
          cart.rotation.y = me.rotation.y;
          pose(1.0, 0.1);
        }),
        each(() => cart.userData.bags, 0.13, put(at(mesh.userData.binTop), (o) => o.removeFromParent()), () => {
          const p = mesh.localToWorld(mesh.userData.binTop.clone());
          me.rotation.set(0, Math.atan2(me.position.x - p.x, me.position.z - p.z), 0);
          pose(2.6, 0.2);
        }),
        { dur: 0, begin: () => cart.removeFromParent() },
        back(0),
        rest,
      ];
    }
    if (kind === "job") {
      // Off the truck, across the pavement and in at the building; the job
      // plays as a pop-out (see shared/jobs) and the truck waits. Back out
      // when it's done, then the pile goes on the trailer as usual.
      const inside = () => mesh.localToWorld(new THREE.Vector3(3.2, 0, 0)).setY(0);
      let from;
      return [
        out(),
        {
          dur: 0.5,
          begin: () => (from = me.getWorldPosition(new THREE.Vector3())),
          run: (k) => {
            const p = inside();
            me.position.lerpVectors(from, p, smooth(k));
            me.position.y = Math.abs(Math.sin(k * Math.PI * 3)) * 0.06;
            me.rotation.set(0, Math.atan2(from.x - p.x, from.z - p.z), 0);
            me.scale.setScalar(CREW * (1 - k * 0.3));
          },
          end: () => (me.visible = false),
        },
        // However long it takes them in there.
        { dur: 1e4, world: this, run() { if (!this.world.sim?.job) this.t = this.dur; } },
        {
          dur: 0.4,
          begin: () => ((me.visible = true), (from = inside())),
          run: (k) => {
            const p = there();
            me.position.lerpVectors(from, p, smooth(k));
            me.scale.setScalar(CREW * (0.7 + k * 0.3));
            me.rotation.set(0, Math.atan2(from.x - p.x, from.z - p.z), 0);
          },
        },
        ...this.crewPlan({ kind: then, mesh, b }),
      ];
    }
    if (kind === "work") {
      // Done where it stands: a dumpster packed down, a compactor pulled out.
      return [out(), { dur: 0.3, begin: () => (pose(1.2, 0.4), this.flying.push({ mesh, inPlace: b.kind, side: b.side, t: 0 })) }, back(0), rest];
    }
    if (kind === "item") {
      return [
        out(),
        each([mesh], 0.16, take(true), () => pose(3.0, 0)),
        back(Math.PI),
        each([mesh], 0.2, put(bed, (o) => this.stow(o)), () => pose(1.3, 0.3)),
        rest,
      ];
    }
    if (kind === "bags") {
      // A cart or a pile of bags: they come out one by one onto the trailer.
      const bags = mesh.userData.loose;
      return [
        out(),
        each(bags, 0.09, take(false), () => pose(3.0, 0)),
        back(Math.PI),
        each(bags, 0.1, put(bed, (o) => {
          o.rotation.set(0, 0, 0);
          this.stow(o);
        }), () => pose(1.3, 0.3)),
        rest,
      ];
    }
    if (kind === "take") {
      const bags = mesh.userData.loose;
      return [
        out(),
        each(bags, 0.09, take(false), () => (pose(3.0, 0), this.flying.push({ mesh, inPlace: "dumpster", side: b.side, t: -bags.length * 0.09 }))),
        back(Math.PI),
        each(bags, 0.1, put(bed, (o) => {
          o.rotation.set(0, 0, 0);
          o.userData.bag = true;
          this.stow(o);
        }), () => pose(1.3, 0.3)),
        rest,
      ];
    }
    // "drop": bags come off the trailer and go into this dumpster.
    let bags = [];
    const fromLoad = () => {
      for (let i = 0; i < b.level.moved; i++) {
        // The bags loaded last; a fresh one where the pile had buried it.
        const k = this.cargo.findLastIndex((m) => m.userData.bag);
        const bag = k >= 0 ? this.cargo.splice(k, 1)[0] : buildBag();
        if (k >= 0) this.scene.attach(bag);
        else this.scene.add(bag).children.at(-1).position.copy(bed());
        bag.scale.setScalar(1);
        bags.push(bag);
      }
      // Close the gaps they left.
      this.cargo.forEach((m, at) => m.position.copy(this.slot(at) ?? m.position));
      return bags;
    };
    const top = (i) => mesh.localToWorld(new THREE.Vector3(0, 1.6, (i - (bags.length - 1) / 2) * 0.6));
    return [
      { dur: 0.08, begin: () => (me.rotation.set(0, Math.PI, 0), pose(1.3, 0.3)) },
      each(fromLoad, 0.09, take(false), () => pose(3.0, 0)),
      out(),
      each(() => bags, 0.1, put(top, (o) => o.removeFromParent()), () => pose(1.2, 0.35), () => this.flying.push({ mesh, inPlace: "dumpster", lidOnly: true, side: b.side, t: 0 })),
      back(0),
      rest,
    ];
  }

  crewTick(dt, tr) {
    const L = this.rig.loader;
    if (!L.job && L.jobs.length) {
      L.job = L.jobs.shift();
      L.job.steps = this.crewPlan(L.job);
    }
    if (L.job) {
      const steps = L.job.steps;
      let left = dt * (1 + Math.min(3, L.jobs.length) * 0.6);
      while (steps.length && left > 1e-6) {
        const st = steps[0];
        if (st.t === undefined) {
          st.t = 0;
          st.begin?.();
        }
        const use = Math.min(left, st.dur - st.t);
        st.t += use;
        left -= use;
        st.run?.(st.dur ? Math.min(1, st.t / st.dur) : 1);
        if (st.t < st.dur - 1e-6) break;
        st.end?.();
        steps.shift();
      }
      if (!steps.length) L.job = null;
    }
    // A grab that catches nothing still gets a reach toward that kerb.
    const reach = !L.job && tr.grab ? tr.grab.side : 0;
    L.reach += (reach - L.reach) * Math.min(1, dt * 18);
    L.waist.rotation.y = (-L.reach * Math.PI) / 2;
    const want = reach ? { lift: 1.35, lean: 0.35 } : L.job ? L.want : { lift: 0.12, lean: 0 };
    const settle = Math.min(1, dt * 22);
    L.lift += (want.lift - L.lift) * settle;
    L.lean += (want.lean - L.lean) * settle;
    L.torso.rotation.x = -L.lean;
    for (const arm of L.arms) arm.rotation.x = L.lift;
  }

  // Park a loaded item in the trailer bed, stacked on what is already there.
  stow(mesh) {
    const rig = this.rig;
    const n = this.cargo.length;
    const slot = this.slot(n);
    if (!slot) return; // heaped as high as it goes; the rest is underneath
    mesh.quaternion.identity();
    mesh.rotation.y = (n * 2.4) % (Math.PI * 2);
    mesh.position.copy(slot);
    // Things are shrunk to fit the bed; bags much less (see shared/cargo.js).
    mesh.userData.size = mesh.scale.x * (mesh.userData.cargoScale ?? CARGO_SCALE);
    mesh.userData.pop = 0;
    mesh.traverse((o) => (o.castShadow = false));
    rig.bed.add(mesh);
    this.cargo.push(mesh);
  }

  // Swing a person's legs; phase 0 stands still.
  // Pose a walker part-way through their stride and turn them the way they
  // are going; phase 0 stands them still.
  stride(person, phase, heading) {
    person.userData.walk(phase ? (phase / (Math.PI * 2)) % 1 : 0);
    if (heading !== undefined) person.rotation.y = heading;
  }

  onEvent(e) {
    if (e.k === "got" && e.team !== undefined) this.gotBy.set(e.id, e.team);
    if (e.k !== "crash") return;
    const t = this.trucks[e.team ?? 0] ?? this.trucks[0];
    t.shake = ["parked car", "delivery van", "taxi", "truck"].includes(e.what) ? 0.3 : 0.18;
    const sim = t.sim;
    if (e.what === "truck") {
      // Two trucks met: one burst of sparks between them.
      const other = this.trucks[e.truck];
      if (!other || e.team > e.truck) return;
      const a = t.rig.group.position;
      const b = other.rig.group.position;
      const dir = b.clone().sub(a).setY(0);
      if (dir.lengthSq() < 1e-6) return;
      this.sparks.burst(a.clone().add(b).multiplyScalar(0.5).setY(0.8), dir.normalize(), 90, 4 + sim.truck.speed * 0.5);
      return;
    }
    // Sparks from where the two met (nobody on foot throws sparks).
    const seg = sim?.seg;
    const o = seg?.obstacles.find((it) => it.id === e.id);
    if (!o || e.ped || e.what === "pothole") return;
    const f = forward(seg.heading);
    const tr = sim.truck;
    const x = (o.x + tr.x) / 2;
    const s = Math.min(o.s, tr.s + TRUCK.front + 0.5);
    this.sparks.burst(new THREE.Vector3(seg.origin.x + f.x * s - f.z * x, 0.7, seg.origin.z + f.z * s + f.x * x), new THREE.Vector3(f.x, 0, f.z), t.shake > 0.2 ? 110 : 60, 4 + tr.speed * 0.5);
  }

  // A new shift is a new town.
  newTown(edges) {
    for (const blk of this.blocks.values()) this.discard(blk.group);
    this.blocks.clear();
    for (const list of [this.areas, this.streets, this.lanes]) {
      for (const area of list.values()) this.discard(area.group);
      list.clear();
    }
    this.gotBy.clear();
    this.town = edges;
    const was = this.cur;
    for (const t of this.trucks) {
      this.cur = t;
      this.crewReset();
    }
    this.cur = was;
  }

  // `from` is the truck's pose one step of the rules ago and how far (a, 0 to
  // 1) the clock is towards the next one: the truck is drawn between the two.
  render(sim, dt, now, from) {
    if (this.trucks.length > 1 || this.trucks[0].paint) this.setTrucks(1, false);
    this.cur = this.trucks[0];
    this.setViews(1);
    this.ribbon.visible = true;
    this.sim = sim; // for the crew's errands that wait on the game
    if (this.town !== sim.edges) this.newTown(sim.edges);
    this.stock(sim);
    const pose = this.drive(dt, now, from);
    this.walk(dt, now);
    for (const area of this.areas.values()) this.tend(area, sim, dt, now);
    this.fly(dt);
    this.chase(dt, now, pose);
    this.sparks.update(dt);
    this.draw(now);
  }

  // A shift for several crews in one town (VS): every crew's truck, and a
  // view side by side for each, its chase camera on its own truck.
  // froms[i] is crew i's pose a step ago, as for render.
  renderMatch(match, dt, now, froms = []) {
    const crews = match.crews;
    this.setTrucks(crews.length, true);
    this.setViews(crews.length);
    this.trucks.forEach((t, i) => (t.sim = crews[i]));
    if (this.town !== match.town.edges) this.newTown(match.town.edges);
    this.stockShared(crews);
    const poses = this.trucks.map((t, i) => ((this.cur = t), this.drive(dt, now, froms[i])));
    this.walk(dt, now);
    for (const area of this.streets.values()) this.tendStreet(area, crews, dt, now);
    for (const lane of this.lanes.values()) {
      this.cur = this.trucks[lane.team];
      this.tendLane(lane, crews[lane.team], now);
    }
    this.fly(dt);
    this.trucks.forEach((t, i) => ((this.cur = t), this.chase(dt, now, poses[i])));
    this.sparks.update(dt);
    this.frameNo = (this.frameNo ?? 0) + 1;
    this.trucks.forEach((t, i) => {
      this.cur = t;
      // Each view shows its own route and boards, and the scenery ahead of its truck.
      for (const u of this.trucks) u.ribbon.visible = u === t;
      for (const lane of this.lanes.values()) lane.priv.visible = lane.team === t.team;
      // Streets wholly out of this view are not even looked through.
      t.camera.updateMatrixWorld();
      this.frustum.setFromProjectionMatrix(this.viewProj.multiplyMatrices(t.camera.projectionMatrix, t.camera.matrixWorldInverse));
      for (const block of this.blocks.values()) block.group.visible = block.shown && this.seen(block, t) && this.frustum.intersectsBox(block.bounds);
      this.ringsFor(t.sim);
      this.draw(now, i);
    });
  }

  // Whether a street's scenery can be in shot from behind truck t: streets
  // well behind it are skipped entirely.
  seen(block, t) {
    const tr = t.sim.truck;
    const nose = forward(tr.h);
    return (block.x - tr.wx) * nose.x + (block.z - tr.wz) * nose.z > -(block.L / 2 + 70);
  }

  // The truck in hand (this.cur) where the rules have it, its trailer, its
  // load and its loader. Returns where it is drawn.
  drive(dt, now, from) {
    const sim = this.sim;
    const seg = sim.seg;
    const tr = sim.truck;
    if (tr.trailer !== this.trailerSize) this.buildTrailer(tr.trailer);
    const k = 1 - Math.exp(-dt * 1.5);
    const soil = seg.kind === "commute" ? "commute" : seg.stage;
    // The ground under the town takes the colour of where this truck is.
    const lawn = this.ground.material.userData.uniforms;
    const t = this.cur;
    t.flat ??= lawn.uFlat.value.clone();
    t.turf ??= lawn.uTurf.value;
    t.flat.lerp(new THREE.Color(GROUND[soil]), k);
    t.turf += (TURF[soil] - t.turf) * k;
    this.camBack += (12 + TRAILER_LENGTH[tr.trailer] * 0.8 - this.camBack) * k;

    const rig = this.rig;
    // The truck is wherever the driver has steered it; the body rolls a
    // little out of a turn.
    const pose = { x: tr.wx, z: tr.wz, heading: tr.h };
    if (from && Math.hypot(from.x - tr.wx, from.z - tr.wz) < 3) {
      const a = Math.min(1, Math.max(0, from.a));
      pose.x = from.x + (tr.wx - from.x) * a;
      pose.z = from.z + (tr.wz - from.z) * a;
      pose.heading = from.h + Math.atan2(Math.sin(tr.h - from.h), Math.cos(tr.h - from.h)) * a;
    }
    this.lean += (tr.yaw * 0.05 - this.lean) * (1 - Math.exp(-dt * 5));
    const lean = this.lean;
    const g = rig.group;
    g.position.set(pose.x, 0, pose.z);
    g.rotation.y = -pose.heading;
    // The trailer follows its hitch, so it swings wide and straightens late.
    if (this.trailerHeading === null || Math.abs(Math.sin((pose.heading - this.trailerHeading) / 2)) > 0.6) this.trailerHeading = pose.heading;
    this.trailerHeading += (tr.speed / (TRAILER_LENGTH[tr.trailer] / 2 + 2)) * Math.sin(pose.heading - this.trailerHeading) * dt;
    rig.trailer.rotation.y = pose.heading - this.trailerHeading;

    // A hit is one short jolt that dies away, not a rattle for the whole recovery.
    rig.body.position.y = Math.sin(now * 34) * 0.03 * Math.min(1, this.shake * 4);
    rig.body.rotation.z = lean;
    for (const w of rig.wheels) w.rotation.x -= (tr.speed * dt) / 0.4;
    for (const w of rig.trailerWheels) w.rotation.x -= (tr.speed * dt) / 0.45;
    rig.beacon.material.emissiveIntensity = Math.sin(now * 8) > 0 ? 1.6 : 0.2;
    // A dump or a swap empties the trailer.
    if (tr.fill < this.lastFill - 0.01) {
      // At the transfer station the load pours out of the trailer and into
      // the building, genie style, one item after another.
      const block = seg.kind === "transfer" && this.blocks.get(seg.key);
      if (block) {
        block.group.updateMatrixWorld();
        const to = block.group.localToWorld(new THREE.Vector3(ROAD.half + 12.2, 3.2, -seg.L / 2)); // through the middle bay door
        this.cargo.forEach((item, i) => {
          const from = item.getWorldPosition(new THREE.Vector3());
          const puller = new THREE.Group();
          puller.position.copy(from);
          item.removeFromParent();
          item.position.set(0, 0, 0);
          puller.add(item);
          this.scene.add(puller);
          this.pouring.push({ puller, from, to, t: -i * 0.08 });
        });
      } else for (const item of this.cargo) item.removeFromParent();
      this.cargo = [];
    }
    this.lastFill = tr.fill;
    for (const p of [...this.pouring]) {
      p.t += dt / 0.8;
      if (p.t < 0) continue;
      const t = Math.min(1, p.t);
      p.puller.position.lerpVectors(p.from, p.to, t * t * (3 - 2 * t));
      p.puller.position.y += Math.sin(t * Math.PI) * 3.2;
      p.puller.lookAt(p.to);
      const squeeze = Math.max(0.05, 1 - t ** 1.4 * 0.95);
      p.puller.scale.set(squeeze, squeeze, 1 + Math.sin(t * Math.PI) * 2.4);
      if (t >= 1) {
        this.scene.remove(p.puller);
        this.pouring.splice(this.pouring.indexOf(p), 1);
      }
    }
    for (const item of this.cargo) {
      // Each item lands with a little bounce.
      const pop = (item.userData.pop = Math.min(1, item.userData.pop + dt * 5));
      item.scale.setScalar(item.userData.size * (0.4 + 0.6 * pop + Math.sin(pop * Math.PI) * 0.25));
    }

    g.updateMatrixWorld();
    this.crewTick(dt, tr);
    return pose;
  }

  // People on the pavements of the streets in shot.
  walk(dt, now) {
    for (const [key, block] of this.blocks) {
      block.shown = this.trucks.some((t) => this.seen(block, t));
      block.group.visible = block.shown;
      if (!block.shown) continue;
      // People on the pavement keep out of the ring of a pickup that is
      // still waiting: they turn back before it. The block is laid out one
      // way and the street's pickups the way it was last driven.
      const edge = this.town.get(key);
      const waiting = (edge?.bins ?? []).filter((b) => b.state === "out").map((b) => ({ s: edge.canon ? b.s : block.L - b.s, side: edge.canon ? b.side : -b.side }));
      for (const w of block.walkers) {
        w.s += w.dir * w.pace * dt;
        for (const b of waiting) {
          if (b.side !== Math.sign(w.mesh.position.x)) continue;
          const gap = b.s - w.s;
          if (Math.abs(gap) < RING + 1.2) {
            // Already inside (the pickup turned up around them): step out.
            w.dir = gap > 0 ? -1 : 1;
            w.s = b.s - Math.sign(gap || 1) * (RING + 1.2);
          } else if (gap * w.dir > 0 && Math.abs(gap) < RING + 1.6) w.dir *= -1;
        }
        if (w.s < SETBACK || w.s > block.L - SETBACK) w.dir *= -1;
        w.mesh.position.z = -w.s;
        this.stride(w.mesh, now * 4.5 * w.pace + w.phase, w.dir > 0 ? 0 : Math.PI);
      }
    }
  }

  // One street's contents for one crew driving it: the route boards, the
  // light, the pickups and what is in the way.
  tend(area, sim, dt, now) {
    const seg = sim.seg;
    const tr = sim.truck;
    this.updateSigns(area, sim);
    this.tendLight(area, now);
    for (const b of area.seg.bins) {
      const tag = area.tags.get(b.id);
      if (tag) tag.visible = b.state === "out";
      const ring = area.rings.get(b.id);
      if (ring) {
        ring.visible = b.state === "out";
        const near = area.seg === seg && b.s - tr.s > -4 && b.s - tr.s < 30;
        this.ringLit(ring, near, near && sim.inReach(b.side));
      }
      const mesh = area.bins.get(b.id);
      if (!mesh) continue;
      if (b.state === "got" && !mesh.userData.done) {
        mesh.userData.done = true;
        this.fetch(mesh, b, sim);
      } else if ((b.state === "missed" || b.state === "lead") && !mesh.userData.faded) {
        mesh.userData.faded = true;
        if (b.state === "missed" && mesh.userData.body) mesh.userData.body.material = GREY();
      }
      for (const c of mesh.children) if (c.userData.spin) c.rotation.y += dt * 2.5;
    }
    for (const o of area.seg.obstacles) {
      const mesh = area.obstacles.get(o.id);
      if (!mesh) continue;
      if (o.kind === "traffic") {
        mesh.position.z = -o.s;
        mesh.visible = o.s < area.seg.L + 110;
      } else if (o.kind === "ped") {
        this.tendPed(mesh, o, o.hit, tr.x, dt, now);
        continue;
      }
      if (!o.hit || mesh.userData.knocked) continue;
      this.knock(mesh, o, tr.x);
    }
  }

  // The loader of the truck in hand fetches it, levels it or pulls it out, all by hand.
  fetch(mesh, b, sim) {
    const how = b.level ? b.level.role : b.kind === "valet" ? "valet" : IN_PLACE.has(b.kind) ? "work" : mesh.userData.loose?.length ? "bags" : "item";
    // A service mini-game: in at the building first, then the usual.
    this.crewJob(JOBS[b.kind] && sim.job?.kind === b.kind ? "job" : how, mesh, b, how);
  }

  // A red is shown as a short yellow first.
  tendLight(area, now) {
    if (!area.light) return;
    const state = area.seg.light.state;
    if (state === "red") area.redAt ??= now;
    const show = state === "far" ? "green" : state === "red" && now - area.redAt < 0.6 ? "yellow" : state;
    for (const [name, mats] of Object.entries(area.light)) for (const m of mats) m.emissiveIntensity = name === show ? 4 : 0;
  }

  ringLit(ring, near, reach) {
    ring.userData.line.color.setHex(reach ? 0x8fe03a : 0xffffff);
    ring.userData.line.opacity = reach ? 0.95 : near ? 0.7 : 0.35;
    ring.userData.wash.color.setHex(reach ? 0x8fe03a : 0xffffff);
    ring.userData.wash.opacity = reach ? 0.2 : 0.06;
  }

  // A resident who gets clipped jumps back to the kerb. truckX: where across
  // the street the truck that hit them is, in the area's frame.
  tendPed(mesh, o, hit, truckX, dt, now) {
    const tx = hit ? (mesh.userData.flee ??= Math.sign(o.x - truckX || o.from) * (ROAD.half + 0.8)) : o.x;
    mesh.position.x += (tx - mesh.position.x) * Math.min(1, dt * (hit ? 6 : 30));
    mesh.position.y = Math.abs(mesh.position.x) > ROAD.half ? 0.16 : 0;
    const moving = o.state === "cross" || (hit && Math.abs(tx - mesh.position.x) > 0.2);
    this.stride(mesh, moving ? now * 9 : 0, moving ? ((hit ? tx > mesh.position.x : o.from < 0) ? -Math.PI / 2 : Math.PI / 2) : undefined);
  }

  knock(mesh, o, truckX) {
    mesh.userData.knocked = true;
    if (o.kind === "lane" && o.what !== "pothole") {
      mesh.rotation.z = Math.PI / 2.4;
      mesh.position.x += Math.sign(o.x - truckX || 1) * 1.0;
    } else {
      mesh.rotation.y += 0.12;
    }
  }

  // A street of a shared town, for every crew: pickups taken go with the
  // loader of the crew that took them; a crew that hits something knocks it.
  tendStreet(area, crews, dt, now) {
    const e = area.seg.edge;
    // Where across the street a crew's truck is, in the street's own frame.
    const across = (c) => (c.seg.edge !== e ? 0 : c.seg.canon ? c.truck.x : -c.truck.x);
    for (const b of e.bins) {
      const tag = area.tags.get(b.id);
      if (tag) tag.visible = b.state === "out";
      const ring = area.rings.get(b.id);
      if (ring) ring.visible = b.state === "out";
      const mesh = area.bins.get(b.id);
      if (!mesh) continue;
      if (b.state === "got" && !mesh.userData.done) {
        // Whoever took it; failing that, whoever is nearest.
        const at = mesh.getWorldPosition(new THREE.Vector3());
        const t = this.trucks[this.gotBy.get(b.id)] ?? this.trucks.reduce((x, y) => (x.rig.group.position.distanceTo(at) <= y.rig.group.position.distanceTo(at) ? x : y));
        mesh.userData.done = true;
        this.cur = t;
        this.fetch(mesh, b, t.sim);
      }
      for (const c of mesh.children) if (c.userData.spin) c.rotation.y += dt * 2.5;
    }
    for (const o of e.obstacles) {
      const mesh = area.obstacles.get(o.id);
      if (!mesh) continue;
      const by = crews.find((c) => c.mine.get(o)?.hit);
      if (o.kind === "ped") {
        this.tendPed(mesh, o, !!by, by ? across(by) : 0, dt, now);
        continue;
      }
      if (!by || mesh.userData.knocked) continue;
      this.knock(mesh, o, across(by));
    }
  }

  // One crew's own things on a street: its route boards, its light, the car ahead of it.
  tendLane(lane, sim, now) {
    this.updateSigns(lane, sim);
    this.tendLight(lane, now);
    for (const o of lane.seg.light ? lane.seg.obstacles : []) {
      const mesh = lane.obstacles.get(o.id);
      if (!mesh) continue;
      mesh.position.z = -o.s;
      mesh.visible = o.s < lane.seg.L + 110;
      if (o.hit && !mesh.userData.knocked) this.knock(mesh, o, sim.truck.x);
    }
  }

  // The rings of a shared town light up for the crew whose view is being drawn.
  ringsFor(sim) {
    const seg = sim.seg;
    const tr = sim.truck;
    for (const area of this.streets.values()) {
      const mine = area.seg.edge === seg.edge;
      for (const b of area.seg.edge.bins) {
        const ring = area.rings.get(b.id);
        if (!ring?.visible) continue;
        const s = seg.canon ? b.s : seg.L - b.s;
        const near = mine && s - tr.s > -4 && s - tr.s < 30;
        this.ringLit(ring, near, near && sim.inReach(seg.canon ? b.side : -b.side));
      }
    }
  }

  // Things worked on where they stand.
  fly(dt) {
    for (const fly of [...this.flying]) {
      fly.t += dt / 0.6;
      if (fly.t < 0) continue; // waiting for the bags to be lifted off first
      const t = Math.min(1, fly.t);
      if (fly.inPlace === "dumpster") {
        // Leveled: the heap packs down and the lid closes.
        if (!fly.lidOnly) {
          fly.mesh.userData.heap.scale.y = 1 - t * 0.75;
          fly.mesh.userData.heap.position.y = -t * 0.6;
        }
        fly.mesh.userData.lid.rotation.x = -1.2 * (1 - t);
        fly.mesh.userData.lid.position.set(0, 1.95 - t * 0.5, -0.6 + t * 0.6);
      } else {
        const u = fly.mesh.userData;
        // A compactor pulled to the kerb for the hauler, a dumpster towed off.
        if (u.slide) fly.mesh.position.x = fly.side * (ROAD.binX - easeOut(t) * 1.2);
        // Mess swept, stains washed off, a smell treated, a wheel picked up.
        for (const m of u.fade ?? []) m.scale.setScalar(Math.max(0.001, 1 - easeOut(t)));
        // A tipped dumpster set back on its wheels.
        if (u.upright) u.upright.rotation.x = -0.16 * (1 - easeOut(t));
      }
      if (t >= 1) this.flying.splice(this.flying.indexOf(fly), 1);
    }
  }

  // The chase camera behind the truck in hand, and the feel of its speed.
  chase(dt, now, pose) {
    const tr = this.sim.truck;
    const rig = this.rig;
    const g = rig.group;
    // The camera swings round behind the truck a beat late, so a turn reads
    // as the truck turning rather than the world spinning.
    if (this.camHeading === null || Math.abs(Math.sin((pose.heading - this.camHeading) / 2)) > 0.75) this.camHeading = pose.heading;
    this.camHeading += Math.sin(pose.heading - this.camHeading) * (1 - Math.exp(-dt * 4.2));
    const back = forward(this.camHeading);
    const camTarget = new THREE.Vector3(g.position.x - back.x * (this.camBack + 3), 14, g.position.z - back.z * (this.camBack + 3));
    if (!this.cam || this.cam.distanceTo(camTarget) > 50) this.cam = camTarget.clone();
    this.cam.lerp(camTarget, 1 - Math.exp(-dt * 8));
    this.camera.position.copy(this.cam);
    this.shake = Math.max(0, this.shake - dt);
    if (this.shake > 0) {
      // A small sideways knock that settles; the picture does not bounce.
      this.camera.position.x += Math.sin(now * 38) * this.shake * 0.35;
      this.camera.position.y += Math.sin(now * 31) * this.shake * 0.08;
    }
    const ahead = pose.heading - this.camHeading;
    const look = forward(this.camHeading + Math.atan2(Math.sin(ahead), Math.cos(ahead)) / 2);
    this.camera.lookAt(g.position.x + look.x * 16, 1.2, g.position.z + look.z * 16);

    // Speed feel. The view opens a little as the truck picks up and when it
    // is flat out, and the corners of the picture streak. The rules step at
    // their own rate, so the speed is smoothed before its change is read.
    const was = this.pace ?? tr.speed;
    this.pace = was + (tr.speed - was) * (1 - Math.exp(-dt * 6));
    const gain = dt > 0 ? Math.min(1, Math.max(-1, (this.pace - was) / dt / 5)) : 0;
    this.surge += (gain - this.surge) * (1 - Math.exp(-dt * 4));
    const fast = Math.min(1, Math.max(0, (this.pace - 11) / 9));
    const push = Math.max(0, this.surge);
    this.rush += (Math.min(1, fast * 0.8 + push * 0.6) - this.rush) * (1 - Math.exp(-dt * 3));
    const fov = 50 + fast * 4.5 + push * 3.5;
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-dt * 3));
      this.camera.updateProjectionMatrix();
    }
    if (rig.brake) rig.brake.visible = this.surge < -0.12 || tr.speed < 0.6;
    // Grinding along the kerb with the wheel still turned into it.
    if (Math.abs(tr.x) > ROAD.maxX - 0.04 && tr.steer * Math.sign(tr.x) > 0.3 && tr.speed > 5 && Math.random() < dt * 40) {
      const at = rig.group.localToWorld(new THREE.Vector3(Math.sign(tr.x) * 1.05, 0.12, (Math.random() - 0.5) * 4));
      const f = forward(pose.heading);
      this.sparks.burst(at, new THREE.Vector3(-f.x, 0, -f.z), 3, tr.speed * 0.5);
    }
  }

  // Draw the picture from the truck in hand's camera: the whole screen, or
  // (view) its slice of a split screen.
  draw(now, view = null) {
    const sim = this.sim;
    const g = this.rig.group;
    const night = this.sky.update(clockAt(sim.dayT ?? sim.t), g.position, this.camera);
    if (view !== null) {
      // This view's own sun, where the sky has just put the main one.
      const main = this.sky.sun;
      const sun = this.suns[view];
      if (sun !== main) {
        sun.position.copy(main.position);
        sun.target.position.copy(main.target.position);
        sun.color.copy(main.color);
      }
      const light = main.intensity;
      for (const other of this.suns) other.intensity = other === sun ? light : 0;
      sun.shadow.needsUpdate ||= this.frameNo % this.views === view || !sun.primed;
      sun.primed = true;
    }
    // The town's transforms are worked out once a frame, not once for every
    // picture drawn of it (the mirror, each view); only the sky and the sun
    // move from one view to the next.
    if (view === null || view === 0) this.scene.updateMatrixWorld();
    else for (const o of [this.sky.group, ...this.suns.flatMap((sun) => [sun, sun.target])]) o.updateMatrixWorld();
    this.scene.matrixWorldAutoUpdate = false;
    for (const t of this.trucks) t.rig.spot.intensity = night * 380;
    this.rig.lampMat.emissiveIntensity = 0.3 + night * 4;
    // Lit windows are a soft indoor glow, not floodlights: kept under the
    // level where the picture starts to bloom.
    for (const m of nightMats) m.emissiveIntensity = night * 0.85 * (m.userData.lit ?? 1);
    for (const g of glows) g.material.emissiveIntensity = g.day + (g.night - g.day) * night;
    this.scene.environmentIntensity = 0.32 - 0.1 * night;
    const lawn = this.ground.material.userData.uniforms;
    lawn.uFlat.value.copy(this.cur.flat);
    lawn.uTurf.value = this.cur.turf;
    // After dark anything brighter than white blooms: lamps, neon, tail
    // lights. By day only the sun and its glints do.
    this.final.uniforms.uBloom.value = this.bloom.enabled ? 1 : 0;
    this.bloom.strength = 0.12 + night * 0.4;
    this.bloom.threshold = 1.6 - night * 0.65;
    this.bloom.radius = 0.45 + night * 0.2;
    env.night.value = night;
    env.time.value = now % 3600;
    env.px.value = (innerHeight * this.renderer.getPixelRatio()) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    updateDimmers(night);
    this.updateRibbon(sim);

    // The sun's shafts while it is low and in shot (full quality only).
    const u = this.final.uniforms;
    u.uSpeed.value = this.rush;
    u.uShafts.value = 0;
    if (this.quality === 0 && this.sky.glow > 0.05 && this.sky.disc.visible) {
      const p = this.sky.disc.getWorldPosition(new THREE.Vector3()).project(this.camera);
      if (p.z < 1 && Math.abs(p.x) < 1.5 && p.y > -1.2 && p.y < 1.6) {
        u.uSun.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
        u.uSunColor.value.copy(this.sky.sunColor);
        u.uShafts.value = this.sky.glow * (1 - Math.max(0, Math.abs(p.x) - 1) * 2);
      }
    }

    // The town mirrored in the wet road: strongest at night, when there are
    // lights to mirror; by day a sheen of sky.
    // It is drawn every other frame: a mirror image one frame old is still
    // in the right place on the road, and nobody can tell. Split, each view
    // has its own, and they take turns: one mirror is drawn a frame.
    const mirror = this.mirrors[view ?? 0];
    wetUniforms.uReflOn.value = mirror.on ? 0.3 + 0.8 * night : 0;
    if (view === null) {
      this.odd = !this.odd;
      if (mirror.on && (this.odd || !mirror.primed)) mirror.render(this.renderer, this.scene, this.camera, [this.sky.group]);
    } else if (mirror.on && (this.frameNo % SPLIT_MIRROR_EVERY === Math.round((view * SPLIT_MIRROR_EVERY) / this.views) || !mirror.primed)) mirror.render(this.renderer, this.scene, this.camera, [this.sky.group]);
    else mirror.use();

    const r = this.renderer;
    if (view !== null) {
      const w = innerWidth / this.views;
      r.setViewport(w * view, 0, w, innerHeight);
      r.setScissor(w * view, 0, w, innerHeight);
      r.setScissorTest(true);
    }
    this.renderPass.camera = this.camera;
    if (this.quality === 2) r.render(this.scene, this.camera);
    else {
      // The composer leaves its two buffers swapped whenever an odd number of
      // passes ran, which would put every other frame of the town in the
      // unsmoothed one (thin bright things then blink). Start each frame the same way round.
      this.composer.readBuffer = this.composer.renderTarget2;
      this.composer.writeBuffer = this.composer.renderTarget1;
      this.composer.render();
    }
    if (view !== null) {
      r.setScissorTest(false);
      r.setViewport(0, 0, innerWidth, innerHeight);
    }
    this.scene.matrixWorldAutoUpdate = true;
  }
}

for (const key of OWN) Object.defineProperty(World.prototype, key, { get() { return this.cur[key]; }, set(v) { this.cur[key] = v; } });
