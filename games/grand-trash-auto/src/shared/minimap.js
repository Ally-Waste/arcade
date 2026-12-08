// The street grid as a map, drawn the same on the big screen and the
// dispatcher's phone. North is up. It shows the planned route as a line with
// its stops numbered, rush orders, roadworks with the seconds until they
// clear, traffic and the light ahead. Returns a function that finds the
// street nearest a point, for tapping a stop on the phone.

// Every property's streets are the same plain colour: colour is kept for
// what the dispatcher has to act on (closures, the dump, the yard).
const STREET = "#c9d0c0";
const COLORS = { g: STREET, l: STREET, u: STREET, c: "#70757c", t: "#ffc400", y: "#b98cff" };
const LIGHTS = { red: "#ff4a3d", yellow: "#ffd23d", green: "#5fe06a", far: "#9aa0a6" };

// lean: streets drawn as on the bare map (heavier where there is more to
// collect, no pickup counts, a closure is just a cross), but with the stops,
// rush orders and the light kept. The only numbers left are the stops.
// plain: the bare map for planning a route on: streets (heavier where there
// is more to collect), closures, return pickups, the dump and yard, the truck
// and the stops so far. No counts, no rush orders. focus dims every property
// but the one being planned ("g", "l" or "u"). titles names each property
// over its streets: { g, l, u }.
export function drawMap(ctx, W, H, map, at, { pad = 10, labels = false, scale = 1, now = 0, plain = false, lean = false, focus = null, titles = null } = {}) {
  const bare = plain || lean;
  const width = map.cols.at(-1);
  const height = (map.rows - 1) * map.block;
  const k = Math.min((W - pad * 2) / width, (H - pad * 2) / height);
  const ox = (W - width * k) / 2;
  const oy = (H + height * k) / 2;
  const X = (x) => ox + x * k;
  const Y = (y) => oy - y * k;
  const f = scale;
  const ends = (key) => {
    const [c, r] = key.slice(1).split(".").map(Number);
    const a = [map.cols[c], r * map.block];
    return key[0] === "v" ? [a, [a[0], a[1] + map.block]] : [a, [map.cols[c + 1], a[1]]];
  };
  const mid = (key) => {
    const [a, b] = ends(key);
    return [X((a[0] + b[0]) / 2), Y((a[1] + b[1]) / 2)];
  };
  const line = (key) => {
    const [a, b] = ends(key);
    ctx.beginPath();
    ctx.moveTo(X(a[0]), Y(a[1]));
    ctx.lineTo(X(b[0]), Y(b[1]));
    ctx.stroke();
  };
  const text = (s, x, y, size, color) => {
    ctx.font = `800 ${size * f}px Geist, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    ctx.fillText(s, x, y + 0.5);
  };
  const badge = (s, x, y, r, fill, color, size = 10) => {
    ctx.beginPath();
    ctx.arc(x, y, r * f, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    text(s, x, y, size, color);
  };

  ctx.clearRect(0, 0, W, H);
  ctx.lineCap = "round";

  // The planned route goes down first, as a glow under the streets it uses.
  const path = map.path ?? [];
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = (plain ? 13 : 11) * f;
  for (const key of new Set(path.slice(1))) line(key);
  const spans = {};

  const mids = [];
  // The dump and the yard belong to the property whose streets they join.
  const col = (key) => Number(key.slice(1).split(".")[0]);
  const ours = new Set(focus ? map.edges.filter((e) => e[1] === focus).map((e) => col(e[0])) : []);
  for (const [key, kind, left, closed, star, traffic, secs] of map.edges) {
    const area = kind === "g" || kind === "l" || kind === "u";
    ctx.strokeStyle = closed ? "#e5533d" : area && !left ? "#3c4038" : COLORS[kind];
    ctx.globalAlpha = area && left ? 0.55 + Math.min(0.45, left * 0.08) : kind === "c" ? 0.7 : 1;
    ctx.lineWidth = (kind === "c" ? (bare ? 2 : 3) : bare && area ? 3 + Math.min(4, left) * 0.9 : 5) * f;
    if (bare && kind === "c") ctx.globalAlpha = 0.35;
    if (area) {
      const [a, b] = ends(key);
      const sp = (spans[kind] ??= { lo: Infinity, hi: -Infinity });
      sp.lo = Math.min(sp.lo, a[0], b[0]);
      sp.hi = Math.max(sp.hi, a[0], b[0]);
    }
    ctx.setLineDash(closed ? [4 * f, 6 * f] : traffic && !plain ? [10 * f, 5 * f] : []);
    if (bare && area && !closed) ctx.globalAlpha = left ? 1 : 0.45;
    const dim = focus && kind !== focus && kind !== "c" && !((kind === "t" || kind === "y") && ours.has(col(key)));
    if (dim) ctx.globalAlpha *= 0.3;
    line(key);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    const [mx, my] = mid(key);
    mids.push([key, mx, my]);
    if (dim) continue;
    if (bare) {
      if (star) text("★", mx, my, 15, "#ffd54f");
      else if (closed) badge("✕", mx, my, 6.5, "#e5533d", "#fff", 9);
      else if (kind === "t" || kind === "y") badge(kind === "t" ? "T" : "Y", mx, my, 6, COLORS[kind], "#111", 8);
    } else if (star) text("★", mx, my, 15, "#ffd54f");
    else if (kind === "t" || kind === "y") badge(kind === "t" ? "T" : "Y", mx, my, 7.5, COLORS[kind], "#111");
    else if (closed) badge("✕", mx, my, 7.5, "#e5533d", "#fff", 10);
    else if (labels && area && left) badge(String(left), mx, my, 7.5, traffic ? "#ffb74a" : "#e9f5da", "#111");
  }
  // Each property's name over its streets.
  if (titles) for (const [kind, sp] of Object.entries(spans)) if (titles[kind]) text(titles[kind], X((sp.lo + sp.hi) / 2), Y(height) - 13 * f, 8.5, "#9aa192");

  // A rush order: a gold ring that beats, with the seconds left beside it.
  if (map.rush && !plain) {
    const [mx, my] = mid(map.rush[0]);
    const beat = 1 + 0.18 * Math.sin(now * 6);
    ctx.strokeStyle = "#ffd54f";
    ctx.lineWidth = 3 * f;
    ctx.beginPath();
    ctx.arc(mx, my, 12 * f * beat, 0, Math.PI * 2);
    ctx.stroke();
    // The seconds left are on the dispatcher's alert, not here: the only numbers on the map are the stops.
    text("2×", mx, my - 19 * f, 10, "#ffd54f");
  }

  // Every stop, numbered 1 to the last in the order the truck will make
  // them, sitting on its street. The same on every map, planning or not; a
  // street is only ever on the route once, so no number repeats.
  (map.stops ?? []).forEach((key, i) => {
    const [mx, my] = mid(key);
    badge(String(i + 1), mx, my, 9, "#fff", "#111", 11);
  });

  if (map.light && !plain) {
    const [c, r, state] = map.light;
    badge("", X(map.cols[c]), Y(r * map.block), 5.5, "#111", "#111");
    badge("", X(map.cols[c]), Y(r * map.block), 4, LIGHTS[state] ?? LIGHTS.far, "#111");
  }

  if (at) {
    // The truck: an arrowhead pointing the way it is going.
    ctx.save();
    ctx.translate(X(at.x), Y(at.y));
    ctx.rotate((at.dir * Math.PI) / 2);
    ctx.scale(f, f);
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#111";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(7, 7);
    ctx.lineTo(0, 3);
    ctx.lineTo(-7, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  const hit = (px, py) => {
    let best = null;
    let d = Math.max(30, map.block * k * 0.5) ** 2;
    for (const [key, mx, my] of mids) {
      const dd = (mx - px) ** 2 + (my - py) ** 2;
      if (dd < d) [best, d] = [key, dd];
    }
    return best;
  };
  return hit;
}
