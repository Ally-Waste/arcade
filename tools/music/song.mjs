import { SR, rng, stereo, reverb, pingPong, limit, midi, onePoleHP } from "./dsp.mjs";
import * as inst from "./instruments.mjs";

// A song is plain data:
//   { bpm, bars, tail, loop?, limit?, seed, auto: { name: curve }, master,
//     tracks: [{ name, voice, line?, opts?, gain, pan?, hp?, sidechain?, reverb?, delay?, trigger?,
//                events: [{ bar, step, len, note | notes, vel, ...voiceParams }] }] }
// Positions are bars and 16th steps; render() turns them into seconds.
// A `loop` song renders exactly `bars` long and is periodic: note tails past
// the end wrap to the start, and filters, effects and the limiter run over
// two passes with the second kept, so the end feeds the start.

const db = (x) => 20 * Math.log10(Math.max(x, 1e-9));

export const timing = (bpm) => {
  const step = 60 / bpm / 4;
  return { step, bar: step * 16 };
};

export const loopSamples = (bpm, bars) => Math.round(bars * timing(bpm).bar * SR);

// Piecewise curve over bar positions. Values interpolate geometrically when
// `log` is set (filter cutoffs) and linearly otherwise.
export function curve(points, { log = true } = {}) {
  return (bar) => {
    if (bar <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      const [b1, v1] = points[i];
      const [b0, v0] = points[i - 1];
      if (bar <= b1) {
        const x = (bar - b0) / (b1 - b0 || 1);
        return log ? v0 * (v1 / v0) ** x : v0 + (v1 - v0) * x;
      }
    }
    return points[points.length - 1][1];
  };
}

function sidechain(times, n, { release = 0.3 } = {}) {
  const env = new Float32Array(n).fill(1);
  const sorted = [...times].sort((a, b) => a - b);
  for (let k = 0; k < sorted.length; k++) {
    const s0 = Math.round(sorted[k] * SR);
    const s1 = k + 1 < sorted.length ? Math.round(sorted[k + 1] * SR) : n;
    for (let i = Math.max(0, s0); i < Math.min(s1, n); i++) {
      const d = (i - s0) / SR;
      const duck = d < 0.005 ? d / 0.005 : (1 - Math.min(1, (d - 0.005) / release)) ** 2;
      env[i] = 1 - duck;
    }
  }
  return env;
}

// Runs `fn` over two back-to-back copies of a periodic buffer and keeps the
// second copy, so stateful processing starts in its steady state.
function steady(buf, fn) {
  const n = buf[0].length;
  const twice = buf.map((ch) => {
    const d = new Float32Array(2 * n);
    d.set(ch);
    d.set(ch, n);
    return d;
  });
  const out = fn(twice) ?? twice;
  return out.map((ch) => ch.slice(n));
}

// `only` renders a subset of tracks (a stem) while every trigger track still
// drives the sidechain, so stems pump exactly as the full mix does.
export function render(song, { only } = {}) {
  const { step, bar } = timing(song.bpm);
  const loop = !!song.loop;
  const n = loop ? loopSamples(song.bpm, song.bars) : Math.round((song.bars * bar + (song.tail ?? 0)) * SR);
  const fx = (buf, f) => (loop ? steady(buf, f) : (f(buf) ?? buf));
  const master = stereo(n);
  const sendR = stereo(n);
  const sendD = stereo(n);
  const toSec = (e) => (e.bar * 16 + e.step) * step;
  const triggers = song.tracks.filter((t) => t.trigger).flatMap((t) => t.events.map(toSec));
  if (loop) triggers.push(...triggers.map((t) => t - n / SR));
  const sc = sidechain(triggers, n, song.sidechain);
  const report = [];
  song.tracks.forEach((track, ti) => {
    if (only && !only.includes(track.name)) return;
    let buf = stereo(n);
    buf.wrap = loop;
    const ctx = {
      rand: rng((song.seed ?? 1) * 7919 + ti * 104729),
      auto: (name, sec) => song.auto?.[name]?.(sec / bar),
    };
    const events = track.events.map((e) => ({
      ...e,
      t: toSec(e),
      dur: (e.len ?? 1) * step,
      vel: e.vel ?? 1,
      midi: e.note === undefined ? undefined : midi(e.note),
      notes: e.notes?.map(midi),
    }));
    if (track.line) inst[track.voice](buf, events, ctx, track.opts);
    else for (const ev of events) inst[track.voice](buf, ev, ctx);
    if (track.hp) buf = fx(buf, (b) => onePoleHP(b, track.hp));
    const pan = track.pan ?? 0;
    const gl = track.gain * Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
    const gr = track.gain * Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
    const depth = track.sidechain ?? 0;
    let sq = 0;
    let pk = 0;
    for (let i = 0; i < n; i++) {
      const g = 1 - depth * (1 - sc[i]);
      const l = buf[0][i] * gl * g;
      const r = buf[1][i] * gr * g;
      master[0][i] += l;
      master[1][i] += r;
      sq += l * l + r * r;
      pk = Math.max(pk, Math.abs(l), Math.abs(r));
      if (track.reverb) {
        sendR[0][i] += l * track.reverb;
        sendR[1][i] += r * track.reverb;
      }
      if (track.delay) {
        sendD[0][i] += l * track.delay;
        sendD[1][i] += r * track.delay;
      }
    }
    if (process.env.MUSIC_REPORT) report.push({ track: track.name, rmsDb: db(Math.sqrt(sq / (2 * n))), peakDb: db(pk) });
  });
  const wetR = fx(sendR, (b) => reverb(b, song.reverb));
  const wetD = fx(sendD, (b) => pingPong(b, { time: step * 3, ...song.delay }));
  const mg = song.master ?? 1;
  for (let c = 0; c < 2; c++)
    for (let i = 0; i < n; i++) master[c][i] = (master[c][i] + wetR[c][i] + wetD[c][i]) * mg;
  if (process.env.MUSIC_REPORT) {
    let pk = 0;
    for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(master[0][i]), Math.abs(master[1][i]));
    report.push({ track: "MASTER pre-limit", rmsDb: 0, peakDb: db(pk) });
    console.table(report.map((r) => ({ ...r, rmsDb: +r.rmsDb.toFixed(1), peakDb: +r.peakDb.toFixed(1) })));
  }
  if (song.limit === false) return master;
  return fx(master, (b) => limit(b));
}

// Pattern helpers used by the arrangements.
export const ev = (bar, step, len, pitch, vel = 1, extra = {}) =>
  Array.isArray(pitch) ? { bar, step, len, notes: pitch, vel, ...extra } : { bar, step, len, note: pitch, vel, ...extra };

// Phrase notation for melodies: "step:len:note[:vowel]" tokens per bar.
export function phrase(bar, text, vel = 1, extra = {}) {
  return text
    .trim()
    .split(/\s+/)
    .map((tok) => {
      const [s, l, note, vowel] = tok.split(":");
      return { bar, step: +s, len: +l, note, vel, ...(vowel ? { vowel } : {}), ...extra };
    });
}
