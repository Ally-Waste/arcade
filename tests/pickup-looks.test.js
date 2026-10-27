import test from "node:test";
import assert from "node:assert/strict";
import { RunnerModel, STEP } from "../src/game/model.js";
import { pickupLooks } from "../src/game/pickup-looks.js";

test("about one pickup in eighteen is a loose bag, off the marked lines and at least six cans apart", () => {
  for (const seed of [1, 7, 42]) {
    const m = new RunnerModel(() => {}),
      looks = pickupLooks(),
      seen = new Map();
    m.start(seed);
    m.lives = Infinity;
    while (m.distance < 2500) {
      m.update(STEP);
      for (const item of m.items)
        if (item.type === "bag" && !seen.has(item.id)) seen.set(item.id, { item, look: looks.next(item) });
    }
    const order = [...seen.values()];
    const loose = order.filter((p) => p.look === "loose");
    const share = loose.length / order.length;
    assert.ok(share > 1 / 22 && share < 1 / 10, `share ${share}`);
    assert.ok(loose.every((p) => !p.item.serviceId), "never on a marked line or the opening row");
    const at = order.flatMap((p, i) => (p.look === "loose" ? [i] : []));
    at.slice(1).forEach((i, k) => assert.ok(i - at[k] > 6, `loose bags ${i - at[k]} apart`));
  }
});
