// The night-street look: glow around lights, light cones and pools under
// street lamps, the streak a lamp leaves on a wet road, sparks, and the last
// pass over the picture (colour grade, dark corners, grain, speed blur and
// lines, sun shafts). Everything here is drawn light added on top of the
// scene; none of it lights anything, so it costs a few draw calls and no
// shader work on the rest of the town.

import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// What every effect needs to know each frame: how dark it is (0 day, 1
// night), the time in seconds, and how many pixels a metre covers at a
// metre's distance (for sizing glow points).
export const env = { night: { value: 1 }, time: { value: 0 }, px: { value: 900 }, fx: { value: 1 } };

// Plain materials whose brightness follows the night: { material, base, day, night }.
export const dimmers = [];
export function dimmer(material, day, night) {
  material.userData.shared = true; // kept for the whole session, never freed with a street
  dimmers.push({ material, base: material.color.clone(), day, night });
  return material;
}
export function updateDimmers(night) {
  for (const d of dimmers) {
    const k = d.day + (d.night - d.day) * night;
    d.material.color.copy(d.base).multiplyScalar(k);
    d.material.visible = k > 0.015;
  }
}

function canvasTexture(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Soft tiling noise, four different sheets in the four channels.
export const noiseTexture = (() => {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  let seed = 1234567;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let ch = 0; ch < 4; ch++) {
    const octaves = [4, 8, 16, 32].map((n) => ({ n, g: Float32Array.from({ length: n * n }, rnd) }));
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let v = 0;
        let w = 0.5;
        let total = 0;
        for (const { n, g } of octaves) {
          const fx = (x / size) * n;
          const fy = (y / size) * n;
          const x0 = Math.floor(fx);
          const y0 = Math.floor(fy);
          let tx = fx - x0;
          let ty = fy - y0;
          tx = tx * tx * (3 - 2 * tx);
          ty = ty * ty * (3 - 2 * ty);
          const a = g[(y0 % n) * n + (x0 % n)];
          const b = g[(y0 % n) * n + ((x0 + 1) % n)];
          const c = g[((y0 + 1) % n) * n + (x0 % n)];
          const d = g[((y0 + 1) % n) * n + ((x0 + 1) % n)];
          v += w * (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty);
          total += w;
          w *= 0.5;
        }
        data[(y * size + x) * 4 + ch] = Math.round((v / total) * 255);
      }
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
})();

// A light seen through night air: a hot core, a wide soft halo, and the
// sideways streak a lens draws through anything bright.
export const haloTexture = canvasTexture(256, 256, (g, W) => {
  const c = W / 2;
  g.fillStyle = "#000";
  g.fillRect(0, 0, W, W);
  g.globalCompositeOperation = "lighter";
  const radial = (r, stops) => {
    const grad = g.createRadialGradient(c, c, 0, c, c, r);
    for (const [at, a] of stops) grad.addColorStop(at, `rgba(255,255,255,${a})`);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, W);
  };
  radial(c, [[0, 0.5], [0.25, 0.16], [0.6, 0.04], [1, 0]]);
  radial(c * 0.22, [[0, 1], [0.5, 0.6], [1, 0]]);
  g.save();
  g.translate(c, c);
  g.scale(1, 0.035);
  const streak = g.createRadialGradient(0, 0, 0, 0, 0, c);
  streak.addColorStop(0, "rgba(255,255,255,0.9)");
  streak.addColorStop(0.5, "rgba(255,255,255,0.25)");
  streak.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = streak;
  g.fillRect(-c, -c / 0.035, W, W / 0.035);
  g.restore();
});

// A round pool of light on the ground.
export const poolTexture = canvasTexture(128, 128, (g, W) => {
  const c = W / 2;
  g.fillStyle = "#000";
  g.fillRect(0, 0, W, W);
  const grad = g.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.55)");
  grad.addColorStop(0.7, "rgba(255,255,255,0.14)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, W, W);
});

// The glow under a car: brightest along the sills, where the tubes are.
export const underTexture = canvasTexture(128, 256, (g, W, H) => {
  g.fillStyle = "#000";
  g.fillRect(0, 0, W, H);
  // Drawn as soft shadows of shapes that are themselves off the sheet.
  g.shadowOffsetX = W * 2;
  g.fillStyle = g.strokeStyle = "#fff";
  for (const [blur, alpha, line] of [[52, 0.55, 0], [30, 0.5, 0], [16, 0.6, 5]]) {
    g.shadowColor = `rgba(255,255,255,${alpha})`;
    g.shadowBlur = blur;
    if (line) {
      g.lineWidth = line;
      g.strokeRect(W * 0.33 - W * 2, H * 0.2, W * 0.34, H * 0.6);
    } else g.fillRect(W * 0.33 - W * 2, H * 0.2, W * 0.34, H * 0.6);
  }
});

// Two headlights on the road ahead of a car; the car is at the bottom edge.
export const beamTexture = canvasTexture(128, 256, (g, W, H) => {
  g.fillStyle = "#000";
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "lighter";
  for (const x of [0.33, 0.67]) {
    g.save();
    g.translate(W * x, H * 0.92);
    g.scale(0.34, 1);
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, H * 0.9);
    grad.addColorStop(0, "rgba(255,255,255,0.95)");
    grad.addColorStop(0.3, "rgba(255,255,255,0.4)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(-W * 2, -H, W * 4, H * 2);
    g.restore();
  }
});

// What is behind a shop window: a warm back wall, shelves of stock, a
// counter, a couple of people. One 6 m bay, repeated along the front.
export const interiorTexture = (() => {
  const t = canvasTexture(512, 256, (g, W, H) => {
    let seed = 99;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const wall = g.createLinearGradient(0, 0, 0, H);
    wall.addColorStop(0, "#ffe9c2");
    wall.addColorStop(0.75, "#c79a62");
    wall.addColorStop(1, "#4a3826");
    g.fillStyle = wall;
    g.fillRect(0, 0, W, H);
    // Shelves along the back wall.
    for (let row = 0; row < 3; row++) {
      const y = 40 + row * 44;
      g.fillStyle = "#5a4230";
      g.fillRect(16, y + 30, W - 32, 5);
      for (let x = 22; x < W - 30; ) {
        const w = 8 + rnd() * 16;
        const h = 12 + rnd() * 16;
        g.fillStyle = `hsl(${Math.floor(rnd() * 360)} ${45 + rnd() * 40}% ${42 + rnd() * 30}%)`;
        g.fillRect(x, y + 30 - h, w, h);
        x += w + 2 + rnd() * 5;
      }
    }
    // Counter, hanging lamps, two people.
    g.fillStyle = "#3a2b1f";
    g.fillRect(40, 196, 190, 60);
    g.fillStyle = "#70543a";
    g.fillRect(36, 190, 198, 8);
    for (const x of [90, 256, 420]) {
      g.fillStyle = "#2a2018";
      g.fillRect(x - 1, 0, 2, 22);
      const lamp = g.createRadialGradient(x, 26, 0, x, 26, 46);
      lamp.addColorStop(0, "rgba(255,250,225,1)");
      lamp.addColorStop(1, "rgba(255,240,200,0)");
      g.fillStyle = lamp;
      g.fillRect(x - 46, 0, 92, 72);
    }
    g.fillStyle = "#1c1611";
    for (const [x, s] of [[300, 1], [372, 0.9]]) {
      g.beginPath();
      g.arc(x, 150, 11 * s, 0, 7);
      g.fill();
      g.fillRect(x - 13 * s, 162, 26 * s, 94);
    }
    // The frame between bays.
    g.fillStyle = "#17120e";
    g.fillRect(0, 0, 6, H);
    g.fillRect(W - 6, 0, 6, H);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
})();

// ---- glow points ----

const GLOW_VERT = /* glsl */ `
  attribute float size;
  attribute vec3 color;
  uniform float uPx;
  varying vec3 vColor;
  varying float vFade;
  void main() {
    vColor = color;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vFade = smoothstep(320.0, 150.0, -mv.z);
    gl_PointSize = min(size * uPx / max(-mv.z, 1.0), 420.0);
    gl_Position = projectionMatrix * mv;
  }
`;
const GLOW_FRAG = /* glsl */ `
  uniform sampler2D map;
  uniform float uNight, uDay;
  varying vec3 vColor;
  varying float vFade;
  void main() {
    gl_FragColor = vec4(vColor * texture2D(map, gl_PointCoord).r * mix(uDay, 1.0, uNight) * vFade, 1.0);
  }
`;
const glowMats = new Map();
// Glow points that are at `day` of their strength in daylight.
function glowMaterial(day) {
  if (!glowMats.has(day)) {
    glowMats.set(day, new THREE.ShaderMaterial({
      uniforms: { map: { value: haloTexture }, uNight: env.night, uPx: env.px, uDay: { value: day } },
      vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
  }
  return glowMats.get(day);
}

// Halos at a list of lights: [x, y, z, colour, size in metres].
export function glowPoints(list, day = 0) {
  const geo = new THREE.BufferGeometry();
  const c = new THREE.Color();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(list.flatMap((l) => [l[0], l[1], l[2]]), 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(list.flatMap((l) => c.set(l[3]).toArray()), 3));
  geo.setAttribute("size", new THREE.Float32BufferAttribute(list.map((l) => l[4]), 1));
  const points = new THREE.Points(geo, glowMaterial(day));
  points.userData.merged = true; // its geometry is its own
  return points;
}

// ---- street lamps ----

const coneMaterial = new THREE.ShaderMaterial({
  uniforms: { uNight: env.night, uColor: { value: new THREE.Color(1.0, 0.8, 0.52) } },
  vertexShader: /* glsl */ `
    varying float vH;
    varying float vFace;
    void main() {
      vH = uv.y;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vFace = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uNight;
    uniform vec3 uColor;
    varying float vH;
    varying float vFace;
    void main() {
      float a = pow(max(vFace, 0.0), 1.6) * (0.06 + 0.94 * pow(clamp(vH, 0.0, 1.0), 2.2)) * 0.5 * uNight;
      gl_FragColor = vec4(uColor * a, 1.0);
    }
  `,
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
});

// The smear a lamp leaves on a wet road: it lies where the lamp's mirror
// image is seen from the camera and is drawn out towards the viewer.
const streakMaterial = new THREE.ShaderMaterial({
  uniforms: { uNight: env.night, uColor: { value: new THREE.Color(1.0, 0.78, 0.48) }, uGain: { value: 0.55 } },
  vertexShader: /* glsl */ `
    attribute vec2 corner;
    varying vec2 vCorner;
    varying float vFade;
    void main() {
      vCorner = corner;
      vec4 lamp = modelMatrix * vec4(position, 1.0);
      vec2 toCam = cameraPosition.xz - lamp.xz;
      float d = length(toCam);
      vec2 dir = toCam / max(d, 0.001);
      float t = lamp.y / (lamp.y + cameraPosition.y);
      vec2 g = lamp.xz + dir * min(d * t, 8.0);
      float len = 2.2 + d * 0.085;
      vec2 p = g + dir * corner.y * len + vec2(-dir.y, dir.x) * corner.x * 0.55;
      vFade = smoothstep(190.0, 90.0, d) * smoothstep(6.0, 16.0, d);
      gl_Position = projectionMatrix * viewMatrix * vec4(p.x, 0.05, p.y, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uNight, uGain;
    uniform vec3 uColor;
    varying vec2 vCorner;
    varying float vFade;
    void main() {
      float x = max(1.0 - abs(vCorner.x), 0.0);
      float y = max(1.0 - vCorner.y * vCorner.y, 0.0);
      float a = x * x * pow(y, 1.5) * uGain * uNight * vFade;
      gl_FragColor = vec4(uColor * a, 1.0);
    }
  `,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
});
const poolMaterial = dimmer(new THREE.MeshBasicMaterial({ map: poolTexture, color: new THREE.Color(1.0, 0.76, 0.46).multiplyScalar(0.5), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 0, 1);

export const lampFxMaterials = { cone: coneMaterial, streak: streakMaterial, pool: poolMaterial };

// Everything a street's lamps add after dark, as four meshes for the whole
// street: halos, cones of lit air, pools on the ground, streaks on the wet
// road. `spots` are the lamp heads, in the street's own frame.
export function lampFx(spots) {
  if (!spots.length) return [];
  const halos = glowPoints(spots.map(([x, y, z]) => [x, y - 0.05, z, 0xd9b27c, 2.6]));
  const cone = new THREE.CylinderGeometry(0.12, 2.9, 4.9, 14, 1, true);
  const cones = new THREE.Mesh(mergeGeometries(spots.map(([x, y, z]) => cone.clone().translate(x, y - 2.5, z))), coneMaterial);
  cones.layers.set(1); // not mirrored in the road
  const disc = new THREE.PlaneGeometry(11, 11).rotateX(-Math.PI / 2);
  const pools = new THREE.Mesh(mergeGeometries(spots.map(([x, , z]) => disc.clone().translate(x, 0.24, z))), poolMaterial);
  const streakGeo = new THREE.BufferGeometry();
  const pos = [];
  const corner = [];
  const index = [];
  spots.forEach(([x, y, z], i) => {
    for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(x, y, z);
      corner.push(cx, cy);
    }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  streakGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  streakGeo.setAttribute("corner", new THREE.Float32BufferAttribute(corner, 2));
  streakGeo.setIndex(index);
  const streaks = new THREE.Mesh(streakGeo, streakMaterial);
  streaks.frustumCulled = false;
  cone.dispose();
  disc.dispose();
  for (const m of [cones, pools, streaks]) m.userData.merged = true;
  return [halos, cones, pools, streaks];
}

// A flat patch of added light on the ground (underglow, headlight beams).
const decalMats = new Map();
export function groundGlow(texture, colour, w, l, day, night) {
  const key = `${texture.uuid}|${colour}|${day}|${night}`;
  if (!decalMats.has(key)) decalMats.set(key, dimmer(new THREE.MeshBasicMaterial({ map: texture, color: colour, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), day, night));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), decalMats.get(key));
  m.userData.merged = true;
  return m;
}

// ---- sparks ----

export class Sparks {
  constructor(scene, count = 220) {
    this.n = count;
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.next = 0;
    this.live = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute("life", new THREE.BufferAttribute(this.life, 1));
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: { uPx: env.px },
      vertexShader: /* glsl */ `
        attribute float life;
        uniform float uPx;
        varying float vLife;
        void main() {
          vLife = life;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = life > 0.0 ? (0.16 + 0.3 * life) * uPx / max(-mv.z, 1.0) : 0.0;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vLife;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          vec3 hot = mix(vec3(1.0, 0.25, 0.02), vec3(1.0, 0.9, 0.55), vLife);
          gl_FragColor = vec4(hot * 3.2 * max(0.0, 1.0 - r) * smoothstep(0.0, 0.25, vLife), 1.0);
        }
      `,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.layers.set(1);
    scene.add(this.points);
  }

  // A shower from `at`, thrown mostly along `dir` (a unit vector on the ground).
  burst(at, dir, count, speed = 7) {
    for (let i = 0; i < count; i++) {
      const k = this.next;
      this.next = (this.next + 1) % this.n;
      const spread = 0.9;
      const vx = dir.x + (Math.random() - 0.5) * spread * 2;
      const vz = dir.z + (Math.random() - 0.5) * spread * 2;
      const v = speed * (0.35 + Math.random() * 0.8);
      this.pos.set([at.x, at.y, at.z], k * 3);
      this.vel.set([vx * v, 1.5 + Math.random() * 4.5, vz * v], k * 3);
      this.life[k] = 0.6 + Math.random() * 0.4;
    }
    this.live = Math.max(this.live, 1.1);
  }

  update(dt) {
    if (this.live <= 0) return void (this.points.visible = false);
    this.live -= dt;
    this.points.visible = true;
    for (let k = 0; k < this.n; k++) {
      if (this.life[k] <= 0) continue;
      this.life[k] = Math.max(0, this.life[k] - dt * 1.5);
      this.vel[k * 3 + 1] -= 16 * dt;
      for (let a = 0; a < 3; a++) this.pos[k * 3 + a] += this.vel[k * 3 + a] * dt;
      if (this.pos[k * 3 + 1] < 0.04) {
        // A spark skips once on the road.
        this.pos[k * 3 + 1] = 0.04;
        this.vel[k * 3 + 1] *= -0.35;
      }
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.life.needsUpdate = true;
  }
}

// ---- the last pass ----

// Takes the place of three's OutputPass: it brings the picture from scene
// light to screen colours (the renderer's tone mapping and sRGB, which three
// gives every shader drawn to the screen) and grades it in the same step,
// so the look costs no extra pass. The HUD is ordinary page content above
// the canvas and is never touched by it.
export class FinalPass extends Pass {
  constructor() {
    super();
    this.uniforms = {
      tDiffuse: { value: null },
      tBloom: { value: null }, // the glow, added here rather than in a full-screen pass of its own
      uBloom: { value: 0 },
      uTime: env.time,
      uNight: env.night,
      uSpeed: { value: 0 }, // 0 to 1: how hard the edges streak
      uAspect: { value: 1.6 },
      uShafts: { value: 0 }, // how strong the sun's shafts are
      uSun: { value: new THREE.Vector2(0.5, 0.9) }, // where the sun is on screen
      uSunColor: { value: new THREE.Color(1, 0.8, 0.5) },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse, tBloom;
        uniform float uTime, uNight, uSpeed, uAspect, uShafts, uBloom;
        uniform vec2 uSun;
        uniform vec3 uSunColor;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        // Scene light to what the screen shows.
        vec3 display(vec3 c) {
          #ifdef TONE_MAPPING
            c = toneMapping(c);
          #endif
          return clamp(linearToOutputTexel(vec4(c, 1.0)).rgb, 0.0, 1.0);
        }
        void main() {
          vec2 c = vUv - 0.5;
          vec2 ca = c * vec2(uAspect, 1.0);
          float r = length(ca) / length(vec2(uAspect, 1.0) * 0.5); // 0 centre, 1 corner

          // Speed: the outer part of the picture smears away from the centre.
          // The middle (the road, the kerbs beside the truck) stays sharp.
          float edge = smoothstep(0.66, 1.0, r) * uSpeed;
          vec3 col;
          if (edge > 0.002) {
            col = vec3(0.0);
            for (int i = 0; i < 6; i++) col += texture2D(tDiffuse, vUv - c * edge * 0.036 * (float(i) / 5.0)).rgb;
            col = display(col / 6.0 + texture2D(tBloom, vUv).rgb * uBloom);
            // Thin bright lines flicking past the corners.
            float ang = atan(ca.y, ca.x);
            float line = step(0.972, hash(vec2(floor(ang * 70.0), floor(uTime * 24.0))));
            float along = fract(r * 3.0 - uTime * 5.0 + hash(vec2(floor(ang * 70.0), 3.0)));
            col += line * smoothstep(0.78, 1.0, r) * smoothstep(0.0, 0.3, along) * (1.0 - along) * uSpeed * 0.22;
          } else {
            col = display(texture2D(tDiffuse, vUv).rgb + texture2D(tBloom, vUv).rgb * uBloom);
          }

          // Sunrise: light from the sky around the sun spills along the rays.
          if (uShafts > 0.002) {
            vec2 d = uSun - vUv;
            float acc = 0.0;
            for (int i = 1; i <= 12; i++) {
              vec3 s = display(texture2D(tDiffuse, vUv + d * (float(i) / 12.0) * 0.92).rgb);
              acc += max(dot(s, vec3(0.3, 0.59, 0.11)) - 0.74, 0.0) * (1.0 - float(i) / 16.0);
            }
            float near = 1.0 - smoothstep(0.0, 0.9, length(d * vec2(uAspect, 1.0)));
            col += uSunColor * acc * uShafts * (0.25 + 0.75 * near) * 0.34;
          }

          // Grade: more contrast, cool shadows, a touch more colour.
          col = clamp(col, 0.0, 1.0);
          float l = dot(col, vec3(0.3, 0.59, 0.11));
          col = mix(col, col * col * (3.0 - 2.0 * col), 0.42);
          col += vec3(-0.014, 0.004, 0.022) * (1.0 - l) * (0.6 + 0.4 * uNight);
          col *= vec3(0.975, 1.0, 1.03);
          l = dot(col, vec3(0.3, 0.59, 0.11));
          col = mix(vec3(l), col, 1.1);

          // Dark corners, deeper at night.
          col *= 1.0 - smoothstep(0.45, 1.1, r) * mix(0.28, 0.42, uNight);
          // Film grain.
          col += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.032;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      depthTest: false, depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}
