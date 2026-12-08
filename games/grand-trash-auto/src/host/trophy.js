// The podium moment: when a crew's score makes the all-time top 3, a trophy
// builds itself out of the junk crews haul. Mattresses thud in as the base,
// then mini fridges, washers, couches, TVs, tyres, bags and wheelie bins
// swirl in a tornado and lock on, slow then fast. On the slam it plates in
// gold, silver or bronze from the bottom up, shines, and the crew is
// congratulated. Sound is synthesised to match the same timeline.

import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { audioOut } from "../shared/audio.js";

const METALS = {
  1: { base: 0xffc23a, deep: 0xb8860b, glow: "#ffd54f", label: "1st place", rgb: "255,213,79" },
  2: { base: 0xe4e9f0, deep: 0x8a96a3, glow: "#e8eef5", label: "2nd place", rgb: "232,238,245" },
  3: { base: 0xd9853f, deep: 0x8a4a1c, glow: "#ff9a4a", label: "3rd place", rgb: "255,154,74" },
};

// Timeline, in seconds from the blank screen.
const T0 = 0.6;
const BUILD = 6.4;
const DONE = T0 + BUILD + 0.6; // the slam
const LENGTH = DONE + 4.4;

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeOutBack = (x) => 1 + 3.2 * (x - 1) ** 3 + 2.2 * (x - 1) ** 2;

let current = null;

// Plays the trophy over everything. Resolves when it's over (or skipped).
// sub and label replace the line under the title and the plate at the foot
// (a VS win says who won, not an all-time rank).
export function playTrophy({ place, score, sub, label }) {
  closeTrophy();
  const show = new Trophy({ ...(METALS[place] ?? METALS[1]), ...(label && { label }) }, place, score, sub);
  current = show;
  return show.done;
}

// Whether a trophy is on screen (it takes Escape, Enter and Space for itself).
export const trophyOn = () => !!current && !current.closed;

export function closeTrophy() {
  current?.close();
  current = null;
}

class Trophy {
  constructor(M, place, score, sub) {
    this.M = M;
    let seed = 1234567;
    const rnd = (this.rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646);
    this.done = new Promise((r) => (this.resolve = r));

    // ---- DOM ----
    const root = (this.root = document.createElement("div"));
    root.className = "trophy";
    root.innerHTML = `<div class="trophy-rays"></div><div class="trophy-stage"></div><canvas class="trophy-fx"></canvas><div class="trophy-flash"></div>
      <div class="trophy-head"><div class="trophy-title">Congratulations!</div><div class="trophy-sub"></div></div>
      <div class="trophy-place"></div>`;
    document.body.append(root);
    const $ = (s) => root.querySelector(s);
    this.rays = $(".trophy-rays");
    this.fx = $(".trophy-fx");
    this.flash = $(".trophy-flash");
    this.title = $(".trophy-title");
    this.sub = $(".trophy-sub");
    this.place = $(".trophy-place");
    root.style.setProperty("--metal", M.glow);
    root.style.setProperty("--metal-rgb", M.rgb);
    this.sub.textContent = sub ?? `New #${place} all time · ${Number(score).toLocaleString()}`;
    this.place.textContent = M.label;
    root.addEventListener("click", () => this.close());
    this.onKey = (e) => {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
        this.close();
      }
    };
    addEventListener("keydown", this.onKey, { capture: true });

    // ---- renderer ----
    const W = (this.W = innerWidth), H = (this.H = innerHeight);
    const renderer = (this.renderer = new THREE.WebGLRenderer({ antialias: true }));
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setSize(W, H);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    $(".trophy-stage").append(renderer.domElement);
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.env = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    pmrem.dispose();
    scene.environment = this.env;
    scene.environmentIntensity = 0.55;
    this.camera = new THREE.PerspectiveCamera(36, W / H, 0.1, 200);
    const composer = (this.composer = new EffectComposer(renderer));
    composer.addPass(new RenderPass(scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.3, 0.4, 1.7);
    composer.addPass(this.bloom);
    composer.addPass(new OutputPass());
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(4, 6, 5);
    const rim = new THREE.DirectionalLight(M.base, 2.5);
    rim.position.set(-5, 3, -4);
    scene.add(key, rim, new THREE.HemisphereLight(0x99aabb, 0x0a0c10, 0.5));
    const trophy = (this.trophy = new THREE.Group());
    trophy.position.y = -1.25;
    scene.add(trophy);
    this.scene = scene;

    // ---- pieces ----
    this.uniforms = { uSweep: { value: -10 }, uSweepW: { value: 0.24 }, uShine: { value: new THREE.Color(1, 0.97, 0.85) } };
    const { geos, kindIx } = junkGeometries();
    this.geos = geos;
    const base = new THREE.Color(M.base), deep = new THREE.Color(M.deep);
    const pieces = (this.pieces = layout(rnd, kindIx).map((p, i) => ({
      ...p,
      i,
      slot: 0,
      qS: new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 9, rnd() * 9, rnd() * 9)),
      spin: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(),
      metal: base.clone().lerp(deep, rnd() * 0.35).offsetHSL((rnd() - 0.5) * 0.015, 0, (rnd() - 0.5) * 0.05),
      r: rnd(),
      r2: rnd(),
      r3: rnd(),
    })));
    const slots = geos.map(() => 0);
    for (const p of pieces) p.slot = slots[p.type]++;
    this.meshes = geos.map((g, k) => {
      const n = Math.max(1, slots[k]);
      g.setAttribute("aMetal", new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
      g.setAttribute("aTint", new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3));
      const m = new THREE.InstancedMesh(g, plated(this.uniforms), n);
      m.count = slots[k];
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      trophy.add(m);
      return m;
    });
    for (const p of pieces) this.meshes[p.type].geometry.attributes.aTint.array.set([p.metal.r, p.metal.g, p.metal.b], p.slot * 3);

    // Arrival: mattresses first and slow, then the rest bottom-up, faster and faster.
    this.bigs = pieces.filter((p) => p.big);
    const small = pieces.filter((p) => !p.big).sort((a, b) => a.target.y + a.r * 0.35 - (b.target.y + b.r * 0.35));
    this.bigs.forEach((p, k) => {
      p.arrive = T0 + 0.9 + k * 0.55;
      p.fly = 1.2;
    });
    small.forEach((p, k) => {
      const f = (k + 0.5) / small.length;
      p.arrive = T0 + 2.9 + (BUILD - 2.4) * f ** (1 / 2.4);
      p.fly = 1.1 - 0.55 * f;
    });

    // A core that fills the gaps once most of it is built.
    const coreMat = (this.coreMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, metalness: 1, roughness: 0.35, transparent: true, opacity: 0 }));
    const core = new THREE.Mesh(new THREE.LatheGeometry(PROFILE.map(([r, y]) => new THREE.Vector2(Math.max(0, r * 0.82 - 0.05), y)), 48), coreMat);
    for (const side of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.1, 8, 24, Math.PI), coreMat);
      h.position.set(side * 1.62, 2.75, 0);
      h.rotation.z = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      core.add(h);
    }
    trophy.add(core);

    // Shockwave rings on the slam.
    const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(M.glow).multiplyScalar(2.5), transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    this.rings = [0, 0.12].map((dt) => {
      const r = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 96), ringMat.clone());
      r.rotation.x = -Math.PI / 2;
      r.userData.at = DONE + dt;
      scene.add(r);
      return r;
    });

    // Landing sparks.
    const N = pieces.length;
    const sparkGeo = (this.sparkGeo = new THREE.BufferGeometry());
    sparkGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    sparkGeo.setAttribute("aA", new THREE.BufferAttribute(new Float32Array(N), 1));
    for (const p of pieces) sparkGeo.attributes.position.array.set([p.target.x + p.n.x * 0.12, p.target.y + p.n.y * 0.12, p.target.z + p.n.z * 0.12], p.i * 3);
    const sparks = new THREE.Points(
      sparkGeo,
      new THREE.ShaderMaterial({
        uniforms: { uC: { value: new THREE.Color(M.glow).multiplyScalar(2.2) }, uPx: { value: renderer.getPixelRatio() } },
        vertexShader: "attribute float aA; uniform float uPx; varying float vA; void main(){ vA=aA; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize = 70.0*uPx*aA/-mv.z; gl_Position=projectionMatrix*mv; }",
        fragmentShader: "uniform vec3 uC; varying float vA; void main(){ vec2 d=gl_PointCoord-.5; float r=length(d); float s=max(0.,1.-r*2.); float x=max(0.,1.-abs(d.x)*14.)*max(0.,1.-abs(d.y)*2.)+max(0.,1.-abs(d.y)*14.)*max(0.,1.-abs(d.x)*2.); gl_FragColor=vec4(uC*(s*s+x)*vA, 1.); }",
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    sparks.frustumCulled = false;
    trophy.add(sparks);

    // Confetti and twinkles, drawn in 2D over the scene.
    this.fx.width = W;
    this.fx.height = H;
    this.g2 = this.fx.getContext("2d");
    const u = H / 720;
    this.confetti = Array.from({ length: 260 }, () => {
      const fromLeft = rnd() < 0.5;
      return {
        x0: fromLeft ? -20 : W + 20,
        y0: H * (0.55 + rnd() * 0.4),
        vx: (fromLeft ? 1 : -1) * (300 + rnd() * 700) * u,
        vy: -(700 + rnd() * 700) * u,
        g: 540 * u,
        delay: rnd() * 0.5,
        c: [M.glow, "#a0ff28", "#ffffff", M.glow, "#ffd54f", "#4f9be6"][Math.floor(rnd() * 6)],
        w: (8 + rnd() * 10) * u,
        h: (4 + rnd() * 6) * u,
        spin: (rnd() - 0.5) * 18,
        sway: rnd() * 6,
      };
    });
    this.stars = Array.from({ length: 26 }, () => ({ x: (rnd() - 0.5) * 0.5, y: (rnd() - 0.5) * 0.7, t: rnd() * 3, s: (10 + rnd() * 18) * u }));

    // Scratch objects for the frame loop.
    this.m4 = new THREE.Matrix4();
    this.v = new THREE.Vector3();
    this.qv = new THREE.Quaternion();
    this.qa = new THREE.Quaternion();
    this.sv = new THREE.Vector3();
    this.hide = new THREE.Matrix4().makeScale(0, 0, 0);

    this.start();
  }

  // The tornado: where a piece circles before it's pulled in.
  vortex(p, t, out) {
    const born = p.arrive - p.fly - 1.2 - p.r * 0.6;
    const a = p.r3 * 6.283 + t * (2.2 + p.r * 1.4);
    const rad = 2.6 + p.r2 * 1.6 + Math.max(0, born - t) * 4;
    return out.set(Math.cos(a) * rad, p.target.y * 0.85 + 0.2 + Math.sin(t * 1.3 + p.r * 9) * 0.25, Math.sin(a) * rad);
  }

  async start() {
    // Sound is rendered ahead (a fraction of a second), then picture and
    // sound start together.
    const ctx = audioOut();
    let buffer = null;
    if (ctx) buffer = await renderSound(this.pieces, ctx.sampleRate).catch(() => null);
    if (this.closed) return;
    if (ctx && buffer) {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const g = ctx.createGain();
      g.gain.value = 0.9;
      src.connect(g).connect(ctx.destination);
      src.start();
      this.sound = { src, g, ctx };
    }
    this.root.classList.add("on");
    this.t0 = performance.now();
    const frame = () => {
      if (this.closed) return;
      const t = (performance.now() - this.t0) / 1000;
      if (t >= LENGTH) return this.close();
      this.render(t);
      this.raf = requestAnimationFrame(frame);
    };
    frame();
  }

  render(t) {
    const { trophy, camera, M, pieces, meshes, sparkGeo, uniforms } = this;
    trophy.rotation.y = -0.5 + t * 0.12 + smooth(DONE, DONE + 3, t) * 2.27;
    const push = smooth(T0, DONE, t);
    let kick = 0;
    for (const p of this.bigs) if (t > p.arrive) kick += Math.exp(-(t - p.arrive) * 10) * Math.sin((t - p.arrive) * 50) * 0.04;
    if (t > DONE) kick += Math.exp(-(t - DONE) * 9) * Math.sin((t - DONE) * 60) * 0.06;
    camera.position.set(Math.sin(t * 0.07) * 1.2, 1.4 - push * 0.3 + kick, 15 - push * 3.5);
    camera.lookAt(0, 1.3 + kick * 0.5, 0);

    const sparkA = sparkGeo.attributes.aA.array;
    for (const p of pieces) {
      const mesh = meshes[p.type];
      const start = p.arrive - p.fly;
      const born = start - 1.2 - p.r * 0.6;
      if (t < born - 0.8) {
        mesh.setMatrixAt(p.slot, this.hide);
        sparkA[p.i] = 0;
        continue;
      }
      let rot, sc = p.scale;
      const pos = this.v;
      if (t < start) {
        this.vortex(p, t, pos);
        rot = this.qv.copy(p.qS).multiply(this.qa.setFromAxisAngle(p.spin, t * 5));
        sc *= smooth(born - 0.8, born, t);
      } else {
        const s = clamp((t - start) / p.fly);
        const e = s ** 2.6; // magnetic: creeps, then whips in
        this.vortex(p, start, pos).lerp(p.target, e);
        pos.addScaledVector(p.spin, Math.sin(Math.PI * s) * (1 - s) * 2.2);
        rot = this.qv.copy(p.qS).multiply(this.qa.setFromAxisAngle(p.spin, (1 - e) * 14)).slerp(p.qT, e);
        if (s >= 1) {
          const k = t - p.arrive;
          pos.addScaledVector(p.n, -Math.exp(-k * 18) * Math.sin(k * 40) * 0.05);
          sc *= 1 + Math.exp(-k * 14) * 0.35;
        }
      }
      mesh.setMatrixAt(p.slot, this.m4.compose(pos, rot, this.sv.setScalar(sc)));
      // Plating climbs from the base to the rim after the slam.
      mesh.geometry.attributes.aMetal.array[p.slot] = smooth(0, 0.25, (t - DONE) * 1.6 - p.target.y / 3.2);
      const ls = t - p.arrive;
      sparkA[p.i] = ls >= 0 && ls < 0.35 ? (1 - ls / 0.35) * (p.big ? 1.6 : 0.6 + p.r * 0.8) : 0;
    }
    for (const m of meshes) {
      m.instanceMatrix.needsUpdate = true;
      m.geometry.attributes.aMetal.needsUpdate = true;
    }
    sparkGeo.attributes.aA.needsUpdate = true;

    this.coreMat.opacity = smooth(0.6, 0.95, clamp((t - T0) / (BUILD + 0.6)));
    this.coreMat.transparent = this.coreMat.opacity < 1;
    this.coreMat.color.set(t > DONE ? M.deep : 0x2a2a2a);
    const since = t - DONE - 0.35;
    uniforms.uSweep.value = since < 0 ? -10 : -2.5 + ((since % 2.6) / 1.1) * 8;
    for (const r of this.rings) {
      const a = t - r.userData.at;
      r.visible = a >= 0 && a < 0.9;
      if (!r.visible) continue;
      r.position.set(0, trophy.position.y + 0.05, 0);
      r.scale.setScalar(0.5 + a * 9);
      r.material.opacity = (1 - a / 0.9) ** 2;
    }
    this.bloom.strength = 0.3 + (t > DONE ? Math.exp(-(t - DONE) * 3) * 0.8 : 0);
    this.composer.render();

    // DOM and 2D.
    this.flash.style.opacity = t > DONE ? 0.45 * Math.exp(-(t - DONE) * 9) : 0;
    this.rays.style.opacity = smooth(DONE, DONE + 0.6, t) * 0.9;
    this.rays.style.transform = `rotate(${t * 8}deg) scale(1.6)`;
    const tt = t - DONE - 0.25;
    this.title.style.opacity = clamp(tt * 5);
    this.title.style.transform = `skewX(-8deg) scale(${0.3 + 0.7 * (tt > 0 ? easeOutBack(clamp(tt / 0.45)) : 0)})`;
    this.sub.style.opacity = clamp((tt - 0.45) * 4);
    this.sub.style.transform = `translateY(${(1 - smooth(0.45, 0.8, tt)) * 20}px)`;
    this.place.style.opacity = clamp((tt - 0.7) * 4);
    this.place.style.transform = `skewX(-8deg) scale(${tt > 0.7 ? easeOutBack(clamp((tt - 0.7) / 0.4)) : 0.5})`;
    // Fade out at the very end.
    this.root.style.opacity = 1 - smooth(LENGTH - 0.6, LENGTH, t);

    const { g2, W, H } = this;
    g2.clearRect(0, 0, W, H);
    const ct = t - DONE;
    if (ct <= 0) return;
    for (const c of this.confetti) {
      const a = ct - c.delay;
      if (a < 0) continue;
      const y = c.y0 + c.vy * a + 0.5 * c.g * a * a;
      if (y > H + 40) continue;
      const x = c.x0 + c.vx * a * Math.exp(-a * 0.6) + Math.sin(a * 3 + c.sway) * 18;
      g2.save();
      g2.translate(x, y);
      g2.rotate(a * c.spin);
      g2.scale(1, Math.cos(a * c.spin * 0.7));
      g2.fillStyle = c.c;
      g2.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      g2.restore();
    }
    for (const s of this.stars) {
      const k = Math.sin((((ct + s.t) % 1.6) / 1.6) * Math.PI) ** 3;
      if (k < 0.02) continue;
      const x = W / 2 + s.x * W * 0.6, y = H * 0.55 + s.y * H * 0.8, r = s.s * k;
      const gr = g2.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, "rgba(255,255,255,1)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g2.fillStyle = gr;
      g2.fillRect(x - r, y - 1.2, r * 2, 2.4);
      g2.fillRect(x - 1.2, y - r, 2.4, r * 2);
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    cancelAnimationFrame(this.raf);
    removeEventListener("keydown", this.onKey, { capture: true });
    if (this.sound) {
      const { src, g, ctx } = this.sound;
      g.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
      src.stop(ctx.currentTime + 0.8);
    }
    this.root.style.transition = "opacity 0.4s";
    this.root.style.opacity = 0;
    setTimeout(() => {
      this.root.remove();
      this.scene.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose?.();
      });
      this.env.dispose();
      this.composer.dispose?.();
      this.renderer.dispose();
      this.renderer.forceContextLoss();
    }, 450);
    if (current === this) current = null;
    this.resolve();
  }
}

// ---------- the trophy's shape ----------
// Radius and height of the stem and cup, for the core that fills the gaps.
const PROFILE = [
  [0, 0.6], [0.55, 0.6], [0.4, 0.72], [0.2, 0.9], [0.15, 1.2], [0.28, 1.3], [0.15, 1.4], [0.15, 1.6],
  [0.45, 1.68], [0.95, 1.85], [1.3, 2.15], [1.48, 2.6], [1.56, 3.15], [1.66, 3.3], [1.5, 3.32],
];

// Every piece's resting pose: kind, centre, outward direction, size.
function layout(rnd, kindIx) {
  const UP = new THREE.Vector3(0, 1, 0);
  const out = [];
  const jit = (a) => new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * a, (rnd() - 0.5) * a, (rnd() - 0.5) * a));
  const put = (kind, pos, dir, size, { big = false, tilt = 0, spinY = 0, j = 0.22, flat = false } = {}) => {
    const z = dir.clone().setY(0).normalize();
    if (z.lengthSq() < 0.01) z.set(0, 0, 1);
    const y = UP.clone().applyAxisAngle(new THREE.Vector3().crossVectors(UP, z).normalize(), -tilt);
    const x = new THREE.Vector3().crossVectors(y, z).normalize();
    const qT = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)));
    if (spinY) qT.multiply(new THREE.Quaternion().setFromAxisAngle(UP, spinY));
    if (flat) qT.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
    qT.multiply(jit(j));
    out.push({ type: kindIx[kind], scale: size, target: pos.clone(), n: dir.clone().normalize(), qT, big });
  };
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // Base: two mattresses lengthwise, one across, a box spring on top.
  put("mattress", V(0, 0.15, -0.55), V(0, 0, 1), 1.9, { big: true, j: 0.04 });
  put("mattress", V(0, 0.15, 0.55), V(0, 0, 1), 1.9, { big: true, j: 0.04 });
  put("mattress", V(0, 0.42, 0), V(1, 0, 0.001), 1.75, { big: true, j: 0.06 });
  put("boxspring", V(0, 0.66, 0), V(0.3, 0, 1), 1.35, { big: true, j: 0.05 });
  // Stem: a stack of tyres, an oil drum, a collar of paint cans.
  [0.86, 1.0, 1.14].forEach((y, k) => put("tire", V(0, y, 0), V(Math.sin(k), 0, Math.cos(k)), 0.62, { flat: true, j: 0.12 }));
  put("drum", V(0, 1.43, 0), V(0, 0, 1), 0.52, { j: 0.05 });
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    put("paint", V(Math.cos(a) * 0.34, 1.68, Math.sin(a) * 0.34), V(Math.cos(a), 0, Math.sin(a)), 0.3, { j: 0.2 });
  }
  // The cup: rings of junk, each facing out, tipped to the cup's slope.
  const rings = [
    { y: 1.85, r: 0.58, size: 0.46, tilt: 0.9, kinds: ["bag", "bluebag", "box", "paint"] },
    { y: 2.15, r: 1.02, size: 0.56, tilt: 0.6, kinds: ["micro", "box", "washer", "bag", "chair"] },
    { y: 2.5, r: 1.33, size: 0.6, tilt: 0.3, kinds: ["fridge", "washer", "tv", "couch", "micro", "box", "bluebag", "chair"] },
    { y: 2.88, r: 1.5, size: 0.6, tilt: 0.12, kinds: ["tv", "couch", "fridge", "washer", "box", "micro", "drum"] },
    { y: 3.25, r: 1.58, size: 0.56, tilt: 0, kinds: ["tv", "washer", "box", "micro", "fridge", "bag"] },
  ];
  for (const ring of rings) {
    const n = Math.round((Math.PI * 2 * ring.r) / (ring.size * 0.82));
    const off = rnd() * 6;
    for (let k = 0; k < n; k++) {
      const a = off + (k / n) * Math.PI * 2;
      const dir = V(Math.cos(a), 0, Math.sin(a));
      put(pick(ring.kinds), dir.clone().multiplyScalar(ring.r).setY(ring.y), dir, ring.size * (0.9 + rnd() * 0.2), { tilt: ring.tilt, spinY: (rnd() - 0.5) * 0.5 });
    }
  }
  // Rim: a crown of green wheelie bins.
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2 + 0.1;
    const dir = V(Math.cos(a), 0, Math.sin(a));
    put("bin", dir.clone().multiplyScalar(1.62).setY(3.62), dir, 0.6, { j: 0.12, tilt: -0.08 });
  }
  // Heaped full of bags.
  for (let k = 0; k < 16; k++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 1.05;
    put(rnd() < 0.7 ? "bag" : pick(["bluebag", "box"]), V(Math.cos(a) * r, 3.62 + (1 - r) * 0.3 + rnd() * 0.1, Math.sin(a) * r), V(Math.cos(a), 0, Math.sin(a)), 0.55, { j: 0.8 });
  }
  // Handles: arcs of tyres and cans.
  for (const side of [-1, 1]) {
    for (let k = 0; k < 11; k++) {
      const a = -Math.PI / 2 + ((k + 0.5) / 11) * Math.PI;
      const dir = V(Math.cos(a) * side, Math.sin(a), 0);
      put(k % 2 ? "paint" : "tire", V(side * 1.62, 2.75, 0).addScaledVector(dir, 0.62), V(side, 0, 0.0001), 0.3, { j: 0.25, flat: k % 2 === 0, spinY: Math.PI / 2 });
    }
  }
  return out;
}

// ---------- the junk ----------
// Each kind is one merged geometry with vertex colours, front +z, up +y,
// scaled so its longest side is 1.
function junkGeometries() {
  const rb = (w, h, d, r = 0.12) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01));
  const cyl = (r, h, s = 20) => new THREE.CylinderGeometry(r, r, h, s);
  const tor = (r, t, s = 24) => new THREE.TorusGeometry(r, t, 10, s);
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const WHITE = "#eceae4", DARK = "#1b1c1f", STEEL = "#9a9da1", GLASS = "#0d1622", R90 = Math.PI / 2;
  const bag = (c) => [[new THREE.DodecahedronGeometry(1.2, 1), c], [new THREE.ConeGeometry(0.35, 0.6, 8), c, [0, 1.35, 0]], [tor(0.18, 0.06, 10), c, [0, 1.7, 0]]];
  const KIND = {
    mattress: [[rb(3.6, 0.5, 2.0, 0.2), "#e9e3d6"], ...[-1.2, 0, 1.2].map((x) => [box(0.05, 0.52, 1.9), "#b9b1a0", [x, 0, 0]]), [rb(3.62, 0.08, 2.02, 0.03), "#7fa6d6", [0, 0.22, 0]], [rb(3.62, 0.08, 2.02, 0.03), "#7fa6d6", [0, -0.22, 0]]],
    boxspring: [[rb(3.6, 0.45, 2.0, 0.06), "#3f4a5c"], [box(3.64, 0.2, 2.04), "#8a6b47", [0, -0.2, 0]]],
    bin: [
      [rb(2.6, 3.4, 2.8, 0.3), "#3c8a37"],
      ...[-1.0, 0, 1.0].map((y) => [rb(2.72, 0.2, 2.92, 0.08), "#2a6428", [0, y, 0]]),
      [rb(2.86, 0.36, 3.1, 0.14), "#2a6428", [0, 1.85, 0]],
      [cyl(0.14, 2.6, 10), DARK, [0, 1.75, -1.6], [0, 0, R90]],
      ...[-1.1, 1.1].map((x) => [cyl(0.55, 0.36, 18), DARK, [x, -1.45, -1.3], [0, 0, R90]]),
      [box(1.4, 0.6, 0.04), "#f4f1e8", [0, 0.5, 1.42]],
    ],
    bag: bag("#0d0e10"),
    bluebag: bag("#2f66b3"),
    box: [[rb(2.0, 1.5, 1.6, 0.04), "#c49a6c"], [box(2.02, 0.04, 0.34), "#e2cf9c", [0, 0.76, 0]], [box(0.34, 1.52, 0.02), "#e2cf9c", [0, 0, 0.81]], [box(0.9, 0.04, 1.6), "#b48a5c", [-0.55, 0.85, 0], [0, 0, 0.5]]],
    fridge: [[rb(1.5, 3.3, 1.4), WHITE], [box(1.52, 0.05, 1.42), DARK, [0, 0.55, 0]], [box(0.1, 0.7, 0.1), STEEL, [0.55, 1.0, 0.75]], [box(0.1, 0.9, 0.1), STEEL, [0.55, -0.2, 0.75]]],
    washer: [[rb(1.7, 1.9, 1.6), WHITE], [tor(0.55, 0.1), STEEL, [0, -0.1, 0.82]], [new THREE.CircleGeometry(0.5, 24), GLASS, [0, -0.1, 0.83]], [box(1.5, 0.25, 0.06), DARK, [0, 0.75, 0.82]]],
    micro: [[rb(1.7, 1.0, 1.2), WHITE], [box(1.1, 0.75, 0.05), GLASS, [-0.2, 0, 0.61]], [box(0.3, 0.75, 0.05), DARK, [0.6, 0, 0.61]]],
    tv: [[rb(2.2, 1.35, 0.14, 0.05), DARK], [box(2.0, 1.15, 0.02), "#3a7bd5", [0, 0, 0.08]], [box(0.15, 0.5, 0.1), DARK, [0, -0.9, -0.05]], [rb(0.9, 0.06, 0.5, 0.02), DARK, [0, -1.15, 0]]],
    couch: [[rb(3.4, 0.7, 1.4, 0.25), "#7a4b3a", [0, -0.35, 0]], [rb(3.4, 1.3, 0.5, 0.22), "#7a4b3a", [0, 0.25, -0.55]], ...[-1.6, 1.6].map((x) => [rb(0.5, 1.0, 1.4, 0.2), "#7a4b3a", [x, -0.05, 0]]), ...[-0.7, 0.7].map((x) => [rb(1.4, 0.3, 1.0, 0.14), "#94614d", [x, 0.1, 0.1]])],
    chair: [[rb(1.8, 0.7, 1.5, 0.25), "#4f6b52", [0, -0.4, 0]], [rb(1.8, 1.5, 0.5, 0.22), "#4f6b52", [0, 0.3, -0.6]], ...[-0.85, 0.85].map((x) => [rb(0.45, 1.0, 1.5, 0.2), "#4f6b52", [x, -0.1, 0]])],
    tire: [[tor(0.8, 0.34), "#121213"], [cyl(0.5, 0.3, 16), STEEL, [0, 0, 0], [R90, 0, 0]], [cyl(0.2, 0.34, 10), "#5d6166", [0, 0, 0], [R90, 0, 0]]],
    drum: [[cyl(0.75, 2.3, 24), "#2f5fa8"], ...[-0.75, 0, 0.75].map((y) => [tor(0.76, 0.05), STEEL, [0, y, 0], [R90, 0, 0]]), [cyl(0.15, 0.1, 10), DARK, [0.35, 1.18, 0]]],
    paint: [[cyl(0.48, 0.95, 20), STEEL], [cyl(0.44, 0.06, 20), "#d9483b", [0, 0.49, 0]], [box(0.55, 0.5, 0.02), "#d9483b", [0, 0, 0.48]], [tor(0.42, 0.02, 16), DARK, [0, 0.65, 0]]],
  };
  const names = Object.keys(KIND);
  const geos = names.map((k) => {
    const parts = KIND[k].map(([g, color, pos = [0, 0, 0], rot = [0, 0, 0]]) => {
      const x = g.index ? g.toNonIndexed() : g.clone();
      g.dispose();
      for (const a of Object.keys(x.attributes)) if (a !== "position" && a !== "normal") x.deleteAttribute(a);
      x.rotateX(rot[0]);
      x.rotateY(rot[1]);
      x.rotateZ(rot[2]);
      x.translate(...pos);
      const c = new THREE.Color(color), n = x.attributes.position.count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
      x.setAttribute("color", new THREE.BufferAttribute(arr, 3));
      return x;
    });
    const g = mergeGeometries(parts);
    for (const p of parts) p.dispose();
    g.computeBoundingBox();
    const c = g.boundingBox.getCenter(new THREE.Vector3()), sz = g.boundingBox.getSize(new THREE.Vector3());
    g.translate(-c.x, -c.y, -c.z);
    const s = 1 / Math.max(sz.x, sz.y, sz.z);
    g.scale(s, s, s);
    return g;
  });
  return { geos, kindIx: Object.fromEntries(names.map((k, i) => [k, i])) };
}

// Standard material with a per-instance plating amount and metal tint, and a
// shine band that sweeps across in world space. Plating keeps each part's
// light and dark, so a TV still reads as a TV in gold.
function plated(uniforms) {
  const m = new THREE.MeshStandardMaterial({ metalness: 1, roughness: 0.3, vertexColors: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aMetal;\nattribute vec3 aTint;\nvarying float vMetal;\nvarying vec3 vTint;\nvarying vec3 vWP;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvMetal = aMetal;\nvTint = aTint;\nvWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vMetal;\nvarying vec3 vTint;\nvarying vec3 vWP;\nuniform float uSweep;\nuniform float uSweepW;\nuniform vec3 uShine;\nfloat gLum;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ngLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));\ndiffuseColor.rgb = mix(diffuseColor.rgb, vTint * (0.28 + 0.95 * sqrt(gLum)), vMetal);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = mix(0.05, 1.0, vMetal);")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(0.75, mix(0.42, 0.16, sqrt(gLum)), vMetal);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\nfloat d = (vWP.x * 0.55 + vWP.y) - uSweep;\ntotalEmissiveRadiance += uShine * vMetal * 0.7 * exp(-d * d / (uSweepW * uSweepW));");
  };
  return m;
}

// ---------- sound ----------
// Heavy machinery in a big room: struck steel (noise through high-Q
// resonators), sub thumps, a servo growl that ratchets up through the build,
// a slam, a plating sweep and a low brass hit for the congratulations.
// Rendered offline from the same arrival times, so every clank is on a landing.
async function renderSound(pieces, SR) {
  const ac = new OfflineAudioContext(2, Math.ceil(LENGTH * SR), SR);
  let seed = 4242;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const lim = ac.createDynamicsCompressor();
  lim.threshold.value = -3;
  lim.knee.value = 0;
  lim.ratio.value = 20;
  lim.attack.value = 0.001;
  lim.release.value = 0.12;
  lim.connect(ac.destination);
  const glue = ac.createDynamicsCompressor();
  glue.threshold.value = -18;
  glue.ratio.value = 3;
  glue.attack.value = 0.01;
  glue.release.value = 0.25;
  glue.connect(lim);
  const dry = ac.createGain();
  dry.gain.value = 0.8;
  dry.connect(glue);
  // A hangar: decaying stereo noise that darkens as it fades.
  const irLen = Math.floor(SR * 3.2), ir = ac.createBuffer(2, irLen, SR);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < irLen; i++) {
      const t = i / SR;
      lp += (rand() * 2 - 1 - lp) * (0.12 + 0.85 * Math.exp(-t * 1.5));
      d[i] = lp * Math.exp(-t * 1.9) * Math.min(1, i / (SR * 0.012));
    }
  }
  const verb = ac.createConvolver();
  verb.buffer = ir;
  const wet = ac.createGain();
  wet.gain.value = 0.55;
  verb.connect(wet).connect(glue);
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) curve[i] = Math.tanh((i / 511.5 - 1) * 2.2) / Math.tanh(2.2);
  const bus = (x = 0, send = 0.35) => {
    const p = ac.createStereoPanner();
    p.pan.value = clamp(x, -0.7, 0.7);
    p.connect(dry);
    const s = ac.createGain();
    s.gain.value = send;
    p.connect(s).connect(verb);
    return p;
  };
  const noise = ac.createBuffer(1, SR * 2, SR);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = rand() * 2 - 1;
  const env = (g, at, peak, a, d) => {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + a);
    g.gain.exponentialRampToValueAtTime(0.0001, at + a + d);
  };
  const burst = (at, dur, dest, peak = 1) => {
    const s = ac.createBufferSource();
    s.buffer = noise;
    const g = ac.createGain();
    env(g, at, peak, 0.0015, dur);
    s.connect(g).connect(dest);
    s.start(at, rand() * 1.5);
    s.stop(at + dur + 0.05);
  };
  const osc = (at, type, f0, f1, peak, a, d, dest, glide = a + d) => {
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, at + glide);
    const g = ac.createGain();
    env(g, at, peak, a, d);
    o.connect(g).connect(dest);
    o.start(at);
    o.stop(at + a + d + 0.05);
  };
  const shaper = (dest, drive = 1) => {
    const pre = ac.createGain();
    pre.gain.value = drive;
    const w = ac.createWaveShaper();
    w.curve = curve;
    w.oversample = "2x";
    pre.connect(w).connect(dest);
    return pre;
  };
  const noiseLoop = (at, end, dest) => {
    const s = ac.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    s.connect(dest);
    s.start(at);
    s.stop(end);
  };
  // Struck steel: a click through inharmonic resonators, plus the low mode.
  const MODES = [1, 2.31, 3.92, 5.47, 7.81, 10.3];
  const strike = (at, f, ring, peak, dest) => {
    const exc = ac.createGain();
    burst(at, 0.006, exc, 1);
    MODES.forEach((m, k) => {
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = f * m * (1 + (rand() - 0.5) * 0.02);
      bp.Q.value = ring * (60 - k * 7);
      const g = ac.createGain();
      g.gain.value = peak * (k === 0 ? 9 : 6 / (k + 1));
      exc.connect(bp).connect(g).connect(dest);
    });
    osc(at, "sine", f, f * 0.985, peak * 0.35, 0.002, 0.25 * ring, dest);
  };
  const clank = (at, x, f, weight) => {
    const d = bus(x, 0.4);
    const sat = shaper(d, 1.4);
    osc(at, "sine", 95 + weight * 40, 38, 0.55 * weight, 0.002, 0.16 + weight * 0.12, d);
    strike(at, f, 0.7 + weight * 0.5, 0.11 * weight, sat);
    const crunch = ac.createBiquadFilter();
    crunch.type = "bandpass";
    crunch.frequency.value = 1400 + rand() * 900;
    crunch.Q.value = 1.2;
    crunch.connect(sat);
    burst(at, 0.035, crunch, 0.6 * weight);
  };

  // A clank per landing; a flurry becomes a rattle.
  const buckets = new Map();
  for (const p of pieces) {
    if (p.big) continue;
    const b = Math.round(p.arrive / 0.03);
    const e = buckets.get(b) ?? { n: 0, x: 0 };
    e.n++;
    e.x += p.target.x;
    buckets.set(b, e);
  }
  for (const [b, e] of buckets) clank(b * 0.03, (e.x / e.n) * 0.3, 140 + rand() * 170, 0.45 * Math.min(1, 0.5 + 0.18 * e.n));
  // Mattresses: a magnetic pull-in, then a dull heavy slam.
  for (const p of pieces.filter((p) => p.big)) {
    const d = bus(p.target.x * 0.3, 0.5);
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(200, p.arrive - 0.9);
    lp.frequency.exponentialRampToValueAtTime(1400, p.arrive);
    lp.Q.value = 5;
    lp.connect(shaper(d, 2));
    osc(p.arrive - 0.9, "sawtooth", 38, 72, 0.12, 0.85, 0.08, lp, 0.9);
    osc(p.arrive - 0.9, "sawtooth", 38.3, 72.6, 0.12, 0.85, 0.08, lp, 0.9);
    osc(p.arrive, "sine", 70, 30, 0.6, 0.003, 0.5, d);
    const thud = ac.createBiquadFilter();
    thud.type = "lowpass";
    thud.frequency.value = 420;
    thud.connect(d);
    burst(p.arrive, 0.22, thud, 0.7);
    strike(p.arrive, 72, 0.9, 0.06, shaper(d, 1));
  }
  // Servo growl under the build, chopped by a gear-tooth LFO that speeds up.
  {
    const t0 = Math.min(...pieces.map((p) => p.arrive)) - 0.9, t1 = DONE;
    const d = bus(0, 0.3);
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 9;
    lp.frequency.setValueAtTime(180, t0);
    lp.frequency.exponentialRampToValueAtTime(1800, t1);
    const chop = ac.createGain();
    chop.gain.value = 0.55;
    const lfo = ac.createOscillator();
    lfo.type = "square";
    lfo.frequency.setValueAtTime(6, t0);
    lfo.frequency.exponentialRampToValueAtTime(34, t1);
    const lfoG = ac.createGain();
    lfoG.gain.value = 0.45;
    lfo.connect(lfoG).connect(chop.gain);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.035, t0 + 1.5);
    g.gain.exponentialRampToValueAtTime(0.1, t1 - 0.05);
    g.gain.linearRampToValueAtTime(0, t1 + 0.03);
    lp.connect(chop).connect(g).connect(shaper(d, 2.5));
    for (const [f, det] of [[46, 0], [46, 11], [92, -6]]) {
      const o = ac.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(f, t0);
      o.frequency.exponentialRampToValueAtTime(f * 2.4, t1);
      o.detune.value = det;
      o.connect(lp);
      o.start(t0);
      o.stop(t1 + 0.1);
    }
    lfo.start(t0);
    lfo.stop(t1 + 0.1);
    // A riser into the slam.
    const bp = ac.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 3;
    bp.frequency.setValueAtTime(300, t1 - 2.5);
    bp.frequency.exponentialRampToValueAtTime(3500, t1);
    const rg = ac.createGain();
    rg.gain.setValueAtTime(0.0001, t1 - 2.5);
    rg.gain.exponentialRampToValueAtTime(0.2, t1 - 0.02);
    rg.gain.linearRampToValueAtTime(0, t1);
    bp.connect(rg).connect(d);
    noiseLoop(t1 - 2.5, t1 + 0.05, bp);
  }
  // The slam: sub drop, a huge struck beam, a blast of air, a second lock clank.
  {
    const d = bus(0, 0.6);
    osc(DONE, "sine", 62, 24, 1.3, 0.003, 1.8, d);
    osc(DONE, "triangle", 124, 40, 0.4, 0.003, 0.5, shaper(d, 2));
    strike(DONE, 58, 2.2, 0.3, shaper(d, 1.6));
    strike(DONE + 0.004, 131, 1.8, 0.16, d);
    const air = ac.createBiquadFilter();
    air.type = "lowpass";
    air.frequency.setValueAtTime(5000, DONE);
    air.frequency.exponentialRampToValueAtTime(300, DONE + 1.2);
    air.connect(d);
    burst(DONE, 1.1, air, 0.9);
    clank(DONE + 0.16, 0.2, 96, 1);
  }
  // Plating: a resonant sweep climbing with the metal.
  {
    const d = bus(0, 0.6);
    const t0 = DONE + 0.05, t1 = DONE + 1.0;
    for (const mul of [1, 1.5]) {
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = 28;
      bp.frequency.setValueAtTime(180 * mul, t0);
      bp.frequency.exponentialRampToValueAtTime(2600 * mul, t1);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(2.2, t0 + 0.5);
      g.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.4);
      bp.connect(g).connect(shaper(d, 1.3));
      noiseLoop(t0, t1 + 0.5, bp);
    }
  }
  // The brass hit as the title lands.
  {
    const at = DONE + 0.25, d = bus(0, 0.55);
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 2;
    lp.frequency.setValueAtTime(220, at);
    lp.frequency.exponentialRampToValueAtTime(1500, at + 0.12);
    lp.frequency.exponentialRampToValueAtTime(380, at + 2.8);
    const g = ac.createGain();
    env(g, at, 0.5, 0.05, 3.0);
    lp.connect(g).connect(shaper(d, 3));
    for (const [f, det] of [[55, 0], [55, 9], [82.4, -5], [110, 4], [110, -8], [164.8, 3]]) {
      const o = ac.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(lp);
      o.start(at);
      o.stop(at + 3.2);
    }
    osc(at, "sine", 55, 55, 0.6, 0.05, 2.8, d);
  }
  // Each later shine: a soft metal shhing.
  for (let t = DONE + 0.35 + 2.6; t < LENGTH - 0.5; t += 2.6) {
    const d = bus(0, 0.6);
    const bp = ac.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 14;
    bp.frequency.setValueAtTime(900, t);
    bp.frequency.exponentialRampToValueAtTime(3200, t + 0.9);
    const g = ac.createGain();
    env(g, t, 0.5, 0.35, 0.8);
    bp.connect(g).connect(d);
    noiseLoop(t, t + 1.3, bp);
  }
  const buf = await ac.startRendering();
  // Normalise to about -1 dBFS.
  let pk = 0;
  for (let ch = 0; ch < 2; ch++) for (const s of buf.getChannelData(ch)) pk = Math.max(pk, Math.abs(s));
  const k = 0.89 / (pk || 1);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < d.length; i++) d[i] *= k;
  }
  return buf;
}
