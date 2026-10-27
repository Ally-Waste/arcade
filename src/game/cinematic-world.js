import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CollectionEffects } from "./magnet-effects.js";
import { obstacleVariants, ObstacleDealer } from "./obstacles.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import { CHARACTERS, createCharacter } from "./character.js";
import { createBin } from "./waste-bin.js";
import { pickupLooks } from "./pickup-looks.js";
import {
  createCommunity,
  createCommunityVista,
  COMMUNITIES,
} from "./communities.js";
import {
  box,
  ellipsoid,
  cylinder,
  tube,
  textSign,
  mat,
  glow,
  physical,
  bake,
  widen,
  animatedMaterials,
  materialsReady,
} from "./world-kit.js";
import { LANES, PLAYER_Z } from "./model.js";
import { routeTheme, COMMUNITY_DISTANCE } from "./route.js";
import {
  SUN_RIG,
  SHADOW_TIERS,
  NEAREST_GROUND_Z,
  fitSunShadow,
  shadowShiftZ,
} from "./sun.js";

// A new character takes over on the title screen or at the countdown, so a
// run and the result card that ends it keep the runner who played.
const SWAPPABLE = new Set(["ready", "countdown"]);
const CHUNKS = 11,
  LENGTH = 14,
  SCENERY_SHADOW_SHIFT = shadowShiftZ(SUN_RIG, 11.2);
// A strip behind the camera stays drawn while its shadow can still fall on
// ground in view, and is recycled to the far end only after that.
const KEEP_BEHIND = Math.max(
    13,
    NEAREST_GROUND_Z - Math.min(0, SCENERY_SHADOW_SHIFT),
  ),
  RECYCLE_Z = Math.max(28, KEEP_BEHIND + LENGTH / 2);
// Residents set their bins out by hand, so each one turns a few degrees off
// square, never far enough to hide the logo.
function binYaw(id) {
  const hash = [...String(id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) | 0, 7);
  return ((hash % 1000) / 1000) * 0.14;
}
function makeItem(type) {
  const g = new THREE.Group();
  if (type === "box") {
    box(g, mat("#bb8c52", 0.92), 0, 0.52, 0, 1.42, 1.04, 1.18, 0.055);
    box(g, mat("#d5ac70", 0.88), 0, 1.055, 0, 1.45, 0.045, 1.2, 0.018);
    box(g, mat("#dbc39b", 0.7), 0, 0.54, 0.601, 0.22, 1.02, 0.018, 0.006);
    box(g, mat("#dbc39b", 0.7), 0, 1.084, 0, 0.22, 0.014, 1.18, 0.003);
    for (const x of [-0.61, 0.61])
      box(g, mat("#9f773f", 0.9), x, 0.54, 0.602, 0.012, 0.95, 0.008, 0);
    textSign(g, "↑  ↑", 0.35, 0.65, 0.618, 0.38, 0.29, {
      bg: "#c49a64",
      color: "#745633",
      size: 105,
    });
    textSign(g, "HANDLE WITH CARE", -0.2, 0.3, 0.618, 0.7, 0.16, {
      bg: "#b98c55",
      color: "#5a513a",
      size: 45,
    });
  } else if (type === "cart") {
    const fabric = physical("sofa-fabric", {
      color: "#c38565",
      roughness: 0.93,
      sheen: 0.7,
      sheenRoughness: 0.85,
      sheenColor: "#ebbaa0",
    });
    box(g, mat("#856951", 0.8), 0, 0.36, 0, 1.8, 0.26, 1.3, 0.12);
    box(g, fabric, 0, 0.59, 0, 1.78, 0.39, 1.24, 0.15);
    box(g, fabric, 0, 1.06, -0.44, 1.86, 1.1, 0.38, 0.17);
    for (const side of [-1, 1]) {
      box(g, fabric, side * 0.86, 0.84, 0.02, 0.25, 0.83, 1.38, 0.12);
      box(
        g,
        mat("#d39d7e", 0.88),
        side * 0.4,
        0.88,
        0.06,
        0.75,
        0.22,
        1.0,
        0.11,
      );
      for (const z of [-0.48, 0.48])
        cylinder(
          g,
          mat("#624d3c", 0.55),
          side * 0.72,
          0.14,
          z,
          0.06,
          0.08,
          0.28,
          12,
        );
    }
    box(
      g,
      physical("pillow", { color: "#d7c7a0", roughness: 0.95, sheen: 0.5 }),
      -0.3,
      1.13,
      -0.12,
      0.54,
      0.5,
      0.18,
      0.12,
    ).rotation.set(0.1, 0, 0.2);
    // A mattress behind the sofa makes this visibly too tall to jump over.
    const mattress = physical("mattress", {
      color: "#ddd7bc",
      roughness: 0.94,
      sheen: 0.4,
    });
    box(g, mattress, 0.05, 1.6, -0.57, 1.54, 3.0, 0.28, 0.13).rotation.z =
      -0.05;
    // Moving straps: the vertical orange-red bands every dodge carries.
    for (const x of [-0.38, 0.48])
      box(g, mat("#c9542e", 0.9), x, 2.2, -0.42, 0.08, 1.7, 0.014, 0).rotation.z =
        -0.05;
    for (const x of [-0.45, 0, 0.45])
      for (const y of [0.55, 1.1, 1.65, 2.2, 2.75])
        ellipsoid(g, mat("#c1bda8", 0.95), x, y, -0.41, 0.025, 0.025, 0.012);
    tube(
      g,
      mat("#c9c3aa", 0.9),
      [
        [-0.66, 0.2, -0.405],
        [-0.66, 2.95, -0.405],
        [0.7, 2.95, -0.405],
        [0.7, 0.2, -0.405],
      ],
      0.015,
    );
    for (const x of [-0.42, 0.42])
      tube(
        g,
        mat("#a56f54", 0.9),
        [
          [x - 0.3, 0.85, 0.55],
          [x, 0.85, 0.58],
          [x + 0.3, 0.85, 0.55],
        ],
        0.007,
      );
  } else if (type === "bar") {
    for (const side of [-1, 1]) {
      cylinder(
        g,
        mat("#535d50", 0.5, 0.6),
        side * 0.94,
        1.2,
        0,
        0.055,
        0.065,
        2.4,
        12,
      );
      box(g, mat("#445342", 0.65), side * 0.94, 0.07, 0, 0.4, 0.14, 0.7, 0.035);
      ellipsoid(g, glow("#f7bc56", 1.4), side * 0.94, 2.45, 0, 0.09, 0.1, 0.09);
    }
    box(g, mat("#dfb956", 0.5), 0, 1.91, 0, 1.98, 0.65, 0.18, 0.04);
    for (let x = -0.76; x < 0.9; x += 0.4)
      box(
        g,
        mat("#4c4f37", 0.65),
        x,
        1.91,
        0.096,
        0.16,
        0.61,
        0.014,
        0.004,
      ).rotation.z = -0.3;
    textSign(g, "DUCK", 0, 2.49, 0.02, 1.13, 0.29, {
      bg: "#354a39",
      color: "#eff0ca",
      size: 94,
    });
  } else if (type === "magnet") {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.48, 0.13, 16, 40, Math.PI * 1.55),
      physical("magnet", {
        color: "#bcdd79",
        roughness: 0.25,
        metalness: 0.4,
        clearcoat: 1,
        emissive: "#8cbb43",
        emissiveIntensity: 0.9,
      }),
    );
    ring.rotation.z = -Math.PI * 0.275;
    ring.position.y = 1;
    g.add(ring);
    ellipsoid(g, glow("#f0ffd0", 3), 0, 1, 0, 0.13);
    const orbit = new THREE.Mesh(
      new THREE.TorusGeometry(0.72, 0.013, 6, 48),
      glow("#bbeb7c", 2),
    );
    orbit.position.y = 1;
    orbit.rotation.x = 0.9;
    g.add(orbit);
  }
  return g;
}

// A bag arrives as a drawcord plus two film primitives. One mesh with the
// colours in a vertex attribute makes every bag on screen a single draw.
function mergeBag(group) {
  group.updateMatrixWorld(true);
  const parts = [];
  let film = null;
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const geometry = widen(mesh.geometry.clone()).applyMatrix4(mesh.matrixWorld);
    const count = geometry.attributes.position.count;
    const { r, g, b } = mesh.material.color;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    for (const attr of Object.keys(geometry.attributes))
      if (!["position", "normal", "uv", "color"].includes(attr))
        geometry.deleteAttribute(attr);
    parts.push(geometry);
    if (!film || mesh.material.normalMap) film = mesh.material;
  });
  const material = film.clone();
  material.color.set("#ffffff");
  material.vertexColors = true;
  const merged = new THREE.Mesh(mergeGeometries(parts), material);
  merged.castShadow = merged.receiveShadow = true;
  parts.forEach((g) => g.dispose());
  const result = new THREE.Group();
  result.name = group.name;
  result.add(merged);
  return result;
}
export class GameWorld {
  constructor(
    container,
    { lowMotion = false, quality = "high", character = "squirrel" } = {},
  ) {
    this.container = container;
    this.lowMotion = lowMotion;
    this.quality = quality;
    this.startTheme = 0;
    this.elapsed = 0;
    this.preview = 1;
    this.shake = 0;
    this.punch = 0;
    this.dip = 0;
    this.camX = 0;
    this.roll = 0;
    this.wasAirborne = false;
    this.night = 0;
    // The phone tier draws straight to the canvas, so hardware multisampling
    // is its only antialiasing. The composer tiers resolve a quad through it.
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.info.autoReset = false;
    this.renderer.domElement.setAttribute(
      "aria-label",
      "3D apartment community game",
    );
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog("#edccb0", 43, 112);
    this.farCull = -112;
    this.shadowFarZ = SHADOW_TIERS[quality].z[0];
    this.camera = new THREE.PerspectiveCamera(53, 1, 0.15, 170);
    this.fill = new THREE.HemisphereLight("#b9d2e5", "#8f7561", SUN_RIG.fill);
    this.scene.add(this.fill);
    this.sun = new THREE.DirectionalLight(SUN_RIG.color, SUN_RIG.intensity);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.00015;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);
    this.rim = new THREE.DirectionalLight("#d3e6e9", SUN_RIG.rim.intensity);
    this.rim.position.set(...SUN_RIG.rim.position);
    this.scene.add(this.rim);
    RectAreaLightUniformsLib.init();
    this.softbox = new THREE.RectAreaLight("#ffe3bc", SUN_RIG.softbox, 6, 5);
    this.softbox.position.set(-4, 5, 7);
    this.softbox.lookAt(0, 1.2, 2);
    this.scene.add(this.softbox);
    const pmrem = new THREE.PMREMGenerator(this.renderer),
      room = new RoomEnvironment();
    this.environment = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = SUN_RIG.environment;
    room.dispose();
    this.ready = new HDRLoader()
      .loadAsync("/assets/hdri/sky.hdr")
      .then((hdr) => {
        const env = pmrem.fromEquirectangular(hdr);
        this.environment.dispose();
        this.environment = env;
        this.scene.environment = env.texture;
        hdr.dispose();
        pmrem.dispose();
      })
      .catch(() => pmrem.dispose());
    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { night: { value: 0 } },
      vertexShader:
        "varying vec3 vPos;void main(){vPos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
      fragmentShader:
        // The output chunks keep the sky identical whether it is drawn
        // straight to the canvas (phone tier) or through the composer.
        "uniform float night;varying vec3 vPos;void main(){float h=normalize(vPos).y;vec3 day=mix(vec3(1.0,.70,.44),vec3(.35,.62,.75),smoothstep(-.1,.8,h));vec3 dusk=mix(vec3(.48,.30,.42),vec3(.07,.12,.24),smoothstep(-.1,.8,h));gl_FragColor=vec4(mix(day,dusk,night),1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
    });
    this.scene.add(
      new THREE.Mesh(new THREE.SphereGeometry(140, 32, 16), this.skyMaterial),
    );
    if (SUN_RIG.disc) {
      this.sunDisc = new THREE.Mesh(
        new THREE.SphereGeometry(6, 32, 24),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(2.8, 1.8, 0.8),
          fog: false,
        }),
      );
      this.sunDisc.position.set(...SUN_RIG.disc);
      this.scene.add(this.sunDisc);
    }
    const clouds = new THREE.Group();
    for (let i = 0; i < 12; i++)
      ellipsoid(
        clouds,
        mat("#fff0d7", 1),
        (i - 6) * 22,
        24 + (i % 3) * 7,
        -105 - (i % 2) * 10,
        10 + (i % 3) * 2,
        1.7,
        3.5,
      ).rotation.z = ((i % 3) - 1) * 0.05;
    const backdrop = new THREE.Group();
    backdrop.add(clouds);
    for (let i = 0; i < 16; i++) {
      const hill = new THREE.Mesh(
        new THREE.SphereGeometry(1, 16, 10),
        mat(i % 2 ? "#b5b4a0" : "#c9b49a", 1),
      );
      hill.position.set((i - 8) * 17, -8, -115);
      hill.scale.set(19, 14 + (i % 4) * 3, 11);
      backdrop.add(hill);
    }
    // A continuous substrate prevents exposed strip edges at community joins.
    const terrain = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 340),
      mat("#7e896b", 1),
    );
    terrain.rotation.x = -Math.PI / 2;
    terrain.position.set(0, -0.62, -65);
    terrain.receiveShadow = true;
    backdrop.add(terrain);
    // Clouds, hills and the substrate share one flat material class, so they
    // bake into a single draw instead of thirty.
    this.scene.add(bake(backdrop));
    this.templates = [];
    this.sectionBatches = [];
    this.vistaBatches = [];
    for (let theme = 0; theme < COMMUNITIES.length; theme++) {
      const group = createCommunity(theme, theme % 2, { scenery: false });
      this.templates.push(group);
      this.sectionBatches.push(this.makeSectionBatches(group));
      this.vistaBatches.push(
        [0, 1].map((variant) => {
          const vista = createCommunityVista(theme, variant);
          if (!vista) return [];
          this.templates.push(vista);
          return this.makeSectionBatches(vista);
        }),
      );
    }
    this.sections = [];
    this.sectionMatrix = new THREE.Matrix4();
    this.resetSections();
    this.player = createCharacter(CHARACTERS[character].url);
    this.nextPlayer = null;
    this.player.root.position.z = PLAYER_Z;
    this.scene.add(this.player.root);
    const shadowCanvas = document.createElement("canvas");
    shadowCanvas.width = shadowCanvas.height = 64;
    const ctx = shadowCanvas.getContext("2d"),
      gradient = ctx.createRadialGradient(32, 32, 3, 32, 32, 32);
    gradient.addColorStop(0, "rgba(30,40,25,.35)");
    gradient.addColorStop(1, "rgba(30,40,25,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshBasicMaterial({
        map: new THREE.CanvasTexture(shadowCanvas),
        transparent: true,
        depthWrite: false,
      }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.set(0, 0.08, PLAYER_Z);
    this.scene.add(this.shadow);
    this.collectionTarget = new THREE.Vector3();
    this.footPositions = [new THREE.Vector3(), new THREE.Vector3()];
    this.footShadows = this.footPositions.map(() => {
      const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(0.52, 0.65),
        this.shadow.material.clone(),
      );
      shadow.rotation.x = -Math.PI / 2;
      this.scene.add(shadow);
      return shadow;
    });
    this.itemMeshes = new Map();
    this.serviceMarkers = new THREE.InstancedMesh(
      new THREE.RingGeometry(0.54, 0.7, 32),
      new THREE.MeshBasicMaterial({
        color: "#72be36",
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        toneMapped: false,
      }),
      64,
    );
    this.serviceMarkers.count = 0;
    this.serviceMarkers.frustumCulled = false;
    this.serviceMarkers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.serviceMarkerMatrix = new THREE.Matrix4();
    this.scene.add(this.serviceMarkers);
    this.pools = new Map();
    const { bin, ready: binReady } = createBin();
    this.prototypes = new Map([
      ["bag", bin],
      ...["box", "cart", "bar", "magnet"].map((type) => [
        type,
        bake(makeItem(type)),
      ]),
    ]);
    for (const [key, group] of obstacleVariants())
      this.prototypes.set(key, bake(group));
    this.dealer = new ObstacleDealer();
    this.previewProps = new THREE.Group();
    for (const [type, lane, z] of [
      ["bag", 1, -5],
      ["bag", 1, -10],
      ["bag", 1, -15],
      ["box", 0, -16],
      ["cart", 2, -29],
    ]) {
      const mesh = this.prototypes.get(type).clone();
      mesh.position.set(LANES[lane], 0, z);
      if (type === "bag") mesh.rotation.y = binYaw(`preview${z}`);
      this.previewProps.add(mesh);
    }
    this.scene.add(this.previewProps);
    this.particles = [];
    this.particleMesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.06),
      glow("#ccf191", 1.2),
      96,
    );
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.count = 0;
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);
    this.dummy = new THREE.Object3D();
    const motePositions = new Float32Array(300);
    for (let i = 0; i < 100; i++) {
      motePositions[i * 3] = (Math.random() - 0.5) * 8;
      motePositions[i * 3 + 1] = Math.random() * 6;
      motePositions[i * 3 + 2] = Math.random() * -90;
    }
    const motesGeometry = new THREE.BufferGeometry();
    motesGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(motePositions, 3),
    );
    this.motes = new THREE.Points(
      motesGeometry,
      new THREE.PointsMaterial({
        color: "#fff5cb",
        size: 0.035,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    );
    this.scene.add(this.motes);
    this.setupPost();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.setQuality(quality);
    this.effects = new CollectionEffects(this.scene, {
      onArrival: (event) => this.onCollectionArrival?.(event),
    });
    this.looks = pickupLooks();
    this.bagVariants = [];
    const bagsReady = new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .loadAsync("/assets/models/trash-bags.glb")
      .then((gltf) => {
        for (const name of ["Bag_Tall", "Bag_Full", "Bag_Leaning"]) {
          const group = gltf.scene.getObjectByName(name);
          if (!group) throw new Error(`Missing bag asset ${name}`);
          this.bagVariants.push(mergeBag(group));
        }
        this.prototypes.set("loose", this.bagVariants[0]);
      });
    this.ready = Promise.all([
      this.ready,
      materialsReady(),
      this.player.ready,
      binReady,
      bagsReady,
    ]).then(() => this.warmUp());
  }
  // Compiles the shaders a run will need before Play is enabled: the magnet
  // effect, and one of each obstacle, which otherwise compile on first sight.
  async warmUp() {
    const keys = [...this.prototypes.keys()].filter((key) => key !== "bag");
    const samples = keys.map((type, i) => {
      const mesh = this.prototypes.get(type).clone();
      mesh.position.set(LANES[i % 3], 0, -40 - i * 4);
      this.scene.add(mesh);
      return mesh;
    });
    await this.effects.warm(this.renderer, this.scene, this.camera);
    // Play hides the title props, which changes the shadow pass's draw
    // sequence so the shared depth material links a new variant on the
    // second countdown frame (about 25 ms). Two frames without the props
    // link it here; the last render, in the same task, is the frame shown.
    this.previewProps.visible = false;
    this.render();
    this.render();
    for (const mesh of samples) this.scene.remove(mesh);
    this.previewProps.visible = true;
    this.render();
  }
  // Loads and compiles the requested model while the current one stays on
  // screen; update() swaps them on the first frame a swap is allowed.
  setCharacter(name) {
    const { url } = CHARACTERS[name];
    if (url === this.nextPlayer?.url) return;
    this.nextPlayer?.character?.dispose();
    this.nextPlayer = null;
    if (url === this.player.profile.url) return;
    const request = { url, character: null };
    this.nextPlayer = request;
    const character = createCharacter(url);
    character.ready
      .then(() => this.renderer.compileAsync(character.root, this.camera, this.scene))
      .then(
        () => {
          if (this.nextPlayer === request) request.character = character;
          else character.dispose();
        },
        (error) => {
          if (this.nextPlayer === request) this.nextPlayer = null;
          console.error("Character failed to load", error);
        },
      );
  }
  setupPost() {
    const target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.ao = new GTAOPass(this.scene, this.camera, 1, 1);
    this.ao.output = GTAOPass.OUTPUT.Default;
    this.ao.blendIntensity = 0.65;
    this.ao.updateGtaoMaterial({
      radius: 0.48,
      thickness: 1,
      distanceExponent: 1,
      scale: 1,
      samples: 16,
      distanceFallOff: 1,
    });
    this.ao.updatePdMaterial({ radius: 4, rings: 2, samples: 16 });
    this.composer.addPass(this.ao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.17, 0.4, 1.35);
    this.composer.addPass(this.bloom);
    this.bokeh = new BokehPass(this.scene, this.camera, {
      focus: 14,
      aperture: 0.000035,
      maxblur: 0.006,
    });
    this.composer.addPass(this.bokeh);
    this.composer.addPass(new OutputPass());
  }
  resize() {
    const w = this.container.clientWidth,
      h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.composer?.setSize(w, h);
    const ratio = this.renderer.getPixelRatio();
    this.ao?.setSize(
      Math.round(w * ratio * (this.quality === "high" ? 0.75 : 0.5)),
      Math.round(h * ratio * (this.quality === "high" ? 0.75 : 0.5)),
    );
  }
  // "low" is the phone tier: no postprocessing passes, a small PCF shadow
  // map over a short range, no rect-area fill, and nearer fog so fewer
  // strips are submitted. "high" is the booth and desktop tier.
  setQuality(value) {
    this.quality = value;
    const phone = value === "low";
    const ratio = Math.min(devicePixelRatio, value === "high" ? 2 : 1.5);
    this.renderer.setPixelRatio(ratio);
    this.composer?.setPixelRatio(ratio);
    this.direct = phone;
    this.ao.enabled = !phone;
    this.bloom.enabled = !phone;
    this.softbox.visible = !phone;
    this.renderer.shadowMap.type = phone
      ? THREE.PCFShadowMap
      : THREE.PCFSoftShadowMap;
    fitSunShadow(
      this.sun,
      SUN_RIG,
      SHADOW_TIERS[value],
      this.renderer.capabilities.maxTextureSize,
    );
    this.shadowFarZ = SHADOW_TIERS[value].z[0];
    this.scene.fog.near = phone ? 34 : 43;
    this.scene.fog.far = phone ? 88 : 112;
    this.farCull = phone ? -90 : -112;
    this.resize();
  }
  makeSectionBatches(group) {
    return group.children.map((part) => {
      const mesh = new THREE.InstancedMesh(
        part.geometry,
        part.material,
        CHUNKS,
      );
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      // Instances run nearest first, so the shadow pass draws only the
      // leading strips that can shade the tier's ground.
      mesh.userData.casters = 0;
      mesh.onBeforeShadow = () => {
        mesh.userData.drawn = mesh.count;
        mesh.count = mesh.userData.casters;
      };
      mesh.onAfterShadow = () => {
        mesh.count = mesh.userData.drawn;
      };
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(mesh);
      return mesh;
    });
  }
  resetSections() {
    this.sections = Array.from({ length: CHUNKS }, (_, i) => ({
      z: 21 - i * LENGTH,
      theme: this.startTheme,
      serial: i,
    }));
    this.syncSections();
  }
  syncSections() {
    const shadedFrom = this.shadowFarZ - Math.max(0, SCENERY_SHADOW_SHIFT);
    const sync = (meshes, sections) => {
      const casters = sections.filter(
        (s) => s.z + LENGTH / 2 > shadedFrom,
      ).length;
      for (const mesh of meshes) {
        mesh.visible = sections.length > 0;
        mesh.count = sections.length;
        mesh.userData.casters = casters;
        for (let i = 0; i < sections.length; i++) {
          this.sectionMatrix.makeTranslation(0, 0, sections[i].z);
          mesh.setMatrixAt(i, this.sectionMatrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
      }
    };
    for (let theme = 0; theme < COMMUNITIES.length; theme++) {
      // Keep the coverage pool longer than the fog range, but don't submit
      // strips behind the camera that can no longer shade the view, or
      // strips entirely swallowed by far fog.
      const sections = this.sections
        .filter(
          (s) =>
            s.theme === theme &&
            s.z - LENGTH / 2 < KEEP_BEHIND &&
            s.z + LENGTH / 2 > this.farCull,
        )
        .sort((a, b) => b.z - a.z);
      sync(this.sectionBatches[theme], sections);
      // Landmarks are spaced out; quieter garden stretches and alternating
      // woodland planting keep the repeating architecture from dominating.
      for (let variant = 0; variant < 2; variant++) {
        sync(
          this.vistaBatches[theme][variant],
          sections.filter(
            (s) =>
              (theme === 4 ? s.serial % 2 : s.serial % 4 === 0 ? 0 : 1) ===
              variant,
          ),
        );
      }
    }
  }
  selectCommunity(index) {
    this.startTheme = Math.max(0, Math.min(COMMUNITIES.length - 1, index));
    this.resetSections();
  }
  makeThumbnails() {
    const original = this.startTheme,
      pos = this.camera.position.clone(),
      rotation = this.camera.quaternion.clone(),
      aspect = this.camera.aspect,
      blur = this.bokeh.enabled,
      light = this.sun.intensity,
      fill = this.fill.intensity,
      fog = this.scene.fog.color.clone();
    this.player.root.visible = false;
    this.previewProps.visible = false;
    this.bokeh.enabled = false;
    this.renderer.setSize(420, 170, false);
    this.composer.setSize(420, 170);
    this.ao.setSize(420, 170);
    this.camera.aspect = 420 / 170;
    this.camera.position.set(1.6, 3.6, 8);
    this.camera.lookAt(0, 2, -12);
    this.camera.updateProjectionMatrix();
    const images = [];
    try {
      for (let i = 0; i < COMMUNITIES.length; i++) {
        this.selectCommunity(i);
        this.sun.intensity = i === 3 ? 0.6 : SUN_RIG.intensity;
        this.fill.intensity = i === 3 ? 1.5 : SUN_RIG.fill;
        this.scene.fog.color.set(COMMUNITIES[i].sky);
        this.render();
        images.push(this.renderer.domElement.toDataURL("image/webp", 0.82));
      }
    } finally {
      this.selectCommunity(original);
      this.player.root.visible = true;
      this.previewProps.visible = true;
      this.bokeh.enabled = blur;
      this.sun.intensity = light;
      this.fill.intensity = fill;
      this.scene.fog.color.copy(fog);
      this.camera.position.copy(pos);
      this.camera.quaternion.copy(rotation);
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      this.resize();
      this.render();
    }
    return images;
  }
  currentTheme(model) {
    return routeTheme(model.distance, this.startTheme);
  }
  collectionScreenPoint(model) {
    const point = new THREE.Vector3(
      model.x + 0.36,
      model.y + 1.4,
      PLAYER_Z,
    ).project(this.camera);
    return {
      x: (point.x * 0.5 + 0.5) * this.container.clientWidth,
      y: (-0.5 * point.y + 0.5) * this.container.clientHeight,
    };
  }
  collect(event) {
    let entry = this.itemMeshes.get(event.id);
    if (!entry) {
      const mesh = this.getItemMesh(
        event.type === "magnet" ? "magnet" : "bag",
        event.id,
      );
      mesh.position.set(LANES[event.lane], 0, event.z ?? PLAYER_Z);
      this.scene.add(mesh);
      entry = { mesh, type: event.type === "magnet" ? "magnet" : "bag" };
    }
    this.itemMeshes.delete(event.id);
    const type = entry.type;
    this.effects.collect(entry.mesh, event, (mesh) => {
      this.scene.remove(mesh);
      if (!this.pools.has(type)) this.pools.set(type, []);
      this.pools.get(type).push(mesh);
    });
    return type === "loose";
  }
  getItemMesh(type, id = "") {
    const prototype =
      type === "loose"
        ? this.bagVariants[[...String(id)].reduce((n, c) => n + c.charCodeAt(0), 0) % 3]
        : this.prototypes.get(type);
    const mesh = this.pools.get(type)?.pop() ?? prototype.clone(true);
    mesh.scale.setScalar(1);
    if (type === "bag" || type === "loose") mesh.rotation.y = binYaw(id);
    return mesh;
  }
  burst(lane, hit = false) {
    if (hit) {
      this.shake = 0.3;
      this.punch = 1;
      this.player.react();
    }
    for (let i = 0; i < (this.lowMotion ? 5 : 22); i++)
      this.particles.push({
        x: LANES[lane],
        y: 1,
        z: PLAYER_Z,
        vx: (Math.random() - 0.5) * 5,
        vy: 2 + Math.random() * 4,
        vz: (Math.random() - 0.5) * 4,
        life: 0.5 + Math.random() * 0.3,
      });
    this.particles = this.particles.slice(-96);
  }
  reset() {
    for (const [id, entry] of this.itemMeshes) this.release(id, entry);
    this.particles = [];
    this.effects.reset();
    this.looks.reset();
    this.serviceMarkers.count = 0;
    this.shake = 0;
    this.dealer.reset();
    this.resetSections();
  }
  release(id, entry) {
    this.scene.remove(entry.mesh);
    if (!this.pools.has(entry.type)) this.pools.set(entry.type, []);
    this.pools.get(entry.type).push(entry.mesh);
    this.itemMeshes.delete(id);
  }
  render(dt = 0) {
    this.renderer.info.reset();
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    if (this.direct) this.renderer.render(this.scene, this.camera);
    else this.composer.render(dt);
  }
  update(dt, model) {
    const running = model.state === "running",
      ready = model.state === "ready",
      frozen = model.state === "paused" || model.state === "over";
    if (frozen) {
      this.render();
      return;
    }
    this.elapsed += dt;
    const t = this.elapsed,
      movement = running ? model.speed * dt : 0;
    for (const section of this.sections) {
      section.z += movement;
      if (section.z > RECYCLE_Z) {
        section.z -= CHUNKS * LENGTH;
        section.serial += CHUNKS;
        section.theme = ready
          ? this.startTheme
          : routeTheme(model.distance + PLAYER_Z - section.z, this.startTheme);
      }
    }
    this.syncSections();
    this.preview = THREE.MathUtils.damp(this.preview, Number(ready), 4, dt);
    this.previewProps.visible = ready;
    this.night = THREE.MathUtils.damp(
      this.night,
      ready ? 0 : Math.min(0.75, model.distance / 1600),
      0.5,
      dt,
    );
    this.skyMaterial.uniforms.night.value = this.night;
    const theme = this.currentTheme(model),
      fogTarget = new THREE.Color(
        COMMUNITIES[ready ? this.startTheme : theme].sky,
      ).lerp(new THREE.Color("#686b8c"), this.night);
    this.scene.fog.color.lerp(fogTarget, 1 - Math.exp(-dt));
    const interior = (ready ? this.startTheme : theme) === 3;
    this.sun.intensity = THREE.MathUtils.damp(
      this.sun.intensity,
      interior ? 0.6 : SUN_RIG.intensity * (1 - this.night * 0.62),
      2,
      dt,
    );
    this.fill.intensity = THREE.MathUtils.damp(
      this.fill.intensity,
      interior ? 1.5 : SUN_RIG.fill * (1 - this.night * 0.3),
      2,
      dt,
    );
    this.scene.environmentIntensity = THREE.MathUtils.damp(
      this.scene.environmentIntensity,
      interior ? 0.68 : SUN_RIG.environment,
      2,
      dt,
    );
    if (this.sunDisc)
      this.sunDisc.position.y = SUN_RIG.disc[1] - this.night * 18;
    for (const uniform of animatedMaterials) uniform.value = t;
    this.motes.visible = !interior && !this.lowMotion;
    this.motes.position.z = (t * 0.6) % 14;
    this.motes.position.y = Math.sin(t * 0.2) * 0.2;
    if (this.nextPlayer?.character && SWAPPABLE.has(model.state)) {
      this.scene.remove(this.player.root);
      this.player.dispose();
      this.player = this.nextPlayer.character;
      this.nextPlayer = null;
      this.scene.add(this.player.root);
    }
    const { titleScale, titleForward, footRestY } = this.player.profile;
    this.player.root.scale.setScalar(1 + this.preview * (titleScale - 1));
    this.player.root.position.set(
      model.x,
      model.y,
      PLAYER_Z + this.preview * titleForward,
    );
    this.player.update(dt, model, {
      preview: this.preview,
      lowMotion: this.lowMotion,
      greet: ready && !this.nextPlayer,
      lookAt: ready
        ? (this.gaze?.target(dt, this.camera, this.player.root.position) ??
          this.camera.position)
        : null,
    });
    this.shadow.position.set(model.x, 0.082, PLAYER_Z + this.preview * titleForward);
    this.shadow.scale.setScalar(
      (1 + this.preview * 0.45) * (1 - model.y * 0.15),
    );
    this.shadow.material.opacity = 0.55 * (1 - model.y * 0.2);
    this.player.getFeet(this.footPositions);
    this.footShadows.forEach((shadow, i) => {
      const p = this.footPositions[i];
      shadow.position.set(p.x, 0.078, p.z);
      shadow.material.opacity = Math.max(0, 0.95 - (p.y - footRestY) * 3.5);
      shadow.scale.setScalar(1 + this.preview * 0.25);
    });
    const active = new Set(
      model.items
        .filter((i) => !i.done || !["bag", "magnet"].includes(i.type))
        .map((i) => i.id),
    );
    for (const [id, entry] of this.itemMeshes)
      if (!active.has(id)) this.release(id, entry);
    for (const item of model.items) {
      if (!active.has(item.id)) continue;
      let entry = this.itemMeshes.get(item.id);
      if (!entry) {
        const type =
          item.type === "bag"
            ? this.looks.next(item)
            : this.dealer.deal(item, this.startTheme);
        const mesh = this.getItemMesh(type, item.id);
        entry = { mesh, type };
        this.scene.add(mesh);
        this.itemMeshes.set(item.id, entry);
      }
      entry.mesh.position.set(
        LANES[item.lane],
        item.type === "bag"
          ? 0
          : item.type === "magnet"
            ? Math.sin(t * 3) * 0.12
            : 0,
        item.z,
      );
      if (item.type === "magnet") entry.mesh.rotation.y = t * 1.7;
    }
    const marked =
      model.servicesEnabled && !ready
        ? model.items
            .filter(
              (item) =>
                item.type === "bag" &&
                item.serviceId &&
                !item.done &&
                !item.serviceResolved,
            )
            .slice(0, 64)
        : [];
    this.serviceMarkers.count = marked.length;
    marked.forEach((item, i) => {
      this.serviceMarkerMatrix
        .makeRotationX(-Math.PI / 2)
        .setPosition(LANES[item.lane], 0.09, item.z);
      this.serviceMarkers.setMatrixAt(i, this.serviceMarkerMatrix);
    });
    this.serviceMarkers.instanceMatrix.needsUpdate = true;
    this.player.getCollectionPoint(this.collectionTarget);
    this.effects.update(dt, model, this.lowMotion, this.collectionTarget);
    this.particles = this.particles.filter((p) => p.life > 0);
    this.particleMesh.count = this.particles.length;
    this.particles.forEach((p, i) => {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 10 * dt;
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(t * 3 + i, t * 2, 0);
      this.dummy.scale.setScalar(Math.max(0, p.life * 2));
      this.dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.shake = Math.max(0, this.shake - dt);
    // The camera leans into a lane change a beat late, rolls a touch against
    // it, dips when the valet lands, and punches in on a hit.
    const airborne = model.y > 0.04;
    if (this.wasAirborne && !airborne && running && !this.lowMotion) this.dip = 1;
    this.wasAirborne = airborne;
    this.dip = THREE.MathUtils.damp(this.dip, 0, 9, dt);
    this.punch = THREE.MathUtils.damp(this.punch, 0, 6, dt);
    this.camX = THREE.MathUtils.damp(this.camX, model.x * 0.22, 7, dt);
    const laneX = LANES[model.lane] ?? 0;
    this.roll = THREE.MathUtils.damp(
      this.roll,
      this.lowMotion ? 0 : (laneX - model.x) * -0.016,
      10,
      dt,
    );
    // Portrait phones get a taller field of view from further back, aimed
    // lower, so all three lanes and the road ahead fill the screen instead
    // of the sky. The height stays at least 0.6 m under the interior's
    // pendant fixtures (4.85) with shake, so a hallway keeps its ceiling
    // overhead instead of at the lens.
    const portrait = this.camera.aspect < 1;
    const kick = this.lowMotion ? 0 : this.shake,
      offset = this.camera.aspect > 1.25 ? this.preview * 2.25 : 0;
    this.camera.position.set(
      -offset + this.camX + (Math.random() - 0.5) * kick,
      (portrait ? 3.7 : 3.3) - this.dip * 0.07 + (Math.random() - 0.5) * kick * 0.4,
      portrait ? 10.4 : 9.7,
    );
    this.camera.lookAt(
      -offset * 0.85 + this.camX * 0.4,
      portrait ? -0.8 : 1.65,
      -15,
    );
    this.camera.rotateZ(this.roll);
    const baseFov = portrait ? 78 : 53;
    this.camera.fov = THREE.MathUtils.damp(
      this.camera.fov,
      (running ? baseFov + (model.speed - 11) * 0.35 : baseFov) - this.punch * 5,
      running ? 14 : 3,
      dt,
    );
    this.camera.updateProjectionMatrix();
    this.bokeh.enabled = ready && this.quality === "high";
    this.render(dt);
  }
  destroy() {
    this.resizeObserver.disconnect();
    this.player.dispose();
    this.nextPlayer?.character?.dispose();
    this.effects.dispose();
    this.serviceMarkers.geometry.dispose();
    this.serviceMarkers.material.dispose();
    this.environment.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
