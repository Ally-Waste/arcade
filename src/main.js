import "./site.css";
import "./style.css";
import { RunnerModel, STEP } from "./game/model.js";
import { InputController } from "./game/input.js";
import { GameWorld } from "./game/cinematic-world.js";
import { cursorGaze } from "./game/gaze-target.js";
import { COMMUNITIES, COMMUNITY_DISTANCE } from "./game/route.js";
import { mountReviewControls } from "./game/review-controls.js";
import { GameAudio } from "./game/audio.js";
import { intensity } from "./game/music-tracks.js";
import { autopilotAction } from "./game/autopilot.js";
import { startMeasurement } from "./game/measure.js";
import { characterName } from "./game/character.js";
import { resolveSettings } from "./game/settings.js";

const icon = (name, size = 20) => {
  const paths = {
    play: '<path d="m9 5 11 7-11 7V5Z"/>',
    arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
    external: '<path d="M8 5h11v11M19 5 5 19"/>',
    sound:
      '<path d="m11 5-6 4H2v6h3l6 4V5Zm4 3a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
    mute: '<path d="m11 5-6 4H2v6h3l6 4V5Zm5 4 6 6m0-6-6 6"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    expand: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
    settings: '<path d="M4 7h16M4 17h16M9 4v6m6 4v6"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    bin: '<path d="M5.5 9 6.7 19.2A2 2 0 0 0 8.7 21h6.6a2 2 0 0 0 2-1.8L18.5 9M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5V9H4V6.5ZM10 5V3.5h4V5m-3.6 11.8c.2-2.4 1.9-3.9 4.4-3.9-.1 2.5-1.9 4-4.4 3.9Z"/>',
    trophy:
      '<path d="M8 3h8v6a4 4 0 0 1-8 0V3Zm0 2H4v3a4 4 0 0 0 4 4m8-7h4v3a4 4 0 0 1-4 4m-4 1v5m-4 3h8m-7-3h6"/>',
    heart:
      '<path d="M20 5c-3-3-7-1-8 2-1-3-5-5-8-2-5 5 8 15 8 15S25 10 20 5Z"/>',
    magnet:
      '<path d="M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4H6Zm0 4h4m4 0h4"/>',
    bolt: '<path d="m13 2-9 12h7l-1 8L21 9h-8l1-7Z"/>',
    keyboard:
      '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h1m3 0h1m3 0h1m3 0h1M6 13h1m3 0h1m3 0h1m3 0h1M8 16h8"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
    jump: '<path d="M12 21V3m-7 7 7-7 7 7"/>',
    slide: '<path d="M3 16h18M6 12l6-7 6 7m-6-7v11"/>',
    body: '<circle cx="12" cy="4.5" r="2"/><path d="M5 9l7 1 7-1M12 10v5m0 0-4 6m4-6 4 6"/>',
    vest: '<path d="M8 3 5 4 3 11v10h18V11l-2-7-3-1-4 5-4-5Zm4 5v13M3 15h18M7 4v11m10-11v11"/>',
    leaf: '<path d="M20 3C8 1 2 8 5 15s17 3 15-12ZM5 20 16 8"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.6a2.4 2.4 0 1 1 3.4 2.2c-.7.4-1 .9-1 1.6M12 16.8h.01"/>',
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.arrow}</svg>`;
};
const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};
let records = read("ally-arcade-records-v1", []);
records = Array.isArray(records)
  ? records
      .filter(
        (r) =>
          r &&
          Number.isFinite(r.score) &&
          Number.isFinite(r.bags) &&
          Number.isFinite(r.distance) &&
          typeof r.date === "string",
      )
      .slice(0, 10)
  : [];
// A coarse-pointer touch device with a small screen is a phone or small
// tablet: it starts on the phone tier. Everything else starts cinematic.
const phoneLike =
  matchMedia("(pointer: coarse)").matches &&
  navigator.maxTouchPoints > 0 &&
  Math.min(screen.width, screen.height) < 900;
const { values: settings, chosen } = resolveSettings(
  read("ally-arcade-settings-v2", {}),
  {
    muted: false,
    quality: phoneLike ? "low" : "high",
    motion: !matchMedia("(prefers-reduced-motion: reduce)").matches,
    character: "squirrel",
  },
);
const choose = (key, value) => {
  settings[key] = chosen[key] = value;
  write("ally-arcade-settings-v2", { chosen });
};
const format = (n) => Math.floor(n).toLocaleString("en-US");
const best = () => Math.max(0, ...records.map((r) => Number(r.score) || 0));

const COMPANY = "https://allywaste.com";
document.querySelector("#app").innerHTML = `
  <a class="skip-link" href="#play-button">Skip to game</a>
  <header class="site-header">
    <a class="brand" href="/" aria-label="Ally Arcade home"><span class="brand-art" aria-hidden="true"><span class="brand-leaf"></span><span class="brand-wordmark"></span></span><span class="arcade-word">ARCADE</span></a>
    <a class="site-link" href="${COMPANY}" rel="noopener">allywaste.com <span aria-hidden="true">↗</span></a>
  </header>
  <main>
    <section class="game-stage" id="game-stage" tabindex="-1" aria-label="Breezeway Rush">
      <div class="world" id="world"></div>
      <div class="route-line" aria-hidden="true"><i id="route-progress"></i></div>
      <div class="hud" id="hud" hidden>
        <div class="hud-score">
          <strong id="score">000000</strong>
          <span class="hud-bags">${icon("bin", 15)}<b id="bags">0</b><i id="multiplier" hidden></i></span>
          <div class="power" id="power" hidden aria-label="Magnet"><i id="power-meter"></i><span id="power-time">9</span></div>
        </div>
        <div class="hud-right"><div class="lives" id="lives" aria-label="3 chances remaining"></div><button class="icon-button" id="pause-button" aria-label="Pause">${icon("pause")}</button></div>
      </div>
      <div class="title" id="menu-overlay">
        <div class="title-card">
          <h1 class="lockup">Breezeway<span>Rush</span></h1>
          <p class="game-message" role="status"></p>
          <button class="play-button" id="play-button">Play ${icon("play", 20)}</button>
          <p class="keys" id="keys-hint" aria-hidden="true"><kbd>←</kbd><kbd>→</kbd><span>move</span><kbd>↑</kbd><span>jump</span><kbd>↓</kbd><span>slide</span></p>
          <p class="keys" id="body-hint" aria-hidden="true" hidden><span>step left or right</span><span>jump</span><span>crouch to slide</span><span>both hands up to start</span></p>
          <button class="link-button body-button" id="body-button" hidden>${icon("body", 18)} Play with your body</button>
          <button class="best" id="intro-best" data-dialog="records" hidden></button>
        </div>
        <div class="stage-tools"><button id="sound-button" aria-label="Mute sound">${icon("sound", 18)}</button><button data-dialog="how" aria-label="How to play">${icon("help", 18)}</button><button data-dialog="settings" aria-label="Settings">${icon("settings", 18)}</button><button id="fullscreen-button" aria-label="Expand game">${icon("expand", 18)}</button></div>
      </div>
      <div class="center-overlay" id="center-overlay" hidden></div>
      <div id="pickup-feedback" aria-hidden="true"></div>
      <div class="game-toast" id="game-toast" role="status" aria-live="polite"></div>
      <div class="countdown" id="countdown" hidden aria-live="assertive"></div>
    </section>
    <div class="floor" aria-hidden="true"></div>
    <section class="company">
      <p>Good, clean fun from Ally Waste, the waste and valet trash service for apartment communities.</p>
      <a class="button" href="${COMPANY}" rel="noopener">Learn more at allywaste.com</a>
    </section>
  </main>
  <footer><span>© ${new Date().getFullYear()} Ally Waste Services, LLC</span><button class="link-button" data-dialog="credits">Credits</button></footer>
  <dialog id="info-dialog" aria-labelledby="dialog-title"><button class="dialog-close icon-button" aria-label="Close">${icon("close")}</button><div id="dialog-content"></div></dialog>
  <div class="sr-only" id="announcement" role="status" aria-live="polite"></div>
`;

const $ = (s) => document.querySelector(s);
const stage = $("#game-stage");
const audio = new GameAudio(settings.muted);
const input = new InputController(stage);
let world,
  model,
  countdownTimer,
  toastTimer,
  lastZone = 0,
  accumulator = 0,
  uiElapsed = 0,
  hitstop = 0,
  saved = false;
let previousFocus = null;
function announce(message) {
  $("#announcement").textContent = message;
}
let serviceToastUntil = 0;
let looseBagSeen = false;
function toast(message, service = false) {
  const now = performance.now();
  if (!service && now < serviceToastUntil) return false;
  if (service) serviceToastUntil = now + 2400;
  $("#game-toast").textContent = message;
  $("#game-toast").classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(
    () => $("#game-toast").classList.remove("visible"),
    2200,
  );
  return true;
}
function onEvent(event) {
  if (event.type !== "pickup") audio.effect(event.type);
  if (event.type === "start") looseBagSeen = false;
  if (event.type === "pickup") {
    const loose = world?.collect(event);
    pulse($("#score"));
    if (event.magnetic) audio.effect("pull");
    if (event.combo % 8 === 0 && event.combo <= 32)
      toast(`×${Math.min(5, 1 + event.combo / 8)} multiplier`);
    else if (loose && !looseBagSeen) looseBagSeen = toast("No can? We take it.");
  }
  if (event.type === "service") {
    const message = event.awards
      .map((award) => `${award.title} +${award.points}`)
      .join(" · ");
    toast(message, true);
    announce(
      `${event.awards.map((award) => award.title).join(" and ")} complete. ${event.points} bonus points.`,
    );
  }
  if (event.type === "magnet") {
    world?.collect(event);
    toast("Trash can magnet");
  }
  if (event.type === "hit") {
    world?.burst(event.lane, true);
    hitstop = settings.motion ? 0.07 : 0;
    stage.classList.add("hit");
    setTimeout(() => stage.classList.remove("hit"), 220);
    announce(`${model.lives} chances remaining`);
  }
  if (event.type === "near") {
    toast(`Close call +${event.points}`);
    pulse($("#score"));
  }
  if (event.type === "paused") showPause();
  if (event.type === "running") {
    hideCenter();
    stage.focus({ preventScroll: true });
  }
  if (event.type === "over") finishRun();
}
model = new RunnerModel(onEvent);
try {
  world = new GameWorld($("#world"), {
    lowMotion: !settings.motion,
    quality: settings.quality,
    character: settings.character,
  });
  world.setQuality(settings.quality);
  world.gaze = cursorGaze(stage);
  world.onCollectionArrival = (event) => {
    if (event.type === "pickup") {
      audio.effect("pickup");
      if (!settings.motion) return;
      const layer = $("#pickup-feedback");
      if (layer.children.length >= 8) layer.firstElementChild.remove();
      const point = world.collectionScreenPoint(model),
        text = document.createElement("span");
      text.className = "pickup-points";
      text.textContent = `+${event.points}`;
      text.style.left = `${point.x + (event.lane - 1) * 22}px`;
      text.style.top = `${point.y}px`;
      layer.append(text);
      text.animate(
        [
          { transform: "translate(-50%,0) scale(.7)", opacity: 0 },
          {
            transform: "translate(-50%,-10px) scale(1)",
            opacity: 1,
            offset: 0.2,
          },
          { transform: "translate(-50%,-48px) scale(.9)", opacity: 0 },
        ],
        { duration: 600, easing: "cubic-bezier(.2,.7,.2,1)" },
      ).onfinish = () => text.remove();
    }
  };
} catch (error) {
  $("#play-button").disabled = true;
  $("#play-button").textContent = "3D unavailable";
  $(".game-message").textContent =
    "This game needs WebGL 2. Try a current browser with graphics acceleration enabled.";
  console.error("Could not initialize the game renderer:", error);
}

let playable = Promise.resolve();
if (world) {
  $("#play-button").disabled = true;
  $("#play-button").textContent = "Loading…";
  playable = world.ready
    .then(() => {
      $("#play-button").disabled = false;
      $("#play-button").innerHTML = `Play ${icon("play", 20)}`;
    })
    .catch((error) => {
      $("#play-button").textContent = "Couldn’t load game";
      $(".game-message").textContent =
        "Please refresh to try loading the game again.";
      console.error("Game assets failed to load", error);
    });
}

function updateSound() {
  audio.muted = settings.muted;
  $("#sound-button").innerHTML = icon(settings.muted ? "mute" : "sound", 18);
  $("#sound-button").setAttribute(
    "aria-label",
    settings.muted ? "Unmute sound" : "Mute sound",
  );
  $("#sound-button").setAttribute("aria-pressed", String(settings.muted));
}
updateSound();
function updateBest() {
  const top = best();
  $("#intro-best").hidden = !top;
  $("#intro-best").textContent = `Best ${format(top)}`;
}
updateBest();
// The HUD shows what changes a lane decision in the next two seconds: lives,
// the live streak, the magnet clock. Score and route progress read at a
// glance. Everything else lives in the world, a toast, or the result card.
function updateHUD() {
  $("#score").textContent = String(model.totalScore).padStart(6, "0");
  $("#bags").textContent = model.bags;
  $("#multiplier").hidden = model.multiplier < 2;
  $("#multiplier").textContent = `×${model.multiplier}`;
  const hearts = $("#lives");
  if (!hearts.children.length)
    hearts.innerHTML = [0, 1, 2]
      .map(() => `<span>${icon("heart", 18)}</span>`)
      .join("");
  [...hearts.children].forEach((heart, i) =>
    heart.classList.toggle("empty", i >= model.lives),
  );
  hearts.classList.toggle("last", model.lives === 1);
  $("#lives").setAttribute("aria-label", `${model.lives} chances remaining`);
  const progress = reviewRun
    ? Math.min(1, model.distance / reviewDistance)
    : (model.distance % COMMUNITY_DISTANCE) / COMMUNITY_DISTANCE;
  $("#route-progress").style.transform = `scaleX(${progress})`;
  $("#power").hidden = model.magnet <= 0;
  $("#power-time").textContent = Math.ceil(model.magnet);
  $("#power-meter").style.transform =
    `scaleX(${Math.max(0, model.magnet / 9)})`;
  $("#power").classList.toggle(
    "expiring",
    model.magnet > 0 && model.magnet < 2,
  );
  const zone = world?.currentTheme(model) ?? 0;
  if (zone !== lastZone) {
    lastZone = zone;
    if (model.state === "running" && !reviewRun)
      toast(`Next stop: ${COMMUNITIES[zone].name}`);
  }
}
function hideCenter() {
  $("#center-overlay").hidden = true;
  $("#center-overlay").innerHTML = "";
}
let reviewRun = false,
  reviewDistance = 115,
  reviewKind = "magnet";
function beginRun() {
  serviceToastUntil = 0;
  reviewRun = false;
  if (!world || model.state === "countdown" || $("#play-button").disabled)
    return;
  const bounds = stage.getBoundingClientRect();
  if (bounds.top < 0 || bounds.bottom > innerHeight)
    stage.scrollIntoView({
      block: "start",
      behavior: settings.motion ? "smooth" : "instant",
    });
  audio.unlock();
  world.reset();
  model.reset();
  model.state = "countdown";
  saved = false;
  accumulator = 0;
  lastZone = world.startTheme;
  $("#menu-overlay").classList.add("away");
  $("#menu-overlay").inert = true;
  $("#hud").hidden = false;
  hideCenter();
  stage.classList.add("playing");
  stage.focus({ preventScroll: true });
  input.active = false;
  updateHUD();
  let count = 3;
  $("#countdown").hidden = false;
  showCount(count);
  audio.tone(440, 0.08, "sine", 0.07);
  clearInterval(countdownTimer);
  countdownTimer = setInterval(() => {
    count--;
    if (count > 0) {
      showCount(count);
      audio.tone(440, 0.08, "sine", 0.07);
    } else {
      clearInterval(countdownTimer);
      $("#countdown").hidden = true;
      model.start();
      input.active = true;
      audio.tone(880, 0.15, "sine", 0.07);
      toast("Grab the cans");
      if (document.hidden || dialog.open) model.command("pause");
    }
  }, 650);
}
function showCount(n) {
  const el = $("#countdown");
  el.textContent = n;
  el.classList.remove("pop");
  void el.offsetWidth;
  el.classList.add("pop");
}
function pulse(el) {
  if (!settings.motion) return;
  el.classList.remove("pop");
  void el.offsetWidth;
  el.classList.add("pop");
}
// The result score counts up to its value, the arcade way. Instant when
// motion is off.
function countUp(el, value) {
  if (!settings.motion || value < 10) {
    el.textContent = format(value);
    return;
  }
  const start = performance.now(),
    duration = 700;
  const tick = (now) => {
    const t = Math.min(1, (now - start) / duration),
      eased = 1 - Math.pow(1 - t, 3);
    el.textContent = format(Math.round(value * eased));
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
function showPause() {
  $("#center-overlay").hidden = false;
  $("#center-overlay").innerHTML =
    `<div class="card"><h2>Paused</h2><button class="play-button" id="resume-button">Resume ${icon("play", 19)}</button><div class="card-links"><button class="link-button" id="restart-button">Restart</button><button class="link-button" id="pause-home">Menu</button></div></div>`;
  $("#resume-button").onclick = () => {
    audio.unlock();
    model.command("pause");
  };
  $("#restart-button").onclick = beginRun;
  $("#pause-home").onclick = goHome;
  $("#resume-button").focus({ preventScroll: true });
}
function finishRun() {
  input.active = false;
  updateHUD();
  const score = model.totalScore;
  const previousBest = best();
  const { cleanSweeps, safeCommunities, bonus } = model.services;
  const services =
    model.servicesEnabled && bonus > 0
      ? `<p class="card-services">${[
          cleanSweeps && `${cleanSweeps} clean sweep${cleanSweeps === 1 ? "" : "s"}`,
          safeCommunities && `${safeCommunities} safe communit${safeCommunities === 1 ? "y" : "ies"}`,
        ]
          .filter(Boolean)
          .join(" · ")} · +${format(bonus)}</p>`
      : "";
  if (!saved && !reviewRun) {
    records.push({
      score,
      bags: model.bags,
      distance: Math.floor(model.distance),
      cleanSweeps,
      safeCommunities,
      serviceBonus: bonus,
      date: new Date().toISOString(),
    });
    records = records.sort((a, b) => b.score - a.score).slice(0, 10);
    write("ally-arcade-records-v1", records);
    saved = true;
  }
  updateBest();
  $("#center-overlay").hidden = false;
  $("#center-overlay").innerHTML =
    `<div class="card"><h2>${reviewRun ? "Practice complete" : "Shift complete"}</h2>${!reviewRun && score > previousBest ? '<p class="new-best">New best</p>' : ""}<div class="card-score" id="card-score">${format(score)}</div><div class="card-stats"><span><b>${model.bags}</b>cans</span><span><b>${format(model.distance)}</b>metres</span></div>${services}<button class="play-button" id="again-button">Play again ${icon("arrow", 20)}</button><div class="card-links"><button class="link-button" id="home-button">Menu</button><a class="link-button" href="${COMPANY}" rel="noopener">About Ally Waste <span aria-hidden="true">↗</span></a></div></div>`;
  $("#again-button").onclick = beginRun;
  $("#home-button").onclick = goHome;
  countUp($("#card-score"), score);
  $("#again-button").focus({ preventScroll: true });
  announce(
    `Shift complete. ${format(score)} points. ${model.bags} cans collected.`,
  );
}
function goHome() {
  reviewRun = false;
  clearInterval(countdownTimer);
  model.reset();
  model.state = "ready";
  world.reset();
  input.active = false;
  $("#menu-overlay").classList.remove("away");
  $("#menu-overlay").inert = false;
  $("#hud").hidden = true;
  $("#countdown").hidden = true;
  hideCenter();
  stage.classList.remove("playing");
  $("#play-button").focus({ preventScroll: true });
}

input.addEventListener("action", (event) => {
  if (!$("#info-dialog").open) model.command(event.detail.action);
});
$("#play-button").onclick = beginRun;
$("#pause-button").onclick = () => model.command("pause");
$("#sound-button").onclick = () => {
  audio.unlock();
  choose("muted", !settings.muted);
  updateSound();
};
// Expanded view: real fullscreen where the browser allows it, otherwise the
// stage pins itself over the page.
const setExpandedLabel = (value) =>
  $("#fullscreen-button").setAttribute(
    "aria-label",
    value ? "Exit expanded view" : "Expand game",
  );
$("#fullscreen-button").onclick = () => {
  if (document.fullscreenEnabled) {
    if (document.fullscreenElement) document.exitFullscreen();
    else stage.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
    return;
  }
  const pinned = stage.classList.toggle("is-expanded");
  document.body.style.overflow = pinned ? "hidden" : "";
  setExpandedLabel(pinned);
  world?.resize();
};
document.addEventListener("fullscreenchange", () => {
  setExpandedLabel(!!document.fullscreenElement);
  world?.resize();
});
// Swipes steer on touch screens: a flick in a lane direction, up to jump,
// down to slide. Taps do nothing, so a stray touch never costs a life.
let swipe = null;
stage.addEventListener("pointerdown", (event) => {
  if (event.pointerType === "mouse" || event.target.closest("button, a"))
    return;
  swipe = { x: event.clientX, y: event.clientY, id: event.pointerId };
});
stage.addEventListener("pointerup", (event) => {
  if (!swipe || event.pointerId !== swipe.id) return;
  const dx = event.clientX - swipe.x,
    dy = event.clientY - swipe.y;
  swipe = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
  input.dispatch(
    Math.abs(dx) > Math.abs(dy)
      ? dx > 0
        ? "right"
        : "left"
      : dy < 0
        ? "jump"
        : "slide",
    "touch",
  );
});
stage.addEventListener("pointercancel", () => (swipe = null));
let cursorTimer;
stage.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "mouse") return;
  stage.classList.remove("quiet");
  clearTimeout(cursorTimer);
  cursorTimer = setTimeout(() => stage.classList.add("quiet"), 1800);
});
document.addEventListener("keydown", (event) => {
  if (
    event.code === "Enter" &&
    model.state === "ready" &&
    !$("#info-dialog").open &&
    !event.target.closest("button,a,input,select")
  ) {
    event.preventDefault();
    beginRun();
  }
});
// Any tap, click or key counts as the gesture that lets audio start, and
// resumes a context the browser suspended. iOS grants the gesture on the end
// of a touch, not its start, so both ends are listened to.
for (const type of ["pointerdown", "pointerup", "touchend", "keydown"])
  document.addEventListener(type, () => audio.unlock(type), { capture: true });
document.addEventListener("visibilitychange", () => {
  audio.setHidden(document.hidden);
  if (document.hidden && model.state === "running") model.command("pause");
  accumulator = 0;
});
window.addEventListener("blur", () => {
  if (model.state === "running") model.command("pause");
});
world?.renderer.domElement.addEventListener("webglcontextlost", (event) => {
  event.preventDefault();
  if (model.state === "running") model.command("pause");
  input.active = false;
  $("#center-overlay").hidden = false;
  $("#center-overlay").innerHTML =
    '<div class="card"><h2>Game interrupted</h2><p>The graphics connection was lost. Reload to keep playing.</p><button class="play-button" onclick="location.reload()">Reload</button></div>';
});

const dialog = $("#info-dialog");
function openDialog(type) {
  previousFocus = document.activeElement;
  if (model.state === "running") model.command("pause");
  if (type === "how")
    $("#dialog-content").innerHTML =
      `<h2 id="dialog-title">How to play</h2><p class="dialog-intro">Collect trash cans. Avoid obstacles. Three collisions end your shift.</p><div class="guide-grid"><div><h3>Move</h3><p><kbd>←</kbd> <kbd>→</kbd> or <kbd>A</kbd> <kbd>D</kbd><br>Change lanes around anything tall.</p></div><div><h3>Jump</h3><p><kbd>↑</kbd> <kbd>W</kbd> or <kbd>space</kbd><br>Clear anything waist high.</p></div><div><h3>Slide</h3><p><kbd>↓</kbd> or <kbd>S</kbd><br>Pass under anything striped overhead.</p></div></div><details class="scoring-guide"><summary>Scoring and bonuses</summary><p>Cans earn 25 points. Every 8 consecutive cans increases your multiplier, up to 5×. A collision resets your streak.</p><p><b>Clean Sweep · +250</b><br>Collect every green-ringed can in a stretch.</p><p><b>Safe Service · +500</b><br>Complete a community without collisions. Missed goals reset at the next stretch or community.</p><p><b>Magnet</b><br>Collect cans from every lane for 9 seconds.</p></details><p class="dialog-note">Pause with <kbd>Esc</kbd>. On a phone, swipe.</p><details class="scoring-guide"><summary>Play with your body</summary><p>On a computer with a camera, choose <b>Play with your body</b> and stand 2 to 3 metres back. Raise both hands to start. Step left or right to change lanes, jump to jump and crouch to slide. Step out of frame to pause. The camera picture never leaves your device.</p></details><div class="guide-actions"><button class="play-button" id="guide-done">Done</button><button class="link-button" id="guide-practice">Try the magnet</button></div>`;
  if (type === "credits")
    $("#dialog-content").innerHTML =
      `<h2 id="dialog-title">Game credits</h2><div class="credits-content"><h3>Our valets</h3><p>The squirrel valet is an original character, modelled, rigged and animated for this game.</p><p>The human valet is based on <a href="https://studio.blender.org/characters/snow/v4/" target="_blank" rel="noopener">Snow v4</a>. Snow Rig (CC) Blender Foundation | <a href="https://studio.blender.org" target="_blank" rel="noopener">studio.blender.org</a>.</p><p>Licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">Creative Commons Attribution 4.0</a>. Adapted for Ally Waste with safety workwear, branding, game animation, materials, and web optimization. Blender Foundation does not endorse this game.</p><h3>World &amp; sound</h3><p>Original community scenery, Ally Waste trash cans and bags, gameplay effects, synthesized arcade sounds, and an original soundtrack composed for the game. Selected environment textures and daylight lighting from <a href="https://polyhaven.com" target="_blank" rel="noopener">Poly Haven</a> (CC0).</p><h3>Type &amp; technology</h3><p>Geist and Geist Pixel by Vercel. Built with Three.js and Meshoptimizer. <a href="/SNOW-LICENSE.txt" target="_blank" rel="noopener">Character attribution and license</a>.</p></div>`;
  if (type === "records")
    $("#dialog-content").innerHTML =
      `<h2 id="dialog-title">Your best shifts</h2>${records.length ? `<div class="records-list">${records.map((r, i) => `<div><span class="rank">${String(i + 1).padStart(2, "0")}</span><span><b>${format(r.score)} pts</b><small>${format(r.bags)} cans · ${format(r.distance)} m</small></span><time>${new Date(r.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</time>${i === 0 ? icon("trophy", 20) : ""}</div>`).join("")}</div>` : `<div class="empty-records">${icon("trophy", 44)}<p>Finish a run to save your first score.</p></div>`}<p class="dialog-note">Personal records live in this browser on this device.</p>`;
  if (type === "settings")
    $("#dialog-content").innerHTML =
      `<h2 id="dialog-title">Settings</h2><div class="settings-list"><label><span><b>Character</b></span><select id="character-setting"><option value="squirrel">Squirrel</option><option value="valet">Valet</option></select></label><label><span><b>Sound</b></span><input type="checkbox" id="audio-setting" ${!settings.muted ? "checked" : ""}></label><label><span><b>Extra motion</b><small>Camera feedback and particles.</small></span><input type="checkbox" id="motion-setting" ${settings.motion ? "checked" : ""}></label><label><span><b>Graphics quality</b><small>Try Performance for a smoother run.</small></span><select id="quality-setting"><option value="auto">Balanced</option><option value="high">Cinematic</option><option value="low">Performance</option></select></label></div>`;
  dialog.showModal();
  $("#guide-done")?.addEventListener("click", () => dialog.close());
  $("#guide-practice")?.addEventListener("click", () => {
    dialog.close();
    rehearseShift("magnet");
  });
  if (type === "settings") {
    $("#quality-setting").value = settings.quality;
    $("#character-setting").value = settings.character;
    $("#character-setting").onchange = (e) => {
      choose("character", characterName(e.target.value));
      world?.setCharacter(settings.character);
    };
    $("#audio-setting").onchange = (e) => {
      choose("muted", !e.target.checked);
      audio.unlock();
      updateSound();
    };
    $("#motion-setting").onchange = (e) => {
      choose("motion", e.target.checked);
      if (world) world.lowMotion = !settings.motion;
      document.documentElement.classList.toggle(
        "reduced-motion",
        !settings.motion,
      );
    };
    $("#quality-setting").onchange = (e) => {
      choose("quality", e.target.value);
      world?.setQuality(settings.quality);
    };
  }
}
document
  .querySelectorAll("[data-dialog]")
  .forEach(
    (button) => (button.onclick = () => openDialog(button.dataset.dialog)),
  );
$(".dialog-close").onclick = () => dialog.close();
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    )
      dialog.close();
  }
});
dialog.addEventListener("close", () => {
  if (model.state === "paused")
    $("#resume-button")?.focus({ preventScroll: true });
  else if (model.state === "running") stage.focus({ preventScroll: true });
  else previousFocus?.focus({ preventScroll: true });
});
document.documentElement.classList.toggle("reduced-motion", !settings.motion);

const params = new URLSearchParams(location.search);
const debug = params.has("debug");
const autopilot = params.has("autopilot") || params.has("measure");
if (debug) Object.assign(window, { __world: world, __model: model, __audio: audio });
if (debug && params.has("obstacle"))
  world?.dealer.force(params.get("obstacle").split(","));
let meter = null,
  sampleTime = 0,
  sampleFrames = 0;
if (debug) {
  meter = document.createElement("output");
  meter.id = "performance-meter";
  meter.style.cssText =
    "position:fixed;bottom:8px;left:8px;background:#111e;color:#cf9;padding:10px;z-index:99;font:11px monospace;pointer-events:none";
  document.body.append(meter);
}
function rehearseShift(kind) {
  serviceToastUntil = 0;
  if (!world || $("#play-button").disabled) return;
  clearInterval(countdownTimer);
  world.reset();
  model.start(420);
  reviewRun = true;
  reviewKind = kind;
  reviewDistance =
    kind !== "magnet" ? COMMUNITY_DISTANCE * COMMUNITIES.length + 40 : 115;
  saved = true;
  accumulator = 0;
  model.spawning = kind === "sequence";
  model.servicesEnabled = kind === "sequence";
  if (kind !== "sequence") model.items = [];
  if (kind === "magnet") {
    model.items.push({
      id: "review-magnet",
      type: "magnet",
      lane: 1,
      z: -3,
      done: false,
    });
    for (let row = 0; row < 8; row++)
      for (let lane = 0; lane < 3; lane++)
        model.items.push({
          id: `review-${row}-${lane}`,
          type: "bag",
          lane,
          z: -15 - row * 6 - lane * 0.7,
          done: false,
        });
  }
  $("#menu-overlay").classList.add("away");
  $("#menu-overlay").inert = true;
  $("#hud").hidden = false;
  $("#countdown").hidden = true;
  hideCenter();
  stage.classList.add("playing");
  input.active = true;
  audio.unlock();
  updateHUD();

  stage.focus({ preventScroll: true });
  toast(
    kind === "magnet"
      ? "PRACTICE SHIFT · FOLLOW THE PULL"
      : kind === "sequence"
        ? "FOLLOW THE CANS · READ THE RHYTHM"
        : "ANIMATION REHEARSAL",
  );
}
const review = debug
  ? mountReviewControls({
      command: (action) => model.command(action),
      home: goHome,
      rehearse: rehearseShift,
    })
  : { speed: 1, frozen: false, step: 0 };
let last = performance.now();
function frame(now) {
  const elapsed = (now - last) / 1000;
  const dt = review.frozen
    ? review.step
    : Math.min(0.05, elapsed) * review.speed;
  review.step = 0;
  last = now;
  if (!document.hidden) {
    // A hit freezes the sim for a few frames while the world still draws.
    if (hitstop > 0) hitstop -= elapsed;
    else accumulator += dt;
    while (accumulator >= STEP) {
      if (autopilot) {
        const action = autopilotAction(model);
        if (action) model.command(action);
      }
      model.update(STEP);
      accumulator -= STEP;
    }
    if (
      reviewRun &&
      model.state === "running" &&
      model.distance > reviewDistance
    ) {
      model.state = "over";
      finishRun();
    }
    if (dt > 0) world?.update(dt, model);
    else world?.render();
    audio.update(
      model.time,
      model.state,
      model.y < 0.04 && model.slide <= 0,
      intensity(model.speed, model.multiplier),
    );
    uiElapsed += dt;
    if (uiElapsed > 0.09) {
      updateHUD();
      uiElapsed = 0;
    }
    if (debug && world) {
      sampleTime += elapsed;
      sampleFrames++;
      if (sampleTime >= 1) {
        meter.textContent = `${Math.round(sampleFrames / sampleTime)} fps · ${world.renderer.info.render.calls} draws · ${format(world.renderer.info.render.triangles)} triangles · ${world.renderer.info.memory.geometries} geometries · ${model.items.length} items · ${world.effects.flights.length} in flight · ${model.state}${model.sequence ? ` · ${model.sequence.name} / ${model.sequence.phase}` : ""}`;
        sampleTime = 0;
        sampleFrames = 0;
      }
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// Body mode: the webcam plays the game (src/game/body-mode.js, loaded only when chosen). Offered on the title to
// computers with a camera; phones are left out, where the pose model and the 3D world together are too heavy.
// ?input=body starts it straight away (the booth).
const BODY_FAILED = {
  blocked: "Camera blocked. Allow it in the address bar to play with your body.",
  missing: "No camera found.",
  failed: "Couldn’t start body mode.",
};
let body = null; // the running body mode, or "starting"
function showBodyMode(on) {
  $("#keys-hint").hidden = on;
  $("#body-hint").hidden = !on;
  $("#body-button").hidden = on || !bodyOffered;
}
async function startBody() {
  if (body) return;
  body = "starting";
  showBodyMode(true);
  $(".game-message").textContent = "";
  try {
    const { startBodyMode } = await import("./game/body-mode.js");
    body = await startBodyMode({
      stage,
      input,
      model,
      start: beginRun,
      onStop: () => {
        body = null;
        showBodyMode(false);
      },
    });
  } catch (error) {
    console.error("Body mode is unavailable:", error);
    body = null;
    showBodyMode(false);
    $(".game-message").textContent = BODY_FAILED[error.reason] ?? BODY_FAILED.failed;
  }
}
let bodyOffered = false;
$("#body-button").addEventListener("click", startBody);
if (params.get("input") === "body") startBody();
else if (matchMedia("(hover: hover) and (pointer: fine)").matches)
  navigator.mediaDevices
    ?.enumerateDevices()
    .then((devices) => {
      bodyOffered = devices.some((d) => d.kind === "videoinput");
      if (!body) showBodyMode(false);
    })
    .catch(() => {});
if (params.has("measure") && world)
  startMeasurement({
    model,
    world,
    audio,
    settings,
    chosen,
    beginRun,
    playable,
    overlay: $("#center-overlay"),
  });

// The input contract is deliberately independent of keyboard, camera, or gamepad.
export const arcade = {
  command: (action) => input.dispatch(action),
  getState: () => ({
    state: model.state,
    score: model.totalScore,
    distance: model.distance,
    bags: model.bags,
    lives: model.lives,
    lane: model.lane,
  }),
};
