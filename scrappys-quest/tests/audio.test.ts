import { describe, expect, test } from 'vitest';

import { parseBar, parseChords, parseDrumLane } from '../src/audio/notation';
import { SONGS } from '../src/audio/songs';

describe('songs', () => {
  test.each(Object.values(SONGS).map((song) => [song.name, song] as const))('%s parses and lines up', (_, song) => {
    expect(song.bassBars).toHaveLength(song.leadBars.length);
    expect(song.chords).toHaveLength(song.leadBars.length);
    for (const bar of [...song.leadBars, ...song.bassBars]) expect(() => parseBar(bar)).not.toThrow();
    for (const bar of song.chords) expect(() => parseChords(bar)).not.toThrow();
    for (const lane of Object.values(song.drums)) expect(() => parseDrumLane(lane)).not.toThrow();
  });
});
