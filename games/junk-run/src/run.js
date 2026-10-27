// One shift, per the approved concept (docs/concept.md on the concept branch): a countdown, then a 60 s clock.
// One assigned stop at a time. Stop with the truck fully inside the ring and the crew loads in a second; partly
// inside, they walk and it takes three. Beating par (the straight line at 30 mph) buys the most time back. When
// the next item will not fit in the 8-unit box, the stop is the transfer station, which empties it.
// Phases: "countdown" -> "driving" -> "over". stepRun returns the events of that step.

export const RULES = {
  countdown: 3,
  clock: 60,
  capacity: 8, // box units
  ring: 7.5, // m radius of a stop's ring
  stopSpeed: 1.5, // m/s: slower than this counts as stopped
  loadFull: 1, // s to load with the truck fully inside the ring
  loadPartial: 3, // s with part of it inside
  parSpeed: 13.41, // m/s, 30 mph
  ranks: [
    { name: "Fast", within: 1, bonus: 8 },
    { name: "OK", within: 1.5, bonus: 4 },
    { name: "Slow", within: Infinity, bonus: 1 },
  ],
  dumpBonus: 2, // s per unit emptied
  truckHalf: [1.2, 3.6], // m half width and half length of the truck's footprint
};

export const ITEMS = [
  { name: "pile", units: 1, lb: 40 },
  { name: "couch", units: 3, lb: 150 },
  { name: "mattress", units: 2, lb: 60 },
  { name: "fridge", units: 3, lb: 250 },
];

export function createRun(stops, start, rules = RULES) {
  const pickups = stops.filter((s) => s.kind === "pickup").map((s, k) => ({ ...s, item: ITEMS[k % ITEMS.length] }));
  const run = {
    rules,
    pickups,
    dropoff: stops.find((s) => s.kind === "dropoff"),
    phase: "countdown",
    countdown: rules.countdown,
    clock: rules.clock,
    next: 0, // index into pickups
    load: 0, // units in the box
    stops: 0, // pickups loaded this shift
    hauled: 0, // lb loaded this shift
    progress: 0, // 0..1 while stopped in the ring
    inRing: "out", // "out" | "partly" | "fully"
    target: null,
    par: 0,
    elapsed: 0,
  };
  assign(run, pickups[0], start);
  return run;
}

function assign(run, target, from) {
  run.target = target;
  run.par = Math.hypot(target.x - from.x, target.z - from.z) / run.rules.parSpeed;
  run.elapsed = 0;
}

export const distanceToTarget = (run, x, z) => Math.hypot(run.target.x - x, run.target.z - z);

// How much of the truck's footprint sits inside the ring.
export function ringCover(run, truck) {
  const [hw, hl] = run.rules.truckHalf;
  const fx = Math.sin(truck.heading);
  const fz = Math.cos(truck.heading);
  let inside = 0;
  for (const [l, w] of [[hl, hw], [hl, -hw], [-hl, hw], [-hl, -hw], [0, 0]]) {
    const x = truck.x + fx * l - fz * w;
    const z = truck.z + fz * l + fx * w;
    if (distanceToTarget(run, x, z) < run.rules.ring) inside++;
  }
  return inside === 5 ? "fully" : inside > 0 ? "partly" : "out";
}

export function stepRun(run, truck, dt) {
  const events = [];
  const r = run.rules;
  if (run.phase === "countdown") {
    run.countdown -= dt;
    if (run.countdown <= 0) {
      run.phase = "driving";
      events.push({ type: "go" });
    }
    return events;
  }
  if (run.phase !== "driving") return events;

  run.clock -= dt;
  run.elapsed += dt;
  if (run.clock <= 0) {
    run.clock = 0;
    run.phase = "over";
    events.push({ type: "over" });
    return events;
  }
  run.inRing = ringCover(run, truck);
  const stopped = Math.hypot(truck.vx, truck.vz) < r.stopSpeed;
  const rate = run.inRing === "fully" ? 1 / r.loadFull : run.inRing === "partly" ? 1 / r.loadPartial : 0;
  run.progress = stopped && rate ? Math.min(1, run.progress + rate * dt) : 0;
  if (run.progress < 1) return events;

  run.progress = 0;
  const here = run.target;
  if (here.kind === "dropoff") {
    const bonus = run.load * r.dumpBonus;
    run.clock += bonus;
    events.push({ type: "dumped", units: run.load, bonus });
    run.load = 0;
  } else {
    const rank = r.ranks.find((k) => run.elapsed <= run.par * k.within);
    run.clock += rank.bonus;
    run.load += here.item.units;
    run.stops++;
    run.hauled += here.item.lb;
    run.next = (run.next + 1) % run.pickups.length;
    events.push({ type: "loaded", item: here.item, rank: rank.name, bonus: rank.bonus });
  }
  const upcoming = run.pickups[run.next];
  assign(run, run.load + upcoming.item.units > r.capacity ? run.dropoff : upcoming, here);
  return events;
}
