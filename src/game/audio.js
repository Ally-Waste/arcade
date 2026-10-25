export class GameAudio {
  constructor(muted = false) {
    this.muted = muted;
    this.context = null;
    this.nextBeat = 0;
    this.beat = 0;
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
  effect(type) {
    if (type === "pickup") {
      this.tone(740, 0.09, "sine", 0.08);
      this.tone(1110, 0.16, "sine", 0.05, 0.055);
    }
    if (type === "jump") this.tone(210, 0.19, "triangle", 0.07, 0, 580);
    if (type === "slide") this.tone(350, 0.15, "triangle", 0.05, 0, 100);
    if (type === "hit") this.tone(120, 0.3, "sawtooth", 0.045, 0, 40);
    if (type === "magnet")
      [523, 659, 784, 1047].forEach((f, i) =>
        this.tone(f, 0.2, "sine", 0.07, i * 0.07),
      );
    if (type === "over")
      [392, 330, 262].forEach((f, i) =>
        this.tone(f, 0.3, "triangle", 0.1, i * 0.12),
      );
  }
  update(time, running) {
    if (!running) {
      this.nextBeat = time;
      return;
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
