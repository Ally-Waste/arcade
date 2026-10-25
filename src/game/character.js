import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// Authored, weighted surfaces replace the former collection of rigid primitives.
// The root contract is shared by keyboard, pose tracking, and preview scenes.
export function createCharacter() {
  const root = new THREE.Group();
  root.name = "Ally valet";
  const actor = new THREE.Group();
  root.add(actor);
  let mixer,
    actions,
    active,
    elapsed = 0,
    yaw = 2.65,
    lean = 0;
  let landing = 0,
    previousY = 0,
    reach = 0,
    hit = 0;
  const bones = {},
    eyelids = [];
  const geometries = new Set(),
    materials = new Set(),
    textures = new Set();
  const axis = new THREE.Vector3(1, 0, 0),
    q = new THREE.Quaternion();
  const ready = new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .loadAsync("/assets/models/valet.glb")
    .then((gltf) => {
      actor.add(gltf.scene);
      gltf.scene.traverse((node) => {
        if (node.isBone) bones[node.name] = node;
        if (!node.isMesh) return;
        node.castShadow = node.receiveShadow = true;
        // The limbs leave their rest bounds while running or sliding.
        node.frustumCulled = false;
        if (node.morphTargetDictionary?.Blink !== undefined) eyelids.push(node);
        geometries.add(node.geometry);
        for (const material of [].concat(node.material)) {
          materials.add(material);
          material.envMapIntensity = 0.8;
          if (/skin/.test(material.name)) {
            material.roughness = 0.57;
          }
          for (const value of Object.values(material))
            if (value?.isTexture) textures.add(value);
        }
      });
      mixer = new THREE.AnimationMixer(gltf.scene);
      actions = Object.fromEntries(
        gltf.animations.map((clip) => [clip.name, mixer.clipAction(clip)]),
      );
      change("Idle", 0);
      mixer.update(0);
    });
  function change(name, duration = 0.18) {
    if (!actions || active === name) return;
    const next = actions[name];
    if (!next) return;
    const previous = actions[active];
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    if (previous && duration > 0) next.crossFadeFrom(previous, duration, false);
    else previous?.stop();
    active = name;
  }
  function update(dt, model, { preview = 0, lowMotion = false } = {}) {
    if (!mixer || model.state === "paused" || model.state === "over") return;
    elapsed += dt;
    const running = model.state === "running";
    const jumping = model.y > 0.045 || model.vy > 0;
    const sliding = model.slide > 0;
    change(
      sliding ? "Slide" : jumping ? "Jump" : running ? "Run" : "Idle",
      sliding ? 0.12 : 0.18,
    );
    if (active === "Run")
      // A brisk 2.9–3.8 steps/second follows the accelerating course.
      actions.Run.timeScale = 1.15 + (model.speed - 11) * 0.03;
    mixer.update(dt);
    const blinkPhase = elapsed % 4.1;
    const blink =
      blinkPhase < 0.16 ? Math.sin((blinkPhase / 0.16) * Math.PI) : 0;
    for (const lid of eyelids)
      lid.morphTargetInfluences[lid.morphTargetDictionary.Blink] = blink;
    if (previousY > 0.04 && model.y <= 0.04 && running) landing = 1;
    previousY = model.y;
    landing = Math.max(0, landing - dt * 6);
    hit = Math.max(0, hit - dt * 4);
    reach = THREE.MathUtils.damp(reach, model.magnet > 0 ? 1 : 0, 8, dt);
    yaw = THREE.MathUtils.damp(yaw, preview * 2.76, 6, dt);
    const laneTarget = [-2.25, 0, 2.25][model.lane] ?? 0;
    lean = THREE.MathUtils.damp(lean, -(laneTarget - model.x) * 0.15, 12, dt);
    actor.rotation.set(0, yaw, lean * (lowMotion ? 0.5 : 1));
    actor.position.y = -Math.sin(landing * Math.PI) * 0.055;
    // Additive recoil and collection response over the authored clip.
    if (bones.spine && hit > 0)
      bones.spine.quaternion.multiply(
        q.setFromAxisAngle(axis, -0.22 * Math.sin(hit * Math.PI)),
      );
    if (bones.forearm_R && reach > 0.01 && !sliding)
      bones.forearm_R.quaternion.multiply(
        q.setFromAxisAngle(axis, -0.25 * reach),
      );
    root.visible = !(
      model.invincible > 0 && Math.floor(model.invincible * 12) % 3 === 0
    );
  }
  return {
    root,
    ready,
    update,
    getCollectionPoint(target) {
      root.updateMatrixWorld(true);
      if (bones.hand_R) bones.hand_R.getWorldPosition(target);
      else target.copy(root.position).add(new THREE.Vector3(0.36, 1.1, 0));
      return target;
    },
    getFeet(targets) {
      root.updateMatrixWorld(true);
      ["L", "R"].forEach((side, i) =>
        bones["foot_" + side]?.getWorldPosition(targets[i]),
      );
    },
    react() {
      hit = 1;
    },
    dispose() {
      mixer?.stopAllAction();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
