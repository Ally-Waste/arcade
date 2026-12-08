// Junk Run's leaderboard (the arcade's shared one; see packages/leaderboard). One board, the fastest road test: the
// time on the stopwatch in seconds, lower first, with the run's safety score and infraction count beside it. Plain
// JavaScript with no browser imports, so the worker loads it as it is.
export default {
  boards: { main: { order: "asc", size: 10 } },
  // A 30 s floor keeps out runs no one could drive. Safety is 100 exactly when there were no infractions, so a run
  // claiming otherwise did not come from the game.
  check(board, { score, details }) {
    if (score < 30 || score > 3600) return { error: "time must be 30–3600 s" };
    const { safety, infractions } = details;
    if (!Number.isInteger(safety) || safety < 0 || safety > 100) return { error: "safety must be 0–100" };
    if (!Number.isInteger(infractions) || infractions < 0 || infractions > 999) return { error: "infractions must be 0–999" };
    if ((safety === 100) !== (infractions === 0)) return { error: "safety is 100 only with no infractions" };
    return { score: Math.round(score * 100) / 100, details: { safety, infractions } };
  },
};
