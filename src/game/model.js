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

// Every row has a clear lane. At top speed, adjacent rows allow >0.75s to react.
export function makeRow(distance, random, id) {
  const safe = Math.floor(random() * 3);
  const items = [
    {
      id: `${id}-bag`,
      type: id % 13 === 12 ? "magnet" : "bag",
      lane: safe,
      z: -88,
      done: false,
    },
  ];
  if (distance > 25) {
    const lane = (safe + 1 + Math.floor(random() * 2)) % 3;
    const kinds =
      distance < 100
        ? ["box"]
        : distance < 230
          ? ["box", "cart"]
          : ["box", "cart", "bar"];
    items.push({
      id: `${id}-obstacle`,
      type: kinds[Math.floor(random() * kinds.length)],
      lane,
      z: -88,
      done: false,
    });
    if (distance > 500 && random() > 0.6) {
      items.push({
        id: `${id}-second`,
        type: "box",
        lane: [0, 1, 2].find((l) => l !== safe && l !== lane),
        z: -88,
        done: false,
      });
    }
  }
  return { safe, items };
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
    this.items = [];
    this.nextRow = 0;
    this.row = 0;
    this.time = 0;
    this.speed = 11;
  }
  start(seed) {
    this.reset(seed);
    this.items = Array.from({ length: 6 }, (_, i) => ({
      id: `intro-${i}`,
      type: "bag",
      lane: 1,
      z: -14 - i * 6,
      done: false,
    }));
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
    if (action === "left") this.lane = Math.max(0, this.lane - 1);
    if (action === "right") this.lane = Math.min(2, this.lane + 1);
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
    this.speed = Math.min(23, 11 + this.distance / 160);
    this.distance += this.speed * dt;
    this.x += (LANES[this.lane] - this.x) * (1 - Math.exp(-18 * dt));
    this.slide = Math.max(0, this.slide - dt);
    this.invincible = Math.max(0, this.invincible - dt);
    this.magnet = Math.max(0, this.magnet - dt);
    if (this.jumpBuffer > 0 && this.y === 0) {
      this.vy = 10.4;
      this.slide = 0;
      this.jumpBuffer = 0;
      this.onEvent({ type: "jump" });
    }
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (this.y > 0 || this.vy > 0) {
      this.vy -= 26 * dt;
      this.y = Math.max(0, this.y + this.vy * dt);
      if (this.y === 0) this.vy = 0;
    }
    if (this.distance >= this.nextRow) {
      const row = makeRow(this.distance, this.random, this.row++);
      this.items.push(...row.items);
      this.nextRow = this.distance + 18 + this.random() * 5;
      // A trail of pickups rewards staying on the clear line.
      this.items.push({
        id: `${this.row}-trail`,
        type: "bag",
        lane: row.safe,
        z: -94,
        done: false,
      });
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
          this.onEvent({ type: "magnet", id: item.id, z: item.z, lane: item.lane });
        } else {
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
      if (!pickup && before < PLAYER_Z && item.z >= PLAYER_Z && inLane) {
        const cleared =
          item.type === "box"
            ? this.y > 0.95
            : item.type === "bar"
              ? this.slide > 0 && this.y < 0.2
              : false;
        if (!cleared && this.invincible <= 0) {
          this.lives--;
          this.combo = 0;
          this.invincible = 2;
          this.onEvent({ type: "hit", lane: item.lane });
          if (this.lives === 0) {
            this.state = "over";
            this.onEvent({ type: "over" });
          }
        } else if (cleared) {
          this.score += 10;
          this.onEvent({ type: "dodge" });
        }
        item.done = true;
      }
    }
    this.items = this.items.filter((item) => item.z < 15);
  }
  get totalScore() {
    return Math.floor(this.distance) + this.score;
  }
  get multiplier() {
    return Math.min(5, 1 + Math.floor(this.combo / 8));
  }
}
