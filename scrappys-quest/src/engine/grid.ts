import { TILE, type Zone } from './types';

export const cellOf = (v: number) => Math.floor(v / TILE);
export const centerOf = (c: number) => c * TILE + TILE / 2;

export function cellOpen(zone: Zone, cx: number, cy: number): boolean {
  if (cx < 0 || cy < 0 || cx >= zone.width || cy >= zone.height) return false;
  return zone.grid[cy * zone.width + cx] === 0;
}

export function pointOpen(zone: Zone, x: number, y: number): boolean {
  return cellOpen(zone, cellOf(x), cellOf(y));
}

// A circle of this radius at (x, y) touches no blocked cell.
export function circleOpen(zone: Zone, x: number, y: number, radius: number): boolean {
  const r = radius * 0.7;
  return pointOpen(zone, x - r, y - r) && pointOpen(zone, x + r, y - r) && pointOpen(zone, x - r, y + r) && pointOpen(zone, x + r, y + r) && pointOpen(zone, x, y);
}

// Walks the cells between two points (a supercover-ish sample every quarter tile).
export function lineOpen(zone: Zone, ax: number, ay: number, bx: number, by: number, radius = 0): boolean {
  const dist = Math.hypot(bx - ax, by - ay);
  const steps = Math.max(1, Math.ceil(dist / (TILE / 4)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = ax + (bx - ax) * t;
    const y = ay + (by - ay) * t;
    if (radius > 0 ? !circleOpen(zone, x, y, radius) : !pointOpen(zone, x, y)) return false;
  }
  return true;
}

// The open cell nearest to a point, searching outward in rings.
export function nearestOpen(zone: Zone, x: number, y: number, maxRing = 12): { x: number; y: number } | null {
  const cx = cellOf(x);
  const cy = cellOf(y);
  if (cellOpen(zone, cx, cy)) return { x, y };
  for (let ring = 1; ring <= maxRing; ring++) {
    let best: { x: number; y: number; d: number } | null = null;
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring || !cellOpen(zone, cx + dx, cy + dy)) continue;
        const px = centerOf(cx + dx);
        const py = centerOf(cy + dy);
        const d = Math.hypot(px - x, py - y);
        if (!best || d < best.d) best = { x: px, y: py, d };
      }
    }
    if (best) return { x: best.x, y: best.y };
  }
  return null;
}

// Binary min-heap keyed by f-score, for A*.
class Heap {
  private items: number[] = [];
  constructor(private score: Float32Array) {}
  get size() {
    return this.items.length;
  }
  push(i: number) {
    const a = this.items;
    a.push(i);
    let n = a.length - 1;
    while (n > 0) {
      const p = (n - 1) >> 1;
      if ((this.score[a[p] as number] as number) <= (this.score[i] as number)) break;
      a[n] = a[p] as number;
      n = p;
    }
    a[n] = i;
  }
  pop(): number {
    const a = this.items;
    const top = a[0] as number;
    const last = a.pop() as number;
    if (a.length > 0) {
      let n = 0;
      const s = this.score[last] as number;
      for (;;) {
        const l = 2 * n + 1;
        const r = l + 1;
        let m = n;
        let ms = s;
        if (l < a.length && (this.score[a[l] as number] as number) < ms) {
          m = l;
          ms = this.score[a[l] as number] as number;
        }
        if (r < a.length && (this.score[a[r] as number] as number) < ms) m = r;
        if (m === n) break;
        a[n] = a[m] as number;
        n = m;
      }
      a[n] = last;
    }
    return top;
  }
}

const NEIGHBORS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
] as const;

// A* over open cells (diagonals only when both sides are open), then smoothed by
// skipping waypoints that are in straight-line reach. Returns world points, excluding the start.
export function findPath(zone: Zone, fromX: number, fromY: number, toX: number, toY: number, maxNodes = 6000, radius = 20): { x: number; y: number }[] {
  const goal = nearestOpen(zone, toX, toY);
  if (!goal) return [];
  if (lineOpen(zone, fromX, fromY, goal.x, goal.y, radius)) return [goal];
  const w = zone.width;
  const start = cellOf(fromY) * w + cellOf(fromX);
  const end = cellOf(goal.y) * w + cellOf(goal.x);
  const n = w * zone.height;
  const g = new Float32Array(n).fill(Infinity);
  const f = new Float32Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const ex = end % w;
  const ey = Math.floor(end / w);
  const h = (i: number) => {
    const dx = Math.abs((i % w) - ex);
    const dy = Math.abs(Math.floor(i / w) - ey);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };
  g[start] = 0;
  f[start] = h(start);
  const open = new Heap(f);
  open.push(start);
  let expanded = 0;
  let best = start;
  while (open.size > 0) {
    const cur = open.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === end) {
      best = end;
      break;
    }
    if (h(cur) < h(best)) best = cur;
    if (++expanded > maxNodes) break;
    const cx = cur % w;
    const cy = Math.floor(cur / w);
    for (const [dx, dy, cost] of NEIGHBORS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!cellOpen(zone, nx, ny)) continue;
      if (dx !== 0 && dy !== 0 && (!cellOpen(zone, cx + dx, cy) || !cellOpen(zone, cx, cy + dy))) continue;
      const ni = ny * w + nx;
      if (closed[ni]) continue;
      const tentative = (g[cur] as number) + cost;
      if (tentative < (g[ni] as number)) {
        g[ni] = tentative;
        f[ni] = tentative + h(ni);
        came[ni] = cur;
        open.push(ni);
      }
    }
  }
  // Walk back from the goal (or the closest cell reached).
  const cells: number[] = [];
  for (let c = best; c !== -1 && c !== start; c = came[c] as number) cells.push(c);
  cells.reverse();
  const points = cells.map((c) => ({ x: centerOf(c % w), y: centerOf(Math.floor(c / w)) }));
  if (best === end && points.length > 0) points[points.length - 1] = goal;
  // String-pull: drop points we can see past.
  const out: { x: number; y: number }[] = [];
  let ax = fromX;
  let ay = fromY;
  let i = 0;
  while (i < points.length) {
    let j = points.length - 1;
    while (j > i && !lineOpen(zone, ax, ay, (points[j] as { x: number }).x, (points[j] as { y: number }).y, radius)) j--;
    const p = points[j] as { x: number; y: number };
    out.push(p);
    ax = p.x;
    ay = p.y;
    i = j + 1;
  }
  return out;
}

// Cells reachable from a point (flood fill), as a mask.
export function reachable(zone: Zone, x: number, y: number): Uint8Array {
  const w = zone.width;
  const mask = new Uint8Array(w * zone.height);
  const sx = cellOf(x);
  const sy = cellOf(y);
  if (!cellOpen(zone, sx, sy)) return mask;
  const stack = [sy * w + sx];
  mask[sy * w + sx] = 1;
  while (stack.length) {
    const c = stack.pop() as number;
    const cx = c % w;
    const cy = Math.floor(c / w);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = cx + dx;
      const ny = cy + dy;
      const ni = ny * w + nx;
      if (cellOpen(zone, nx, ny) && !mask[ni]) {
        mask[ni] = 1;
        stack.push(ni);
      }
    }
  }
  return mask;
}
