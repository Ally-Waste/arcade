// Route Rush's leaderboard (the arcade's shared one; see packages/leaderboard). One board per mode, highest score
// first, with the bins dumped and the level reached beside each. Plain JavaScript with no browser imports, so the
// worker loads it as it is.
export default {
  boards: { demo: { order: "desc", size: 10 }, endless: { order: "desc", size: 10 } },
  // A bin is worth at most 30 points (10 at the top x3 multiplier), so a score can't outrun the bins behind it, and
  // Demo never leaves level 1.
  check(board, { score, details }) {
    const { bins, level } = details ?? {};
    if (!Number.isInteger(score) || score < 1 || score > 100000) return { error: "score must be 1–100000" };
    if (!Number.isInteger(bins) || bins < 1 || bins > 5000) return { error: "bins must be 1–5000" };
    if (!Number.isInteger(level) || level < 1 || level > 500) return { error: "level must be 1–500" };
    if (score > bins * 30) return { error: "more points than those bins can earn" };
    if (board === "demo" && level !== 1) return { error: "demo runs stay on level 1" };
    return { score, details: { bins, level } };
  },
};
