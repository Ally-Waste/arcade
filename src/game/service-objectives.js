import { COMMUNITY_DISTANCE } from "./route.js";

export const SERVICE_BONUS = { sweep: 250, safety: 500 };

// The model owns this tracker. It uses simulation time, so pause and restart
// freeze/reset both progress and the short success display consistently.
export class ServiceObjectives {
  constructor() {
    this.stretches = new Map();
    this.dirtyCommunities = new Set();
    this.communityIndex = 0;
    this.cleanSweeps = 0;
    this.safeCommunities = 0;
    this.bonus = 0;
    this.sweepResult = null;
    this.safetyResult = null;
  }
  register({ id, start, end, bagIds }) {
    if (this.stretches.has(id)) return;
    this.stretches.set(id, {
      id,
      start,
      end,
      expected: new Set(bagIds),
      collected: new Set(),
      missed: new Set(),
      settled: false,
    });
  }
  collect(id, bagId) {
    const s = this.stretches.get(id);
    if (s && !s.settled && s.expected.has(bagId) && !s.missed.has(bagId))
      s.collected.add(bagId);
  }
  miss(id, bagId) {
    const s = this.stretches.get(id);
    if (s && !s.settled && s.expected.has(bagId) && !s.collected.has(bagId))
      s.missed.add(bagId);
  }
  collide(distance) {
    this.dirtyCommunities.add(
      Math.floor(Math.max(0, distance) / COMMUNITY_DISTANCE),
    );
  }
  update(distance, time) {
    const awards = [];
    for (const s of this.stretches.values()) {
      const complete =
        s.expected.size > 0 && s.collected.size === s.expected.size;
      if (!s.settled && (complete || distance >= s.end + 1)) {
        s.settled = true;
        if (complete && !s.missed.size) {
          this.cleanSweeps++;
          this.sweepResult = { total: s.expected.size, until: time + 2.8 };
          awards.push({
            kind: "sweep",
            title: "Clean Sweep",
            points: SERVICE_BONUS.sweep,
          });
        }
      }
      if (s.settled && distance >= s.end + 1) this.stretches.delete(s.id);
    }
    const reached = Math.floor(distance / COMMUNITY_DISTANCE);
    while (this.communityIndex < reached) {
      const index = this.communityIndex++;
      if (!this.dirtyCommunities.has(index)) {
        this.safeCommunities++;
        this.safetyResult = { until: time + 2.8 };
        awards.push({
          kind: "safety",
          title: "Safe Service",
          points: SERVICE_BONUS.safety,
          communityIndex: index,
        });
      }
      this.dirtyCommunities.delete(index);
    }
    this.bonus += awards.reduce((total, a) => total + a.points, 0);
    return awards;
  }
  view(distance, time) {
    const pending = [...this.stretches.values()]
      .filter((s) => !s.settled)
      .sort((a, b) => a.start - b.start);
    const active = pending.find(
      (s) => distance >= s.start - 14 && distance < s.end + 1,
    );
    const next = pending.find((s) => s.start > distance);
    let sweep = {
      state: "waiting",
      count: 0,
      total: next?.expected.size ?? 0,
      remaining: next ? Math.ceil(next.start - distance) : null,
    };
    if (active)
      sweep = {
        state: active.missed.size ? "missed" : "active",
        count: active.collected.size,
        total: active.expected.size,
        remaining: Math.max(0, Math.ceil(active.end - distance)),
      };
    if (this.sweepResult?.until > time)
      sweep = {
        state: "complete",
        count: this.sweepResult.total,
        total: this.sweepResult.total,
      };
    const community = Math.floor(distance / COMMUNITY_DISTANCE);
    return {
      sweep,
      safety: {
        state:
          this.safetyResult?.until > time
            ? "complete"
            : this.dirtyCommunities.has(community)
              ? "missed"
              : "active",
        remaining: Math.ceil(
          COMMUNITY_DISTANCE - (distance % COMMUNITY_DISTANCE),
        ),
        progress: (distance % COMMUNITY_DISTANCE) / COMMUNITY_DISTANCE,
      },
    };
  }
}
