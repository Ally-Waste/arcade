import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// A purpose-built animated-film valet. All parts are original geometry and all
// motion stays inside the rig, so any input adapter can drive the same actor.
export function createCharacter() {
  const root = new THREE.Group();
  root.name = "Ally valet";
  const actor = new THREE.Group();
  root.add(actor);
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  const keepGeometry = (geometry) => (geometries.add(geometry), geometry);
  const sphereGeometry = keepGeometry(new THREE.SphereGeometry(1, 28, 20));
  const roundedGeometry = keepGeometry(
    new RoundedBoxGeometry(1, 1, 1, 3, 0.13),
  );
  const capsuleGeometry = keepGeometry(new THREE.CapsuleGeometry(1, 1, 8, 16));
  function mat(color, options = {}) {
    const m = new THREE.MeshPhysicalMaterial({
      color,
      roughness: 0.67,
      metalness: 0,
      ...options,
    });
    materials.add(m);
    return m;
  }
  const skin = mat("#c99066", {
    roughness: 0.55,
    sheen: 0.3,
    sheenColor: "#edba91",
    sheenRoughness: 0.65,
  });
  const cheek = mat("#ce8f6c", { roughness: 0.68 });
  const earInner = mat("#b77b59", { roughness: 0.8 });
  const hair = mat("#30231e", { roughness: 0.85 });
  const green = mat("#79b345", {
    roughness: 0.73,
    sheen: 0.65,
    sheenColor: "#b8da88",
    sheenRoughness: 0.75,
  });
  const greenEdge = mat("#4f7c2c", { roughness: 0.8 });
  const greenLight = mat("#8fc64d", { roughness: 0.65, sheen: 0.4 });
  const shirt = mat("#26332c", {
    roughness: 0.93,
    sheen: 0.6,
    sheenColor: "#6b776b",
  });
  const pants = mat("#29332e", {
    roughness: 0.9,
    sheen: 0.5,
    sheenColor: "#58635b",
  });
  const seam = mat("#435044", { roughness: 0.87 });
  const reflective = mat("#e3e7cf", { roughness: 0.3, metalness: 0.24 });
  const rubber = mat("#17231c", { roughness: 0.9 });
  const sole = mat("#e4e1c8", { roughness: 0.85 });
  const glove = mat("#e4dfc5", { roughness: 0.8, sheen: 0.4 });
  const darkGlove = mat("#53634b", { roughness: 0.85 });
  const white = mat("#fff4d9", { roughness: 0.33 });
  const iris = mat("#4b3928", { roughness: 0.24, clearcoat: 0.8 });
  const pupil = mat("#102017", { roughness: 0.15, clearcoat: 1 });
  const highlight = new THREE.MeshBasicMaterial({ color: "#fff9e4" });
  materials.add(highlight);
  const mouth = mat("#79442f", { roughness: 0.7 });
  const brass = mat("#c3b16b", { roughness: 0.3, metalness: 0.65 });

  function mesh(parent, geometry, material, position, scale = [1, 1, 1]) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(...position);
    object.scale.set(...scale);
    object.castShadow = true;
    object.receiveShadow = true;
    parent.add(object);
    return object;
  }
  const ellipsoid = (parent, material, x, y, z, w, h, d) =>
    mesh(parent, sphereGeometry, material, [x, y, z], [w, h, d]);
  const rounded = (parent, material, x, y, z, w, h, d) =>
    mesh(parent, roundedGeometry, material, [x, y, z], [w, h, d]);
  const capsule = (parent, material, x, y, z, r, length) =>
    mesh(parent, capsuleGeometry, material, [x, y, z], [r, length / 3, r]);
  function curve(parent, material, points, radius = 0.01, segments = 18) {
    const path = new THREE.CatmullRomCurve3(
      points.map((p) => new THREE.Vector3(...p)),
    );
    const geometry = keepGeometry(
      new THREE.TubeGeometry(path, segments, radius, 6, false),
    );
    return mesh(parent, geometry, material, [0, 0, 0]);
  }

  // Hips and the upper-body rig allow a real counter-rotation on every stride.
  const hips = new THREE.Group();
  hips.position.y = 0.96;
  actor.add(hips);
  rounded(hips, pants, 0, 0.02, 0, 0.55, 0.29, 0.37);
  rounded(hips, rubber, 0, 0.135, 0, 0.57, 0.065, 0.37);
  rounded(hips, brass, 0, 0.135, -0.194, 0.11, 0.065, 0.025);
  for (const x of [-0.21, 0.21])
    rounded(hips, seam, x, 0.13, -0.198, 0.036, 0.08, 0.018);
  const torso = new THREE.Group();
  torso.position.set(0, 0.12, 0);
  hips.add(torso);
  // A softly tapered body, with shaped shoulders instead of a cylindrical torso.
  const bodyProfile = [
    new THREE.Vector2(0.23, 0),
    new THREE.Vector2(0.29, 0.04),
    new THREE.Vector2(0.31, 0.22),
    new THREE.Vector2(0.335, 0.42),
    new THREE.Vector2(0.305, 0.51),
    new THREE.Vector2(0.16, 0.55),
  ];
  const bodyGeo = keepGeometry(new THREE.LatheGeometry(bodyProfile, 32));
  mesh(torso, bodyGeo, shirt, [0, 0, 0], [1, 1, 0.72]);
  rounded(torso, green, 0, 0.25, 0.035, 0.63, 0.52, 0.43);
  // The front has an open zipper, patch pockets, binding, and reflector tape.
  rounded(torso, greenEdge, 0, 0.25, -0.205, 0.045, 0.49, 0.027);
  rounded(torso, brass, 0, 0.43, -0.229, 0.025, 0.045, 0.018);
  for (const side of [-1, 1]) {
    rounded(torso, greenLight, side * 0.16, 0.27, -0.211, 0.21, 0.43, 0.045);
    rounded(torso, reflective, side * 0.225, 0.33, -0.241, 0.055, 0.28, 0.014);
    rounded(torso, greenEdge, side * 0.18, 0.095, -0.237, 0.18, 0.13, 0.015);
    rounded(torso, green, side * 0.18, 0.11, -0.249, 0.164, 0.104, 0.02);
    rounded(torso, greenEdge, side * 0.3, 0.26, 0.05, 0.028, 0.46, 0.29);
    rounded(torso, reflective, side * 0.205, 0.35, 0.26, 0.052, 0.24, 0.018);
  }
  rounded(torso, reflective, 0, 0.155, -0.249, 0.59, 0.06, 0.018);
  rounded(torso, reflective, 0, 0.155, 0.264, 0.6, 0.06, 0.018);
  rounded(torso, greenEdge, 0, 0.015, 0, 0.61, 0.04, 0.44);
  // Soft collar, undershirt and neck.
  const collarL = rounded(
    torso,
    greenEdge,
    -0.102,
    0.523,
    -0.08,
    0.18,
    0.09,
    0.24,
  );
  collarL.rotation.z = -0.24;
  const collarR = rounded(
    torso,
    greenEdge,
    0.102,
    0.523,
    -0.08,
    0.18,
    0.09,
    0.24,
  );
  collarR.rotation.z = 0.24;
  capsule(torso, skin, 0, 0.58, 0, 0.11, 0.2);

  // A branded back patch remains visible during the run.
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 112;
    const context = canvas.getContext("2d");
    context.fillStyle = "#314729";
    context.fillRect(0, 0, 256, 112);
    context.fillStyle = "#f4f5df";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = "bold 57px sans-serif";
    context.fillText("ALLY", 128, 44);
    context.font = "bold 18px sans-serif";
    context.fillText("W A S T E", 128, 84);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    textures.add(texture);
    const patchMaterial = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.8,
    });
    materials.add(patchMaterial);
    const patch = mesh(
      torso,
      keepGeometry(new THREE.PlaneGeometry(0.29, 0.127)),
      patchMaterial,
      [0, 0.376, 0.272],
    );
    patch.castShadow = false;
  }

  // Oversized head with deliberately clear facial forms, visible in the attract pose.
  const neck = new THREE.Group();
  neck.position.set(0, 0.65, 0);
  torso.add(neck);
  const head = new THREE.Group();
  head.position.y = 0.22;
  neck.add(head);
  ellipsoid(head, skin, 0, 0, 0, 0.286, 0.323, 0.265);
  ellipsoid(head, skin, 0, -0.135, -0.075, 0.238, 0.185, 0.224);
  ellipsoid(head, skin, 0, -0.24, -0.06, 0.164, 0.085, 0.155);
  ellipsoid(head, cheek, -0.173, -0.075, -0.194, 0.083, 0.075, 0.05);
  ellipsoid(head, cheek, 0.173, -0.075, -0.194, 0.083, 0.075, 0.05);
  const ears = [];
  const eyes = [];
  for (const side of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(side * 0.276, -0.012, 0.015);
    head.add(ear);
    ellipsoid(ear, skin, 0, 0, 0, 0.061, 0.09, 0.054);
    ellipsoid(ear, earInner, side * 0.014, 0, -0.037, 0.033, 0.052, 0.019);
    ears.push(ear);
    ellipsoid(head, hair, side * 0.242, 0.05, 0.038, 0.039, 0.145, 0.145);
    // Slightly inset eyes with a dark upper lid, rounded iris, and a catchlight.
    ellipsoid(head, skin, side * 0.105, 0.063, -0.22, 0.087, 0.105, 0.06);
    const eye = new THREE.Group();
    eye.position.set(side * 0.106, 0.058, -0.253);
    head.add(eye);
    eyes.push(eye);
    ellipsoid(eye, white, 0, 0, 0, 0.064, 0.078, 0.033);
    ellipsoid(eye, iris, side * 0.002, -0.006, -0.027, 0.034, 0.047, 0.018);
    ellipsoid(eye, pupil, side * 0.002, -0.006, -0.041, 0.018, 0.031, 0.009);
    ellipsoid(
      eye,
      highlight,
      side * 0.002 - 0.01,
      0.015,
      -0.051,
      0.009,
      0.012,
      0.004,
    );
    curve(
      head,
      hair,
      [
        [side * 0.172, 0.095, -0.265],
        [side * 0.122, 0.136, -0.276],
        [side * 0.059, 0.117, -0.261],
      ],
      0.012,
      12,
    );
    curve(
      head,
      hair,
      [
        [side * 0.175, 0.181, -0.235],
        [side * 0.12, 0.202, -0.25],
        [side * 0.06, 0.189, -0.24],
      ],
      0.024,
      12,
    );
  }
  ellipsoid(head, skin, 0, -0.015, -0.286, 0.064, 0.091, 0.078);
  ellipsoid(head, skin, 0, -0.048, -0.322, 0.071, 0.051, 0.058);
  ellipsoid(head, earInner, -0.039, -0.068, -0.334, 0.013, 0.008, 0.012);
  ellipsoid(head, earInner, 0.039, -0.068, -0.334, 0.013, 0.008, 0.012);
  curve(
    head,
    mouth,
    [
      [-0.112, -0.134, -0.244],
      [-0.07, -0.166, -0.272],
      [0, -0.177, -0.282],
      [0.07, -0.166, -0.272],
      [0.112, -0.134, -0.244],
    ],
    0.012,
    22,
  );
  curve(
    head,
    white,
    [
      [-0.075, -0.149, -0.27],
      [0, -0.16, -0.283],
      [0.075, -0.149, -0.27],
    ],
    0.009,
    18,
  );
  ellipsoid(head, hair, 0, 0.17, 0.08, 0.278, 0.17, 0.225);

  const cap = new THREE.Group();
  cap.position.y = 0.21;
  head.add(cap);
  // Sculpted six-panel cap with raised seams and a gently curved bill.
  const capDome = keepGeometry(
    new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
  );
  mesh(cap, capDome, green, [0, 0, 0], [0.308, 0.188, 0.295]);
  const band = keepGeometry(new THREE.TorusGeometry(0.29, 0.023, 8, 40));
  const bandMesh = mesh(cap, band, greenEdge, [0, 0.006, 0], [1, 1, 1.025]);
  bandMesh.rotation.x = Math.PI / 2;
  const brim = rounded(cap, green, -0.003, 0.009, -0.291, 0.53, 0.045, 0.33);
  brim.rotation.x = -0.09;
  rounded(cap, greenEdge, -0.003, -0.012, -0.31, 0.5, 0.012, 0.29).rotation.x =
    -0.09;
  ellipsoid(cap, greenEdge, 0, 0.191, 0, 0.026, 0.016, 0.026);
  for (const angle of [-1.1, 0, 1.1, Math.PI]) {
    const points = [];
    for (let i = 0; i <= 8; i++) {
      const a = ((i / 8) * Math.PI) / 2;
      points.push([
        Math.sin(angle) * Math.sin(a) * 0.308,
        Math.cos(a) * 0.19,
        Math.cos(angle) * Math.sin(a) * 0.295,
      ]);
    }
    curve(cap, greenEdge, points, 0.0035, 16);
  }
  rounded(cap, reflective, 0, 0.095, -0.265, 0.12, 0.055, 0.016);
  rounded(cap, greenEdge, 0, 0.095, -0.277, 0.058, 0.028, 0.009).rotation.z =
    0.32;
  rounded(cap, greenEdge, 0, 0.047, 0.283, 0.105, 0.042, 0.028);
  rounded(cap, brass, 0, 0.05, 0.302, 0.038, 0.025, 0.008);

  // Shoulder → elbow → wrist pivots give the arms an actual bent running swing.
  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.347, 0.455, 0);
    torso.add(shoulder);
    ellipsoid(shoulder, green, side * 0.012, -0.065, 0, 0.142, 0.17, 0.148);
    const upper = rounded(
      shoulder,
      shirt,
      side * 0.014,
      -0.19,
      0,
      0.195,
      0.255,
      0.205,
    );
    upper.rotation.z = side * 0.035;
    rounded(shoulder, greenEdge, side * 0.014, -0.27, 0, 0.2, 0.04, 0.209);
    const elbow = new THREE.Group();
    elbow.position.set(side * 0.014, -0.305, 0);
    shoulder.add(elbow);
    ellipsoid(elbow, skin, 0, 0, 0, 0.094, 0.1, 0.097);
    capsule(elbow, skin, 0, -0.13, 0, 0.083, 0.29);
    const hand = new THREE.Group();
    hand.position.set(0, -0.275, -0.012);
    elbow.add(hand);
    rounded(hand, darkGlove, 0, 0.035, 0, 0.18, 0.07, 0.15);
    rounded(hand, glove, 0, -0.055, -0.006, 0.185, 0.18, 0.16);
    rounded(hand, darkGlove, 0, -0.075, -0.082, 0.152, 0.11, 0.015);
    ellipsoid(hand, glove, -side * 0.09, -0.015, -0.057, 0.054, 0.075, 0.05);
    for (let i = 0; i < 3; i++)
      curve(
        hand,
        seam,
        [
          [-0.055 + i * 0.055, -0.025, 0.079],
          [-0.055 + i * 0.055, -0.1, 0.079],
        ],
        0.003,
        3,
      );
    arms.push({ shoulder, elbow, hand, side });
  }
  const legs = [];
  for (const side of [-1, 1]) {
    const thigh = new THREE.Group();
    thigh.position.set(side * 0.165, -0.025, 0);
    hips.add(thigh);
    rounded(thigh, pants, 0, -0.18, 0.014, 0.255, 0.41, 0.285);
    curve(
      thigh,
      seam,
      [
        [side * 0.123, -0.035, 0.02],
        [side * 0.126, -0.19, 0.025],
        [side * 0.113, -0.36, 0.025],
      ],
      0.004,
      8,
    );
    rounded(thigh, seam, side * 0.124, -0.12, 0.025, 0.018, 0.145, 0.13);
    const knee = new THREE.Group();
    knee.position.y = -0.385;
    thigh.add(knee);
    ellipsoid(knee, pants, 0, -0.013, 0, 0.114, 0.13, 0.13);
    rounded(knee, pants, 0, -0.18, 0.019, 0.215, 0.35, 0.235);
    rounded(knee, seam, 0, -0.33, 0.014, 0.22, 0.045, 0.24);
    const ankle = new THREE.Group();
    ankle.position.set(0, -0.367, 0);
    knee.add(ankle);
    rounded(ankle, rubber, 0, -0.063, -0.073, 0.274, 0.2, 0.448);
    rounded(ankle, sole, 0, -0.137, -0.078, 0.29, 0.063, 0.468);
    rounded(ankle, rubber, 0, -0.169, -0.078, 0.292, 0.022, 0.469);
    rounded(ankle, seam, 0, -0.065, -0.226, 0.26, 0.115, 0.14);
    rounded(ankle, pants, 0, 0.024, -0.048, 0.2, 0.1, 0.215);
    rounded(ankle, greenEdge, 0, -0.045, 0.145, 0.14, 0.1, 0.02);
    for (let i = 0; i < 3; i++) {
      const lace = rounded(
        ankle,
        sole,
        0,
        0.008 - i * 0.012,
        -0.12 - i * 0.034,
        0.13,
        0.014,
        0.018,
      );
      lace.rotation.z = i % 2 ? 0.055 : -0.055;
    }
    for (const z of [-0.22, -0.12, -0.02, 0.08])
      rounded(ankle, seam, side * 0.147, -0.16, z, 0.012, 0.022, 0.045);
    legs.push({ thigh, knee, ankle, side });
  }

  // A compact utility pouch makes the role read even in silhouette, without
  // obscuring the back logo. The tether moves a little behind the hips.
  const pouch = new THREE.Group();
  pouch.position.set(0.36, 0.02, 0.11);
  hips.add(pouch);
  rounded(pouch, rubber, 0.02, -0.135, 0.02, 0.21, 0.31, 0.235);
  rounded(pouch, pants, 0.021, -0.105, 0.145, 0.17, 0.22, 0.03);
  rounded(pouch, greenEdge, 0.02, -0.19, 0.164, 0.14, 0.045, 0.014);
  rounded(pouch, brass, 0.01, 0.035, 0.13, 0.052, 0.035, 0.018);
  const radio = rounded(pouch, shirt, 0.02, 0.09, 0.08, 0.12, 0.145, 0.1);
  radio.rotation.z = -0.1;
  capsule(pouch, rubber, -0.014, 0.23, 0.08, 0.009, 0.16);
  rounded(pouch, greenLight, 0.025, 0.1, 0.139, 0.035, 0.018, 0.01);

  // Bake details sharing a rigid joint/material. The decorative stitching and
  // facial forms stay rich without paying one draw call for every small piece.
  function batchJoint(group) {
    for (const child of [...group.children])
      if (child.isGroup) batchJoint(child);
    const batches = new Map();
    for (const child of [...group.children])
      if (child.isMesh) {
        const key = child.material.uuid;
        if (!batches.has(key))
          batches.set(key, { material: child.material, parts: [], meshes: [] });
        child.updateMatrix();
        let geometry = child.geometry.clone().applyMatrix4(child.matrix);
        if (geometry.index) {
          const indexed = geometry;
          geometry = geometry.toNonIndexed();
          indexed.dispose();
        }
        batches.get(key).parts.push(geometry);
        batches.get(key).meshes.push(child);
      }
    for (const batch of batches.values()) {
      if (batch.parts.length === 1) {
        batch.parts[0].dispose();
        continue;
      }
      const geometry = keepGeometry(mergeGeometries(batch.parts));
      for (const part of batch.parts) part.dispose();
      for (const child of batch.meshes) group.remove(child);
      mesh(group, geometry, batch.material, [0, 0, 0]);
    }
  }
  batchJoint(actor);

  let idleTime = 0,
    angle = 0,
    lean = 0,
    bend = 0,
    slideBlend = 0,
    previewBlend = 1;
  function update(
    dt,
    model,
    { preview = model.state === "ready" ? 1 : 0, lowMotion = false } = {},
  ) {
    const frozen = model.state === "paused" || model.state === "over";
    if (frozen) return;
    idleTime += dt;
    const running = model.state === "running";
    previewBlend = THREE.MathUtils.damp(previewBlend, Number(preview), 6, dt);
    const motion = lowMotion ? 0.45 : 1;
    const phase = model.time * (9 + model.speed * 0.19);
    const stride = running ? Math.sin(phase) : 0;
    const jumping = model.y > 0.04;
    slideBlend = THREE.MathUtils.damp(
      slideBlend,
      model.slide > 0 ? 1 : 0,
      24,
      dt,
    );
    angle = THREE.MathUtils.damp(angle, previewBlend * 2.65, 7, dt);
    const laneTarget = [-2.25, 0, 2.25][model.lane] ?? 0;
    lean = THREE.MathUtils.damp(
      lean,
      -(laneTarget - model.x) * 0.13 * motion,
      13,
      dt,
    );
    bend = THREE.MathUtils.damp(bend, running ? 0.09 : 0, 8, dt);
    actor.rotation.set(bend - slideBlend * 0.43, angle, lean);
    actor.position.y =
      running && !jumping
        ? Math.abs(stride) * 0.035
        : Math.sin(idleTime * 2) * 0.012 * motion;
    actor.scale.set(
      1 + slideBlend * 0.04,
      1 - slideBlend * 0.42,
      1 + slideBlend * 0.08,
    );
    hips.rotation.y = running ? stride * 0.075 * (1 - slideBlend) : 0;
    torso.rotation.y = running
      ? -stride * 0.11 * (1 - slideBlend)
      : Math.sin(idleTime * 0.8) * 0.025 * motion;
    torso.rotation.z = running ? Math.cos(phase) * 0.025 : 0;
    neck.rotation.y =
      previewBlend * (-0.12 + Math.sin(idleTime * 0.65) * 0.07 * motion);
    neck.rotation.x =
      (jumping ? -0.09 : 0) +
      previewBlend * Math.sin(idleTime * 0.9) * 0.025 * motion;
    head.rotation.z = previewBlend * Math.sin(idleTime * 0.7) * 0.035 * motion;
    cap.rotation.x =
      (running
        ? Math.sin(phase + 0.3) * 0.018
        : Math.sin(idleTime * 2) * 0.006) * motion;
    ears.forEach(
      (ear, i) =>
        (ear.rotation.z = running ? Math.sin(phase + i) * 0.025 * motion : 0),
    );
    const blinkPhase = idleTime % 4.7;
    const blink =
      blinkPhase < 0.16
        ? Math.max(0.03, Math.abs(Math.cos((blinkPhase / 0.16) * Math.PI)))
        : 1;
    eyes.forEach((eye) => (eye.scale.y = blink));
    for (const { shoulder, elbow, hand, side } of arms) {
      const swing = stride * side;
      shoulder.rotation.x =
        slideBlend * -0.9 +
        (1 - slideBlend) * (jumping ? -0.9 : running ? swing * 0.65 : 0);
      shoulder.rotation.z = side * (-0.07 - previewBlend * 0.045);
      elbow.rotation.x =
        slideBlend * -0.55 +
        (1 - slideBlend) *
          (jumping ? -1.25 : running ? -0.95 - swing * 0.24 : -0.12);
      hand.rotation.z = side * 0.06;
    }
    for (const { thigh, knee, ankle, side } of legs) {
      const swing = stride * side;
      thigh.rotation.x =
        slideBlend * (side === -1 ? -1.16 : 0.8) +
        (1 - slideBlend) *
          (jumping ? (side === -1 ? -0.68 : 0.28) : running ? swing * 0.74 : 0);
      knee.rotation.x =
        slideBlend * (side === -1 ? 0.12 : 1.3) +
        (1 - slideBlend) *
          (jumping
            ? side === -1
              ? 0.5
              : 0.9
            : running
              ? Math.max(0, -swing) * 1.05 + 0.08
              : 0);
      ankle.rotation.x = running && !jumping ? Math.max(0, swing) * -0.15 : 0;
    }
    pouch.rotation.x = (running ? Math.sin(phase - 0.5) * 0.13 : 0) * motion;
    pouch.rotation.z = running ? Math.cos(phase) * 0.045 * motion : 0;
    actor.visible = model.invincible <= 0 || Math.sin(idleTime * 35) > -0.4;
  }

  return {
    root,
    update,
    dispose() {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
