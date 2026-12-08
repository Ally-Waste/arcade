// The big screen: owns the room, runs the Sim, renders the world, reads the
// driver's steering wheel, and streams state to the crew's phones.

import "../shared/base.css";
import "./host.css";
import QRCode from "qrcode";
import { DEFAULT_SERVICES, DEMO, JOBS, PROPERTIES, SERVICES, SERVICE_OF, VALET_IN, VALET_RUN } from "../game/content.js";
import { autoDrive } from "../game/autodrive.js";
import { clockAt, Sim, VS_LENGTHS } from "../game/sim.js";
import { Match } from "../game/match.js";
import { panned, sfx, toggleMute, unlockAudio } from "../shared/audio.js";
import { faceSvg } from "./faces.js";
import { Jukebox } from "./jukebox.js";
import { drawMap } from "../shared/minimap.js";
import { connectRoom, ROLE_INFO } from "../shared/net.js";
import { loadAssets } from "./assets.js";
import { stepperFor } from "../game/trace.js";
import { clipUrl, labOn, loadTrace, params, saveTrace, toggleClip } from "./lab.js";
import { WheelSteering } from "./pose.js";
import { World } from "./world.js";
import { ValetCut } from "../shared/valet-cut.js";
import { JobCut } from "../shared/jobs/job-cut.js";
import { closeTrophy, playTrophy, trophyOn } from "./trophy.js";
import { MODES, seatsFor, TEAMS } from "../shared/teams.js";
import { pres } from "./pres.js"; // presenter mode (/pres): see the block at the end
import { BASE } from "../shared/base.js";
import { cleanInitials, createLeaderboard } from "@arcade/leaderboard/client";
import boardConfig from "../../leaderboard.config.js";

const $ = (id) => document.getElementById(id);
const STEP = 1 / 60;
// Phones get the game 30 times a second, and right after anything one of
// them did (see sendSoon), so a grab's result is back on the phone within a
// frame or two.
const SEND_EVERY = 1 / 30;
let sendSoon = false;
// The arcade's shared leaderboards (packages/leaderboard): one for Friendly crews, one for VS teams, by initials.
// Offline (the Vite dev server, a preview, a booth without network) each falls back to one kept in this browser.
const lb = createLeaderboard({ game: "grand-trash-auto", config: boardConfig });
const boards = { friendly: lb.board("friendly"), vs: lb.board("vs") };

await loadAssets(); // the car model, surface textures and sky, before anything is built
const world = new World($("world"));
// The valet run's hallway, shown as a cutaway while the loader is inside.
const valetCut = new ValetCut($("valetCut"));
world.onValet = (seconds, team) => match ? vsValet(seconds, team) : (seconds && (phase === "play" || phase === "paused") ? valetCut.start(`Valet run · ${sim.seg.name}`, { sides: sim.valet?.cans.map((c) => c.side), cargo: world.cargoCopy() }) : valetCut.stop());
// A service mini-game, as the loader plays it on their phone.
// Dev mode (?dev): no shift clock, every service, and a panel to start any
// mini-game on demand and play it right here on the big screen.
const dev = params.has("dev");
// ---- mini-games played on the big screen (begin) ----
// In dev mode, and in Friendly when the driver is on the big screen (webcam
// or keys) with no loader: then jobsBy is "driver" and the pop-out is played
// with the mouse, the valet hallway with a click on either half or the arrow
// keys.
const jobCut = new JobCut($("jobCut"), { play: true, send: (m) => (dev ? sim.act : sim.input).call(sim, sim.jobsBy === "cpu" ? "arm" : sim.jobsBy, m) });
jobCut.play = dev;
const jobsHere = () => (phase === "play" || phase === "paused") && gameMode !== "vs" && sim.jobsBy === "driver" && !crew.driver;
function valetGrab(side) {
  if (phase === "play" && sim.valet && sim.valetRun > 0 && jobsHere()) sim.input("driver", { a: "grab", side });
}
$("valetCut").addEventListener("pointerdown", (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  valetGrab(e.clientX < r.left + r.width / 2 ? -1 : 1);
});
addEventListener("keydown", (e) => {
  if (!e.repeat && (e.key === "ArrowLeft" || e.key === "ArrowRight")) valetGrab(e.key === "ArrowLeft" ? -1 : 1);
});
// Each frame: whether the pop-outs take the mouse, and a job's player.
function jobsHereTick(job) {
  const on = jobsHere();
  if (document.body.classList.contains("jobs-here") !== on) {
    document.body.classList.toggle("jobs-here", on);
    valetCut.resize();
    jobCut.resize();
  }
  if (job && !jobCut.busy) jobCut.play = dev || on;
}
// ---- mini-games played on the big screen (end) ----
if (dev) {
  document.body.classList.add("dev");
  const panel = document.createElement("div");
  panel.className = "dev-panel";
  const seen = new Set();
  const games = Object.entries(JOBS).filter(([, j]) => !seen.has(j.game) && seen.add(j.game));
  panel.innerHTML = `<b>DEV MODE</b><small>No clock · every service · click a game to play it here</small>${games.map(([k, j]) => `<button data-job="${k}">${j.title}</button>`).join("")}<button data-job="valet">Valet run</button><button data-end>End game</button><button data-endshift>End shift</button>`;
  document.body.appendChild(panel);
  panel.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || (phase !== "play" && phase !== "paused")) return toast("Start the shift first", "warn");
    b.blur(); // keys keep steering
    if (b.dataset.job === "valet") {
      sim.endJob();
      sim.startValet();
      valetCut.start("Valet run · dev", { sides: sim.valet.cans.map((c) => c.side) });
    } else if (b.dataset.job) {
      sim.endJob();
      sim.startJob(b.dataset.job, Math.floor(Math.random() * 1e9));
    } else if ("end" in b.dataset) sim.endJob();
    else if ("endshift" in b.dataset) sim.done = true;
  });
}
addEventListener("resize", () => (valetCut.resize(), jobCut.resize()));
world.setQuality(Math.min(2, Number(params.get("quality") ?? localStorage.getItem("route-crew-quality")) || 0));
// G steps through the picture quality by hand.
addEventListener("keydown", (e) => {
  if (e.key.toLowerCase() !== "g" || e.target.matches?.("input")) return;
  world.setQuality((world.quality + 1) % 3);
  localStorage.setItem("route-crew-quality", world.quality);
});
const wheel = new WheelSteering($("video"), $("pose"));
// The camera box's tape date stamp: today, ticking.
{
  const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = () => {
    const d = new Date();
    $("camDate").textContent = `${MONTHS[d.getMonth()]}. ${d.getDate()} ${d.getFullYear()}`;
    $("camTime").textContent = `${pad(((d.getHours() + 11) % 12) + 1)}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${d.getHours() < 12 ? "AM" : "PM"}`;
  };
  stamp();
  setInterval(stamp, 1000);
}

let phase = "lobby"; // lobby | countdown | play | paused | over
const demo = params.has("demo") && !params.has("dev"); // the fixed demo route (see DEMO)
// The shift's service lines: toggled on the lobby card. Dev starts with all
// of them, the demo with its fixed route, ?services=a,b with exactly those.
function startingServices() {
  if (params.has("dev")) return SERVICES.map((sv) => sv.key);
  if (demo) return [...SERVICES.filter((sv) => sv.basic && sv.key !== "valet").map((sv) => sv.key), "valet_cleanup", ...DEMO.services];
  const asked = params.get("services");
  if (asked) return asked.split(",").filter((k) => SERVICES.some((sv) => sv.key === k));
  return [...DEFAULT_SERVICES];
}
// A random handful, at least three.
function randomServices() {
  const all = SERVICES.map((sv) => sv.key).sort(() => Math.random() - 0.5);
  const pick = new Set(all.slice(0, 3 + Math.floor(Math.random() * (all.length - 2))));
  // Valet and Valet + Trash Area Cleanup are one or the other.
  if (pick.has("valet") && pick.has("valet_cleanup")) pick.delete(Math.random() < 0.5 ? "valet" : "valet_cleanup");
  return SERVICES.map((sv) => sv.key).filter((k) => pick.has(k));
}
let services = startingServices();
let sim = new Sim({ seed: Date.now(), services }); // the attract loop behind the lobby
let crew = {}; // role -> name, from the room
// Friendly or VS, picked after the cover (or ?mode=), and every team's seats
// from the room: teams[i] = { role: name }. crew is teams[0].
let gameMode = MODES.includes(params.get("mode")) ? params.get("mode") : "friendly";
let teams = [{}];
let picking = false; // the mode pick screen is up
let escapedAt = 0; // when Escape last did something, so one press counts once
let modeSel = MODES.indexOf(gameMode); // the tile lit on it
let acc = 0;
// Where the truck was before the latest step of the rules. The rules step 60
// times a second whatever the screen does, so the picture is drawn part-way
// between the last two steps; otherwise the truck judders against the camera
// on any screen that is not exactly 60 Hz.
let before = null;
const note = () => (before = { x: sim.truck.wx, z: sim.truck.wz, h: sim.truck.h });
let sendAcc = 0;
let seen = 0; // first sim event the screen has not reacted to
let sent = 0; // first sim event not yet sent to phones
let keySteer = 0;
let phoneWheel = { steer: 0, at: 0 }; // the last reading from a driver steering by phone
// The driver's horn, held from the phone. A lost "let go" cannot leave it blaring.
let hornTimer = 0;
function honk(on) {
  sfx.horn(on);
  clearTimeout(hornTimer);
  if (on) hornTimer = setTimeout(() => sfx.horn(false), 5000);
}
let playback = null; // a saved shift being played back: { step(), speed }
const frames = []; // milliseconds each recent frame took, for the test lab
const keys = new Set();
let lastResult = null;
let room = null;
let roomCode = "";
let countdownLeft = 0;
const TURN_LEAD = 0.5; // seconds a scripted turn starts ahead of its cue in the song
let sends = 0;

// Dispatch and customer service are one seat, the Coordinator, until a
// person sits in each of them.
function crewPlan() {
  const merged = !!crew.dispatch !== !!crew.service;
  const coordinator = crew.dispatch || crew.service;
  return {
    merged,
    // ---- who plays the mini-games (begin) ----
    // A loader if there is one; else a person driving (phone, webcam or
    // keys); else the CPU. Re-read whenever seats change mid-shift.
    jobsBy: crew.arm ? "arm" : crew.driver || !cpuDrives() ? "driver" : "cpu",
    // ---- who plays the mini-games (end) ----
    bots: {
      arm: !crew.arm,
      dispatch: !crew.dispatch && !(merged && coordinator),
      service: !crew.service && !(merged && coordinator),
    },
  };
}

// ---- room ----

async function openRoom() {
  let code = sessionStorage.getItem("route-crew-room");
  if (!code) {
    ({ code } = await fetch(BASE + "api/rooms", { method: "POST" }).then((r) => r.json()));
    sessionStorage.setItem("route-crew-room", code);
  }
  roomCode = code;
  const host = __LAN_HOST__ && ["localhost", "127.0.0.1"].includes(location.hostname) ? `${__LAN_HOST__}:${location.port}` : location.host;
  const url = `${location.protocol}//${host}${BASE}play/?room=${code}`;
  $("roomCode").textContent = code;
  $("roomMini").textContent = code;
  $("joinUrl").textContent = url.replace(/^https?:\/\//, "");
  const qr = { margin: 1, color: { dark: "#0a1f0e", light: "#ffffff" } };
  QRCode.toCanvas($("qr"), url, { ...qr, width: 220 });
  QRCode.toCanvas($("qrMini"), url, { ...qr, width: 120 });

  room = connectRoom(code, { as: "host" }, {
    onMessage(m) {
      if (pres?.fromRoom(m)) return; // presenter mode: the walkthrough's crew, not the room's
      if (m.t === "crew") {
        const next = m.teams ?? [m.crew];
        seatChanges(teams, next);
        teams = next;
        crew = m.crew;
        if (match) vsSeats();
        else if (phase !== "lobby" && phase !== "over") Object.assign(sim, crewPlan());
        renderSlots();
// The camera was on last time, so turn it on again without being asked.
try {
  if (!params.has("cam")) startCamera(); // the camera view is always up, so it starts by itself
} catch {
  // No storage: the driver turns it on from the lobby.
}
        sendState(true);
      } else if (m.t === "in" && match) {
        vsInput(m);
      } else if (m.t === "in" && m.m.a === "steer") {
        // The driver's phone is the wheel.
        if (m.role === "driver") phoneWheel = { steer: Math.max(-1, Math.min(1, Number(m.m.v) || 0)), at: performance.now() };
      } else if (m.t === "in" && m.m.a === "horn") {
        if (m.role === "driver") honk(!!m.m.on);
      } else if (m.t === "in" && phase === "play") {
        // The coordinator's phone speaks for both seats it covers.
        sim.input(["pick", "goal", "undo", "lock", "unplan", "light"].includes(m.m.a) ? "dispatch" : ["reply", "clear"].includes(m.m.a) ? "service" : m.role, m.m);
        // What it changed goes back now; what it sets going (a grab) goes on
        // the next frame, not the next tick.
        if (performance.now() - lastSend > 8) sendState();
        sendSoon = true;
      }
    },
    onStatus(s, e) {
      if (s === "open") room.send({ t: "mode", mode: gameMode });
      if (s === "closed" && e?.code === 4000) {
        const msg = "Another screen took this room. Close the other tab, then reload this one.";
        $("joinUrl").textContent = msg;
        toast(msg, "bad");
      }
    },
  });
}

let lastSend = 0;
function sendState(force = false) {
  if (match) return vsSendState(force);
  if (!room) return;
  lastSend = performance.now();
  const ev = sim.events.slice(sent).filter((e) => e.k !== "grab");
  sent = sim.events.length;
  const live = phase === "play" || phase === "paused";
  if (!force && !live && phase !== "countdown") return;
  room.send({
    t: "state",
    phase,
    team: lastResult?.team ?? "",
    crew,
    count: phase === "countdown" ? Math.ceil(countdownLeft) : 0,
    view: live ? sim.view() : null,
    map: live && (force || sends++ % 15 === 0) ? sim.mapView() : null, // the whole grid, twice a second
    result: phase === "over" ? lastResult : null,
    ev: live ? ev : [],
  });
}

// ---- lobby ----

// Big screen only: nobody drives here, the CPU takes the wheel and the room
// just watches. A phone that takes the Driver seat still wins.
let cpuDriver = false;
try { cpuDriver = localStorage.getItem("route-crew-cpu-driver") === "1"; } catch {}
const cpuDrives = () => (cpuDriver || params.get("drive") === "auto") && !crew.driver;

function seatRows() {
  const { merged } = crewPlan();
  const driver = { seats: ["driver"], title: "Driver", name: crew.driver ? crew.driver : cpuDrives() ? "CPU" : wheel.status === "tracking" ? "Hands on the wheel" : "Big screen", taken: !cpuDrives(), driver: true };
  const arm = { seats: ["arm"], title: ROLE_INFO.arm.title, name: crew.arm, taken: !!crew.arm };
  if (merged) return [driver, { seats: ["dispatch", "service"], title: "Coordinator", name: crew.dispatch || crew.service, taken: true }, arm];
  return [
    driver,
    { seats: ["dispatch"], title: ROLE_INFO.dispatch.title, name: crew.dispatch, taken: !!crew.dispatch },
    arm,
    { seats: ["service"], title: ROLE_INFO.service.title, name: crew.service, taken: !!crew.service },
  ];
}

// Today's service lines, on the lobby card: tap one to toggle it.
// Laid out in rows: the valet services, the waste services, then Random and Reset.
// How long a VS shift runs, in seconds (picked on the VS lobby, above Random and Reset).
let vsLength = 180;
const lengthLabel = (s) => (s % 60 ? `${s}sec` : `${s / 60}min`);
const VALET_LINES = ["valet", "valet_cleanup", "trash_out", "dumpster_staging", "chute_room_mgmt", "odor_reduction", "pressure_washing"];
function renderServices() {
  const chip = (sv) => `<button class="svc ${services.includes(sv.key) ? "on" : ""}" data-svc="${sv.key}" title="${escapeHtml(sv.blurb)}">${escapeHtml(sv.label)}${sv.fresh ? " <b>NEW</b>" : ""}</button>`;
  const group = (title, list) => `<div class="svc-group"><h4>${title}</h4><div class="svc-chips">${list.map(chip).join("")}</div></div>`;
  $("services").innerHTML =
    group("Valet services", SERVICES.filter((sv) => VALET_LINES.includes(sv.key))) +
    group("Waste services", SERVICES.filter((sv) => !VALET_LINES.includes(sv.key))) +
    (gameMode === "vs" ? `<div class="svc-actions svc-length">${VS_LENGTHS.map((s) => `<button class="svc ${s === vsLength ? "on" : ""}" data-length="${s}">${lengthLabel(s)}</button>`).join("")}</div>` : "") +
    `<div class="svc-actions"><button class="svc random" data-random>Random</button><button class="svc reset" data-reset>Reset</button></div>`;
}
$("services").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || phase !== "lobby") return;
  if ("length" in b.dataset) return (vsLength = Number(b.dataset.length)), renderServices();
  if ("random" in b.dataset) services = randomServices();
  else if ("reset" in b.dataset) services = startingServices();
  else {
    const k = b.dataset.svc;
    // Valet and Valet + Trash Area Cleanup are one or the other.
    const other = { valet: "valet_cleanup", valet_cleanup: "valet" }[k];
    services = services.includes(k) ? services.filter((x) => x !== k) : SERVICES.map((sv) => sv.key).filter((x) => x === k || (services.includes(x) && x !== other));
  }
  renderServices();
  sim = new Sim({ seed: Date.now(), services });
});

// Who just sat down or got up, by seat: a sound, and the seat's row flashes
// for a moment (joined / left). Mid-shift a toast says who.
const seatFlash = {};
function seatChanges(before, after) {
  const kinds = new Set();
  const told = new Set();
  // Seats are "role:team" (Friendly is all team 0).
  const all = new Set([before, after].flatMap((ts) => ts.flatMap((t, i) => Object.keys(t ?? {}).map((r) => `${r}:${i}`))));
  for (const seat of all) {
    const [role, team] = seat.split(":");
    const was = before[team]?.[role], now = after[team]?.[role];
    if (was === now) continue;
    const kind = now ? "joined" : "left";
    seatFlash[seat] = { kind, until: performance.now() + 900 };
    kinds.add(kind);
    const line = now ? `${now} joined` : `${was} left`;
    if (phase !== "lobby" && phase !== "over" && !told.has(line)) toast(line, now ? "good" : "warn");
    told.add(line);
  }
  if (kinds.has("joined")) sfx.join();
  else if (kinds.has("left")) sfx.leave();
  if (kinds.size) setTimeout(renderSlots, 950);
}
const flashFor = (seats) => seats.map((k) => seatFlash[k.includes(":") ? k : `${k}:0`]).find((f) => f && performance.now() < f.until)?.kind ?? "";

function renderSlots() {
  $("slots").innerHTML = gameMode === "vs" ? vsSlots() : seatRows()
    .map(
      (r) => `<div class="slot ${r.taken ? "taken" : ""} ${flashFor(r.seats)}">
        <span class="role">${r.title}</span>
        ${r.driver && !crew.driver ? `<button class="slot-swap" id="cpuBtn">${cpuDriver ? "Drive it myself" : "Let the CPU drive"}</button>` : ""}
        <span class="who">${r.driver ? escapeHtml(r.name) : r.taken ? escapeHtml(r.name) : "CPU"}</span>
      </div>`,
    )
    .join("");
  renderJoinMini();
  renderCrewHud();
}

$("slots").addEventListener("click", (e) => {
  if (!e.target.closest("#cpuBtn")) return;
  cpuDriver = !cpuDriver;
  try { localStorage.setItem("route-crew-cpu-driver", cpuDriver ? "1" : "0"); } catch {}
  renderSlots();
});

// While a shift runs, a corner QR invites anyone to take a CPU seat.
function renderJoinMini() {
  const open = seatRows().filter((r) => !r.taken).map((r) => r.title);
  const show = !match && (phase === "play" || phase === "countdown" || phase === "paused") && open.length > 0;
  $("joinMini").classList.toggle("hidden", !show);
  $("openSeats").textContent = `Open: ${open.join(", ")}`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// The leaderboard beside the lobby and the results: the mode's board, newest save highlighted (mine: its ranks).
const teamOf = (slug) => TEAMS.find((t) => t.name.toLowerCase() === slug);
async function showBoard(entries, mine = []) {
  const vs = gameMode === "vs";
  $("board").querySelector("h3").textContent = vs ? "Top VS teams" : "Top crews";
  if (!entries) ({ entries } = await boards[vs ? "vs" : "friendly"].fetch());
  if (vs !== (gameMode === "vs")) return; // the mode changed while it loaded
  $("boardList").innerHTML = entries.length
    ? entries
        .map((e) => {
          const team = vs ? teamOf(e.details?.team) : null;
          return `<li class="${mine.includes(e.rank) ? "me" : ""}"${team ? ` style="--team:${team.colour}"` : ""}>
            <span class="team">${team ? `<i>${team.name}</i> ` : ""}${escapeHtml(e.name)}${vs && e.details?.won ? " 🏆" : ""}</span><span class="pixel">${e.score.toLocaleString()}</span>
          </li>`;
        })
        .join("")
    : `<li class="empty">No crews yet. Be the first.</li>`;
}

// Whether anyone played: a phone in a seat, or a person at the big screen's wheel. A shift the CPU played alone
// (Let the CPU drive, nobody joined) is not offered to the leaderboard.
const humanPlayed = () => Object.values(crew ?? {}).some(Boolean) || !cpuDrives();
// Initials boxes keep to three capital letters as they are typed.
addEventListener("input", (e) => {
  if (!e.target.classList?.contains("initials")) return;
  e.target.value = cleanInitials(e.target.value);
});

// Small preferences that should survive a reload, such as the camera being on.
function remember(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private browsing: the choice just won't be remembered.
  }
}

async function startCamera() {
  $("camStatus").textContent = "Starting camera…";
  try {
    await wheel.start();
    remember("route-crew-camera", "on");
  } catch (err) {
    console.error(err);
    remember("route-crew-camera", "");
    wheel.status = "error";
    $("camStatus").textContent = "Arrow keys";
  }
}

// ---- round flow ----

function startRound() {
  if (phase !== "lobby" && phase !== "over") return;
  if (gameMode === "vs") return startVsShift({ mode: gameMode, teams: vsTeams(), services });
  unlockAudio();
  // Music runs for the whole shift. It opens with the song that calls the
  // first turns, and the truck makes them on the beat.
  jukebox.reset();
  const opener = jukebox.opener();
  if (opener >= 0) jukebox.play(opener);
  else if (!jukebox.on) jukebox.next();
  document.activeElement?.blur(); // so keys steer and pause instead of typing initials
  sim = new Sim({ seed: Number(params.get("seed")) || Date.now(), ...crewPlan(), services, dev, must: demo ? DEMO.must : null, script: opener >= 0 && !dev ? jukebox.tracks[opener].cues.map((c) => c.turn) : null });
  seen = sent = 0;
  phase = "countdown";
  countdownLeft = 3;
  lastResult = null;
  $("lobby").classList.add("hidden");
  $("results").classList.add("hidden");
  $("board").classList.add("hidden");
  $("hud").classList.remove("hidden");
  $("countdown").classList.remove("hidden");
  // Open on the truck like an old film: a black screen with a growing hole.
  $("iris").classList.remove("open");
  void $("iris").offsetWidth; // restart the animation
  $("iris").classList.add("open");
  sfx.tick();
  renderJoinMini();
  sendState(true);
}

function togglePause() {
  if (phase === "play") {
    phase = "paused";
    jukebox.hold(true);
    $("paused").classList.remove("hidden");
  } else if (phase === "paused") {
    phase = "play";
    jukebox.hold(false);
    $("paused").classList.add("hidden");
    last = performance.now();
  } else return;
  sendState(true);
}

function endRound() {
  phase = "over";
  // Every shift is kept as the latest trace, so "that last one" can be replayed.
  if (!playback && labOn) saveTrace(sim, "last");
  playback = null;
  jukebox.hold(false);
  jukebox.trigger("results", { pin: true });
  sfx.end();
  $("paused").classList.add("hidden");
  $("stageCard").classList.add("hidden");
  const s = sim.stats;
  // The crew signs it with initials now, at the end, and the score is kept once they do. (`team` is what the
  // phones show: the initials, once saved.)
  lastResult = { team: null, score: sim.finalScore, points: sim.score, sat: Math.round(sim.sat), stats: s };
  const offered = humanPlayed();
  $("finalScore").textContent = sim.finalScore.toLocaleString();
  $("resultTitle").textContent = "Shift complete";
  $("initials").value = "";
  $("saveRow").classList.toggle("hidden", !offered);
  $("breakdown").innerHTML = [
    ["Yards hauled", Math.round(s.yards)],
    ["Bulk items (waste)", s.waste],
    ["Appliances recycled", s.recycled],
    ["Excluded items logged", s.excludedLogged],
    ["Bulk leads (trailer full)", s.leads],
    // One row for each of the shift's other service lines.
    ...sim.services.filter((k) => k !== "bulk").map((k) => [SERVICES.find((sv) => sv.key === k).label, s.services[k] ?? 0]),
    ["Return pickups", s.callbacks],
    ["Dumps and swaps", s.dumps],
    ["Customers helped", s.solved],
    ["Rush orders made", s.rushes],
    ["Wrong turns", s.offRoute],
    ["Bumps", s.crashes],
    ["Most hauled", Object.entries(s.items).sort((a, b) => b[1] - a[1])[0]?.join(" × ") ?? "–"],
    ["Route points", sim.score.toLocaleString()],
    [`Resident bonus (${Math.round(sim.sat)}%)`, `+${(Math.round(sim.sat) * 10).toLocaleString()}`],
    [`Route bonus (${sim.productivity ?? 0}% productive)`, `+${((sim.productivity ?? 0) * 10).toLocaleString()}`],
  ]
    .map(([k, v]) => `<div><span>${k}</span><b class="pixel">${v}</b></div>`)
    .join("");
  $("rank").textContent = offered ? "" : "CPU shift: not on the board";
  $("hud").classList.add("hidden");
  $("results").classList.remove("hidden");
  $("board").classList.remove("hidden");
  renderJoinMini();
  sendState(true);
  if (offered) setTimeout(() => phase === "over" && !lastResult.team && $("initials").focus(), 50);
}

// Keep the score under the crew's initials, once. A crew that moves on without them leaves no score.
async function saveScore() {
  const result = lastResult;
  if (pres || phase !== "over" || !result || result.team || result.saving) return; // a presenter's shift is never saved
  const name = cleanInitials($("initials").value);
  if (name.length < 3) {
    $("rank").textContent = "Three letters, please";
    return $("initials").focus();
  }
  result.saving = true;
  $("initials").blur();
  $("saveRow").classList.add("hidden");
  $("rank").textContent = "Saving score…";
  const s = result.stats;
  const r = await boards.friendly.submit({ name, score: Math.max(0, result.score), details: { yards: Math.round(s.yards), happy: result.sat, bumps: s.crashes } });
  result.saving = false;
  if (result !== lastResult || phase !== "over") return; // moved on meanwhile
  if (r.error) {
    $("rank").textContent = r.error;
    $("saveRow").classList.remove("hidden");
    return $("initials").select();
  }
  result.team = name;
  $("resultTitle").textContent = name;
  $("rank").textContent = r.rank ? `#${r.rank} all time` : "Saved";
  if (gameMode !== "vs") showBoard(r.entries, [r.rank]);
  if (r.rank) room?.send({ t: "board", entry: { rank: r.rank } });
  sendState(true);
  // A new top-3 all-time score gets the trophy.
  if (r.rank && r.rank <= 3 && !result.trophy) {
    result.trophy = true;
    jukebox.hold(true);
    playTrophy({ place: r.rank, score: result.score }).then(() => jukebox.hold(false));
  }
}

function backToLobby() {
  closeTrophy();
  phase = "lobby";
  $("results").classList.add("hidden");
  $("lobby").classList.remove("hidden");
  renderServices();
  sim = new Sim({ seed: Date.now(), services });
  seen = sent = 0;
  jukebox.reset();
  jukebox.trigger("lobby", { pin: true });
  sendState(true);
}


// ---- HUD ----

const toastBox = $("toasts");
function toast(text, tone = "") {
  const el = document.createElement("div");
  el.className = `toast ${tone}`;
  el.textContent = text;
  toastBox.prepend(el);
  while (toastBox.children.length > 2) toastBox.lastChild.remove(); // never a wall of messages
  setTimeout(() => el.classList.add("out"), 2200);
  setTimeout(() => el.remove(), 2700);
}

let calloutTimer = 0;
function callout(text, tone = "") {
  const el = $("callout");
  el.textContent = text;
  el.className = `callout show ${tone}`;
  clearTimeout(calloutTimer);
  calloutTimer = setTimeout(() => (el.className = "callout"), 1600);
}

function roadCard(stage) {
  $("stageTitle").textContent = "On the road";
  $("stageCard").classList.remove("hidden");
  clearTimeout(cardTimer);
  cardTimer = setTimeout(() => $("stageCard").classList.add("hidden"), 2200);
}

let cardTimer = 0;
function stageCard(stage) {
  const info = PROPERTIES[stage];
  $("stageTitle").textContent = info.title;
  $("stageCard").classList.remove("hidden");
  clearTimeout(cardTimer);
  cardTimer = setTimeout(() => $("stageCard").classList.add("hidden"), 2600);
}

const TURN_ARROW = { "-1": "←", 0: "↑", 1: "→" };

function renderCrewHud() {
  if (phase !== "play" && phase !== "paused") return;
  const o = sim.opts[sim.choice];
  const tr = sim.truck;
  // The dispatcher's card also carries how well the route is being run.
  const prod = sim.productivity;
  const route = `${TURN_ARROW[o.turn]} ${streetName(o.edge)}${sim.gps ? " · GPS" : ""}${prod === null ? "" : `\nProductivity ${prod}%`}`;
  const desk = sim.complaints.length ? `${sim.complaints.length} customer${sim.complaints.length > 1 ? "s" : ""} waiting` : "All quiet";
  const reach = tr.fill >= sim.capacity - 0.5 ? "Trailer full! Need a dump" : sim.inReach(-1) ? "◀ Can reach left kerb" : sim.inReach(1) ? "Can reach right kerb ▶" : "Out of reach";
  const { merged } = crewPlan();
  // A seat the CPU plays shows a cartoon teammate with "CPU" under them;
  // a person's seat shows their name beside the role.
  const cards = merged
    ? [["Coordinator", crew.dispatch || crew.service, `${route}\n${desk}`, "service", "dispatch"], ["Technician", crew.arm, reach, "", "arm"]]
    : [["Dispatcher", crew.dispatch, route, "", "dispatch"], ["Technician", crew.arm, reach, "", "arm"], ["Service", crew.service, desk, "service", "service"]];
  const html = cards
    .map(([title, name, status, kind, role]) => {
      const urgent = kind === "service" && sim.complaints.some((c) => c.ttl < 7);
      const face = name ? "" : `<div class="face">${faceSvg(role)}<small>CPU</small></div>`;
      return `<div class="crew-card ${urgent ? "urgent" : ""} ${name ? "" : "cpu"}">${face}<div>
        <div><b>${title}</b>${name ? ` <span class="who">${escapeHtml(name)}</span>` : ""}</div>
        <div class="status">${escapeHtml(status)}</div>
      </div></div>`;
    })
    .join("");
  // Only when something changed, so the faces keep blinking.
  if (html !== crewHudHtml) $("crewHud").innerHTML = crewHudHtml = html;
}
let crewHudHtml = "";

const streetName = (e) => (e.kind === "yard" ? `Equipment Yard · ${sim.swapSize} yd` : e.name);

// The GPS suggestion for the next junction. The driver is free to ignore it.
const TURN_HOW = { "-1": "Turn left", 0: "Straight on", 1: "Turn right" };
function renderRoute() {
  const o = sim.opts[sim.choice];
  const el = $("route");
  // Once the wheel has booked a turn, the banner shows the turn being made.
  const a = sim.assist;
  // With a person dispatching, telling the driver where to turn is their
  // job: the big screen keeps quiet and only confirms a turn once the wheel
  // has booked it.
  const told = !sim.bots.dispatch && !a;
  el.className = `route ${a ? "set" : ""} ${told ? "hidden" : ""}`;
  $("routeArrow").textContent = TURN_ARROW[a ? a.turn : o.turn];
  $("routeHow").textContent = a ? `Turning ${a.turn < 0 ? "left" : "right"}` : TURN_HOW[o.turn];
  const dist = Math.max(0, Math.round(sim.seg.L - sim.truck.s));
  // Beyond the next street, say where the route is ultimately going.
  const g = sim.goal;
  const dest = !g ? null : g.district ? PROPERTIES[g.district].title : g.kind ? (g.kind === "transfer" ? "Transfer Station" : "Equipment Yard") : sim.edges.get(g.edge).name;
  const via = dest && dest !== o.edge.name ? ` → ${dest}` : "";
  $("routeWhere").textContent = `${streetName(o.edge)}${via} · ${dist} m`;
  renderKerbWarning();
  if (mapTick++ % 6 === 0) drawMap(mapCtx, 240, 150, sim.mapView(), sim.where(), { pad: 12, lean: true });
  const light = sim.seg.light?.state;
  $("routeLight").className = light && light !== "far" ? `light ${light}` : "";
}

const mapCtx = $("minimap").getContext("2d");
mapCtx.scale(2, 2);
let mapTick = 0;

// A pickup is coming up and the truck is too far from its kerb to reach it:
// tell the driver which way to move before it goes by.
function renderKerbWarning() {
  const tr = sim.truck;
  const next = sim.seg.bins.find((b) => b.state === "out" && b.kind !== "excluded" && b.s - tr.s > 2 && b.s - tr.s < 32);
  const need = next && !sim.inReach(next.side) ? next.side : 0;
  $("warnLeft").classList.toggle("show", need < 0);
  $("warnRight").classList.toggle("show", need > 0);
  if (need) $(need < 0 ? "warnLeftText" : "warnRightText").textContent = `${cap(next.kind === "waste" || next.kind === "recyclable" ? next.look : PICKUP_NAMES[next.kind])} · ${Math.round(next.s - tr.s)} m`;
}
const PICKUP_NAMES = {
  trashout: "trash out", cardboard: "cardboard", dumpster: "dumpster", compactor: "compactor", callback: "return pickup",
  valet: "valet cart", chute: "chute room", bluebag: "green/blue bags", organics: "organics cart", bulkplus: "Bulk Plus pile",
  cleanup: "trash area cleanup", wash: "pressure washing", odor: "smelly dumpster", wheel: "broken wheel", tow: "dumpster tow", porter: "common area",
};

function pad(n, w = 6) {
  return String(Math.max(0, n)).padStart(w, "0");
}

function renderHud() {
  $("score").textContent = pad(sim.score);
  $("chain").textContent = sim.chain >= 2 ? `${sim.chain} in a row` : "";
  const t = Math.ceil(sim.timeLeft);
  $("time").textContent = sim.dev ? "DEV" : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
  $("time").classList.toggle("low", t <= 20 && !sim.dev);
  // When something is holding the truck back, say what.
  const slow = sim.truck.slow ? ` · Slow: ${sim.truck.slow}` : "";
  $("stageChip").textContent = (sim.seg.kind === "commute" ? `${sim.seg.name} → ${PROPERTIES[sim.stage].title}` : `${PROPERTIES[sim.stage].title} · ${sim.seg.name}`) + slow;
  const mins = Math.round(clockAt(sim.dayT) * 60);
  const hour = Math.floor(mins / 60);
  $("clock").textContent = `${((hour + 11) % 12) + 1}:${String(mins % 60).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
  renderRoute();
  $("sat").style.width = `${sim.sat}%`;
  $("sat").className = sim.sat < 40 ? "bad" : sim.sat < 65 ? "warn" : "";
  $("satNum").textContent = Math.round(sim.sat);
  const cap = sim.capacity;
  $("fill").style.width = `${Math.min(100, (sim.truck.fill / cap) * 100)}%`;
  $("fill").className = sim.truck.fill >= cap - 0.5 ? "bad" : sim.truck.fill >= cap * 0.75 ? "warn" : "";
  $("fillNum").textContent = `${Math.round(sim.truck.fill * 10) / 10}/${cap} yd`;
  renderCrewHud();
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const PICKUP_WORDS = {
  trashout: "Trash out", cardboard: "Cardboard sorted", dumpster: "Dumpster leveled", compactor: "Compactor staged for the hauler",
  valet: "Valet cart emptied", chute: "Chute room cart emptied", bluebag: "Green/blue bags collected", organics: "Organics cart collected",
  bulkplus: "Bulk Plus pile hauled", cleanup: "Trash area swept clean", wash: "Pad pressure washed", odor: "Dumpster deodorized",
  wheel: "Dumpster wheel fixed", tow: "Dumpster towed to its pad", porter: "Common area tidied",
};

function onEvent(e) {
  world.onEvent(e);
  switch (e.k) {
    case "got":
      sfx[e.callback ? "callback" : "got"](e.chain);
      // A grab timed dead on gets its own shout; a sloppy one is told so.
      if (e.zone === "green" && e.pts > 0) toast("Perfect grab ×1.5", "gold");
      else if (e.zone === "red" && e.pts > 0) toast("Sloppy grab: half points", "warn");
      if (e.callback) toast(`Return pickup made! +${e.pts}`, "gold");
      else if (e.kind === "waste") toast(`${cap(e.look)} +${e.pts} · ${e.yards} yd`, "good");
      else if (e.kind === "recyclable") toast(`♻ ${cap(e.look)} to recycling +${e.pts} · ${e.yards} yd`, "good");
      else if (e.level) {
        const bags = `${e.level.bags} bag${e.level.bags === 1 ? "" : "s"}`;
        if (e.level.role === "take") toast(`${bags} off the overflow, onto the trailer +${e.pts}`, "good");
        else if (e.level.bags) toast(`${bags} dropped in: dumpster leveled +${e.pts}`, "good");
        else toast("No bags on the trailer to level with", "warn");
      } else toast(`${PICKUP_WORDS[e.kind]} +${e.pts}${e.yards ? ` · ${e.yards} yd` : ""}`, "good");
      break;
    case "excluded":
      sfx.bad();
      callout(`${e.item} is excluded! Leave it −150`, "bad");
      break;
    case "skipped":
      break;
    case "lead":
      sfx.bad();
      toast(`Bulk lead logged: Trailer Full (${e.item}) ★`, "gold");
      break;
    case "missed":
      if (e.callback) {
        sfx.bad();
        callout("Missed the return pickup!", "bad");
      }
      break;
    case "noreach":
      break;
    case "full":
      callout(`No room for ${e.need} yd! Dispatch: dump or swap`, "warn");
      break;
    case "crash":
      sfx.crash();
      callout(e.ped ? `You hit a resident! ${e.pts}` : `${e.trailer ? "Trailer clipped" : "Hit"} a ${e.what}! ${e.pts}`, "bad");
      break;
    case "offroute":
      break;
    case "light":
      if (e.called) {
        sfx.go();
        toast(`Dispatch called ahead: green light +${e.pts}`, "gold");
      } else if (e.state === "red") callout("Red light", "bad");
      else if (e.waited) sfx.go();
      break;
    case "commute":
      sfx.go();
      roadCard(e.to);
      break;
    case "dumped":
      sfx.dump();
      toast(`${e.full ? "Full load! " : ""}Dumped ${Math.round(e.yards)} yd at the transfer station +${e.pts}`, e.full ? "gold" : "good");
      break;
    case "swap":
      sfx.dump();
      toast(`Swapped to a ${e.trailer}-yard trailer +${e.pts}`, "good");
      break;
    case "goal":
      break;
    case "planned":
      if (e.stars) toast(`${"★".repeat(e.stars)} Dispatch ${e.stars === 3 ? "matched the GPS" : "locked in the route"}: ${e.blocks} blocks, par ${e.par} +${e.pts}`, "gold");
      break;
    case "rush":
      sfx.go();
      callout(`Rush order: ${e.name} pays double for ${e.secs}s`, "gold");
      break;
    case "rushmade":
      sfx.go();
      toast(`Rush order made +${e.pts}: pickups here pay double`, "gold");
      break;
    case "roadwork":
      if (e.onRoute) sfx.bad();
      toast(`${e.note}: ${e.name} closed for ${e.secs}s${e.onRoute ? ". Dispatch: re-plan!" : ""}`, e.onRoute ? "warn" : "");
      break;
    case "sweep":
      toast(`Clean street: ${e.name} +${e.pts}`, "gold");
      break;
    case "deadmile":
      toast(`Dead mile: nothing on ${e.name} ${e.pts}`, "warn");
      break;
    case "valetStart":
      sfx.whistle();
      callout("Your valet shift starts now!", "gold");
      break;
    case "valetCan":
      if (e.got) sfx.got(1);
      else if (e.wrong) toast("Wrong side: that bag stays", "warn");
      break;
    case "jobStart":
      sfx.whistle();
      callout(JOBS[e.kind].card, "gold");
      toast(`Technician: ${JOBS[e.kind].hint.toLowerCase()}`, "gold");
      break;
    case "jobGot":
      sfx.got(1);
      break;
    case "jobClean":
      toast(`${JOBS[e.kind].title}: all clear +${e.pts}`, "gold");
      break;
    case "jobDone":
      if (!e.clean) toast(`${JOBS[e.kind].title}: ${e.got} of ${e.of} cleared`, "warn");
      break;
    case "valetDone":
      if (e.clean) toast(`Clean hallway: all five bags +${e.pts}`, "gold");
      else if (e.got < 5) toast(`${5 - e.got} bag${e.got === 4 ? "" : "s"} left in the hallway`, "warn");
      break;
    case "cleared":
      if (e.n) {
        sfx.go();
        toast(`Customer service warned the street: road clear +${e.pts}`, "gold");
      }
      break;
    case "closure":
      sfx.bad();
      callout(`${e.note}! Reroute!`, "warn");
      break;
    case "locked":
      break;
    case "area":
      // The music follows the truck: the shopping strip between properties
      // has its songs, and so does each property.
      if (phase === "play") jukebox.setZone(e.kind === "commute" ? "strip" : e.stage);
      if (e.kind === "transfer") toast("Transfer Station: dumping the trailer");
      else if (e.kind === "yard") toast("Equipment Yard: swapping trailers");
      break;
    case "stage":
      sfx.go();
      stageCard(e.stage);
      break;
    case "complaint":
      sfx.complaint();
      break;
    case "reply":
      if (e.q === "best") sfx.good();
      if (e.callback) toast("Return pickup added to the route ★", "gold");
      break;
    case "expired":
      sfx.bad();
      break;
  }
}

// ---- input ----

const jukebox = new Jukebox($("jukebox"));
// Browsers hold music back until someone touches the page; the first click
// or key in the lobby starts the lobby song.
for (const type of ["pointerdown", "keydown"]) {
  addEventListener(type, (e) => {
    if (phase !== "lobby" || jukebox.on || jukebox.userOff || ["j", "n", "m"].includes(e.key?.toLowerCase())) return;
    if (!e.target.closest?.("#jukebox")) jukebox.next();
  }, true);
}

// The cover (#title) sits over the lobby until the first key or tap, which
// also starts the lobby song. Scripted browsers (tools/) and dev/demo runs
// skip it; ?title shows it anyway.
const cover = $("title");
// While the cover is up nothing behind it can be seen, so the town is not
// drawn (bar a few frames at the start, so it is ready the moment it lifts).
let covered = false;
let coveredFrames = 0;
let showCover = null; // Escape on the mode pick puts the cover back
if ((navigator.webdriver || dev || demo) && !params.has("title")) cover.remove();
else {
  covered = true;
  const lift = (e) => {
    if (e.repeat) return; // a held key is one press
    e.preventDefault();
    e.stopImmediatePropagation();
    removeEventListener("pointerdown", lift, true);
    removeEventListener("keydown", lift, true);
    if (!jukebox.on && !jukebox.userOff) jukebox.next();
    cover.classList.add("out");
    covered = false;
    escapedAt = performance.now(); // an Escape that lifted it is not also a step back
    setTimeout(() => covered || cover.classList.add("hidden"), 650);
    if (cover.dataset.again) openModePick();
  };
  showCover = () => {
    cover.dataset.again = "1";
    cover.classList.remove("hidden", "out");
    covered = true;
    coveredFrames = 0;
    addEventListener("pointerdown", lift, true);
    addEventListener("keydown", lift, true);
  };
  addEventListener("pointerdown", lift, true);
  addEventListener("keydown", lift, true);
  // Everything is loaded by the time this line runs: say so, and if the
  // player already pressed while it was loading, go straight in.
  $("press").textContent = "Press start";
  if (window.pressedEarly) lift(new Event("early"));
  // After the cover, the mode pick, unless the link already says which.
  if (!params.has("mode")) openModePick();
}

addEventListener("keydown", (e) => {
  // Typing initials: keys are letters, and Enter keeps the score.
  if (e.target.tagName === "INPUT") {
    if (e.key === "Enter" && e.target.id === "initials") saveScore();
    if (e.key === "Enter" && e.target.dataset.team) saveVsScore(Number(e.target.dataset.team));
    return;
  }
  if (trophyOn()) return; // the trophy takes Enter, Escape and Space to close itself
  const key = e.key.toLowerCase();
  if (key === "escape") e.preventDefault();
  keys.add(key);
  if (e.key === "Enter") {
    if (phase === "lobby") startRound();
    else if (phase === "over") match ? startRound() : backToLobby();
  }
  if (key === "p" && !e.repeat) togglePause();
  if (key === "c") wheel.calibrate();
  if (key === "m") {
    const off = toggleMute();
    jukebox.setMuted(off);
    toast(off ? "Sound off" : "Sound on");
  }
  if (key === "j" && !e.repeat) jukebox.toggle();
  if (key === "n" && !e.repeat) jukebox.skip();
  // "Save that": mark this moment and keep the shift so far, to replay later.
  if (key === "t" && (phase === "play" || phase === "paused") && !playback) {
    sim.rec.flags.push(sim.rec.steer.length);
    saveTrace(sim).then((where) => toast(`Saved that moment: ${where}`, "good"));
  }
  // Record a webcam clip for testing the hand tracking (lobby only).
  if (key === "r" && phase === "lobby") {
    const on = toggleClip($("video"), (where) => toast(where ? `Clip saved: ${where}` : "Could not save the clip", where ? "good" : "bad"));
    toast(on === null ? "Turn the camera on first" : on ? "Recording a clip… R to stop" : "Saving clip…", on ? "warn" : "");
  }
  // Keyboard stand-ins for seats nobody holds, handy for rehearsal.
  if (phase === "play") {
    if (["1", "2", "3"].includes(e.key) && sim.bots.dispatch) sim.input("dispatch", { a: "pick", i: Number(e.key) - 1 });
    if (key === "q" && sim.bots.arm) sim.input("arm", { a: "grab", side: -1 });
    if (key === "e" && sim.bots.arm) sim.input("arm", { a: "grab", side: 1 });
  }
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

// With the CPU driving, anyone can step in at the big screen: raise both hands
// to the camera or press the arrow keys and the wheel is theirs; let go and
// the CPU takes it back.
let handsOn = false;
let keysAt = -1e9;
function takeWheel(yes) {
  if (handsOn === yes) return;
  handsOn = yes;
  if (phase === "play") toast(yes ? "You have the wheel" : "CPU has the wheel", yes ? "good" : "");
}

function steering(dt) {
  const left = keys.has("arrowleft") || keys.has("a");
  const right = keys.has("arrowright") || keys.has("d");
  if (left || right) keysAt = performance.now();
  if (cpuDrives()) {
    const human = wheel.status === "tracking" || performance.now() - keysAt < 1200;
    takeWheel(human);
    if (!human) return (keySteer = autoDrive(sim));
  }
  if (left || right) {
    keySteer = Math.max(-1, Math.min(1, keySteer + (right - left) * dt * 2.2));
    return keySteer;
  }
  // A driver on a phone steers with it; if the phone goes quiet, the wheel
  // is treated as let go rather than stuck where it was.
  if (crew.driver) {
    const live = performance.now() - phoneWheel.at < 700;
    keySteer += ((live ? phoneWheel.steer : 0) - keySteer) * (1 - Math.exp(-dt * 30));
    return keySteer;
  }
  if (wheel.status === "tracking" || wheel.status === "searching") {
    // The camera reports at 30 frames a second; ease between its readings so
    // the truck sees one smooth sweep, not steps.
    keySteer += (wheel.steer - keySteer) * (1 - Math.exp(-dt * 6));
    return keySteer;
  }
  // Hands off: the wheel centres itself.
  keySteer *= Math.exp(-dt * 7);
  return keySteer;
}

$("startBtn").onclick = startRound;
$("againBtn").onclick = backToLobby;
$("saveBtn").onclick = saveScore;
// Escape pauses, however the browser delivers it. In full screen some
// browsers keep the key press for themselves and the page only sees the key
// come back up, or only sees full screen end, so all three are listened for
// (and count once).
function onEscape(pauseOnly = false) {
  const now = performance.now();
  if (now - escapedAt < 400) return;
  escapedAt = now;
  if (pauseOnly && phase !== "play") return;
  if (trophyOn()) return;
  if (phase === "play" || phase === "paused") return togglePause();
  if (pauseOnly) return;
  // Out of a shift, Escape is one screen back: results to the lobby, the
  // lobby to the mode pick, the mode pick to the title.
  if (phase === "over") return match ? vsLobby() : backToLobby();
  if (phase !== "lobby" || covered) return;
  if (!picking) return openModePick();
  if (showCover) {
    picking = false;
    document.body.classList.remove("picking");
    $("modePick").classList.add("hidden");
    showCover();
  }
}
for (const type of ["keydown", "keyup"]) {
  window.addEventListener(type, (e) => {
    if (e.key !== "Escape") return;
    if (phase === "play" || phase === "paused") e.preventDefault();
    if (!e.repeat) onEscape();
  }, true);
}
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement) onEscape(true);
});
$("pauseBtn").onclick = togglePause;
$("resumeBtn").onclick = togglePause;
$("quitBtn").onclick = () => {
  if (match) return vsEnd();
  sim.done = true; // the shift ends as it stands
  endRound();
};

// ---- mode pick: Friendly or VS ----

// The pick screen: two tiles, chosen by click or by arrow keys and Enter.
function openModePick() {
  if (phase !== "lobby") return;
  picking = true;
  modeSel = MODES.indexOf(gameMode);
  document.body.classList.add("picking");
  $("modePick").classList.remove("hidden");
  renderModePick();
}
function renderModePick() {
  for (const b of $("modePick").querySelectorAll("[data-mode]")) b.classList.toggle("sel", b.dataset.mode === MODES[modeSel]);
}
function pickMode(m) {
  picking = false;
  document.body.classList.remove("picking");
  $("modePick").classList.add("hidden");
  if (m !== gameMode) {
    gameMode = m;
    room?.send({ t: "mode", mode: m });
  }
  renderMode();
  sfx.go();
}
// The lobby wears its mode: the seats, the leaderboard and the way back.
function renderMode() {
  document.body.dataset.mode = gameMode;
  renderServices(); // the VS lobby has the shift lengths
  $("modeBack").textContent = gameMode === "vs" ? "VS" : "Friendly";
  placeModeBack();
  renderSlots();
  showBoard();
}
// The way back sits on top of Start shift, at its left, half as wide.
function placeModeBack() {
  const r = $("startBtn").getBoundingClientRect();
  if (!r.width) return;
  Object.assign($("modeBack").style, { left: `${r.left}px`, bottom: `${innerHeight - r.top + 14}px`, width: `${r.width / 2}px` });
}
addEventListener("resize", placeModeBack);
document.fonts?.ready.then(placeModeBack);
$("modePick").addEventListener("click", (e) => {
  const b = e.target.closest("[data-mode]");
  if (b && picking) pickMode(b.dataset.mode);
});
$("modePick").addEventListener("pointerover", (e) => {
  const b = e.target.closest("[data-mode]");
  if (b) (modeSel = MODES.indexOf(b.dataset.mode)), renderModePick();
});
addEventListener("keydown", (e) => {
  if (!picking) return;
  const key = e.key.toLowerCase();
  if (["arrowleft", "arrowright", "arrowup", "arrowdown", "a", "d", "tab"].includes(key)) {
    modeSel = (modeSel + 1) % MODES.length;
    renderModePick();
    sfx.tick();
  } else if (key === "enter" || key === " ") pickMode(MODES[modeSel]);
  else return;
  e.preventDefault();
  e.stopImmediatePropagation();
}, true);
$("modeBack").onclick = () => {
  $("modeBack").blur();
  openModePick();
};

// ---- VS ----

// The VS lobby's seats: a panel per team in its colour, Driver and Loader.
function vsSlots() {
  const byTeam = [];
  for (const [role, t] of seatsFor("vs")) (byTeam[t] ??= []).push([role]);
  return byTeam
    .map((seats, t) => `<div class="team-seats" style="--team:${TEAMS[t].colour}">
      <h4>${TEAMS[t].name}</h4>
      ${seats
        .map(([role]) => {
          const name = teams[t]?.[role];
          return `<div class="slot ${name ? "taken" : ""} ${flashFor([`${role}:${t}`])}">
            <span class="role">${ROLE_INFO[role].title}</span><span class="who">${name ? escapeHtml(name) : "CPU"}</span>
          </div>`;
        })
        .join("")}
    </div>`)
    .join("");
}

// Who sits where for a VS shift: teams[i] = { driver?, arm? }, names by role.
// A seat missing from it is played by the CPU.
const vsTeams = () => [...new Set(seatsFor("vs").map(([, t]) => t))].map((t) => ({ ...teams[t] }));

// ---- VS play ----
//
// A Match with a crew per team in one town, a view each side by side.
// Everything for VS lives here; Friendly's loop never sees it. Set while a VS
// shift is on screen (countdown, play, pause, results).
let match = null;
const vs = {
  before: [], // each crew's pose a step ago (see note())
  wheel: [], // each team's driver phone: { steer, at }
  steer: [], // the wheel each crew is given, eased
  seen: [], // first event of each crew the screen has not reacted to
  sent: [], // first event of each crew not yet sent to its phones
  hud: [], // each half's elements
  cuts: [], // each team's pop-outs: { job, valet }, made when first needed
  results: null,
  sends: 0,
};

// The crew spec for each team from who is seated: a team with nobody on the
// driver's phone is driven by the CPU; a human driver with no human loader
// plays the mini-games too.
function vsCrews(seated) {
  return seated.map((t) => ({ driver: t.driver ? "human" : "cpu", bots: { arm: !t.arm }, jobsBy: t.arm ? "arm" : t.driver ? "driver" : "cpu" }));
}

// Where the VS shift starts. It gets the mode, the seated teams (vsTeams())
// and the lobby's service lines.
function startVsShift({ mode, teams: seated, services }) {
  unlockAudio();
  jukebox.reset();
  if (!jukebox.on) jukebox.next();
  document.activeElement?.blur();
  match = new Match({ seed: Number(params.get("seed")) || Date.now(), mode, services, crews: vsCrews(seated), length: vsLength });
  sim = match.crews[0]; // what the lab tools and stray keys see
  vs.before = match.crews.map(() => null);
  vs.wheel = match.crews.map(() => ({ steer: 0, at: 0 }));
  vs.steer = match.crews.map(() => 0);
  vs.seen = match.crews.map(() => 0);
  vs.sent = match.crews.map(() => 0);
  vs.results = null;
  vs.length = vsLength;
  lastResult = null;
  acc = 0;
  phase = "countdown";
  countdownLeft = 3;
  vsBuildHud();
  $("lobby").classList.add("hidden");
  $("results").classList.add("hidden");
  $("vsResults").classList.add("hidden");
  $("board").classList.add("hidden");
  $("hud").classList.add("hidden");
  $("vsHud").classList.remove("hidden");
  $("joinMini").classList.add("hidden");
  $("cam").dataset.mode = "gone";
  $("countdown").classList.remove("hidden");
  $("iris").classList.remove("open");
  void $("iris").offsetWidth;
  $("iris").classList.add("open");
  sfx.tick();
  vsSendState(true);
}

// Seats taken or left mid-shift: a phone that sits in a CPU's seat takes it over.
function vsSeats() {
  if (!match) return;
  vsCrews(vsTeams()).forEach((spec, i) => {
    const c = match.crews[i];
    c.driver = spec.driver;
    c.bots.arm = spec.bots.arm;
    c.jobsBy = spec.jobsBy;
  });
  vsRenderSeats();
}

// A phone's input, to its own team's crew.
function vsInput(m) {
  const team = Number(m.team) || 0;
  const crewOf = match.crews[team];
  if (!crewOf) return;
  if (m.m.a === "steer") {
    if (m.role === "driver") vs.wheel[team] = { steer: Math.max(-1, Math.min(1, Number(m.m.v) || 0)), at: performance.now() };
  } else if (m.m.a === "horn") {
    if (m.role === "driver") vsHonk(team, !!m.m.on);
  } else if (phase === "play") {
    crewOf.input(m.role, m.m);
    if (performance.now() - lastSend > 8) vsSendState();
    sendSoon = true;
  }
}

// Each truck's own horn, from its half of the screen. A lost "let go"
// cannot leave it blaring.
const vsHorns = [];
function vsHonk(team, on) {
  sfx.horn(on, { voice: team, ...vsHornPlace(team) });
  clearTimeout(vsHorns[team]);
  if (on) vsHorns[team] = setTimeout(() => sfx.horn(false, { voice: team }), 5000);
}

// Where a truck's horn sits in the room. On its own it is out on its team's
// side. As the trucks close on each other it swells and moves to the middle,
// so the other team hears it coming, and its pitch bends as they pass: up
// while the gap is closing, down as it opens.
const HORN_EARSHOT = 110; // metres
const hornGap = [];
function vsHornPlace(team) {
  const me = match?.crews[team]?.truck;
  if (!me) return { pan: team ? 0.6 : -0.6 };
  let near = 0;
  let closing = 0;
  match.crews.forEach((c, i) => {
    if (i === team) return;
    const gap = Math.hypot(c.truck.wx - me.wx, c.truck.wz - me.wz);
    const k = Math.max(0, 1 - gap / HORN_EARSHOT);
    if (k <= near) return;
    near = k;
    const key = team * 4 + i;
    const was = hornGap[key];
    hornGap[key] = { gap, at: performance.now() };
    // Metres a second the gap is shrinking by, from the last time it was measured.
    closing = was && performance.now() - was.at < 400 ? ((was.gap - gap) * 1000) / Math.max(1, performance.now() - was.at) : 0;
  });
  return {
    pan: (team ? 0.6 : -0.6) * (1 - 0.85 * near),
    gain: 0.75 + 0.6 * near,
    detune: near > 0 ? Math.max(-90, Math.min(90, closing * 5)) : 0,
  };
}
function vsHornTick() {
  for (let team = 0; team < (match?.crews.length ?? 0); team++) if (sfx.hornOn(team)) sfx.hornPlace(team, vsHornPlace(team));
}

// One state message per team, each with its own crew's view and events.
function vsSendState(force = false) {
  if (!room || !match) return;
  lastSend = performance.now();
  const live = phase === "play" || phase === "paused";
  if (!force && !live && phase !== "countdown") return;
  const map = live && (force || vs.sends++ % 15 === 0);
  match.crews.forEach((c, i) => {
    const ev = c.events.slice(vs.sent[i]).filter((e) => e.k !== "grab");
    vs.sent[i] = c.events.length;
    const r = vs.results?.find((x) => x.team === i);
    room.send({
      t: "state",
      team: i,
      mode: "vs",
      phase,
      crew: teams[i] ?? {},
      count: phase === "countdown" ? Math.ceil(countdownLeft) : 0,
      view: live ? c.view() : null,
      map: map ? c.mapView() : null,
      result: phase === "over" && r ? { team: TEAMS[i].name, score: r.score, rivals: vs.results.filter((x) => x.team !== i).map((x) => ({ team: x.team, score: x.score })) } : null,
      ev: live ? ev : [],
    });
  });
}

// Each half's HUD, in its team's colour.
function vsBuildHud() {
  document.body.classList.add("vs-on");
  $("vsHud").style.setProperty("--left", TEAMS[0].colour);
  $("vsHud").style.setProperty("--right", TEAMS[1].colour);
  vs.hud = match.crews.map((c, i) => {
    const el = $(`vsHalf${i}`);
    el.className = `vs-half ${i ? "r" : "l"}`;
    el.style.setProperty("--team", TEAMS[i].colour);
    el.innerHTML = `<div class="vs-top">
        <div class="vs-score"><b class="pixel">000000</b><span>${TEAMS[i].name}</span></div>
        <div class="vs-chain pixel"></div>
        <div class="vs-fill"><div class="bar hopper"><i></i></div><b class="pixel"></b></div>
        <div class="vs-seats"></div>
      </div>
      <div class="route"><b>↑</b><div><span></span><small></small></div><i></i></div>
      <div class="callout"></div>
      <div class="toasts"></div>`;
    const q = (sel) => el.querySelector(sel);
    return { el, score: q(".vs-score b"), chain: q(".vs-chain"), fill: q(".vs-fill i"), fillNum: q(".vs-fill b"), seats: q(".vs-seats"), route: q(".route"), arrow: q(".route b"), how: q(".route span"), where: q(".route small"), light: q(".route > i"), callout: q(".callout"), toasts: q(".toasts"), timer: 0, last: {} };
  });
  vsRenderSeats();
}

function vsRenderSeats() {
  if (!match) return;
  vs.hud.forEach((h, i) => {
    const seated = teams[i] ?? {};
    h.seats.innerHTML = [["driver", "Driver"], ["arm", "Technician"]]
      .map(([role, title]) => `<div class="vs-seat">${seated[role] ? "" : `<div class="face">${faceSvg(role === "arm" ? "arm" : "dispatch")}</div>`}<b>${title}</b><span>${seated[role] ? escapeHtml(seated[role]) : "CPU"}</span></div>`)
      .join("");
  });
}

// Write a value into the page only when it changed.
const vsSet = (h, key, el, prop, value) => {
  if (h.last[key] === value) return;
  h.last[key] = value;
  if (prop === "class") el.className = value;
  else if (prop === "width") el.style.width = value;
  else el.textContent = value;
};

// The VS map: the town's streets, each truck as an arrow in its team's
// colour, and an icon for each mini-game (and valet run) still to be had by
// at least one team, on the street where it waits. North is up.
const VS_MAP = { w: 840, h: 560, pad: 34 };
const JOB_ICON = { trashout: "🛋️", compactor: "🗑️", cleanup: "🧹", chute: "🚮", wash: "💦", odor: "🦨", cardboard: "♻️", bluebag: "🛍️", organics: "🍎", valet: "🛒" };
const ICON = 50; // canvas pixels across
function vsDrawMap() {
  const ctx = $("vsMap").getContext("2d");
  const { w: W, h: H, pad } = VS_MAP;
  const map = match.crews[0].mapView();
  const width = map.cols.at(-1);
  const height = (map.rows - 1) * map.block;
  const k = Math.min((W - pad * 2) / width, (H - pad * 2) / height);
  const X = (x) => (W - width * k) / 2 + x * k;
  const Y = (y) => (H + height * k) / 2 - y * k;
  // A street's two ends, in metres.
  const ends = (key) => {
    const [c, r] = key.slice(1).split(".").map(Number);
    const a = [map.cols[c], r * map.block];
    return key[0] === "v" ? [a, [a[0], a[1] + map.block]] : [a, [map.cols[c + 1], a[1]]];
  };
  ctx.clearRect(0, 0, W, H);
  ctx.lineCap = "round";
  ctx.lineWidth = 9;
  ctx.strokeStyle = "rgba(201, 208, 192, 0.55)";
  ctx.beginPath();
  for (const key of match.town.edges.keys()) {
    const [a, b] = ends(key);
    ctx.moveTo(X(a[0]), Y(a[1]));
    ctx.lineTo(X(b[0]), Y(b[1]));
  }
  ctx.stroke();
  // Mini-games still to be had: each runs once a shift for each team. A
  // street shows each kind once, the kinds spaced out along it in the order
  // they come, as many as fit.
  const open = (kind) => match.crews.some((c) => (kind === "valet" ? !c.valetDone : !c.jobsDone.has(kind)));
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `${ICON * 0.64}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  for (const [key, e] of match.town.edges) {
    const firsts = new Map();
    for (const bin of e.bins) {
      if (bin.state !== "out" || !JOB_ICON[bin.kind] || !(JOBS[bin.kind] || bin.kind === "valet") || !open(bin.kind)) continue;
      if (!firsts.has(bin.kind) || bin.s < firsts.get(bin.kind)) firsts.set(bin.kind, bin.s);
    }
    if (!firsts.size) continue;
    const [a, b] = ends(key);
    const span = Math.hypot(X(b[0]) - X(a[0]), Y(b[1]) - Y(a[1]));
    const kinds = [...firsts].sort((p, q) => p[1] - q[1]).map(([kind]) => kind).slice(0, Math.max(1, Math.floor((span - 6) / (ICON + 4))));
    kinds.forEach((kind, i) => {
      const u = (i + 1) / (kinds.length + 1);
      const x = X(a[0] + (b[0] - a[0]) * u), y = Y(a[1] + (b[1] - a[1]) * u);
      ctx.beginPath();
      ctx.arc(x, y, ICON / 2, 0, Math.PI * 2);
      ctx.fillStyle = "#0b0f0a";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#ffd23a";
      ctx.stroke();
      ctx.fillText(JOB_ICON[kind], x, y + 1);
    });
  }
  // The trucks, pointing the way they are going. Two trucks at nearly the
  // same spot sit side by side, in team order, rather than on top of each other.
  const spots = match.crews.map((c) => {
    const at = c.where();
    return { x: X(at.x), y: Y(at.y) };
  });
  const NEAR = 46;
  for (let i = 0; i < spots.length; i++) {
    for (let j = i + 1; j < spots.length; j++) {
      if (Math.hypot(spots[i].x - spots[j].x, spots[i].y - spots[j].y) >= NEAR) continue;
      const mx = (spots[i].x + spots[j].x) / 2, my = (spots[i].y + spots[j].y) / 2;
      spots[i] = { x: mx - NEAR / 2, y: my };
      spots[j] = { x: mx + NEAR / 2, y: my };
    }
  }
  match.crews.forEach((c, i) => {
    ctx.save();
    ctx.translate(spots[i].x, spots[i].y);
    ctx.rotate(c.truck.h);
    ctx.beginPath();
    ctx.moveTo(0, -28);
    ctx.lineTo(20, 20);
    ctx.lineTo(0, 9);
    ctx.lineTo(-20, 20);
    ctx.closePath();
    ctx.fillStyle = TEAMS[i].colour;
    ctx.shadowColor = TEAMS[i].colour;
    ctx.shadowBlur = 14;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#000";
    ctx.stroke();
    ctx.restore();
  });
}
let vsMapTick = 0;

function vsRenderHud() {
  if (vsMapTick++ % 4 === 0) vsDrawMap();
  const t = Math.ceil(match.crews[0].timeLeft);
  $("vsTime").textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
  $("vsTime").classList.toggle("low", t <= 20);
  match.crews.forEach((c, i) => {
    const h = vs.hud[i];
    vsSet(h, "score", h.score, "text", pad(c.score));
    vsSet(h, "chain", h.chain, "text", c.chain >= 2 ? `${c.chain} in a row` : "");
    const capy = c.capacity;
    const fill = c.truck.fill;
    vsSet(h, "fill", h.fill, "width", `${Math.min(100, (fill / capy) * 100)}%`);
    vsSet(h, "fillc", h.fill, "class", fill >= capy - 0.5 ? "bad" : fill >= capy * 0.75 ? "warn" : "");
    vsSet(h, "fillNum", h.fillNum, "text", `${Math.round(fill * 10) / 10}/${capy} yd`);
    // The next turn, as the GPS has it (the CPU dispatches in VS).
    const o = c.opts[c.choice];
    const a = c.assist;
    vsSet(h, "route", h.route, "class", `route ${a ? "set" : ""}`);
    vsSet(h, "arrow", h.arrow, "text", TURN_ARROW[a ? a.turn : o.turn]);
    vsSet(h, "how", h.how, "text", a ? `Turning ${a.turn < 0 ? "left" : "right"}` : TURN_HOW[o.turn]);
    const name = o.edge.kind === "yard" ? `Equipment Yard · ${c.swapSize} yd` : o.edge.name;
    vsSet(h, "where", h.where, "text", `${name} · ${Math.max(0, Math.round(c.seg.L - c.truck.s))} m`);
    const light = c.seg.light?.state;
    vsSet(h, "light", h.light, "class", light && light !== "far" ? `light ${light}` : "");
  });
}

function vsToast(team, text, tone = "") {
  const box = vs.hud[team]?.toasts;
  if (!box) return;
  const el = document.createElement("div");
  el.className = `toast ${tone}`;
  el.textContent = text;
  box.prepend(el);
  while (box.children.length > 2) box.lastChild.remove();
  setTimeout(() => el.classList.add("out"), 2000);
  setTimeout(() => el.remove(), 2500);
}

function vsCallout(team, text, tone = "") {
  const h = vs.hud[team];
  if (!h) return;
  h.callout.textContent = text;
  h.callout.className = `callout show ${tone}`;
  clearTimeout(h.timer);
  h.timer = setTimeout(() => (h.callout.className = "callout"), 1500);
}

// Each team's sounds come from its side of the screen, and the same sound
// from both teams at once plays once.
const vsHeard = new Map();
function vsSound(team, name, ...args) {
  const now = performance.now();
  if (now - (vsHeard.get(name) ?? -1e9) < 90) return;
  vsHeard.set(name, now);
  panned(team ? 0.6 : -0.6, () => sfx[name](...args));
}

// What the screen does with one crew's event: the picture, a sound, a word in its half.
function vsEvent(e, team) {
  world.onEvent(e);
  switch (e.k) {
    case "got":
      vsSound(team, "got");
      vsToast(team, `${e.kind === "waste" || e.kind === "recyclable" ? cap(e.look) : (PICKUP_WORDS[e.kind] ?? "Pickup")} +${e.pts}`, e.zone === "green" ? "gold" : "good");
      break;
    case "excluded":
      vsSound(team, "bad");
      vsCallout(team, `${e.item} is excluded`, "bad");
      break;
    case "crash":
      vsSound(team, "crash");
      vsCallout(team, e.hitBy ? "Rear-ended!" : e.what === "truck" ? `Bump! ${e.pts}` : e.ped ? `Resident! ${e.pts}` : `${cap(e.what)}! ${e.pts}`, "bad");
      break;
    case "full":
      vsCallout(team, "Trailer full", "warn");
      break;
    case "light":
      if (e.state === "red" && !e.called) vsCallout(team, "Red light", "bad");
      break;
    case "dumped":
    case "swap":
      vsSound(team, "dump");
      vsToast(team, `${e.k === "swap" ? `${e.trailer} yd trailer` : `Dumped ${Math.round(e.yards)} yd`} +${e.pts}`, "good");
      break;
    case "rush":
      vsSound(team, "go");
      vsCallout(team, `Rush: ${e.name} ×2`, "gold");
      break;
    case "rushmade":
      vsToast(team, `Rush order +${e.pts}`, "gold");
      break;
    case "sweep":
      vsToast(team, `Clean street +${e.pts}`, "gold");
      break;
    case "valetStart":
    case "jobStart":
      vsSound(team, "whistle"); // the pop-out in its half names it
      break;
    case "jobClean":
    case "valetDone":
      if (e.clean) vsToast(team, `All clear +${e.pts}`, "gold");
      break;
    case "closure":
      vsSound(team, "bad");
      vsCallout(team, `${e.note}!`, "warn");
      break;
    case "stage":
      vsSound(team, "go");
      break;
    case "area":
      // The music follows the truck in the lead: the shopping strip between
      // properties has its songs, and so does each property.
      if (phase === "play" && team === vsLeader()) jukebox.setZone(e.kind === "commute" ? "strip" : e.stage);
      break;
  }
}

// The team ahead on points (Green on a tie).
function vsLeader() {
  return match.crews.reduce((best, c) => (c.score > match.crews[best].score ? c.team : best), 0);
}

// A team's mini-game and valet hallway pop-outs, in its half.
function vsCut(team) {
  if (vs.cuts[team]) return vs.cuts[team];
  const make = (cls, inner) => {
    const el = document.createElement("div");
    el.className = `valet-cut ${cls} vs-cut t${team}`;
    el.style.setProperty("--team", TEAMS[team].colour);
    el.innerHTML = inner;
    $("vsHud").after(el);
    return el;
  };
  const job = new JobCut(make("job-cut", "<canvas></canvas><b></b><i></i>"));
  const valet = new ValetCut(make("", "<canvas></canvas><b></b>"));
  addEventListener("resize", () => (job.resize(), valet.resize()));
  return (vs.cuts[team] = { job, valet });
}

function vsValet(seconds, team) {
  const c = match?.crews[team];
  if (!c) return;
  if (seconds && (phase === "play" || phase === "paused")) vsCut(team).valet.start(`Valet run · ${c.seg.name}`, { sides: c.valet?.cans.map((x) => x.side), cargo: world.cargoCopy(team) });
  else vs.cuts[team]?.valet.stop();
}

function vsCuts(dt) {
  const live = phase === "play" || phase === "paused";
  match.crews.forEach((c, i) => {
    const cut = vs.cuts[i];
    const run = live && c.valet && c.valetRun > 0;
    if (cut || run) vsCut(i).valet.tick(dt, run ? Math.max(0, VALET_RUN - c.valetRun - VALET_IN + (phase === "play" ? acc : 0)) : null, run ? c.valet.cans.map((x) => (x.got === null ? 0 : x.got ? 1 : -1)) : null);
    const job = live ? c.job : null;
    if (job) {
      const { job: jc } = vsCut(i);
      if (!jc.busy || jc.seed !== job.seed) {
        jc.start(job.kind, job.seed, world.cargoCopy(i));
        jc.seed = job.seed;
      }
      jc.tick(dt, job);
    } else if (cut?.job.busy) cut.job.stop();
  });
}

// The wheel each crew gets: a phone driver's, eased, and let go if the phone
// goes quiet. A CPU crew's is worked out by the rules.
function vsSteering(dt) {
  return match.crews.map((c, i) => {
    const w = vs.wheel[i];
    const live = performance.now() - w.at < 700;
    vs.steer[i] += ((live ? w.steer : 0) - vs.steer[i]) * (1 - Math.exp(-dt * 30));
    return vs.steer[i];
  });
}

// A VS frame: the countdown, the rules, the HUD, the phones and the picture.
function vsFrame(dt, now) {
  vsHornTick();
  frames.push(now - (frames.at_ ?? now));
  frames.at_ = now;
  if (frames.length > 20000) frames.splice(0, 10000);
  if (phase === "countdown") {
    const was = Math.ceil(countdownLeft);
    countdownLeft -= dt;
    const n = Math.ceil(countdownLeft);
    if (n !== was && n > 0) sfx.tick();
    $("countdown").textContent = n > 0 ? n : "GO";
    if (countdownLeft <= 0) {
      sfx.go();
      phase = "play";
      setTimeout(() => $("countdown").classList.add("hidden"), 500);
    }
  }
  if (phase === "play") {
    const steers = vsSteering(dt);
    acc += dt;
    while (acc >= STEP) {
      vs.before = match.crews.map((c) => ({ x: c.truck.wx, z: c.truck.wz, h: c.truck.h }));
      match.step(STEP, steers);
      acc -= STEP;
    }
  }
  const live = phase === "play" || phase === "paused";
  match.crews.forEach((c, i) => {
    if (live) for (const e of c.events.slice(vs.seen[i])) vsEvent(e, i);
    vs.seen[i] = c.events.length;
  });
  if (live) {
    vsRenderHud();
    sendAcc += dt;
    if (sendAcc >= SEND_EVERY || (sendSoon && sendAcc >= 1 / 90)) {
      sendAcc = 0;
      sendSoon = false;
      vsSendState();
    }
    if (phase === "play" && match.crews[0].timeLeft <= 21.5) jukebox.trigger("finale", { pin: true });
    if (phase === "play" && match.done) vsEnd();
  }
  if (phase !== "paused") {
    world.renderMatch(match, dt, now / 1000, vs.before.map((b) => b && { ...b, a: acc / STEP }));
    vsCuts(dt);
  }
}

// The clock ran out (or the shift was ended): who won, both teams, the VS board.
function vsEnd() {
  phase = "over";
  for (const c of match.crews) c.done = true;
  jukebox.hold(false);
  jukebox.trigger("results", { pin: true });
  sfx.end();
  $("paused").classList.add("hidden");
  $("vsHud").classList.add("hidden");
  for (const cut of vs.cuts) cut && (cut.job.stop(), cut.valet.stop());
  const results = (vs.results = match.results());
  const winners = results.filter((r) => r.place === 1);
  $("vsWinner").textContent = winners.length > 1 ? "Draw" : `${TEAMS[winners[0].team].name} wins`;
  $("vsWinner").style.color = "";
  $("vsWinner").style.setProperty("--win", winners.length > 1 ? "#fff" : TEAMS[winners[0].team].colour);
  // Each team a person played in signs its own score with initials; a team the CPU played alone is not saved.
  for (const r of results) r.human = Object.values(teams[r.team] ?? {}).some(Boolean);
  $("vsFinal").innerHTML = [...results]
    .sort((a, b) => a.team - b.team)
    .map((r) => {
      const seated = teams[r.team] ?? {};
      return `<div class="vs-team ${r.place === 1 ? "won" : ""}" style="--team:${TEAMS[r.team].colour}">
        <h4>${TEAMS[r.team].name}</h4>
        <b class="pixel">${r.score.toLocaleString()}</b>
        <div><span>Driver</span><b>${escapeHtml(seated.driver ?? "CPU")}</b></div>
        <div><span>Technician</span><b>${escapeHtml(seated.arm ?? "CPU")}</b></div>
        ${
          pres || r.human
            ? `<div class="vs-save" id="vsSave${r.team}"><input class="initials" data-team="${r.team}" maxlength="3" placeholder="AAA" aria-label="${TEAMS[r.team].name} initials" autocomplete="off" spellcheck="false" autocapitalize="characters" /><button class="btn start" data-save="${r.team}">Save</button></div>`
            : ""
        }
        <div class="vs-rank" id="vsRank${r.team}">${pres || r.human ? "" : "CPU team: not on the board"}</div>
      </div>`;
    })
    .join("");
  $("vsResults").classList.remove("hidden");
  $("board").classList.remove("hidden");
  vsBoardBeside(true);
  showBoard();
  vsSendState(true);
  setTimeout(() => phase === "over" && $("vsFinal").querySelector("input.initials")?.focus(), 50);
  // The winning team gets the gold trophy, as a Friendly crew does for #1.
  if (winners.length === 1) {
    const w = winners[0];
    jukebox.hold(true);
    playTrophy({ place: 1, score: w.score, sub: `${TEAMS[w.team].name} wins · ${w.score.toLocaleString()}`, label: "Winner" }).then(() => jukebox.hold(false));
  }
}

// On the results, the board stands beside the panel at the same height,
// top to top, and as plain as it.
function vsBoardBeside(on) {
  const board = $("board");
  board.classList.toggle("vs-end", on);
  for (const k of ["top", "height", "transform", "bottom"]) board.style[k] = "";
  if (!on || innerWidth < 1200) return;
  const r = $("vsResults").getBoundingClientRect();
  Object.assign(board.style, { top: `${r.top}px`, height: `${r.height}px`, transform: "none", bottom: "auto" });
}
addEventListener("resize", () => $("board").classList.contains("vs-end") && vsBoardBeside(true));

// Back to the lobby (and, with pick, on to the mode pick).
function vsLobby(pick = false) {
  vsBoardBeside(false);
  if (!match) return;
  match = null;
  document.body.classList.remove("vs-on");
  for (const cut of vs.cuts) cut && (cut.job.stop(), cut.valet.stop());
  $("vsResults").classList.add("hidden");
  $("vsHud").classList.add("hidden");
  backToLobby();
  if (pick) openModePick();
}

$("vsAgainBtn").onclick = () => {
  $("vsAgainBtn").blur();
  match = null;
  startRound();
};
$("vsModesBtn").onclick = () => vsLobby(true);
$("vsPauseBtn").onclick = togglePause;

// One team's VS score on the VS board, under the initials typed on its card. details: its colour, whether it won
// (a draw is a win for both) and the shift's length, since a 90-second score is not a 3-minute one.
async function saveVsScore(team) {
  const r = vs.results?.find((x) => x.team === team);
  if (pres || phase !== "over" || !match || !r?.human || r.saved || r.saving) return;
  const input = $(`vsSave${team}`)?.querySelector("input");
  const name = cleanInitials(input?.value);
  if (name.length < 3) {
    $(`vsRank${team}`).textContent = "Three letters, please";
    return input?.focus();
  }
  r.saving = true;
  $(`vsSave${team}`).classList.add("hidden");
  $(`vsRank${team}`).textContent = "Saving…";
  const results = vs.results;
  const out = await boards.vs.submit({ name, score: Math.max(0, r.score), details: { team: TEAMS[team].name.toLowerCase(), won: r.place === 1, secs: vs.length } });
  r.saving = false;
  if (results !== vs.results || phase !== "over") return; // moved on meanwhile
  if (out.error) {
    $(`vsRank${team}`).textContent = out.error;
    $(`vsSave${team}`).classList.remove("hidden");
    return input?.select();
  }
  r.saved = true;
  $(`vsRank${team}`).textContent = `${name} · ${out.rank ? `#${out.rank} all time` : "saved"}`;
  if (gameMode === "vs") showBoard(out.entries, [out.rank]);
  if (out.rank) room?.send({ t: "board", team, entry: { rank: out.rank } });
  // The other team's box is next.
  const next = results.find((x) => x.human && !x.saved && !x.saving);
  if (next) $(`vsSave${next.team}`)?.querySelector("input")?.focus();
}
$("vsFinal").addEventListener("click", (e) => {
  const b = e.target.closest("[data-save]");
  if (b) saveVsScore(Number(b.dataset.save));
});

let noticeTimer = 0;
function vsNotice(text) {
  const el = $("vsNotice");
  el.textContent = text;
  el.classList.remove("hidden", "show");
  void el.offsetWidth; // restart the animation
  el.classList.add("show");
  sfx.tick();
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => el.classList.add("hidden"), 2400);
}

// ---- frame loop ----

let last = performance.now();
let lastCamStatus = "";
let slow = 0;
let fpsFrames = 0;
let fpsSince = last;
let fpsWork = 0; // milliseconds of this page's own work in those frames
function frame(now) {
  requestAnimationFrame(frame);
  const began = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  // Frames per second, averaged over half a second.
  fpsFrames++;
  if (now - fpsSince >= 500) {
    const fps = Math.round((fpsFrames * 1000) / (now - fpsSince));
    // The second number is how long a frame's work takes here: under 8 ms
    // leaves room for 120 fps, and if the first number still reads 60 the
    // screen (or the browser) is what is holding it there.
    $("fps").textContent = `${fps} fps · ${(fpsWork / fpsFrames).toFixed(1)} ms${["", " · med", " · low"][world.quality]}`;
    fpsWork = 0;
    // A machine that cannot keep up gets a lighter picture, and keeps it.
    // (A window in the background is throttled by the browser; that is not slowness.)
    slow = fps < 48 && phase === "play" && document.hasFocus() ? slow + 1 : 0;
    if (slow >= 3 && world.quality < 2) {
      world.setQuality(world.quality + 1);
      localStorage.setItem("route-crew-quality", world.quality);
      slow = 0;
    }
    $("fps").className = `fps pixel ${fps < 30 ? "bad" : fps < 50 ? "warn" : ""}`;
    fpsFrames = 0;
    fpsSince = now;
  }

  if (match) {
    vsFrame(dt, now);
    fpsWork += performance.now() - began;
    return;
  }

  if (phase === "countdown") {
    const before = Math.ceil(countdownLeft);
    countdownLeft -= dt;
    const n = Math.ceil(countdownLeft);
    if (n !== before && n > 0) sfx.tick();
    $("countdown").textContent = n > 0 ? n : "GO";
    if (countdownLeft <= 0) {
      sfx.go();
      wheel.calibrate();
      phase = "play";
      // Time the opening turns to where the song is right now; each starts a
      // moment before its word so the truck is swinging as it lands.
      const song = jukebox.position();
      sim.cue(song?.track.cues ? song.track.cues.map((c) => c.at - TURN_LEAD - song.at) : null);
      stageCard(sim.stage);
      setTimeout(() => $("countdown").classList.add("hidden"), 500);
    }
  }

  frames.push(now - (frames.at_ ?? now));
  frames.at_ = now;
  if (frames.length > 20000) frames.splice(0, 10000);
  if (playback && phase === "play") {
    // A saved shift: its own steering and crew, step for step.
    acc += dt * playback.speed;
    while (acc >= STEP) {
      note();
      if (!playback.step()) break;
      acc -= STEP;
    }
  } else {
    const steer = phase === "play" ? steering(dt) : autoDrive(sim);
    if (phase === "play" || phase === "lobby") {
      acc += dt;
      while (acc >= STEP) {
        note();
        sim.step(STEP, steer);
        acc -= STEP;
      }
    }
  }
  if (phase === "lobby" && sim.done) sim = new Sim({ seed: Date.now(), services });

  if (phase === "play" || phase === "paused") {
    for (const e of sim.events.slice(seen)) onEvent(e);
    seen = sim.events.length;
    renderHud();
    sendAcc += dt;
    if (sendAcc >= SEND_EVERY || (sendSoon && sendAcc >= 1 / 90)) {
      sendAcc = 0;
      sendSoon = false;
      sendState();
    }
    // The chase music's climax runs out exactly as the shift does.
    if (phase === "play" && sim.timeLeft <= 21.5) jukebox.trigger("finale", { pin: true });
    if (phase === "play" && sim.done) endRound();
  } else {
    seen = sent = sim.events.length;
  }

  $("steerDot").style.left = `${50 + (phase === "play" ? sim.truck.steer : wheel.steer) * 46}%`;
  const camText = {
    off: "Camera off",
    loading: "Loading hand tracking…",
    searching: "Raise both hands",
    tracking: "Turn the wheel to steer",
    error: "Arrow keys",
  }[wheel.status];
  if (camText !== lastCamStatus) {
    lastCamStatus = camText;
    $("camStatus").textContent = camText;
    $("cam").dataset.status = wheel.status;
    renderSlots();
  }
  // The camera view stays open the whole time, so the driver can always see
  // their hands, unless someone is driving from a phone.
  const mode = crew.driver || gameMode === "vs" ? "gone" : "full";
  if ($("cam").dataset.mode !== mode) $("cam").dataset.mode = mode;

  // Behind the lobby card the town is an attract loop: drawn lighter.
  world.setAttract(phase === "lobby");
  if (phase !== "paused" && !(covered && coveredFrames++ > 8)) {
    world.render(sim, dt, now / 1000, before && { ...before, a: acc / STEP });
    // The hallway keeps step with the game, so a grab lands on the can in view;
    // acc, the time not yet stepped, keeps it from moving in 1/60 s jumps.
    const run = (phase === "play" || phase === "paused") && sim.valet && sim.valetRun > 0;
    valetCut.tick(dt, run ? Math.max(0, VALET_RUN - sim.valetRun - VALET_IN + (phase === "play" ? acc : 0)) : null, run ? sim.valet.cans.map((c) => (c.got === null ? 0 : c.got ? 1 : -1)) : null);
    // The attract loop behind the lobby plays no mini-games over the lobby card.
    const job = phase === "play" || phase === "paused" ? sim.job : null;
    jobsHereTick(job);
    if (job) {
      if (!jobCut.busy || jobCut.seed !== job.seed) {
        jobCut.start(job.kind, job.seed, world.cargoCopy());
        jobCut.seed = job.seed;
      }
      jobCut.tick(dt, job);
    } else if (jobCut.busy) jobCut.stop();
  }
  fpsWork += performance.now() - began;
}

openRoom().catch((err) => {
  console.error(err);
  $("joinUrl").textContent = "Could not open a room. Is the server running?";
});
renderMode();
renderServices();
requestAnimationFrame(frame);

// ---- test lab (see tools/README.md) ----

// ?replay=name plays a saved shift back on screen: &from=seconds skips ahead,
// &speed=2 runs it faster.
async function startReplay(name) {
  const trace = await loadTrace(name);
  startRound();
  sim = new Sim({ seed: trace.seed, bots: trace.bots, merged: trace.merged, services: trace.services, must: trace.must, script: trace.script?.turns });
  if (trace.script) sim.cue(trace.script.at);
  const step = stepperFor(trace, sim);
  for (let i = 0; i < Number(params.get("from") ?? 0) * 60; i++) step();
  seen = sent = sim.events.length;
  playback = { step, speed: Number(params.get("speed")) || 1 };
  countdownLeft = 0.01;
}
if (params.has("replay")) startReplay(params.get("replay")).catch((err) => toast(String(err.message), "bad"));
else if (params.has("autostart")) startRound();
// ?cam=name plays a recorded clip to the hand tracking in place of the camera.
if (params.has("cam")) wheel.start({ clip: clipUrl(params.get("cam")) }).catch((err) => console.error(err));

// What test scripts can see: the rules, the picture, the wheel, frame times.
// auto: what the stand-in driver would steer right now, for tools that drive a phone's wheel.
if (labOn) window.routeCrew = { get sim() { return sim; }, get phase() { return phase; }, world, jobCut, wheel, frames, jukebox, auto: () => autoDrive(sim), get mode() { return gameMode; }, get match() { return match; }, saveScore, saveVsScore };

// ?trophy=1|2|3 previews the podium moment on the first click.
if (params.has("trophy")) addEventListener("pointerdown", () => playTrophy({ place: Number(params.get("trophy")) || 1, score: 48210 }), { once: true });

// ---- presenter mode (begin) ----
// /pres walks an audience through a mode a step at a time (src/host/pres.js).
// It plays its own fixed shift through this screen; these are the insides it
// works with.
pres?.attach({
  world, jukebox, valetCut, jobCut,
  get sim() { return sim; },
  set sim(v) { sim = v; },
  get match() { return match; },
  set match(v) { match = v; },
  get phase() { return phase; },
  set phase(v) { phase = v; },
  get room() { return room; },
  get gameMode() { return gameMode; },
  // Events the shift skipped past: not shown, sounded or sent.
  skipEvents() {
    seen = sent = sim.events.length;
    match?.crews.forEach((c, i) => (vs.seen[i] = vs.sent[i] = c.events.length));
  },
  setTeams(next) {
    seatChanges(teams, next);
    teams = next;
    crew = next[0] ?? {};
    renderSlots();
    vsRenderSeats();
  },
  openModePick,
  pickMode,
  selectMode(m) {
    modeSel = MODES.indexOf(m);
    renderModePick();
  },
  closePick() {
    picking = false;
    document.body.classList.remove("picking");
    $("modePick").classList.add("hidden");
  },
  // The lobby card shows the walkthrough's service lines.
  setServices(list) {
    services = list;
    renderServices();
  },
  startRound,
  backToLobby,
  vsLobby,
  honk: vsHonk,
});
// ---- presenter mode (end) ----
