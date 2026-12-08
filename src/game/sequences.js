// Authored encounter phrases. Lane 1 is the centre; mirroring gives each
// phrase a second orientation without destroying its intentional rhythm.
export const SEQUENCES = [
  {
    id: "weave",
    name: "Find your line",
    minDistance: 0,
    lanes: [1, 0, 1, 2, 1],
    actions: ["run", "run", "run", "run", "run"],
  },
  {
    id: "jumps",
    name: "Hop to it",
    minDistance: 120,
    lanes: [1, 1, 1, 1],
    actions: ["run", "jump", "run", "jump"],
  },
  {
    id: "slides",
    name: "Keep it low",
    minDistance: 200,
    lanes: [1, 1, 1, 1],
    actions: ["run", "slide", "run", "slide"],
  },
  {
    id: "sweep",
    name: "Sweep the walk",
    minDistance: 300,
    lanes: [1, 0, 1, 2, 1],
    actions: ["run", "jump", "run", "jump", "run"],
  },
  {
    id: "rise-duck",
    name: "Highs & lows",
    minDistance: 400,
    lanes: [1, 1, 1, 1, 1],
    actions: ["run", "jump", "run", "slide", "run"],
  },
  {
    id: "switchback",
    name: "Around the block",
    minDistance: 300,
    lanes: [1, 0, 0, 1, 2, 1],
    actions: ["run", "run", "slide", "run", "run", "run"],
  },
  {
    id: "flow",
    name: "In the flow",
    minDistance: 600,
    lanes: [1, 0, 1, 2, 1],
    actions: ["jump", "run", "slide", "run", "jump"],
  },
];

// 12 to 25 m/s over 520 m, about half a minute of play.
export const speedAt = (distance) => Math.min(25, 12 + Math.max(0, distance) / 40);
// A beat forces its action (box or bar across every lane) once the learning
// phrases are done: every other action beat at first, two of three later.
export const forcedBeat = (start, index, beat) =>
  start >= 220 && (start < 700 ? (index + beat) % 2 === 1 : (index + beat) % 3 !== 0);

export function composeSequence(template, start, index, mirrored = false) {
  // Teach each control once, then bring on the mixed patterns. Budget against
  // speed beyond the phrase, so acceleration never steals the reaction window.
  const learning = index < 3;
  const futureSpeed = speedAt(start + 250);
  // Response time per beat tightens from 1.08 s at 300 m to 0.88 s by 1,100 m;
  // recovery between phrases from 2.1 s to 1.5 s by 1,500 m.
  const response = learning
    ? 1.12
    : Math.max(0.88, 1.08 - Math.max(0, start - 300) / 4000);
  const breather = learning
    ? 1.8
    : Math.max(1.5, 2.1 - Math.max(0, start - 300) / 2000);
  const spacing = Math.max(18, Math.ceil(futureSpeed * response));
  // 42 m also separates the last recovery pickup from the next bag trail.
  const recovery = Math.max(42, Math.ceil(futureSpeed * breather));
  const events = [],
    beats = [];
  const laneAt = (lane) => (mirrored ? 2 - lane : lane);
  const add = (type, lane, distance) =>
    events.push({
      id: `phrase-${index}-${events.length}`,
      type,
      lane,
      distance,
    });
  const lanes = learning ? template.lanes.slice(0, 3) : template.lanes;
  lanes.forEach((originalLane, i) => {
    const lane = laneAt(originalLane),
      action = template.actions[i];
    const distance = start + i * spacing;
    const others = [0, 1, 2].filter((l) => l !== lane);
    let escape = lane;
    if (action === "run") {
      // On a lane change, close the line just left behind. Holding a lane
      // instead creates an easily readable alternating obstacle wall.
      const previous = laneAt(template.lanes[Math.max(0, i - 1)]);
      const blocked = previous !== lane ? previous : others[i % 2];
      add(start < 160 || i % 2 === 0 ? "box" : "cart", blocked, distance);
      if (start >= 200 && i > 0)
        add(
          "cart",
          others.find((l) => l !== blocked),
          distance,
        );
    } else if (!learning && forcedBeat(start, index, i)) {
      // No open lane: the player has to jump or slide.
      for (const l of [0, 1, 2]) add(action === "jump" ? "box" : "bar", l, distance);
    } else {
      add(action === "jump" ? "box" : "bar", lane, distance);
      escape = lane === 1 ? laneAt(0) : 1;
      if (start >= 200)
        add(
          "cart",
          others.find((l) => l !== escape),
          distance,
        );
    }
    // Approach bags announce the chosen line; the reward sits beyond the
    // obstacle, never hidden inside its geometry.
    for (const offset of [-12, -6, 6]) add("bag", lane, distance + offset);
    beats.push({
      distance,
      lane,
      action,
      escape,
      forced: action !== "run" && !learning && forcedBeat(start, index, i),
    });
  });
  const last = beats.at(-1).distance;
  const serviceId = `stretch-${index}`;
  const bagIds = events
    .filter((event) => event.type === "bag")
    .map((event) => {
      event.serviceId = serviceId;
      return event.id;
    });
  const magnet = index % 3 === 2;
  for (const offset of [12, 20, 28])
    add(magnet && offset === 12 ? "magnet" : "bag", 1, last + offset);
  if (magnet) {
    for (const offset of [20, 28])
      for (const lane of [0, 2]) add("bag", lane, last + offset);
  }
  events.sort((a, b) => a.distance - b.distance);
  return {
    id: `${template.id}-${index}`,
    template: template.id,
    name: template.name,
    start,
    end: last,
    nextStart: last + recovery,
    mirrored,
    spacing,
    beats,
    events,
    service: { id: serviceId, start: start - 12, end: last + 6, bagIds },
  };
}

export class SequenceDirector {
  constructor(random, onPhrase = () => {}) {
    this.onPhrase = onPhrase;
    this.random = random;
    this.nextStart = 64;
    this.index = 0;
    this.pending = [];
    this.phrases = [];
    this.deck = [];
    this.lastTemplate = null;
    this.seen = new Set();
  }
  next() {
    // A reproducible learning order: steer, jump, then slide. After that,
    // newly unlocked phrases are introduced before the shuffled rotation.
    let template;
    if (this.index < 3) template = SEQUENCES[this.index];
    else {
      const eligible = SEQUENCES.filter((p) => p.minDistance <= this.nextStart);
      template = eligible.find((p) => !this.seen.has(p.id));
      if (!template) {
        if (!this.deck.length) {
          this.deck = eligible.map((p) => p.id);
          for (let i = this.deck.length - 1; i > 0; i--) {
            const j = Math.floor(this.random() * (i + 1));
            [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
          }
        }
        // Avoid an immediate repeat across bag boundaries or unlocks.
        let choice = this.deck.findIndex((id) => id !== this.lastTemplate);
        if (choice < 0) choice = 0;
        const id = this.deck.splice(choice, 1)[0];
        template = SEQUENCES.find((p) => p.id === id);
      }
    }
    const phrase = composeSequence(
      template,
      this.nextStart,
      this.index++,
      this.random() < 0.5,
    );
    this.seen.add(template.id);
    this.lastTemplate = template.id;
    this.nextStart = phrase.nextStart;
    this.onPhrase(phrase);
    return phrase;
  }
  takeThrough(distance, ahead = 90) {
    const horizon = distance + ahead;
    while (this.nextStart - 18 <= horizon) {
      const phrase = this.next();
      this.pending.push(...phrase.events);
      this.phrases.push(phrase);
    }
    let count = 0;
    while (
      count < this.pending.length &&
      this.pending[count].distance <= horizon
    )
      count++;
    const items = this.pending.splice(0, count);
    this.phrases = this.phrases.filter((p) => p.nextStart > distance);
    return items;
  }
  current(distance) {
    const phrase = this.phrases.find(
      (p) => distance >= p.start - 18 && distance < p.nextStart,
    );
    return phrase
      ? {
          id: phrase.id,
          name: phrase.name,
          phase: distance > phrase.end + 3 ? "breather" : "pattern",
        }
      : null;
  }
}
