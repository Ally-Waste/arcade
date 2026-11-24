// A tiny Web Audio synth: buses, a shared reverb, and tone/noise voices that every
// sound effect and instrument is built from. Nothing is sampled; it's all generated.

export interface ToneOptions {
  wave?: OscillatorType;
  freq: number;
  // Glide to this pitch over the note's length.
  freqEnd?: number;
  time: number;
  attack?: number;
  decay: number;
  gain: number;
  detune?: number;
  // Optional lowpass/highpass/bandpass filter on the voice.
  filter?: { type: BiquadFilterType; freq: number; freqEnd?: number; q?: number };
  // Vibrato depth in Hz and rate in Hz.
  vibrato?: { depth: number; rate: number };
  reverb?: number;
}

export interface NoiseOptions {
  time: number;
  attack?: number;
  decay: number;
  gain: number;
  filter: { type: BiquadFilterType; freq: number; freqEnd?: number; q?: number };
  reverb?: number;
}

export class Synth {
  readonly ctx: AudioContext;
  readonly master: GainNode;
  readonly music: GainNode;
  readonly sfx: GainNode;
  private reverbIn: GainNode;
  private noiseBuffer: AudioBuffer;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.ratio.value = 4;
    this.master = ctx.createGain();
    this.master.gain.value = 0.85;
    this.master.connect(compressor).connect(ctx.destination);

    this.music = ctx.createGain();
    this.music.gain.value = 0.32;
    this.music.connect(this.master);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = 0.7;
    this.sfx.connect(this.master);

    const reverb = ctx.createConvolver();
    reverb.buffer = this.impulse(1.8);
    this.reverbIn = ctx.createGain();
    this.reverbIn.connect(reverb).connect(this.master);

    this.noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  get now(): number {
    return this.ctx.currentTime;
  }

  private impulse(seconds: number): AudioBuffer {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(2, length, this.ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
    }
    return buffer;
  }

  private envelope(time: number, attack: number, decay: number, gain: number): GainNode {
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(gain, time + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, time + attack + decay);
    return env;
  }

  private filter(time: number, length: number, opts: NonNullable<ToneOptions['filter']>): BiquadFilterNode {
    const filter = this.ctx.createBiquadFilter();
    filter.type = opts.type;
    filter.Q.value = opts.q ?? 0.8;
    filter.frequency.setValueAtTime(opts.freq, time);
    if (opts.freqEnd) filter.frequency.exponentialRampToValueAtTime(opts.freqEnd, time + length);
    return filter;
  }

  private route(node: AudioNode, bus: AudioNode, reverb = 0) {
    node.connect(bus);
    if (reverb > 0) {
      const send = this.ctx.createGain();
      send.gain.value = reverb;
      node.connect(send).connect(this.reverbIn);
    }
  }

  tone(bus: AudioNode, o: ToneOptions) {
    const attack = o.attack ?? 0.005;
    const length = attack + o.decay;
    const osc = this.ctx.createOscillator();
    osc.type = o.wave ?? 'sine';
    osc.frequency.setValueAtTime(o.freq, o.time);
    if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(o.freqEnd, o.time + length);
    if (o.detune) osc.detune.value = o.detune;
    if (o.vibrato) {
      const lfo = this.ctx.createOscillator();
      const depth = this.ctx.createGain();
      lfo.frequency.value = o.vibrato.rate;
      depth.gain.value = o.vibrato.depth;
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(o.time);
      lfo.stop(o.time + length + 0.05);
    }
    let head: AudioNode = osc;
    if (o.filter) head = osc.connect(this.filter(o.time, length, o.filter));
    const env = this.envelope(o.time, attack, o.decay, o.gain);
    head.connect(env);
    this.route(env, bus, o.reverb);
    osc.start(o.time);
    osc.stop(o.time + length + 0.05);
  }

  noise(bus: AudioNode, o: NoiseOptions) {
    const attack = o.attack ?? 0.002;
    const length = attack + o.decay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = this.filter(o.time, length, o.filter);
    const env = this.envelope(o.time, attack, o.decay, o.gain);
    src.connect(filter).connect(env);
    this.route(env, bus, o.reverb);
    src.start(o.time, Math.random() * 0.5);
    src.stop(o.time + length + 0.05);
  }
}
