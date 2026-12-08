// A crew phone. It joins the room, claims a seat, draws that seat's view of
// the state the big screen streams, and sends taps back.
//
// With three players the dispatch or service phone becomes the Coordinator
// and shows both jobs; the screen decides and says so in view.merged.

import "../shared/base.css";
import "./phone.css";
import { JOBS, PROPERTIES, VALET_RUN } from "../game/content.js";
import { ValetCut } from "../shared/valet-cut.js";
import { JobCut } from "../shared/jobs/job-cut.js";
import { cargoFromLooks } from "../shared/cargo.js";
import { drawMap } from "../shared/minimap.js";
import { sfx, unlockAudio } from "../shared/audio.js";
import { connectRoom, ROLE_INFO } from "../shared/net.js";
import { seatsFor, TEAMS } from "../shared/teams.js";
import { BASE } from "../shared/base.js";
// A phone only makes sound once it has been touched.
// iOS lets sound start on some gestures and not others, so try on each.
for (const type of ["pointerdown", "touchend", "click", "keydown"]) addEventListener(type, unlockAudio, { capture: true });

const $ = (id) => document.getElementById(id);
const ROLES = ["driver", "dispatch", "arm", "service"];
// The name is remembered across visits; the player id and seat only for this
// tab, so a reload keeps the seat and two tabs never share one.
const storage = (area) => ({
  get: (k) => {
    try {
      return area().getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      area().setItem(k, v);
    } catch {
      // Private mode: the seat still works, it just isn't remembered.
    }
  },
});
const store = storage(() => localStorage);
const tab = storage(() => sessionStorage);

const playerId = tab.get("route-crew-id") || crypto.randomUUID?.() || String(Math.random()).slice(2);
tab.set("route-crew-id", playerId);

let room = null;
let code = (new URLSearchParams(location.search).get("room") || "").toUpperCase().replace(/[^A-Z]/g, "");
let myRole = null;
let wantRole = null;
let crew = {};
// The room's mode and every team's seats (teams[i] = { role: name }); crew
// is teams[0]. In VS a seat is a role on a team.
let mode = "friendly";
let teams = [{}];
let myTeam = 0;
let wantTeam = 0;
let phase = "lobby";
let state = null;
let stateAt = 0;
let domAt = 0; // when the page's text was last redrawn from a state
let view = null; // dispatch | arm | service | coordinator
let map = null; // the street grid, sent twice a second
let hitMap = null; // finds the street under a tap on the map

$("name").value = store.get("route-crew-name") || "";

function show(id) {
  for (const s of document.querySelectorAll(".screen")) s.classList.toggle("hidden", s.id !== id);
  if (id !== "game") document.body.classList.remove("driver-seat");
}

// Vibration patterns: milliseconds on, off, on, ... A crash is one hard
// thump and a rattle that dies away; a big one (a car, a van, a person) hits
// harder and rattles longer. A pickup is a quick, light short-short-long,
// like a little "ta-da"; a return pickup gets one more beat.
const BUZZ = {
  crash: [130, 35, 60, 35, 35, 45, 20],
  bigCrash: [240, 40, 100, 35, 65, 40, 40, 50, 25],
  got: [16, 50, 16, 50, 48],
  gold: [16, 45, 16, 45, 16, 45, 80],
};

// iPhones have no vibration API. Since iOS 18 a switch-style checkbox gives
// one light tap when it is toggled, so there a pattern is played as a run of
// taps: one where each buzz starts, more through a long one.
let tapper = null;
function tap() {
  if (!tapper) {
    tapper = document.createElement("label");
    tapper.ariaHidden = "true";
    tapper.style.cssText = "position:fixed;left:-99px;top:0;opacity:0;pointer-events:none";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    tapper.append(input);
    document.body.append(tapper);
  }
  tapper.click();
}

function vibrate(p) {
  if (navigator.vibrate) return void navigator.vibrate(p);
  let at = 0;
  [].concat(p).forEach((ms, i) => {
    if (i % 2 === 0) for (let t = 0; t < ms; t += 28) setTimeout(tap, at + t);
    at += ms;
  });
}

let wakeLock = null;
async function keepAwake() {
  try {
    wakeLock ??= await navigator.wakeLock?.request("screen");
    wakeLock?.addEventListener("release", () => (wakeLock = null));
  } catch {
    // Not supported or not allowed; the phone may dim, nothing breaks.
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

const PAIR = { dispatch: "service", service: "dispatch" };

// ---- joining ----

function renderRoles() {
  if (mode === "vs") return renderTeamRoles();
  $("roles").innerHTML = ROLES.map((r) => {
    const taken = crew[r] && r !== myRole;
    return `<button class="role-card ${taken ? "taken" : ""}" data-role="${r}" ${taken ? "disabled" : ""}>
      <b>${ROLE_INFO[r].title}</b>
      <span>${taken ? `Taken by ${escapeHtml(crew[r])}` : ROLE_INFO[r].short}</span>
    </button>`;
  }).join("");
}

// VS: the seats grouped by team, each team in its colour.
function renderTeamRoles() {
  const byTeam = [];
  for (const [r, t] of seatsFor(mode)) (byTeam[t] ??= []).push(r);
  $("roles").innerHTML = byTeam
    .map((roles, t) => `<div class="team-roles" style="--team:${TEAMS[t].colour}"><h2>${TEAMS[t].name}</h2>${roles
      .map((r) => {
        const holder = teams[t]?.[r];
        const taken = holder && !(r === myRole && t === myTeam);
        return `<button class="role-card ${taken ? "taken" : ""}" data-role="${r}" data-team="${t}" ${taken ? "disabled" : ""}>
          <b>${ROLE_INFO[r].title}</b>
          <span>${taken ? `Taken by ${escapeHtml(holder)}` : ROLE_INFO[r].short}</span>
        </button>`;
      })
      .join("")}</div>`)
    .join("");
}

// In VS the phone wears its team's colour from taking a seat to game over.
function renderTeamColour() {
  const on = mode === "vs" && !!myRole;
  if (on) document.documentElement.style.setProperty("--team", TEAMS[myTeam].colour);
  document.body.toggleAttribute("data-team", on);
}

$("roles").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-role]");
  if (!btn || btn.disabled) return;
  const name = $("name").value.trim();
  if (!name) {
    $("joinMsg").textContent = "Add your name first.";
    $("name").focus();
    return;
  }
  if (!code) {
    code = $("code").value.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(code)) {
      $("joinMsg").textContent = "Enter the four-letter room code from the big screen.";
      code = "";
      return;
    }
    connect();
  }
  store.set("route-crew-name", name);
  wantRole = btn.dataset.role;
  wantTeam = Number(btn.dataset.team ?? 0);
  tab.set("route-crew-seat", `${code}:${wantRole}:${wantTeam}`);
  room.send({ t: "join", role: wantRole, team: wantTeam, name });
  keepAwake();
});

// Before the shift starts anyone can hand their job back and pick another.
$("switchBtn").onclick = $("driveSwitch").onclick = () => {
  if (phase !== "lobby") return;
  room.send({ t: "leave" });
  tab.set("route-crew-seat", "");
  myRole = wantRole = null;
  renderTeamColour();
  show("join");
  renderRoles();
};

function connect() {
  room = connectRoom(code, { id: playerId }, {
    onMessage,
    onStatus(s, e) {
      $("link").textContent = s === "open" ? `Room ${code} · connected` : `Room ${code} · reconnecting…`;
      if (s === "open" && wantRole) room.send({ t: "join", role: wantRole, team: wantTeam, name: $("name").value.trim() });
      if (s === "closed" && e?.code === 4001) $("joinMsg").textContent = "This seat moved to another tab.";
    },
  });
}

function seatTitle() {
  return ROLE_INFO[PAIR[myRole] && !crew[PAIR[myRole]] ? "coordinator" : myRole];
}

function onMessage(m) {
  if (m.t === "crew") {
    crew = m.crew;
    mode = m.mode ?? "friendly";
    teams = m.teams ?? [m.crew];
    // A seat the room no longer has for this phone (the mode changed, say):
    // back to picking one.
    if (myRole && teams[myTeam]?.[myRole] === undefined && phase !== "play" && phase !== "paused") {
      const gone = !seatsFor(mode).some(([r, t]) => r === myRole && t === myTeam);
      myRole = null;
      if (gone) {
        wantRole = null;
        tab.set("route-crew-seat", "");
        if (phase === "lobby") show("join");
      }
    }
    renderTeamColour();
    renderRoles();
    if (myRole) renderWait();
  } else if (m.t === "joined") {
    myRole = m.role;
    myTeam = wantTeam = m.team ?? 0;
    renderTeamColour();
    $("joinMsg").textContent = "";
    renderWait();
    if (phase === "play" || phase === "paused") enterGame();
    else standBy("Waiting for the shift to start");
  } else if (m.t === "taken") {
    wantRole = null;
    $("joinMsg").textContent = `${ROLE_INFO[m.role].title} was just taken. Pick another seat.`;
  } else if (m.t === "state") {
    onState(m);
  } else if (m.t === "board" && m.entry) {
    $("overRank").textContent = `#${m.entry.rank} all time`;
  }
}

// Between shifts everyone waits, except the driver, who keeps the wheel on
// screen to get the feel of it before the clock starts.
function standBy(note) {
  if (myRole !== "driver") return show("wait");
  if (view !== "driver" || $("game").classList.contains("hidden")) enterGame("driver");
  $("driveNext").textContent = note;
}

function renderWait() {
  const info = seatTitle();
  $("waitRole").textContent = mode === "vs" ? `${TEAMS[myTeam].name} ${info.title}` : info.title;
  $("waitBlurb").textContent = info.short;
}

// ---- game state ----

function onState(m) {
  const was = phase;
  phase = m.phase;
  $("driveSwitch").classList.toggle("hidden", phase !== "lobby");
  $("switchBtn").classList.toggle("hidden", phase !== "lobby");
  if (!myRole) return;
  $("pausedNote").classList.toggle("hidden", phase !== "paused");
  if (phase === "countdown") {
    standBy(m.count ? `Starting in ${m.count}…` : "Go!");
    $("waitNote").textContent = m.count ? `Starting in ${m.count}…` : "Go!";
    if (was !== "countdown") vibrate(80);
  } else if ((phase === "play" || phase === "paused") && m.view) {
    state = m.view;
    if (m.map) map = m.map;
    stateAt = performance.now();
    const nextView = driverJobs() ? "arm" : state.merged && PAIR[myRole] ? "coordinator" : myRole;
    if (nextView !== view || $("game").classList.contains("hidden")) enterGame(nextView);
    if (view === "arm") startArm();
    for (const e of m.ev) onEvent(e);
    // States come 30 times a second; the page's text and lists only need
    // redrawing about 15 times, or at once when something happened. (The
    // loader's view draws itself every frame from the latest state.)
    const now = performance.now();
    if (m.ev.length || m.map || now - domAt > 60 || phase !== was) {
      domAt = now;
      renderCommon();
      if (view === "driver") renderDrive();
      if (view === "dispatch" || view === "coordinator") renderDispatch();
      if (view === "service" || view === "coordinator") renderService();
    }
  } else if (phase === "over" && m.result) {
    show("over");
    $("overTeam").textContent = m.result.team;
    $("overScore").textContent = m.result.score.toLocaleString();
    if (was !== "over") {
      $("overRank").textContent = "";
      vibrate([60, 60, 60]);
    }
    if (mode === "vs") renderVsOver(m.result);
  } else if (phase === "lobby") {
    standBy("Waiting for the shift to start");
    $("waitNote").textContent = "Waiting for start…";
  }
}

// A driver with no loader plays the truck's mini-games and valet hallway: the
// phone leaves the wheel for them, the same screen the loader gets, and goes
// back to the wheel when they end. The truck is parked meanwhile.
function driverJobs() {
  return myRole === "driver" && state?.jobsBy === "driver" && (!!state.arm.job || state.arm.valet > 0);
}

// VS: the team's result against the other team's.
function renderVsOver(r) {
  const rivals = r.rivals ?? state?.rivals ?? [];
  const best = Math.max(-Infinity, ...rivals.map((x) => x.score));
  $("overTeam").textContent = r.score > best ? "Won" : r.score < best ? "Lost" : "Tied";
  $("overRank").innerHTML = rivals.map((x) => `<span style="color:${TEAMS[x.team].colour}">${TEAMS[x.team].name} ${x.score.toLocaleString()}</span>`).join(" · ");
}

// Back at the wheel from a mini-game: the phone has been turned to portrait
// and back, which leaves the steering wherever the turning left it. Centre
// it as RE-CENTRE would, now and again as the phone settles in landscape.
let recentreUntil = 0;
function recentreSoon() {
  recentreUntil = performance.now() + 2500;
  for (const ms of [0, 300, 700, 1200, 2000]) setTimeout(() => view === "driver" && Object.assign(driving, { angle: 0, lastTilt: null, lastYaw: null }), ms);
}
addEventListener("orientationchange", () => performance.now() < recentreUntil && recentreSoon());

function enterGame(next = driverJobs() ? "arm" : state?.merged && PAIR[myRole] ? "coordinator" : myRole) {
  if (view === "arm" && next === "driver" && myRole === "driver") recentreSoon();
  view = next;
  show("game");
  const seat = myRole === "driver" ? "driver" : view;
  $("gRole").textContent = mode === "vs" ? `${TEAMS[myTeam].name} ${ROLE_INFO[seat].title}` : ROLE_INFO[seat].title;
  $("game").classList.toggle("coord", view === "coordinator");
  $("dispatch").classList.toggle("hidden", view !== "dispatch" && view !== "coordinator");
  $("service").classList.toggle("hidden", view !== "service" && view !== "coordinator");
  $("arm").classList.toggle("hidden", view !== "arm");
  $("drive").classList.toggle("hidden", view !== "driver");
  // A driver keeps the landscape layout through a mini-game too, so the
  // phone never has to be turned round and back.
  document.body.classList.toggle("driver-seat", myRole === "driver" && (view === "driver" || view === "arm"));
  dispatchKey = serviceKey = null;
  if (view === "arm") startArm();
  else if (armJob?.busy) armJob.stop(); // a driver back at the wheel
}

function renderCommon() {
  const t = state.time;
  $("gTime").textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
  $("gScore").textContent = state.score.toLocaleString();
  // VS: the other team's score beside this one's, each in its colour.
  const rival = mode === "vs" ? state.rivals?.[0] : null;
  $("gRival").classList.toggle("hidden", !rival);
  if (rival) {
    $("gRival").textContent = rival.score.toLocaleString();
    $("gRival").style.color = TEAMS[rival.team].colour;
  }
}

let flashTimer = 0;
function flash(text, tone = "") {
  const el = $("flash");
  el.textContent = text;
  el.className = `flash show ${tone}`;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => (el.className = "flash"), 1300);
}

const GOT_WORDS = {
  trashout: "Trash out", cardboard: "Cardboard", dumpster: "Leveled", compactor: "Staged",
  valet: "Valet bags", chute: "Chute cart", bluebag: "Green/blue bags", organics: "Organics", bulkplus: "Bulk Plus",
  cleanup: "Trash area swept", wash: "Pad washed", odor: "Deodorized",
};

function onEvent(e) {
  const routes = view === "dispatch" || view === "coordinator";
  const desk = view === "service" || view === "coordinator";
  if (e.k === "stage") {
    flash(`Next stop: ${PROPERTIES[e.stage].title}`, "gold");
    vibrate([80, 40, 80]);
  }
  // The whole crew feels a hit, and a pickup.
  if (e.k === "crash") vibrate(e.ped || ["parked car", "delivery van", "taxi"].includes(e.what) ? BUZZ.bigCrash : BUZZ.crash);
  if (e.k === "got" && e.pts > 0) vibrate(e.callback ? BUZZ.gold : BUZZ.got);
  if (view === "arm") {
    if (e.k === "got") {
      const what = e.kind === "waste" || e.kind === "recyclable" ? e.look : GOT_WORDS[e.kind];
      const how = e.pts > 0 ? { green: "PERFECT! ", red: "Sloppy. " }[e.zone] ?? "" : "";
      flash(how + (e.callback ? `★ Return pickup +${e.pts}` : `${what} +${e.pts}${e.yards ? ` · ${e.yards} yd` : ""}`), e.zone === "green" || e.callback ? "gold" : e.zone === "red" ? "warn" : "good");
      if (e.zone === "green" && e.pts > 0) vibrate(BUZZ.gold);
    } else if (e.k === "excluded") {
      flash(`${e.item} is excluded! −150`, "bad");
      vibrate([120, 60, 120]);
    } else if (e.k === "valetStart") {
      // The words are on the stage itself (see armTitle), not a passing toast.
      sfx.whistle();
      vibrate([90, 70, 220]);
    } else if (e.k === "valetCan") {
      flash(e.got ? `Bag ${e.i + 1} in the cart +${e.pts}` : e.wrong ? "Wrong side! That bag stays" : "Walked past a can", e.got ? "good" : "bad");
      vibrate(e.got ? BUZZ.got : [120, 60, 120]);
    } else if (e.k === "valetDone") {
      flash(e.clean ? `Clean hallway! All five bags +${e.pts}` : `${e.got} of 5 bags out`, e.clean ? "gold" : "warn");
    } else if (e.k === "jobStart") {
      sfx.whistle();
      vibrate([90, 70, 220]);
    } else if (e.k === "jobGot") {
      flash(e.left ? `Cleared +${e.pts} · ${e.left} to go` : `Cleared +${e.pts}`, "good");
      vibrate(BUZZ.got);
    } else if (e.k === "jobClean") {
      flash(`All clear! +${e.pts}`, "gold");
      vibrate(BUZZ.gold);
    } else if (e.k === "jobDone") {
      if (!e.clean) flash(`Time! ${e.got} of ${e.of} cleared`, "warn");
    } else if (e.k === "noreach") flash("Too far! Tell the driver to steer over", "warn");
    else if (e.k === "full") flash(`No room for ${e.need} yd! Need a dump`, "warn");
    else if (e.k === "missed") flash(e.callback ? "Missed the return pickup!" : "Missed one", "bad");
    else if (e.k === "skipped") flash(`Excluded logged: ${e.item} +25`, "good");
    else if (e.k === "lead") flash(`Trailer full: bulk lead for ${e.item}`, "warn");
  }
  if (routes) {
    if (e.k === "offroute") {
      flash("Driver took another street. Rerouting", "warn");
      vibrate([120, 60, 120]);
    } else if (e.k === "goal") {
      flash(`Stop ${e.n}: ${e.name}`, "good");
    } else if (e.k === "unstop") {
      flash(`${e.name} is off the route`);
    } else if (e.k === "nostop") {
      flash(e.why === "full" ? "The route is full: ten stops at most" : "That street is at another property: plan it on the way there", "warn");
    } else if (e.k === "undo") {
      flash(e.n ? `Last stop taken off: ${e.n} left` : "The route is empty");
    } else if (e.k === "rush") {
      ask({
        id: `rush:${e.t}`,
        tone: "gold",
        title: `★ Rush order: ${e.name}`,
        text: `Pickups there pay double for ${e.secs}s, and getting there in time pays 75.`,
        secs: Math.min(14, e.secs),
        answers: [
          ["Go now", { a: "goal", key: e.key, at: 0 }],
          ["Skip", null],
        ],
      });
    } else if (e.k === "planned") {
      const row = starRow(e.stars);
      flash(
        !e.stars
          ? "No route locked in: tap streets to add stops"
          : e.over > 0
            ? `${row} Locked in +${e.pts}. The trailer will overfill: add a dump`
            : e.stars === 3
              ? `${row} You matched the GPS! ${e.blocks} blocks +${e.pts}`
              : `${row} ${e.blocks} blocks, par ${e.par} +${e.pts}`,
        e.stars >= 2 ? "gold" : "warn",
      );
      vibrate(e.stars >= 2 ? BUZZ.gold : 60);
    } else if (e.k === "rushmade") {
      flash(`Rush order made! +${e.pts}, pickups pay double`, "gold");
    } else if (e.k === "rushover") {
      flash(`Rush order at ${e.name} ran out`, "warn");
    } else if (e.k === "roadwork") {
      if (e.stop)
        ask({
          id: `work:${e.t}`,
          tone: "bad",
          title: `⛔ ${e.note}: ${e.name}`,
          text: `One of your stops is closed for ${e.secs}s. Nothing to collect there until it reopens.`,
          secs: 14,
          answers: [
            ["Drop the stop", { a: "goal", key: e.key }],
            ["Keep it", null],
          ],
        });
      else flash(e.onRoute ? `${e.note} on your route: ${e.name}. The GPS goes round it` : `${e.note}: ${e.name} closed for ${e.secs}s`, "warn");
    } else if (e.k === "reopened") {
      flash(`${e.name} is open again`, "good");
    } else if (e.k === "sweep") {
      flash(`Clean street: ${e.name} +${e.pts}`, "gold");
    } else if (e.k === "deadmile") {
      flash(`Dead mile on ${e.name} ${e.pts}`, "bad");
    } else if (e.k === "commute") {
      flash(`On the road to ${PROPERTIES[e.to].title}: plan its stops`, "gold");
    } else if (e.k === "closure") {
      flash(`${e.note}! Reroute`, "bad");
      vibrate([200, 80, 200]);
    } else if (e.k === "dumped") flash(`${e.full ? "FULL LOAD! " : ""}Dumped ${Math.round(e.yards)} yd +${e.pts}`, e.full ? "gold" : "good");
    else if (e.k === "swap") flash(`Now hauling a ${e.trailer}-yard trailer`, "good");
    else if (e.k === "got" && e.callback) flash("★ Return pickup made", "gold");
    else if (e.k === "light" && e.called) flash(`Green light! +${e.pts}`, "gold");
    else if (e.k === "light" && e.state === "red") {
      flash("Red light ahead: call it green!", "warn");
      vibrate([60, 40, 60]);
    }
    else if (e.k === "full") {
      flash("Trailer full! Route to a dump or the yard", "warn");
      vibrate(150);
    }
  }
  if (desk) {
    if (e.k === "cleared") flash(e.n ? `Street warned: ${e.n} out of the way +${e.pts}` : "Nobody in the road ahead", e.n ? "gold" : "warn");
    if (e.k === "complaint") vibrate(60);
    else if (e.k === "expired") {
      flash("A customer gave up −100", "bad");
      vibrate([120, 60, 120]);
    } else if (e.k === "reply") flash(e.q === "best" ? `Happy customer +${e.pts}` : e.q === "ok" ? `Helped +${e.pts}` : `Ouch ${e.pts}`, e.q === "bad" ? "bad" : "good");
  }
}

// ---- dispatcher ----
//
// The dispatcher takes on the GPS: tap the streets in the order the truck
// should make them, and the route is measured in blocks against par, the
// best order the GPS can find for the same stops. The opening run and each drive to the
// next property are planning rounds, scored when the route is locked in.
// Undo takes the last stop back; the dump and a trailer swap are stops too.

let dispatchKey = null;
let parKey = null;

// Decisions put to the dispatcher as things happen: a card over the map with
// a countdown and one-tap answers. One at a time; the rest wait their turn.
const cards = [];
const asked = new Set();
let cardKey = null;

function ask(card) {
  // Nothing interrupts the planning of a route.
  if (state?.dispatch.planning || cards.some((c) => c.id === card.id)) return;
  cards.push({ ...card, until: performance.now() + card.secs * 1000 });
  vibrate([60, 40, 60]);
}

function renderCard() {
  while (cards.length && performance.now() > cards[0].until) cards.shift();
  const c = cards[0];
  const el = $("dCard");
  if (!el) return;
  el.classList.toggle("hidden", !c);
  if (!c) return void (cardKey = null);
  if (cardKey !== c.id) {
    cardKey = c.id;
    el.className = `d-card ${c.tone ?? ""}`;
    el.innerHTML = `<div class="c-bar"><i id="dCardBar"></i></div><b>${escapeHtml(c.title)}</b><span>${escapeHtml(c.text)}</span>
      <div class="c-answers">${c.answers.map(([label], i) => `<button data-answer="${i}" class="${i ? "ghost" : ""}">${escapeHtml(label)}</button>`).join("")}</div>`;
  }
  $("dCardBar").style.width = `${Math.max(0, ((c.until - performance.now()) / (c.secs * 1000)) * 100)}%`;
}

const starRow = (n) => "★".repeat(n) + "☆".repeat(3 - n);

function renderDispatch() {
  const d = state.dispatch;
  if (dispatchKey !== view) {
    dispatchKey = view;
    parKey = null;
    $("dispatch").innerHTML = `
      <div class="d-meta">
        <div id="dWhere"></div>
        <div class="hopper-row"><span>Trailer</span><div class="bar"><i id="dFill"></i></div><b class="pixel" id="dFillNum"></b></div>
        <div class="hopper-row"><span>Productivity</span><div class="bar"><i id="dProd"></i></div><b class="pixel" id="dProdNum"></b></div>
      </div>
      <div class="d-planning hidden" id="dPlanning"></div>
      <div class="d-map"><canvas id="dMap"></canvas><div class="d-alerts" id="dAlerts"></div><div class="d-card hidden" id="dCard"></div></div>
      <div class="d-par" id="dPar"></div>
      <div class="d-actions">
        <button class="goal ghost" data-goal="undo" id="dUndo">↩ Undo<small>Last stop</small></button>
        <button class="goal" data-goal="transfer">+ Dump<small>Transfer Station</small></button>
        <button class="goal yard" data-goal="yard">+ Swap<small>Equipment Yard</small></button>
        <button class="goal go hidden" data-goal="lock" id="dGo">Go!<small>Lock it in</small></button>
      </div>
      <button class="radio" id="dRadio" data-radio="light"><b>📻 CALL THE LIGHT GREEN</b><small id="dRadioSub"></small></button>`;
  }
  const pct = Math.round((state.fill / state.cap) * 100);
  $("dWhere").innerHTML = `<span class="muted">${state.commute ? "On the road to" : escapeHtml(PROPERTIES[state.stage].title) + " ·"}</span> <b>${escapeHtml(state.commute ? PROPERTIES[state.stage].title : state.area)}</b>${d.callbacks ? ` <span class="gold">· ★ ${d.callbacks} return pickup${d.callbacks > 1 ? "s" : ""} promised</span>` : ""}`;
  $("dFill").style.width = `${Math.min(100, pct)}%`;
  $("dFill").className = pct >= 100 ? "bad" : pct >= 75 ? "warn" : "";
  $("dFillNum").textContent = `${state.fill}/${state.cap} yd`;

  const prod = d.productivity;
  $("dProd").style.width = `${prod ?? 0}%`;
  $("dProd").className = prod === null ? "" : prod < 55 ? "bad" : prod < 80 ? "warn" : "";
  $("dProdNum").textContent = prod === null ? "—" : `${prod}%`;

  // A planning round: the countdown, the map, the route against par and Go.
  const mine = d.plan.filter((st) => st.i >= 0);
  const par = d.par ?? { blocks: 0, par: 0, over: 0, stars: 0, n: 0 };
  $("dispatch").classList.toggle("planning", !!d.planning);
  $("dPlanning").classList.toggle("hidden", !d.planning);
  if (d.planning) $("dPlanning").innerHTML = `<b>${d.gps ? `Plan ${escapeHtml(PROPERTIES[d.want].title)}` : "Tap the stops in order"}</b><span class="pixel">${d.planning}s</span>`;
  $("dGo").classList.toggle("hidden", !d.planning);
  $("dGo").disabled = par.n < 2;
  $("dUndo").disabled = !mine.length;

  // A trailer about to overfill is a decision of its own, asked once per stop.
  // Never during a planning round: there the meter says so.
  const tight = d.planning ? null : d.plan.find((st) => st.over > 0 && st.i >= 0 && st.kind === "area" && !st.later);
  if (tight && !asked.has(`over:${tight.key}`) && !d.plan.some((st) => st.kind === "transfer" && st.i < tight.i)) {
    asked.add(`over:${tight.key}`);
    ask({
      id: `over:${tight.key}`,
      tone: "bad",
      title: `Trailer will overfill at ${tight.name}`,
      text: `${tight.over} yd will be left on the kerb.`,
      secs: 14,
      answers: [
        ["Dump first", { a: "goal", kind: "transfer", at: tight.i }],
        ["Leave it", null],
      ],
    });
  }
  renderCard();

  // The route against par, and what the trailer will hold at the end of it.
  const last = mine.at(-1);
  const end = last ? [last.fill, last.cap] : [state.fill, state.cap];
  const key = JSON.stringify([par, end, mine.length, !!d.planning]);
  if (key !== parKey) {
    parKey = key;
    // Stars and par are for a planning round; once the route is locked in
    // the meter only says how long it is and whether the trailer will cope.
    const scored = par.n >= 2 && !!d.planning;
    const top = Math.max(par.par + 4, par.blocks, 1);
    const tone = par.over > 0 || par.blocks > par.par + 2 ? "bad" : par.blocks > par.par ? "warn" : "good";
    const note =
      par.over > 0
        ? `<div class="par-note bad">⚠ ${par.over} yd will not fit. Put a dump before it</div>`
        : !mine.length
          ? `<div class="par-note"><b>Tap the streets in the order to drive them.</b> Thicker streets have more to collect.${d.planning ? " Match the GPS par for three stars." : ""}</div>`
          : d.planning && !scored
            ? `<div class="par-note">Two stops or more make a route</div>`
            : "";
    $("dPar").innerHTML = `
      <div class="par-nums">
        <span><small>Your route</small><b class="${par.over > 0 ? "bad" : scored ? tone : ""}">${par.blocks}</b> blocks</span>
        ${d.planning ? `<span class="par-stars ${scored ? "" : "off"}">${starRow(par.stars)}</span><span class="par-par"><small>GPS par</small><b>${scored ? par.par : "—"}</b></span>` : `<span></span><span class="par-par"><small>Stops</small><b>${mine.length}</b></span>`}
      </div>
      ${d.planning ? `<div class="par-bar"><i class="${tone}" style="width:${(par.blocks / top) * 100}%"></i>${scored ? `<u style="left:${(par.par / top) * 100}%"></u>` : ""}</div>` : ""}
      <div class="hopper-row"><span>Trailer after</span><div class="bar"><i class="${par.over > 0 ? "bad" : ""}" style="width:${Math.min(100, (end[0] / end[1]) * 100)}%"></i></div><b class="pixel">${end[0]}/${end[1]} yd</b></div>
      ${note}`;
  }
  // What is happening on the roads right now.
  const alerts = [];
  if (d.rush) alerts.push(`<span class="chip gold">${d.rush.made ? "2× here" : "★ Rush order"}: ${escapeHtml(d.rush.name)} · ${d.rush.secs}s</span>`);
  for (const w of d.works) alerts.push(`<span class="chip bad">⛔ ${escapeHtml(w.name)} · ${w.secs}s</span>`);
  $("dAlerts").innerHTML = alerts.join("");

  const canvas = $("dMap");
  if (map && canvas.clientWidth) {
    const u = devicePixelRatio;
    canvas.width = canvas.clientWidth * u;
    canvas.height = canvas.clientHeight * u;
    const ctx = canvas.getContext("2d");
    ctx.scale(u, u);
    // While a route is being planned the map is bare and the property being
    // planned stands out: its streets, closures, the dump and yard, the stops.
    const plain = !!d.planning;
    hitMap = drawMap(ctx, canvas.clientWidth, canvas.clientHeight, map, state.at, {
      pad: plain ? 30 : 22,
      labels: true,
      scale: view === "coordinator" ? 1.15 : 1.5,
      now: performance.now() / 1000,
      plain,
      lean: true,
      focus: plain ? d.want[0] : null,
      titles: plain ? { g: PROPERTIES.garden.title, l: PROPERTIES.luxury.title, u: PROPERTIES.urban.title } : null,
    });
  }
  const red = state.light === "red";
  $("dRadio").disabled = d.radio > 0 || !d.canLight;
  $("dRadio").className = `radio ${red && !d.radio ? "hot" : ""}`;
  $("dRadioSub").textContent = d.radio > 0 ? `Radio back in ${d.radio}s` : !d.canLight ? "No light to call on this street" : red ? "RED LIGHT! Tap now, the truck is waiting" : "Light ahead. Call it before it turns red";
}

$("dispatch").addEventListener("click", (e) => {
  if (phase !== "play") return;
  const radio = e.target.closest("[data-radio]");
  if (radio) {
    if (!radio.disabled) room.send({ t: "in", m: { a: "light" } });
    vibrate(25);
    return;
  }
  const answer = e.target.closest("[data-answer]");
  if (answer && cards[0]) {
    const msg = cards[0].answers[Number(answer.dataset.answer)][1];
    if (msg) room.send({ t: "in", m: msg });
    cards.shift();
    renderCard();
    vibrate(20);
    return;
  }
  // Undo, Go, the dump or the yard. Asking for the dump or yard when it is
  // already on the route takes it off again.
  const btn = e.target.closest("[data-goal]");
  if (btn) {
    const what = btn.dataset.goal;
    if (!btn.disabled) room.send({ t: "in", m: what === "undo" || what === "lock" ? { a: what } : { a: "goal", kind: what } });
    vibrate(20);
    return;
  }
  // A street on the map: the next stop, or off the route if it is on it.
  if (e.target.id === "dMap" && hitMap) {
    const box = e.target.getBoundingClientRect();
    const key = hitMap(e.clientX - box.left, e.clientY - box.top);
    if (key) {
      room.send({ t: "in", m: { a: "goal", key } });
      vibrate(20);
    }
  }
});

// ---- collector ----

const armCanvas = $("armCanvas");
const actx = armCanvas.getContext("2d");
const VIEW_AHEAD = 55;
// The timing meter. Each pickup carries its own, sized to the item: [size in
// metres, green, yellow, red], the last three being how far from the grabber
// line it can be for that colour.
const GRAB_AT = 1.25;
const METER_COLOR = { green: "#58c13b", yellow: "#f2c21a", red: "#d8402f" };
const zoneOf = (dz, m) => (Math.abs(dz - GRAB_AT) <= m[1] ? "green" : Math.abs(dz - GRAB_AT) <= m[2] ? "yellow" : Math.abs(dz - GRAB_AT) <= m[3] ? "red" : null);
const ITEM = {
  waste: { body: "#8e6e53", top: "#b9977a", label: "" },
  recyclable: { body: "#5d7f9e", top: "#4f9be6", label: "♻" },
  excluded: { body: "#b3261e", top: "#f5c518", label: "⚑" },
  trashout: { body: "#2b2b2b", top: "#555", label: "" },
  cardboard: { body: "#b8875a", top: "#d9b48a", label: "" },
  dumpster: { body: "#3f6e2a", top: "#1b1b1b", label: "LEVEL" },
  compactor: { body: "#598227", top: "#ffc400", label: "PULL" },
  callback: { body: "#d4a017", top: "#ffe27a", label: "★" },
  valet: { body: "#5b6166", top: "#d7ff3a", label: "VALET" },
  chute: { body: "#2e6fb3", top: "#8a8f99", label: "CHUTE" },
  bluebag: { body: "#2e86de", top: "#3fa34d", label: "BAGS" },
  organics: { body: "#6b4a2b", top: "#3fa34d", label: "ORG" },
  bulkplus: { body: "#6b7a8f", top: "#ffc400", label: "PLUS" },
  cleanup: { body: "#a39c8d", top: "#555", label: "SWEEP" },
  wash: { body: "#a7a49c", top: "#4fb3e6", label: "WASH" },
  odor: { body: "#3f6e2a", top: "#9bd65a", label: "ODOR" },
};
// Pictures of each pickup, baked from the 3D models (src/host/bake-sprites.js)
// at one scale, and loaded the first time that item turns up.
const SPRITE_PX_PER_M = 48;
const SPRITE_SCALE = 22; // screen points for a metre of item
const sprites = new Map();
function sprite(look) {
  let img = sprites.get(look);
  if (!img) {
    img = new Image();
    img.src = `${BASE}sprites/${look.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
    sprites.set(look, img);
  }
  return img.complete && img.naturalWidth ? img : null;
}
// The rig's pictures (rig-*.png, baked by bakeRig): for each, how far down
// the picture the model's own middle is, and for a trailer how many metres
// behind the pickup's middle its own sits when hitched.
const RIG = {
  truck: { name: "rig-truck", mid: 0.488 },
  trailer: {
    14: { name: "rig-trailer-14", mid: 0.611, back: 5.65 },
    20: { name: "rig-trailer-20", mid: 0.589, back: 6.4 },
    30: { name: "rig-trailer-30", mid: 0.574, back: 7.15 },
  },
};
let grabFlash = { side: 0, until: 0 };

// The valet run, the same little film the big screen shows, made the first
// time the loader goes on one.
let armValet = null;
let armJob = null; // a service mini-game, made the first time there is one
const VALET_CARD = document.getElementById("armTitle")?.innerHTML ?? "";
// For scripted checks (tools/latency.mjs and the like).
window.routeCrewPhone = { get job() { return armJob; }, get state() { return state; }, get stateAt() { return stateAt; }, send: (m) => room?.send(m) };
const VALET_TITLE = [0.3, 2.4]; // seconds into a valet run the start card is up: the door is at VALET_IN (1.6)
let armNow = 0;
let valetClock = null; // the valet film's smoothed clock, in seconds since the run began
let roadRoll = 0; // how far the lane line has rolled by, in screen units

// The loader's view draws itself every frame while it's up. It stops when
// there's nothing to draw (no state yet, or the shift is over) and starts
// again with the next state, so a reload that sits down before the first
// state comes still gets its picture.
let armLoop = false;
function startArm() {
  if (armLoop) return;
  armLoop = true;
  requestAnimationFrame(drawArm);
}

function drawArm(now) {
  if (view !== "arm" || (phase !== "play" && phase !== "paused") || !state) return void (armLoop = false);
  requestAnimationFrame(drawArm);
  const a = state.arm;
  const dt = Math.min(0.1, Math.max(0, (now - armNow) / 1000));
  armNow = now;
  if (a.valet > 0 && phase === "play") {
    armValet ??= new ValetCut($("armValet"));
    // Joined part way (a late state, a reload): pick up where the run is.
    if (!armValet.busy) armValet.start("Grab each can: ◀ left or right ▶", { full: true, at: 0, sides: a.cans?.map((c) => c[0]), cargo: cargoFromLooks(a.cargo, a.trailer) });
  }
  // The film keeps step with the game, so a grab lands on the can in view.
  // States come over the internet at uneven intervals, so the film runs on
  // its own clock and is only eased towards the game's, never wound back.
  const step = phase === "paused" ? 0 : dt;
  const gone = a.valet > 0 ? Math.max(0, VALET_RUN - a.valet + (phase === "paused" ? 0 : (performance.now() - stateAt) / 1000)) : null;
  if (gone === null) valetClock = null;
  else if (valetClock === null || Math.abs(gone - valetClock) > 0.75) valetClock = gone;
  else valetClock = Math.max(valetClock, valetClock + step + (gone - valetClock) * Math.min(1, step * 2));
  if (armValet?.busy) armValet.tick(step, valetClock, a.cans?.map((c) => c[1]) ?? null);
  // As the loader goes in at the door, the whole stage says so. It clears
  // before they reach the first can.
  // A service job: the phone plays it, over the kerb view. Its start card
  // is up while the loader goes in.
  const job = a.job && phase !== "over" ? a.job : null;
  if (job) {
    armJob ??= new JobCut($("armJob"), { play: true, send: (m) => room.send({ t: "in", m }) });
    if (!armJob.busy || armJob.kind !== job.k || armJob.seed !== job.s) {
      armJob.start(job.k, job.s, cargoFromLooks(a.cargo, a.trailer));
      armJob.seed = job.s;
    }
    const since = phase === "paused" ? 0 : Math.min(0.3, (performance.now() - stateAt) / 1000);
    armJob.tick(phase === "paused" ? 0 : dt, { ...job, t: job.t + since });
  } else if (armJob?.busy) armJob.stop();
  // While on a job the GRAB buttons have nothing to do: the room gets the screen.
  $("arm").classList.toggle("on-job", !!job);
  const card = job ? JOBS[job.k] : null;
  const title = $("armTitle");
  const cardOn = card ? job.t < (card.cardFor ?? card.intro) : gone !== null && gone > VALET_TITLE[0] && gone < VALET_TITLE[1];
  if (cardOn && title.dataset.for !== (card ? job.k : "valet")) {
    title.dataset.for = card ? job.k : "valet";
    title.innerHTML = card ? `<b>${card.card}</b><small>${card.hint}</small>` : VALET_CARD;
  }
  title.classList.toggle("show", cardOn);
  const W = (armCanvas.width = armCanvas.clientWidth * devicePixelRatio);
  const H = (armCanvas.height = armCanvas.clientHeight * devicePixelRatio);
  const u = devicePixelRatio;
  const since = phase === "paused" ? 0 : (performance.now() - stateAt) / 1000;
  // The truck sits far enough up the screen for its trailer to show behind it.
  const yOf = (dz) => H * 0.6 - (dz / VIEW_AHEAD) * H * 0.57;

  actx.fillStyle = "#3b3e42";
  actx.fillRect(0, 0, W, H);
  const sideW = W * 0.24;
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? 0 : W - sideW;
    const reach = a.reach[side < 0 ? 0 : 1];
    actx.fillStyle = reach ? "rgba(126,177,65,0.35)" : "#5a5d61";
    actx.fillRect(x0, 0, sideW, H);
    actx.fillStyle = reach ? "#7eb141" : "#8a8e93";
    actx.font = `700 ${12 * u}px Geist, system-ui`;
    actx.textAlign = "center";
    actx.fillText(reach ? "IN REACH" : "TOO FAR", x0 + sideW / 2, H - 10 * u);
  }
  actx.strokeStyle = "#f2c94c";
  actx.lineWidth = 3 * u;
  actx.setLineDash([16 * u, 18 * u]);
  // The lane line rolls by at the truck's speed, and stands still when paused.
  if (phase !== "paused") roadRoll += dt * a.speed * 8;
  actx.lineDashOffset = -(roadRoll * u);
  actx.beginPath();
  actx.moveTo(W / 2, 0);
  actx.lineTo(W / 2, H);
  actx.stroke();
  actx.setLineDash([]);

  const tx = W / 2 + a.x * (W / 2 - sideW - 24 * u);
  const ty = yOf(0);
  // The grabber: the yellow line a pickup has to be on for a perfect grab.
  const gy = yOf(GRAB_AT);
  actx.fillStyle = "#ffe14d";
  for (const x0 of [0, W - sideW]) {
    actx.fillRect(x0, gy - 2.5 * u, sideW, 5 * u);
    actx.beginPath();
    const tip = x0 ? x0 : sideW;
    const dir = x0 ? 1 : -1;
    actx.moveTo(tip, gy);
    actx.lineTo(tip - dir * 10 * u, gy - 8 * u);
    actx.lineTo(tip - dir * 10 * u, gy + 8 * u);
    actx.fill();
  }
  // The truck and its trailer: the real pickup and dump trailer seen from
  // above, to the same scale as the pickups on the kerb. The trailer is the
  // size the crew is hauling.
  const rigK = (SPRITE_SCALE * u) / SPRITE_PX_PER_M;
  const trailer = RIG.trailer[state.cap] ?? RIG.trailer[20];
  for (const [part, back] of [[trailer, trailer.back], [RIG.truck, 0]]) {
    const img = sprite(part.name);
    if (!img) continue;
    const w = img.naturalWidth * rigK;
    const h = img.naturalHeight * rigK;
    actx.drawImage(img, tx - w / 2, ty + back * SPRITE_SCALE * u - part.mid * h, w, h);
  }
  const g = a.grab || (performance.now() < grabFlash.until ? grabFlash.side : 0);
  if (g) {
    actx.fillStyle = "#ffc400";
    const reachTo = g < 0 ? sideW / 2 : W - sideW / 2;
    actx.fillRect(Math.min(tx, reachTo), gy - 4 * u, Math.abs(reachTo - tx), 8 * u);
  }

  // Each pickup brings its meter down the kerb with it: red at the ends,
  // yellow inside, green in the middle. Grab while the yellow line is on it.
  const perM = (H * 0.57) / VIEW_AHEAD;
  for (const [, side, dz0, kind, , , , m] of a.bins) {
    const dz = dz0 - a.speed * since;
    if (kind === "excluded" || dz < GRAB_AT - m[3] - 1) continue;
    const x0 = side < 0 ? 0 : W - sideW;
    const y = yOf(dz);
    const live = zoneOf(dz, m);
    for (const [half, color, alpha] of [[m[3], METER_COLOR.red, 0.5], [m[2], METER_COLOR.yellow, 0.6], [m[1], METER_COLOR.green, 0.9]]) {
      actx.globalAlpha = live ? alpha : alpha * 0.55;
      actx.fillStyle = color;
      actx.fillRect(x0, y - half * perM, sideW, half * 2 * perM);
    }
    actx.globalAlpha = 1;
  }
  // The grabber line again, on top of the meters.
  actx.fillStyle = "#ffe14d";
  for (const x0 of [0, W - sideW]) actx.fillRect(x0, gy - 2.5 * u, sideW, 5 * u);

  for (const [, side, dz0, kind, yards, name, bags, m] of a.bins) {
    const dz = dz0 - a.speed * since;
    if (dz < GRAB_AT - m[3] - 1) continue;
    const look = ITEM[kind] ?? ITEM.waste;
    const x = side < 0 ? sideW / 2 : W - sideW / 2;
    const y = yOf(dz);
    // The item itself, as the big screen shows it and to the same scale as
    // everything else on the kerb: a lamp is small, a compactor fills it.
    const img = sprite(name);
    let w = (18 + 9 * m[0]) * u;
    let h = w;
    if (img) {
      const k = Math.min((SPRITE_SCALE * u) / SPRITE_PX_PER_M, (sideW - 6 * u) / img.naturalWidth);
      w = img.naturalWidth * k;
      h = img.naturalHeight * k;
      actx.drawImage(img, x - w / 2, y - h / 2, w, h);
    } else {
      actx.fillStyle = look.body;
      actx.fillRect(x - w / 2, y - h / 2, w, h);
      actx.fillStyle = look.top;
      actx.fillRect(x - w / 2 - 2 * u, y - h / 2 - 4 * u, w + 4 * u, 6 * u);
    }
    actx.textAlign = "center";
    actx.textBaseline = "middle";
    // What to do with it, or what it is, on a tag under it.
    const todo = bags > 0 ? `GRAB ${bags}` : bags < 0 ? `DROP ${-bags}` : look.label;
    const named = kind === "waste" || kind === "recyclable" || kind === "excluded";
    const text = named ? `${look.label ? `${look.label} ` : ""}${name.length > 12 ? `${name.slice(0, 11)}…` : name}` : todo || `${yards} yd`;
    actx.font = `700 ${10 * u}px Geist, system-ui`;
    const tw = Math.min(sideW - 4 * u, actx.measureText(text).width + 10 * u);
    const tyy = Math.max(y + h / 2 + 9 * u, y + 16 * u);
    actx.fillStyle = kind === "excluded" ? "rgba(143,42,29,0.92)" : "rgba(20,22,18,0.78)";
    actx.beginPath();
    actx.roundRect(x - tw / 2, tyy - 8 * u, tw, 16 * u, 8 * u);
    actx.fill();
    actx.fillStyle = "#fff";
    actx.fillText(text, x, tyy + 1 * u, tw - 6 * u);
    if (kind !== "excluded" && zoneOf(dz, m)) {
      actx.strokeStyle = METER_COLOR[zoneOf(dz, m)];
      actx.lineWidth = 3 * u;
      actx.strokeRect(x - w / 2 - 4 * u, y - h / 2 - 4 * u, w + 8 * u, h + 8 * u);
    }
  }

  $("armFill").className = `pixel ${a.full ? "bad" : ""}`;
  $("armFill").textContent = `${state.fill}/${state.cap} yd`;
  $("armHint").textContent = a.full ? "Full! Dispatcher: dump or swap." : "";
  // In the hallway the grab buttons are live: one tap per can, on its side.
  for (const b of document.querySelectorAll("#arm .grab")) b.classList.toggle("cool", a.cool && !a.cans);
}

for (const btn of document.querySelectorAll("#arm .grab")) {
  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    if (phase !== "play") return;
    const side = Number(btn.dataset.side);
    // Say where the pickup was on this screen when the button went down.
    const since = (performance.now() - stateAt) / 1000;
    const b = state?.arm.bins.map((b) => [b[1], b[2] - state.arm.speed * since, b[7]]).filter(([s, dz, m]) => s === side && dz >= GRAB_AT - m[3]).sort((p, q) => p[1] - q[1])[0];
    room.send({ t: "in", m: { a: "grab", side, ...(b ? { dz: Math.round(b[1] * 10) / 10 } : {}) } });
    grabFlash = { side, until: performance.now() + 450 };
    vibrate(15);
  });
}

// ---- customer service ----

let serviceKey = null;

function renderService() {
  const list = state.service.complaints;
  $("svcSat").style.width = `${state.sat}%`;
  $("svcSat").className = state.sat < 40 ? "bad" : state.sat < 65 ? "warn" : "";
  $("svcSatNum").textContent = state.sat;
  const sv = state.service;
  $("sRadio").disabled = sv.radio > 0;
  $("sRadio").className = `radio ${sv.ahead && !sv.radio ? "hot" : ""}`;
  $("sRadioSub").textContent = sv.radio > 0 ? `Sending… ready again in ${sv.radio}s` : sv.ahead ? `${sv.ahead} in the road ahead. Tap to clear the way!` : "";
  const key = list.map((c) => c.id).join(",");
  if (key !== serviceKey) {
    serviceKey = key;
    $("tickets").innerHTML = list.length
      ? list
          .map(
            (c) => `<article class="ticket" data-id="${c.id}">
              <div class="t-head"><b>${escapeHtml(c.who)}</b><div class="bar"><i data-ttl="${c.id}"></i></div></div>
              <p>“${escapeHtml(c.text)}”</p>
              <div class="replies">${c.opts.map((o, i) => `<button data-reply="${i}">${escapeHtml(o)}</button>`).join("")}</div>
            </article>`,
          )
          .join("")
      : `<div class="quiet">No customers waiting. Enjoy it.</div>`;
  }
  for (const c of list) {
    const bar = $("tickets").querySelector(`[data-ttl="${c.id}"]`);
    if (!bar) continue;
    const pct = (c.ttl / c.max) * 100;
    bar.style.width = `${pct}%`;
    bar.className = pct < 30 ? "bad" : pct < 60 ? "warn" : "";
  }
}

$("sRadio").onclick = () => {
  if (phase === "play") room.send({ t: "in", m: { a: "clear" } });
  vibrate(25);
};

$("tickets").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-reply]");
  if (!btn || phase !== "play") return;
  const ticket = btn.closest("[data-id]");
  room.send({ t: "in", m: { a: "reply", id: Number(ticket.dataset.id), i: Number(btn.dataset.reply) } });
  ticket.classList.add("sent");
  vibrate(20);
});

// ---- start ----

// ---- driver: a steering wheel on the screen ----
//
// The driver turns the wheel with a finger: the angle swept round its hub is
// the wheel angle, and let go it springs back to straight.

const DRIVE_LOCK = 0.9; // radians of turn (about 50 degrees) for full steering
const driving = { on: false, angle: 0, steer: 0, drag: null, sentAt: 0 };

// Dragging the wheel: the angle the finger has swept round its hub.
const wheelEl = $("driveWheel");
const fingerAngle = (e) => {
  const r = wheelEl.getBoundingClientRect();
  return Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2)));
};
wheelEl.addEventListener("pointerdown", (e) => {
  wheelEl.setPointerCapture(e.pointerId);
  driving.on = true;
  driving.drag = { from: fingerAngle(e), start: driving.angle };
});
wheelEl.addEventListener("pointermove", (e) => {
  if (!driving.drag) return;
  const d = fingerAngle(e) - driving.drag.from;
  driving.angle = Math.max(-1.6, Math.min(1.6, driving.drag.start + Math.atan2(Math.sin(d), Math.cos(d))));
});
const letGo = () => (driving.drag = null);
wheelEl.addEventListener("pointerup", letGo);
wheelEl.addEventListener("pointercancel", letGo);

// The horn in the hub: held down, it blares on the big screen. It keeps its
// touch to itself, so pressing it never grabs the wheel.
const hornEl = $("horn");
let hornOn = false;
const honk = (on) => {
  if (hornOn === on) return;
  hornOn = on;
  hornEl.classList.toggle("down", on);
  room.send({ t: "in", m: { a: "horn", on } });
  if (on) vibrate(25);
};
hornEl.addEventListener("pointerdown", (e) => {
  e.stopPropagation();
  hornEl.setPointerCapture(e.pointerId);
  honk(true);
});
for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) hornEl.addEventListener(type, () => honk(false));
addEventListener("visibilitychange", () => document.hidden && honk(false));

function driveTick(now) {
  requestAnimationFrame(driveTick);
  if (view !== "driver") return;
  // A released wheel springs back to straight.
  if (!driving.drag) driving.angle *= 0.86;
  let v = Math.max(-1, Math.min(1, driving.angle / DRIVE_LOCK));
  v = Math.abs(v) < 0.05 ? 0 : Math.sign(v) * ((Math.abs(v) - 0.05) / 0.95) ** 1.25;
  driving.steer = driving.on ? v : 0;
  $("wheelArt").setAttribute("transform", `rotate(${(driving.angle * 180) / Math.PI})`);
  $("driveDot").style.left = `${50 + driving.steer * 46}%`;
  if (room && phase === "play" && now - driving.sentAt > 16) {
    driving.sentAt = now;
    room.send({ t: "in", m: { a: "steer", v: Math.round(driving.steer * 1000) / 1000 } });
  }
}
requestAnimationFrame(driveTick);

function renderDrive() {
  const d = state.dispatch;
  const o = d?.opts?.[d.choice];
  $("driveNext").textContent = o ? `${["←", "↑", "→"][d.choice]} ${o.name} · ${d.toTurn} m` : "";
}

// A phone that reloads mid-shift (a locked screen, a dropped tab) takes its seat back.
const [seatRoom, seatRole, seatTeam] = (tab.get("route-crew-seat") || "").split(":");
if (code && seatRoom === code && ROLES.includes(seatRole) && $("name").value) (wantRole = seatRole), (wantTeam = Number(seatTeam) || 0);

// ---- watch view (begin) ----
// /play/?watch=<role>&team=<n>: a phone that only watches, for presenter mode
// (src/host/pres.js). It takes no seat and sends nothing: the big screen it
// stands beside posts it the room's messages for that seat.
const watching = new URLSearchParams(location.search).get("watch");
if (watching) {
  document.body.classList.add("watch");
  document.head.insertAdjacentHTML("beforeend", `<style>.watch #pausedNote, .watch #driveSwitch, .watch #switchBtn { display: none !important; } .watch .ticket.sent { opacity: 1; } .watch .replies button.picked { background: var(--neon); color: var(--on-neon); } .watch .g-role { font-size: 12px; letter-spacing: 0.06em; }</style>`);
  room = { send() {} };
  addEventListener("message", (e) => {
    if (e.origin !== location.origin || !e.data?.t) return;
    if (e.data.t !== "watch-tap") return onMessage(e.data);
    // The answer the big screen's customer service gives, as a tap.
    const btn = $("tickets").querySelector(`[data-id="${e.data.id}"] [data-reply="${e.data.i}"]`);
    btn?.classList.add("picked");
    btn?.closest(".ticket")?.classList.add("sent");
  });
  parent.postMessage({ t: "watching" }, location.origin);
} else if (code) {
  connect();
} else {
  $("codeRow").classList.remove("hidden");
}
// ---- watch view (end) ----
renderRoles();
show("join");
