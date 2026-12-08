// Presenter mode, at /pres: a walkthrough of one game mode for an audience,
// a click per step. Each step plays the real game up to the next moment worth
// talking about and freezes it there, under a short title. The shifts are the
// fixed ones in pres-script.js (every seat played by the CPU), so the run
// rehearsed is the run presented.
//
// It opens on the mode pick; picking Friendly or VS starts that walkthrough.
// → Space PageDown or a click: next step. ← PageUp or a right click: back.
// Number keys: that step. Esc: the normal title screen. M still mutes.
//
// Where a phone matters, the real phone page for that seat stands beside the
// big screen in a watch view (/play/?watch=role&team=n): it takes no seat and
// sends nothing; this page posts it the messages the room would.
//
// main.js hands over its insides once, in attach(); everything else is here.

import "./pres.css";
import { NAMES, OPENING, plan, Director, FRIENDLY, VS, VS_NAMES, STEP } from "./pres-script.js";
import { autoDrive } from "../game/autodrive.js";
import { Sim } from "../game/sim.js";
import { sfx, unlockAudio } from "../shared/audio.js";
import { closeTrophy, playTrophy, trophyOn } from "./trophy.js";
import { BASE } from "../shared/base.js";

const $ = (id) => document.getElementById(id);

const WALKS = {
  friendly: {
    spec: FRIENDLY,
    steps: [
      { kind: "cover", title: "One truck, four players" },
      { kind: "pick", title: "Pick a mode" },
      { kind: "lobby", title: "Phones join in" },
      { kind: "play", title: "Turns on the beat" },
      { kind: "play", title: "Grab on time", phone: ["arm", 0] },
      { kind: "play", title: "Draw the route", phone: ["dispatch", 0] },
      { kind: "play", title: "Valet run", phone: ["arm", 0] },
      { kind: "play", title: "Mini-game: Trash Out", phone: ["arm", 0] },
      { kind: "play", title: "Answer the residents", phone: ["service", 0] },
      { kind: "play", title: "Dump the load" },
      { kind: "play", title: "Night falls" },
      { kind: "results", title: "Make the podium" },
    ],
  },
  vs: {
    spec: VS,
    steps: [
      { kind: "pick", title: "Or go head to head" },
      { kind: "lobby", title: "Two crews, one town" },
      { kind: "play", title: "Split screen" },
      { kind: "play", title: "First one gets it" },
      { kind: "play", title: "Trucks bump" },
      { kind: "play", title: "Bulk Plus", phone: ["arm", 0] },
      { kind: "play", title: "Valet + cleanup", phone: ["arm", 0] },
      { kind: "play", title: "Dumpster staging", phone: ["arm", 0] },
      { kind: "play", title: "Honk as you pass" },
      { kind: "play", title: "Pressure washing", phone: ["driver", VS.solo] },
      { kind: "results", title: "Winner on the board" },
    ],
  },
};

class Presenter {
  constructor() {
    document.body.classList.add("pres");
    // The cover is taken now, before the screen (which skips it for scripted
    // browsers) can remove it; ours is shown on the title step.
    this.cover = $("title").cloneNode(true);
    this.cover.id = "presCover";
    this.cover.classList.add("hidden");
    this.cover.querySelector("#press").textContent = "Press start";
    this.cover.querySelector("#press").removeAttribute("id");
    // A press made while the page loaded, and the screen's own cover: lift it.
    window.pressedEarly = true;
    this.h = null; // main.js's insides, from attach()
    this.walk = null; // "friendly" | "vs" while a walkthrough is on
    this.n = 0; // the step on screen, from 1
    this.director = null;
    this.plan = {};
    this.frozen = true;
    this.target = 0; // the tick the step playing freezes on
    this.timers = [];
    this.phones = new Map(); // "role:team" -> { frame, ready, sent: [] }
    this.digits = "";
    this.listen();
  }

  // ---- input: every key and click is the walkthrough's ----

  listen() {
    const keys = (e) => {
      if (e.key === "m" || e.key === "M") return; // mute
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type === "keydown" && !e.repeat && this.h) this.key(e.key);
    };
    addEventListener("keydown", keys, true);
    addEventListener("keyup", keys, true);
    const swallow = (e) => {
      e.stopImmediatePropagation();
      if (e.type !== "pointerdown" || !this.h) return;
      e.preventDefault();
      this.wake();
      if (!this.walk) {
        const tile = e.target.closest?.("[data-mode]");
        if (tile) this.begin(tile.dataset.mode);
      } else if (e.button === 2) this.back();
      else if (e.button === 0) this.next();
    };
    for (const type of ["pointerdown", "pointerup", "click", "dblclick"]) addEventListener(type, swallow, true);
    addEventListener("contextmenu", (e) => e.preventDefault(), true);
    // Leaving full screen is not a pause here.
    document.addEventListener("fullscreenchange", (e) => e.stopImmediatePropagation());
  }

  // Sound needs a press to start; the screen's own listeners never see ours.
  wake() {
    unlockAudio();
    const jb = this.h?.jukebox;
    if (!jb) return;
    if (!jb.on && !jb.userOff && this.h.phase === "lobby") jb.next(); // the menus' song
    else if (jb.on && !jb.held && jb.deck.el.paused) jb.start(jb.deck);
  }

  key(k) {
    this.wake();
    // Escape steps back, and never further than the start of the presentation:
    // from the first step it returns to the presenter's own mode pick, and
    // there it does nothing.
    if (k === "Escape") {
      if (!this.walk) return;
      if (this.n > 1) return this.back();
      return location.assign(BASE + "pres");
    }
    if (!this.walk) {
      // The mode pick: arrows or a clicker's keys choose, Enter or Space starts.
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Tab"].includes(k)) {
        this.sel = this.sel === "vs" ? "friendly" : "vs";
        this.h.selectMode(this.sel);
        sfx.tick();
      } else if (k === "Enter" || k === " ") this.begin(this.sel);
      return;
    }
    if (k === "ArrowRight" || k === "PageDown" || k === " " || k === "Enter") this.next();
    else if (k === "ArrowLeft" || k === "PageUp") this.back();
    else if (/^[0-9]$/.test(k)) {
      // One digit, or two typed together (1 then 2 is step 12).
      this.digits += k;
      clearTimeout(this.digitTimer);
      const go = () => {
        const n = Number(this.digits);
        this.digits = "";
        if (n >= 1 && n <= this.steps.length) this.go(n);
      };
      if (Number(this.digits) * 10 > this.steps.length || this.digits.length > 1) go();
      else this.digitTimer = setTimeout(go, 450);
    }
  }

  // ---- the screen's insides ----

  attach(h) {
    this.h = h;
    // A still town behind the menus: the same every time.
    this.attract = new Sim({ seed: 404, services: ["bulk", "leveling"] });
    for (let i = 0; i < 9 * 60; i++) Sim.prototype.step.call(this.attract, STEP, autoDrive(this.attract));
    this.attract.step = () => {};
    this.menus();
    this.sel = h.gameMode === "vs" ? "vs" : "friendly";
    h.openModePick();
    h.selectMode(this.sel);
    document.body.append(this.cover);
    this.ui();
    requestAnimationFrame((t) => this.loop(t));
  }

  // The room's seats are not the walkthrough's: everything from it is ignored.
  fromRoom() {
    return true;
  }

  // The menus' town: the still one, unless a shift is on screen.
  menus() {
    if (this.h.phase === "lobby") this.h.sim = this.attract;
  }

  ui() {
    this.card = Object.assign(document.createElement("div"), { className: "stage-card pres-card hidden" });
    this.card.innerHTML = `<div class="pixel"></div>`;
    this.count = Object.assign(document.createElement("div"), { className: "pres-count pixel hidden" });
    this.phoneBox = Object.assign(document.createElement("div"), { className: "pres-phone hidden" });
    document.body.append(this.card, this.count, this.phoneBox);
  }

  // ---- walking through ----

  get steps() {
    return WALKS[this.walk]?.steps ?? [];
  }

  begin(mode) {
    this.walk = mode;
    document.body.dataset.presWalk = mode;
    const spec = WALKS[mode].spec;
    // Where each step freezes, worked out once from a dry run.
    this.plan = plan(spec);
    this.plays = this.steps.map((s, i) => (s.kind === "play" ? this.steps.slice(0, i).filter((x) => x.kind === "play").length : -1));
    for (const s of this.steps) if (s.phone) this.phone(...s.phone);
    this.go(1);
  }

  next() {
    // A step still playing lands on its moment first.
    if (!this.frozen && this.director && this.steps[this.n - 1]?.kind === "play") return this.land(this.target);
    if (this.n < this.steps.length) this.go(this.n + 1);
  }

  back() {
    if (this.n > 1) this.go(this.n - 1);
  }

  clearTimers() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  // Show step n: played into from the step before it, or, from anywhere
  // else, landed on frozen.
  go(n) {
    const step = this.steps[n - 1];
    const live = n === this.n + 1;
    this.clearTimers();
    this.hideCard();
    this.tap = null;
    this.n = n;
    this.count.textContent = `${n} / ${this.steps.length}`;
    this.count.classList.remove("hidden");
    this.showPhone(null);
    if (step.kind === "cover" || step.kind === "pick" || step.kind === "lobby") return this.menuStep(step, live);
    if (step.kind === "play") return this.playStep(this.plays[n - 1], live);
    return this.resultsStep(live);
  }

  hideCard() {
    this.card.classList.add("hidden");
  }

  showCard(title) {
    const kind = this.steps[this.n - 1]?.kind;
    // Clear of what matters on each screen: under the route banner in a shift
    // (VS: under its map, mid-screen), over the road in the lobby, under the
    // Friendly results and over the VS ones.
    // In VS, a mini-game pop-out in one half puts the title in the other.
    const popped = kind === "play" && this.director?.match?.crews.find((c) => c.job || c.valetRun > 0);
    this.card.dataset.at = popped ? (popped.team ? "left" : "right") : kind === "lobby" || (kind === "play" && this.walk === "vs") ? "mid" : kind === "play" || (kind === "results" && this.walk === "vs") ? "top" : kind === "results" ? "foot" : "low";
    this.card.firstChild.textContent = title;
    this.card.classList.remove("hidden");
    void this.card.offsetWidth;
  }

  // ---- the menus: title, mode pick, lobby ----

  menuStep(step, live) {
    this.endShift();
    const h = this.h;
    this.cover.classList.toggle("hidden", step.kind !== "cover");
    this.cover.classList.remove("out");
    h.setServices(WALKS[this.walk].spec.services);
    if (step.kind === "lobby") {
      if (live) this.h.setTeams(this.walk === "vs" ? [{}, {}] : [{}]);
      h.pickMode(this.walk);
      // The crew's phones joining, one after another.
      const full = this.walk === "vs" ? VS_NAMES : [NAMES];
      const seats = full.flatMap((t, i) => Object.keys(t).map((role) => [i, role]));
      const fill = (k) => full.map((t, i) => Object.fromEntries(Object.entries(t).filter(([role]) => seats.slice(0, k).some(([j, r]) => j === i && r === role))));
      if (!live) h.setTeams(fill(seats.length));
      else seats.forEach((_, k) => this.timers.push(setTimeout(() => h.setTeams(fill(k + 1)), 600 + k * 650)));
      this.timers.push(setTimeout(() => this.showCard(step.title), live ? 600 + seats.length * 650 : 0));
      return;
    }
    if (step.kind === "pick") {
      h.openModePick();
      this.sel = this.walk;
      h.selectMode(this.walk);
    }
    this.showCard(step.title);
  }

  // ---- shifts ----

  // Start the walkthrough's shift on screen, at its first tick.
  startShift() {
    const h = this.h;
    this.endShift();
    h.setTeams(this.walk === "vs" ? VS_NAMES.map((t) => ({ ...t })) : [{ ...NAMES }]);
    h.setServices(WALKS[this.walk].spec.services);
    if (h.gameMode !== this.walk) h.pickMode(this.walk); // a jump straight from the mode pick
    h.closePick();
    this.cover.classList.add("hidden");
    // A presenter's shift is never saved to the leaderboards: main.js's saves do nothing under /pres.
    const d = (this.director = new Director(WALKS[this.walk].spec));
    h.startRound();
    if (d.match) {
      h.match = d.match;
      h.sim = d.match.crews[0];
      d.match.step = () => this.tick();
    } else {
      h.sim = d.sim;
      d.sim.step = () => this.tick();
      // The countdown's GO: the turns are timed already (pres-script.js); the
      // music is wound to match them.
      d.sim.cue = () => this.seekOpener();
    }
    h.skipEvents();
    this.frozen = false;
    this.target = 0;
    this.feed(true);
  }

  // Back to the menus, whatever is on screen.
  endShift() {
    const h = this.h;
    closeTrophy();
    this.stopHorns();
    if (h.phase !== "lobby") {
      if (h.match) h.vsLobby();
      else {
        h.phase = "over";
        for (const id of ["hud", "countdown", "results", "stageCard", "paused"]) $(id).classList.add("hidden");
        h.valetCut.stop();
        h.jobCut.stop();
        h.backToLobby();
      }
    }
    this.director = null;
    this.menus();
    h.jukebox.hold(false);
  }

  seekOpener() {
    const jb = this.h.jukebox;
    const i = jb.opener();
    if (i >= 0 && jb.i === i) jb.deck.el.currentTime = OPENING.start + OPENING.countdown + this.director.sim.t;
  }

  // Play step k (its index among the play steps) to its moment.
  playStep(k, live) {
    const h = this.h;
    const freeze = this.plan.freeze[k];
    const from = this.plan.from[k];
    let d = this.director;
    if (!d || d.tick > from) {
      this.startShift();
      d = this.director;
      if (k === 0 && live) {
        // The countdown runs on the screen's clock, then the opening plays.
        this.target = freeze;
        return;
      }
      h.phase = "play";
      $("countdown").classList.add("hidden");
      $("iris").classList.remove("open"); // landing mid-shift: no opening iris
    }
    if (!live) return this.land(freeze);
    this.skipTo(from);
    this.target = freeze;
    this.frozen = false;
    this.showPhone(this.steps[this.n - 1].phone ?? null);
    $("stageCard").classList.add("hidden");
    h.phase = "play";
    h.jukebox.hold(false);
    this.feed(true);
  }

  // Run the rules straight to a tick, the picture catching up after.
  skipTo(tick) {
    const d = this.director;
    if (d.tick >= tick) return;
    const start = d.crews.map((c) => c.events.length);
    while (d.tick < tick && !d.done) d.step();
    // The town's own reactions to what happened (whose trailer a pickup went
    // on, sparks), without the sounds and words for each.
    d.crews.forEach((c, i) => c.events.slice(start[i]).forEach((e) => this.h.world.onEvent(e)));
    this.h.skipEvents();
    for (const p of this.phones.values()) p.sent = d.crews.map((c) => c.events.length);
  }

  // Land on step's moment straight away, frozen.
  land(tick) {
    this.skipTo(tick);
    this.target = tick;
    this.frozen = false;
    this.h.phase = "play";
    $("countdown").classList.add("hidden");
    this.freeze(40);
  }

  // The screen steps the rules 60 times a second while a step plays: here
  // that is one tick of the script, until the step's moment.
  tick() {
    const d = this.director;
    if (this.frozen || !d) return;
    if (d.tick < this.target) {
      d.step();
      this.extras();
    }
    if (d.tick >= this.target) this.freeze();
  }

  // What a tick does beyond the rules: VS horns as the trucks pass (sound only).
  extras() {
    const d = this.director;
    if (!d.match || d.found.length !== 3 || d.mem.jobAt === undefined) return;
    const solo = d.crews[VS.solo].truck;
    const other = d.crews[1 - VS.solo];
    const gap = Math.hypot(solo.wx - other.truck.wx, solo.wz - other.truck.wz);
    const m = (this.horns ??= {});
    if (gap < 34 && !m.other) (m.other = true), this.h.honk(other.team, true), this.timers.push(setTimeout(() => this.h.honk(other.team, false), 1100));
    if (gap < 13 && !m.solo) (m.solo = true), this.h.honk(VS.solo, true), this.timers.push(setTimeout(() => this.h.honk(VS.solo, false), 700));
  }

  stopHorns() {
    this.horns = null;
    if (this.h) for (const t of [0, 1]) sfx.horn(false, { voice: t });
    sfx.horn(false);
  }

  // The moment: the rules stop here. The screen draws this tick once more,
  // then holds the picture (a pause with no panel), the music held with it.
  // Landed on from elsewhere, the screen draws a few more frames first, so
  // the town round the truck has been built.
  freeze(frames = 1) {
    if (this.frozen) return;
    this.frozen = true;
    const h = this.h;
    const d = this.director;
    h.jukebox.hold(true);
    this.stopHorns();
    const after = (n, then) => requestAnimationFrame(() => (n > 1 ? after(n - 1, then) : then()));
    after(frames, () => {
      if (!this.frozen || this.director !== d) return;
      if (h.phase === "play") h.phase = "paused";
      h.jukebox.hold(true); // again: a song the screen started meanwhile (the finale) waits too
      $("stageCard").classList.add("hidden");
      const step = this.steps[this.n - 1];
      this.showCard(step.title);
      // The resident's question, answered on the phone as the step lands.
      const ticket = this.director.mem.ticket;
      const c = ticket !== undefined && this.director.sim?.complaints.find((x) => x.id === ticket);
      this.tap = c && step.phone?.[0] === "service" ? { t: "watch-tap", id: c.id, i: c.opts.findIndex((o) => o.q === "best") } : null;
      this.showPhone(step.phone ?? null);
      this.holdPhone();
    });
  }

  // The phone on show, held at the moment: shown playing for an instant (a
  // valet film or mini-game only starts on a playing phone), then paused.
  holdPhone() {
    if (!this.shown?.ready) return;
    this.feed(true, "play");
    if (this.tap) this.post(this.shown, this.tap);
    this.timers.push(setTimeout(() => this.frozen && this.feed(true), 150));
  }

  // The end of the shift: results, and the trophy or the VS board.
  resultsStep() {
    const h = this.h;
    if (!this.director) this.startShift();
    const d = this.director;
    this.target = Infinity;
    this.skipTo(Infinity);
    // The screen sees the shift is over on its next frame and shows results.
    this.frozen = true;
    h.phase = "play";
    $("countdown").classList.add("hidden");
    h.jukebox.hold(false);
    const title = this.steps[this.n - 1].title;
    // Friendly: the results, then the trophy builds over them; the title
    // comes up once it has gone. VS: the board beside the results.
    this.timers.push(
      setTimeout(() => {
        if (d !== this.director) return;
        // VS: the screen plays the winners' trophy itself; the title waits
        // until it has gone, so it never sits over the trophy (a draw has none).
        if (d.match) {
          const wait = (seen) => {
            if (d !== this.director) return;
            if (trophyOn()) return this.timers.push(setTimeout(() => wait(true), 200));
            if (!seen && Date.now() - began < 2500) return this.timers.push(setTimeout(() => wait(false), 200));
            this.showCard(title);
          };
          const began = Date.now();
          return wait(false);
        }
        $("initials").value = "GTA";
        $("initials").blur();
        playTrophy({ place: 1, score: d.sim.finalScore }).then(() => d === this.director && this.showCard(title));
      }, 1200),
    );
  }

  // ---- the phone beside the screen ----

  phone(role, team) {
    const key = `${role}:${team}`;
    if (this.phones.has(key)) return this.phones.get(key);
    const frame = document.createElement("iframe");
    frame.src = `${BASE}play/?watch=${role}&team=${team}`;
    frame.title = "Phone";
    frame.tabIndex = -1;
    const p = { key, role, team, frame, ready: false, sent: [], sends: 0 };
    this.phones.set(key, p);
    this.phoneBox.append(frame);
    return p;
  }

  showPhone(which) {
    const key = which && `${which[0]}:${which[1]}`;
    for (const p of this.phones.values()) p.frame.classList.toggle("on", p.key === key);
    this.phoneBox.classList.toggle("hidden", !key);
    this.phoneBox.dataset.team = which?.[1] ?? "";
    this.shown = key ? this.phones.get(key) : null;
    if (this.shown) this.feed(true);
    document.body.classList.toggle("pres-phone-on", !!key);
  }

  post(p, m) {
    if (p?.ready) p.frame.contentWindow.postMessage(m, location.origin);
  }

  // A phone says it has loaded: seat it.
  hello(win) {
    const p = [...this.phones.values()].find((x) => x.frame.contentWindow === win);
    if (!p) return;
    p.ready = true;
    const teams = this.walk === "vs" ? VS_NAMES : [NAMES];
    const names = teams[p.team] ?? {};
    this.post(p, { t: "crew", mode: this.walk, crew: teams[0], teams, phones: 0 });
    this.post(p, { t: "joined", role: p.role, team: p.team, name: names[p.role] ?? "Crew" });
    if (p === this.shown && this.frozen) this.holdPhone();
    else this.feed(true);
  }

  // The room's state for the phone on show, as the screen would send it.
  feed(force = false, as = null) {
    const p = this.shown;
    const d = this.director;
    if (!p?.ready || !d) return;
    const h = this.h;
    const c = d.crews[p.team];
    if (!c) return;
    const phase = as ?? (h.phase === "countdown" ? "countdown" : this.frozen ? "paused" : "play");
    const ev = c.events.slice(p.sent[p.team] ?? c.events.length).filter((e) => e.k !== "grab");
    p.sent[p.team] = c.events.length;
    const view = c.view();
    // The solo driver plays the mini-game the CPU is playing for them.
    if (d.match && p.team === VS.solo && p.role === "driver") view.jobsBy = "driver";
    const teams = this.walk === "vs" ? VS_NAMES : [NAMES];
    this.post(p, {
      t: "state",
      ...(d.match ? { team: p.team, mode: "vs" } : { team: "" }),
      phase,
      crew: teams[p.team] ?? {},
      count: phase === "countdown" ? 3 : 0,
      view,
      map: force || p.sends++ % 15 === 0 ? c.mapView() : null,
      result: null,
      ev,
    });
  }

  loop(t) {
    requestAnimationFrame((x) => this.loop(x));
    if (!this.frozen && t - (this.fedAt ?? 0) > 33) {
      this.fedAt = t;
      this.feed();
    }
  }
}

export const pres = [BASE + "pres", BASE + "pres/"].includes(location.pathname) ? new Presenter() : null;

// For rehearsal scripts (tools/pres-shots.mjs).
if (pres) window.presenter = pres;
if (pres) addEventListener("message", (e) => e.origin === location.origin && e.data?.t === "watching" && pres.hello(e.source));
