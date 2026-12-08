// Most residents set their bag out in an Ally Waste can. About one pickup in
// eighteen is a loose bag, which the valets still take. Loose bags appear only
// among the unmarked bonus pickups between stretches, so the green-ringed
// lines that teach the route always read as cans, and at least six cans come
// between two loose bags. The sim never sees this: both looks are the `bag`
// pickup.
export const hash = (id) =>
  [...String(id)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;

const GAP = 6;

export function pickupLooks() {
  let since = GAP;
  return {
    next(item) {
      const loose = !item.serviceId && since >= GAP && hash(item.id) % 2 === 0;
      since = loose ? 0 : since + 1;
      return loose ? "loose" : "bag";
    },
    reset() {
      since = GAP;
    },
  };
}
