// The AudioWorklet module: the engine and tyres run here, off the main thread, sample by sample. A third processor
// taps the master output so a scripted drive can record what the page plays.
import { EngineVoice, TyreVoice } from "./voices.js";

const param = (name, defaultValue = 0) => ({ name, defaultValue, automationRate: "k-rate" });

function voiceProcessor(Voice, names, defaults = {}) {
  return class extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return names.map((n) => param(n, defaults[n]));
    }
    constructor() {
      super();
      this.voice = new Voice(sampleRate);
      this.params = Object.fromEntries(names.map((n) => [n, defaults[n] ?? 0]));
    }
    process(inputs, outputs, parameters) {
      const out = outputs[0];
      for (const n of names) this.params[n] = parameters[n][0];
      this.voice.render(out[0], out[0].length, this.params);
      for (let c = 1; c < out.length; c++) out[c].set(out[0]);
      return true;
    }
  };
}

registerProcessor("junk-engine", voiceProcessor(EngineVoice, ["rpm", "load", "boost", "strain"], { rpm: 650 }));
registerProcessor("junk-tyres", voiceProcessor(TyreVoice, ["slip", "speed"]));

// Posts the stereo input in half-second chunks while recording.
registerProcessor(
  "junk-tap",
  class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.on = false;
      this.chunk = [];
      this.port.onmessage = (e) => {
        this.on = e.data === "start";
        if (!this.on) this.flush();
      };
    }
    flush() {
      if (!this.chunk.length) return;
      const n = this.chunk.reduce((s, c) => s + c[0].length, 0);
      const l = new Float32Array(n);
      const r = new Float32Array(n);
      let at = 0;
      for (const [a, b] of this.chunk) {
        l.set(a, at);
        r.set(b, at);
        at += a.length;
      }
      this.chunk = [];
      this.port.postMessage([l, r], [l.buffer, r.buffer]);
    }
    process(inputs) {
      const input = inputs[0];
      if (this.on && input.length) {
        this.chunk.push([input[0].slice(), (input[1] ?? input[0]).slice()]);
        if (this.chunk.length * input[0].length >= sampleRate / 2) this.flush();
      }
      return true;
    }
  },
);
