import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { applyHandoff, readHandoff, toBase64Url } from '../src/handoff';

const live = readFileSync(new URL('./fixtures/save-2026-10-29.json', import.meta.url), 'utf8');

function memory(start: Record<string, string> = {}) {
  const data = new Map(Object.entries(start));
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
}

describe('saves handed over from quest.allywaste.com', () => {
  test('a save in the live format comes through the link intact', () => {
    const hash = `#import=${toBase64Url(JSON.stringify({ characters: live, audio: '{"music":false,"sfx":true}' }))}`;
    const data = readHandoff(hash);
    const store = memory();
    applyHandoff(data!, store);
    expect(JSON.parse(store.data.get('long-haul:characters:v1')!)).toEqual(JSON.parse(live));
    expect(store.data.get('long-haul:audio:v1')).toBe('{"music":false,"sfx":true}');
  });

  test("characters already here stay, nobody is added twice, and sound settings here win", () => {
    const [mine] = JSON.parse(live);
    const other = { ...mine, name: 'Other' };
    const store = memory({ 'long-haul:characters:v1': JSON.stringify([mine]), 'long-haul:audio:v1': '{"music":true,"sfx":false}' });
    applyHandoff({ characters: JSON.stringify([mine, other]), audio: '{"music":false,"sfx":true}' }, store);
    applyHandoff({ characters: JSON.stringify([other]) }, store);
    expect(JSON.parse(store.data.get('long-haul:characters:v1')!).map((c: { name: string }) => c.name)).toEqual([mine.name, 'Other']);
    expect(store.data.get('long-haul:audio:v1')).toBe('{"music":true,"sfx":false}');
  });

  test('anything else in the fragment is ignored', () => {
    expect(readHandoff('')).toBeNull();
    expect(readHandoff('#debug')).toBeNull();
    expect(readHandoff('#import=not-base64-json')).toBeNull();
  });
});
