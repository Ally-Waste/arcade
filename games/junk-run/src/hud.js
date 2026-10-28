// Everything drawn over the scene. While driving: the stopwatch, the split at a stop against the personal best
// (green ahead, red behind) for a moment, how full the box is and the mph, plus the countdown. Around a run: the
// pause and the result card; the title is the shell's (shell.js). The map credit stays on at all times (ODbL).
import { boxUnits } from "./run.js";
import { formatDelta, formatTime } from "./records.js";

const MPH_PER_MS = 2.23694;
export const formatSpeed = (ms) => `${Math.round(ms * MPH_PER_MS)}`;
const formatNumber = (n) => n.toLocaleString("en-US");
const SPLIT_SHOWN = 2.6; // s a split stays up

const deltaHtml = (d) => (d === null ? "" : `<span class="delta ${d < 0 ? "ahead" : "behind"}">${formatDelta(d)}</span>`);

export function createHud(root) {
  root.insertAdjacentHTML(
    "beforeend",
    `<div class="hud" data-hud>
      <div class="watch pixel"><span data-watch>0.00</span><div class="split" data-split></div></div>
      <div class="meter" data-meter><i></i></div>
      <div class="speed pixel"><span data-speed>0</span><small>mph</small></div>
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
    // record: the personal best before this run, for the splits' deltas; best: this run is the new one; aside: keep
    // the station's heap in view.
    showResult(run, { record = null, best = false, aside = false } = {}) {
      card.classList.toggle("aside", aside);
      const rows = run.splits
        .map((t, i) => {
          const last = i === run.splits.length - 1;
          const d = record && Number.isFinite(record.splits[i]) ? t - record.splits[i] : null;
          return `<li class="${last ? "finish" : ""}"><b>${last ? "<i></i>" : i + 1}</b><span>${formatTime(t)}</span>${deltaHtml(d)}</li>`;
        })
        .join("");
      card.innerHTML = `<div class="pixel big">${formatTime(run.time)}</div>
        ${best ? `<div class="pixel new-best">New best</div>` : record ? `<div class="pixel best-line">Best ${formatTime(record.time)}</div>` : ""}
        <ol class="splits pixel">${rows}</ol>
        <div class="tags pixel"><span class="pickups">${run.stops}/${run.course.jobs.length}</span>${run.contacts === 0 ? `<span class="safe">SAFE</span>` : ""}</div>
        <div class="key pixel">Enter</div>`;
      card.hidden = false;
      // The card has the time now: the watch, the box and the tally step back.
      hud.classList.add("done");
    },
    hideResult() {
      card.hidden = true;
      hud.classList.remove("done");
    },
  };
}
