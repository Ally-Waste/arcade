// Everything drawn over the scene. While driving: the stopwatch, the split at a stop against the personal best for a
// moment, how full the box is and the mph, plus the countdown. Nothing about the driving itself: the examiner keeps
// quiet until the end. Around a run: the pause and the result card, which is the damage report (every infraction
// tallied, the top speed, and the stamp no run escapes) beside the leaderboard; the title is the shell's
// (shell.js). The map credit stays on at all times (ODbL).
import { boxUnits } from "./run.js";
import { formatDelta, formatTime } from "./records.js";
import { INFRACTIONS } from "./safety.js";

const MPH_PER_MS = 2.23694;
export const formatSpeed = (ms) => `${Math.round(ms * MPH_PER_MS)}`;
const formatNumber = (n) => n.toLocaleString("en-US");
const SPLIT_SHOWN = 2.6; // s a split stays up
const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const deltaHtml = (d) => (d === null ? "" : `<span class="delta ${d < 0 ? "ahead" : "behind"}">${formatDelta(d)}</span>`);

// The damage report: each kind of infraction once, with how many, most first.
export function scoresheet(run) {
  const rows = new Map();
  for (const f of run.infractions) {
    const row = rows.get(f.kind) ?? { kind: f.kind, label: INFRACTIONS[f.kind].label, count: 0 };
    row.count++;
    rows.set(f.kind, row);
  }
  return [...rows.values()].sort((a, b) => b.count - a.count);
}

// Why the stamp says what it says, in one line: the worst of what the run did, counted, against what an Ally driver
// does instead ("We bring everyone home safely, every day"). Worst first: hurting people's cars beats breaking the
// rules of the road beats style points. A clean run is still not approved; it is just suspicious.
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const WHY = [
  ["collision", (n) => `${plural(n, "car")} in the rear-view. Ally drivers bring everyone home safely.`],
  ["redLight", (n) => `${plural(n, "red light")} run. Ally drivers stop for every one.`],
  ["building", (n) => `${plural(n, "building")} hit. Ally drivers leave the city standing.`],
  ["sidewalk", () => "Sidewalks are for people. Ally drivers keep off them."],
  ["wrongWay", () => "One way means one way. Ally drivers read the signs."],
  ["cutOff", (n) => `${plural(n, "driver")} cut off. Ally drivers wait their turn.`],
  ["airborne", (n) => `Airborne ${n === 1 ? "once" : `${n} times`}. Ally trucks keep their wheels on the road.`],
  ["speeding", (n, run) => `Top speed ${formatSpeed(run.top ?? 0)} mph. Ally drivers keep to the limit.`],
  ["tailgating", () => "Too close for comfort. Ally drivers leave room to stop."],
  ["skid", () => "Drifting a box truck. Ally drivers keep it straight."],
];
export function verdictLine(run) {
  const counts = {};
  for (const f of run.infractions) counts[f.kind] = (counts[f.kind] ?? 0) + 1;
  const worst = WHY.find(([kind]) => counts[kind]);
  return worst ? worst[1](counts[worst[0]], run) : "Suspiciously clean. Still not approved: we are checking the dashcam.";
}

export function createHud(root) {
  root.insertAdjacentHTML(
    "beforeend",
    `<div class="hud away" data-hud>
      <div class="watch pixel"><span data-watch>0.00</span><div class="split" data-split></div></div>
      <div class="meter" data-meter><i></i></div>
      <div class="speed pixel"><span data-speed>0</span><small>mph</small></div>
      <div class="turn pixel" data-turn hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 19v-6a4 4 0 0 0-4-4H6m5-5L6 9l5 5"/></svg><span></span></div>
      <div class="callout pixel" data-callout></div>
      <div class="tally pixel" data-tally hidden></div>
    </div>
    <div class="paused" data-paused hidden><div class="pixel">II</div><div class="key pixel">Esc</div></div>
    <div class="card" data-card hidden></div>
    <a class="credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors · DataSF · USGS</a>`,
  );
  const $ = (name) => root.querySelector(`[data-${name}]`);
  const hud = $("hud");
  const watch = $("watch");
  const split = $("split");
  const fill = $("meter").firstElementChild;
  const speed = $("speed");
  const callout = $("callout");
  const turnEl = $("turn");
  const turnText = turnEl.querySelector("span");
  const paused = $("paused");
  const card = $("card");
  const tallyEl = $("tally");
  let calloutUntil = 0;
  let splitUntil = 0;
  const last = {};
  const set = (el, key, value) => {
    if (last[key] !== value) {
      el.textContent = value;
      last[key] = value;
    }
  };
  const pop = (el) => {
    el.classList.remove("pop");
    void el.offsetWidth;
    el.classList.add("pop");
  };
  let boardEl = null;
  return {
    say(text, now, seconds = 1.2) {
      callout.textContent = text;
      last.callout = text;
      pop(callout);
      calloutUntil = now + seconds * 1000;
    },
    // A stop's or the finish's split, and how it stands against the personal best (null: nothing to compare).
    // time null: the finish, where the watch itself has stopped on the time, so only the gap shows.
    split(time, delta, now) {
      if (time === null && delta === null) return;
      split.innerHTML = `${time === null ? "" : `<span>${formatTime(time)}</span>`}${deltaHtml(delta)}`;
      split.classList.toggle("ahead", delta !== null && delta < 0);
      split.classList.toggle("behind", delta !== null && delta >= 0);
      pop(split);
      splitUntil = now + SPLIT_SHOWN * 1000;
    },
    // The next turn on the route, like a sat-nav: which way and how far, to the nearest 10 m. near: close enough
    // that the arrow has swung into it. null hides it.
    turn(turn, near) {
      const shown = turn ? `${turn.side} ${Math.max(10, Math.round(turn.metres / 10) * 10)} m ${near ? "near" : ""}` : "";
      if (last.turn === shown) return;
      last.turn = shown;
      turnEl.hidden = !turn;
      if (!turn) return;
      turnEl.classList.toggle("right", turn.side === "right");
      turnEl.classList.toggle("near", near);
      turnText.textContent = `${Math.max(10, Math.round(turn.metres / 10) * 10)} m`;
      turnEl.setAttribute("aria-label", `Turn ${turn.side} in ${turnText.textContent}`);
    },
    // The pounds counting up as the load lands on the tipping floor; null hides it.
    tally(lb) {
      tallyEl.hidden = lb === null;
      if (lb === null) return;
      tallyEl.textContent = `${formatNumber(lb)} lb`;
      pop(tallyEl);
    },
    update(run, ms, now) {
      hud.classList.toggle("away", run.phase === "title");
      paused.hidden = run.phase !== "paused";
      if (run.phase === "countdown") set(callout, "callout", String(Math.ceil(run.countdown)));
      else if (now > calloutUntil) set(callout, "callout", "");
      set(watch, "watch", formatTime(run.time));
      watch.parentElement.classList.toggle("stopped", run.phase === "over");
      split.classList.toggle("on", now < splitUntil);
      set(speed, "speed", formatSpeed(ms));
      const full = String(boxUnits(run) / run.capacity);
      if (last.full !== full) {
        fill.style.transform = `scaleX(${full})`;
        last.full = full;
      }
    },
    // The damage report. record: the personal best before this run (its final time); best: this run is the new
    // one; aside: keep the station's heap in view. The leaderboard fills in beside it (board()).
    showResult(run, { record = null, best = false, aside = false } = {}) {
      card.classList.toggle("aside", aside);
      const rows = scoresheet(run);
      const tally = rows.length
        ? rows.map((r) => `<li><span>${escape(r.label)}</span><b>${r.count}</b></li>`).join("")
        : `<li class="none"><span>Nothing. Really?</span></li>`;
      card.innerHTML = `<div class="sheet">
          <div class="pixel heading">Road test</div>
          <div class="pixel big">${formatTime(run.time)}</div>
          ${best ? `<div class="pixel new-best">New best</div>` : record ? `<div class="pixel best-line">Best ${formatTime(record.time)}</div>` : ""}
          <ol class="infractions pixel"><li class="top"><span>TOP SPEED</span><b>${formatSpeed(run.top)} mph</b></li>${tally}</ol>
          <div class="stamp pixel">NOT ALLY<br />APPROVED</div>
          <p class="why">${escape(verdictLine(run))}</p>
        </div>
        <div class="board" data-board></div>
        <div class="key pixel" data-again>Enter</div>`;
      boardEl = card.querySelector("[data-board]");
      card.hidden = false;
      // The card has the time now: the watch, the box and the tally step back.
      hud.classList.add("done");
    },
    // The leaderboard beside the scoresheet. state: { entries, shared, mine (index of this run's row or -1),
    // entry: null or { letters } while this run's initials are being typed, loading }.
    board(state) {
      if (!boardEl) return;
      card.querySelector("[data-again]").hidden = Boolean(state.entry);
      if (state.loading) {
        boardEl.innerHTML = `<div class="pixel board-title">Fastest</div><div class="board-wait pixel">…</div>`;
        return;
      }
      const entry = state.entry
        ? `<div class="initials pixel"><div class="board-title">Your initials</div><div class="slots">${[0, 1, 2]
            .map((i) => `<span class="${i === state.entry.letters.length ? "cursor" : ""}">${escape(state.entry.letters[i] ?? "")}</span>`)
            .join("")}</div><div class="hint">A–Z · Enter</div></div>`
        : "";
      const rows = state.entries
        .map(
          (e, i) =>
            `<li class="${i === state.mine ? "mine" : ""}"><b>${i + 1}</b><span>${escape(e.initials)}</span><span>${formatTime(e.time)}</span><i class="count" title="${e.infractions} infractions">${e.infractions}</i></li>`,
        )
        .join("");
      boardEl.innerHTML = `${entry}<div class="pixel board-title">Fastest${state.shared ? "" : " here"}</div>
        <ol class="leaders pixel">${rows || `<li class="empty"><span>Be the first</span></li>`}</ol>
        ${state.rank && state.mine < 0 ? `<div class="pixel rank">You're #${state.rank}</div>` : ""}`;
    },
    hideResult() {
      card.hidden = true;
      boardEl = null;
      hud.classList.remove("done");
    },
  };
}
