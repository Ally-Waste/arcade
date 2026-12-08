// The sky over a shift: stars at 3 AM, a sunrise, a short bright day with
// drifting cloud, sunset a little after six and a long night to finish:
// the game is at its best after dark, so about two thirds of a shift is
// dusk, dawn or night (see clockAt in game/sim.js for how the clock is
// paced). One dome, one sun (or moon) light, a far skyline with the city's
// glow behind it, and a number for how dark it is that the world uses for
// headlights, lit windows and neon.
//
// The shift clock runs an hour every ten seconds from 3 AM until after
// sunrise. The sun comes up
// at SUNRISE, which is set to the moment the jukebox's second song (the
// sunshine one) starts on a shift that opens with music: 25.5 seconds in.
// It rises dead ahead of the truck on its opening route (north, a little to
// the right), so the driver is looking straight at it.

import * as THREE from "three";

const SUNRISE = 5.45; // by 5.55 (the song) the sun sits on the horizon, half up
const SUNSET = 18.2;
const DOME = 480;
const FOG_DENSITY = 0.0036;
// What the city's lights add to the night air low down (as the dome draws it
// just above the horizon), so the far ground and the sky meet without a seam.
const CITY_AIR = new THREE.Color(0.1, 0.072, 0.034);

// What the sky looks like at each hour; frames between are blended.
//   zenith/mid/horizon: the dome from top to bottom   glow: the sun's halo
//   lit/shade: sunlit and shaded cloud                cloud: how solid cloud is
const KEYS = [
  { h: 3, zenith: 0x03060d, mid: 0x07101a, horizon: 0x0f2026, hemi: 0.42, sun: 0.22, sunColor: 0x9dc0ff, stars: 1, glow: 0, lit: 0x26364a, shade: 0x080f18, cloud: 0.4 },
  { h: 4.6, zenith: 0x050a16, mid: 0x0d1830, horizon: 0x1c2a4a, hemi: 0.43, sun: 0.22, sunColor: 0x9dc0ff, stars: 1, glow: 0, lit: 0x343c66, shade: 0x0d122b, cloud: 0.45 },
  { h: 5.15, zenith: 0x0d1640, mid: 0x3a2f6e, horizon: 0xc0527a, hemi: 0.47, sun: 0.26, sunColor: 0xff8a6a, stars: 0.7, glow: 0.35, lit: 0xd9668a, shade: 0x2a2350, cloud: 0.7 },
  { h: 5.55, zenith: 0x27407e, mid: 0xd9799a, horizon: 0xffa646, hemi: 0.6, sun: 0.85, sunColor: 0xff9a4d, stars: 0.18, glow: 1, lit: 0xffc27a, shade: 0x8a4a78, cloud: 0.95 },
  { h: 6.2, zenith: 0x4f7fc4, mid: 0xf2b29a, horizon: 0xffd08a, hemi: 0.68, sun: 1.1, sunColor: 0xffc27a, stars: 0, glow: 0.8, lit: 0xffe2b8, shade: 0xb07a8e, cloud: 0.95 },
  { h: 7.2, zenith: 0x5f9fdc, mid: 0xa9cdee, horizon: 0xffe3c2, hemi: 0.76, sun: 1.4, sunColor: 0xffdcae, stars: 0, glow: 0.45, lit: 0xfff4e2, shade: 0xb9c0d2, cloud: 0.9 },
  { h: 9, zenith: 0x5aa2e2, mid: 0x9ccaf0, horizon: 0xbfe0f5, hemi: 0.78, sun: 1.7, sunColor: 0xfff3dd, stars: 0, glow: 0.3, lit: 0xffffff, shade: 0xb4c2d4, cloud: 0.88 },
  { h: 13, zenith: 0x4f9be2, mid: 0x93c5f0, horizon: 0xbfdff5, hemi: 0.8, sun: 1.85, sunColor: 0xffffff, stars: 0, glow: 0.25, lit: 0xffffff, shade: 0xb9c6d6, cloud: 0.88 },
  { h: 16.5, zenith: 0x5f9cd8, mid: 0xa9c8e6, horizon: 0xf2e0c2, hemi: 0.78, sun: 1.65, sunColor: 0xffe2b0, stars: 0, glow: 0.4, lit: 0xfff1d6, shade: 0xb0b6c8, cloud: 0.9 },
  { h: 17.7, zenith: 0x4a62a8, mid: 0xe09a8a, horizon: 0xf7a25e, hemi: 0.75, sun: 1.15, sunColor: 0xff9a55, stars: 0, glow: 0.9, lit: 0xffb27a, shade: 0x7a4a72, cloud: 0.95 },
  { h: 18.3, zenith: 0x1c2458, mid: 0x7a3f72, horizon: 0xd9624a, hemi: 0.6, sun: 0.6, sunColor: 0xff7a45, stars: 0.35, glow: 0.6, lit: 0xd9668a, shade: 0x2c244e, cloud: 0.75 },
  { h: 18.9, zenith: 0x070c20, mid: 0x141c3c, horizon: 0x2c2a4c, hemi: 0.46, sun: 0.24, sunColor: 0x9dc0ff, stars: 0.9, glow: 0, lit: 0x343c66, shade: 0x0d122b, cloud: 0.45 },
  { h: 19.5, zenith: 0x03060d, mid: 0x07101a, horizon: 0x0f2026, hemi: 0.42, sun: 0.22, sunColor: 0x9dc0ff, stars: 1, glow: 0, lit: 0x26364a, shade: 0x080f18, cloud: 0.4 },
  { h: 21, zenith: 0x03060d, mid: 0x07101a, horizon: 0x0f2026, hemi: 0.42, sun: 0.22, sunColor: 0x9dc0ff, stars: 1, glow: 0, lit: 0x26364a, shade: 0x080f18, cloud: 0.4 },
];
const COLOURS = ["zenith", "mid", "horizon", "sunColor", "lit", "shade"];
const NUMBERS = ["hemi", "sun", "stars", "glow", "cloud"];

const a = new THREE.Color();
const b = new THREE.Color();

function frame(hour, out) {
  const h = Math.min(21, Math.max(3, hour));
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].h <= h) i++;
  const k0 = KEYS[i];
  const k1 = KEYS[i + 1];
  const t = (h - k0.h) / (k1.h - k0.h);
  for (const key of NUMBERS) out[key] = k0[key] + (k1[key] - k0[key]) * t;
  for (const key of COLOURS) out[key].copy(a.setHex(k0[key])).lerp(b.setHex(k1[key]), t);
  return out;
}

// Where the sun is: up from the horizon ahead, over the top, down behind.
const RISE = new THREE.Vector3(0.22, 0, -1).normalize();
const OVER = new THREE.Vector3(0.25, 1, 0).normalize();
function sunAt(hour, out) {
  const day = (hour - SUNRISE) / (SUNSET - SUNRISE);
  if (day < 0 || day > 1) {
    // Below the horizon, sinking further the longer it has been gone.
    const gone = day < 0 ? -day : day - 1;
    return out.copy(RISE).multiplyScalar(day < 0 ? 1 : -1).setY(0.02 - gone * 8).normalize();
  }
  // It climbs slowly at first and sinks slowly at the end, so a sunrise or
  // sunset stays in view for a while (the game camera sees little sky).
  const arc = Math.PI * day;
  return out.copy(RISE).multiplyScalar(Math.cos(arc)).addScaledVector(OVER, Math.sin(arc) ** 1.5 + 0.02).normalize();
}

const DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const DOME_FRAG = /* glsl */ `
  uniform vec3 uZenith, uMid, uHorizon, uSun, uSunColor, uLit, uShade, uAir;
  uniform float uGlow, uCloud, uTime, uDisc, uCity;
  varying vec3 vDir;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, w = 0.5;
    for (int i = 0; i < 4; i++) { v += w * noise(p); p = p * 2.03 + 17.0; w *= 0.5; }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);
    float up = max(d.y, 0.0);
    // The game camera looks down the road and sees only the lowest few
    // degrees of sky, so most of the colour change happens down there.
    vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.085, up));
    col = mix(col, uZenith, smoothstep(0.05, 0.5, up));

    // The sun's light in the air: a wide warm wash low on its side of the
    // sky, a tighter halo, and the bright core around the disc.
    float toSun = max(dot(d, uSun), 0.0);
    float low = 1.0 - smoothstep(0.0, 0.3, up);
    float lift = smoothstep(-0.12, 0.05, uSun.y);
    vec3 glow = uSunColor * uGlow * lift * (pow(toSun, 5.0) * 0.55 * low + pow(toSun, 40.0) * 0.5 + pow(toSun, 400.0) * 1.2 * uDisc);
    col += glow;

    // Cloud: two drifting layers of soft noise on a flat ceiling. The side
    // of each cloud facing the sun takes its colour; the far side is shade.
    if (d.y > 0.004) {
      vec2 uv = d.xz / (d.y + 0.07) * 0.55;
      vec2 drift = uTime * vec2(0.009, 0.004);
      float n = fbm(uv * 0.9 + drift) * 0.7 + fbm(uv * 2.6 + drift * 1.7 + 40.0) * 0.3;
      float body = smoothstep(0.5, 0.74, n);
      float wisp = smoothstep(0.36, 0.62, fbm(uv * vec2(0.35, 1.4) + drift * 0.6 + 90.0)) * 0.35;
      float c = clamp(body + wisp * (1.0 - body), 0.0, 1.0) * smoothstep(0.004, 0.03, d.y);
      vec2 toward = normalize(uSun.xz + 0.0001) * 0.09;
      float lit = clamp((n - fbm(uv * 0.9 + drift + toward) * 0.7 - 0.3 * fbm(uv * 2.6 + drift * 1.7 + 40.0 + toward * 2.6)) * 5.0 + 0.55, 0.0, 1.0);
      vec3 cloud = mix(uShade, uLit, lit);
      cloud += uSunColor * uGlow * lift * pow(toSun, 3.0) * (0.25 + 0.6 * (1.0 - body));
      col = mix(col, cloud, c * uCloud);
    }
    // The city's own light on the night air: sodium orange low down, the
    // green of its signs just above the roofs, brighter towards downtown.
    if (uCity > 0.01) {
      float az = atan(d.z, d.x);
      float town = 0.55 + 0.45 * sin(az * 2.0 + 1.3) * sin(az * 3.0 + 0.4);
      float haze = fbm(vec2(az * 3.0, uTime * 0.01)) * 0.5 + 0.5;
      // (Nothing below the horizon: past the last of the ground the dome is the fog's colour.)
      col += uCity * town * haze * smoothstep(-0.006, 0.004, d.y) * (vec3(1.0, 0.5, 0.22) * exp(-up * 15.0) * 0.5 + vec3(0.3, 0.95, 0.42) * exp(-up * 34.0) * 0.2);
    }
    // Below the horizon is where the ground ends in haze: the fog's own colour, no seam.
    col = mix(uAir, col, smoothstep(-0.004, 0.006, d.y));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// A band of far towers round the horizon: a tiling strip of silhouettes
// with their windows in a second channel.
function skylineTexture() {
  const c = document.createElement("canvas");
  c.width = 2048;
  c.height = 128;
  const g = c.getContext("2d");
  let seed = 2024;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = "#000";
  g.fillRect(0, 0, c.width, c.height);
  // Red is the silhouette, green the lit windows.
  for (const layer of [0, 1]) {
    for (let x = 0; x < c.width; ) {
      const w = 14 + rnd() * 34;
      const tall = rnd() ** 2.2;
      const h = 12 + tall * (layer ? 62 : 96) + rnd() * 10;
      g.fillStyle = "#ff0000";
      g.fillRect(x, c.height - h, w, h);
      if (rnd() < 0.3) g.fillRect(x + w * 0.3, c.height - h - 4 - rnd() * 8, w * 0.4, 14); // a plant room or a crown
      if (rnd() < 0.12) g.fillRect(x + w / 2 - 1, c.height - h - 22, 2, 22); // a mast
      g.globalCompositeOperation = "lighter";
      for (let wy = c.height - h + 4; wy < c.height - 6; wy += 5) {
        for (let wx = x + 3; wx < x + w - 3; wx += 4) {
          if (rnd() < 0.3) {
            g.fillStyle = `rgb(0,${Math.floor(90 + rnd() * 165)},0)`;
            g.fillRect(wx, wy, 2, 2);
          }
        }
      }
      g.globalCompositeOperation = "source-over";
      x += w + (rnd() < 0.25 ? rnd() * 26 : 1);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

const STAR_VERT = /* glsl */ `
  attribute float size;
  attribute float phase;
  attribute vec3 tint;
  uniform float uTime, uScale;
  varying vec3 vTint;
  varying float vTwinkle;
  void main() {
    vTint = tint;
    // Bright stars hold steady; faint ones shimmer.
    vTwinkle = 1.0 - (0.45 / size) * (0.5 + 0.5 * sin(uTime * (1.3 + phase * 2.4) + phase * 40.0));
    gl_PointSize = size * uScale;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const STAR_FRAG = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vTint;
  varying float vTwinkle;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float soft = pow(max(0.0, 1.0 - r), 1.6);
    gl_FragColor = vec4(vTint * 1.6, soft * vTwinkle * uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class Sky {
  constructor(scene) {
    this.scene = scene;
    scene.background = new THREE.Color(KEYS[0].horizon);
    // Haze that thickens with distance: clear down the street, gone by the
    // edge of town, with no line where it starts.
    scene.fog = new THREE.FogExp2(KEYS[0].horizon, FOG_DENSITY);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x5d7a3c, 1);
    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 260 });
    this.sun.shadow.bias = -0.0005;
    scene.add(this.hemi, this.sun, this.sun.target);

    // Everything in the sky rides with the camera, behind the fog.
    this.group = new THREE.Group();
    scene.add(this.group);
    const off = { fog: false, depthWrite: false, depthTest: false };

    this.f = { zenith: new THREE.Color(), mid: new THREE.Color(), horizon: new THREE.Color(), sunColor: new THREE.Color(), lit: new THREE.Color(), shade: new THREE.Color() };
    this.dir = new THREE.Vector3();
    this.uniforms = {
      uZenith: { value: this.f.zenith }, uMid: { value: this.f.mid }, uHorizon: { value: this.f.horizon }, uAir: { value: new THREE.Color() },
      uSun: { value: this.dir }, uSunColor: { value: this.f.sunColor }, uLit: { value: this.f.lit }, uShade: { value: this.f.shade },
      uGlow: { value: 0 }, uCloud: { value: 0 }, uTime: { value: 0 }, uDisc: { value: 1 }, uCity: { value: 0 },
    };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(DOME, 48, 24), new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: DOME_VERT, fragmentShader: DOME_FRAG, side: THREE.BackSide, ...off }));
    this.dome.renderOrder = -3;
    this.group.add(this.dome);

    // Stars: mostly faint, a few bright, a band of them across the sky, and
    // a little colour (blue-white through warm).
    const pos = [];
    const size = [];
    const phase = [];
    const tint = [];
    let seed = 11;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const band = new THREE.Vector3(0.45, 0.55, 0.7).normalize(); // the pole the band circles
    const p = new THREE.Vector3();
    for (let i = 0; i < 2200; i++) {
      do {
        p.set(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1);
      } while (p.lengthSq() > 1 || p.lengthSq() < 0.01);
      p.normalize();
      // Two in five are pulled towards the band.
      if (i % 5 < 2) p.addScaledVector(band, -p.dot(band) * (0.75 + rand() * 0.2)).normalize();
      if (p.y < 0.03) continue;
      pos.push(p.x * (DOME - 10), p.y * (DOME - 10), p.z * (DOME - 10));
      const big = rand() ** 7;
      size.push(1.1 + big * 3.4 + rand() * 0.6);
      phase.push(rand());
      const warm = rand();
      tint.push(warm > 0.8 ? 1 : 0.82 + warm * 0.18, 0.88 + rand() * 0.1, warm < 0.35 ? 1 : 0.8 + rand() * 0.15);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    starGeo.setAttribute("size", new THREE.Float32BufferAttribute(size, 1));
    starGeo.setAttribute("phase", new THREE.Float32BufferAttribute(phase, 1));
    starGeo.setAttribute("tint", new THREE.Float32BufferAttribute(tint, 3));
    this.starUniforms = { uTime: this.uniforms.uTime, uOpacity: { value: 1 }, uScale: { value: 1.6 } };
    this.stars = new THREE.Points(starGeo, new THREE.ShaderMaterial({ uniforms: this.starUniforms, vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, transparent: true, blending: THREE.AdditiveBlending, ...off, depthTest: true }));
    this.stars.renderOrder = -2;
    this.stars.frustumCulled = false;
    this.group.add(this.stars);

    this.disc = new THREE.Mesh(new THREE.SphereGeometry(13, 24, 14), new THREE.MeshBasicMaterial({ color: 0xffffff, ...off }));
    this.disc.renderOrder = -1;
    // A big moon low over the town to the north-west: the game camera sees
    // only the bottom few degrees of sky, so that is where it hangs, half
    // behind the skyline. A flat disc with its seas drawn on, and a halo.
    const face = document.createElement("canvas");
    face.width = face.height = 256;
    const g = face.getContext("2d");
    const halo = g.createRadialGradient(128, 128, 60, 128, 128, 128);
    halo.addColorStop(0, "rgba(190,215,255,0.3)");
    halo.addColorStop(0.35, "rgba(150,190,255,0.08)");
    halo.addColorStop(1, "rgba(120,170,255,0)");
    g.fillStyle = halo;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = "#f2f4ff";
    g.beginPath();
    g.arc(128, 128, 62, 0, 7);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = "rgba(120,132,170,0.4)";
    for (const [x, y, r] of [[104, 100, 24], [142, 92, 15], [150, 132, 21], [110, 150, 17], [128, 118, 11], [160, 160, 9], [88, 128, 8]]) {
      g.beginPath();
      g.ellipse(x, y, r, r * 0.8, x * 0.1, 0, 7);
      g.fill();
    }
    g.restore();
    const moonMap = new THREE.CanvasTexture(face);
    moonMap.colorSpace = THREE.SRGBColorSpace;
    this.moon = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ map: moonMap, color: 0xd6d9e6, transparent: true, ...off, depthTest: true }));
    this.moon.renderOrder = -1;
    this.moon.position.set(-0.3, 0.05, -0.95).normalize().multiplyScalar(DOME - 40);
    this.moon.lookAt(0, 0, 0);
    this.group.add(this.disc, this.moon);

    this.skyUniforms = { map: { value: skylineTexture() }, uColor: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uLights: { value: 0 } };
    this.skyline = new THREE.Mesh(
      new THREE.CylinderGeometry(DOME - 60, DOME - 60, 34, 64, 1, true),
      new THREE.ShaderMaterial({
        uniforms: this.skyUniforms,
        vertexShader: "varying vec2 vUv;\nvoid main() {\n  vUv = vec2(uv.x * 3.0, uv.y);\n  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n}",
        fragmentShader: /* glsl */ `
          uniform sampler2D map;
          uniform vec3 uColor, uFog;
          uniform float uLights;
          varying vec2 vUv;
          void main() {
            vec4 t = texture2D(map, vUv);
            if (t.r < 0.5) discard;
            // The windows are a pixel or two across from here: read from a softer
            // copy of the strip, or they sparkle as the camera turns.
            float lit = texture2D(map, vUv, 1.2).g * 1.6;
            vec3 col = uColor + vec3(1.0, 0.82, 0.55) * lit * uLights;
            col = mix(uFog, col, smoothstep(0.1, 0.24, vUv.y)); // their feet are lost in the haze
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
        // It stands in front of the moon and the low stars, and behind the town.
        side: THREE.BackSide, fog: false, depthWrite: true, depthTest: true,
      }),
    );
    // Its foot is below the horizon, where the ground covers it.
    this.skyline.position.y = 17 - 4;
    this.skyline.renderOrder = -0.5;
    this.group.add(this.skyline);

    this.night = 1;
  }

  // hour is the shift clock (3 to 21); focus is the truck's position.
  update(hour, focus, camera) {
    const f = frame(hour, this.f);
    this.group.position.copy(camera.position);
    this.uniforms.uTime.value = performance.now() / 1000;
    this.uniforms.uGlow.value = f.glow;
    this.uniforms.uCloud.value = f.cloud;
    // The fog (and so the far ground) takes the colour of the sky's rim,
    // warmed a little towards the sun while it is low.
    this.air ??= new THREE.Color();
    const night = Math.min(1, Math.max(0, 1 - (f.sun - 0.24) / 0.8));
    this.air.copy(CITY_AIR).multiplyScalar(night).add(f.horizon);
    this.scene.background.copy(f.horizon); // (seen only in the road's reflection, where the darker sky reads better)
    this.scene.fog.color.copy(this.air);
    this.uniforms.uAir.value.copy(this.air);

    const dir = sunAt(hour, this.dir);
    const up = dir.y > -0.04;
    this.disc.visible = up;
    this.disc.position.copy(dir).multiplyScalar(DOME - 30);
    // A low sun is big and deep in colour; high up it is small and white.
    const low = 1 - Math.min(1, Math.max(0, dir.y / 0.35));
    this.disc.scale.setScalar(1 + low * 0.7);
    this.disc.material.color.copy(f.sunColor).lerp(a.setHex(0xffffff), 0.75 - low * 0.35).multiplyScalar(1.6 + low * 1.4);
    this.moon.visible = f.stars > 0.05;
    this.moon.material.opacity = Math.min(1, f.stars * 1.4);
    this.starUniforms.uOpacity.value = f.stars;
    this.starUniforms.uScale.value = 1.6 * (window.devicePixelRatio > 1.5 ? 1.5 : 1);
    this.stars.visible = f.stars > 0.01;

    // The sun lights the scene while it is up; at night the moon does, from
    // high up. Low suns throw long shadows; keep the light high enough to read.
    const lightDir = up ? a.set(0, 0, 0) && dir.clone() : new THREE.Vector3(-0.3, 0.75, -0.55);
    lightDir.y = Math.max(lightDir.y, 0.28);
    this.sun.position.copy(focus).addScaledVector(lightDir.normalize(), 110);
    this.sun.target.position.copy(focus);
    this.sun.color.copy(f.sunColor);
    this.sun.intensity = f.sun;
    this.hemi.intensity = f.hemi;
    this.hemi.color.copy(f.zenith).lerp(a.setHex(0xffffff), 0.6);

    this.night = Math.min(1, Math.max(0, 1 - (f.sun - 0.24) / 0.8));
    this.uniforms.uCity.value = this.night;
    // Far towers are a darker cut of the sky behind them, their windows lit at night.
    this.skyUniforms.uColor.value.copy(f.horizon).lerp(f.mid, 0.3).multiplyScalar(0.62 - 0.3 * this.night);
    this.skyUniforms.uLights.value = this.night * 0.9;
    this.skyUniforms.uFog.value.copy(this.air);
    // The far towers stand on the ground, so their feet sink into the haze
    // where the town runs out rather than floating above an empty band.
    this.skyline.position.y = 17 - camera.position.y;
    // How strongly the sun's rays show: only while it is low and in the sky.
    this.glow = f.glow * (up ? 1 : 0);
    this.sunColor = f.sunColor;
    return this.night;
  }
}
