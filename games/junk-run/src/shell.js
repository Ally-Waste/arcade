// The page shell: the title, the pixel font and the opening (intro.js), up before anything heavy. The game itself
// (three.js, the district, the art) arrives by dynamic import after it; the plan of the road test is the loading
// bar, and the title's keys come up once the camera has flown down to the truck.
import "./style.css";
import allyLogo from "../../../public/ally-logo.svg?url";
import { createIntro } from "./intro.js";
import { createProgress } from "./progress.js";
import { formatTime } from "./records.js";

const app = document.querySelector("#app");
const letters = (word, from) => [...word].map((c, i) => `<i style="--i:${from + i}">${c}</i>`).join("");
app.insertAdjacentHTML(
  "beforeend",
  `<div class="title opening" data-title>
    <div class="title-card">
      <h1 class="lockup pixel" aria-label="Junk Run">${letters("Junk", 0)}<span>${letters("Run", 4)}</span></h1>
      <div class="sub pixel">Bulk tech road test</div>
      <div class="slot">
        <div class="loading pixel" data-loading>0</div>
        <button class="key pixel" data-start hidden>Enter</button>
      </div>
      <div class="keys" data-keys><kbd>W A S D</kbd> drive <kbd>Space</kbd> handbrake <kbd>H</kbd> horn <kbd>Hold R</kbd> restart <kbd>M</kbd> sound <kbd>Esc</kbd> pause</div>
      <div class="best pixel" data-best></div>
    </div>
    <img class="ally" src="${allyLogo}" alt="Ally Waste" />
  </div>`,
);
const $ = (name) => app.querySelector(`[data-${name}]`);
const percent = $("loading");
const start = $("start");

export const intro = createIntro(app, {
  onTitle() {
    $("title").classList.remove("opening");
    percent.hidden = true;
    start.hidden = false;
  },
});
intro.onTraced((f) => {
  const n = String(Math.floor(f * 100));
  if (percent.textContent !== n) percent.textContent = n;
});

export const loading = createProgress({ code: 2, data: 2, art: 2, scene: 1, warm: 1 }, (f) => intro.progress(f));

export const title = {
  show(on) {
    $("title").classList.toggle("away", !on);
  },
  // The personal best's time in seconds, or null.
  best(time) {
    $("best").textContent = time ? `Best ${formatTime(time)}` : "";
  },
  onStart(fn) {
    start.addEventListener("click", fn);
  },
};

import("./main.js").catch((error) => {
  percent.textContent = "!";
  throw error;
});
