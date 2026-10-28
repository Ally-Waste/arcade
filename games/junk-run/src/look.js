// The city's look as data: the light, the fog, the ground colours, which neighbourhood a point is in, and the
// facade style and colour each building wears. Nothing here touches the GPU, so the tests can read it.

export const SUN = {
  // From the scene toward the sun: low in the west-northwest, late afternoon.
  toward: normalize([-0.8, 0.5, -0.34]),
  colour: "#ffcb8e",
  intensity: 4.1,
};
// Sky light comes mostly from the environment map; the hemisphere adds a little cool lift to the shadows.
export const FILL = { sky: "#b9cbe8", ground: "#c49c7c", intensity: 0.35, environment: 0.85, floor: "#8b7c6c" };

// Fog is thinner with height, so towers and hilltops stand out of the haze that swallows the flats.
export const FOG = { colour: "#e7cdb6", near: 140, far: 760, lift: 110 };

export const SKY = {
  zenith: "#7eaed6",
  mid: "#b9cde0",
  horizon: "#f1d3b6",
  glow: "#ffd9a2",
  // The marine layer sits on the western horizon.
  bank: "#f6ebe4",
};

export const PALETTE = {
  asphalt: "#5d5957",
  asphaltWorn: "#6b6663",
  sidewalk: "#d9cdb9",
  park: "#7ea95a",
  kerb: "#efe7d8",
  water: "#5f8ea0",
  yellow: "#e9bd3a",
  white: "#f2ede4",
  rail: "#8c8a86",
  trackBed: "#a29c95",
  roofTar: "#7c7671",
  roofGravel: "#a39b90",
};

// Market St runs through the origin from the Ferry Building toward the southwest. Positive is south of it.
const MARKET = normalize([0.706, 0.708]);
export const southOfMarket = (x, z) => x * MARKET[0] + z * MARKET[1];

// Downtown north of Market splits at Kearny (Financial District to the east) and Powell (Nob Hill and the
// Tenderloin to the west); Bush St separates the hill from the flats below it.
export function neighbourhood(x, z) {
  if (southOfMarket(x, z) > 12) return "soma";
  if (x > -235) return "fidi";
  if (x > -560) return z < -225 ? "chinatown" : "union-square";
  return z < -170 ? "nob-hill" : "tenderloin";
}

// Facade styles. `cell` is the column in the facade atlas, `bay` and `floor` are the metres one atlas cell covers,
// `cornice` is how strongly the top of the wall reads as a cornice, `trims` are the trim colours it may take.
export const STYLES = {
  glass: { cell: 0, bay: 3, floor: 4.1, cornice: 0, roof: "#8d939a" },
  ribbon: { cell: 1, bay: 3.2, floor: 3.9, cornice: 0.4, roof: "#8a8784" },
  stone: { cell: 2, bay: 3.2, floor: 3.9, cornice: 1, roof: PALETTE.roofGravel },
  loft: { cell: 3, bay: 4.2, floor: 4.4, cornice: 0.8, roof: PALETTE.roofTar },
  victorian: { cell: 4, bay: 2.6, floor: 3.5, cornice: 1, roof: PALETTE.roofTar },
  apartment: { cell: 5, bay: 3, floor: 3.2, cornice: 0.9, roof: PALETTE.roofGravel },
  chinatown: { cell: 6, bay: 3, floor: 3.4, cornice: 0.7, roof: PALETTE.roofTar },
  plain: { cell: 7, bay: 4, floor: 3.6, cornice: 0.3, roof: PALETTE.roofTar },
  // Landmark facades, used only by the hero models.
  pyramid: { cell: 8, bay: 2.2, floor: 3.8, cornice: 0, roof: "#e9e4da" },
  salesforce: { cell: 9, bay: 2.4, floor: 4.2, cornice: 0, roof: "#d6d9db" },
  ferry: { cell: 10, bay: 6, floor: 5.2, cornice: 1, roof: "#9b958c" },
  cathedral: { cell: 11, bay: 5, floor: 8, cornice: 0.5, roof: "#8f8a83" },
  clock: { cell: 12, bay: 12, floor: 12, cornice: 0, roof: "#e2dccf" },
};
export const ATLAS_CELLS = 13;

// Wall colours: chalky pastels everywhere, warmer brick south of Market, cooler stone and glass downtown. Every
// colour stays well under the stop ring's saturation.
const COLOURS = {
  pastel: ["#e9cfa8", "#c7dccd", "#e5b9ab", "#d3cde6", "#f1e3b8", "#b8d1df", "#efd1c4", "#d9e3bf", "#f0e9dc"],
  stucco: ["#f0e4cc", "#ebd3b0", "#e6d9c2", "#f1d7c3", "#dfe0cf", "#e9cfae", "#d9e1d3", "#efe1d9"],
  stone: ["#e3d3b6", "#d9c6a8", "#e8dcc4", "#d4b9a0", "#cfc9b6", "#e6c9b0", "#d8d0bd", "#c9b79d"],
  brick: ["#b8705a", "#c6876a", "#a7614f", "#c99c7c", "#b5806a", "#d0a98a"],
  concrete: ["#d6cdbd", "#c9c1b2", "#ddd3c1", "#c4bcb0", "#d9c9b5"],
  glass: ["#9fb4c4", "#a9bccb", "#8fa6b8", "#b6c3cc", "#a3b0bb"],
  chinatown: ["#e2c39a", "#d9a382", "#e9d6b0", "#cf9a7e", "#c9b28c"],
};
const TRIMS = {
  pastel: ["#fbf6ec", "#fbf6ec", "#fbf6ec", "#3f5e64", "#7a3b3b", "#e9dfc6"],
  stucco: ["#fbf6ec", "#f4eddf", "#d9cdb5"],
  stone: ["#ece4d2", "#f2ead9"],
  brick: ["#e8dcc6", "#d8c8ad", "#3b3a37"],
  concrete: ["#e6e1d6"],
  glass: ["#e9eef1", "#c9d2d8"],
  chinatown: ["#9c3a2e", "#2f6b55", "#b8892f", "#f4ead6"],
};

const STYLE_BY = {
  fidi: { tower: "glass", midrise: "stone", "office-low": "stone", apartment: "stone", flats: "stone", rowhouse: "stone", civic: "stone", warehouse: "loft", shed: "plain" },
  soma: { tower: "glass", midrise: "ribbon", "office-low": "loft", apartment: "apartment", flats: "victorian", rowhouse: "victorian", civic: "stone", warehouse: "loft", shed: "plain" },
  "union-square": { tower: "ribbon", midrise: "stone", "office-low": "stone", apartment: "apartment", flats: "apartment", rowhouse: "victorian", civic: "stone", warehouse: "loft", shed: "plain" },
  chinatown: { tower: "ribbon", midrise: "apartment", "office-low": "chinatown", apartment: "chinatown", flats: "chinatown", rowhouse: "chinatown", civic: "stone", warehouse: "loft", shed: "plain" },
  "nob-hill": { tower: "ribbon", midrise: "apartment", "office-low": "apartment", apartment: "apartment", flats: "victorian", rowhouse: "victorian", civic: "stone", warehouse: "plain", shed: "plain" },
  tenderloin: { tower: "ribbon", midrise: "apartment", "office-low": "apartment", apartment: "apartment", flats: "victorian", rowhouse: "victorian", civic: "stone", warehouse: "loft", shed: "plain" },
};
const COLOURS_BY_STYLE = {
  glass: "glass",
  ribbon: "concrete",
  stone: "stone",
  loft: "brick",
  victorian: "pastel",
  apartment: "stucco",
  chinatown: "chinatown",
  plain: "stucco",
};

export const hash = (n) => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
const pick = (list, n) => list[Math.floor(hash(n) * list.length) % list.length];

// The style and colours one building wears. Height overrides the source type where they disagree: a 70 m
// "apartment" is a tower, a two-storey "midrise" is a low block.
export function facadeFor(type, palette, x, z, height, n) {
  const area = palette === "chinatown" && neighbourhood(x, z) !== "soma" ? "chinatown" : neighbourhood(x, z);
  let kind = type;
  if (height > 75) kind = "tower";
  else if (kind === "tower" && height < 40) kind = "midrise";
  if (kind === "landmark") kind = "civic";
  let style = STYLE_BY[area][kind] ?? "stone";
  if (style === "glass" && hash(n + 3) < 0.35) style = "ribbon";
  if (style === "victorian" && height > 16) style = "apartment";
  if (style === "stone" && height > 45 && hash(n + 5) < 0.5) style = "ribbon";
  const family = COLOURS_BY_STYLE[style];
  return { style, wall: pick(COLOURS[family], n), trim: pick(TRIMS[family], n + 11) };
}

// A real-world position in the district's frame: metres east and south of the frame origin.
export function toFrame(frame, lat, lon) {
  const R = 6378137;
  const rad = Math.PI / 180;
  return { x: (lon - frame.lon0) * rad * R * Math.cos(frame.lat0 * rad), z: -(lat - frame.lat0) * rad * R };
}

function normalize(v) {
  const l = Math.hypot(...v);
  return v.map((c) => c / l);
}
