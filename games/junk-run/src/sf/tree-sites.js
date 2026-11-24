// Ports slop-sanfrancisco js/sf-street-details.js section 8 (street tree sites) and the block lookup of
// js/city-config.js blockAt (MIT, see NOTICE.md). Pure: no three.js, so node tests can check where trees stand.

export const CURB_H = 0.15; // San Francisco curb height (m): sidewalks & curb islands stand this far above the roadway
const SPECIES_OF = [0, 3, 4, 2, 5, 1]; // tree class -> trees.js species (plane, ficus, palm, elm-like, conifer, locust)
const TREE_SNAP = 2;
const BLOCK_CELL = 64;

// blockAt(x, z): whether (x, z) is on a curb island (a block's sidewalk), from the art's block rings in 64 m cells.
export function blockLocator(blocks) {
  const grid = new Map();
  const list = blocks.map(({ ring }) => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < ring.length; i += 2) {
      minX = Math.min(minX, ring[i]);
      maxX = Math.max(maxX, ring[i]);
      minZ = Math.min(minZ, ring[i + 1]);
      maxZ = Math.max(maxZ, ring[i + 1]);
    }
    return { ring, minX, maxX, minZ, maxZ };
  });
  for (const b of list) {
    for (let ix = Math.floor(b.minX / BLOCK_CELL); ix <= Math.floor(b.maxX / BLOCK_CELL); ix++) {
      for (let iz = Math.floor(b.minZ / BLOCK_CELL); iz <= Math.floor(b.maxZ / BLOCK_CELL); iz++) {
        const k = ix * 100000 + iz;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(b);
      }
    }
  }
  return (x, z) => {
    const cell = grid.get(Math.floor(x / BLOCK_CELL) * 100000 + Math.floor(z / BLOCK_CELL));
    if (!cell) return false;
    for (const b of cell) if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && pointInFlatRing(b.ring, x, z)) return true;
    return false;
  };
}

export function pointInFlatRing(flat, x, z) {
  let inside = false;
  for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) {
    const xi = flat[i], zi = flat[i + 1], xj = flat[j], zj = flat[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// Street trees: on a curb island, or moved onto the nearest one within TREE_SNAP m (tree pits sit at the curb, and
// the inventory's points and the curbs disagree by a metre or so), else left out and counted; turned at random,
// scaled by trunk diameter (3 in: a young tree at 0.42 of a mature park tree's size, 24 in and more: full size; palms
// keep most of their height whatever the diameter).
// trees: Float32Array [x, z, class, dbh, ...]. Returns { sites [{x, y, z, scale, species, yaw, tier}], offSidewalk, snapped }.
export function treeSites(trees, blockAt, groundAt) {
  const sites = [];
  let offSidewalk = 0, snapped = 0;
  for (let i = 0; i < trees.length; i += 4) {
    let x = trees[i], z = trees[i + 1];
    const cls = trees[i + 2], dbh = trees[i + 3];
    if (!blockAt(x, z)) {
      let best = null;
      for (let r = 0.5; r <= TREE_SNAP && !best; r += 0.5) {
        for (let k = 0; k < 8 && !best; k++) {
          const c = Math.cos((k * Math.PI) / 4), s = Math.sin((k * Math.PI) / 4);
          const px = x + c * r, pz = z + s * r;
          if (blockAt(px, pz) && blockAt(px + c * 0.4, pz + s * 0.4)) best = [px + c * 0.4, pz + s * 0.4];
        }
      }
      if (!best) {
        offSidewalk++;
        continue;
      }
      [x, z] = best;
      snapped++;
    }
    const scale = cls === 2 ? 0.75 + Math.min(dbh, 30) / 120 : Math.min(1, 0.36 + dbh / 40);
    const r = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
    sites.push({ x, y: groundAt(x, z) + CURB_H, z, scale, species: SPECIES_OF[cls] ?? 2, yaw: r * Math.PI * 2, tier: 1 });
  }
  return { sites, offSidewalk, snapped };
}
