// The road test's examiner: finds unsafe driving as it happens, one pure step at a time, and says nothing until the
// end. Driving is the player's to enjoy however wild; every infraction is kept (run.js penalize) for the damage
// report on the result card, which tallies the lot and stamps every run NOT ALLY APPROVED, the joke being that no
// one driving like that ever would be. The time is the time: only it ranks on the leaderboard.
//
// What counts, and how it is seen:
//   collision   the truck drives into a vehicle at 1.5 m/s or more (traffic.js reports each contact)
//   redLight    the truck's nose crosses a signalled approach's stop line after its light has been red a moment
//   speeding    over the limit's grace for a while; again every few seconds it goes on
//   tailgating  closer than the headway behind a vehicle going the same way, for a while
//   cutOff      a driver going the truck's way has to brake hard because it pulled in ahead, and honks
//   wrongWay    against a one-way street, or left of the centreline of a two-way one, away from junctions
//   sidewalk    the truck's middle on a block's sidewalk (not the station's driveway)
//   building    the truck hits a building or a wall at 2.5 m/s or more
//   airborne    the wheels leave the road for a quarter of a second (a crest taken too fast)
//   skid        a slide: the nose well off the line of travel at speed, for a moment
// Anything that can go on (speeding, wrong way, the sidewalk, a skid, tailgating) counts again every `repeat` s.

import { signalAt } from "./traffic.js";

const MPH = 0.44704; // m/s

// label: the damage report's line; points: off the run's safety score of 100 (kept with each leaderboard entry);
// major: the worst.
export const INFRACTIONS = {
  collision: { label: "CARS HIT", points: 20, major: true },
  redLight: { label: "RED LIGHTS RUN", points: 15, major: true },
  wrongWay: { label: "WRONG WAY", points: 10 },
  sidewalk: { label: "SIDEWALK TRIPS", points: 10 },
  building: { label: "BUILDINGS HIT", points: 10 },
  airborne: { label: "TIMES AIRBORNE", points: 5 },
  speeding: { label: "SPEEDING", points: 5 },
  tailgating: { label: "TAILGATING", points: 5 },
  cutOff: { label: "DRIVERS CUT OFF", points: 5 },
  skid: { label: "SKIDS", points: 5 },
};

export const SAFETY = {
  limit: 30 * MPH, // the posted limit
  grace: 35 * MPH, // speeding starts above this
  speedHold: 1, // s over the grace before it counts
  repeat: 4, // s between counts of an infraction that goes on
  redGrace: 0.3, // s a light has been red before crossing its line counts
  overLine: 1.5, // m past the stop line the nose may stop without running it
  headway: 1.2, // s of gap behind a vehicle ahead
  closeSpeed: 5, // m/s: slower than this, following close is just traffic
  closeHold: 1,
  collision: 1.5, // m/s into a vehicle; slower is a nudge in a jam
  building: 2.5, // m/s into a wall
  wrongHold: 1,
  wrongSide: 0.6, // m left of a two-way street's centreline
  junction: 9, // m from either end of an edge where turning cuts corners and the side is not judged
  sidewalkHold: 0.3,
  air: 0.25, // s
  skidAngle: 0.3, // rad
  skidSpeed: 6, // m/s
  skidHold: 0.4,
  cutOffNear: 30, // m: a honk this close to a moving truck is for the truck
  truckHalf: 3.7, // m, nose to middle
};

export const slipAngle = (t) => {
  const fx = Math.sin(t.heading), fz = Math.cos(t.heading);
  return Math.atan2(Math.abs(t.vz * fx - t.vx * fz), Math.abs(t.vx * fx + t.vz * fz));
};

// links: the district's road links (for which are one-way); index: road-index.js; sidewalkAt(x, z): true on a
// block's sidewalk; exempt(x, z): true where the sidewalk rule does not apply (the station's driveway).
export function createSafety({ links, index, sidewalkAt = () => false, exempt = () => false, rules = SAFETY }) {
  const sense = {
    speed: 0, wrong: 0, walk: 0, close: 0, skid: 0, // s each condition has held
    next: {}, // the earliest time each infraction may count again
    flying: false, counted: false, // the jump in progress, and whether it has counted
    edge: null, s: 0, // where the truck was along its edge last step, for crossing stop lines
  };
  let time = 0;

  // Counts `kind` now unless it counted within `repeat` (or `cool`) seconds.
  function count(found, kind, cool = rules.repeat) {
    if (time < (sense.next[kind] ?? 0)) return;
    sense.next[kind] = time + cool;
    found.push(kind);
  }
  // A condition that must hold `hold` seconds before it counts, then counts every `repeat` while it goes on.
  function held(found, key, kind, on, dt, hold) {
    sense[key] = on ? sense[key] + dt : 0;
    if (sense[key] >= hold) count(found, kind);
  }

  return {
    sense,
    // One step. truck: after its own step (truck.js); wallBump: m/s it hit a wall this step (before traffic adds
    // vehicle contacts to truck.bump); hits: traffic.step's contacts; traffic: { vehicles, time, honks }.
    // Returns the infraction kinds found this step.
    step(truck, dt, { wallBump = 0, hits = [], traffic = null } = {}) {
      time += dt;
      const found = [];
      const r = rules;
      const speed = Math.hypot(truck.vx, truck.vz);
      const fx = Math.sin(truck.heading), fz = Math.cos(truck.heading);

      // Contacts.
      if (hits.some((h) => h.speed >= r.collision)) count(found, "collision", 2);
      if (wallBump >= r.building) count(found, "building", 1.5);

      // Speed, air and slides.
      held(found, "speed", "speeding", speed > r.grace, dt, r.speedHold);
      if (!truck.grounded) {
        if (!sense.counted && truck.airTime >= r.air) {
          sense.counted = true;
          found.push("airborne");
        }
      } else sense.counted = false;
      held(found, "skid", "skid", truck.grounded && speed > r.skidSpeed && slipAngle(truck) > r.skidAngle, dt, r.skidHold);

      // Where the truck is on the streets: the edge it drives along, for stop lines and the side of the road.
      const on = index.along(truck.x, truck.z, truck.heading, 0.6);
      if (on && traffic && on.e === sense.edge && on.e.signal) {
        // Judged at the nose, a little past the line: entering the junction on amber is legal even if the light turns
        // red under the truck, and stopping a nose over the line is not running it.
        const line = on.e.len - on.e.setback - r.truckHalf + r.overLine;
        if (sense.s < line && on.s >= line && signalAt(on.e, traffic.time - r.redGrace) === "red" && signalAt(on.e, traffic.time) === "red") count(found, "redLight", 3);
      }
      sense.edge = on?.e ?? null;
      sense.s = on?.s ?? 0;

      let wrong = false;
      if (speed > 2 && truck.grounded) {
        const here = index.at(truck.x, truck.z, 0);
        if (here.length) {
          const cos = Math.cos(1.0);
          const with_ = here.filter((h) => h.ux * fx + h.uz * fz > cos);
          const against = here.filter((h) => h.ux * fx + h.uz * fz < -cos);
          const inJunction = (h) => h.s < r.junction || h.s > h.e.len - Math.max(r.junction, h.e.setback);
          if (!with_.length && against.length) {
            // Only a street that really is one-way: a two-way street that lost one direction's lanes in the data
            // (where its lanes would run through a building) is not.
            wrong = against.some((h) => links[h.e.link].oneway !== 0 && !inJunction(h));
          } else if (with_.length) {
            const h = with_[0];
            wrong = links[h.e.link].oneway === 0 && !h.e.alley && !inJunction(h) && h.lateral < -r.wrongSide;
          }
        }
      }
      held(found, "wrong", "wrongWay", wrong, dt, r.wrongHold);

      held(found, "walk", "sidewalk", speed > 0.5 && sidewalkAt(truck.x, truck.z) && !exempt(truck.x, truck.z), dt, r.sidewalkHold);

      // Other traffic: following too close, and drivers who had to brake hard for the truck.
      if (traffic) {
        let close = false;
        if (speed > r.closeSpeed) {
          for (const v of traffic.vehicles) {
            if (!v.live) continue;
            const dx = v.x + (v.offX ?? 0) - truck.x, dz = v.z + (v.offZ ?? 0) - truck.z;
            const along = dx * fx + dz * fz;
            if (along <= 0 || along > 60) continue;
            if (Math.abs(dz * fx - dx * fz) > 1.8) continue;
            if (Math.cos(v.heading - truck.heading) < 0.85) continue;
            if (along - r.truckHalf - v.half < speed * r.headway) close = true;
          }
        }
        held(found, "close", "tailgating", close, dt, r.closeHold);
        // A cut-off is a driver going the truck's way who had to brake hard because the truck pulled in ahead of
        // them. A car turning across the truck's path that brakes for it was the one to give way.
        const collided = found.includes("collision") || time < (sense.next.collision ?? 0);
        const cutOff = (h) => {
          if (Math.hypot(h.x - truck.x, h.z - truck.z) > r.cutOffNear || Math.cos(h.heading - truck.heading) < 0.7) return false;
          // Pulling in: the truck angled across the driver's lane. Braking hard straight ahead of them is not this.
          if (Math.abs(Math.sin(h.heading - truck.heading)) < 0.2) return false;
          return (truck.x - h.x) * Math.sin(h.heading) + (truck.z - h.z) * Math.cos(h.heading) > 0;
        };
        if (!collided && speed > 2 && traffic.honks.some(cutOff)) count(found, "cutOff", 4);
      }
      return found;
    },
  };
}
