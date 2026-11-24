import type { Details, LeaderboardConfig } from "./rules.js";
export { cleanInitials, isAllowedName } from "./rules.js";
export interface Entry { rank: number; name: string; score: number; details: Details; at: string }
export interface Board {
  order: "asc" | "desc";
  size: number;
  qualifies(entries: { score: number }[], score: number): boolean;
  fetch(): Promise<{ entries: Entry[]; shared: boolean }>;
  submit(score: { name: string; score: number; details?: Details }): Promise<{ rank: number | null; entries: Entry[]; shared: boolean; error?: string }>;
}
export function createLeaderboard(options: {
  game: string;
  config: LeaderboardConfig;
  api?: string;
  fetch?: typeof globalThis.fetch | null;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
}): { board(name?: string): Board };
