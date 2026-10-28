// Everything drawn over the scene. While driving: the clock, the score and multiplier, the distance to the stop in
// feet or miles, how full the box is and the mph, plus the countdown and the rank word at a stop. Around a run:
// the pause and the result card; the title is the shell's (shell.js). The map credit stays on at all times (ODbL).
import { boxUnits } from "./run.js";

const FT_PER_M = 3.28084;
const MPH_PER_MS = 2.23694;

export function formatDistance(metres) {
  const ft = metres * FT_PER_M;
  if (ft < 1000) return `${Math.max(0, Math.round(ft / 10) * 10)} ft`;
  return `${(ft / 5280).toFixed(1)} mi`;
}
export const formatSpeed = (ms) => `${Math.round(ms * MPH_PER_MS)}`;
const formatNumber = (n) => n.toLocaleString("en-US");

export function createHud(root) {
  root.insertAdjacentHTML(
    "beforeend",
    `<div class="hud" data-hud>
      <div class="score"><b class="pixel" data-score>0</b><span class="combo pixel" data-combo>×1</span></div>
      <div class="pops pixel" data-pops></div>
      <div class="clock pixel"><span data-clock>60</span><i data-drain></i></div>
      <div class="distance pixel" data-distance></div>
      <div class="meter" data-meter><i></i></div>
      <div class="speed pixel"><span data-speed>0</span><small>mph</small></div>
      <div class="callout pixel" data-callout></div>
      <div class="window pixel" data-window hidden></div>
      <div class="tally pixel" data-tally hidden></div>
    </div>
    <div class="paused" data-paused hidden><div class="pixel">II</div><div class="key pixel">Esc</div></div>
    <div class="card" data-card hidden></div>
    <a class="credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors · DataSF · USGS</a>`,
  );
  const $ = (name) => root.querySelector(`[data-${name}]`);
  const hud = $("hud");
  const score = $("score");
  const combo = $("combo");
  const clock = $("clock");
  const drain = $("drain");
  const fill = $("meter").firstElementChild;
  const distance = $("distance");
  const speed = $("speed");
  const callout = $("callout");
  const paused = $("paused");
  const card = $("card");
  const pops = $("pops");
  const tallyEl = $("tally");
  const windowLine = $("window");
  let shown = 0; // the score as the counter shows it, rolling up to the real one
  let lastNow = 0;
  let calloutUntil = 0;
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
    bump(what) {
      pop(what === "score" ? score : combo);
    },
    // The pounds counting up as the load lands on the tipping floor; null hides it.
    tally(lb) {
      tallyEl.hidden = lb === null;
      if (lb === null) return;
      tallyEl.textContent = `${formatNumber(lb)} lb`;
      pop(tallyEl);
    },
    // Points popping up under the score and settling into it, one after another: [{ text, kind }].
    award(items) {
      items.forEach(({ text, kind }, i) => {
        const el = document.createElement("div");
        el.textContent = text;
        el.className = kind ?? "";
        el.style.setProperty("--i", i);
        el.style.animationDelay = `${i * 140}ms`;
        el.addEventListener("animationend", () => el.remove());
        pops.append(el);
      });
    },
    update(run, metresToStop, ms, now) {
      hud.classList.toggle("away", run.phase === "title");
      paused.hidden = run.phase !== "paused";
      if (run.phase === "countdown") set(callout, "callout", String(Math.ceil(run.countdown)));
      else if (now > calloutUntil) set(callout, "callout", "");
      // The clock framed once, as the pickup window, while the countdown runs.
      windowLine.hidden = run.phase !== "countdown";
      set(windowLine, "window", `${run.dispatch.jobs.length} pickups · window closes in ${run.rules.clock}`);
      set(clock, "clock", String(Math.ceil(run.clock)));
      const driving = run.phase === "driving";
      clock.parentElement.classList.toggle("low", driving && run.clock < 10);
      clock.parentElement.classList.toggle("mid", driving && run.clock >= 10 && run.clock < 20);
      drain.style.transform = `scaleX(${Math.min(1, run.clock / run.rules.clock).toFixed(3)})`;
      // The counter rolls up to the score, and starts at once on a new shift.
      const dt = Math.min(0.1, (now - lastNow) / 1000);
      lastNow = now;
      shown = run.score < shown ? run.score : shown + (run.score - shown) * (1 - Math.exp(-5 * dt));
      if (run.score - shown < 1) shown = run.score;
      set(score, "score", formatNumber(Math.round(shown)));
      score.classList.toggle("zero", run.score === 0);
      const level = run.combo.level;
      set(combo.firstChild, "combo", `×${level}`);
      combo.classList.toggle("hot", level > 1);
      set(distance, "distance", run.phase === "over" ? "" : formatDistance(metresToStop));
      distance.classList.toggle("transfer", run.target.kind === "transfer");
      set(speed, "speed", formatSpeed(ms));
      const full = String(boxUnits(run) / run.capacity);
      if (last.full !== full) {
        fill.style.transform = `scaleX(${full})`;
        last.full = full;
      }
    },
    // best: a new personal best; aside: keep the station's heap in view; stars: the property manager's rating.
    showResult(run, { best = false, aside = false, stars = 1 } = {}) {
      card.classList.toggle("aside", aside);
      card.innerHTML = `<div class="pickups pixel">${run.stops}/${run.dispatch.jobs.length}</div>
        <div class="rating${stars === 5 ? " perfect" : ""}">${"<i></i>".repeat(stars)}${"<i class=off></i>".repeat(5 - stars)}${run.hits === 0 ? `<span class="safe pixel">SAFE</span>` : ""}</div>
        ${best ? `<div class="pixel new-best">New best</div>` : ""}<div class="pixel big">${formatNumber(run.score)}</div>
        <div class="stats">
          <div><b class="pixel">${formatNumber(run.hauled)}</b><span>lb hauled</span></div>
          <div><b class="pixel">×${run.bestBank}</b><span>best multiplier banked</span></div>
          ${run.finished ? `<div><b class="pixel">+${formatNumber(run.finish)}</b><span>time left</span></div>` : ""}
          ${run.bestStreak ? `<div><b class="pixel">${run.bestStreak}</b><span>clean in a row</span></div>` : ""}
        </div>
        <div class="key pixel">Enter</div>`;
      card.hidden = false;
    },
    hideResult() {
      card.hidden = true;
    },
  };
}
