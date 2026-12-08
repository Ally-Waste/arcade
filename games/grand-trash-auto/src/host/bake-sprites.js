// Bakes the loader phone's pictures of every pickup from the same 3D models
// the big screen shows, all at one scale, so a lamp comes out small and a
// compactor big. Run it from the dev server's big-screen page, in the console:
//
//   (await import("/src/host/bake-sprites.js")).bake()
//
// It saves one PNG per item into public/sprites/ (see the lab in vite.config.js).

import * as THREE from "three";
import { CATALOG } from "../game/content.js";
import { buildPickup } from "./items.js";
import { BASE } from "../shared/base.js";

export const SPRITE_PX_PER_M = 48;
export const spriteName = (look) => look.toLowerCase().replace(/[^a-z0-9]+/g, "-");

export async function bake() {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 2.4));
  const sun = new THREE.DirectionalLight(0xffffff, 2.6);
  sun.position.set(3, 6, 4);
  scene.add(sun);
  // Seen from the road, a little above and to one side.
  const dir = new THREE.Vector3(-0.55, 0.62, 0.8).normalize(); // from the street side (-x)
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);

  const looks = [];
  for (const [cat, list] of Object.entries(CATALOG)) for (const it of list) for (const look of it.looks) looks.push([cat === "excluded" || cat === "recyclable" ? cat : "waste", look]);
  for (const k of ["trashout", "cardboard", "dumpster", "compactor", "callback", "valet", "chute", "bluebag", "organics", "bulkplus", "cleanup", "wash", "odor"]) looks.push([k, k]);

  const saved = {};
  for (const [kind, look] of looks) {
    const g = buildPickup({ kind, look, level: null });
    scene.add(g);
    g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g);
    const mid = box.getCenter(new THREE.Vector3());
    cam.position.copy(mid).addScaledVector(dir, 30);
    cam.lookAt(mid);
    cam.updateMatrixWorld(true);
    // How much of the picture the model takes up, seen from there.
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      const v = new THREE.Vector3(x, y, z).applyMatrix4(cam.matrixWorldInverse);
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
    const pad = 0.06;
    Object.assign(cam, { left: x0 - pad, right: x1 + pad, bottom: y0 - pad, top: y1 + pad });
    cam.updateProjectionMatrix();
    const w = Math.ceil((x1 - x0 + pad * 2) * SPRITE_PX_PER_M);
    const h = Math.ceil((y1 - y0 + pad * 2) * SPRITE_PX_PER_M);
    renderer.setSize(w, h, false);
    renderer.render(scene, cam);
    const blob = await new Promise((done) => renderer.domElement.toBlob(done, "image/png"));
    await fetch(`${BASE}__lab/sprites/${spriteName(look)}`, { method: "POST", body: blob });
    saved[look] = [w, h, blob.size];
    scene.remove(g);
  }
  renderer.dispose();
  return saved;
}

// The pickup and each size of trailer, seen from straight above with the
// front towards the top of the picture, at the same scale as the pickups:
// the truck on the loader's kerb view.
//
//   (await import("/src/host/bake-sprites.js")).bakeRig()
//
// Saves rig-truck.png and rig-trailer-14/20/30.png into public/sprites/.
export async function bakeRig() {
  const { loadRig, buildPickup: pickup, buildTrailer } = await import("../shared/rig.js");
  const { buildCrewFigure, makeVestMark } = await import("../shared/crew.js");
  await loadRig();
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa0a8, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(-3, 10, -4); // from the front left, so the cab and sides catch a little shade
  scene.add(sun);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  cam.up.set(0, 0, -1); // the truck faces -z: that is the top of the picture

  const truck = pickup();
  // The loader rides in the bed, as on the big screen.
  const crew = buildCrewFigure(makeVestMark());
  crew.group.scale.setScalar(1.6);
  crew.group.position.copy(crew.home);
  truck.add(crew.group);

  const saved = {};
  for (const [name, model] of [["rig-truck", truck], ...[14, 20, 30].map((n) => [`rig-trailer-${n}`, buildTrailer(n)])]) {
    scene.add(model);
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const mid = box.getCenter(new THREE.Vector3());
    const pad = 0.08;
    const halfW = (box.max.x - box.min.x) / 2 + pad;
    const halfL = (box.max.z - box.min.z) / 2 + pad;
    cam.position.set(mid.x, box.max.y + 20, mid.z);
    cam.lookAt(mid.x, 0, mid.z);
    Object.assign(cam, { left: -halfW, right: halfW, top: halfL, bottom: -halfL });
    cam.updateProjectionMatrix();
    const w = Math.ceil(halfW * 2 * SPRITE_PX_PER_M);
    const h = Math.ceil(halfL * 2 * SPRITE_PX_PER_M);
    renderer.setSize(w, h, false);
    renderer.render(scene, cam);
    const blob = await new Promise((done) => renderer.domElement.toBlob(done, "image/png"));
    await fetch(`${BASE}__lab/sprites/${name}`, { method: "POST", body: blob });
    // Where the model's own middle is in the picture, as a share of its length:
    // the pickup's cab and bed are not the same length either side of it.
    saved[name] = { w, h, bytes: blob.size, mid: Math.round(((halfL - mid.z + (box.min.z + box.max.z) / 2 - (box.min.z + box.max.z) / 2 + 0) / (halfL * 2)) * 1000) / 1000, z: [Math.round(box.min.z * 100) / 100, Math.round(box.max.z * 100) / 100], x: [Math.round(box.min.x * 100) / 100, Math.round(box.max.x * 100) / 100] };
    scene.remove(model);
  }
  renderer.dispose();
  return saved;
}
