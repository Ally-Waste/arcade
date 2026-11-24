// Junk Run's leaderboard, on the arcade's shared one (@arcade/leaderboard): a run's time is its score, and its safety
// score and infraction count ride along as details. This keeps the shape the result card reads: entries of
// { initials, time, safety, infractions, clean }.
import { cleanInitials, createLeaderboard, isAllowedName } from "@arcade/leaderboard/client";
import config from "../leaderboard.config.js";

export { cleanInitials, isAllowedName as isAllowedInitials };

const toRun = (e) => {
  const safety = e.details?.safety ?? 0;
  const infractions = e.details?.infractions ?? 0;
  return { initials: e.name, time: e.score, safety, infractions, clean: infractions === 0, at: e.at };
};
const boardOf = (options) => createLeaderboard({ game: "junk-run", config, ...options }).board("main");

export const qualifies = (entries, time) => boardOf({ fetch: null, storage: null }).qualifies(entries.map((e) => ({ score: e.time })), time);

export async function fetchBoard(options = {}) {
  const { entries, shared } = await boardOf(options).fetch();
  return { entries: entries.map(toRun), shared };
}

// run: { initials, time, safety, infractions }. Returns { rank, entries, shared }, or rank null with error when the
// rules refuse it.
export async function submitRun({ initials, time, safety, infractions }, options = {}) {
  const result = await boardOf(options).submit({ name: initials, score: time, details: { safety, infractions } });
  return { ...result, entries: result.entries.map(toRun) };
}
