// Every obstacle variant side by side, one row per clearance class, from a
// raised chase-camera angle in the game's lighting. ?silhouette=1 draws flat
// black shapes on white to check the class reads without colour.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GameWorld } from "../src/game/cinematic-world.js";
import { OBSTACLES } from "../src/game/obstacles.js";

const silhouette = new URLSearchParams(location.search).has("silhouette");
const { prototypes } = new GameWorld(document.querySelector("#game"), { quality: "low" });
const canvas = document.querySelector("#sheet");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.setScissorTest(true);
const scene = new THREE.Scene();
scene.background = new THREE.Color(silhouette ? "#ffffff" : "#eec9a6");
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;
scene.add(new THREE.HemisphereLight("#b9d2e5", "#8f7561", 1));
const sun = new THREE.DirectionalLight("#ffda9f", 3.7);
sun.position.set(-17, 24, -22);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 70 });
scene.add(sun);
const rim = new THREE.DirectionalLight("#d3e6e9", 1.2);
rim.position.set(8, 10, 7);
scene.add(rim);
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(40, 40),
  new THREE.MeshStandardMaterial({ color: "#b9aa95", roughness: 0.9 }),
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
if (silhouette) scene.overrideMaterial = new THREE.MeshBasicMaterial({ color: "#111111" });
else scene.add(floor);

const keyOf = (type, id) => (id === type ? type : `${type}:${id}`);
const rows = Object.entries(OBSTACLES).map(([type, variants]) =>
  variants.map((v, i) => {
    const mesh = prototypes.get(keyOf(type, v.id)).clone();
    mesh.position.set((i - (variants.length - 1) / 2) * 2.6, 0, 0);
    mesh.visible = false;
    scene.add(mesh);
    return { key: keyOf(type, v.id), mesh };
  }),
);
const stats = rows.flat().map(({ key, mesh }) => {
  let triangles = 0;
  mesh.traverse((m) => m.isMesh && (triangles += m.geometry.attributes.position.count / 3));
  const b = new THREE.Box3().setFromObject(mesh);
  return `${key.padEnd(20)} ${String(mesh.children.length).padStart(2)} draws ${String(triangles).padStart(5)} triangles  top ${b.max.y.toFixed(2)} m  width ${(b.max.x - b.min.x).toFixed(2)} m`;
});
document.querySelector("#stats").textContent = stats.join("\n");
const camera = new THREE.PerspectiveCamera(15, 1, 0.1, 80);
camera.position.set(0, 3.4, 15.5);
camera.lookAt(0, 1.45, 0);
function render() {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / (h / 3);
  camera.updateProjectionMatrix();
  rows.forEach((row, r) => {
    rows.flat().forEach(({ mesh }) => (mesh.visible = false));
    row.forEach(({ mesh }) => (mesh.visible = true));
    const y = h - (r + 1) * (h / 3);
    renderer.setViewport(0, y, w, h / 3);
    renderer.setScissor(0, y, w, h / 3);
    renderer.render(scene, camera);
  });
  document.body.dataset.ready = "1";
}
render();
addEventListener("resize", render);
