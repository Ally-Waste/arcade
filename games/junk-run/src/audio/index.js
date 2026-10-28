// Junk Run's sound: owns the AudioContext, the mix and the browser rules. The rules about what plays when are in
// cues.js; this file only carries them out.
//
//   master (mute) → limiter → speakers
//     music bus (music.js)          ducked under signals
//     stings                        beside the music, never ducked
//     truck bus: engine, tyres, horn  ducked under signals, silent while paused
//     effects: the bank (sfx.js) and the cable car bells, placed in the street
//
// Nothing exists before the first key press or click: unlock() creates the context inside that gesture. The
// effects bank renders during the title, a sound at a time while the page is idle, before anyone presses a key.
import workletUrl from "./worklet.js?worker&url";
import { createListener, listen, sense } from "./cues.js";
import { Music } from "./music.js";
import { SOUNDS, renderSound } from "./sfx.js";

const MUTE_KEY = "junk-run-muted";
const SR = 48000;
const LEVEL = { music: 1, effects: 0.6, engine: 0.13, tyres: 0.2, horn: 0.3, bells: 0.55 };
// How far signals dip the engine and the music, and for how long.
const DUCK = { truck: 0.45, music: 0.6, signal: 0.35, sting: 0.9 };

const rmsDb = (analyser) => {
  const d = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(d);
  return Math.round(10 * Math.log10(d.reduce((s, v) => s + v * v, 0) / d.length + 1e-12) * 10) / 10;
};
const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 200 }) : setTimeout(fn, 0));

export function createAudio({ bells = [] } = {}) {
  let muted = false;
  try {
    muted = localStorage.getItem(MUTE_KEY) === "1";
  } catch {}
  const listener = createListener();
  const clips = {}; // name: [{ data, loop }], rendered ahead of the context
  const buffers = {}; // name: [AudioBuffer], made once the context exists
  let ctx = null;
  let g = null; // the graph, once the worklet module has loaded
  let unlockedBy = null;
  const next = {}; // round-robin variant per sound
  const played = {}; // plays per sound and sting, for snapshot()
  const bellClock = bells.map(() => 2 + Math.random() * 6);
  let horn = null;
  let duckUntil = 0;
  let recording = null;
  let forward = null;

  // Chrome's first AudioContext blocks the main thread for about 120 ms while it queries the output device;
  // enumerating devices at load runs that query off the main thread (as Breezeway Rush found).
  navigator.mediaDevices?.enumerateDevices?.().catch(() => {});
  const names = Object.keys(SOUNDS);
  const renderNext = () => {
    const name = names.shift();
    if (!name) return;
    clips[name] = renderSound(name, SR);
    if (ctx) buffers[name] = toBuffers(clips[name]);
    idle(renderNext);
  };
  idle(renderNext);

  function toBuffers(list) {
    return list.map(({ data }) => {
      const b = ctx.createBuffer(1, data.length, SR);
      b.copyToChannel(data, 0);
      return b;
    });
  }

  async function build() {
    await ctx.audioWorklet.addModule(workletUrl);
    const gain = (value, to) => {
      const n = ctx.createGain();
      n.gain.value = value;
      if (to) n.connect(to);
      return n;
    };
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    limiter.connect(ctx.destination);
    const master = gain(muted ? 0 : 1, limiter);
    const musicDuck = gain(1, master);
    const truckDuck = gain(1, master);
    const truck = gain(1, truckDuck);
    const effects = gain(LEVEL.effects, master);
    const engine = new AudioWorkletNode(ctx, "junk-engine", { outputChannelCount: [1] });
    const tyres = new AudioWorkletNode(ctx, "junk-tyres", { outputChannelCount: [1] });
    engine.connect(gain(LEVEL.engine, truck));
    tyres.connect(gain(LEVEL.tyres, truck));
    const hornBus = gain(LEVEL.horn, truck);
    const music = new Music(ctx, gain(LEVEL.music, musicDuck), master);
    const bellBus = gain(LEVEL.bells, effects);
    const spots = bells.map((b) => {
      const p = ctx.createPanner();
      Object.assign(p, { panningModel: "HRTF", distanceModel: "inverse", refDistance: 18, rolloffFactor: 1.3, maxDistance: 400 });
      p.positionX.value = b.x;
      p.positionY.value = b.y + 4;
      p.positionZ.value = b.z;
      p.connect(bellBus);
      return p;
    });
    // Meters on each bus, for snapshot(): the drive scripts read them to tune the mix.
    const meters = Object.fromEntries(
      Object.entries({ music: musicDuck, truck: truckDuck, effects, master: limiter }).map(([name, node]) => {
        const a = ctx.createAnalyser();
        a.fftSize = 2048;
        node.connect(a);
        return [name, a];
      }),
    );
    g = { limiter, master, musicDuck, truckDuck, truck, effects, engine, tyres, hornBus, music, spots, meters };
  }

  function play(name, { gain = 1, rate = 1 } = {}, to = g.effects) {
    const list = buffers[name];
    if (!list?.length) return;
    const k = (next[name] = ((next[name] ?? -1) + 1) % list.length);
    const source = ctx.createBufferSource();
    source.buffer = list[k];
    source.playbackRate.value = rate;
    const node = ctx.createGain();
    node.gain.value = gain;
    source.connect(node).connect(to);
    source.start();
    played[name] = (played[name] ?? 0) + 1;
    if (SOUNDS[name].duck) duck(DUCK.signal);
  }

  // Dips the truck and the music for `seconds`, then lets them back over a quarter second.
  function duck(seconds) {
    const now = ctx.currentTime;
    duckUntil = Math.max(duckUntil, now + seconds);
    for (const [node, low] of [[g.truckDuck, DUCK.truck], [g.musicDuck, DUCK.music]]) {
      node.gain.cancelScheduledValues(now);
      node.gain.setTargetAtTime(low, now, 0.015);
      node.gain.setTargetAtTime(1, duckUntil, 0.25);
    }
  }

  function setHorn(on) {
    const now = ctx.currentTime;
    if (on && !horn) {
      const clip = clips.horn?.[0];
      if (!clip) return;
      const source = ctx.createBufferSource();
      source.buffer = buffers.horn[0];
      source.loop = true;
      source.loopStart = clip.loop[0] / SR;
      source.loopEnd = clip.loop[1] / SR;
      const node = ctx.createGain();
      node.gain.setValueAtTime(0, now);
      node.gain.linearRampToValueAtTime(1, now + 0.012);
      source.connect(node).connect(g.hornBus);
      source.start(now, clip.loop[0] / SR);
      horn = { source, node, from: now };
    } else if (!on && horn) {
      const end = Math.max(now, horn.from + 0.14);
      horn.node.gain.setTargetAtTime(0, end, 0.02);
      horn.source.stop(end + 0.2);
      horn = null;
    }
  }

  const glide = (param, value) => param.setTargetAtTime(value, ctx.currentTime, 0.02);

  function ringBells(dt, at) {
    bellClock.forEach((t, i) => {
      bellClock[i] = t - dt;
      if (bellClock[i] > 0) return;
      bellClock[i] = 7 + Math.random() * 9;
      if (Math.hypot(bells[i].x - at.x, bells[i].z - at.z) >= 220) return;
      // Bells ride on the cable cars, so each rings from where its car is now.
      const p = g.spots[i];
      p.positionX.value = bells[i].x;
      p.positionY.value = bells[i].y + 3;
      p.positionZ.value = bells[i].z;
      play("cable-bell", { gain: 1, rate: 0.97 + 0.06 * Math.random() }, p);
    });
  }

  return {
    get muted() {
      return muted;
    },
    // From a key press or click. Creates the context inside the gesture, and resumes it when the browser has
    // suspended or interrupted it.
    unlock(source) {
      try {
        if (!ctx) {
          ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "interactive" });
          for (const [name, list] of Object.entries(clips)) buffers[name] = toBuffers(list);
          build().catch((e) => console.warn("audio:", e));
          ctx.addEventListener("statechange", () => {
            if (ctx.state === "interrupted" && !document.hidden) ctx.resume().catch(() => {});
          });
        }
        if (source) unlockedBy = source;
        if (ctx.state !== "running") ctx.resume().catch(() => {});
      } catch {}
    },
    toggleMute() {
      muted = !muted;
      try {
        localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
      } catch {}
      if (g) g.master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.03);
      return muted;
    },
    setHidden(hidden) {
      if (ctx) (hidden ? ctx.suspend() : ctx.resume()).catch(() => {});
    },
    // Every physics step.
    step(truck, controls, world, dt) {
      sense(listener, truck, controls, world, dt);
    },
    // Every frame. camera: the three.js camera, for the bells' placing.
    frame({ run, events, landings, controls, dt, camera, truck }) {
      const { cues, mix } = listen(listener, { run, events, landings, controls, dt });
      if (!g || ctx.state !== "running") return mix;
      for (const cue of cues) {
        if (cue.sting) {
          g.music.sting(cue.sting);
          played[`sting:${cue.sting}`] = (played[`sting:${cue.sting}`] ?? 0) + 1;
          duck(DUCK.sting);
        } else play(cue.sound, cue);
      }
      glide(g.engine.parameters.get("rpm"), mix.rpm);
      glide(g.engine.parameters.get("load"), mix.load);
      glide(g.engine.parameters.get("boost"), mix.boost);
      glide(g.engine.parameters.get("strain"), mix.strain);
      glide(g.tyres.parameters.get("slip"), mix.slip);
      glide(g.tyres.parameters.get("speed"), mix.speed);
      glide(g.truck.gain, mix.engineOn ? 1 : 0);
      setHorn(mix.horn);
      g.music.update(mix, muted);
      if (camera) {
        const l = ctx.listener;
        const f = camera.getWorldDirection((forward ??= camera.position.clone()));
        if (l.positionX) {
          l.positionX.value = camera.position.x;
          l.positionY.value = camera.position.y;
          l.positionZ.value = camera.position.z;
          l.forwardX.value = f.x;
          l.forwardY.value = f.y;
          l.forwardZ.value = f.z;
        } else {
          l.setPosition(camera.position.x, camera.position.y, camera.position.z);
          l.setOrientation(f.x, f.y, f.z, 0, 1, 0);
        }
      }
      if (truck && run.phase !== "paused") ringBells(dt, truck);
      return mix;
    },
    // For scripted drives: what the mix is doing, and a recording of the master output.
    snapshot: () => ({
      state: ctx?.state ?? "none",
      unlockedBy,
      muted,
      ready: Boolean(g),
      bank: Object.keys(buffers).length,
      music: g?.music.snapshot(),
      played: { ...played },
      rmsDb: g && Object.fromEntries(Object.entries(g.meters).map(([name, a]) => [name, rmsDb(a)])),
    }),
    async record() {
      if (!g) throw new Error("audio is not running");
      const tap = new AudioWorkletNode(ctx, "junk-tap", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      const sink = ctx.createGain();
      sink.gain.value = 0;
      g.limiter.connect(tap);
      tap.connect(sink).connect(ctx.destination);
      const chunks = [];
      tap.port.onmessage = (e) => chunks.push(e.data);
      tap.port.postMessage("start");
      recording = { tap, chunks, sampleRate: ctx.sampleRate };
    },
    // Ends the recording: 16-bit stereo PCM, interleaved, as base64.
    async stopRecording() {
      const r = recording;
      r.tap.port.postMessage("stop");
      await new Promise((resolve) => setTimeout(resolve, 300));
      const n = r.chunks.reduce((s, [l]) => s + l.length, 0);
      const pcm = new Int16Array(2 * n);
      let at = 0;
      for (const [l, rr] of r.chunks)
        for (let i = 0; i < l.length; i++, at += 2) {
          pcm[at] = Math.max(-1, Math.min(1, l[i])) * 32767;
          pcm[at + 1] = Math.max(-1, Math.min(1, rr[i])) * 32767;
        }
      let peak = 0;
      for (const [l, rr] of r.chunks) for (let i = 0; i < l.length; i++) peak = Math.max(peak, Math.abs(l[i]), Math.abs(rr[i]));
      const bytes = new Uint8Array(pcm.buffer);
      let s = "";
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      recording = null;
      return { sampleRate: r.sampleRate, frames: n, peak, pcm: btoa(s) };
    },
  };
}
