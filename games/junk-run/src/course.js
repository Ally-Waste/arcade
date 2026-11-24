// The road test's course: where the truck waits at the start, the five bulk stops in order and the transfer station
// (docs/concept.md). The streets are open, with traffic, signals and cable cars, so the route between stops is the
// driver's to choose; the guide (guide.js) shows the shortest legal one. Every run drives the same stops, so times
// compare on the leaderboard.
//
// Places are blocks of real streets (dispatch.js resolvePlace): [street, from cross street, toward cross street,
// metres along, curb side seen driving that way]. Each stop and the station sit on the curb a driver reaches
// legally, on the right for the way traffic runs there. The route from the top of Nob Hill down through the
// Financial District, across Market and down 2nd St into SoMa is about 1.4 km by the shortest legal way.
// A pure function of the district, so node tests read the same course the browser drives.

import { pileLook, pileOf, resolvePlace, stationSite } from "./dispatch.js";

export const COURSE = {
  // Parked at the curb near the top of Nob Hill, facing down California St.
  start: ["CALIFORNIA ST", "STOCKTON ST", "GRANT AVE", 12, "right"],
  // [name, place, headline pieces]. pileLook tops each up to a full pile.
  stops: [
    ["California St", ["CALIFORNIA ST", "GRANT AVE", "KEARNY ST", 60, "right"], ["couch", "mattress", "boxspring", "tv"]],
    ["Montgomery & Pine", ["MONTGOMERY ST", "CALIFORNIA ST", "PINE ST", 60, "right"], ["fridge", "dresser", "mattress", "boxspring"]],
    ["Montgomery & Post", ["MONTGOMERY ST", "SUTTER ST", "POST ST", 50, "right"], ["washer", "dryer", "armchair"]],
    ["2nd & Mission", ["02ND ST", "MARKET ST", "MISSION ST", 70, "right"], ["desk", "bookshelf", "recliner", "tv"]],
    ["2nd & Howard", ["02ND ST", "MISSION ST", "HOWARD ST", 90, "right"], ["couch", "dresser", "mattress", "boxspring"]],
  ],
  // On Howard St westbound, on level ground, a right turn off 2nd St and a right turn in.
  station: ["Transfer station", ["HOWARD ST", "02ND ST", "03RD ST", 100, "right"]],
};

export function createCourse(district, spec = COURSE) {
  const jobs = spec.stops.map(([name, place, items], i) => ({ name, pile: pileOf(pileLook(items, i + 1)), ...resolvePlace(district, place) }));
  const stationPlace = resolvePlace(district, spec.station[1]);
  const station = stationSite(stationPlace);
  const transfer = { name: spec.station[0], ...stationPlace, x: station.target.x, z: station.target.z, station };
  const start = resolvePlace(district, spec.start);
  return { spec, jobs, transfer, start: { x: start.x, z: start.z, heading: start.heading } };
}
