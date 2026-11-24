// Route Rush's page script is classic, so this module hands it the arcade's shared leaderboard client on
// window.routeRushLeaderboard, in the row shape the page draws: { id, rank, initials, score, bins, level, day }.
import { createLeaderboard } from "@arcade/leaderboard/client";
import config from "./leaderboard.config.js";

const boards = createLeaderboard({ game: "route-rush", config });
const toRow = (e) => ({ id: e.rank, rank: e.rank, initials: e.name, score: e.score, bins: e.details?.bins, level: e.details?.level, day: e.at?.slice(0, 10) });

window.routeRushLeaderboard = {
  async fetch(mode) {
    const { entries, shared } = await boards.board(mode).fetch();
    return { rows: entries.map(toRow), shared };
  },
  async submit(mode, { initials, score, bins, level }) {
    const { rank, entries, shared, error } = await boards.board(mode).submit({ name: initials, score, details: { bins, level } });
    return { rank, rows: entries.map(toRow), shared, error };
  },
};
window.dispatchEvent(new Event("route-rush-leaderboard"));
