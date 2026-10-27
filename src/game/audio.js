export class GameAudio {
  constructor(muted = false) {
    this.muted = muted;
    this.context = null;
    this.nextBeat = 0;
    this.beat = 0;
    this.nextStep = 0;
    this.noiseBuffer = null;
    // Chrome's first AudioContext in a browser blocks the main thread for
    // about 120 ms while it queries the output device, which stalled the
    // Play click. Enumerating devices at load runs that query off the main
    // thread, so the context unlock() creates on Play costs about 1 ms.
    navigator.mediaDevices?.enumerateDevices?.().catch(() => {});
  }
  unlock() {
    try {
      this.context ??= new (window.AudioContext || window.webkitAudioContext)();
      if (this.context.state === "suspended")
        this.context.resume().catch(() => {});
    } catch {}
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
    if (type === "over")
      [392, 330, 262].forEach((f, i) =>
        this.tone(f, 0.3, "triangle", 0.1, i * 0.12),
      );
  }
  update(time, running, grounded = true) {
    if (!running) {
      this.nextBeat = time;
      this.nextStep = time;
      return;
    }
    if (grounded && time > this.nextStep) {
      this.nextStep = time + 0.32;
      this.noise(0.045, 0.022, 500);
    }
    if (time > this.nextBeat) {
      this.nextBeat = time + 0.26;
      const notes = [130.81, 130.81, 164.81, 196, 174.61, 174.61, 164.81, 196];
      this.tone(notes[Math.floor(this.beat / 2) % 8], 0.15, "triangle", 0.024);
      if (this.beat % 4 === 0) this.tone(65, 0.12, "sine", 0.045, 0, 35);
      this.beat++;
    }
  }
}
