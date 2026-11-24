// Saves carried over from quest.allywaste.com, where the game lived before it joined the arcade.
// Browsers keep storage per site, so that site now forwards players here with their saves in the
// URL fragment (#import=…), which is never sent to any server. Imported first in main.ts, so it
// runs before anything reads storage.

// The keys the game saves under (see save.ts and audio/index.ts).
const CHARACTERS = 'long-haul:characters:v1';
const AUDIO = 'long-haul:audio:v1';
const PREFIX = '#import=';

export interface Handoff {
  // The raw saved values from the old site.
  characters?: string;
  audio?: string;
}

export function toBase64Url(text: string): string {
  let bin = '';
  for (const byte of new TextEncoder().encode(text)) bin += String.fromCharCode(byte);
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): string {
  const bin = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
}

export function readHandoff(hash: string): Handoff | null {
  if (!hash.startsWith(PREFIX)) return null;
  try {
    const data = JSON.parse(fromBase64Url(hash.slice(PREFIX.length))) as Handoff;
    return typeof data === 'object' && data ? data : null;
  } catch {
    return null;
  }
}

type SavedCharacter = { name?: string; classId?: string; level?: number; xp?: number };
const sameCharacter = (a: SavedCharacter, b: SavedCharacter) => a.name === b.name && a.classId === b.classId && a.level === b.level && a.xp === b.xp;

// Adds the handed-over characters to the ones already here, skipping any already brought over
// (so following the old link twice doesn't duplicate anyone). An unreadable save keeps what's here.
export function applyHandoff(data: Handoff, storage: Pick<Storage, 'getItem' | 'setItem'>) {
  if (data.characters) {
    const incoming = JSON.parse(data.characters) as SavedCharacter[];
    const here = JSON.parse(storage.getItem(CHARACTERS) ?? '[]') as SavedCharacter[];
    if (Array.isArray(incoming) && Array.isArray(here)) {
      const merged = [...here, ...incoming.filter((c) => !here.some((h) => sameCharacter(h, c)))];
      storage.setItem(CHARACTERS, JSON.stringify(merged));
    }
  }
  // Sound settings only if none were set here yet.
  if (data.audio && !storage.getItem(AUDIO)) storage.setItem(AUDIO, data.audio);
}

if (typeof location !== 'undefined') {
  const data = readHandoff(location.hash);
  if (data) {
    try {
      applyHandoff(data, localStorage);
    } catch {
      // Storage blocked or a bad save: start fresh rather than fail to load.
    }
    // Drop the fragment so a reload or a bookmark doesn't import again.
    history.replaceState(null, '', location.pathname + location.search);
  }
}
