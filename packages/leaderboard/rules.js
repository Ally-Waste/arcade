// What every leaderboard in the arcade agrees on, whatever the game: how a board and a player are named, what extra
// details a score may carry, and how a score sorts. The worker and every game's client import this one file, so the
// two can never disagree. A game adds its own checks (score range, rounding, its details) in its
// games/<slug>/leaderboard.config.js; see this package's README.

// The rows a board shows, unless the game's config says otherwise.
export const BOARD_SIZE = 10;
// A board or game slug: lowercase letters, digits and dashes.
export const SLUG = /^[a-z0-9-]{1,32}$/;
// details is shown beside the score, so it is kept small and free of free text.
export const DETAILS_MAX = 512; // bytes of JSON
const DETAIL_KEY = /^[a-zA-Z][a-zA-Z0-9]{0,31}$/;
const DETAIL_TEXT = /^[a-z0-9-]{1,32}$/;
const DETAIL_KEYS = 8;

// Arcade initials go up on a screen at a booth, so the obvious offensive three-letter combos are refused.
export const BLOCKED_INITIALS = new Set(
  "ASS CUM CUK COC COK CNT DIC DIK DCK FAG FAP FCK FKU FUC FUK FUQ FKN HOE JIZ KKK KUM KYS NAZ NGA NGR NIG PIS SEX SHT SLT SUK TIT TWT VAG WTF XXX".split(" "),
);

// Typed text → what an initials entry shows: uppercase letters only, at most three.
export const cleanInitials = (text) => String(text ?? "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);

export const isAllowedName = (name) => typeof name === "string" && /^[A-Z]{3}$/.test(name) && !BLOCKED_INITIALS.has(name);

// The number a board sorts by, smallest first: the score on a board where lower wins (a time), its negative where
// higher wins (points). Ties go to the earlier score.
export const sortKey = (order, score) => (order === "desc" ? -score : score);

// The board's own settings with the defaults filled in.
export const boardOf = (config, board) => {
  const b = SLUG.test(board ?? "") && Object.hasOwn(config?.boards ?? {}, board) ? config.boards[board] : null;
  return b && { order: b.order === "desc" ? "desc" : "asc", size: b.size ?? BOARD_SIZE };
};

// details: a flat object of at most 8 short keys whose values are finite numbers, booleans or slug-like strings
// (a class, a course), at most 512 bytes as JSON. Anything else could put free text on a public screen.
export function checkDetails(details) {
  if (details === undefined || details === null) return { details: {} };
  if (typeof details !== "object" || Array.isArray(details)) return { error: "details must be an object" };
  const entries = Object.entries(details);
  if (entries.length > DETAIL_KEYS) return { error: `details may have at most ${DETAIL_KEYS} keys` };
  for (const [k, v] of entries) {
    if (!DETAIL_KEY.test(k)) return { error: `details key ${JSON.stringify(k).slice(0, 40)} is not allowed` };
    const ok = (typeof v === "number" && Number.isFinite(v)) || typeof v === "boolean" || (typeof v === "string" && DETAIL_TEXT.test(v));
    if (!ok) return { error: `details.${k} must be a number, a boolean or a short slug` };
  }
  if (new TextEncoder().encode(JSON.stringify(details)).length > DETAILS_MAX) return { error: "details are too large" };
  return { details: { ...details } };
}

// A whole submission, as both the client (before sending) and the worker (before storing) see it. body:
// { name, score, details }; config: the game's leaderboard config. Returns { entry: { name, score, details } } with
// the game's rounding applied, or { error } saying what is wrong.
export function checkScore(config, board, body) {
  if (!boardOf(config, board)) return { error: "no such board" };
  const name = typeof body?.name === "string" ? body.name.toUpperCase() : "";
  if (!/^[A-Z]{3}$/.test(name)) return { error: "initials must be three letters" };
  if (!isAllowedName(name)) return { error: "pick different initials" };
  if (typeof body.score !== "number" || !Number.isFinite(body.score)) return { error: "score must be a number" };
  const shared = checkDetails(body.details);
  if (shared.error) return shared;
  const game = config.check(board, { score: body.score, details: shared.details });
  if (game?.error) return { error: game.error };
  if (!game || !Number.isFinite(game.score)) return { error: "score refused" };
  const again = checkDetails(game.details ?? {});
  if (again.error) return again;
  return { entry: { name, score: game.score, details: again.details } };
}
