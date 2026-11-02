import { circleOpen, findPath, lineOpen, pointOpen } from './grid';
import type { Actor, World } from './types';

// Moves an actor up to `dist` toward a point, sliding along walls. Returns true when it got there.
export function stepToward(world: World, a: Actor, tx: number, ty: number, dist: number): boolean {
  const dx = tx - a.x;
  const dy = ty - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return true;
  if (Math.abs(dx) > 2) a.facing = dx > 0 ? 1 : -1;
  const step = Math.min(dist, len);
  const nx = a.x + (dx / len) * step;
  const ny = a.y + (dy / len) * step;
  const zone = world.zone;
  if (circleOpen(zone, nx, ny, a.radius)) {
    a.x = nx;
    a.y = ny;
  } else if (circleOpen(zone, nx, a.y, a.radius)) {
    a.x = nx;
  } else if (circleOpen(zone, a.x, ny, a.radius)) {
    a.y = ny;
  } else if (pointOpen(zone, nx, ny)) {
    // Squeeze past a corner rather than getting wedged on it.
    a.x = nx;
    a.y = ny;
  } else {
    return false;
  }
  return step >= len - 0.5;
}

// Follows the actor's path; returns true when the path is used up.
export function followPath(world: World, a: Actor, speed: number, dt: number): boolean {
  let budget = speed * dt;
  while (budget > 0 && a.path.length > 0) {
    const p = a.path[0] as { x: number; y: number };
    const before = Math.hypot(p.x - a.x, p.y - a.y);
    const arrived = stepToward(world, a, p.x, p.y, budget);
    budget -= Math.min(budget, before);
    if (arrived) a.path.shift();
    else break;
  }
  return a.path.length === 0;
}

export function pathTo(world: World, a: Actor, x: number, y: number) {
  // Searching the whole map: a cap would strand long walks across a big zone.
  a.path = findPath(world.zone, a.x, a.y, x, y, world.zone.width * world.zone.height, a.radius);
}

// Walks directly when the way is clear, otherwise along a path recomputed every so often.
export function chase(world: World, a: Actor, tx: number, ty: number, speed: number, dt: number, repath: { t: number }) {
  if (lineOpen(world.zone, a.x, a.y, tx, ty, a.radius)) {
    a.path = [];
    stepToward(world, a, tx, ty, speed * dt);
    return;
  }
  repath.t -= dt;
  if (repath.t <= 0 || a.path.length === 0) {
    pathTo(world, a, tx, ty);
    repath.t = 0.45;
  }
  followPath(world, a, speed, dt);
}

export const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
