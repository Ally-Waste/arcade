// Draws the closed course from the district data as an SVG: the blocks and buildings, every street, the route from
// the start gantry to the station, the shortcut, the barriers and barricades, and the five stops in order.
//
//   node games/junk-run/tools/course-map.mjs [--out games/junk-run/docs/course-map.svg] [--scale 0.55]
//        [--bounds x0,z0,x1,z1] [--detail]
//
// --detail draws every barrier line and street name, for checking the corridor up close.

import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createCourse } from "../src/course.js";
import { decodeDistrict } from "../src/district-format.js";
import { sampleHeight } from "../src/ground.js";

const args = process.argv.slice(2);
const flag = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const out = flag("out", new URL("../docs/course-map.svg", import.meta.url).pathname);
const S = Number(flag("scale", 0.55));
const detail = args.includes("--detail");

const district = decodeDistrict(gunzipSync(readFileSync(new URL("../src/data/district.bin.gz", import.meta.url))));
const course = createCourse(district);
const line = Array.from(course.line);

let [x0, z0, x1, z1] = flag("bounds", "")
  .split(",")
  .filter(Boolean)
  .map(Number);
if (x0 === undefined) {
  const xs = line.filter((_, k) => k % 2 === 0), zs = line.filter((_, k) => k % 2 === 1);
  [x0, z0, x1, z1] = [Math.min(...xs) - 110, Math.min(...zs) - 70, Math.max(...xs) + 110, Math.max(...zs) + 70];
}
const W = Math.round((x1 - x0) * S), H = Math.round((z1 - z0) * S);
const P = (x, z) => `${((x - x0) * S).toFixed(1)},${((z - z0) * S).toFixed(1)}`;
const poly = (pts) => {
  let s = "";
  for (let k = 0; k < pts.length; k += 2) s += P(pts[k], pts[k + 1]) + " ";
  return s.trim();
};
const visible = (pts) => {
  for (let k = 0; k < pts.length; k += 2) if (pts[k] > x0 - 50 && pts[k] < x1 + 50 && pts[k + 1] > z0 - 50 && pts[k + 1] < z1 + 50) return true;
  return false;
};

const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Helvetica, Arial, sans-serif">`, `<rect width="100%" height="100%" fill="#f4f2ec"/>`];
for (const r of district.blocks) if (visible(r)) parts.push(`<polygon points="${poly(r)}" fill="#e3dfd5"/>`);
for (const b of district.buildings) if (visible(b.ring)) parts.push(`<polygon points="${poly(b.ring)}" fill="#cfc8ba"/>`);
for (const l of district.roads.links) if (visible(l.pts)) parts.push(`<polyline points="${poly(l.pts)}" fill="none" stroke="#fff" stroke-width="${(l.width * S * 0.8).toFixed(1)}" stroke-linecap="round"/>`);

// The course: the route in Ally Green, the shortcut dashed, then the barriers.
for (const i of course.links) {
  const l = district.roads.links[i];
  if (!course.shortcutLinks.has(i)) continue;
  parts.push(`<polyline points="${poly(l.pts)}" fill="none" stroke="#7eb141" stroke-width="${Math.max(2.5, 5 * S * 1.4).toFixed(1)}" stroke-dasharray="${(9 * S * 2).toFixed(0)} ${(6 * S * 2).toFixed(0)}" stroke-linecap="round"/>`);
}
parts.push(`<polyline points="${poly(line)}" fill="none" stroke="#4f8226" stroke-width="${Math.max(4, 9 * S * 1.4).toFixed(1)}" stroke-linejoin="round" stroke-linecap="round" stroke-opacity="0.9"/>`);
for (const b of course.barriers) {
  if (b.kind === "kerb" || (b.kind === "curb" && !detail)) continue;
  parts.push(`<polyline points="${poly(b.pts)}" fill="none" stroke="${b.kind === "barricade" ? "#d9452b" : "#2b2f2c"}" stroke-width="${b.kind === "barricade" ? Math.max(2, 2.5 * S * 2).toFixed(1) : 2}" stroke-linecap="round"/>`);
}

// Grades along the route, where the climb and the descent are.
const steep = [];
for (let k = 2; k < line.length; k += 2) {
  const a = sampleHeight(district.terrain, line[k - 2], line[k - 1]), b = sampleHeight(district.terrain, line[k], line[k + 1]);
  const run = Math.hypot(line[k] - line[k - 2], line[k + 1] - line[k - 1]);
  if (run > 1 && Math.abs(b - a) / run > 0.1) steep.push(line[k - 2], line[k - 1], line[k], line[k + 1]);
}
for (let k = 0; k < steep.length; k += 4) parts.push(`<line x1="${P(steep[k], steep[k + 1]).split(",")[0]}" y1="${P(steep[k], steep[k + 1]).split(",")[1]}" x2="${P(steep[k + 2], steep[k + 3]).split(",")[0]}" y2="${P(steep[k + 2], steep[k + 3]).split(",")[1]}" stroke="#d6e21e" stroke-width="${Math.max(2, 3 * S * 1.4).toFixed(1)}" stroke-linecap="round"/>`);

const label = (x, z, text, { size = 12, fill = "#2b2f2c", anchor = "middle", weight = 700, dx = 0, dy = 0 } = {}) =>
  parts.push(`<text x="${((x - x0) * S + dx).toFixed(1)}" y="${((z - z0) * S + dy).toFixed(1)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" paint-order="stroke" stroke="#f4f2ec" stroke-width="3">${text}</text>`);
const disc = (x, z, r, fill, text, textFill = "#fff") => {
  const [cx, cy] = P(x, z).split(",");
  parts.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="#fff" stroke-width="2"/>`);
  if (text) parts.push(`<text x="${cx}" y="${(Number(cy) + r * 0.42).toFixed(1)}" font-size="${(r * 1.15).toFixed(0)}" font-weight="700" fill="${textFill}" text-anchor="middle">${text}</text>`);
};

// Street names along the route, once each.
const seen = new Set();
for (const i of course.links) {
  const l = district.roads.links[i];
  const name = district.names[l.name];
  if (seen.has(name) || (!detail && course.shortcutLinks.has(i))) continue;
  seen.add(name);
  const m = Math.floor(l.pts.length / 4) * 2;
  const pretty = name.replace(/^0(\d)/, "$1").replace(/ ST$/, " St").replace(/(\w)(\w*)/g, (_, a, b) => a + b.toLowerCase()).replace(/(\d)(St|Nd|Rd|Th)/, (_, d, s) => d + s.toLowerCase());
  label(l.pts[m], l.pts[m + 1], pretty, { size: 11, weight: 600, dy: -8 });
}
label(-480, -170, "Nob Hill", { size: 13, fill: "#6b6f6b", weight: 400 });
label(-140, 760, "SoMa", { size: 13, fill: "#6b6f6b", weight: 400 });

const [st, ...rest] = course.gates;
disc(st.x, st.z, 11, "#2b2f2c", "S");
course.gates.filter((g) => g.kind === "checkpoint").forEach((g, i) => disc(course.jobs[i].x, course.jobs[i].z, 10, "#4f8226", String(g.n)));
disc(course.transfer.x, course.transfer.z, 11, "#2b2f2c", "F");
const shortcutMid = district.roads.links[[...course.shortcutLinks][0]];
label(shortcutMid.pts[0] + 30, shortcutMid.pts[1] - 4, "shortcut", { size: 11, fill: "#4f8226", anchor: "start", weight: 600 });
void rest;

// A 200 m scale bar and north.
const sx = 16, sy = H - 18;
parts.push(`<line x1="${sx}" y1="${sy}" x2="${sx + 200 * S}" y2="${sy}" stroke="#2b2f2c" stroke-width="2"/><text x="${sx}" y="${sy - 6}" font-size="10" fill="#2b2f2c">200 m</text>`);
parts.push(`<text x="${W - 18}" y="22" font-size="12" font-weight="700" text-anchor="middle" fill="#2b2f2c">N</text><line x1="${W - 18}" y1="28" x2="${W - 18}" y2="48" stroke="#2b2f2c" stroke-width="2"/>`);
parts.push(`<text x="${W - 12}" y="${H - 10}" font-size="9" text-anchor="end" fill="#6b6f6b">${Math.round(course.length)} m · © OpenStreetMap contributors, DataSF, USGS</text>`);
parts.push("</svg>");
writeFileSync(out, parts.join("\n"));
console.log(JSON.stringify({ out, width: W, height: H, length: Math.round(course.length), barricades: course.barriers.filter((b) => b.kind === "barricade").length }));
