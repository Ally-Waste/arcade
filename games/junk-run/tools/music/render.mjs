// Renders Junk Run's music and encodes it for the browser.
//   npm run junk-run:music [-- --out DIR]
// Writes games/junk-run/src/audio/music/<track>.ogg and .m4a for every track in src/audio/music-tracks.js, the WAVs
// to tools/.cache/junk-run-music/, and two listening files to --out (default: the WAV folder): title-loop.mp3, the
// title loop twice, and music-run.mp3, the stems as one shift plays them.
import { mkdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { writeWav, SR, stereo, powerDown, limit } from "../../../../tools/music/dsp.mjs";
import * as mover from "./mover.mjs";
import { TRACKS, STEMS, PAD, RATE, loopSamples, stemGains } from "../../src/audio/music-tracks.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../..");
const args = process.argv.slice(2);
const outFlag = args.indexOf("--out");
const wavDir = join(root, "tools/.cache/junk-run-music");
const outDir = outFlag >= 0 ? resolve(args[outFlag + 1]) : wavDir;
const assetDir = resolve(here, "../../src/audio/music");
const ffmpeg = process.env.FFMPEG ?? "ffmpeg";
for (const dir of [wavDir, assetDir, outDir]) mkdirSync(dir, { recursive: true });
if (SR !== RATE) throw new Error(`renderer runs at ${SR} Hz but the game expects ${RATE} Hz`);

// Opus for Chrome and Firefox; HE-AAC in MP4 for Safari. aac_at takes the profile by number, and 4 is HE-AAC.
const BITRATE = { title: 48, base: 40, lift: 40, full: 40, tension: 32, checkpoint: 48, ahead: 48, finish: 48, result: 48 };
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

const mp3 = (buf, name) => {
  const wav = join(wavDir, `${name}.wav`);
  writeWav(wav, buf);
  execFileSync(ffmpeg, ["-y", "-v", "error", "-i", wav, "-codec:a", "libmp3lame", "-b:a", "192k", join(outDir, `${name}.mp3`)]);
};

const started = performance.now();
const title = mover.title();
const stems = mover.stems();
const stings = { checkpoint: mover.checkpoint(), ahead: mover.ahead(), finish: mover.finish(), result: mover.result() };
for (const [name, buf] of [["title", title], ...STEMS.map((s) => [s, stems[s]])])
  if (buf[0].length !== loopSamples(TRACKS[name].bars)) throw new Error(`${name} is ${buf[0].length} samples, expected ${loopSamples(TRACKS[name].bars)}`);

// The title and the summed stems peak at the same ceiling, so the whole gameplay mix and the title play at one
// level. The stings sit 3 dB under it, because they play over the stems.
scale(title, CEILING / peak([title]));
const stemScale = CEILING / peak([sum(STEMS.map((s) => stems[s]))]);
STEMS.forEach((s) => scale(stems[s], stemScale));
for (const buf of Object.values(stings)) scale(buf, (CEILING * 0.7) / peak([buf]));

const sizes = {};
sizes.title = encode("title", padLoop(title));
for (const s of STEMS) sizes[s] = encode(s, padLoop(stems[s]));
for (const [name, buf] of Object.entries(stings)) sizes[name] = encode(name, buf);
const total = (fmt) => Object.values(sizes).reduce((a, s) => a + s[fmt], 0);
console.table(Object.fromEntries(Object.entries(sizes).map(([k, v]) => [k, { oggKB: +(v.ogg / 1024).toFixed(1), m4aKB: +(v.m4a / 1024).toFixed(1) }])));
console.log(`total: ogg ${(total("ogg") / 1024).toFixed(1)} KB, m4a ${(total("m4a") / 1024).toFixed(1)} KB`);

// Listening files, built from the encoded Opus so they carry the game's codec.
const files = Object.fromEntries(Object.keys(TRACKS).map((k) => [k, decode(join(assetDir, `${k}.ogg`))]));
const p = Math.round(PAD * SR);
const loopRead = (name, i) => {
  const n = loopSamples(TRACKS[name].bars);
  const j = p + (((i % n) + n) % n);
  return [files[name][0][j], files[name][1][j]];
};

const twice = stereo(2 * loopSamples(TRACKS.title.bars));
for (let i = 0; i < twice[0].length; i++) [twice[0][i], twice[1][i]] = loopRead("title", i);
mp3(twice, "title-loop");

// A run in music only: intensity climbs to 0.8 over 50 s, a stop's sting every 12 s, the tension layer for the last
// leg from 62 s, the finish sting and the power-down at 72 s, and the result sting.
const length = Math.round(80 * SR);
const run = stereo(length);
const over = 72;
let gains = stemGains(0);
const k = 1 - Math.exp(-1 / (0.25 * SR));
for (let i = 0; i < Math.round((over + 1.2) * SR); i++) {
  const t = i / SR;
  const want = stemGains(Math.min(0.8, (t / 50) * 0.8), t > 62 ? 1 : 0);
  gains = gains.map((g, s) => g + (want[s] - g) * k);
  STEMS.forEach((s, j) => {
    const [l, r] = loopRead(s, i);
    run[0][i] += l * gains[j];
    run[1][i] += r * gains[j];
  });
}
powerDown(run, over, 1.15, 1);
const place = (name, at, gain = 1) => {
  const s0 = Math.round(at * SR);
  for (let i = 0; i < files[name][0].length && s0 + i < length; i++) {
    run[0][s0 + i] += files[name][0][i] * gain;
    run[1][s0 + i] += files[name][1][i] * gain;
  }
};
[["checkpoint", 12], ["ahead", 24], ["checkpoint", 36], ["ahead", 48], ["ahead", 60], ["finish", over - 0.4]].forEach(([name, at]) => place(name, at));
place("result", over + 1.2);
limit(run);
mp3(run, "music-run");
console.log(`rendered in ${((performance.now() - started) / 1000).toFixed(1)} s`);
