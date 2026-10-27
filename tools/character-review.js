import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import { createCharacter } from "../src/game/character.js";

const holder = document.querySelector("#canvas");
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
holder.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color("#a9c9de");
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 80);
camera.position.set(-1.6, 1.8, -5.4);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.25, 0);
controls.enableDamping = true;
// The game's light rig from src/game/cinematic-world.js, with the same light
// directions, moved from the player's spot at z = 2 to the origin.
scene.add(new THREE.HemisphereLight("#b9d2e5", "#8f7561", 1));
const sun = new THREE.DirectionalLight("#ffda9f", 3.7);
sun.position.set(-17, 24, -8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.00015;
sun.shadow.normalBias = 0.035;
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 85 });
scene.add(sun);
const rim = new THREE.DirectionalLight("#d3e6e9", 1.2);
rim.position.set(8, 10, 7);
scene.add(rim);
RectAreaLightUniformsLib.init();
const softbox = new THREE.RectAreaLight("#ffe3bc", 3.5, 6, 5);
softbox.position.set(-4, 5, 5);
softbox.lookAt(0, 1.2, 0);
scene.add(softbox);
scene.environmentIntensity = 0.45;
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(100, 100),
  new THREE.MeshStandardMaterial({ color: 0x77736b, roughness: 0.9 }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.015;
floor.receiveShadow = true;
scene.add(floor);
const requested = new URLSearchParams(location.search).get("model");
const character = createCharacter(
  requested ? `/assets/models/${requested.replace(/[^a-z-]/g, "")}.glb` : undefined,
);
scene.add(character.root);
const model = {
  state: "ready",
  lane: 1,
  x: 0,
  y: 0,
  vy: 0,
  slide: 0,
  speed: 11,
  invincible: 0,
  magnet: 0,
};
let frozen = false,
  slow = false,
  step = 0,
  loaded = false,
  pose = "Idle";
function resize() {
  renderer.setSize(holder.clientWidth, holder.clientHeight);
  camera.aspect = holder.clientWidth / holder.clientHeight;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(holder);
resize();
const pmrem = new THREE.PMREMGenerator(renderer);
Promise.all([
  character.ready,
  new HDRLoader()
    .loadAsync("/assets/hdri/sky.hdr")
    .then((hdr) => {
      scene.environment = pmrem.fromEquirectangular(hdr).texture;
      hdr.dispose();
      pmrem.dispose();
    }),
])
  .then(() => {
    loaded = true;
    for (let i = 0; i < 60; i++)
      character.update(1 / 60, model, { preview: 0 });
    document.querySelector("#status").textContent =
      "Drag to orbit · Scroll to inspect · Actual game asset";
  })
  .catch((error) => {
    document.querySelector("#status").textContent =
      `Unable to load: ${error.message}`;
    console.error(error);
  });
document.querySelectorAll("[data-pose]").forEach(
  (button) =>
    (button.onclick = () => {
      pose = button.dataset.pose;
      Object.assign(model, {
        state: pose === "Idle" ? "ready" : "running",
        speed: pose === "Run" ? 23 : 11,
        y: pose === "Jump" ? 0.45 : 0,
        vy: 0,
        slide: pose === "Slide" ? 1 : 0,
      });
      document.querySelector("#speed").value = model.speed;
      document.querySelector("#speed-value").textContent = model.speed;
      character.root.position.y = model.y;
      document
        .querySelectorAll("[data-pose]")
        .forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
    }),
);
document.querySelector("#speed").oninput = (event) => {
  model.speed = Number(event.target.value);
  document.querySelector("#speed-value").textContent = model.speed;
};
document.querySelector("#face").onclick = () => {
  camera.position.set(-0.08, 2.25, -1.6);
  controls.target.set(0, 2.24, 0);
};
document.querySelector("#front").onclick = () => {
  camera.position.set(-0.3, 1.65, -5.4);
  controls.target.set(0, 1.25, 0);
};
document.querySelector("#back").onclick = () => {
  camera.position.set(0.3, 1.65, 5.4);
  controls.target.set(0, 1.25, 0);
};
document.querySelector("#side").onclick = () => {
  camera.position.set(5.4, 1.65, 0);
  controls.target.set(0, 1.25, 0);
};
// The chase camera from cinematic-world.js, relative to the player at PLAYER_Z.
document.querySelector("#game").onclick = () => {
  camera.fov = 53;
  camera.updateProjectionMatrix();
  camera.position.set(0, 3.3, 7.7);
  controls.target.set(0, 1.65, -17);
};
for (const id of ["face", "front", "back", "side"])
  document.querySelector("#" + id).addEventListener("click", () => {
    camera.fov = 32;
    camera.updateProjectionMatrix();
  });
document.querySelector("#slow").onclick = (event) => {
  slow = !slow;
  event.target.setAttribute("aria-pressed", String(slow));
};
document.querySelector("#freeze").onclick = (event) => {
  frozen = !frozen;
  event.target.setAttribute("aria-pressed", String(frozen));
};
document.querySelector("#step").onclick = () => {
  frozen = true;
  step = 1 / 30;
  document.querySelector("#freeze").setAttribute("aria-pressed", "true");
};
let previous = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - previous) / 1000);
  previous = now;
  controls.update();
  if (loaded) {
    character.update(frozen ? step : dt * (slow ? 0.25 : 1), model, {
      preview: 0,
      lowMotion: true,
    });
    step = 0;
  }
  renderer.render(scene, camera);
});
