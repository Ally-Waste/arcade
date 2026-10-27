import { BAR, PAD, TRACKS, STEMS, loopSeconds, stemGains } from "./music-tracks.js";

// Music level under the sound effects, and the pause duck (about -10 dB plus a
// low-pass, as if the music moved to the next room).
const MUSIC_GAIN = 0.14;
const PAUSE_GAIN = 0.3;
const PAUSE_CUTOFF = 900;
const POWER_DOWN = 1.15;

const opusFirst = () => {
  try {
    return new Audio().canPlayType('audio/ogg; codecs="opus"') === "probably";
  } catch {
    return false;
  }
};

// Plays the scene the game is in. update() runs every frame with the wanted
// scene ("title", "run", "paused", "over") and the run's intensity, and only
// acts when the wanted scene differs from the one playing, so repeating a call
// changes nothing. Tracks load after the first unmuted update.
export class Music {
  constructor(context, destination) {
    this.context = context;
    this.bus = context.createGain();
    this.bus.gain.value = 0;
    this.tone = context.createBiquadFilter();
    this.tone.type = "lowpass";
    this.tone.frequency.value = 20000;
    this.analyser = context.createAnalyser();
    this.analyser.fftSize = 2048;
    this.bus.connect(this.tone).connect(destination);
    this.tone.connect(this.analyser);
    this.buffers = {};
    this.loading = null;
    this.scene = null;
    this.voices = [];
    this.clock = 0;
    this.targets = {};
  }

  // One format for every track, so the stems share one codec delay. If any
  // track fails in the first format, the whole set loads in the other.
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
    const response = await fetch(`${import.meta.env.BASE_URL}assets/audio/${name}.${format}`);
    if (!response.ok) throw new Error(`${name}.${format}: ${response.status}`);
    this.buffers[name] = await this.context.decodeAudioData(await response.arrayBuffer());
  }

  update(want, level, muted) {
    if (!muted) this.load();
    const now = this.context.currentTime;
    const paused = want === "paused";
    if (paused) want = "run";
    this.set(this.bus.gain, "bus", muted ? 0 : paused ? MUSIC_GAIN * PAUSE_GAIN : MUSIC_GAIN, now, 0.06);
    this.set(this.tone.frequency, "tone", paused ? PAUSE_CUTOFF : 20000, now, 0.06);
    if (want !== this.scene) this.enter(want, now);
    if (this.scene === "run")
      stemGains(level).forEach((g, k) => this.voices[k] && this.set(this.voices[k].gain.gain, STEMS[k], g, now, 0.25));
  }

  // Ramps an AudioParam toward `value` only when the target changes.
  set(param, key, value, now, tau) {
    if (Math.abs((this.targets[key] ?? -1) - value) < 0.005) return;
    this.targets[key] = value;
    param.setTargetAtTime(value, now, tau);
  }

  enter(want, now) {
    const b = this.buffers;
    if (want === "title") {
      if (!b.title) return;
      this.stop(now, 0.3);
      this.clock = now + 0.05;
      this.voices = [this.loop("title", this.clock, 1)];
    } else if (want === "run") {
      if (!STEMS.every((s) => b[s])) return;
      // From the title, switch on its next barline; otherwise start now.
      const when = this.scene === "title" ? this.clock + Math.ceil((now + 0.05 - this.clock) / BAR) * BAR : now + 0.05;
      this.stop(when, 0.02);
      this.clock = when;
      for (const key of STEMS) delete this.targets[key];
      this.voices = STEMS.map((s, k) => this.loop(s, when, k ? 0 : 1));
    } else if (want === "over") {
      if (this.scene === "run") this.powerDown(now);
      else this.stop(now, 0.2);
      if (b.sting) this.voices.push(this.once("sting", now + (this.scene === "run" ? POWER_DOWN + 0.05 : 0.05)));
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

  // Fades every voice out over `fade` seconds ending at `when`, or ending
  // `fade` from now if `when` is sooner, so nothing cuts mid-waveform.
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

  // Slows the stems to a halt like a turntable losing power. They stay in
  // `voices` so a scene change during the power-down fades them out too.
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
    const data = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(data);
    const rms = Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length);
    return {
      scene: this.scene,
      loaded: Object.keys(this.buffers),
      clock: this.clock,
      now: this.context.currentTime,
      bus: this.bus.gain.value,
      cutoff: this.tone.frequency.value,
      voices: this.voices.map((v) => ({ name: v.name, gain: v.gain.gain.value, rate: v.source.playbackRate.value })),
      rmsDb: 20 * Math.log10(Math.max(rms, 1e-9)),
    };
  }
}
