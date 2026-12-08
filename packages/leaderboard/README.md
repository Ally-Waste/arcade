# @arcade/leaderboard

One shared leaderboard database for every game in the arcade. Each game gets as many boards as it likes (one per
course, per class, per mode). Players are anonymous: three-letter initials, nothing else.

## Add a leaderboard to your game

1. **Describe your boards** in `games/<slug>/leaderboard.config.js`. It must be plain JavaScript with no browser
   imports, because the worker loads it as is.

   ```js
   export default {
     // order: "asc" when lower wins (a time), "desc" when higher wins (points). size: rows shown (default 10).
     boards: { main: { order: "desc" }, valet: { order: "desc" } },
     // Runs on the player's browser before sending and on the worker before storing. Return the score as the board
     // should keep it (rounded), plus any details to show beside it, or { error }.
     check(board, { score, details }) {
       if (!Number.isInteger(score) || score < 0 || score > 1e7) return { error: "score out of range" };
       return { score, details: { level: details.level } };
     },
   };
   ```

2. **Register it** with one line in `worker/games.js`. A test fails if a config exists without it.

3. **Use it from the game:**

   ```js
   import { createLeaderboard, cleanInitials } from "@arcade/leaderboard/client";
   import config from "../leaderboard.config.js";

   const board = createLeaderboard({ game: "<slug>", config }).board("main");
   const { entries, shared } = await board.fetch(); // [{ rank, name, score, details, at }]
   if (board.qualifies(entries, score)) {
     const { rank, entries, error } = await board.submit({ name: "ABC", score, details: { level: 3 } });
   }
   ```

   When the API can't be reached (the Vite dev server, a preview, a booth that lost its network), the board quietly
   falls back to one kept in the browser. `shared: false` tells you which board you got. Scores kept that way are
   sent to the shared board the next time it answers.

## What every board shares

- **Names:** three letters A–Z, with offensive combinations refused (`BLOCKED_INITIALS` in `rules.js`). Use
  `cleanInitials` on what the player types.
- **Details:** a flat object of at most 8 keys. Values are numbers, booleans or short lowercase slugs, at most
  512 bytes. No free text, since boards go up on public screens.
- **Ties** go to the earlier score.
- **Limits:** about 30 posts per minute per address. A retried post is only stored once.

## The API

`GET /api/leaderboard/<game>/<board>` returns `{ entries }`. `POST` the same path with
`{ name, score, details, clientId }` returns `{ rank, entries }` (`rank` is null past the top 1000). Errors:
400 refused, 403 from another site, 404 no such board, 413 too large, 429 slow down, 503 no database.

## Database

`migrations/` at the repo root holds the schema: one `scores` table, with a `sort_key` so both orders rank on one
index. Apply new migrations with `npx wrangler d1 migrations apply LEADERBOARD_DB --remote`.

Locally, `npm run dev:worker` serves the built site with a local database.

To remove a score, ask whoever owns the Cloudflare account:

```sh
npx wrangler d1 execute LEADERBOARD_DB --remote --command "DELETE FROM scores WHERE game = 'junk-run' AND name = 'XXX'"
```
