import test from "node:test";
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { DRIVETRAIN, createEngine, stepEngine } from "../src/audio/engine-model.js";
import { createListener, listen, sense } from "../src/audio/cues.js";
import { TRACKS, createIntensity, drive, stemGains, tensionOf } from "../src/audio/music-tracks.js";
import { SOUNDS, renderBank, renderSound } from "../src/audio/sfx.js";
import { EngineVoice, TyreVoice } from "../src/audio/voices.js";
import { RULES, createRun, press, stepRun } from "../src/run.js";
import { STEP, createTruck, forwardSpeed, stepTruck } from "../src/truck.js";

// A straight road along -z with a constant grade (rise per metre travelled), no walls.
const road = (grade = 0) => ({
  heightAt: (x, z) => -z * grade,
  gradientAt: (x, z, out) => Object.assign(out, { x: 0, z: -grade }),
  walls: { pushCircle: (x, z, r, y, out) => Object.assign(out, { depth: 0 }) },
});

// Drives the real truck physics with the throttle held for `seconds` and steps the engine alongside it.
function floorIt(seconds, grade = 0) {
  const world = road(grade);
  const truck = createTruck({ x: 0, z: 0, heading: Math.PI }, world);
  const engine = createEngine();
  const shifts = [];
  const rpm = [];
  for (let i = 0; i < seconds / STEP; i++) {
    stepTruck(truck, { throttle: 1, brake: 0, steer: 0, handbrake: false }, STEP, world);
    const happened = stepEngine(engine, { throttle: 1, speed: forwardSpeed(truck), grade, grounded: truck.grounded }, STEP);
    if (happened === "up" || happened === "down") shifts.push({ at: i * STEP, to: engine.gear, happened });
    rpm.push(engine.rpm);
  }
  return { truck, engine, shifts, rpm };
}

test("a parked truck idles in first", () => {
  const e = createEngine();
  for (let i = 0; i < 240; i++) stepEngine(e, { throttle: 0, speed: 0 }, STEP);
  assert.equal(e.gear, 1);
  assert.ok(Math.abs(e.rpm - DRIVETRAIN.idle) < 5, `${e.rpm} rpm`);
  assert.ok(e.load < 0.01);
});

test("the gas from rest revs to the converter's stall speed before the truck gets going", () => {
  const e = createEngine();
  for (let i = 0; i < 60; i++) stepEngine(e, { throttle: 1, speed: 0.2 }, STEP);
  assert.ok(e.rpm > 1300 && e.rpm <= DRIVETRAIN.stall + 1, `${e.rpm} rpm after 0.5 s`);
});

test("flooring it on the flat shifts up through all five gears, one at a time, and never over the redline", () => {
  const { engine, shifts, rpm } = floorIt(12);
  assert.deepEqual(shifts.map((s) => s.to), [2, 3, 4, 5]);
  assert.equal(engine.gear, 5);
  assert.ok(Math.max(...rpm) <= DRIVETRAIN.redline);
  assert.ok(Math.min(...rpm.slice(240)) >= DRIVETRAIN.idle);
});

test("a 20% climb holds each gear longer and works the engine harder than the flat", () => {
  const flat = floorIt(8);
  const hill = floorIt(8, 0.2);
  assert.ok(hill.engine.strain > 0.5, `strain ${hill.engine.strain}`);
  assert.equal(flat.engine.strain, 0);
  assert.ok(hill.engine.gear < flat.engine.gear, `hill in ${hill.engine.gear}, flat in ${flat.engine.gear}`);
  const third = (run) => run.shifts.find((s) => s.to === 4);
  assert.ok(third(hill).at > third(flat).at);
});

test("holding a steady speed never hunts between gears", () => {
  const e = createEngine();
  let shifts = 0;
  for (let v = 0; v < 18; v += 0.02) stepEngine(e, { throttle: 1, speed: v }, STEP);
  for (let i = 0; i < 1200; i++) if (stepEngine(e, { throttle: 0.6, speed: 18 }, STEP)) shifts++;
  assert.ok(shifts <= 1, `${shifts} shifts in 10 s at 18 m/s`);
});

test("off the ground the throttle flares the revs, and the landing brings them back to the wheels", () => {
  const e = createEngine();
  for (let v = 0; v < 20; v += 0.02) stepEngine(e, { throttle: 1, speed: v }, STEP);
  const cruising = e.rpm;
  for (let i = 0; i < 60; i++) stepEngine(e, { throttle: 1, speed: 20, grounded: false }, STEP);
  assert.ok(e.rpm > cruising + 300, `${cruising} → ${e.rpm} in the air`);
  for (let i = 0; i < 120; i++) stepEngine(e, { throttle: 1, speed: 20 }, STEP);
  assert.ok(Math.abs(e.rpm - cruising) < 150, `back to ${e.rpm}`);
});

test("lifting off after building boost blows off once", () => {
  const e = createEngine();
  for (let v = 0; v < 25; v += 0.01) stepEngine(e, { throttle: 1, speed: v }, STEP);
  const happened = [];
  for (let i = 0; i < 240; i++) happened.push(stepEngine(e, { throttle: 0, speed: 25 }, STEP));
  assert.equal(happened.filter((h) => h === "blowoff").length, 1);
});

test("intensity: a fresh run is quiet, cruising brings the lead in, the course builds the full layer, a lead brings it sooner", () => {
  assert.deepEqual(stemGains(drive({ speed: 0, progress: 0, lead: 0 })), [1, 0, 0, 0]);
  const cruise = stemGains(drive({ speed: 25, progress: 0, lead: 0 }));
  assert.equal(cruise[1], 1);
  assert.equal(cruise[2], 0, "no full layer at the start");
  assert.ok(stemGains(drive({ speed: 25, progress: 0.5, lead: 0 }))[2] > 0.4, "half way round");
  assert.equal(stemGains(drive({ speed: 25, progress: 5 / 6, lead: 0 }))[2], 1, "the last leg");
  assert.ok(stemGains(drive({ speed: 25, progress: 0.2, lead: 3 }))[2] > stemGains(drive({ speed: 25, progress: 0.2, lead: -3 }))[2], "ahead of the best");
  assert.equal(drive({ speed: 25, progress: 0.2, lead: -3 }), drive({ speed: 25, progress: 0.2, lead: 0 }), "being behind never takes the music away");
});

test("intensity rides through a stop in a ring and falls away on a long one", () => {
  const level = createIntensity();
  for (let i = 0; i < 600; i++) level.step(1 / 60, { speed: 24, progress: 0, lead: 0 });
  for (let i = 0; i < 180; i++) level.step(1 / 60, { speed: 0, progress: 0, lead: 0 });
  assert.equal(stemGains(level.level)[1], 1, "lead still in after a 3 s stop");
  for (let i = 0; i < 900; i++) level.step(1 / 60, { speed: 0, progress: 0, lead: 0 });
  assert.equal(stemGains(level.level)[1], 0, "gone after 18 s parked");
});

test("the tension layer plays the last leg, the run to the station", () => {
  const legs = { phase: "driving", target: { kind: "pickup" } };
  assert.equal(tensionOf(legs), 0);
  assert.equal(tensionOf({ ...legs, target: { kind: "transfer" } }), 1);
  assert.equal(tensionOf({ phase: "over", target: { kind: "transfer" } }), 0);
});

// A run on one straight road with one stop ahead and the station behind, for event mapping.
const course = {
  jobs: [{ name: "A", x: 0, z: -100, pile: { items: ["couch", "fridge", "washer", "boxspring"], units: 10, lb: 615 } }],
  transfer: { name: "T", x: 0, z: 0 },
};
const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false };
function shift() {
  const world = road();
  const truck = createTruck({ x: 0, z: 0, heading: Math.PI }, world);
  const run = createRun(course, RULES, "title");
  const l = createListener();
  let events = [];
  const heard = [];
  const frame = (controls = idle, landings = []) => {
    for (let i = 0; i < 2; i++) {
      stepTruck(truck, controls, STEP, world);
      sense(l, truck, controls, world, STEP);
      events.push(...stepRun(run, truck, STEP));
    }
    const out = listen(l, { run, events, landings, controls, dt: 2 * STEP });
    events = [];
    heard.push(...out.cues);
    return out;
  };
  return { world, truck, run, l, frame, heard, act: (a) => events.push(...press(run, a)) };
}
const names = (cues) => cues.map((c) => c.sound ?? `sting:${c.sting}`);

test("the countdown beeps three times, then go", () => {
  const s = shift();
  s.act("start");
  while (s.run.phase !== "driving") s.frame();
  assert.deepEqual(names(s.heard), ["count", "count", "count", "go"]);
});

test("a stop: the air brake hisses once, each piece thunks as its own kind, the checkpoint stings, the full box chimes", () => {
  const s = shift();
  s.act("start");
  while (s.run.phase !== "driving") s.frame();
  Object.assign(s.truck, { z: -100 });
  s.heard.length = 0;
  for (let i = 0; i < 20; i++) s.frame(idle, i === 10 ? [{ kind: "fridge" }, { kind: "boxspring" }] : []);
  while (s.run.target.kind !== "transfer") s.frame();
  const heard = names(s.heard);
  assert.equal(heard.filter((n) => n === "airbrake").length, 1);
  assert.ok(heard.includes("load-fridge") && heard.includes("load-mattress"), "a box spring borrows the mattress's thud");
  assert.ok(heard.includes("sting:checkpoint"), heard.join(" "));
  assert.equal(heard.at(-1), "full");
});

test("a landing thumps harder the longer the truck was in the air, and a hop under 0.12 s is silent", () => {
  const thump = (air) => {
    const s = shift();
    s.act("start");
    while (s.run.phase !== "driving") s.frame();
    s.heard.length = 0;
    Object.assign(s.truck, { y: 9.8 * air * air * 0.5 * 1.02, vy: 0, grounded: false });
    while (!s.truck.grounded || s.l.air) s.frame();
    s.frame();
    return s.heard.find((c) => c.sound === "thump");
  };
  assert.equal(thump(0.08), undefined);
  assert.ok(thump(0.3).gain < thump(0.9).gain);
});

test("a wall hit at crash speed crunches, a scrape only bumps", () => {
  const hit = (speed) => {
    const s = shift();
    s.act("start");
    while (s.run.phase !== "driving") s.frame();
    s.heard.length = 0;
    s.truck.bump = speed;
    sense(s.l, s.truck, idle, s.world, STEP);
    return names(listen(s.l, { run: s.run, events: [], controls: idle, dt: STEP }).cues);
  };
  assert.ok(hit(1).includes("bump") && !hit(1).includes("crunch"));
  assert.ok(hit(5).includes("crunch"));
  assert.ok(!hit(0.2).some((n) => n === "bump" || n === "crunch"));
});

test("backing up beeps once a second", () => {
  const s = shift();
  s.act("start");
  while (s.run.phase !== "driving") s.frame();
  s.heard.length = 0;
  const back = { throttle: 0, brake: 1, steer: 0, handbrake: false };
  for (let i = 0; i < 60 * 3.5; i++) s.frame(back);
  const beeps = names(s.heard).filter((n) => n === "reverse").length;
  assert.ok(beeps >= 3 && beeps <= 4, `${beeps} beeps in 3.5 s`);
});

test("a split ahead of the best gets the bright sting; behind it, or with no best, the checkpoint's", () => {
  const s = shift();
  const sting = (delta) => names(listen(s.l, { run: s.run, events: [{ type: "loaded", index: 0, split: 12, delta, stop: course.jobs[0], pile: course.jobs[0].pile }], controls: idle, dt: 0 }).cues);
  assert.deepEqual(sting(-0.4), ["sting:ahead"]);
  assert.deepEqual(sting(0.4), ["sting:checkpoint"]);
  assert.deepEqual(sting(null), ["sting:checkpoint"]);
});

test("nothing ticks or chimes for a clock or a multiplier: there are none", () => {
  for (const gone of ["tick", "tick-urgent", "combo-up", "combo-down", "combo-lost"]) assert.equal(SOUNDS[gone], undefined, gone);
  for (const gone of ["fast", "ok", "slow"]) assert.equal(TRACKS[gone], undefined, gone);
});

test("the dump stings, and crashes each flying piece with its own thud", () => {
  const s = shift();
  const piles = [{ items: ["couch", "fridge"], units: 6 }, { items: ["desk"], units: 2 }];
  const cues = names(listen(s.l, { run: s.run, events: [{ type: "dumped", units: 8, piles, index: 1, split: 90, delta: null }], controls: idle, dt: 0 }).cues);
  assert.deepEqual(cues, ["sting:finish", "dump"]);
  const flown = names(listen(s.l, { run: s.run, events: [], landings: [{ station: 4, kind: "washer" }], controls: idle, dt: 0 }).cues);
  assert.deepEqual(flown, ["crash", "load-washer"]);
});

test("the last piece of a pile into the box dings once", () => {
  const s = shift();
  const heard = names(listen(s.l, { run: s.run, events: [], landings: [{ kind: "desk" }, { kind: "tv", last: true }], controls: idle, dt: 0 }).cues);
  assert.deepEqual(heard, ["load-desk", "load-tv", "ding"]);
});

test("every effect renders finite, peaks at its sound's level and ends without a click", () => {
  const bank = renderBank(48000);
  assert.deepEqual(Object.keys(bank), Object.keys(SOUNDS));
  for (const [name, clips] of Object.entries(bank)) {
    assert.equal(clips.length, SOUNDS[name].variants, name);
    for (const { data, loop } of clips) {
      let peak = 0;
      for (const x of data) {
        assert.ok(Number.isFinite(x), name);
        peak = Math.max(peak, Math.abs(x));
      }
      assert.ok(Math.abs(peak - SOUNDS[name].peak) < 1e-6, `${name} peaks at ${peak}`);
      if (!loop) assert.ok(Math.abs(data.at(-1)) < 1e-3, `${name} ends at ${data.at(-1)}`);
    }
  }
});

test("the effects are the same samples every time, and variants differ", () => {
  assert.deepEqual(renderSound("crash", 48000), renderSound("crash", 48000));
  const [a, b] = renderSound("crash", 48000);
  assert.notDeepEqual(a.data, b.data);
});

test("the horn is a friendly double toot, short and over, never a held blast", () => {
  const [{ data, loop }] = renderSound("horn", 48000);
  assert.equal(loop, undefined, "it does not loop");
  assert.ok(data.length / 48000 < 0.5, `${(data.length / 48000).toFixed(2)} s`);
  // Two toots: loud, a gap, loud again.
  const loud = (from, to) => Math.max(...Array.from(data.subarray(Math.round(from * 48000), Math.round(to * 48000)), Math.abs));
  assert.ok(loud(0.03, 0.09) > 0.3 && loud(0.14, 0.17) < 0.05 && loud(0.22, 0.28) > 0.3);
});

test("the engine and tyres stay in range over every rev, load and slip", () => {
  const engine = new EngineVoice(48000);
  const tyres = new TyreVoice(48000);
  const out = new Float32Array(4800);
  let loud = 0;
  for (const rpm of [650, 1500, 2900])
    for (const load of [0, 1])
      for (const boost of [0, 1]) {
        engine.render(out, out.length, { rpm, load, boost, strain: load });
        for (const x of out) {
          assert.ok(Number.isFinite(x) && Math.abs(x) <= 1);
          loud = Math.max(loud, Math.abs(x));
        }
      }
  for (const slip of [0, 1]) {
    tyres.render(out, out.length, { slip, speed: 33 });
    for (const x of out) assert.ok(Number.isFinite(x) && Math.abs(x) <= 1);
  }
  assert.ok(loud > 0.1, "the engine is audible");
});

test("the music ships in both formats within 1.8 MB each", () => {
  for (const format of ["ogg", "m4a"]) {
    const bytes = Object.keys(TRACKS).reduce((sum, name) => sum + statSync(new URL(`../src/audio/music/${name}.${format}`, import.meta.url)).size, 0);
    assert.ok(bytes <= 1_800_000, `${format} music is ${bytes} bytes`);
  }
});
