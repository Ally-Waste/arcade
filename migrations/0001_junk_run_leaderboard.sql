-- Junk Run's shared leaderboard: one row per submitted run, initials only (no names, emails or IPs).
-- time is the stopwatch in seconds; safety (0–100) and infractions (tickets) are shown beside it but never change the
-- order. Ties rank by id, so the earlier run places higher.
CREATE TABLE junk_run_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  initials TEXT NOT NULL,
  time REAL NOT NULL,
  safety INTEGER NOT NULL,
  infractions INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX junk_run_runs_by_time ON junk_run_runs (time, id);
