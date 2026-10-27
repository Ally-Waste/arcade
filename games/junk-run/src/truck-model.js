// A generic cab-over box truck, 7.2 m long and 3.5 m (11.5 ft) tall, built from boxes and merged by material.
// Nose along +z, wheels on y = 0. No maker's marks: a charcoal cab and an Ally yellow-green box with the Ally mark.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import logoUrl from "../../../public/ally-logo.svg?url";

export const COLOURS = { box: "#d9e62a", charcoal: "#2e3030", trim: "#1c1d1d", glass: "#26323a", tyre: "#181818", hub: "#9a9d9e" };
const WHEEL_R = 0.46;

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

export function buildTruck() {
  const root = new THREE.Group();
  const body = new THREE.Group(); // squats and rolls on the springs; the wheels stay put
  root.add(body);
  const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, ...extra });

  // The box is open at the back: two sides, a roof and a front wall, so the load shows.
  const paint = mergeGeometries([
    box(0.06, 2.45, 5.25, -1.195, 2.22, -0.92),
    box(0.06, 2.45, 5.25, 1.195, 2.22, -0.92),
    box(2.45, 0.08, 5.25, 0, 3.41, -0.92),
    box(2.45, 2.45, 0.08, 0, 2.22, 1.69),
    box(2.2, 0.16, 1.62, 0, 2.86, 2.7), // cab roof cap
  ]);
  const inside = mergeGeometries([
    box(2.32, 2.3, 0.02, 0, 2.22, 1.64),
    box(0.02, 2.3, 5.2, -1.16, 2.22, -0.92),
    box(0.02, 2.3, 5.2, 1.16, 2.22, -0.92),
    box(2.32, 0.02, 5.2, 0, 3.36, -0.92),
    box(2.32, 0.04, 5.2, 0, 1.06, -0.92),
  ]);
  const charcoal = mergeGeometries([
    box(2.22, 2.0, 1.7, 0, 1.78, 2.7), // cab
    box(1.0, 0.32, 6.6, 0, 0.72, -0.1), // frame rails
    box(2.36, 0.34, 0.22, 0, 0.62, 3.62), // bumper
    box(2.5, 0.12, 5.3, 0, 0.98, -0.92), // box floor lip
    box(0.08, 0.5, 0.08, -1.17, 2.1, 3.45), // mirror arms
    box(0.08, 0.5, 0.08, 1.17, 2.1, 3.45),
    box(0.06, 0.42, 0.22, -1.24, 2.05, 3.45),
    box(0.06, 0.42, 0.22, 1.24, 2.05, 3.45),
    box(2.3, 0.5, 0.06, 0, 0.62, -3.56), // rear underride bar
    box(0.36, 0.5, 1.3, -1.02, 0.7, 0.4), // fuel tank and step
  ]);
  const glass = mergeGeometries([
    box(2.0, 0.9, 0.05, 0, 2.15, 3.56), // windscreen
    box(0.05, 0.75, 0.9, -1.115, 2.12, 3.0), // door windows
    box(0.05, 0.75, 0.9, 1.115, 2.12, 3.0),
  ]);
  const lamps = mergeGeometries([box(0.42, 0.18, 0.05, -0.82, 1.12, 3.56), box(0.42, 0.18, 0.05, 0.82, 1.12, 3.56)]);
  const tails = mergeGeometries([box(0.16, 0.36, 0.04, -1.12, 1.25, -3.58), box(0.16, 0.36, 0.04, 1.12, 1.25, -3.58)]);

  const shadowed = (geometry, material) => {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = true;
    m.receiveShadow = true;
    body.add(m);
    return m;
  };
  shadowed(paint, mat(COLOURS.box, { emissive: COLOURS.box, emissiveIntensity: 0.12, roughness: 0.45 }));
  shadowed(charcoal, mat(COLOURS.charcoal, { roughness: 0.7 }));
  shadowed(glass, mat(COLOURS.glass, { roughness: 0.15, metalness: 0.3 }));
  body.add(new THREE.Mesh(inside, new THREE.MeshBasicMaterial({ color: "#5a4a39" })));

  // The load, one block per box unit, stacked from the cab end so the open back shows it fill.
  const cargo = new THREE.InstancedMesh(new THREE.BoxGeometry(1.0, 0.95, 1.15), mat("#a8825a", { roughness: 0.9 }), 8);
  const slot = new THREE.Object3D();
  for (let i = 0; i < 8; i++) {
    slot.position.set(i % 2 ? 0.56 : -0.56, 1.53, 1.05 - Math.floor(i / 2) * 1.3);
    slot.rotation.y = (i * 0.37) % 0.3 - 0.15;
    slot.updateMatrix();
    cargo.setMatrixAt(i, slot.matrix);
  }
  cargo.count = 0;
  cargo.castShadow = true;
  body.add(cargo);
  body.add(new THREE.Mesh(lamps, new THREE.MeshBasicMaterial({ color: "#fff6dc" })));
  body.add(new THREE.Mesh(tails, new THREE.MeshBasicMaterial({ color: "#c2271c" })));

  const logo = logoPanels();
  body.add(logo);

  // Wheels: two steerable fronts and one spinning set of rear duals.
  const tyre = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.3, 18).rotateZ(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(0.2, 0.2, 0.32, 10).rotateZ(Math.PI / 2);
  const wheel = mergeGeometries([tyre, hub], true);
  const wheelMats = [mat(COLOURS.tyre, { roughness: 0.9 }), mat(COLOURS.hub, { metalness: 0.6, roughness: 0.35 })];
  const fronts = [-0.98, 0.98].map((x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, WHEEL_R, 2.38);
    const m = new THREE.Mesh(wheel, wheelMats);
    m.castShadow = true;
    pivot.add(m);
    root.add(pivot);
    return { pivot, mesh: m };
  });
  const rear = new THREE.Mesh(
    mergeGeometries([-1.02, -0.7, 0.7, 1.02].map((x) => wheel.clone().translate(x, 0, 0)), true),
    wheelMats,
  );
  rear.position.set(0, WHEEL_R, -1.75);
  rear.castShadow = true;
  root.add(rear);

  let spin = 0;
  return {
    root,
    body,
    // steer -1..1, distance rolled this frame in metres
    setLoad(units) {
      cargo.count = Math.min(8, units);
    },
    animate(steer, rolled) {
      spin += rolled / WHEEL_R;
      for (const f of fronts) {
        f.pivot.rotation.y = -steer * 0.5;
        f.mesh.rotation.x = spin;
      }
      rear.rotation.x = spin;
    },
  };
}

// The Ally mark on a charcoal panel down each side of the box.
function logoPanels() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = COLOURS.charcoal;
  ctx.fillRect(0, 0, 1024, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const img = new Image();
  img.onload = () => {
    const w = 760;
    const h = (w * 178) / 955;
    ctx.drawImage(img, (1024 - w) / 2, (256 - h) / 2, w, h);
    texture.needsUpdate = true;
  };
  img.src = logoUrl;
  const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.6 });
  const panel = new THREE.PlaneGeometry(4.2, 1.05);
  const group = new THREE.Group();
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(panel, material);
    m.position.set(side * 1.232, 2.35, -0.92);
    m.rotation.y = side * (Math.PI / 2);
    group.add(m);
  }
  return group;
}
