import { readFileSync } from "node:fs";
import { BodyDetector } from "../src/game/body-input.js";

const [file, ...pairs] = process.argv.slice(2);
const session = JSON.parse(readFileSync(file, "utf8"));
const overrides = Object.fromEntries(
  pairs.map((pair) => {
    const [key, value] = pair.split("=");
    return [key, value === "true" ? true : value === "false" ? false : Number(value)];
  }),
);
const detector = new BodyDetector({ ...session.config, ...overrides });
const LOGGED_POINTS = [11, 12, 23, 24, 15, 16];
const calibrations = session.calibrations ?? [];
const replayed = [];
for (const frame of session.frames) {
  while (calibrations.length && calibrations[0] <= frame.t) {
    calibrations.shift();
    detector.calibrate();
  }
  let landmarks = null;
  if (frame.torso) {
    landmarks = [];
    LOGGED_POINTS.forEach((index, i) => {
      const [x, y, visibility] = frame.torso.slice(i * 3, i * 3 + 3);
      if (x !== undefined) landmarks[index] = { x, y, visibility };
    });
  }
  replayed.push(...detector.update({ t: frame.t, landmarks }));
}
const line = (e) => `${(e.t / 1000).toFixed(2).padStart(8)} ${e.type.padEnd(5)} lag ${e.lag.toFixed(0)}`;
console.log(`overrides ${JSON.stringify(overrides)}`);
console.log(`session  ${session.events.length} events, ${session.falseMarks.length} marked false`);
console.log(`replayed ${replayed.length} events`);
const counts = (events) =>
  Object.entries(Object.groupBy(events, (e) => e.type)).map(([k, v]) => `${k} ${v.length}`).join(", ");
console.log(`session  ${counts(session.events)}`);
console.log(`replayed ${counts(replayed)}`);
for (const e of replayed) console.log(line(e));
