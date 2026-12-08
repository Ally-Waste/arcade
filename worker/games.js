// Every game with a leaderboard, by its slug: one line per game, pointing at its games/<slug>/leaderboard.config.js.
// tests/leaderboard-worker.test.js checks that every config in games/ is listed here under its folder's name.
import junkRun from "../games/junk-run/leaderboard.config.js";
import routeRush from "../games/route-rush/leaderboard.config.js";
import grandTrashAuto from "../games/grand-trash-auto/leaderboard.config.js";

export const LEADERBOARDS = {
  "junk-run": junkRun,
  "route-rush": routeRush,
  "grand-trash-auto": grandTrashAuto,
};
