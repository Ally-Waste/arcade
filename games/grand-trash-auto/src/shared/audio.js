// Small synthesized cues. No audio files to load or license.

let ctx = null;
let muted = false;

export function unlockAudio() {
  // iPhones mute web audio with the ring/silent switch unless the page says
  // it plays sound the way a media player does.
  try {
    if (navigator.audioSession) navigator.audioSession.type = "playback";
  } catch {}
  ctx ??= new AudioContext();
  // Suspended, or "interrupted" on iOS after a call or the app going away.
  if (ctx.state !== "running") ctx.resume();
}

// The live context for a caller that plays its own sound, or null when muted.
export function audioOut() {
  return ctx && !muted ? ctx : null;
}

// Where one-shot sounds go: the speakers, or (see panned) a side of them.
let bus = null;
const out = () => bus ?? ctx.destination;

// Play `play()`'s sounds off to one side (pan -1 left to 1 right) and a
// little quieter: in VS each team's sounds come from its half of the screen.
const pans = new Map();
export function panned(pan, play) {
  if (!ctx || muted) return;
  let node = pans.get(pan);
  if (!node) {
    const gain = ctx.createGain();
    gain.gain.value = 0.7;
    node = new StereoPannerNode(ctx, { pan });
    node.connect(gain).connect(ctx.destination);
    pans.set(pan, node);
  }
  bus = node;
  try {
    play();
  } finally {
    bus = null;
  }
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

function tone(freq, { at = 0, dur = 0.12, type = "square", gain = 0.08, slide = 0 } = {}) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out());
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise({ dur = 0.3, gain = 0.25 } = {}) {
  if (!ctx || muted) return;
  const buf = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const src = ctx.createBufferSource();
  const g = ctx.createGain();
  g.gain.value = gain;
  src.buffer = buf;
  src.connect(g).connect(out());
  src.start();
}

// One blast on a pea whistle: a high note with the pea's fast warble in it
// and a little breath, quick to start and quick to stop.
function blast(at, dur) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const warble = ctx.createOscillator();
  const depth = ctx.createGain();
  const g = ctx.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(2850, t);
  o.frequency.linearRampToValueAtTime(3000, t + 0.04);
  warble.frequency.value = 42;
  depth.gain.value = 260;
  warble.connect(depth).connect(o.frequency);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.16, t + 0.015);
  g.gain.setValueAtTime(0.16, t + dur - 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out());
  for (const n of [o, warble]) (n.start(t), n.stop(t + dur + 0.02));
  // The breath through it.
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const air = ctx.createBufferSource();
  const band = ctx.createBiquadFilter();
  const ag = ctx.createGain();
  band.type = "bandpass";
  band.frequency.value = 2900;
  band.Q.value = 4;
  ag.gain.value = 0.05;
  air.buffer = buf;
  air.connect(band).connect(ag).connect(out());
  air.start(t);
}

// A broom's bristles scraping on the jam: a short burst of band-passed
// noise, its pitch a little different each time, with now and then a
// knock of the handle against the hopper.
function scrape(k) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const dur = 0.09 + Math.random() * 0.05;
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / data.length);
  const src = ctx.createBufferSource();
  const band = ctx.createBiquadFilter();
  const g = ctx.createGain();
  band.type = "bandpass";
  band.frequency.value = 1600 + Math.random() * 1600;
  band.Q.value = 1.2;
  g.gain.value = 0.35 + 0.55 * k;
  src.buffer = buf;
  src.connect(band).connect(g).connect(ctx.destination);
  src.start(t);
  if (Math.random() < 0.35) tone(95 + Math.random() * 40, { dur: 0.09, type: "triangle", gain: 0.25 * k + 0.12, slide: 0.7 });
}

// Held sprays, each a loop of noise shaped its own way and faded in and
// out as the trigger is held: the pressure washer's jet (a hard hiss on
// top and the spatter on concrete under it) and the odor fogger's mist (a
// thin, high aerosol hiss with a little flutter).
const LOOPS = {
  jet: { level: 0.16, bands: [["highpass", 2500, 0.7, 0.5], ["bandpass", 700, 0.8, 0.9]], wobble: [550, 350] },
  mist: { level: 0.2, bands: [["highpass", 4200, 0.7, 0.55], ["bandpass", 6500, 1.5, 0.6]], wobble: [5500, 2000] },
};
const loops = {};
function hold(name, on) {
  if (!ctx) return;
  let l = loops[name];
  if (!l) {
    if (!on) return;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const out = ctx.createGain();
    out.gain.value = 0;
    const filters = LOOPS[name].bands.map(([type, freq, q, gain]) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(f).connect(g).connect(out);
      return f;
    });
    out.connect(ctx.destination);
    src.start();
    l = loops[name] = { out, wob: filters[filters.length - 1] };
  }
  const t = ctx.currentTime;
  const cfg = LOOPS[name];
  l.out.gain.setTargetAtTime(on && !muted ? cfg.level : 0, t, on ? 0.04 : 0.08);
  // It wobbles, the way a spray breaks up.
  if (on) l.wob.frequency.setTargetAtTime(cfg.wobble[0] + Math.random() * cfg.wobble[1], t, 0.05);
}

// A burst of noise through a filter, for knocks, thumps and rattles.
function burst(at, dur, { type = "lowpass", freq = 400, q = 0.7, gain = 0.5 } = {}) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + at;
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  const src = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  g.gain.value = gain;
  src.buffer = buf;
  src.connect(f).connect(g).connect(out());
  src.start(t);
}

// The jam gives a little: a hard knock in the hopper.
function thunk() {
  burst(0, 0.18, { freq: 260, gain: 0.9 });
  tone(110, { dur: 0.16, type: "triangle", gain: 0.3, slide: 0.6 });
  burst(0.02, 0.1, { type: "bandpass", freq: 1800, q: 1, gain: 0.35 });
}

// The clog lets go: a rumble down the chute, then bags and boxes landing
// one on another in the cart, and the cans rattling.
function unclog() {
  burst(0, 1.3, { freq: 180, gain: 0.8 });
  for (let i = 0; i < 7; i++) {
    const at = 0.15 + i * 0.11 + Math.random() * 0.06;
    burst(at, 0.22, { freq: 220 + Math.random() * 160, gain: 0.9 });
    tone(70 + Math.random() * 50, { at, dur: 0.18, type: "triangle", gain: 0.28, slide: 0.6 });
    if (i % 2) burst(at + 0.03, 0.12, { type: "bandpass", freq: 1500 + Math.random() * 1500, q: 1.2, gain: 0.4 });
  }
}

// The success sound: two marimba notes, E6 then B6, a rising fifth. Each
// note is a soft mallet tick, the bar's tone and its fourth-octave
// overtone, all ringing down quickly.
function marimba(at, freq) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + at;
  burst(at, 0.012, { type: "bandpass", freq: 3000, q: 2, gain: 0.1 });
  for (const [f, gain, decay] of [[freq, 0.2, 0.38], [freq * 4, 0.035, 0.08]]) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.003 + decay);
    o.connect(g).connect(out());
    o.start(t);
    o.stop(t + decay + 0.05);
  }
}

// The trucks' horns, held as long as the button is. Each team's truck has a
// voice of its own, so a honk says who it was:
//   0  a semi's air horn: two trumpets a little under a fourth apart, driven
//      hard so they blare, with a hiss of air under them
//   1  a little car's two-tone beep, bright and nasal
//   2  an old-time "ahooga" klaxon, growling up and down
//   3  a ship's horn: a low, slow chord
// All of them blat up to pitch as the air hits, and sag as it lets go. A tap
// still gives a full honk.
const HORNS = [
  { notes: [[168, 0.5], [216, 0.42], [336, 0.12]], wave: "sawtooth", drive: 3, cut: 2400, flutter: [7, 1.8], air: 0.05, attack: 0.06 },
  { notes: [[392, 0.5], [494, 0.45]], wave: "square", drive: 1.6, cut: 3400, flutter: [11, 1.2], air: 0, attack: 0.02 },
  { notes: [[150, 0.6], [301, 0.28], [452, 0.1]], wave: "sawtooth", drive: 4, cut: 1700, flutter: [26, 5], air: 0.02, attack: 0.05, sweep: [1.7, 0.32] },
  { notes: [[98, 0.55], [123, 0.42], [147, 0.3]], wave: "sawtooth", drive: 2.2, cut: 1100, flutter: [4, 0.9], air: 0.08, attack: 0.22 },
];
const HORN_LEVEL = 0.32;
const hornNodes = new Map(); // voice -> what is sounding

// on: the button is down. voice: which truck. gain, pan (-1 left to 1 right)
// and detune (in cents, for a truck going by) place it in the room; call
// hornPlace while it sounds to move it.
function horn(on, { voice = 0, gain = 1, pan = 0, detune = 0 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const spec = HORNS[voice % HORNS.length];
  if (on) {
    if (hornNodes.has(voice) || muted) return;
    const out = ctx.createGain();
    const place = ctx.createGain();
    const panner = ctx.createStereoPanner();
    const shaper = ctx.createWaveShaper();
    const lp = ctx.createBiquadFilter();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(((i / (curve.length - 1)) * 2 - 1) * spec.drive);
    shaper.curve = curve;
    lp.type = "lowpass";
    lp.frequency.value = spec.cut;
    lp.Q.value = 0.9;
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(HORN_LEVEL, t + spec.attack);
    place.gain.value = gain;
    panner.pan.value = pan;
    shaper.connect(lp).connect(out).connect(place).connect(panner).connect(ctx.destination);
    const oscs = [];
    for (const [f, level] of spec.notes) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = spec.wave;
      o.detune.value = detune;
      o.frequency.setValueAtTime(f * 0.8, t);
      o.frequency.exponentialRampToValueAtTime(f, t + spec.attack + 0.03);
      g.gain.value = level;
      o.connect(g).connect(shaper);
      o.start(t);
      oscs.push([o, f]);
    }
    // The air: a rough flutter on the reeds and a hiss through the bells.
    const extra = [];
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = spec.flutter[0];
    depth.gain.value = spec.flutter[1];
    lfo.connect(depth);
    for (const [o] of oscs) depth.connect(o.frequency);
    lfo.start(t);
    extra.push(lfo);
    if (spec.sweep) {
      // The klaxon's growl: the whole chord swings up and down.
      const swing = ctx.createOscillator();
      for (const [o, f] of oscs) {
        const by = ctx.createGain();
        by.gain.value = f * spec.sweep[1];
        swing.connect(by).connect(o.frequency);
      }
      swing.frequency.value = spec.sweep[0];
      swing.start(t);
      extra.push(swing);
    }
    if (spec.air) {
      const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const air = ctx.createBufferSource();
      const band = ctx.createBiquadFilter();
      const ag = ctx.createGain();
      air.buffer = buf;
      air.loop = true;
      band.type = "bandpass";
      band.frequency.value = 3200;
      band.Q.value = 0.8;
      ag.gain.value = spec.air;
      air.connect(band).connect(ag).connect(out);
      air.start(t);
      extra.push(air);
    }
    hornNodes.set(voice, { out, place, panner, oscs, extra, at: t });
    return;
  }
  const node = hornNodes.get(voice);
  if (!node) return;
  hornNodes.delete(voice);
  const { out, oscs, extra, at } = node;
  const end = Math.max(t, at + 0.35);
  out.gain.cancelScheduledValues(end);
  out.gain.setValueAtTime(HORN_LEVEL, end);
  out.gain.exponentialRampToValueAtTime(0.0001, end + 0.14);
  for (const [o, f] of oscs) {
    o.frequency.setValueAtTime(f, end);
    o.frequency.exponentialRampToValueAtTime(f * 0.9, end + 0.14);
    o.stop(end + 0.2);
  }
  for (const n of extra) n.stop(end + 0.2);
}

// Move a sounding horn: louder and nearer the middle as its truck comes close,
// bent in pitch as it goes by.
function hornPlace(voice, { gain, pan, detune } = {}) {
  const node = hornNodes.get(voice);
  if (!node || !ctx) return;
  const t = ctx.currentTime;
  if (gain !== undefined) node.place.gain.setTargetAtTime(gain, t, 0.05);
  if (pan !== undefined) node.panner.pan.setTargetAtTime(pan, t, 0.05);
  if (detune !== undefined) for (const [o] of node.oscs) o.detune.setTargetAtTime(detune, t, 0.05);
}

export const sfx = {
  // Two blasts on a whistle: a short one, then a longer one.
  whistle: () => {
    blast(0, 0.16);
    blast(0.26, 0.34);
  },
  got: () => {
    marimba(0, 1319);
    marimba(0.085, 1976);
  },
  callback: () => [660, 830, 990, 1320].forEach((f, i) => tone(f, { at: i * 0.07, dur: 0.12, type: "triangle" })),
  bad: () => tone(180, { dur: 0.3, type: "sawtooth", slide: 0.6 }),
  crash: () => {
    noise({ dur: 0.35 });
    tone(90, { dur: 0.3, type: "sine", gain: 0.3, slide: 0.5 });
  },
  complaint: () => {
    tone(880, { dur: 0.12, type: "sine", gain: 0.12 });
    tone(660, { at: 0.13, dur: 0.18, type: "sine", gain: 0.12 });
  },
  good: () => tone(740, { dur: 0.16, type: "triangle", slide: 1.3 }),
  scrape: (k = 1) => scrape(Math.max(0, Math.min(1, k))),
  spray: (on) => hold("jet", !!on),
  mist: (on) => hold("mist", !!on),
  // A stink cloud gone: a soft puff and a bright little chime.
  fresh: () => {
    burst(0, 0.25, { type: "highpass", freq: 3000, gain: 0.25 });
    [1320, 1760].forEach((f, i) => tone(f, { at: 0.05 + i * 0.07, dur: 0.14, type: "sine", gain: 0.1 }));
  },
  thunk: () => thunk(),
  unclog: () => unclog(),
  dump: () => tone(300, { dur: 0.6, type: "sawtooth", gain: 0.05, slide: 0.3 }),
  horn: (on, where) => horn(!!on, where),
  hornPlace,
  hornOn: (voice = 0) => hornNodes.has(voice),
  // A player takes a seat: a quick rising arpeggio with a sparkle on top.
  join: () => {
    [392, 523, 659, 784].forEach((f, i) => tone(f, { at: i * 0.06, dur: 0.14, type: "square", gain: 0.05 }));
    [1568, 2093].forEach((f, i) => tone(f, { at: 0.26 + i * 0.07, dur: 0.22, type: "triangle", gain: 0.06 }));
  },
  // A player leaves: the same notes falling, the last one sagging away.
  leave: () => [659, 523, 392].forEach((f, i) => tone(f, { at: i * 0.08, dur: i === 2 ? 0.4 : 0.14, type: "square", gain: 0.05, slide: i === 2 ? 0.5 : 0 })),
  tick: () => tone(440, { dur: 0.1, type: "sine", gain: 0.15 }),
  go: () => tone(880, { dur: 0.35, type: "sine", gain: 0.15 }),
  end: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, { at: i * 0.12, dur: 0.25, type: "triangle", gain: 0.1 })),
};
