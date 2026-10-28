// The page shell: the title, the pixel font and a loading bar, up before anything heavy. The game itself (three.js,
// the district, the art) arrives by dynamic import after it, and Enter starts a run once every part is in.
import "./style.css";
import { createProgress } from "./progress.js";
import { formatTime } from "./records.js";

const app = document.querySelector("#app");
app.insertAdjacentHTML(
  "beforeend",
  `<div class="title" data-title>
    <div class="title-card">
      <h1 class="lockup pixel">Junk<span>Run</span></h1>
      <div class="loading" data-loading><i></i><span class="pixel">0</span></div>
      <button class="key pixel" data-start hidden>Enter</button>
      <div class="keys"><kbd>W A S D</kbd> drive <kbd>Space</kbd> slide <kbd>Hold R</kbd> restart <kbd>H</kbd> horn <kbd>M</kbd> sound <kbd>Esc</kbd> pause</div>
      <div class="best pixel" data-best></div>
    </div>
  </div>`,
);
const $ = (name) => app.querySelector(`[data-${name}]`);
const bar = $("loading");
const start = $("start");

export const loading = createProgress({ code: 2, data: 2, art: 2, scene: 1 }, (f, complete) => {
  bar.style.setProperty("--done", f);
  bar.lastElementChild.textContent = String(Math.floor(f * 100));
  if (complete) {
    bar.hidden = true;
    start.hidden = false;
  }
});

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
  bar.lastElementChild.textContent = "!";
  throw error;
});
