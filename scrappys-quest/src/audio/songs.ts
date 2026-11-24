// Original songs, in the notation from notation.ts. Each loops forever.

export type LeadVoice = 'marimba' | 'pluck' | 'brass';

export interface Song {
  name: string;
  bpm: number;
  lead: LeadVoice;
  leadBars: string[];
  bassBars: string[];
  chords: string[];
  drums: { kick: string; snare: string; hat: string };
}

const octaves = (low: string, high: string) => `${low} . ${high} . ${low} . ${high} . ${low} . ${high} . ${low} . ${high} .`;
const drive = (low: string, high: string) =>
  `${low} . ${low} ${high} ${low} . ${low} ${high} ${low} . ${low} ${high} ${low} . ${low} ${high}`;
const funk = (root: string, high: string, fifth: string, seventh: string) =>
  `${root} . . ${root} . . ${high} . ${root} . . ${root} . ${fifth} ${seventh} .`;

const title: Song = {
  name: 'Curbside Rumble',
  bpm: 132,
  lead: 'brass',
  leadBars: [
    'G4 . B4 . D5 . G5 . F#5 . D5 . B4 . D5 .',
    'A4 . D5 . F#5 . A5 . G5 . F#5 . E5 . D5 .',
    'E5 - . . G5 . B5 . A5 . G5 . E5 . . .',
    'C5 . E5 . G5 . C6 . B5 . A5 . G5 . E5 .',
    'B5 - . . A5 . G5 . D5 . G5 . B5 . D6 .',
    'C6 - . . B5 . A5 . F#5 . A5 . D6 . . .',
    'E6 . D6 . C6 . B5 . A5 . G5 . E5 . G5 .',
    'F#5 - - . A5 - - . D6 - - - . . . .',
  ],
  bassBars: [octaves('G2', 'G3'), octaves('D2', 'D3'), octaves('E2', 'E3'), octaves('C2', 'C3'), octaves('G2', 'G3'), octaves('D2', 'D3'), octaves('C2', 'C3'), octaves('D2', 'D3')],
  chords: ['G', 'D', 'Em', 'C', 'G', 'D', 'C', 'D'],
  drums: { kick: 'k...k...k...k...', snare: '....s.......s...', hat: 'h.h.h.h.h.h.h.h.' },
};

// Stage 1: a sneaky night-walk groove in A minor.
const nightWalk: Song = {
  name: 'Night Walk',
  bpm: 118,
  lead: 'pluck',
  leadBars: [
    'A4 . . C5 . . E5 . D5 . C5 . A4 . . .',
    'D5 . . F5 . . A5 . G5 . F5 . D5 . . .',
    'E5 . . G5 . . A5 . C6 . B5 . A5 . G5 .',
    'G#4 . . B4 . . E5 . D5 . B4 . G#4 . . .',
    'A5 . A5 . G5 . E5 . . . C5 . D5 . E5 .',
    'F5 . F5 . E5 . D5 . . . A4 . C5 . D5 .',
    'E5 . C5 . A4 . C5 . E5 . A5 . G5 . E5 .',
    'E5 - - . D5 - - . B4 - - - . . . .',
  ],
  bassBars: [
    funk('A2', 'A3', 'E2', 'G2'),
    funk('D2', 'D3', 'A2', 'C3'),
    funk('A2', 'A3', 'E2', 'G2'),
    funk('E2', 'E3', 'B2', 'D3'),
    funk('A2', 'A3', 'E2', 'G2'),
    funk('D2', 'D3', 'A2', 'C3'),
    funk('A2', 'A3', 'E2', 'G2'),
    funk('E2', 'E3', 'B2', 'D3'),
  ],
  chords: ['Am', 'Dm', 'Am', 'E', 'Am', 'Dm', 'Am', 'E'],
  drums: { kick: 'k.....k.k.......', snare: '....s.......s...', hat: '.hh..hh..hh..hh.' },
};

// Stage 2: a bouncy move-out-weekend boogie in C major.
const bulkDay: Song = {
  name: 'Bulk Day Boogie',
  bpm: 132,
  lead: 'marimba',
  leadBars: [
    'C5 . E5 . G5 . E5 . A5 . G5 . E5 . C5 .',
    'F5 . A5 . C6 . A5 . G5 . F5 . E5 . D5 .',
    'E5 . G5 . C6 . G5 . E5 . G5 . A5 . G5 .',
    'D5 . G5 . B5 . G5 . D5 . F5 . E5 . D5 .',
    'C6 . . . G5 . . . E5 . G5 . C6 . E6 .',
    'F6 . . . C6 . . . A5 . C6 . F6 . E6 .',
    'D6 . B5 . G5 . B5 . D6 . F6 . E6 . D6 .',
    'C6 - - . G5 - - . C6 - - - . . . .',
  ],
  bassBars: [octaves('C2', 'C3'), octaves('F2', 'F3'), octaves('C2', 'C3'), octaves('G2', 'G3'), octaves('C2', 'C3'), octaves('F2', 'F3'), octaves('G2', 'G3'), octaves('C2', 'C3')],
  chords: ['C', 'F', 'C', 'G', 'C', 'F', 'G', 'C'],
  drums: { kick: 'k...k...k...k...', snare: '....s.......s.s.', hat: 'h.hhh.hhh.hhh.hh' },
};

// Stage 3: a determined last-stop march in D minor.
const compactorYard: Song = {
  name: 'Compactor Yard',
  bpm: 138,
  lead: 'brass',
  leadBars: [
    'D5 . F5 . A5 . F5 . D5 . . . A4 . D5 .',
    'C5 . E5 . G5 . E5 . C5 . . . G4 . C5 .',
    'Bb4 . D5 . F5 . Bb5 . A5 . G5 . F5 . D5 .',
    'A4 - . . C#5 - . . E5 - . . A5 . . .',
    'F5 . A5 . D6 . A5 . F5 . A5 . D6 . F6 .',
    'E6 - . . C6 . G5 . E5 - . . G5 . C6 .',
    'D6 . Bb5 . F5 . D6 . C6 . Bb5 . A5 . G5 .',
    'A5 - - . E5 - - . A4 - - - . . . .',
  ],
  bassBars: [drive('D2', 'D3'), drive('C2', 'C3'), drive('Bb1', 'Bb2'), drive('A1', 'A2'), drive('D2', 'D3'), drive('C2', 'C3'), drive('Bb1', 'Bb2'), drive('A1', 'A2')],
  chords: ['Dm', 'C', 'Bb', 'A', 'Dm', 'C', 'Bb', 'A'],
  drums: { kick: 'k..k..k.k..k..k.', snare: '....s.......s...', hat: 'h.h.h.h.h.h.h.h.' },
};

// Every boss: fast and dramatic in E minor, but never scary.
const showdown: Song = {
  name: 'Big Trash Showdown',
  bpm: 152,
  lead: 'brass',
  leadBars: [
    'E5 . E5 . G5 . E5 . B5 . A5 . G5 . F#5 .',
    'E5 . E5 . G5 . E5 . C6 . B5 . A5 . G5 .',
    'F#5 . F#5 . A5 . F#5 . D6 . C6 . B5 . A5 .',
    'B5 - . . A5 - . . F#5 - . . D#5 . . .',
    'E6 . . . B5 . . . G5 . B5 . E6 . G6 .',
    'E6 . . . C6 . . . G5 . C6 . E6 . G6 .',
    'F#6 . . . D6 . . . A5 . D6 . F#6 . A6 .',
    'B5 - - . D#6 - - . F#6 - - - . . . .',
  ],
  bassBars: [drive('E2', 'E3'), drive('C2', 'C3'), drive('D2', 'D3'), drive('B1', 'B2'), drive('E2', 'E3'), drive('C2', 'C3'), drive('D2', 'D3'), drive('B1', 'B2')],
  chords: ['Em', 'C', 'D', 'B', 'Em', 'C', 'D', 'B'],
  drums: { kick: 'k.k.k.k.k.k.k.k.', snare: '....s.......s...', hat: 'hhhhhhhhhhhhhhhh' },
};

// Ally Headquarters: an easygoing shuffle while you sort your gear.
const yardShuffle: Song = {
  name: 'Yard Shuffle',
  bpm: 104,
  lead: 'marimba',
  leadBars: [
    'E5 . . G5 . . A5 . G5 . E5 . D5 . . .',
    'C5 . . E5 . . G5 . A5 - - . G5 . . .',
    'F5 . . A5 . . C6 . A5 . G5 . F5 . . .',
    'E5 - - . . . D5 . E5 . G5 . . . . .',
    'E5 . . G5 . . A5 . C6 . A5 . G5 . . .',
    'A5 . . G5 . . E5 . D5 - - . C5 . . .',
    'D5 . . F5 . . A5 . G5 . F5 . D5 . . .',
    'C5 - - . E5 - - . C5 - - - . . . .',
  ],
  bassBars: [octaves('C2', 'C3'), octaves('A1', 'A2'), octaves('F2', 'F3'), octaves('G2', 'G3'), octaves('C2', 'C3'), octaves('A1', 'A2'), octaves('D2', 'D3'), octaves('G2', 'G3')],
  chords: ['C', 'Am', 'F', 'G', 'C', 'Am', 'Dm', 'G'],
  drums: { kick: 'k.......k.......', snare: '....s.......s...', hat: 'h.h.h.h.h.h.h.h.' },
};

// The Chute Tunnels: curious and echoey, still friendly.
const chuteEcho: Song = {
  name: 'Chute Echo',
  bpm: 112,
  lead: 'pluck',
  leadBars: [
    'D5 . . F5 . . A5 . . . G5 . F5 . . .',
    'E5 . . G5 . . C6 . . . A5 . G5 . . .',
    'D5 . . F5 . . A5 . D6 . C6 . A5 . . .',
    'C#5 - - . . . E5 . A5 - - - . . . .',
    'D5 . F5 . A5 . F5 . D5 . F5 . A5 . C6 .',
    'Bb4 . D5 . F5 . D5 . Bb4 . D5 . F5 . A5 .',
    'G4 . Bb4 . D5 . G5 . F5 . E5 . D5 . C#5 .',
    'D5 - - - . . A4 . D5 - - - . . . .',
  ],
  bassBars: [drive('D2', 'D3'), drive('C2', 'C3'), drive('D2', 'D3'), drive('A1', 'A2'), drive('D2', 'D3'), drive('Bb1', 'Bb2'), drive('G1', 'G2'), drive('A1', 'A2')],
  chords: ['Dm', 'C', 'Dm', 'A', 'Dm', 'Bb', 'Gm', 'A'],
  drums: { kick: 'k.....k...k.....', snare: '........s.......', hat: '..h...h...h...h.' },
};

// Pinecone Point: a bright campfire stomp.
const pineStomp: Song = {
  name: 'Pinecone Stomp',
  bpm: 126,
  lead: 'brass',
  leadBars: [
    'G4 . B4 . D5 . . . B4 . D5 . G5 . . .',
    'C5 . E5 . G5 . . . E5 . G5 . C6 . . .',
    'D5 . F#5 . A5 . . . F#5 . A5 . D6 . . .',
    'B5 - - . A5 . G5 . D5 - - - . . . .',
    'G5 . . G5 . . A5 . B5 . . . G5 . . .',
    'E5 . . E5 . . G5 . C6 . . . B5 . . .',
    'A5 . . G5 . . F#5 . E5 . D5 . . . . .',
    'G5 - - - . . D5 . G5 - - - . . . .',
  ],
  bassBars: [octaves('G2', 'G3'), octaves('C2', 'C3'), octaves('D2', 'D3'), octaves('G2', 'G3'), octaves('G2', 'G3'), octaves('C2', 'C3'), octaves('D2', 'D3'), octaves('G2', 'G3')],
  chords: ['G', 'C', 'D', 'G', 'G', 'C', 'D', 'G'],
  drums: { kick: 'k...k...k...k...', snare: '....s.......s.s.', hat: 'h.hhh.hhh.hhh.hh' },
};

export const SONGS = { title, yard: yardShuffle, maple: nightWalk, bulk: bulkDay, tunnels: chuteEcho, pine: pineStomp, compactor: compactorYard, boss: showdown } as const;
export type SongName = keyof typeof SONGS;
