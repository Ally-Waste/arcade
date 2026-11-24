export type Details = Record<string, number | boolean | string>;
export interface BoardSettings { order?: "asc" | "desc"; size?: number }
export interface LeaderboardConfig {
  boards: Record<string, BoardSettings>;
  check(board: string, score: { score: number; details: Details }): { score: number; details?: Details } | { error: string };
}
export const BOARD_SIZE: number;
export const SLUG: RegExp;
export const DETAILS_MAX: number;
export const BLOCKED_INITIALS: Set<string>;
export function cleanInitials(text: unknown): string;
export function isAllowedName(name: unknown): boolean;
export function sortKey(order: "asc" | "desc", score: number): number;
export function boardOf(config: LeaderboardConfig, board: string): { order: "asc" | "desc"; size: number } | null;
export function checkDetails(details: unknown): { details: Details } | { error: string };
export function checkScore(config: LeaderboardConfig, board: string, body: unknown): { entry: { name: string; score: number; details: Details } } | { error: string };
