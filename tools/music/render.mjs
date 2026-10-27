// Renders the game's music, encodes it for the browser and builds a listening
// demo of one run.
//   npm run music [-- --wav-dir DIR]
// Writes public/assets/audio/<track>.ogg and .m4a for every track in
// src/game/music-tracks.js, and docs/design/audio/demo-run.mp3.
import { mkdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { writeWav, SR, stereo, powerDown, limit } from "./dsp.mjs";
import * as disco from "./disco.mjs";
import { TRACKS, STEMS, PAD, RATE, BAR, loopSamples, stemGains } from "../../src/game/music-tracks.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const wavFlag = args.indexOf("--wav-dir");
const wavDir = wavFlag >= 0 ? resolve(args[wavFlag + 1]) : join(root, "tools/.cache/music");
const assetDir = join(root, "public/assets/audio");
const docDir = join(root, "docs/design/audio");
const ffmpeg = process.env.FFMPEG ?? "ffmpeg";
for (const dir of [wavDir, assetDir, docDir]) mkdirSync(dir, { recursive: true });
if (SR !== RATE) throw new Error(`renderer runs at ${SR} Hz but the game expects ${RATE} Hz`);

// Opus for Chrome, Firefox and Android; HE-AAC in MP4 for Safari. aac_at
// takes the profile by number, and 4 is HE-AAC.
const BITRATE = { title: 48, base: 40, lift: 40, full: 40, sting: 48 };
const CEILING = 0.89;

const peak = (bufs) => {
  let p = 0;
  for (const buf of bufs) for (const ch of buf) for (const v of ch) p = Math.max(p, Math.abs(v));
  return p;
};
const scale = (buf, g) => buf.forEach((ch) => ch.forEach((v, i) => (ch[i] = v * g)));
const sum = (bufs) => {
  const out = stereo(bufs[0][0].length);
  for (const buf of bufs) for (let c = 0; c < 2; c++) for (let i = 0; i < buf[c].length; i++) out[c][i] += buf[c][i];
  return out;
};

// One loop plus PAD seconds of its own end in front and its start behind.
function padLoop(buf) {
  const n = buf[0].length;
  const p = Math.round(PAD * SR);
  return buf.map((ch) => {
    const out = new Float32Array(n + 2 * p);
    out.set(ch.subarray(n - p), 0);
    out.set(ch, p);
    out.set(ch.subarray(0, p), n + p);
    return out;
  });
}

function encode(name, buf) {
  const wav = join(wavDir, `${name}.wav`);
  writeWav(wav, buf);
  const kbps = `${BITRATE[name]}k`;
  const ogg = join(assetDir, `${name}.ogg`);
  const m4a = join(assetDir, `${name}.m4a`);
  execFileSync(ffmpeg, ["-y", "-v", "error", "-i", wav, "-c:a", "libopus", "-b:a", kbps, "-vbr", "on", "-application", "audio", "-map_metadata", "-1", "-fflags", "+bitexact", ogg]);
  execFileSync(ffmpeg, ["-y", "-v", "error", "-i", wav, "-c:a", "aac_at", "-profile:a", "4", "-b:a", kbps, "-map_metadata", "-1", "-movflags", "+faststart", m4a]);
  return { ogg: statSync(ogg).size, m4a: statSync(m4a).size };
}

function decode(path) {
  const raw = execFileSync(ffmpeg, ["-v", "error", "-i", path, "-f", "f32le", "-ac", "2", "-ar", String(SR), "-"], { maxBuffer: 1 << 30 });
  const inter = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  const out = stereo(inter.length / 2);
  for (let i = 0; i < out[0].length; i++) {
    out[0][i] = inter[2 * i];
    out[1][i] = inter[2 * i + 1];
  }
  return out;
}

const started = performance.now();
const title = disco.title();
const stems = disco.stems();
const sting = disco.sting();
for (const [name, buf] of [["title", title], ...STEMS.map((s) => [s, stems[s]])])
  if (buf[0].length !== loopSamples(TRACKS[name].bars)) throw new Error(`${name} is ${buf[0].length} samples, expected ${loopSamples(TRACKS[name].bars)}`);

// Title and the summed stems peak at the same ceiling, so the full gameplay
// mix and the title play at the same level. The sting sits 3 dB under.
scale(title, CEILING / peak([title]));
const stemScale = CEILING / peak([sum(STEMS.map((s) => stems[s]))]);
STEMS.forEach((s) => scale(stems[s], stemScale));
scale(sting, (CEILING * 0.7) / peak([sting]));

const sizes = {};
sizes.title = encode("title", padLoop(title));
for (const s of STEMS) sizes[s] = encode(s, padLoop(stems[s]));
sizes.sting = encode("sting", sting);
const total = (fmt) => Object.values(sizes).reduce((a, s) => a + s[fmt], 0);
console.table(Object.fromEntries(Object.entries(sizes).map(([k, v]) => [k, { oggKB: +(v.ogg / 1024).toFixed(1), m4aKB: +(v.m4a / 1024).toFixed(1) }])));
console.log(`total: ogg ${(total("ogg") / 1024).toFixed(1)} KB, m4a ${(total("m4a") / 1024).toFixed(1)} KB`);

// The demo plays the encoded Opus files the way music.js schedules them:
// 10 s of title, the switch to the stems on the next bar after the countdown
// starts, intensity rising from 0 to 0.8 over 40 s, then game over.
function demo() {
  const files = Object.fromEntries(["title", ...STEMS, "sting"].map((k) => [k, decode(join(assetDir, `${k}.ogg`))]));
  const length = Math.round(60 * SR);
  const out = stereo(length);
  const p = Math.round(PAD * SR);
  const loopRead = (buf, bars, i) => {
    const n = loopSamples(bars);
    return [buf[0][p + (i % n)], buf[1][p + (i % n)]];
  };
  const countdown = 10;
  const switchAt = Math.ceil(countdown / BAR) * BAR;
  const runStart = countdown + 1.95;
  const over = 50.5;
  const tau = 0.25;
  const s0 = Math.round(switchAt * SR);
  let gains = stemGains(0);
  for (let i = 0; i < length; i++) {
    const t = i / SR;
    if (t < switchAt) {
      const [l, r] = loopRead(files.title, TRACKS.title.bars, i);
      out[0][i] = l;
      out[1][i] = r;
      continue;
    }
    if (t >= over) break;
    const level = t < runStart ? 0 : Math.min(0.8, ((t - runStart) / 36) * 0.8);
    const want = stemGains(level);
    gains = gains.map((g, k) => g + (want[k] - g) * (1 - Math.exp(-1 / (tau * SR))));
    STEMS.forEach((s, k) => {
      const [l, r] = loopRead(files[s], TRACKS[s].bars, i - s0);
      out[0][i] += l * gains[k];
      out[1][i] += r * gains[k];
    });
  }
  // Keep a second of stem audio past the game-over point to feed the power-down.
  const tailStart = Math.round(over * SR);
  for (let i = tailStart; i < Math.min(length, tailStart + 2 * SR); i++)
    STEMS.forEach((s, k) => {
      const [l, r] = loopRead(files[s], TRACKS[s].bars, i - s0);
      out[0][i] += l * gains[k];
      out[1][i] += r * gains[k];
    });
  powerDown(out, over, 1.15, 1);
  const stingAt = Math.round((over + 1.2) * SR);
  for (let i = 0; i < files.sting[0].length && stingAt + i < length; i++) {
    out[0][stingAt + i] += files.sting[0][i];
    out[1][stingAt + i] += files.sting[1][i];
  }
  scale(out, 0.9);
  limit(out);
  const wav = join(wavDir, "demo-run.wav");
  writeWav(wav, out);
  execFileSync(ffmpeg, ["-y", "-v", "error", "-i", wav, "-codec:a", "libmp3lame", "-b:a", "192k", join(docDir, "demo-run.mp3")]);
}
demo();
console.log(`rendered in ${((performance.now() - started) / 1000).toFixed(1)} s`);
