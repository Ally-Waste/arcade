import {
  STEPS_PER_BAR,
  parseBar,
  parseChords,
  parseDrumLane,
  type ChordEvent,
  type NoteEvent,
} from './notation';
import type { LeadVoice, Song } from './songs';
import type { Synth } from './synth';

const LOOKAHEAD_S = 0.15;
const TICK_MS = 25;
const FADE_S = 0.6;

interface ParsedSong {
  song: Song;
  stepSeconds: number;
  lead: NoteEvent[][];
  bass: NoteEvent[][];
  chords: ChordEvent[][];
  kick: number[];
  snare: number[];
  hat: number[];
}

function parse(song: Song): ParsedSong {
  return {
    song,
    stepSeconds: 60 / song.bpm / 4,
    lead: song.leadBars.map(parseBar),
    bass: song.bassBars.map(parseBar),
    chords: song.chords.map(parseChords),
    kick: parseDrumLane(song.drums.kick),
    snare: parseDrumLane(song.drums.snare),
    hat: parseDrumLane(song.drums.hat),
  };
}

// Plays one looping song at a time on a lookahead scheduler, crossfading between songs.
export class MusicPlayer {
  private current?: { parsed: ParsedSong; gain: GainNode; step: number; nextTime: number };
  private timer?: ReturnType<typeof setInterval>;

  constructor(private synth: Synth) {}

  play(song: Song) {
    if (this.current?.parsed.song === song) return;
    this.fadeOutCurrent();
    const gain = this.synth.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, this.synth.now);
    gain.gain.exponentialRampToValueAtTime(1, this.synth.now + FADE_S);
    gain.connect(this.synth.music);
    this.current = { parsed: parse(song), gain, step: 0, nextTime: this.synth.now + 0.1 };
    this.timer ??= setInterval(() => this.tick(), TICK_MS);
  }

  stop() {
    this.fadeOutCurrent();
    this.current = undefined;
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  private fadeOutCurrent() {
    const old = this.current?.gain;
    if (!old) return;
    old.gain.cancelScheduledValues(this.synth.now);
    old.gain.setValueAtTime(old.gain.value, this.synth.now);
    old.gain.exponentialRampToValueAtTime(0.0001, this.synth.now + FADE_S);
    setTimeout(() => old.disconnect(), FADE_S * 1000 + 200);
  }

  private tick() {
    const playing = this.current;
    if (!playing || this.synth.ctx.state !== 'running') return;
    const { parsed } = playing;
    const totalSteps = parsed.lead.length * STEPS_PER_BAR;
    // After a pause (hidden tab), skip ahead instead of firing a burst of old notes.
    if (playing.nextTime < this.synth.now - 0.2) playing.nextTime = this.synth.now + 0.05;
    while (playing.nextTime < this.synth.now + LOOKAHEAD_S) {
      this.scheduleStep(parsed, playing.gain, playing.step, playing.nextTime);
      playing.nextTime += parsed.stepSeconds;
      playing.step = (playing.step + 1) % totalSteps;
    }
  }

  private scheduleStep(parsed: ParsedSong, bus: GainNode, step: number, t: number) {
    const bar = Math.floor(step / STEPS_PER_BAR);
    const inBar = step % STEPS_PER_BAR;
    const s = this.synth;
    const len = (steps: number) => steps * parsed.stepSeconds;

    for (const note of parsed.lead[bar] ?? []) {
      if (note.step === inBar) leadVoice(s, bus, parsed.song.lead, note.freq, t, len(note.steps));
    }
    for (const note of parsed.bass[bar] ?? []) {
      if (note.step !== inBar) continue;
      s.tone(bus, {
        wave: parsed.song.lead === 'marimba' ? 'triangle' : 'square',
        freq: note.freq,
        time: t,
        decay: Math.min(len(note.steps), 0.35) + 0.08,
        gain: 0.22,
        filter: { type: 'lowpass', freq: 520 },
      });
    }
    for (const chord of parsed.chords[bar] ?? []) {
      if (chord.step !== inBar) continue;
      for (const freq of chord.freqs) {
        for (const detune of [-7, 7]) {
          s.tone(bus, {
            wave: 'sawtooth',
            freq,
            time: t,
            attack: 0.25,
            decay: len(chord.steps),
            gain: 0.022,
            detune,
            filter: { type: 'lowpass', freq: 950 },
            reverb: 0.3,
          });
        }
      }
    }
    if (parsed.kick.includes(inBar)) s.tone(bus, { wave: 'sine', freq: 150, freqEnd: 45, time: t, decay: 0.2, gain: 0.55 });
    if (parsed.snare.includes(inBar)) {
      s.noise(bus, { time: t, decay: 0.14, gain: 0.2, filter: { type: 'bandpass', freq: 1900, q: 0.8 }, reverb: 0.15 });
      s.tone(bus, { wave: 'triangle', freq: 190, time: t, decay: 0.08, gain: 0.12 });
    }
    if (parsed.hat.includes(inBar)) {
      s.noise(bus, { time: t, decay: 0.03, gain: 0.06, filter: { type: 'highpass', freq: 8000 } });
    }
  }
}

function leadVoice(s: Synth, bus: AudioNode, voice: LeadVoice, freq: number, t: number, length: number) {
  switch (voice) {
    case 'marimba':
      s.tone(bus, { wave: 'sine', freq, time: t, decay: 0.45, gain: 0.2, reverb: 0.3 });
      s.tone(bus, { wave: 'sine', freq: freq * 4, time: t, decay: 0.06, gain: 0.05 });
      break;
    case 'pluck':
      s.tone(bus, { wave: 'triangle', freq, time: t, decay: 0.25 + length * 0.6, gain: 0.16, reverb: 0.2 });
      s.tone(bus, { wave: 'square', freq, time: t, decay: 0.12, gain: 0.035, filter: { type: 'lowpass', freq: 2600 } });
      break;
    case 'brass':
      s.tone(bus, {
        wave: 'sawtooth',
        freq,
        time: t,
        attack: 0.02,
        decay: length + 0.1,
        gain: 0.09,
        filter: { type: 'lowpass', freq: 900, freqEnd: 2600, q: 2 },
        vibrato: length > 0.3 ? { depth: 4, rate: 6 } : undefined,
        reverb: 0.2,
      });
      break;
  }
}
