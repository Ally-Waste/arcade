import { Music } from "./music.js";

const SCENES = {
  ready: "title",
  countdown: "run",
  running: "run",
  paused: "paused",
  over: "over",
};

export class GameAudio {
  constructor(muted = false) {
    this.muted = muted;
    this.context = null;
    this.music = null;
    this.unlockedBy = null;
    this.nextStep = 0;
    this.noiseBuffer = null;
    // Chrome's first AudioContext in a browser blocks the main thread for
    // about 120 ms while it queries the output device, which stalled the
    // Play click. Enumerating devices at load runs that query off the main
    // thread, so the context unlock() creates on Play costs about 1 ms.
    navigator.mediaDevices?.enumerateDevices?.().catch(() => {});
  }
  // Call from a user gesture. Creates the context on the first one, and
  // resumes it when the browser has suspended it, or iOS has "interrupted" it
  // for a call, Control Center or backgrounding. `source` names the event, for
  // the measure card.
  unlock(source) {
    try {
      if (!this.context) {
        this.context = new (window.AudioContext || window.webkitAudioContext)();
        this.music = new Music(this.context, this.context.destination);
        this.context.addEventListener("statechange", () => {
          if (this.context.state === "interrupted" && !document.hidden)
            this.context.resume().catch(() => {});
        });
      }
      if (source) this.unlockedBy = source;
      if (this.context.state !== "running")
        this.context.resume().catch(() => {});
    } catch {}
  }
  // A hidden tab stops all sound; showing it again resumes what was playing.
  setHidden(hidden) {
    if (!this.context) return;
    (hidden ? this.context.suspend() : this.context.resume()).catch(() => {});
  }
  tone(freq, duration = 0.1, type = "sine", volume = 0.08, delay = 0, endFreq) {
    if (this.muted || !this.context || this.context.state !== "running") return;
    const at = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(freq, at);
    if (endFreq)
      oscillator.frequency.exponentialRampToValueAtTime(endFreq, at + duration);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.009);
    gain.gain.exponentialRampToValueAtTime(0.001, at + duration);
    oscillator.connect(gain).connect(this.context.destination);
    oscillator.start(at);
    oscillator.stop(at + duration + 0.02);
  }
  noise(duration, volume, cutoff = 900, delay = 0) {
    if (this.muted || !this.context || this.context.state !== "running") return;
    if (!this.noiseBuffer) {
      this.noiseBuffer = this.context.createBuffer(
        1,
        this.context.sampleRate,
        this.context.sampleRate,
      );
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const at = this.context.currentTime + delay;
    const source = this.context.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = this.context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = cutoff;
    filter.Q.value = 0.6;
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, at + duration);
    source.connect(filter).connect(gain).connect(this.context.destination);
    source.start(at);
    source.stop(at + duration + 0.02);
  }
  effect(type) {
    if (type === "pull") {
      this.noise(0.28, 0.055, 1800);
      this.tone(180, 0.3, "sine", 0.018, 0, 440);
    }
    if (type === "pickup") {
      this.noise(0.12, 0.075, 1400);
      this.tone(740, 0.09, "sine", 0.08);
      this.tone(1110, 0.16, "sine", 0.05, 0.055);
    }
    if (type === "jump") this.tone(210, 0.19, "triangle", 0.07, 0, 580);
    if (type === "slide") {
      this.noise(0.35, 0.055, 700);
      this.tone(350, 0.15, "triangle", 0.035, 0, 100);
    }
    if (type === "hit") this.tone(120, 0.3, "sawtooth", 0.045, 0, 40);
    if (type === "near") this.tone(660, 0.09, "square", 0.04, 0, 990);
    if (type === "magnet")
      [523, 659, 784, 1047].forEach((f, i) =>
        this.tone(f, 0.2, "sine", 0.07, i * 0.07),
      );
    if (type === "service")
      [659, 880, 1318].forEach((f, i) =>
        this.tone(f, 0.24, "sine", 0.055, i * 0.09),
      );
    if (type === "over" && !this.music?.buffers.sting)
      [392, 330, 262].forEach((f, i) =>
        this.tone(f, 0.3, "triangle", 0.1, i * 0.12),
      );
  }
  // Runs every frame. Music plays only once the context runs, which needs a
  // user gesture, so nothing loads before the player's first tap or key.
  update(time, state, grounded = true, level = 0) {
    if (this.context?.state === "running")
      this.music?.update(SCENES[state], level, this.muted);
    if (state !== "running") {
      this.nextStep = time;
      return;
    }
    if (grounded && time > this.nextStep) {
      this.nextStep = time + 0.32;
      this.noise(0.045, 0.022, 500);
    }
  }
}
