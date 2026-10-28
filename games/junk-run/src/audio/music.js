// Plays the music for the scene the shift is in. update() runs every frame with the mix from cues.js and acts only
// when the wanted scene differs from the one playing, so repeating a call changes nothing. Tracks load after the
// first unmuted update with a running context, which needs a key press, so nothing downloads before one.
//
//   title      the title loop
//   countdown  the title, closing down behind a low-pass over the three seconds
//   run        the four stems from the go, their gains following intensity and the clock
//   paused     the same stems, ducked behind a low-pass (the scene stays what the pause interrupted)
//   over       the stems slow to a stop like a turntable losing power, then the result sting
// Rank stings play over whatever is running.
import { PAD, STEMS, TRACKS, loopSeconds, stemGains } from "./music-tracks.js";

const urls = import.meta.glob("./music/*.{ogg,m4a}", { query: "?url", import: "default", eager: true });
const urlOf = (name, format) => urls[`./music/${name}.${format}`];

const MUSIC_GAIN = 0.25;
const PAUSE_GAIN = 0.3;
const PAUSE_CUTOFF = 900;
const COUNTDOWN_CUTOFF = 600;
const POWER_DOWN = 1.15;
const STING_GAIN = 0.55;

const opusFirst = () => {
  try {
    return new Audio().canPlayType('audio/ogg; codecs="opus"') === "probably";
  } catch {
    return false;
  }
};

// One-shots lose the decoder's priming silence (HE-AAC leaves about 60 ms), so a sting lands on its event.
function trimLead(context, buffer) {
  const d = buffer.getChannelData(0);
  let i = 0;
  while (i < d.length && i < buffer.sampleRate * 0.2 && Math.abs(d[i]) < 1e-4) i++;
  if (!i) return buffer;
  const out = context.createBuffer(buffer.numberOfChannels, buffer.length - i, buffer.sampleRate);
  for (let c = 0; c < buffer.numberOfChannels; c++) out.copyToChannel(buffer.getChannelData(c).subarray(i), c);
  return out;
}

export class Music {
  // destination: where the music goes. stings: where the rank stings go, beside the music rather than under its duck.
  constructor(context, destination, stings = destination) {
    this.context = context;
    this.bus = context.createGain();
    this.bus.gain.value = 0;
    this.tone = context.createBiquadFilter();
    this.tone.type = "lowpass";
    this.tone.frequency.value = 20000;
    this.bus.connect(this.tone).connect(destination);
    this.stings = context.createGain();
    this.stings.gain.value = STING_GAIN;
    this.stings.connect(stings);
    this.buffers = {};
    this.loading = null;
    this.scene = null;
    this.voices = [];
    this.clock = 0;
    this.targets = {};
  }

  load() {
    this.loading ??= (async () => {
      for (const format of opusFirst() ? ["ogg", "m4a"] : ["m4a", "ogg"]) {
        try {
          await this.fetchTrack("title", format);
          await Promise.all(Object.keys(TRACKS).filter((name) => name !== "title").map((name) => this.fetchTrack(name, format)));
          return;
        } catch {}
      }
    })();
    return this.loading;
  }

  async fetchTrack(name, format) {
    const response = await fetch(urlOf(name, format));
    if (!response.ok) throw new Error(`${name}.${format}: ${response.status}`);
    const buffer = await this.context.decodeAudioData(await response.arrayBuffer());
    this.buffers[name] = TRACKS[name].bars ? buffer : trimLead(this.context, buffer);
  }

  update({ scene, paused, level, tension }, muted) {
    if (!muted) this.load();
    const now = this.context.currentTime;
    const gain = muted ? 0 : paused ? MUSIC_GAIN * PAUSE_GAIN : scene === "countdown" ? MUSIC_GAIN * 0.6 : MUSIC_GAIN;
    this.set(this.bus.gain, "bus", gain, now, scene === "countdown" ? 0.8 : 0.06);
    this.set(this.tone.frequency, "tone", paused ? PAUSE_CUTOFF : scene === "countdown" ? COUNTDOWN_CUTOFF : 20000, now, scene === "countdown" ? 0.9 : 0.06);
    if (scene !== this.scene) this.enter(scene, now);
    if (this.scene === "run")
      stemGains(level, tension).forEach((g, k) => this.voices[k] && this.set(this.voices[k].gain.gain, STEMS[k], g, now, k === 3 ? 0.4 : 0.25));
  }

  sting(name) {
    if (!this.buffers[name]) return;
    const source = this.context.createBufferSource();
    source.buffer = this.buffers[name];
    source.connect(this.stings);
    source.start();
  }

  set(param, key, value, now, tau) {
    if (Math.abs((this.targets[key] ?? -1) - value) < 0.005) return;
    this.targets[key] = value;
    param.setTargetAtTime(value, now, tau);
  }

  enter(want, now) {
    const b = this.buffers;
    if (want === "title" || (want === "countdown" && this.scene !== "title")) {
      if (!b.title) return;
      this.stop(now, 0.3);
      this.clock = now + 0.05;
      this.voices = [this.loop("title", this.clock, 1)];
    } else if (want === "run") {
      if (!STEMS.every((s) => b[s])) return;
      this.stop(now + 0.03, 0.03);
      this.clock = now + 0.03;
      for (const key of STEMS) delete this.targets[key];
      this.voices = STEMS.map((s, k) => this.loop(s, this.clock, k ? 0 : 1));
    } else if (want === "over") {
      if (this.scene === "run") this.powerDown(now);
      else this.stop(now, 0.2);
      if (b.result) this.voices.push(this.once("result", now + (this.scene === "run" ? POWER_DOWN + 0.05 : 0.05)));
    }
    this.scene = want;
  }

  loop(name, when, gain) {
    const voice = this.voice(name, gain);
    voice.source.loop = true;
    voice.source.loopStart = PAD;
    voice.source.loopEnd = PAD + loopSeconds(TRACKS[name].bars);
    voice.source.start(when, PAD);
    return voice;
  }

  once(name, when) {
    const voice = this.voice(name, 1);
    voice.source.start(when);
    return voice;
  }

  voice(name, gain) {
    const source = this.context.createBufferSource();
    source.buffer = this.buffers[name];
    const node = this.context.createGain();
    node.gain.value = gain;
    source.connect(node).connect(this.bus);
    return { name, source, gain: node };
  }

  stop(when, fade) {
    const start = Math.max(this.context.currentTime, when - fade);
    const end = Math.max(when, start + fade);
    for (const { source, gain } of this.voices) {
      gain.gain.cancelScheduledValues(start);
      gain.gain.setValueAtTime(gain.gain.value, start);
      gain.gain.linearRampToValueAtTime(0, end);
      try {
        source.stop(end + 0.01);
      } catch {}
    }
    this.voices = [];
  }

  powerDown(now) {
    for (const { source, gain } of this.voices) {
      source.playbackRate.setValueAtTime(1, now);
      source.playbackRate.linearRampToValueAtTime(0.001, now + POWER_DOWN);
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now + POWER_DOWN - 0.15);
      gain.gain.linearRampToValueAtTime(0, now + POWER_DOWN);
      source.stop(now + POWER_DOWN + 0.02);
    }
  }

  snapshot() {
    return {
      scene: this.scene,
      loaded: Object.keys(this.buffers),
      bus: this.bus.gain.value,
      cutoff: this.tone.frequency.value,
      voices: this.voices.map((v) => ({ name: v.name, gain: +v.gain.gain.value.toFixed(3), rate: v.source.playbackRate.value })),
    };
  }
}
