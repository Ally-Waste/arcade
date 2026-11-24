// What counts as a run worth a place on the leaderboard. The game checks it before submitting and the worker checks it
// again before storing, so both import this one file and can never disagree.

export const BOARD_SIZE = 10;

// Arcade initials go up on a screen at a booth, so the obvious offensive three-letter combos are refused.
export const BLOCKED_INITIALS = new Set(
  "ASS CUM CUK COC COK CNT DIC DIK DCK FAG FAP FCK FKU FUC FUK FUQ FKN HOE JIZ KKK KUM KYS NAZ NGA NGR NIG PIS SEX SHT SLT SUK TIT TWT VAG WTF XXX".split(" "),
);

export const isAllowedInitials = (initials) => typeof initials === "string" && /^[A-Z]{3}$/.test(initials) && !BLOCKED_INITIALS.has(initials);

const round2 = (x) => Math.round(x * 100) / 100;

const intIn = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;

// body: { initials, time, safety, infractions } as submitted. Returns { run } with the initials uppercased and the
// time rounded to hundredths, or { error } saying what is wrong. A 30 s floor keeps out runs no one could drive.
// Safety is 100 exactly when there were no tickets, so a run claiming otherwise did not come from the game.
export function checkRun(body) {
  const initials = typeof body?.initials === "string" ? body.initials.toUpperCase() : "";
  if (!/^[A-Z]{3}$/.test(initials)) return { error: "initials must be three letters" };
  if (!isAllowedInitials(initials)) return { error: "pick different initials" };
  const { time, safety, infractions } = body;
  if (!Number.isFinite(time) || time < 30 || time > 3600) return { error: "time must be 30–3600 s" };
  if (!intIn(safety, 0, 100)) return { error: "safety must be 0–100" };
  if (!intIn(infractions, 0, 999)) return { error: "infractions must be 0–999" };
  if ((safety === 100) !== (infractions === 0)) return { error: "safety is 100 only with no infractions" };
  return { run: { initials, time: round2(time), safety, infractions } };
}
