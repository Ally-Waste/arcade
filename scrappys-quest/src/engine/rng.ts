// mulberry32. The state is a plain number so it lives inside saved game state.
export function nextRandom(state: number): { value: number; state: number } {
  const next = (state + 0x6d2b79f5) | 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, state: next };
}

export interface Rng {
  state: number;
}

export function random(rng: Rng): number {
  const { value, state } = nextRandom(rng.state);
  rng.state = state;
  return value;
}

export function randomInt(rng: Rng, maxExclusive: number): number {
  return Math.floor(random(rng) * maxExclusive);
}

export function shuffle<T>(rng: Rng, items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(rng, i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

export function pick<T>(rng: Rng, items: readonly T[]): T {
  const item = items[randomInt(rng, items.length)];
  if (item === undefined) throw new Error('pick from empty list');
  return item;
}

export function range(rng: Rng, min: number, max: number): number {
  return min + random(rng) * (max - min);
}

export function rollInt(rng: Rng, min: number, max: number): number {
  return min + randomInt(rng, max - min + 1);
}

// Picks by weight; entries with weight 0 are never picked.
export function weighted<T>(rng: Rng, items: readonly { weight: number; value: T }[]): T {
  const total = items.reduce((sum, i) => sum + i.weight, 0);
  let roll = random(rng) * total;
  for (const item of items) {
    roll -= item.weight;
    if (roll < 0) return item.value;
  }
  const last = items[items.length - 1];
  if (!last) throw new Error('weighted pick from empty list');
  return last.value;
}
