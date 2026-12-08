// Downloaded art: a real car model, photo-based surface textures and a city
// sky for reflections. Everything is loaded once, before the world is built,
// so the builders can use it synchronously. Licences: public/assets/LICENSES.md.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clone as cloneRigged } from "three/addons/utils/SkeletonUtils.js";
import { MeshoptSimplifier } from "meshoptimizer/simplifier";
import { env, interiorTexture } from "./fx.js";
import { setAllyLogo } from "./neon.js";
import { PROPS } from "../shared/cargo.js";
import { BASE } from "../shared/base.js";

// Each surface and how big one tile of it is in the world, in metres.
export const SURFACES = {
  Asphalt012: { size: [6, 6] },
  PavingStones070: { size: [3, 3] },
  Bricks059: { size: [3, 3] },
  Plaster001: { size: [4, 4] },
  Facade018A: { size: [18, 18], emission: true, metal: true }, // brick walk-up, six floors a tile
  Facade020B: { size: [22, 26], emission: true, metal: true }, // dark brick, big windows
  Facade017: { size: [40, 44], emission: true }, // office tower
  Facade013: { size: [60, 70], emission: true }, // dense skyscraper
  Facade001: { size: [30, 30], metal: true }, // glass curtain wall
};

// Scanned furniture and props for the pickups: which model each kerbside
// item uses, and how big its longest side should be in metres. `count` makes
// a small heap of them.
// Models only ever used for excluded items, which stay on the kerb.
const KERB_ONLY = new Set(["old_tyre", "spray_paint_bottles", "plastic_jerrycan", "Barrel_01"]);

// Anything that goes in the trailer is kept light, so a full load reads as
// separate things and not one dark mass. A dark surface is brightened to a
// pale version of itself: its own colours scaled up, plus a little even
// light where it is close to black.
const LIGHT = 0.55; // how bright a loaded item is on average, 0 to 1 as seen
function brighten(m) {
  if (!m || m.userData.brightened) return;
  m.userData.brightened = true;
  let seen = Math.sqrt(0.299 * m.color.r + 0.587 * m.color.g + 0.114 * m.color.b);
  const img = m.map?.image;
  if (img) {
    try {
      const c = document.createElement("canvas");
      c.width = c.height = 16;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(img, 0, 0, 16, 16);
      const d = g.getImageData(0, 0, 16, 16).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
      seen *= sum / (d.length / 4);
    } catch {
      return; // cannot read the picture: leave the model as it is
    }
  }
  if (seen >= LIGHT) return;
  const lin = (v) => v ** 2.2;
  const gain = Math.min(6, lin(LIGHT) / Math.max(0.004, lin(seen)));
  m.color.multiplyScalar(gain);
  const lift = Math.max(0, lin(LIGHT) - lin(seen) * gain);
  if (lift > 0.01 && !m.emissiveMap) {
    m.emissive.setScalar(lift);
    m.emissiveIntensity = 1;
  }
}

const props = {}; // model id -> scene, sized to 1 m on its longest side and sitting on the ground

const maps = {}; // surface id -> { map, normalMap, roughnessMap, emissiveMap?, metalnessMap? }
let car = null; // { parts: [{ geometry, material, paint }], paints }
export let skyTexture = null;
export const grassMaps = {}; // the lawn: { map, normalMap }

export async function loadAssets() {
  const loader = new THREE.TextureLoader();
  const load = async (id, kind, colour) => {
    const t = await loader.loadAsync(`${BASE}assets/tex/${id}_${kind}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const jobs = Object.entries(SURFACES).map(async ([id, spec]) => {
    maps[id] = {
      map: await load(id, "Color", true),
      normalMap: await load(id, "NormalGL"),
      roughnessMap: await load(id, "Roughness"),
      ...(spec.emission && { emissiveMap: await load(id, "Emission", true) }),
      ...(spec.metal && { metalnessMap: await load(id, "Metalness") }),
    };
  });
  jobs.push(new HDRLoader().loadAsync(BASE + "assets/hdri/potsdamer_platz_1k.hdr").then((t) => {
    t.mapping = THREE.EquirectangularReflectionMapping;
    skyTexture = t;
  }));
  jobs.push(new GLTFLoader().loadAsync(BASE + "assets/models/CarConcept.glb").then(prepareCar));
  jobs.push(load("Grass004", "Color", true).then((t) => (grassMaps.map = t)), load("Grass004", "NormalGL").then((t) => (grassMaps.normalMap = t)));
  // The wordmark for Ally's own billboard; the board falls back to text without it.
  jobs.push(new Promise((done) => {
    const img = new Image();
    img.onload = () => (setAllyLogo(img), done());
    img.onerror = done;
    img.src = BASE + "ally-logo.svg";
  }));
  for (const id of new Set(Object.values(PROPS).map((p) => p[0]))) {
    jobs.push(new GLTFLoader().loadAsync(`${BASE}assets/models/ph/${id}/${id}.gltf`).then((gltf) => {
      const scene = gltf.scene;
      const box = new THREE.Box3().setFromObject(scene);
      const size = box.getSize(new THREE.Vector3());
      const mid = box.getCenter(new THREE.Vector3());
      const k = 1 / Math.max(size.x, size.y, size.z);
      scene.position.set(-mid.x * k, -box.min.y * k, -mid.z * k);
      scene.scale.setScalar(k);
      scene.traverse((o) => {
        if (o.isMesh) o.castShadow = o.receiveShadow = true;
        if (o.isMesh && !KERB_ONLY.has(id)) brighten(o.material);
      });
      const holder = new THREE.Group();
      holder.add(scene);
      props[id] = holder;
    }));
  }
  const BUILDINGS = ["garden", "luxury", "luxury_b", "tower_a", "tower_b", "tower_c", "tower_d", "apt_motel", "apt_student", "apt_modern", "apt_town", "shop_taco", "shop_hardware", "shop_grocery", "shop_strip", "shop_gas", "shop_auto", "shop_coffee"];
  const OTHERS = ["pickup", "wheel", "trailer_14", "trailer_20", "trailer_30", "tree_a", "tree_b", "tree_c", "car_hatch", "car_saloon", "car_van"];
  const names = [...BUILDINGS, ...OTHERS];
  const models = names.map((name) => new GLTFLoader().loadAsync(`${BASE}assets/models/built/${name}.glb`));
  jobs.push(loader.loadAsync(BASE + "assets/tex/leaves.png").then((t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    leafMap = t;
  }));
  for (const id of ["a", "b", "c", "d", "e", "f"]) {
    jobs.push(new GLTFLoader().loadAsync(`${BASE}assets/models/built/person_${id}.glb`).then((gltf) => {
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        // Hair is cut out of its texture; nothing here needs real blending.
        Object.assign(o.material, { transparent: false, alphaTest: 0.5, depthWrite: true });
        o.castShadow = true;
      });
      const height = new THREE.Box3().setFromObject(gltf.scene).max.y;
      people.push({ scene: gltf.scene, walk: gltf.animations[0], height });
    }));
  }
  await Promise.all(jobs);
  Object.assign(builtMaterials, buildingMaterials());
  (await Promise.all(models)).forEach((gltf, i) => {
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.material = builtMaterials[o.material.name] ?? builtMaterials.concrete;
      if (o.material === builtMaterials.glass_lit) tagWindows(o.geometry);
      o.castShadow = true;
      o.receiveShadow = o.material !== builtMaterials.leaves;
    });
    const size = new THREE.Box3().setFromObject(gltf.scene).getSize(new THREE.Vector3());
    built[names[i]] = { scene: gltf.scene, length: Math.round(size.z) - 1 };
  });
}

const people = []; // MakeHuman residents: { scene, walk clip, height in metres }

// A resident, `height` metres tall, facing -z. `userData.walk(t)` poses them
// t seconds into their one-second stride; `bright` lifts them out of the dark
// for the ones who step into the road.
export function personModel(pick, height, bright = false) {
  const p = people[Math.floor(pick * people.length) % people.length];
  const body = cloneRigged(p.scene);
  body.scale.setScalar(height / p.height);
  if (bright) {
    body.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      o.material.emissive.set(0xffffff);
      o.material.emissiveMap = o.material.map;
      o.material.emissiveIntensity = 0.3;
    });
  }
  const mixer = new THREE.AnimationMixer(body);
  mixer.clipAction(p.walk).play();
  mixer.setTime(0);
  const holder = new THREE.Group();
  holder.add(body);
  holder.userData.walk = (t) => mixer.setTime(t);
  return holder;
}

let leafMap = null;
// The materials behind the Blender-built models, by the name each was given there.
export const builtMaterials = {};

// A Blender-built model that is not a building: truck, wheel, trailer, tree.
export function model(name) {
  return built[name].scene.clone();
}

const built = {}; // building name -> { scene, length along the street }
// Materials whose light comes on after dark: { material, day, night } intensities.
export const glows = [];

// The Blender buildings arrive with named, untextured materials and UVs in
// metres. Give each name its real surface here, so every building shares them.
function buildingMaterials() {
  const tiled = (id, colour, extra = {}) => {
    const [tw, th] = SURFACES[id].size;
    const m = new THREE.MeshStandardMaterial({ color: colour, ...extra });
    for (const slot of ["map", "normalMap", "roughnessMap"]) {
      const t = maps[id][slot].clone();
      t.repeat.set(1 / tw, 1 / th);
      t.needsUpdate = true;
      m[slot] = t;
    }
    return m;
  };
  const flat = (colour, extra = {}) => new THREE.MeshStandardMaterial({ color: colour, roughness: 0.8, ...extra });
  // Awning canvas: the colour in broad stripes with cream, along the shopfront
  // (the models' texture coordinates are metres, so a stripe is 40 cm).
  const striped = (colour) => {
    const m = flat(colour, { roughness: 0.75 });
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAwning;").replace("#include <project_vertex>", "#include <project_vertex>\n\tvAwning = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vAwning;")
        .replace("#include <color_fragment>", "#include <color_fragment>\n\tdiffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.93, 0.9, 0.82 ), step( 0.5, fract( ( vAwning.x + vAwning.z ) * 1.25 ) ) );");
    };
    m.customProgramCacheKey = () => "awning";
    return m;
  };
  const lit = (colour, glow, day, night) => {
    const m = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.15, metalness: 0.2, emissive: glow, emissiveIntensity: day });
    glows.push({ material: m, day, night });
    return m;
  };
  return {
    wall_brick: tiled("Bricks059", 0xffffff),
    wall_dark: tiled("Bricks059", 0x7a6a66),
    wall_plaster: tiled("Plaster001", 0xeee6d6),
    wall_concrete: tiled("Plaster001", 0xa9aaa8),
    wall_tan: tiled("Plaster001", 0xd2b48c),
    wall_cream: tiled("Plaster001", 0xf1e6cc),
    wall_white: tiled("Plaster001", 0xf6f4ef),
    // Shop and door colours.
    paint_yellow: flat(0xf4c020, { roughness: 0.7 }),
    paint_red: flat(0xc8231d, { roughness: 0.6 }),
    paint_orange: flat(0xf26a1b, { roughness: 0.6 }),
    paint_teal: flat(0x1f8f8a, { roughness: 0.6 }),
    paint_blue: flat(0x1d4f9e, { roughness: 0.6 }),
    roof_red: flat(0xa5412c, { roughness: 0.9 }),
    concrete: flat(0x9c9c98),
    trim: flat(0xe6e2da, { roughness: 0.6 }),
    core: flat(0x0c0d0f),
    shadow: flat(0x08090a),
    glass_dark: flat(0x16222e, { roughness: 0.06, metalness: 0.9 }),
    glass_blue: flat(0x27425c, { roughness: 0.05, metalness: 0.9 }),
    glass_lit: rooms(lit(0x3a342a, 0xffd9ae, 0.1, 1.05)),
    store_glass: shopfront(lit(0x4a4234, 0xffe2b4, 0.4, 1.35)),
    rail_glass: new THREE.MeshStandardMaterial({ color: 0xa9c8d6, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.35 }),
    metal: flat(0x2c2f33, { roughness: 0.45, metalness: 0.7 }),
    metal_light: flat(0xb9bdc2, { roughness: 0.5, metalness: 0.5 }),
    roof: flat(0x45484d),
    roof_tile: flat(0x6b4a3c, { roughness: 0.9 }),
    awning_a: striped(0x9c2f2a),
    awning_b: striped(0x1f5f4a),
    awning_c: striped(0x2f4f8a),
    beacon: lit(0x330000, 0xff2a1a, 1.5, 4),
    // Truck and trailers.
    paint_white: new THREE.MeshPhysicalMaterial({ color: 0xf2f3f1, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.12 }),
    paint_green: new THREE.MeshPhysicalMaterial({ color: 0x7eb141, roughness: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.2 }),
    paint_deep: new THREE.MeshPhysicalMaterial({ color: 0x3f6a23, roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.35 }),
    glass: flat(0x0d151b, { roughness: 0.04, metalness: 0.95 }),
    trim_black: flat(0x141516, { roughness: 0.6 }),
    door: flat(0xd9dcdd, { roughness: 0.45, metalness: 0.35 }),
    tarp: flat(0x22282c, { roughness: 0.85 }),
    tyre: flat(0x101112, { roughness: 0.9 }),
    rim: flat(0xc9cdd1, { roughness: 0.4, metalness: 0.6 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xfff0c0, emissiveIntensity: 0.3 }),
    tail: lit(0x7a0f0c, 0xff2a1a, 0.6, 3.4),
    amber: lit(0x8a4a00, 0xff8a00, 0.4, 2.4),
    // Other cars: their paint is swapped per car, their lamps are off unless driven (see cars.js).
    car_paint: flat(0x8f979f),
    car_lamp: flat(0xdfe3e6, { roughness: 0.2, metalness: 0.4 }),
    car_tail: flat(0x6a100c, { roughness: 0.3 }),
    // Trees.
    bark: flat(0x4a3b2f, { roughness: 1 }),
    leaf_core: flat(0x1f3317, { roughness: 1 }),
    // alphaToCoverage: leaf edges are smoothed by the multisampled buffer
    // instead of flipping whole pixels on and off under the street lamps.
    leaves: new THREE.MeshStandardMaterial({ map: leafMap, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.85 }),
    bush_leaves: new THREE.MeshStandardMaterial({ map: leafMap, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.85 }),
  };
}

// Give every window pane in a building's lit glass its own pair of random
// numbers, written where a texture coordinate would go (this glass has no
// texture). Panes are found as the pieces of the mesh that hang together.
function tagWindows(geometry) {
  if (geometry.userData.tagged) return;
  geometry.userData.tagged = true;
  const pos = geometry.attributes.position;
  const parent = new Int32Array(pos.count).map((_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const at = new Map(); // vertices at the same spot are one corner
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 200)},${Math.round(pos.getY(i) * 200)},${Math.round(pos.getZ(i) * 200)}`;
    if (at.has(key)) parent[find(i)] = find(at.get(key));
    else at.set(key, i);
  }
  const index = geometry.index;
  for (let i = 0; i < index.count; i += 3) {
    const a = find(index.getX(i));
    parent[find(index.getX(i + 1))] = a;
    parent[find(index.getX(i + 2))] = a;
  }
  const uv = new Float32Array(pos.count * 2);
  const dice = new Map();
  for (let i = 0; i < pos.count; i++) {
    const root = find(i);
    if (!dice.has(root)) dice.set(root, [Math.random(), Math.random()]);
    uv.set(dice.get(root), i * 2);
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

// Flat windows in the buildings: each room has its own light, some warm,
// some cool, a few the blue of a television, and they go on and off through
// the night, each to its own slow clock.
function rooms(m) {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uRoomTime = env.time;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vRoom;\nvarying vec3 vRoomPos;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n\tvRoom = uv;\n\tvRoomPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uRoomTime;\nvarying vec2 vRoom;\nvarying vec3 vRoomPos;")
      .replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
        {
          // The same building model stands all over town: where it stands shifts the dice.
          float plot = fract( sin( dot( floor( vRoomPos.xz / 26.0 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
          float room = fract( vRoom.x + plot );
          float clock = fract( room * 7.31 + uRoomTime * ( 0.006 + 0.012 * vRoom.y ) );
          float on = smoothstep( 0.0, 0.012, clock ) * ( 1.0 - smoothstep( 0.56, 0.572, clock ) );
          float kind = fract( room * 3.77 );
          vec3 tint = kind < 0.62 ? vec3( 1.0, 0.8, 0.55 ) : kind < 0.86 ? vec3( 0.82, 0.92, 1.0 ) : vec3( 0.45, 0.62, 1.0 );
          // (No television flicker: across a town of windows it read as the picture glitching.)
          totalEmissiveRadiance *= on * tint * ( 0.35 + 0.95 * fract( room * 5.13 ) );
        }`);
  };
  m.customProgramCacheKey = () => "rooms";
  return m;
}

// Shop windows: the lit inside of the shop shows through the glass, one bay
// of shelves and counter repeated along the front.
function shopfront(m) {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.tInterior = { value: interiorTexture };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vShopPos;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n\tvShopPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D tInterior;\nvarying vec3 vShopPos;")
      .replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
        {
          vec3 inside = texture2D( tInterior, vec2( ( vShopPos.x + vShopPos.z ) / 6.0, clamp( vShopPos.y / 3.3, 0.02, 0.98 ) ) ).rgb;
          totalEmissiveRadiance *= inside * 1.25;
          diffuseColor.rgb *= 0.35 + inside * 0.65;
        }`);
  };
  m.customProgramCacheKey = () => "shopfront";
  return m;
}

// A Blender-built building, facing -x (the street, for the right-hand kerb).
export function building(name) {
  const b = built[name];
  return { model: b.scene.clone(), length: b.length };
}

// Which rooms have their lights on: a small sheet of random patches, about
// two in five dark and the rest anywhere from dim to bright, blended at the
// edges so a patch never cuts a window in half with a hard line.
const LIT_N = 32;
const litMask = (() => {
  const data = new Uint8Array(LIT_N * LIT_N * 4);
  for (let i = 0; i < LIT_N * LIT_N; i++) {
    const v = Math.random() < 0.42 ? 14 : 90 + Math.random() * 165;
    data.set([v, v, v, 255], i * 4);
  }
  const t = new THREE.DataTexture(data, LIT_N, LIT_N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // Smaller copies for far walls: unfiltered, a distant facade samples it a
  // room at a time and its windows sparkle as the camera moves.
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
})();

// A material for a w x h metre face of the given surface. Its windows glow at
// night when the surface has an emission map; `lit` collects those materials.
export function surface(id, w, h, { lit, ...opts } = {}) {
  const [tw, th] = SURFACES[id].size;
  const m = new THREE.MeshStandardMaterial({ ...opts });
  for (const [slot, base] of Object.entries(maps[id])) {
    const t = base.clone();
    t.repeat.set(w / tw, h / th);
    t.needsUpdate = true;
    m[slot] = t;
  }
  if (m.metalnessMap) m.metalness = 1;
  if (m.emissiveMap) {
    // After dark a building is not one even sheet of light. Each has its own
    // share of lights on and its own tint (most warm, some cool), and across
    // a facade the lit rooms come in patches: a few floors busy, others dark.
    m.emissive = new THREE.Color(0xffcf96).lerp(new THREE.Color(Math.random() < 0.25 ? 0xdbe6ff : 0xffb061), Math.random() * 0.6);
    m.emissiveIntensity = 0;
    m.userData.lit = 0.35 + Math.random() * 0.65;
    const scale = new THREE.Vector2(tw / 4 / LIT_N, th / 3.2 / LIT_N); // a patch is about a room wide and a floor high
    const shift = new THREE.Vector2(Math.random(), Math.random());
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { litMask: { value: litMask }, litScale: { value: scale }, litShift: { value: shift } });
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D litMask;\nuniform vec2 litScale;\nuniform vec2 litShift;")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n#ifdef USE_EMISSIVEMAP\n\ttotalEmissiveRadiance *= texture2D( litMask, vEmissiveMapUv * litScale + litShift ).r;\n#endif");
    };
    m.customProgramCacheKey = () => "lit-patches";
    lit?.add(m);
  }
  m.userData.owned = true; // its texture clones are disposed with it
  return m;
}

// The downloaded car is a showroom model: 97 meshes with a full interior.
// Keep the outside, merge it down to one mesh per material, sit it on the
// ground facing -z at a normal car's length.
async function prepareCar(gltf) {
  await MeshoptSimplifier.ready;
  gltf.scene.updateMatrixWorld(true);
  const groups = new Map();
  const centre = { Headlight: new THREE.Vector3(), Brakelight: new THREE.Vector3() };
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.material.name;
    if (/^Interior|Dashboard|Floormat|Mechanical|^Brake$|Disc|License/.test(name)) return;
    const g = new THREE.BufferGeometry();
    const src = o.geometry;
    g.setAttribute("position", src.attributes.position.clone());
    g.setAttribute("normal", src.attributes.normal.clone());
    g.setAttribute("uv", src.attributes.uv?.clone() ?? new THREE.BufferAttribute(new Float32Array(src.attributes.position.count * 2), 2));
    g.setIndex(src.index.clone());
    g.applyMatrix4(o.matrixWorld);
    if (centre[name]) centre[name].add(new THREE.Box3().setFromBufferAttribute(g.attributes.position).getCenter(new THREE.Vector3()));
    if (!groups.has(o.material)) groups.set(o.material, []);
    groups.get(o.material).push(g);
  });
  const parts = [...groups].map(([material, list]) => ({ geometry: mergeGeometries(list), material }));
  const box = new THREE.Box3();
  for (const p of parts) box.union(new THREE.Box3().setFromBufferAttribute(p.geometry.attributes.position));
  const size = box.getSize(new THREE.Vector3());
  const mid = box.getCenter(new THREE.Vector3());
  const front = centre.Headlight.clone().sub(centre.Brakelight);
  const fix = new THREE.Matrix4()
    .makeScale(4.6 / Math.max(size.x, size.z), 4.6 / Math.max(size.x, size.z), 4.6 / Math.max(size.x, size.z))
    .multiply(new THREE.Matrix4().makeRotationY(Math.atan2(front.x, front.z) + Math.PI))
    .multiply(new THREE.Matrix4().makeTranslation(-mid.x, -box.min.y, -mid.z));
  let tris = 0;
  for (const p of parts) {
    p.geometry.applyMatrix4(fix);
    // A showroom mesh is far more than a car on the street needs: keep about
    // a tenth of the triangles, which holds the silhouette.
    const index = new Uint32Array(p.geometry.index.array);
    const target = Math.floor((index.length * 0.07) / 3) * 3;
    const points = new Float32Array(p.geometry.attributes.position.array);
    let [slim] = MeshoptSimplifier.simplify(index, points, 3, target, 0.02);
    // Parts made of many loose pieces resist careful simplifying; those get
    // the rougher pass, which is fine at street distance.
    if (slim.length > target * 2.5) [slim] = MeshoptSimplifier.simplifySloppy(index, points, 3, null, Math.max(target, 900), 0.05);
    p.geometry.setIndex(new THREE.BufferAttribute(slim, 1));
    p.geometry.computeBoundingSphere();
    tris += p.geometry.index.count / 3;
    const m = p.material;
    p.paint = /^Paint/.test(m.name);
    if (m.name === "Glass") p.material = new THREE.MeshStandardMaterial({ color: 0x0b1016, roughness: 0.06, metalness: 0.7 });
    else {
      // Showroom extras cost a render pass each; plain paint and metal read fine on the road.
      m.transmission = 0;
      m.iridescence = 0;
    }
  }
  console.info(`car model: ${parts.length} parts, ${Math.round(tris / 1000)}k triangles`);
  car = { parts, paints: new Map() };
}

const PAINTS = [0xf2f2f0, 0xd9dcdf, 0x8f979f, 0x2b2f33, 0x9c2f2a, 0x2f5f9e, 0x14171a, 0x5f6b58];

// The concept car in one of a handful of ordinary paint colours. look is
// 0..1. (cars.js picks between this and the other bodies.)
export function carModel(look, paint) {
  const colour = paint ?? PAINTS[Math.floor(look * PAINTS.length) % PAINTS.length];
  const g = new THREE.Group();
  for (const p of car.parts) {
    let material = p.material;
    if (p.paint) {
      const key = `${material.name}|${colour}`;
      if (!car.paints.has(key)) {
        const m = new THREE.MeshPhysicalMaterial({ color: colour, roughness: 0.32, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.08 });
        if (/2/.test(material.name)) m.color.multiplyScalar(0.55); // the second paint is trim
        car.paints.set(key, m);
      }
      material = car.paints.get(key);
    }
    const mesh = new THREE.Mesh(p.geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  }
  return g;
}

// The scanned model for a pickup's look, or null where there is none and the
// item is built in code instead.
export function propModel(look) {
  const spec = PROPS[look];
  if (!spec) return null;
  const [id, size, count = 1] = spec;
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const one = props[id].clone();
    one.scale.setScalar(size);
    if (count > 1) {
      // Heaped: a ring on the ground, the extras on top, each turned a little.
      const top = i >= 3;
      const a = i * 2.4;
      one.position.set(Math.cos(a) * size * (top ? 0.15 : 0.45), top ? size * 0.5 : 0, Math.sin(a) * size * (top ? 0.15 : 0.45));
      one.rotation.y = a * 1.7;
    }
    g.add(one);
  }
  return g;
}
