import { ServiceObjectives } from "./service-objectives.js";
import { SequenceDirector, speedAt } from "./sequences.js";

export const LANES = [-2.25, 0, 2.25];
export const PLAYER_Z = 2;
export const STEP = 1 / 120;

export function seededRandom(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class RunnerModel {
  constructor(onEvent = () => {}) {
    this.onEvent = onEvent;
    this.state = "ready";
    this.reset();
  }
  reset(seed = Date.now()) {
    this.random = seededRandom(seed);
    this.distance = 0;
    this.score = 0;
    this.bags = 0;
    this.lives = 3;
    this.combo = 0;
    this.lane = 1;
    this.x = 0;
    this.y = 0;
    this.vy = 0;
    this.slide = 0;
    this.invincible = 0;
    this.magnet = 0;
    this.jumpBuffer = 0;
    this.laneChangedAt = -1;
    this.previousLane = 1;
    this.items = [];
    this.spawning = true;
    this.servicesEnabled = true;
    this.services = new ServiceObjectives();
    this.director = new SequenceDirector(this.random, (phrase) =>
      this.services.register(phrase.service),
    );
    this.sequence = null;
    this.time = 0;
    this.speed = 11;
  }
  start(seed) {
    this.reset(seed);
    this.items = Array.from({ length: 6 }, (_, i) => ({
      id: `intro-${i}`,
      serviceId: "intro",
      type: "bag",
      lane: 1,
      z: -14 - i * 6,
      done: false,
    }));
    this.services.register({
      id: "intro",
      start: 0,
      end: 46,
      bagIds: this.items.map((item) => item.id),
    });
    this.state = "running";
    this.onEvent({ type: "start" });
  }
  command(action) {
    if (action === "pause") {
      if (this.state === "running" || this.state === "paused") {
        this.state = this.state === "running" ? "paused" : "running";
        this.onEvent({ type: this.state });
      }
      return;
    }
    if (this.state !== "running") return;
    if (action === "left" || action === "right") {
      const next = Math.max(0, Math.min(2, this.lane + (action === "left" ? -1 : 1)));
      if (next !== this.lane) {
        this.previousLane = this.lane;
        this.lane = next;
        this.laneChangedAt = this.time;
      }
    }
    if (action === "jump") {
      this.jumpBuffer = 0.16;
    }
    if (action === "slide" && this.y < 0.08) {
      this.slide = 0.85;
      this.onEvent({ type: "slide" });
    }
  }
  update(dt) {
    if (this.state !== "running") return;
    this.time += dt;
    this.speed = speedAt(this.distance);
    this.distance += this.speed * dt;
    this.x += (LANES[this.lane] - this.x) * (1 - Math.exp(-22 * dt));
    this.slide = Math.max(0, this.slide - dt);
    this.invincible = Math.max(0, this.invincible - dt);
    this.magnet = Math.max(0, this.magnet - dt);
    if (this.jumpBuffer > 0 && this.y === 0) {
      this.vy = 9.3;
      this.slide = 0;
      this.jumpBuffer = 0;
      this.onEvent({ type: "jump" });
    }
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (this.y > 0 || this.vy > 0) {
      // Rises at 30, falls at 42: a 1.44 m apex and 0.57 s in the air.
      this.vy -= (this.vy > 0 ? 30 : 42) * dt;
      this.y = Math.max(0, this.y + this.vy * dt);
      if (this.y === 0) this.vy = 0;
    }
    if (this.spawning) {
      for (const event of this.director.takeThrough(this.distance)) {
        this.items.push({
          id: event.id,
          type: event.type,
          lane: event.lane,
          serviceId: event.serviceId,
          routeDistance: event.distance,
          // New items are advanced below along with existing items.
          z: PLAYER_Z + this.distance - event.distance - this.speed * dt,
          done: false,
        });
      }
      this.sequence = this.director.current(this.distance);
    }
    for (const item of this.items) {
      const before = item.z;
      item.z += this.speed * dt;
      if (item.done) continue;
      const inLane = Math.abs(this.x - LANES[item.lane]) < 0.83;
      const pickup = item.type === "bag" || item.type === "magnet";
      const reach = this.magnet > 0 && item.type === "bag";
      if (
        pickup &&
        (inLane || reach) &&
        item.z > PLAYER_Z - (reach ? 7 : 1.1) &&
        item.z < PLAYER_Z + 1
      ) {
        item.done = true;
        if (item.type === "magnet") {
          this.magnet = 9;
          this.onEvent({
            type: "magnet",
            id: item.id,
            z: item.z,
            lane: item.lane,
          });
        } else {
          if (this.servicesEnabled)
            this.services.collect(item.serviceId, item.id);
          this.bags++;
          this.combo++;
          const points = 25 * Math.min(5, 1 + Math.floor(this.combo / 8));
          this.score += points;
          this.onEvent({
            type: "pickup",
            id: item.id,
            z: item.z,
            magnetic: !!reach,
            points,
            lane: item.lane,
            combo: this.combo,
          });
        }
      }
      if (
        this.servicesEnabled &&
        item.type === "bag" &&
        !item.serviceResolved &&
        !item.done &&
        item.z >= PLAYER_Z + 1
      ) {
        this.services.miss(item.serviceId, item.id);
        item.serviceResolved = true;
      }
      if (!pickup && before < PLAYER_Z && item.z >= PLAYER_Z && inLane) {
        const cleared =
          item.type === "box"
            ? this.y > 0.95
            : item.type === "bar"
              ? this.slide > 0 && this.y < 0.2
              : false;
        if (!cleared && this.servicesEnabled) {
          // Attribute the contact to its exact crossing distance, including a
          // collision on either side of a community boundary in this step.
          this.services.collide(
            item.routeDistance ?? this.distance - (item.z - PLAYER_Z),
          );
        }
        if (!cleared && this.invincible <= 0) {
          this.lives--;
          this.combo = 0;
          this.invincible = 2;
          this.onEvent({ type: "hit", lane: item.lane });
          if (this.lives === 0) {
            this.state = "over";
          }
        } else if (cleared) {
          this.score += 10;
          this.onEvent({ type: "dodge" });
          // A tight clearance is worth telling the player about.
          const close =
            item.type === "box"
              ? this.y < 1.2
              : item.type === "bar"
                ? this.slide < 0.25
                : false;
          if (close && this.invincible <= 0) this.nearMiss(item.lane);
        }
        item.done = true;
      } else if (
        !pickup &&
        !inLane &&
        before < PLAYER_Z &&
        item.z >= PLAYER_Z &&
        item.lane === this.previousLane &&
        this.time - this.laneChangedAt < 0.3 &&
        this.invincible <= 0
      ) {
        // The obstacle passed through the lane the player just left.
        this.nearMiss(item.lane);
      }
    }
    this.items = this.items.filter((item) => item.z < 15);
    if (this.servicesEnabled) {
      const awards = this.services.update(this.distance, this.time);
      if (awards.length) {
        const points = awards.reduce((total, award) => total + award.points, 0);
        this.score += points;
        this.onEvent({ type: "service", awards, points });
      }
    }
    if (this.state === "over") this.onEvent({ type: "over" });
  }
  nearMiss(lane) {
    this.score += 25;
    this.onEvent({ type: "near", lane, points: 25 });
  }
  get totalScore() {
    return Math.floor(this.distance) + this.score;
  }
  get multiplier() {
    return Math.min(5, 1 + Math.floor(this.combo / 8));
  }
}
