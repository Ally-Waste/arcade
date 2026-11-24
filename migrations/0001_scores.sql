-- The arcade's shared leaderboards: one row per submitted score, for every game and board. Players are anonymous:
-- three-letter initials only, no names, emails or addresses. worker/leaderboard.js reads and writes it; each game
-- says what its boards are in games/<slug>/leaderboard.config.js.
--
-- score is what the board shows; sort_key is what it sorts by, smallest first (the score where lower wins, such as
-- a time, and its negative where higher wins), so every board ranks with one query on one index. Ties go to the
-- earlier score (the lower id). details is a small flat JSON object shown beside the score (never ranked on).
-- client_id comes from the game, so a retried post is stored once.
CREATE TABLE scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game TEXT NOT NULL,
  board TEXT NOT NULL,
  name TEXT NOT NULL,
  score REAL NOT NULL,
  sort_key REAL NOT NULL,
  details TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details) AND length(details) <= 512),
  client_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX scores_rank ON scores (game, board, sort_key, id);
CREATE UNIQUE INDEX scores_client ON scores (game, client_id);
