// Pure animation sampling keeps the visual path deterministic and testable.
// The first part lifts the bin; the second accelerates toward the moving paw.
// A bin is rigid, so it leans a little on the way instead of tumbling.
export function sampleCollection(flight, progress, target, lowMotion = false) {
  const t = Math.max(0, Math.min(1, progress));
  const travel = t * t * (3 - 2 * t);
  const lift = Math.sin(Math.PI * t) * (flight.magnet ? 1.05 : 0.35);
  const side = Math.sin(Math.PI * t) * (flight.from.x - target.x) * 0.15;
  const finish = Math.max(0, (t - 0.76) / 0.24);
  return {
    x: flight.from.x + (target.x - flight.from.x) * travel + side,
    y:
      flight.from.y +
      (target.y - flight.from.y) * travel +
      lift * (lowMotion ? 0.45 : 1),
    z: flight.from.z + (target.z - flight.from.z) * travel,
    scale: (1 - finish * finish) * (1 + Math.sin(Math.PI * t) * 0.035),
    roll: lowMotion
      ? 0
      : Math.sin(Math.PI * t) * 0.12 * (flight.from.x < target.x ? 1 : -1),
  };
}
