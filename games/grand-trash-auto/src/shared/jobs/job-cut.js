// A service mini-game as a little 3D scene (see JOBS in content.js). The
// loader's phone plays it: touches go to the game, and what it clears and
// where the finger is go back to the host. The big screen shows the same
// scene as a pop-out, following what the phone reports through the game
// state. Both build it from the job's seed, so they match.
//
// A game is a class with build(cut, seed) (may load models), update(dt, view),
// frame(camera, aspect) to fit the screen and, to be played,
// touch(p, px, down): p the touch ({ x, y } in -1..1 across the canvas, and
// px/py on the page), px how far it moved in pixels, down false as the
// finger lifts (p is then where it lifted). It calls cut.clear(i) when its
// player clears thing i, cut.aim(point, turn) with where they are working
// (a point on the floor; turn optional, radians) and cut.miss() for a wrong
// move. view: { t, got, aim, end, miss } (aim [x, z] or [x, z, turn]).
// onMiss() (optional) is called on both screens when a miss lands.
//
// Every game is listed in JOBS (content.js) under its kinds, with game: the
// key below. Each one lives in its own file here.

import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { JOBS } from "../../game/content.js";
import { TrashOut } from "./trash-out.js";
import { Staging } from "./staging.js";
import { ChuteRoom } from "./chute-room.js";
import { Wash } from "./wash.js";
import { Odor } from "./odor.js";
import { Sorting } from "./sorting.js";
import { BlueBag } from "./blue-bag.js";
import { Organics } from "./organics.js";
import { Enclosure } from "./enclosure.js";

const GAMES = { trashout: TrashOut, staging: Staging, chuteroom: ChuteRoom, wash: Wash, odor: Odor, sorting: Sorting, bluebag: BlueBag, organics: Organics, enclosure: Enclosure };

export class JobCut {
  // play: this screen plays it (the phone). send(m): how its moves get to
  // the host, as the loader's { a: "job", got, aim } input.
  constructor(el, { play = false, send = null } = {}) {
    this.el = el;
    this.play = play;
    this.send = send;
    this.canvas = el.querySelector("canvas");
    this.label = el.querySelector("b");
    this.bar = el.querySelector("i");
    // Borders round what still has to be dealt with, drawn over the scene.
    this.marks = document.createElement("canvas");
    this.marks.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
    this.canvas.after(this.marks);
    this.mctx = this.marks.getContext("2d");
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 80);
    this.env = null;
    this.kind = null;
    this.game = null;
    this.got = 0;
    this.sent = { got: 0, aim: undefined, at: 0 };
    if (play) this.listen();
  }

  get busy() {
    return !!this.game;
  }

  // A fresh scene for each job, lit by a soft room. cargo: what is in the
  // trailer, for a game that shows the truck (see shared/cargo.js).
  start(kind, seed, cargo = null) {
    this.stop();
    this.cargo = cargo;
    this.kind = kind;
    this.spec = JOBS[kind];
    this.scene = new THREE.Scene();
    if (!this.env) {
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      pm.dispose();
    }
    this.scene.environment = this.env;
    this.scene.environmentIntensity = 0.55;
    this.got = 0;
    this.sent = { got: 0, aim: undefined, at: 0 };
    this.missSeen = 0;
    this.timeUp = false;
    this.finger = null;
    this.game = new GAMES[this.spec.game]();
    this.game.build(this, seed);
    this.el.classList.add("show");
    this.resize();
  }

  stop() {
    if (!this.game) return;
    this.game.stop?.();
    this.game = null;
    this.mctx.clearRect(0, 0, this.marks.width, this.marks.height);
    this.el.classList.remove("show");
    this.scene?.traverse((o) => {
      // The big screen's trailer load shares its meshes with the street.
      if (o.isMesh && !o.userData.keep) {
        o.geometry?.dispose();
        for (const m of [o.material].flat()) m?.dispose();
      }
    });
    this.scene = null;
  }

  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.game?.frame?.(this.camera, w / h);
  }

  // view: the job as the game state has it ({ t, got, aim, end }).
  tick(dt, view) {
    if (!this.game) return;
    if (this.canvas.clientWidth && Math.abs(this.camera.aspect - this.canvas.clientWidth / this.canvas.clientHeight) > 0.01) this.resize();
    // What this phone has cleared counts at once; the host's word adds the rest.
    this.got |= view.got;
    if ((view.miss ?? 0) > this.missSeen) {
      this.missSeen = view.miss;
      this.game.onMiss?.();
    }
    // Time's up is a hard stop: the finger is let go and nothing more counts,
    // even before the host's word that the job is over gets here.
    const timeLeft = Math.max(0, 1 - view.t / this.spec.run);
    if (!timeLeft && !this.timeUp) {
      this.timeUp = true;
      if (this.finger) this.game.touch?.(this.finger, 0, false);
      this.finger = null;
    }
    this.game.update(dt, { ...view, got: this.got, end: this.timeUp ? (view.end ?? view.t) : view.end });
    const left = this.spec.n - popcount(this.got);
    this.label.textContent = view.end !== null || !left ? `${this.spec.title} · all clear!` : this.timeUp ? `${this.spec.title} · time's up!` : `${this.spec.title} · ${left} left`;
    if (this.bar) {
      this.bar.style.transform = `scaleX(${timeLeft})`;
      // Green, then yellow, orange and red as time runs out.
      this.bar.style.background = timeLeft > 0.5 ? "#7ed321" : timeLeft > 0.3 ? "#ffd400" : timeLeft > 0.15 ? "#ff8a00" : "#ff2d2d";
    }
    this.flush();
    this.renderer.render(this.scene, this.camera);
    // The borders are a hint: they start to show once half the time is
    // gone and fade in on a steep curve (cubed), faint for a while and then
    // quickly, to full just as time runs out.
    const half = this.spec.run / 2;
    const k = Math.max(0, Math.min(1, (view.t - half) / half));
    this.drawMarks(view.end === null && !this.timeUp && k > 0 ? (this.game.targets?.() ?? []) : [], view.t, k ** 3);
  }

  // Corner brackets round each thing still to clear (objects, or world
  // boxes, from the game), pulsing so the eye goes to them.
  drawMarks(boxes, t, alpha = 1) {
    const c = this.marks;
    const w = Math.round(c.clientWidth * devicePixelRatio);
    const h = Math.round(c.clientHeight * devicePixelRatio);
    if (c.width !== w || c.height !== h) (c.width = w), (c.height = h);
    const g = this.mctx;
    g.clearRect(0, 0, w, h);
    if (!boxes.length || !w) return;
    const u = devicePixelRatio;
    const p = new THREE.Vector3();
    g.lineCap = "round";
    g.lineJoin = "round";
    // A gentle pulse that settles as they reach full strength.
    const pulse = alpha * (1 - 0.25 * (1 - alpha) * (0.5 + 0.5 * Math.sin(t * 5)));
    for (const b of boxes) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, behind = false;
      // The corners of a box, in the world or in an object's own frame.
      const corners = (box, m) => {
        if (box.isEmpty()) return;
        for (let i = 0; i < 8; i++) {
          p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
          if (m) p.applyMatrix4(m);
          p.project(this.camera);
          if (p.z > 1) behind = true;
          const sx = ((p.x + 1) / 2) * w;
          const sy = ((1 - p.y) / 2) * h;
          x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
        }
      };
      // An object: each visible mesh's own box, turned with it, so a thing
      // standing at an angle gets a snug border rather than its world box.
      if (b.isObject3D) {
        b.updateMatrixWorld(true);
        b.traverseVisible((o) => {
          if (!o.isMesh || !o.geometry) return;
          o.geometry.boundingBox ?? o.geometry.computeBoundingBox();
          corners(o.geometry.boundingBox, o.matrixWorld);
        });
      } else corners(b);
      if (behind || x0 === Infinity) continue;
      const pad = 5 * u;
      x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
      const len = Math.max(6 * u, Math.min(16 * u, (x1 - x0) * 0.3, (y1 - y0) * 0.3));
      const path = () => {
        g.beginPath();
        for (const [x, y, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) {
          g.moveTo(x + dx * len, y);
          g.lineTo(x, y);
          g.lineTo(x, y + dy * len);
        }
      };
      path();
      g.strokeStyle = `rgba(0,0,0,${0.55 * alpha})`;
      g.lineWidth = 5 * u;
      g.stroke();
      path();
      g.strokeStyle = `rgba(215,255,58,${pulse})`;
      g.lineWidth = 2.5 * u;
      g.stroke();
    }
  }

  // ---- playing it ----
  clear(i) {
    if (this.timeUp) return;
    this.got |= 1 << i;
    this.flush(true);
  }

  aim(point, turn = null) {
    this.aimAt = point ? (turn === null ? [point.x, point.z] : [point.x, point.z, turn]) : null;
  }

  miss() {
    if (this.play && this.send && !this.timeUp) this.send({ a: "job", miss: 1, got: this.got });
  }

  // Moves go to the host when something is cleared at once, and the aim a
  // few times a second.
  flush(now = false) {
    if (!this.play || !this.send || this.timeUp) return;
    const t = performance.now();
    const aimMoved = JSON.stringify(this.aimAt) !== JSON.stringify(this.sent.aim);
    if (this.got === this.sent.got && !aimMoved) return;
    if (!now && this.got === this.sent.got && t - this.sent.at < 33) return;
    this.sent = { got: this.got, aim: this.aimAt, at: t };
    this.send({ a: "job", got: this.got, aim: this.aimAt ? this.aimAt.map((v) => Math.round(v * 100) / 100) : null });
  }

  listen() {
    const at = (e) => {
      const r = this.canvas.getBoundingClientRect();
      // The driver's phone draws its page a quarter turn round (see the
      // phone's driver-seat layout), so the canvas lies on its side on the
      // glass: its own width runs down the screen. Read the finger in the
      // canvas's own terms either way.
      const w = this.canvas.clientWidth;
      const turned = Math.abs(r.width - w) > 1 && Math.abs(r.height - w) <= 1;
      const u = turned ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
      const v = turned ? (r.right - e.clientX) / r.width : (e.clientY - r.top) / r.height;
      return { x: u * 2 - 1, y: -v * 2 + 1, px: e.clientX, py: e.clientY };
    };
    this.canvas.addEventListener("pointerdown", (e) => {
      if (!this.game || this.timeUp) return;
      this.canvas.setPointerCapture(e.pointerId);
      this.finger = at(e);
      this.game.touch?.(this.finger, 0, true);
      e.preventDefault();
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (!this.game || !this.finger || this.timeUp) return;
      const p = at(e);
      this.game.touch?.(p, Math.hypot(p.px - this.finger.px, p.py - this.finger.py), true);
      this.finger = p;
      e.preventDefault();
    });
    const up = (e) => {
      if (!this.finger) return;
      this.finger = null;
      this.game?.touch?.(at(e), 0, false);
    };
    this.canvas.addEventListener("pointerup", up);
    this.canvas.addEventListener("pointercancel", up);
  }
}

export const popcount = (x) => {
  let n = 0;
  for (; x; x &= x - 1) n++;
  return n;
};
