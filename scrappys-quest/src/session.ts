import type { Character, World } from './engine/types';

// The one in-memory session all scenes share.
export const session: {
  character?: Character;
  // Index into the save list.
  slot: number;
  world?: World;
} = { slot: -1 };
