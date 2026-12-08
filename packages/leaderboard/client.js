// A game's leaderboard as the browser sees it: the arcade's shared board from the worker when it answers, otherwise a
// board kept in this browser's localStorage (the Vite dev server has no worker, and a booth can lose its network).
// Either way the caller gets the same shape, with `shared` saying which board it is. A score that could only be kept
// locally is sent again, once, the next time the shared board answers, so an offline booth catches up.
//
//   import { createLeaderboard } from "@arcade/leaderboard/client";
//   import config from "../leaderboard.config.js";
//   const board = createLeaderboard({ game: "junk-run", config }).board("main");
//   const { entries, shared } = await board.fetch();
//   const { rank, entries } = await board.submit({ name: "ABC", score: 107.5, details: { infractions: 3 } });
import { boardOf, checkScore, sortKey } from "./rules.js";

export { cleanInitials, isAllowedName } from "./rules.js";

const TIMEOUT = 5000; // ms: past this a hung request gives way to the local board

const isEntry = (e) => typeof e?.name === "string" && Number.isFinite(e.score);
const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export function createLeaderboard({ game, config, api = "/api/leaderboard", fetch = globalThis.fetch, storage = globalThis.localStorage }) {
  return {
    board(name = "main") {
      const settings = boardOf(config, name);
      if (!settings) throw new Error(`${game} has no leaderboard board ${name}`);
      const url = `${api}/${game}/${name}`;
      const key = `arcade-lb:${game}:${name}`;
      const ranked = (a, b) => sortKey(settings.order, a.score) - sortKey(settings.order, b.score);

      async function request(init) {
        if (typeof fetch !== "function") throw new Error("no fetch");
        const response = await fetch(url, { ...init, signal: globalThis.AbortSignal?.timeout?.(TIMEOUT) });
        const data = await response.json().catch(() => null);
        if (response.status === 400) return { refused: data?.error ?? "refused" };
        if (!response.ok || !Array.isArray(data?.entries)) throw new Error(`leaderboard ${response.status}`);
        return { ...data, entries: data.entries.filter(isEntry) };
      }
      const post = (entry, clientId) =>
        request({
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ ...entry, clientId }),
        });
      function load() {
        try {
          const entries = JSON.parse(storage.getItem(key));
          return Array.isArray(entries) ? entries.filter(isEntry) : [];
        } catch {
          return [];
        }
      }
      function save(entries) {
        try {
          storage.setItem(key, JSON.stringify(entries));
        } catch {}
      }
      // Scores kept only here go up once the shared board answers; a refused one is not tried again.
      async function sync() {
        const local = load();
        if (!local.some((e) => e.pending)) return;
        for (const e of local.filter((x) => x.pending)) {
          try {
            await post({ name: e.name, score: e.score, details: e.details }, e.clientId);
            delete e.pending;
          } catch {
            return save(local);
          }
        }
        save(local);
      }
      const local = (entries) => entries.map(({ pending, clientId, ...e }, i) => ({ ...e, rank: i + 1 }));

      return {
        order: settings.order,
        size: settings.size,
        // Whether a score would make a board holding these entries: a free place, or better than its last.
        qualifies(entries, score) {
          if (entries.length < settings.size) return true;
          const worst = Math.max(...entries.map((e) => sortKey(settings.order, e.score)));
          return sortKey(settings.order, score) < worst;
        },
        // { entries, shared }
        async fetch() {
          try {
            const data = await request({ headers: { Accept: "application/json" } });
            if (data.refused) throw new Error(data.refused);
            sync().catch(() => {});
            return { entries: data.entries, shared: true };
          } catch {
            return { entries: local(load().slice(0, settings.size)), shared: false };
          }
        },
        // score: { name, score, details }. Returns { rank, entries, shared }. A score the rules refuse is not stored
        // anywhere: rank is null and error says why, with the board as it stands.
        async submit(score) {
          const { entry, error } = checkScore(config, name, score);
          if (error) return { ...(await this.fetch()), rank: null, error };
          const clientId = newId();
          try {
            const data = await post(entry, clientId);
            if (data.refused) return { ...(await this.fetch()), rank: null, error: data.refused };
            return { rank: data.rank, entries: data.entries, shared: true };
          } catch {
            // Only the top scores are kept locally, so one worse than all of them ranks just past the board.
            const board = load().sort(ranked);
            const at = board.filter((e) => ranked(e, entry) <= 0).length;
            const kept = { ...entry, at: new Date().toISOString(), clientId, pending: true };
            board.splice(at, 0, kept);
            save(board.slice(0, settings.size).concat(board.slice(settings.size).filter((e) => e.pending)));
            return { rank: at + 1, entries: local(board.slice(0, settings.size)), shared: false };
          }
        },
      };
    },
  };
}
