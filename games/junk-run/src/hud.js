// The HUD: clock, distance to the stop in feet or miles, speed in mph, the 8-cell box meter, the countdown and the
// rank word at a stop, the result card, and the map credit. Nothing else.
import { RULES } from "./run.js";

const FT_PER_M = 3.28084;
const MPH_PER_MS = 2.23694;

export function formatDistance(metres) {
  const ft = metres * FT_PER_M;
  if (ft < 1000) return `${Math.max(0, Math.round(ft / 10) * 10)} ft`;
  return `${(ft / 5280).toFixed(1)} mi`;
}
export const formatSpeed = (ms) => `${Math.round(ms * MPH_PER_MS)}`;

export function createHud(root) {
  root.insertAdjacentHTML(
    "beforeend",
    `<div class="hud">
      <div class="clock pixel" data-clock>60</div>
      <div class="meter" data-meter>${'<i></i>'.repeat(RULES.capacity)}</div>
      <div class="distance pixel" data-distance></div>
      <div class="speed pixel"><span data-speed>0</span><small>mph</small></div>
      <div class="callout pixel" data-callout></div>
      <div class="card" data-card hidden></div>
      <a class="credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors · DataSF · USGS</a>
    </div>`,
  );
  const $ = (name) => root.querySelector(`[data-${name}]`);
  const clock = $("clock");
  const cells = [...$("meter").children];
  const distance = $("distance");
  const speed = $("speed");
  const callout = $("callout");
  const card = $("card");
  let calloutUntil = 0;
  let last = {};
  const set = (el, key, value) => {
    if (last[key] !== value) {
      el.textContent = value;
      last[key] = value;
    }
  };
  return {
    say(text, now, seconds = 1.2) {
      callout.textContent = text;
      callout.classList.remove("pop");
      void callout.offsetWidth;
      callout.classList.add("pop");
      calloutUntil = now + seconds * 1000;
    },
    update(run, metresToStop, ms, now) {
      if (run.phase === "countdown") set(callout, "callout", String(Math.ceil(run.countdown)));
      else if (now > calloutUntil) set(callout, "callout", "");
      else last.callout = callout.textContent;
      set(clock, "clock", String(Math.ceil(run.clock)));
      clock.classList.toggle("low", run.phase === "driving" && run.clock < 10);
      set(distance, "distance", run.phase === "over" ? "" : formatDistance(metresToStop));
      distance.classList.toggle("dropoff", run.target.kind === "dropoff");
      set(speed, "speed", formatSpeed(ms));
      cells.forEach((c, i) => c.classList.toggle("full", i < run.load));
    },
    showResult(run) {
      const lb = run.hauled;
      card.innerHTML = `<div class="pixel big">${run.stops}</div><div class="label">stops</div><div class="pixel">${lb.toLocaleString("en-US")} lb</div><div class="label">Enter</div>`;
      card.hidden = false;
    },
    hideResult() {
      card.hidden = true;
    },
  };
}
