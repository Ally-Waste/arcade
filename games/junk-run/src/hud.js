// Everything drawn over the scene. While driving: the clock, the score and multiplier, the distance to the stop in
// feet or miles, the 8-cell box meter and the mph, plus the countdown and the rank word at a stop. Around a run:
// the title, the pause and the result card. The map credit stays on at all times (ODbL).
import { RULES } from "./run.js";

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
      <div class="score"><b class="pixel" data-score>0</b><span class="combo pixel" data-combo>×1<i></i></span></div>
      <div class="clock pixel" data-clock>60</div>
      <div class="distance pixel" data-distance></div>
      <div class="meter" data-meter>${"<i></i>".repeat(RULES.capacity)}</div>
      <div class="speed pixel"><span data-speed>0</span><small>mph</small></div>
      <div class="callout pixel" data-callout></div>
    </div>
    <div class="title" data-title>
      <div class="title-card">
        <h1 class="lockup pixel">Junk<span>Run</span></h1>
        <div class="key pixel">Enter</div>
        <div class="keys"><kbd>W A S D</kbd> drive <kbd>Space</kbd> slide <kbd>R</kbd> reset <kbd>Esc</kbd> pause</div>
        <div class="best pixel" data-best></div>
      </div>
    </div>
    <div class="paused" data-paused hidden><div class="pixel">II</div><div class="key pixel">Esc</div></div>
    <div class="card" data-card hidden></div>
    <a class="credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors · DataSF · USGS</a>`,
  );
  const $ = (name) => root.querySelector(`[data-${name}]`);
  const hud = $("hud");
  const score = $("score");
  const combo = $("combo");
  const comboBar = combo.querySelector("i");
  const clock = $("clock");
  const cells = [...$("meter").children];
  const distance = $("distance");
  const speed = $("speed");
  const callout = $("callout");
  const title = $("title");
  const paused = $("paused");
  const card = $("card");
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
    update(run, metresToStop, ms, now) {
      title.classList.toggle("away", run.phase !== "title");
      hud.classList.toggle("away", run.phase === "title");
      paused.hidden = run.phase !== "paused";
      if (run.phase === "countdown") set(callout, "callout", String(Math.ceil(run.countdown)));
      else if (now > calloutUntil) set(callout, "callout", "");
      set(clock, "clock", String(Math.ceil(run.clock)));
      clock.classList.toggle("low", run.phase === "driving" && run.clock < 10);
      set(score, "score", formatNumber(run.score));
      const level = run.combo.level;
      set(combo.firstChild, "combo", `×${level}`);
      combo.classList.toggle("hot", level > 1);
      comboBar.style.transform = `scaleX(${level > 1 ? 1 - run.combo.idle / run.rules.tricks.decay : 0})`;
      set(distance, "distance", run.phase === "over" ? "" : formatDistance(metresToStop));
      distance.classList.toggle("transfer", run.target.kind === "transfer");
      set(speed, "speed", formatSpeed(ms));
      const units = run.box.reduce((n, item) => n + item.units, 0);
      cells.forEach((c, i) => c.classList.toggle("full", i < units));
    },
    showBest(best) {
      $("best").textContent = best ? `Best ${formatNumber(best)}` : "";
    },
    showResult(run) {
      card.innerHTML = `<div class="pixel big">${formatNumber(run.score)}</div>
        <div class="stats">
          <div><b class="pixel">${formatNumber(run.hauled)}</b><span>lb hauled</span></div>
          <div><b class="pixel">${run.stops}</b><span>communities served</span></div>
          <div><b class="pixel">×${run.combo.best}</b><span>best multiplier</span></div>
        </div>
        <div class="key pixel">Enter</div>`;
      card.hidden = false;
    },
    hideResult() {
      card.hidden = true;
    },
  };
}
