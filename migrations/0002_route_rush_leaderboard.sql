-- Route Rush's leaderboard. scores: one row per accepted run, initials only; ip_hash is a salted hash used only to
-- rate-limit submits. used_tokens: each signed run scores once. attempts: submits in the last minute, per ip_hash.
-- rules holds the board's fixed name, so scores survive rules changes.
CREATE TABLE route_rush_scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  mode TEXT NOT NULL,
  rules TEXT NOT NULL,
  initials TEXT NOT NULL,
  score INTEGER NOT NULL,
  bins INTEGER NOT NULL,
  level INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  ip_hash TEXT NOT NULL
);
CREATE INDEX route_rush_scores_all_time ON route_rush_scores (mode, rules, score DESC);

CREATE TABLE route_rush_used_tokens (
  nonce TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);

CREATE TABLE route_rush_attempts (
  ip_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX route_rush_attempts_ip ON route_rush_attempts (ip_hash, created_at);
