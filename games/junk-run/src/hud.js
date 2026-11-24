// Everything drawn over the scene. While driving: the stopwatch with the safety score under it, the split at a stop
// against the personal best for a moment, a ticket for each unsafe moment (what it was and the points it cost), how
// full the box is, and the mph beside the posted limit, plus the countdown. Around a run: the pause and the result
// card, which is the road test's scoresheet and the leaderboard; the title is the shell's (shell.js). The map credit
// stays on at all times (ODbL).
import { boxUnits } from "./run.js";
import { formatDelta, formatTime } from "./records.js";
import { INFRACTIONS, SAFETY } from "./safety.js";

const MPH_PER_MS = 2.23694;
export const formatSpeed = (ms) => `${Math.round(ms * MPH_PER_MS)}`;
const formatNumber = (n) => n.toLocaleString("en-US");
const SPLIT_SHOWN = 2.6; // s a split stays up
const TICKET_SHOWN = 2.6; // s a ticket stays up
const TICKETS = 3; // at most on screen at once
const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const deltaHtml = (d) => (d === null ? "" : `<span class="delta ${d < 0 ? "ahead" : "behind"}">${formatDelta(d)}</span>`);

// The road test's outcome, from the safety score alone: hired with a perfect 100, passed at 70 or more with no
// collision or red light, not yet otherwise. The time is for the leaderboard.
export function verdictOf(run) {
  if (run.safety === 100) return "hired";
  const major = run.infractions.some((f) => INFRACTIONS[f.kind].major);
  return !major && run.safety >= 70 ? "passed" : "not-yet";
}
const safetyClass = (score) => (score === 100 ? "perfect" : score >= 70 ? "fair" : "poor");
const VERDICT = { hired: "HIRED", passed: "PASSED", "not-yet": "NOT YET" };

// The scoresheet: each kind of infraction once, with how many and the points they cost, dearest first.
export function scoresheet(run) {
  const rows = new Map();
  for (const f of run.infractions) {
    const row = rows.get(f.kind) ?? { kind: f.kind, label: INFRACTIONS[f.kind].label, count: 0, points: 0 };
    row.count++;
    row.points += f.points;
    rows.set(f.kind, row);
  }
  return [...rows.values()].sort((a, b) => b.points - a.points);
}

export function createHud(root) {
  root.insertAdjacentHTML(
    "beforeend",
    `<div class="hud" data-hud>
      <div class="watch pixel"><span data-watch>0.00</span><div class="safety" data-safety></div><div class="split" data-split></div></div>
      <ol class="tickets pixel" data-tickets></ol>
      <div class="meter" data-meter><i></i></div>
      <div class="speed pixel" data-speedo><span data-speed>0</span><small>mph</small><span class="limit" aria-label="Speed limit ${formatSpeed(SAFETY.limit)}"><small>LIMIT</small>${formatSpeed(SAFETY.limit)}</span></div>
      <div class="callout pixel" data-callout></div>
      <div class="tally pixel" data-tally hidden></div>
    </div>
    <div class="ticket-flash" data-flash></div>
    <div class="paused" data-paused hidden><div class="pixel">II</div><div class="key pixel">Esc</div></div>
    <div class="card" data-card hidden></div>
    <a class="credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors · DataSF · USGS</a>`,
  );
  const $ = (name) => root.querySelector(`[data-${name}]`);
  const hud = $("hud");
  const watch = $("watch");
  const safetyEl = $("safety");
  const split = $("split");
  const tickets = $("tickets");
  const flash = $("flash");
  const fill = $("meter").firstElementChild;
  const speed = $("speed");
  const speedo = $("speedo");
  const callout = $("callout");
  const paused = $("paused");
  const card = $("card");
  const tallyEl = $("tally");
  let calloutUntil = 0;
  let splitUntil = 0;
  const shown = []; // [{ el, until }]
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
    // An infraction: a ticket under the watch, newest on top, and a red flash at the screen's edges.
    ticket(kind, now) {
      const { label, points, major } = INFRACTIONS[kind];
      const el = document.createElement("li");
      el.className = `ticket${major ? " major" : ""}`;
      el.innerHTML = `<span>${escape(label)}</span><b>−${points}</b>`;
      tickets.prepend(el);
      shown.unshift({ el, until: now + TICKET_SHOWN * 1000 });
      while (shown.length > TICKETS) shown.pop().el.remove();
      flash.classList.remove("on");
      void flash.offsetWidth;
      flash.classList.add("on");
      pop(safetyEl);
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
      if (last.safety !== run.safety) {
        safetyEl.innerHTML = `<small>SAFETY</small>${run.safety}`;
        safetyEl.className = `safety ${safetyClass(run.safety)}`;
        last.safety = run.safety;
      }
      watch.parentElement.classList.toggle("stopped", run.phase === "over");
      split.classList.toggle("on", now < splitUntil);
      for (let i = shown.length - 1; i >= 0; i--) {
        if (now < shown[i].until) continue;
        const { el } = shown[i];
        shown.splice(i, 1);
        el.classList.add("out");
        setTimeout(() => el.remove(), 300);
      }
      set(speed, "speed", formatSpeed(ms));
      const over = ms > SAFETY.grace + 0.05 ? "fast" : Math.round(ms * MPH_PER_MS) > Math.round(SAFETY.limit * MPH_PER_MS) ? "over" : "";
      if (last.over !== over) {
        speedo.classList.toggle("over", over === "over");
        speedo.classList.toggle("fast", over === "fast");
        last.over = over;
      }
      const full = String(boxUnits(run) / run.capacity);
      if (last.full !== full) {
        fill.style.transform = `scaleX(${full})`;
        last.full = full;
      }
    },
    // The scoresheet. record: the personal best before this run (its final time); best: this run is the new one;
    // aside: keep the station's heap in view. The leaderboard fills in beside it (board()).
    showResult(run, { record = null, best = false, aside = false } = {}) {
      card.classList.toggle("aside", aside);
      const verdict = verdictOf(run);
      const rows = scoresheet(run);
      const sheet = rows.length
        ? rows.map((r) => `<li><span>${escape(r.label)}${r.count > 1 ? ` <i>×${r.count}</i>` : ""}</span><b>−${r.points}</b></li>`).join("")
        : `<li class="none"><span>No infractions</span></li>`;
      card.innerHTML = `<div class="sheet">
          <div class="pixel heading">Road test</div>
          <div class="pixel big">${formatTime(run.time)}</div>
          ${best ? `<div class="pixel new-best">New best</div>` : record ? `<div class="pixel best-line">Best ${formatTime(record.time)}</div>` : ""}
          <div class="pixel score ${safetyClass(run.safety)}"><small>Safety</small>${run.safety}</div>
          <ol class="infractions pixel">${sheet}</ol>
          <div class="stamp pixel ${verdict}">${VERDICT[verdict]}</div>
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
            `<li class="${i === state.mine ? "mine" : ""}"><b>${i + 1}</b><span>${escape(e.initials)}</span><span>${formatTime(e.time)}</span>${e.clean ? `<i class="clean" title="Safety 100"></i>` : `<i class="score-n ${safetyClass(e.safety)}" title="Safety ${e.safety}">${e.safety}</i>`}</li>`,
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
      for (const t of shown) t.el.remove();
      shown.length = 0;
    },
  };
}
