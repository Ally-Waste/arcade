import { PLAYER_Z } from "./model.js";

// Plays the route the way a competent player reads it: look at the nearest
// obstacle row, take the open line if there is one, otherwise jump a box or
// slide under a bar at the moment the arc clears it. Between rows, drift toward
// bags. Drives the booth attract loop, the measurement run, and the route
// fairness test, so it must survive on reading alone, with no lookahead the
// player lacks.

const PICKUPS = new Set(["bag", "magnet"]);
// A jump launched this far ahead of a box crosses it near the apex. A slide
// launched this far ahead of a bar is still held when the bar passes.
const JUMP_LEAD = 0.34;
const SLIDE_LEAD = 0.5;
// Lane changes converge in about 0.2 s; later than this they land late.
const STEER_LEAD = 0.22;

export function autopilotAction(model) {
  if (model.state !== "running") return null;
  const ahead = model.items.filter(
    (item) => !item.done && item.z < PLAYER_Z && item.z > PLAYER_Z - 45,
  );
  const obstacles = ahead.filter((item) => !PICKUPS.has(item.type));
  const lane = model.lane;
  if (!obstacles.length) return steerToPickup(ahead, lane, null);
  const nearest = Math.max(...obstacles.map((item) => item.z));
  const row = obstacles.filter((item) => nearest - item.z < 1.5);
  const blocked = new Set(row.map((item) => item.lane));
  const seconds = (PLAYER_Z - nearest) / model.speed;
  if (!blocked.has(lane))
    return seconds > 1 ? steerToPickup(ahead, lane, blocked) : null;
  const open = [0, 1, 2]
    .filter((l) => !blocked.has(l))
    .sort((a, b) => Math.abs(a - lane) - Math.abs(b - lane));
  if (open.length && seconds > STEER_LEAD) return open[0] < lane ? "left" : "right";
  const here = row.find((item) => item.lane === lane);
  if (here.type === "box" && seconds <= JUMP_LEAD && model.y === 0) return "jump";
  if (here.type === "bar" && seconds <= SLIDE_LEAD && model.slide <= 0 && model.y < 0.08)
    return "slide";
  return null;
}

function steerToPickup(ahead, lane, blocked) {
  const pickups = ahead.filter(
    (item) =>
      PICKUPS.has(item.type) &&
      item.z < PLAYER_Z - 3 &&
      (!blocked || !blocked.has(item.lane)),
  );
  if (!pickups.length) return null;
  const target = pickups.reduce((best, item) => (item.z > best.z ? item : best));
  if (target.lane === lane) return null;
  return target.lane < lane ? "left" : "right";
}
