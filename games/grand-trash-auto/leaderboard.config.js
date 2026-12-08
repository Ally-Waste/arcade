// Grand Trash Auto's leaderboards (the arcade's shared one; see packages/leaderboard), highest score first:
//  - friendly: one crew's shift, with the yards it hauled, its customers' happiness (0–100) and its bumps.
//  - vs: one team's score from a VS shift, with its colour, whether it won (a draw is a win for both) and the
//    shift's length in seconds, since a 90-second score is not a 3-minute one.
// Plain JavaScript with no browser imports, so the worker loads it as it is. tests/leaderboard.test.js checks the
// lengths and colours here against the game's own.
const TEAMS = ["green", "pink"];
const VS_SECONDS = [90, 120, 180];
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const exactly = (details, keys) => Object.keys(details).length === keys.length && keys.every((k) => k in details);

export default {
  boards: { friendly: { order: "desc", size: 10 }, vs: { order: "desc", size: 10 } },
  check(board, { score, details }) {
    if (!int(score, 0, 100000)) return { error: "score must be a whole number 0–100000" };
    if (board === "friendly") {
      const { yards, happy, bumps } = details;
      if (!exactly(details, ["yards", "happy", "bumps"])) return { error: "details must be yards, happy and bumps" };
      if (!int(yards, 0, 2000)) return { error: "yards must be 0–2000" };
      if (!int(happy, 0, 100)) return { error: "happy must be 0–100" };
      if (!int(bumps, 0, 999)) return { error: "bumps must be 0–999" };
      return { score, details: { yards, happy, bumps } };
    }
    const { team, won, secs } = details;
    if (!exactly(details, ["team", "won", "secs"])) return { error: "details must be team, won and secs" };
    if (!TEAMS.includes(team)) return { error: "team must be green or pink" };
    if (typeof won !== "boolean") return { error: "won must be true or false" };
    if (!VS_SECONDS.includes(secs)) return { error: "secs must be a VS shift length" };
    return { score, details: { team, won, secs } };
  },
};

export { TEAMS as VS_TEAMS, VS_SECONDS };
