// What is in the trailer, for the cut scenes (the valet run, the trash
// area cleanup) that show the truck away from the big screen's street. The
// big screen copies its own loaded meshes in (World.cargoCopy); a phone,
// which has only the list of looks the game sends, builds them from the
// same scanned models where there is one, a stand-in where there isn't.
// Either way: { size, items }, items placed in the trailer's own frame
// (its middle at the origin), as shared/rig.js builds it.

import * as THREE from "three";
import { TRAILER_LENGTH } from "../game/sim.js";
import { prop } from "./props.js";
import { buildTrashBag } from "./trash-bag.js";

// The scanned model for a pickup's look: [model id, size, how many heaped].
export const PROPS = {
  couch: ["Sofa_01", 2.1],
  loveseat: ["sofa_02", 1.6],
  sectional: ["sofa_03", 2.4],
  armchair: ["ArmChair_01", 1.0],
  "office chair": ["modern_arm_chair_01", 1.0],
  dresser: ["vintage_wooden_drawer_01", 1.2],
  armoire: ["painted_wooden_cabinet", 1.9],
  "entertainment center": ["painted_wooden_cabinet_02", 1.8],
  bookshelf: ["wooden_bookshelf_worn", 1.8],
  nightstand: ["ClassicNightstand_01", 0.65],
  "end table": ["side_table_01", 0.65],
  "dining table": ["WoodenTable_01", 1.7],
  desk: ["metal_office_desk", 1.5],
  TV: ["Television_01", 0.8],
  microwave: ["vintage_microwave", 0.55],
  stove: ["electric_stove", 0.95],
  tires: ["old_tyre", 0.75, 3],
  "paint cans": ["spray_paint_bottles", 0.6],
  "oil jugs": ["plastic_jerrycan", 0.5, 3],
  "chemical drum": ["Barrel_01", 0.95],
  "bagged junk": ["trashbag", 0.75, 3],
  trashout: ["trashbag", 0.8, 5],
  callback: ["trashbag", 0.8, 4],
  cardboard: ["cardboard_box_01", 0.7, 3],
  "patio set": ["outdoor_table_chair_set_01", 1.9],
};

// Where the nth thing loaded sits in the trailer bed: two abreast, in rows,
// then layers. Null once it is heaped as high as it goes.
export function cargoSlot(n, bedLength) {
  const rows = Math.max(2, Math.floor((bedLength - 0.6) / 1.25));
  const row = Math.floor(n / 2) % rows;
  const layer = Math.floor(n / (rows * 2));
  return layer > 2 ? null : new THREE.Vector3(((n % 2) - 0.5) * 1.05, 1.12 + layer * 0.7, -bedLength / 2 + 0.9 + row * 1.25);
}

// Loaded things are carried at this size (as World.stow keeps them), so a
// couch fits the bed. Bags are small to begin with and shrunk like that read
// as pebbles: a single bag keeps its kerb size, a pile of bags nearly so.
export const CARGO_SCALE = 0.62;
export const BAG_SCALE = 1;
export const BAG_PILE_SCALE = 0.95;
export const BAG_PILES = new Set(["trashout", "callback", "bagged junk", "loose trash"]);
const isBag = (look) => look === "bag" || /bag|valet|organics/.test(look);
export const cargoScale = (look) => (BAG_PILES.has(look) ? BAG_PILE_SCALE : !PROPS[look] && isBag(look) ? BAG_SCALE : CARGO_SCALE);

// One loaded thing from its look (a phone's stand-in for the big screen's).
function cargoModel(look, n) {
  const g = new THREE.Group();
  const spec = PROPS[look];
  if (spec) {
    const [id, size, count = 1] = spec;
    for (let i = 0; i < count; i++) {
      prop(id, size).then((one) => {
        if (count > 1) {
          const top = i >= 3;
          const a = i * 2.4;
          one.position.set(Math.cos(a) * size * (top ? 0.15 : 0.45), top ? size * 0.5 : 0, Math.sin(a) * size * (top ? 0.15 : 0.45));
          one.rotation.y = a * 1.7;
        }
        g.add(one);
      });
    }
  } else if (isBag(look)) {
    const bag = buildTrashBag(0x1b1c1e, n % 6);
    bag.scale.setScalar(1.3); // as the big screen's buildBag
    bag.position.y = 0.27 * 1.3;
    g.add(bag);
  } else {
    // Something the big screen builds in code (a mattress, an appliance):
    // a pale, bulky shape of about its size.
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.75, 0.9), new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.8 }));
    m.position.y = 0.375;
    g.add(m);
  }
  return g;
}

// A phone's trailer load from the game's list of looks.
export function cargoFromLooks(looks, size = 20) {
  const len = TRAILER_LENGTH[size] ?? TRAILER_LENGTH[20];
  const items = [];
  (looks ?? []).forEach((look, n) => {
    const at = cargoSlot(n, len);
    if (!at) return;
    const g = cargoModel(look, n);
    g.position.copy(at);
    g.rotation.y = (n * 2.4) % (Math.PI * 2);
    g.scale.setScalar(cargoScale(look));
    items.push(g);
  });
  return { size, items };
}
