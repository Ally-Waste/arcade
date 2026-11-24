// The opening, from the first paint to the title. While the game loads, a plan of downtown draws itself out from
// the truck's spot and the road test's route traces along it as the loading bar, lighting each stop as it passes.
// Once everything is in and the city has rendered, the plan dives toward the truck and dissolves into the city seen
// from straight above at the same framing, and the camera swoops down to the title shot (main.js flies it from
// view()). Any key or a click skips ahead once the city is ready. No three.js here: this runs before it arrives.
import { ROUTE, START, STOPS, STREETS } from "./intro-map.js";

const SVG = "http://www.w3.org/2000/svg";
// Seconds. reveal: the streets spreading out from the truck; draw: the least time the route takes to trace, so a
// cached load still shows it; settle: the station's light coming on once the route is traced, after which nothing
// moves (the city's first draw stalls the page, unseen); hold: the finished plan before the dive; dive: zooming to the truck; fade: the plan
// dissolving into the city (from, to: s into the dive); flight: the swoop down; ui: when in the flight the title's
// keys come up (0..1).
const T = { reveal: 1.2, draw: 1.6, settle: 0.45, hold: 0.15, dive: 1.5, fade: [1.0, 1.7], flight: 2.7, ui: 0.72, quick: 0.45 };
// Half the height of the view, in metres, where the dive ends: the city from above at that framing is where the
// camera starts.
export const DIVE_HALF = 150;
// Street fills by width class, darkest for the narrowest.
const SHADES = ["#323232", "#373737", "#3c3c3c", "#434343"];
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t) => 1 - (1 - t) ** 3;
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const lerp = (a, b, t) => a + (b - a) * t;

export function createIntro(root, { onTitle }) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const el = document.createElement("div");
  el.className = "intro";
  el.innerHTML = `<svg class="plan" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <radialGradient id="intro-fade"><stop offset="0.8" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient>
        <mask id="intro-reveal" maskUnits="userSpaceOnUse" x="-5000" y="-5000" width="10000" height="10000">
          <circle data-reveal cx="${START.x}" cy="${START.z}" r="0" fill="url(#intro-fade)"/>
        </mask>
      </defs>
      <g data-streets mask="url(#intro-reveal)">${STREETS.map(([w, d], i) => `<path d="${d}" stroke="${SHADES[i]}" stroke-width="${w}"/>`).join("")}</g>
      <circle class="ping" data-ping cx="${START.x}" cy="${START.z}" r="0"/>
      <g data-route class="route">
        <path class="glow" d="${ROUTE}"/>
        <path class="line" d="${ROUTE}"/>
      </g>
      <g data-stops>${STOPS.map(
        ([x, z], i) =>
          `<g class="stop${i === STOPS.length - 1 ? " station" : ""}" transform="translate(${x} ${z})"><g><circle r="13"/>${
            i === STOPS.length - 1 ? `<rect x="-5" y="-5" width="10" height="10"/>` : `<text dy="0.36em">${i + 1}</text>`
          }</g></g>`,
      ).join("")}</g>
      <g class="head" data-head transform="translate(${START.x} ${START.z})"><circle class="pulse" r="9"/><circle r="7"/></g>
    </svg>`;
  root.prepend(el);
  const svg = el.firstElementChild;
  const q = (name) => svg.querySelector(`[data-${name}]`);
  const reveal = q("reveal");
  const ping = q("ping");
  const routeG = q("route");
  const [glow, line] = routeG.children;
  const head = q("head");
  const stops = [...q("stops").children];
  const total = line.getTotalLength();
  for (const p of [glow, line]) p.style.strokeDasharray = `${total} ${total}`;

  // Where the plan is looked at: centre (x, z) and half the view's height, all in metres.
  let W = innerWidth, H = innerHeight;
  let overview = null;
  const routeBox = line.getBBox();
  const frame = () => {
    W = innerWidth;
    H = innerHeight;
    // The route fills the right of the screen, clear of the title on the left; on a tall screen, the lower part.
    const wide = W / H > 1.1;
    const [l, r, t, b] = wide ? [0.42, 0.93, 0.12, 0.88] : [0.08, 0.92, 0.42, 0.92];
    const s = Math.max(routeBox.width / ((r - l) * W), routeBox.height / ((b - t) * H));
    overview = {
      x: routeBox.x + routeBox.width / 2 - ((l + r) / 2 - 0.5) * W * s,
      z: routeBox.y + routeBox.height / 2 - ((t + b) / 2 - 0.5) * H * s,
      h: (H * s) / 2,
    };
  };
  frame();
  addEventListener("resize", frame);
  const look = (v) => {
    const a = W / H;
    svg.setAttribute("viewBox", `${v.x - v.h * a} ${v.z - v.h} ${2 * v.h * a} ${2 * v.h}`);
  };
  // The dive: the truck's spot slides from where the overview shows it to the middle of the screen while the view
  // closes in on it, so it holds still under the zoom.
  const dived = (e) => {
    const h = Math.exp(lerp(Math.log(overview.h), Math.log(DIVE_HALF), e));
    const k0 = (2 * overview.h) / H;
    const px = lerp((START.x - overview.x) / k0, 0, e);
    const pz = lerp((START.z - overview.z) / k0, 0, e);
    const k = (2 * h) / H;
    return { x: START.x - px * k, z: START.z - pz * k, h };
  };

  const born = performance.now() / 1000;
  let target = 0; // the loading's fraction
  let shown = 0; // how far the route is traced
  let ready = false; // the city has rendered and can be shown
  let begun = null; // when the dive started (s)
  // ?nointro (scripted drives and measurements) goes straight to the title once the city is in.
  let skipping = new URLSearchParams(location.search).has("nointro");
  let titled = false;
  let lit = 0;
  let tracedAt = null;
  let settled;
  const traced = new Promise((r) => (settled = r));
  let last = born;

  const toTitle = () => {
    if (titled) return;
    titled = true;
    onTitle();
  };
  let gone = false;
  // The plan is gone; the loop runs on only to bring the title up on time.
  const finish = () => {
    gone = true;
    if (!el.isConnected) return;
    el.remove();
    removeEventListener("resize", frame);
  };
  // Straight to the title: the plan fades out over the city at the title shot.
  const quick = (now) => {
    begun = now - T.dive - T.flight;
    el.classList.add("quick");
    el.style.transition = `opacity ${T.quick}s ease`;
    el.style.opacity = "0";
    toTitle();
    setTimeout(finish, T.quick * 1000);
    gone = true;
  };

  function tick() {
    const now = performance.now() / 1000;
    if (gone) {
      if (begun !== null && now - begun > T.dive + T.flight * T.ui) return toTitle();
      return requestAnimationFrame(tick);
    }
    const dt = Math.min(0.1, now - last);
    last = now;
    const age = now - born;
    // The streets spread out from the truck, with a ring running ahead of them.
    const r = reduced ? 1 : easeOut(clamp01(age / T.reveal));
    if (r < 1 || reveal.getAttribute("r") !== "4000") {
      reveal.setAttribute("r", String(r * 4000));
      ping.setAttribute("r", String(r * 3200));
      ping.style.opacity = String((1 - r) * 0.8);
    }
    // The route traces toward the loading's fraction, never faster than T.draw for the whole of it.
    if (skipping) shown = target;
    else if (age > (reduced ? 0 : T.reveal * 0.3)) shown = Math.min(target, shown + dt / T.draw, shown + (target - shown) * (1 - Math.exp(-6 * dt)) + 0.002);
    const at = line.getPointAtLength(total * shown);
    for (const p of [glow, line]) p.style.strokeDashoffset = String(total * (1 - shown));
    head.setAttribute("transform", `translate(${at.x.toFixed(2)} ${at.y.toFixed(2)})`);
    while (lit < stops.length && shown >= STOPS[lit][2] - 0.002) stops[lit++].classList.add("lit");
    if (onProgress) onProgress(shown);
    if (shown >= 1 && tracedAt === null) {
      tracedAt = now;
      head.classList.add("done");
    }
    if (tracedAt !== null && now - tracedAt >= (skipping ? 0 : T.settle)) settled();

    if (begun === null && ready && tracedAt !== null && now - tracedAt >= T.settle) {
      if (skipping || reduced) quick(now);
      else begun = now + T.hold;
    }
    if (begun !== null && !el.classList.contains("quick")) {
      const t = now - begun;
      if (t > 0) {
        look(dived(ease(clamp01(t / T.dive))));
        el.style.opacity = String(1 - clamp01((t - T.fade[0]) / (T.fade[1] - T.fade[0])));
        routeG.style.opacity = head.style.opacity = q("stops").style.opacity = String(1 - clamp01((t - 0.55) / 0.5));
      }
      if (t > T.dive + T.flight * T.ui) toTitle();
      if (t >= T.fade[1]) finish();
    } else look(overview);
    requestAnimationFrame(tick);
  }
  let onProgress = null;
  requestAnimationFrame(tick);
  el.addEventListener("pointerdown", () => intro.skip());

  const intro = {
    // The loading's fraction, 0..1.
    progress(f) {
      target = Math.max(target, f);
    },
    // Called with the traced fraction every frame while the route draws.
    onTraced(fn) {
      onProgress = fn;
    },
    // Resolves once the plan is finished and still: the moment to stall the page with the city's first draw.
    traced: () => traced,
    // The city has rendered once and may be shown.
    ready() {
      ready = true;
    },
    // True until the title is up: keys skip rather than act.
    playing: () => !titled,
    // True while the plan hides the city entirely, so it need not be drawn.
    covered: () => begun === null || performance.now() / 1000 - begun < T.fade[0],
    skip() {
      if (titled) return;
      skipping = true;
      if (begun !== null) quick(performance.now() / 1000);
    },
    // How the camera is placed this frame: { overhead: { x, z, h } } during the dive, { flight: 0..1 } during the
    // swoop, null once the title shot has it.
    view(nowMs) {
      if (begun === null) return { overhead: dived(0) };
      const t = nowMs / 1000 - begun;
      if (t < T.dive) return { overhead: dived(ease(clamp01(t / T.dive))) };
      if (t < T.dive + T.flight) return { flight: ease((t - T.dive) / T.flight) };
      return null;
    },
  };
  return intro;
}
