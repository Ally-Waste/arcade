import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { WAVE, eyeAngles, eyeTurn, headTurn, waveTimer } from "./greeting.js";
import { widen } from "./world-kit.js";

// Authored, weighted surfaces replace the former collection of rigid primitives.
// The root contract is shared by keyboard, pose tracking, and preview scenes.
// The squirrel exports one primitive per material, so nothing merges. The
// human valet (the review page's ?model=valet) carries 36 skinned primitives
// over 16 materials, plus teeth, gums and a tongue behind a baked smile. One
// skinned mesh per material and no mouth interior takes it from 36 draws to 15.
function mergeByMaterial(scene, hidden) {
  const groups = new Map();
  scene.traverse((node) => {
    if (!node.isSkinnedMesh) return;
    if (hidden?.test(node.name)) groups.set(node, null);
    else if (!node.morphTargetInfluences?.length) {
      const key = node.material.uuid;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(node);
    }
  });
  for (const [key, meshes] of groups) {
    if (!meshes) {
      key.removeFromParent();
      continue;
    }
    if (meshes.length < 2) continue;
    const first = meshes[0];
    const reference = first.skeleton.boneInverses[0].clone().invert();
    const geometries = meshes.map((mesh) => {
      // Every export node carried its own bind matrix and its own inverse
      // bind matrices. Both reduce to one rest transform per part, which
      // bakes into the vertices so an identity bind on the first skeleton
      // serves the merged mesh.
      const rest = reference
        .clone()
        .multiply(mesh.skeleton.boneInverses[0])
        .multiply(mesh.bindMatrix);
      const geometry = widen(mesh.geometry.clone()).applyMatrix4(rest);
      for (const attr of Object.keys(geometry.attributes))
        if (!["position", "normal", "uv", "color", "skinIndex", "skinWeight"].includes(attr))
          geometry.deleteAttribute(attr);
      if (!geometry.attributes.uv)
        geometry.setAttribute(
          "uv",
          new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 2), 2),
        );
      return geometry;
    });
    const merged = new THREE.SkinnedMesh(mergeGeometries(geometries), first.material);
    merged.name = `${first.name} (merged)`;
    merged.bind(first.skeleton, new THREE.Matrix4());
    first.parent.add(merged);
    for (const mesh of meshes) mesh.removeFromParent();
    geometries.forEach((g) => g.dispose());
  }
}
// What the world needs to know about each player model, keyed by name for a
// character setting. The title screen scales the character up and steps it
// toward the camera; a foot's contact shadow fades as it lifts above footRestY.
export const CHARACTERS = {
  squirrel: {
    url: "/assets/models/squirrel.glb",
    titleScale: 1.32,
    titleForward: 0.6,
    footRestY: 0.22,
  },
  valet: {
    url: "/assets/models/valet.glb",
    titleScale: 1.32,
    titleForward: 0.6,
    footRestY: 0.22,
    hidden: /^Snow_(teeth|gums|tongue)/,
  },
};
export const characterName = (value) =>
  Object.hasOwn(CHARACTERS, value) ? value : "squirrel";
export function createCharacter(url = CHARACTERS.squirrel.url) {
  const profile = Object.values(CHARACTERS).find((c) => c.url === url) ?? {
    ...CHARACTERS.squirrel,
    url,
  };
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
  let greeting = null,
    gaze = null;
  const geometries = new Set(),
    materials = new Set(),
    textures = new Set(),
    skeletons = new Set();
  const axis = new THREE.Vector3(1, 0, 0),
    q = new THREE.Quaternion(),
    look = new THREE.Vector3(),
    socket = new THREE.Matrix4(),
    turn = new THREE.Euler();
  const ready = new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .loadAsync(url)
    .then((gltf) => {
      actor.add(gltf.scene);
      mergeByMaterial(gltf.scene, profile.hidden);
      gltf.scene.traverse((node) => {
        if (node.isBone) bones[node.name] = node;
        if (!node.isMesh) return;
        node.castShadow = node.receiveShadow = true;
        // The limbs leave their rest bounds while running or sliding.
        node.frustumCulled = false;
        if (node.morphTargetDictionary?.Blink !== undefined) eyelids.push(node);
        if (node.skeleton) skeletons.add(node.skeleton);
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
      // Jump and Slide are one-shot poses that hold their last frame; the
      // crossfade back to Run is the recovery.
      for (const name of ["Jump", "Slide", "Wave"]) {
        actions[name]?.setLoop(THREE.LoopOnce, 1);
        if (actions[name]) actions[name].clampWhenFinished = true;
      }
      if (actions.Wave) greeting = waveTimer(actions.Wave.getClip().duration);
      change("Idle", 0);
      mixer.update(0);
      const eyes = [bones.eye_L, bones.eye_R].filter(Boolean);
      if (eyes.length && eyes.every((eye) => eye.parent === eyes[0].parent))
        gaze = {
          head: eyes[0].parent,
          yaw: 0,
          pitch: 0,
          turn: new THREE.Quaternion(),
          eyes: eyes.map((bone) => ({
            bone,
            rest: bone.quaternion.clone(),
            yaw: 0,
            pitch: 0,
          })),
        };
    });
  function change(name, duration = 0.18) {
    if (!actions || active === name) return;
    const next = actions[name];
    if (!next) return;
    const previous = actions[active];
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    // The two authored gaits have identical phase and duration. Their shared
    // fade envelope also keeps jump/slide interruptions from doubling weight.
    if (name === "Run" && actions.Jog) {
      actions.Jog.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
      if (duration > 0) actions.Jog.fadeIn(duration);
    } else if (active === "Run" && actions.Jog) {
      if (duration > 0) actions.Jog.fadeOut(duration);
      else actions.Jog.stop();
    }
    if (previous && duration > 0) next.crossFadeFrom(previous, duration, false);
    else previous?.stop();
    active = name;
  }
  // greet: the title screen is up and settled, so the wave may play.
  // lookAt: the world point the eyes hold, or null to rest them.
  function update(
    dt,
    model,
    { preview = 0, lowMotion = false, greet = false, lookAt = null } = {},
  ) {
    if (!mixer || model.state === "paused" || model.state === "over") return;
    elapsed += dt;
    const running = model.state === "running";
    const jumping = model.y > 0.045 || model.vy > 0;
    const sliding = model.slide > 0;
    const waving = greeting?.step(dt, greet);
    const clip = sliding
      ? "Slide"
      : jumping
        ? "Jump"
        : running
          ? "Run"
          : waving
            ? "Wave"
            : "Idle";
    // A wave that ends on time eases back to Idle; Play or a character swap
    // cuts it shorter so the countdown starts from Idle at once.
    const fade = sliding
      ? 0.12
      : clip === "Wave"
        ? WAVE.fadeIn
        : active !== "Wave"
          ? 0.18
          : greet
            ? WAVE.fadeOut
            : WAVE.cancel;
    change(clip, fade);
    if (active === "Run") {
      // Blend posture and stride, not just playback speed. Keep left/right
      // footfalls aligned throughout the transition (13–18 route units/sec).
      const effort = THREE.MathUtils.smoothstep(model.speed, 13, 18);
      const cadence = 1.05 + Math.max(0, model.speed - 11) * 0.035;
      actions.Run.timeScale = cadence;
      actions.Run.setEffectiveWeight(actions.Jog ? effort : 1);
      if (actions.Jog) {
        actions.Jog.timeScale = cadence;
        actions.Jog.time = actions.Run.time;
        actions.Jog.setEffectiveWeight(1 - effort);
      }
    }
    // The mixer skips a bone whose blended value has not changed, so the
    // head would keep last frame's turn and stack the next one onto it.
    if (gaze) gaze.head.quaternion.multiply(q.copy(gaze.turn).invert());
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
    if (gaze) aim(dt, lookAt);
    root.visible = !(
      model.invincible > 0 && Math.floor(model.invincible * 12) % 3 === 0
    );
  }
  // Each eye aims from its own socket, so the two converge, and the head's
  // tilt in the wave is already in its world matrix. The clips hold the eyes
  // at rest and the mixer only writes a bone when its value changes, so each
  // frame sets rest × turn outright.
  function aim(dt, lookAt) {
    const angles = [];
    if (lookAt) {
      gaze.head.updateWorldMatrix(true, false);
      socket.copy(gaze.head.matrixWorld).invert();
      for (const eye of gaze.eyes)
        angles.push(
          eyeAngles(
            look
              .copy(lookAt)
              .applyMatrix4(socket)
              .sub(eye.bone.position)
              .applyQuaternion(q.copy(eye.rest).invert()),
          ),
        );
    }
    const rate = lookAt ? 8 : 10,
      still = { yaw: 0, pitch: 0 };
    const head = lookAt
      ? headTurn({
          yaw: angles.reduce((sum, a) => sum + a.yaw, 0) / angles.length,
          pitch: angles.reduce((sum, a) => sum + a.pitch, 0) / angles.length,
        })
      : still;
    gaze.yaw = THREE.MathUtils.damp(gaze.yaw, head.yaw, rate / 2, dt);
    gaze.pitch = THREE.MathUtils.damp(gaze.pitch, head.pitch, rate / 2, dt);
    gaze.turn.setFromEuler(turn.set(gaze.pitch, gaze.yaw, 0, "YXZ"));
    gaze.head.quaternion.multiply(gaze.turn);
    gaze.eyes.forEach((eye, i) => {
      const target = lookAt ? eyeTurn(angles[i], gaze) : still;
      eye.yaw = THREE.MathUtils.damp(eye.yaw, target.yaw, rate, dt);
      eye.pitch = THREE.MathUtils.damp(eye.pitch, target.pitch, rate, dt);
      eye.bone.quaternion
        .copy(eye.rest)
        .multiply(q.setFromEuler(turn.set(eye.pitch, 0, eye.yaw, "ZXY")));
    });
  }
  return {
    profile,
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
    wave() {
      greeting?.now();
    },
    dispose() {
      mixer?.stopAllAction();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
      for (const s of skeletons) s.dispose();
    },
  };
}
