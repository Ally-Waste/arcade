import "./style.css";
import { RunnerModel, STEP } from "./game/model.js";
import { InputController } from "./game/input.js";
import { GameWorld } from "./game/cinematic-world.js";
import { COMMUNITIES, COMMUNITY_DISTANCE } from "./game/route.js";
import { mountReviewControls } from "./game/review-controls.js";
import { GameAudio } from "./game/audio.js";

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
    bag: '<path d="m9 3 3 2 3-2-1 5c4 3 6 7 5 10-1 4-13 4-14 0-1-3 1-7 5-10L9 3Zm1 5h4"/>',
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
    vest: '<path d="M8 3 5 4 3 11v10h18V11l-2-7-3-1-4 5-4-5Zm4 5v13M3 15h18M7 4v11m10-11v11"/>',
    leaf: '<path d="M20 3C8 1 2 8 5 15s17 3 15-12ZM5 20 16 8"/>',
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
let settings = {
  muted: false,
  quality: "high",
  motion: !matchMedia("(prefers-reduced-motion: reduce)").matches,
  ...read("ally-arcade-settings-v2", {}),
};
const format = (n) => Math.floor(n).toLocaleString("en-US");
const best = () => Math.max(0, ...records.map((r) => Number(r.score) || 0));

document.querySelector("#app").innerHTML = `
  <a class="skip-link" href="#play-button">Skip to game</a>
  <header class="site-header wrap">
    <a class="brand" href="#games" aria-label="Ally Waste Arcade home"><span class="brand-art" aria-hidden="true"><span class="brand-leaf"></span><span class="brand-wordmark"></span></span><span class="brand-divider"></span><span class="arcade-word">ARCADE<span class="pixel-dot"></span></span></a>
    <nav aria-label="Main navigation"><a href="#games" class="active">The arcade <span>01</span></a><button data-dialog="how">How to play</button><a href="https://allywaste.com" target="_blank" rel="noopener">Meet Ally ${icon("external", 15)}</a></nav>
  </header>
  <main class="wrap">
    <section class="intro" id="games"><div><p class="eyebrow"><span class="status-dot"></span> OFF THE CLOCK. ON A ROLL.</p><h1>Good, clean <span>fun.</span><span class="twinkle" aria-hidden="true">✳</span></h1></div><p>Big on service. A little competitive.<br>Welcome to the lighter side of Ally Waste.</p></section>
    <section class="game-shell" aria-label="Breezeway Rush arcade game">
      <div class="cabinet-top"><span><span class="status-dot"></span> NOW PLAYING <b>001</b></span><span>BREEZEWAY RUSH</span><span class="cabinet-right">FREE PLAY ${icon("bolt", 12)}</span></div>
      <div class="game-stage" id="game-stage" tabindex="-1">
        <div class="world" id="world"></div><div class="scene-vignette"></div>
        <div class="scene-label"><span class="sun-icon">◒</span><span id="zone-label">PALM TERRACE<span>GARDEN APARTMENTS</span></span></div>
        <div class="hud" id="hud" hidden>
          <div class="hud-score"><span>SHIFT SCORE</span><strong id="score">000000</strong><div><span>${icon("bag", 14)} <b id="bags">0</b></span><span><b id="distance">0</b> m</span><span id="multiplier">×1</span></div></div>
          <div class="route-meter"><span id="route-caption">NEXT NEIGHBORHOOD</span><strong id="route-name">FOUNDRY LOFTS</strong><div><i id="route-progress"></i></div><small id="route-remaining">280 m to go</small></div>
          <div class="hud-right"><div class="lives" id="lives" aria-label="3 chances remaining">${icon("heart")}${icon("heart")}${icon("heart")}</div><button class="icon-button pause-button" id="pause-button" aria-label="Pause game">${icon("pause")}</button></div>
          <section class="service-objectives" id="service-objectives" aria-label="Service objectives">
            <span class="service-heading">SERVICE OBJECTIVES</span>
            <div class="service-goal" id="sweep-goal"><div><strong>Clean Sweep</strong><b id="sweep-count">0 / 6</b></div><small id="sweep-detail">Collect every marked bag · +250</small><div class="service-progress" id="sweep-progress" role="progressbar" aria-label="Clean Sweep bags" aria-valuemin="0" aria-valuemax="6" aria-valuenow="0"><i></i></div></div>
            <div class="service-goal" id="safety-goal"><div><strong>Safe Service</strong><b id="safety-count">280 m</b></div><small id="safety-detail">Collision-free community · +500</small><div class="service-progress" id="safety-progress" role="progressbar" aria-label="Collision-free community progress" aria-valuemin="0" aria-valuemax="280" aria-valuenow="0"><i></i></div></div>
          </section>
          <div class="power" id="power" hidden>${icon("magnet", 16)} BAG MAGNET <span id="power-time">9s</span><i class="power-meter" id="power-meter"></i></div>
        </div>
        <div class="menu-overlay" id="menu-overlay">
          <div class="game-intro" id="game-intro"><div class="game-category"><span>THE FIRST SHIFT</span><span>ENDLESS RUNNER</span></div><h2>BREEZEWAY<br><span>RUSH</span><span class="title-star" aria-hidden="true">✦</span></h2><p>High-vis on. Game on.<br>Grab the bags. Dodge the bulk. Own the shift.</p><button class="play-button" id="play-button">LET’S ROLL ${icon("arrow", 22)}</button><span class="start-hint">${icon("keyboard", 16)} Keyboard ready <span>·</span> Press Enter to start</span><div class="personal-best">${icon("trophy", 16)} YOUR BEST <strong id="intro-best">${format(best())}</strong></div></div>
          <div class="scene-sticker"><span>YOUR NEXT SHIFT<br>LOOKS A LITTLE DIFFERENT.</span><svg width="50" height="44" viewBox="0 0 50 44" aria-hidden="true"><path d="M4 3c24-1 31 10 25 28m-7-8 7 10 10-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></div>
        </div>
        <div class="center-overlay" id="center-overlay" hidden></div>
        <div id="pickup-feedback" aria-hidden="true"></div>
        <div class="game-toast" id="game-toast" role="status" aria-live="polite"></div>
        <div class="countdown" id="countdown" hidden aria-live="assertive"></div>
        <div class="touch-controls" id="touch-controls" hidden><button data-action="left" aria-label="Move left">←</button><button data-action="right" aria-label="Move right">→</button><button data-action="slide" aria-label="Slide">↓</button><button data-action="jump" aria-label="Jump">↑</button></div>
      </div>
      <div class="game-toolbar"><div class="keyboard-guide"><span><kbd>←</kbd><kbd>→</kbd> Move</span><span><kbd>↑</kbd> Jump</span><span><kbd>↓</kbd> Slide</span><span class="pause-guide"><kbd>esc</kbd> Pause</span></div><div class="tool-buttons"><button id="sound-button" aria-label="Mute sound" title="Toggle sound">${icon("sound", 18)}</button><button data-dialog="settings" aria-label="Game settings" title="Settings">${icon("settings", 18)}</button><span></span><button id="fullscreen-button" aria-label="Expand game" title="Expand game">${icon("expand", 18)}</button></div></div>
    </section>
    <section class="community-tour" aria-label="Choose your starting community"><div class="community-heading"><span class="small-tag">SAME ALLY. A WHOLE NEW NEIGHBORHOOD.</span><span id="tour-hint">Pick your first stop. Explore all five as you run.</span></div><div class="community-options">${COMMUNITIES.map((c, i) => `<button class="community-option ${i === 0 ? "selected" : ""}" data-community="${i}" aria-pressed="${i === 0}" style="--community-color:${c.color}"><span class="community-art art-${c.id}" aria-hidden="true"><i></i><i></i><i></i></span><span class="community-number">0${i + 1}</span><strong>${c.name}</strong><small>${c.type}</small><span class="community-arrow">↗</span></button>`).join("")}</div></section>
    <section class="below-game" aria-label="Game tips and personal records"><div class="game-description"><span class="small-tag">ONE MORE RUN?</span><h3>The best kind of trash run.</h3><p>Three lanes. Endless breezeways. A whole lot of bags.<br>Find your flow, stack your streak, and beat your best shift.</p><button class="text-button" data-dialog="how">Get the field guide ${icon("arrow", 16)}</button></div><div class="quick-tip"><span class="tip-icon safety-icon">${icon("vest", 26)}</span><span class="small-tag">SAFETY. EVERY SHIFT.</span><h4>Looking out for our team.</h4><p>High-vis vest. Gloves. Work shoes. Care for every community starts with care for our people.</p></div><button class="record-card" data-dialog="records"><span class="record-heading">${icon("trophy", 18)} PERSONAL BEST ${icon("external", 16)}</span><strong class="pixel" id="record-best">${format(best()).padStart(5, "0")}</strong><span>Big shift energy. <span>Your records →</span></span></button></section>
    <section class="next-section"><div><span class="small-tag">A GROWING COLLECTION</span><h3>First game. Many more good times.</h3><p>The arcade is just getting started. There’s more play on the way.</p></div><div class="next-game"><span class="locked-icon">${icon("lock", 20)}</span><div><span>GAME 002</span><strong>Next shift: loading…</strong></div><span class="coming-soon">COMING SOON</span></div></section>
    <section class="brand-cta"><span class="cta-symbol">${icon("leaf", 36)}</span><div><h3>We make real trash disappear, too.</h3><p>Valet trash. Bulk removal. Better communities.</p></div><a href="https://allywaste.com/services/" target="_blank" rel="noopener">See what Ally can do ${icon("external", 18)}</a></section>
  </main>
  <footer class="wrap"><span>© ${new Date().getFullYear()} Ally Waste. All play, all Ally. <button class="credits-button" data-dialog="credits">Game credits</button></span><span>MADE FOR A LITTLE FRIENDLY COMPETITION <span class="pixel-dot"></span></span></footer>
  <dialog id="info-dialog" aria-labelledby="dialog-title"><button class="dialog-close icon-button" aria-label="Close dialog">${icon("close")}</button><div id="dialog-content"></div></dialog>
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
  saved = false;
let previousFocus = null;
document.querySelectorAll("[data-community]").forEach(
  (button) =>
    (button.onclick = () => {
      if (!world) return;
      if (model.state === "over") goHome();
      const index = Number(button.dataset.community);
      world.selectCommunity(index);
      lastZone = -1;
      updateHUD();
      stage.scrollIntoView({
        block: "center",
        behavior: settings.motion ? "smooth" : "instant",
      });
      document.querySelectorAll("[data-community]").forEach((b) => {
        b.classList.toggle("selected", b === button);
        b.setAttribute("aria-pressed", String(b === button));
      });
    }),
);
function announce(message) {
  $("#announcement").textContent = message;
}
let serviceToastUntil = 0;
function toast(message, service = false) {
  const now = performance.now();
  if (!service && now < serviceToastUntil) return;
  if (service) serviceToastUntil = now + 2400;
  $("#game-toast").textContent = message;
  $("#game-toast").classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(
    () => $("#game-toast").classList.remove("visible"),
    2200,
  );
}
function onEvent(event) {
  if (event.type !== "pickup") audio.effect(event.type);
  if (event.type === "pickup") {
    world?.collect(event);
    if (event.magnetic) audio.effect("pull");
    if (event.combo % 8 === 0 && event.combo <= 32)
      toast(`${Math.min(5, 1 + event.combo / 8)}× MULTIPLIER · KEEP IT CLEAN`);
  }
  if (event.type === "service") {
    const message = event.awards
      .map((award) => `${award.title.toUpperCase()} · +${award.points}`)
      .join(" / ");
    toast(message, true);
    announce(
      `${event.awards.map((award) => award.title).join(" and ")} complete. ${event.points} bonus points.`,
    );
  }
  if (event.type === "magnet") {
    world?.collect(event);
    toast("BAG MAGNET · CLEAN SWEEP!");
  }
  if (event.type === "hit") {
    world?.burst(event.lane, true);
    stage.classList.add("hit");
    setTimeout(() => stage.classList.remove("hit"), 220);
    announce(`${model.lives} chances remaining`);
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
  });
  world.setQuality(settings.quality);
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
  $("#play-button").textContent = "3D UNAVAILABLE";
  $("#game-intro p").textContent =
    "This game needs WebGL 2. Try a current browser with graphics acceleration enabled.";
  console.error("Could not initialize the game renderer:", error);
}

if (world) {
  $("#play-button").disabled = true;
  $("#play-button").textContent = "LOADING YOUR SHIFT…";
  world.ready
    .then(() => {
      if (model.state === "ready") {
        try {
          const images = world.makeThumbnails();
          document.querySelectorAll(".community-art").forEach((art, i) => {
            art.innerHTML = `<img src="${images[i]}" alt="" />`;
            art.classList.add("rendered");
          });
        } catch (error) {
          console.warn("Community previews unavailable", error);
        }
      }
    })
    .then(() => {
      $("#play-button").disabled = false;
      $("#play-button").innerHTML = `LET’S ROLL ${icon("arrow", 22)}`;
    })
    .catch((error) => {
      $("#play-button").textContent = "ASSETS COULD NOT LOAD";
      $("#game-intro p").textContent =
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
  write("ally-arcade-settings-v2", settings);
}
updateSound();
function updateServiceGoals() {
  const enabled = model.servicesEnabled;
  $("#service-objectives").hidden = !enabled;
  $("#hud").classList.toggle("no-services", !enabled);
  if (!enabled) return;
  const { sweep, safety } = model.services.view(model.distance, model.time);
  $("#sweep-goal").dataset.state = sweep.state;
  $("#sweep-count").textContent =
    sweep.state === "waiting" ? "NEXT UP" : `${sweep.count} / ${sweep.total}`;
  $("#sweep-detail").textContent =
    sweep.state === "complete"
      ? "Every bag collected · +250"
      : sweep.state === "missed"
        ? "Bag missed · next stretch ahead"
        : sweep.state === "waiting"
          ? sweep.remaining === null
            ? "A fresh stretch is coming"
            : `Next marked trail in ${sweep.remaining} m`
          : "Collect every marked bag · +250";
  const sweepProgress = sweep.total ? sweep.count / sweep.total : 0;
  $("#sweep-progress i").style.transform = `scaleX(${sweepProgress})`;
  $("#sweep-progress").setAttribute("aria-valuemax", String(sweep.total || 1));
  $("#sweep-progress").setAttribute("aria-valuenow", String(sweep.count));
  $("#safety-goal").dataset.state = safety.state;
  $("#safety-count").textContent =
    safety.state === "complete" ? "COMPLETE" : `${safety.remaining} m`;
  $("#safety-detail").textContent =
    safety.state === "complete"
      ? "Community cleared safely · +500"
      : safety.state === "missed"
        ? "Fresh chance next community"
        : "Collision-free community · +500";
  $("#safety-progress i").style.transform =
    `scaleX(${safety.state === "complete" ? 1 : safety.progress})`;
  $("#safety-progress").setAttribute(
    "aria-valuenow",
    String(
      safety.state === "complete"
        ? COMMUNITY_DISTANCE
        : COMMUNITY_DISTANCE - safety.remaining,
    ),
  );
}
function updateHUD() {
  updateServiceGoals();
  $("#score").textContent = String(model.totalScore).padStart(6, "0");
  $("#bags").textContent = model.bags;
  $("#distance").textContent = format(model.distance);
  $("#multiplier").textContent = `×${model.multiplier}`;
  $("#lives").innerHTML = [0, 1, 2]
    .map(
      (i) =>
        `<span class="${i >= model.lives ? "empty" : ""}">${icon("heart", 18)}</span>`,
    )
    .join("");
  $("#lives").setAttribute("aria-label", `${model.lives} chances remaining`);
  const routeZone = world?.currentTheme(model) ?? 0;
  $("#route-name").textContent =
    COMMUNITIES[(routeZone + 1) % COMMUNITIES.length].name.toUpperCase();
  $("#route-progress").style.width =
    `${((model.distance % COMMUNITY_DISTANCE) / COMMUNITY_DISTANCE) * 100}%`;
  $("#route-remaining").textContent =
    `${Math.ceil(COMMUNITY_DISTANCE - (model.distance % COMMUNITY_DISTANCE))} m to go`;
  $("#power").hidden = model.magnet <= 0;
  $("#power-time").textContent = `${Math.ceil(model.magnet)}s`;
  $("#power-meter").style.transform =
    `scaleX(${Math.max(0, model.magnet / 9)})`;
  $("#power").classList.toggle(
    "expiring",
    model.magnet > 0 && model.magnet < 2,
  );
  $("#route-caption").textContent = reviewRun
    ? "FIELD GUIDE"
    : "NEXT NEIGHBORHOOD";
  if (reviewRun) {
    $("#route-name").textContent =
      reviewKind === "run"
        ? "SCENERY REHEARSAL"
        : reviewKind === "sequence"
          ? model.sequence?.phase === "breather"
            ? "TAKE A BREATHER"
            : (model.sequence?.name.toUpperCase() ?? "FIND YOUR LINE")
          : "MAGNET PRACTICE";
    $("#route-remaining").textContent = "Practice scores are not saved";
    $("#route-progress").style.width =
      `${Math.min(100, (model.distance / reviewDistance) * 100)}%`;
  }
  const zone = world?.currentTheme(model) ?? 0;
  if (zone !== lastZone) {
    lastZone = zone;
    const community = COMMUNITIES[zone];
    if (model.state === "running")
      toast(`NEXT STOP: ${community.name.toUpperCase()}`);
    $("#zone-label").innerHTML =
      `${community.name.toUpperCase()}<span>${community.type}</span>`;
  }
  document
    .querySelectorAll("[data-community]")
    .forEach(
      (button) => (button.disabled = !["ready", "over"].includes(model.state)),
    );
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
  const bounds = $(".game-shell").getBoundingClientRect();
  if (bounds.top < 0 || bounds.bottom > innerHeight)
    stage.scrollIntoView({
      block: "center",
      behavior: settings.motion ? "smooth" : "instant",
    });
  audio.unlock();
  world.reset();
  model.reset();
  model.state = "countdown";
  lastZone = 0;
  saved = false;
  accumulator = 0;
  lastZone = world.startTheme;
  $("#zone-label").innerHTML =
    `${COMMUNITIES[lastZone].name.toUpperCase()}<span>${COMMUNITIES[lastZone].type}</span>`;
  $("#menu-overlay").hidden = true;
  $("#hud").hidden = false;
  $("#touch-controls").hidden = false;
  hideCenter();
  stage.classList.add("playing");
  stage.focus({ preventScroll: true });
  input.active = false;
  updateHUD();
  let count = 3;
  $("#countdown").hidden = false;
  $("#countdown").textContent = count;
  audio.tone(440, 0.08, "sine", 0.07);
  clearInterval(countdownTimer);
  countdownTimer = setInterval(() => {
    count--;
    if (count > 0) {
      $("#countdown").textContent = count;
      audio.tone(440, 0.08, "sine", 0.07);
    } else {
      clearInterval(countdownTimer);
      $("#countdown").hidden = true;
      model.start();
      input.active = true;
      audio.tone(880, 0.15, "sine", 0.07);
      toast("GRAB THE BAGS. FIND YOUR FLOW.");
      if (document.hidden || dialog.open) model.command("pause");
    }
  }, 650);
}
function showPause() {
  $("#center-overlay").hidden = false;
  $("#center-overlay").innerHTML =
    `<div class="result-card pause-card"><span class="small-tag">TAKE A BREATHER</span><h2>ON A BREAK.</h2><p>Your shift will be right here.</p><button class="play-button" id="resume-button">KEEP ROLLING ${icon("play", 19)}</button><button class="secondary-button" id="restart-button">Start a fresh shift</button><button class="pause-home" id="pause-home">Back to arcade</button><span class="start-hint">Press Esc to resume</span></div>`;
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
  const serviceSummary = model.servicesEnabled
    ? `<div class="result-services"><span><b>${model.services.cleanSweeps}</b> CLEAN SWEEPS</span><span><b>${model.services.safeCommunities}</b> SAFE COMMUNITIES</span><small>+${format(model.services.bonus)} service bonus included in your score</small></div>`
    : "";
  if (!saved && !reviewRun) {
    records.push({
      score,
      bags: model.bags,
      distance: Math.floor(model.distance),
      cleanSweeps: model.services.cleanSweeps,
      safeCommunities: model.services.safeCommunities,
      serviceBonus: model.services.bonus,
      date: new Date().toISOString(),
    });
    records = records.sort((a, b) => b.score - a.score).slice(0, 10);
    write("ally-arcade-records-v1", records);
    saved = true;
  }
  $("#intro-best").textContent = format(best());
  $("#record-best").textContent = format(best()).padStart(5, "0");
  $("#touch-controls").hidden = true;
  $("#center-overlay").hidden = false;
  $("#center-overlay").innerHTML =
    `<div class="result-card"><span class="small-tag">${reviewRun ? "PRACTICE COMPLETE" : score > previousBest ? "NEW PERSONAL BEST ✦" : "THAT’S A WRAP"}</span><h2>SHIFT COMPLETE.</h2><div class="result-score pixel">${format(score)}</div><span class="score-label">TOTAL POINTS</span><div class="result-stats"><span><b>${model.bags}</b>BAGS COLLECTED</span><span><b>${format(model.distance)} m</b>DISTANCE COVERED</span></div>${serviceSummary}<button class="play-button" id="again-button">ONE MORE SHIFT ${icon("arrow", 20)}</button><div class="result-actions"><button id="share-button">Copy my score</button><button id="home-button">Back to arcade</button></div></div>`;
  $("#again-button").onclick = beginRun;
  $("#home-button").onclick = goHome;
  $("#share-button").onclick = async () => {
    const text = `I scored ${format(score)} points and collected ${model.bags} bags in Breezeway Rush at Ally Arcade!`;
    try {
      await navigator.clipboard.writeText(text);
      $("#share-button").textContent = "Score copied!";
    } catch {
      $("#share-button").textContent = "Copy unavailable";
      toast(text);
    }
  };
  $("#again-button").focus({ preventScroll: true });
  announce(
    `Shift complete. ${format(score)} points. ${model.bags} bags collected.`,
  );
}
function goHome() {
  reviewRun = false;
  clearInterval(countdownTimer);
  model.reset();
  model.state = "ready";
  world.reset();
  input.active = false;
  $("#menu-overlay").hidden = false;
  $("#hud").hidden = true;
  $("#countdown").hidden = true;
  $("#touch-controls").hidden = true;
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
  settings.muted = !settings.muted;
  updateSound();
};
let expanded = false;
function setExpanded(value) {
  expanded = value;
  $(".game-shell").classList.toggle("is-expanded", value);
  document.body.style.overflow = value ? "hidden" : "";
  $("#fullscreen-button").setAttribute(
    "aria-label",
    value ? "Exit expanded view" : "Expand game",
  );
  world?.resize();
}
$("#fullscreen-button").onclick = () => setExpanded(!expanded);
document.querySelectorAll("[data-action]").forEach((button) =>
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    input.dispatch(button.dataset.action, "touch");
  }),
);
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
document.addEventListener("visibilitychange", () => {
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
    '<div class="result-card"><h2>QUICK PIT STOP.</h2><p>The graphics connection was interrupted. Reload to get rolling again.</p><button class="play-button" onclick="location.reload()">RELOAD GAME</button></div>';
});

const dialog = $("#info-dialog");
function openDialog(type) {
  previousFocus = document.activeElement;
  if (model.state === "running") model.command("pause");
  if (type === "how")
    $("#dialog-content").innerHTML =
      `<span class="small-tag">BREEZEWAY RUSH · FIELD GUIDE</span><h2 id="dialog-title">Find your flow.</h2><p class="dialog-intro">You’re the valet. The breezeway is your route.<br>Make this your cleanest shift yet.</p><div class="guide-grid"><div>${icon("arrow", 28)}<h3>Pick your lane</h3><p><kbd>←</kbd> <kbd>→</kbd> or <kbd>A</kbd> <kbd>D</kbd><br>Move between three lanes.</p></div><div>${icon("jump", 28)}<h3>Clear the boxes</h3><p><kbd>↑</kbd> <kbd>W</kbd> or <kbd>space</kbd><br>Jump over cardboard boxes.</p></div><div>${icon("slide", 28)}<h3>Keep a low profile</h3><p><kbd>↓</kbd> or <kbd>S</kbd><br>Slide under striped barriers.</p></div></div><div class="guide-details"><p>${icon("bag")} <span><b>Pick up tied trash bags.</b> Each bag earns 25 points. Every 8 consecutive bags raises your multiplier, up to 5×.</span></p><p>${icon("bolt")} <span><b>Grab the glowing magnet.</b> Pull in bags from every lane for 9 seconds.</span></p><p>${icon("trophy")} <span><b>Complete your service objectives.</b> Collect every green-ringed bag in a stretch for a 250-point Clean Sweep. Finish a whole community without a collision for 500 Safe Service points. A missed goal resets at the next stretch or community.</span></p><p>${icon("heart")} <span><b>Follow the rhythm.</b> Bag trails guide you through short obstacle sequences, with clear stretches between them. Jump or slide to stay on the bag trail, or take an open lane.</span></p><p>${icon("heart")} <span><b>Watch out for bulk furniture.</b> Change lanes around tall furniture piles. You have 3 chances; a collision resets your streak.</span></p></div><p class="dialog-note">Pause with <kbd>Esc</kbd> or <kbd>P</kbd>. Your best shifts are saved on this device. No account needed.</p><div class="guide-actions"><button class="play-button" id="guide-done">GOT IT ${icon("arrow", 18)}</button><button class="secondary-button" id="guide-practice">Try the magnet</button></div>`;
  if (type === "credits")
    $("#dialog-content").innerHTML =
      `<span class="small-tag">THE PEOPLE BEHIND THE PLAY</span><h2 id="dialog-title">Game credits.</h2><div class="credits-content"><h3>Our valet</h3><p>Based on <a href="https://studio.blender.org/characters/snow/v4/" target="_blank" rel="noopener">Snow v4</a>. Snow Rig (CC) Blender Foundation | <a href="https://studio.blender.org" target="_blank" rel="noopener">studio.blender.org</a>.</p><p>Licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">Creative Commons Attribution 4.0</a>. Adapted for Ally Waste with safety workwear, branding, game animation, materials, and web optimization. Blender Foundation does not endorse this game.</p><h3>World &amp; sound</h3><p>Original community scenery, trash bags, gameplay effects, and synthesized arcade audio. Selected environment textures and daylight lighting from <a href="https://polyhaven.com" target="_blank" rel="noopener">Poly Haven</a> (CC0).</p><h3>Type &amp; technology</h3><p>Geist and Geist Pixel by Vercel. Built with Three.js and Meshoptimizer. <a href="/SNOW-LICENSE.txt" target="_blank" rel="noopener">Character attribution and license</a>.</p></div>`;
  if (type === "records")
    $("#dialog-content").innerHTML =
      `<span class="small-tag">YOUR CORNER OF THE ARCADE</span><h2 id="dialog-title">Best shifts.</h2><p class="dialog-intro">A little friendly competition. With yourself.</p>${records.length ? `<div class="records-list">${records.map((r, i) => `<div><span class="rank">${String(i + 1).padStart(2, "0")}</span><span><b>${format(r.score)} pts</b><small>${format(r.bags)} bags · ${format(r.distance)} m</small></span><time>${new Date(r.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</time>${i === 0 ? icon("trophy", 20) : ""}</div>`).join("")}</div>` : `<div class="empty-records">${icon("trophy", 44)}<h3>Your first shift is calling.</h3><p>Finish a run to put your name on the board.</p></div>`}<p class="dialog-note">Personal records live in this browser on this device.</p>`;
  if (type === "settings")
    $("#dialog-content").innerHTML =
      `<span class="small-tag">MAKE YOURSELF AT HOME</span><h2 id="dialog-title">Your setup.</h2><p class="dialog-intro">A few small tweaks for your kind of play.</p><div class="settings-list"><label><span><b>Arcade audio</b><small>A light beat and satisfying little pickups.</small></span><input type="checkbox" id="audio-setting" ${!settings.muted ? "checked" : ""}></label><label><span><b>Extra motion</b><small>Camera feedback, particles, and moving preview.</small></span><input type="checkbox" id="motion-setting" ${settings.motion ? "checked" : ""}></label><label><span><b>Graphics quality</b><small>Try Performance for a smoother run.</small></span><select id="quality-setting"><option value="auto">Balanced</option><option value="high">Cinematic</option><option value="low">Performance</option></select></label></div><p class="dialog-note">Keyboard: arrows or WASD · Jump: Space · Pause: Esc</p>`;
  dialog.showModal();
  $("#guide-done")?.addEventListener("click", () => dialog.close());
  $("#guide-practice")?.addEventListener("click", () => {
    dialog.close();
    rehearseShift("magnet");
  });
  if (type === "settings") {
    $("#quality-setting").value = settings.quality;
    $("#audio-setting").onchange = (e) => {
      settings.muted = !e.target.checked;
      audio.unlock();
      updateSound();
    };
    $("#motion-setting").onchange = (e) => {
      settings.motion = e.target.checked;
      if (world) world.lowMotion = !settings.motion;
      document.documentElement.classList.toggle(
        "reduced-motion",
        !settings.motion,
      );
      write("ally-arcade-settings-v2", settings);
    };
    $("#quality-setting").onchange = (e) => {
      settings.quality = e.target.value;
      world?.setQuality(settings.quality);
      write("ally-arcade-settings-v2", settings);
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

const debug = new URLSearchParams(location.search).has("debug");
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
  $("#menu-overlay").hidden = true;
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
        ? "FOLLOW THE BAGS · READ THE RHYTHM"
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
    accumulator += dt;
    while (accumulator >= STEP) {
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
      model.state === "running",
      model.y < 0.04 && model.slide <= 0,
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
