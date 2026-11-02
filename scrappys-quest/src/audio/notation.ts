// A small text notation for the music. A bar is 16 sixteenth-note steps separated by spaces:
// a note name ("C5", "F#4", "Bb3") starts a note, "-" holds the previous note, "." is a rest.
// Chords are names like "C", "Am", "Bb" per bar, or two per bar ("F G") for half-bar changes.
// Drum lanes are 16 characters: any letter is a hit, "." is silence.

export const STEPS_PER_BAR = 16;

const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function parseNote(name: string): { pitchClass: number; octave: number } {
  const match = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!match) throw new Error(`Bad note "${name}"`);
  const [, letter, accidental, octave] = match;
  const base = SEMITONES[letter as string] as number;
  const shift = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
  return { pitchClass: base + shift, octave: Number(octave) };
}

export function noteFrequency(name: string): number {
  const { pitchClass, octave } = parseNote(name);
  const midi = 12 * (octave + 1) + pitchClass;
  return 440 * 2 ** ((midi - 69) / 12);
}

export interface NoteEvent {
  step: number;
  freq: number;
  steps: number;
}

export function parseBar(bar: string): NoteEvent[] {
  const tokens = bar.trim().split(/\s+/);
  if (tokens.length !== STEPS_PER_BAR) throw new Error(`Bar has ${tokens.length} steps, not 16: "${bar}"`);
  const events: NoteEvent[] = [];
  tokens.forEach((token, step) => {
    if (token === '.') return;
    if (token === '-') {
      const last = events[events.length - 1];
      if (!last || last.step + last.steps !== step) throw new Error(`Hold with nothing to hold: "${bar}"`);
      last.steps += 1;
      return;
    }
    events.push({ step, freq: noteFrequency(token), steps: 1 });
  });
  return events;
}

// Triad voiced around the third octave for pads.
export function chordFrequencies(name: string): number[] {
  const match = /^([A-G][#b]?)(m?)$/.exec(name);
  if (!match) throw new Error(`Bad chord "${name}"`);
  const [, root, minor] = match;
  const rootFreq = noteFrequency(`${root as string}3`);
  const third = minor ? 3 : 4;
  return [0, third, 7, 12].map((semis) => rootFreq * 2 ** (semis / 12));
}

export interface ChordEvent {
  step: number;
  steps: number;
  freqs: number[];
}

export function parseChords(bar: string): ChordEvent[] {
  const names = bar.trim().split(/\s+/);
  if (names.length !== 1 && names.length !== 2) throw new Error(`Use one or two chords per bar: "${bar}"`);
  const length = STEPS_PER_BAR / names.length;
  return names.map((name, i) => ({ step: i * length, steps: length, freqs: chordFrequencies(name) }));
}

export function parseDrumLane(lane: string): number[] {
  if (lane.length !== STEPS_PER_BAR) throw new Error(`Drum lane must be 16 steps: "${lane}"`);
  return [...lane].flatMap((c, step) => (c === '.' ? [] : [step]));
}
