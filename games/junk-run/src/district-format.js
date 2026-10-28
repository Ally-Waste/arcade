// The district file: "JRD1", a uint32 header length, a JSON header, then 4-byte aligned little-endian typed arrays
// in the order the header's `sections` lists them. The container layout follows slop-sanfrancisco's SFB1 (MIT).
//
// Coordinates are the source's world frame: metres, x east, z south, origin at the Market St & Montgomery St
// centreline node. Positions are stored as Int16 decimetres, so the district must sit within 3.2 km of the origin.

const MAGIC = "JRD1";
const TYPES = { i16: Int16Array, u16: Uint16Array, u32: Uint32Array, u8: Uint8Array, i8: Int8Array };

export function pack(header, sections) {
  const order = Object.entries(sections).map(([name, array]) => {
    const dtype = Object.keys(TYPES).find((k) => array instanceof TYPES[k]);
    if (!dtype) throw new Error(`section ${name}: unsupported array type`);
    return { name, dtype, length: array.length, array };
  });
  const json = new TextEncoder().encode(
    JSON.stringify({ ...header, sections: order.map(({ name, dtype, length }) => ({ name, dtype, length })) }),
  );
  const headLen = Math.ceil(json.length / 4) * 4;
  const align = (n) => Math.ceil(n / 4) * 4;
  const total = order.reduce((sum, s) => sum + align(s.array.byteLength), 8 + headLen);
  const out = new Uint8Array(total);
  out.set(new TextEncoder().encode(MAGIC), 0);
  new DataView(out.buffer).setUint32(4, headLen, true);
  out.fill(0x20, 8, 8 + headLen);
  out.set(json, 8);
  let offset = 8 + headLen;
  for (const s of order) {
    out.set(new Uint8Array(s.array.buffer, s.array.byteOffset, s.array.byteLength), offset);
    offset += align(s.array.byteLength);
  }
  return out;
}

export function unpack(bytes) {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== MAGIC) throw new Error("not a JRD1 district file");
  const headLen = new DataView(buf).getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, headLen)));
  const sections = {};
  let offset = 8 + headLen;
  for (const { name, dtype, length } of header.sections) {
    const T = TYPES[dtype];
    sections[name] = new T(buf, offset, length);
    offset += Math.ceil((length * T.BYTES_PER_ELEMENT) / 4) * 4;
  }
  return { header, sections };
}

const dm = (m) => Math.round(m * 10);
const toDm = (values) => Int16Array.from(values, dm);
const fromDm = (values) => Float32Array.from(values, (v) => v / 10);

const predict = (q, k, w) => {
  const i = k % w;
  if (k < w) return i ? q[k - 1] : 0;
  return i ? q[k - 1] + q[k - w] - q[k - w - 1] : q[k - w];
};

// A list of flat [x, z, ...] rings as one pool plus per-ring vertex counts. Each ring stores its first vertex and
// then steps from the vertex before, in decimetres.
export function packRings(rings) {
  const counts = Uint16Array.from(rings, (r) => r.length / 2);
  const pool = new Int16Array(rings.reduce((n, r) => n + r.length, 0));
  let k = 0;
  for (const r of rings)
    for (let v = 0; v < r.length; v++, k++) pool[k] = dm(r[v]) - (v >= 2 ? dm(r[v - 2]) : 0);
  return { counts, pool };
}
export function unpackRings(counts, pool) {
  const rings = [];
  let k = 0;
  for (const n of counts) {
    const ring = new Float32Array(2 * n);
    let x = 0;
    let z = 0;
    for (let v = 0; v < n; v++, k += 2) {
      x += pool[k];
      z += pool[k + 1];
      ring[2 * v] = x / 10;
      ring[2 * v + 1] = z / 10;
    }
    rings.push(ring);
  }
  return rings;
}

// District (in memory):
//   bounds {x0, z0, x1, z1}, frame {lat0, lon0}, waterLevel, start {x, z, heading}, stops [{name, x, z, kind}]
//   names [street], palettes [name], types [name]: what the indices in links and buildings mean
//   terrain   {cell, originX, originZ, w, h, heights Float32Array}  heights in m NAVD88, row-major, row j = z
//   roads     {nodes Float32Array [x, z, ...], links [{a, b, name, width, oneway, flags, pts Float32Array}]}
//             pts run from node a to node b inclusive; oneway 1 along pts, -1 against, 0 both
//   blocks    [Float32Array ring]   curb outlines (sidewalk islands)
//   parks     [Float32Array ring]
//   buildings [{ring Float32Array, base, height, palette, type}]   base m NAVD88, height m above base
export function encodeDistrict(d) {
  const t = d.terrain;
  let minH = Infinity;
  let maxH = -Infinity;
  for (const h of t.heights) {
    minH = Math.min(minH, h);
    maxH = Math.max(maxH, h);
  }
  // 2 cm steps keep the row deltas small enough to gzip well; the truck cannot feel 2 cm.
  const scale = 0.02;
  if ((maxH - minH) / scale > 65535) throw new Error("terrain range too large for 2 cm steps");
  // Residuals from a planar predictor (left + up - up-left) gzip to a fraction of the raw samples.
  const q = Uint16Array.from(t.heights, (h) => Math.round((h - minH) / scale));
  const residuals = new Uint16Array(q.length);
  for (let k = 0; k < q.length; k++) residuals[k] = (q[k] - predict(q, k, t.w)) & 0xffff;

  const links = d.roads.links;
  const linkPts = packRings(links.map((l) => l.pts));
  const blocks = packRings(d.blocks);
  const parks = packRings(d.parks);
  const b = d.buildings;
  const footprints = packRings(b.map((x) => x.ring));
  const header = {
    format: "junk-run-district",
    version: 1,
    bounds: d.bounds,
    frame: d.frame,
    waterLevel: d.waterLevel,
    start: d.start,
    stops: d.stops,
    names: d.names,
    palettes: d.palettes,
    types: d.types,
    source: d.source,
    terrain: { cell: t.cell, originX: t.originX, originZ: t.originZ, w: t.w, h: t.h, minH, scale },
  };
  return pack(header, {
    terrain: residuals,
    nodes: toDm(d.roads.nodes),
    linkEnds: Uint16Array.from(links.flatMap((l) => [l.a, l.b])),
    linkName: Uint16Array.from(links, (l) => l.name),
    linkWidth: Uint16Array.from(links, (l) => dm(l.width)),
    linkOneway: Int8Array.from(links, (l) => l.oneway),
    linkFlags: Uint8Array.from(links, (l) => l.flags),
    linkPtCounts: linkPts.counts,
    linkPts: linkPts.pool,
    blockCounts: blocks.counts,
    blockPts: blocks.pool,
    parkCounts: parks.counts,
    parkPts: parks.pool,
    buildingBase: Int16Array.from(b, (x) => dm(x.base)),
    buildingHeight: Uint16Array.from(b, (x) => dm(x.height)),
    buildingPalette: Uint8Array.from(b, (x) => x.palette),
    buildingType: Uint8Array.from(b, (x) => x.type),
    footprintCounts: footprints.counts,
    footprintPts: footprints.pool,
  });
}

export function decodeDistrict(bytes) {
  const { header: h, sections: s } = unpack(bytes);
  const t = h.terrain;
  const heights = new Float32Array(t.w * t.h);
  const q = new Uint16Array(heights.length);
  for (let k = 0; k < q.length; k++) {
    q[k] = (predict(q, k, t.w) + s.terrain[k]) & 0xffff;
    heights[k] = t.minH + q[k] * t.scale;
  }
  const linkPts = unpackRings(s.linkPtCounts, s.linkPts);
  const links = linkPts.map((pts, k) => ({
    a: s.linkEnds[2 * k],
    b: s.linkEnds[2 * k + 1],
    name: s.linkName[k],
    width: s.linkWidth[k] / 10,
    oneway: s.linkOneway[k],
    flags: s.linkFlags[k],
    pts,
  }));
  const rings = unpackRings(s.footprintCounts, s.footprintPts);
  rejoinKearny(h.names, links, s.nodes);
  return {
    bounds: h.bounds,
    frame: h.frame,
    waterLevel: h.waterLevel,
    start: h.start,
    stops: h.stops,
    names: h.names,
    palettes: h.palettes,
    types: h.types,
    source: h.source,
    terrain: { cell: t.cell, originX: t.originX, originZ: t.originZ, w: t.w, h: t.h, heights },
    roads: { nodes: fromDm(s.nodes), links },
    blocks: unpackRings(s.blockCounts, s.blockPts),
    parks: unpackRings(s.parkCounts, s.parkPts),
    buildings: rings.map((ring, k) => ({
      ring,
      base: s.buildingBase[k] / 10,
      height: s.buildingHeight[k] / 10,
      palette: s.buildingPalette[k],
      type: s.buildingType[k],
    })),
  };
}

// The source joins Kearny St between Sutter and Bush to the far, east end of Hardie Pl, so Kearny jogs 18 m into the
// alley there. Kearny is straight: its two links are rejoined at Hardie Pl's west end, which lies on it.
function rejoinKearny(names, links, nodes) {
  const kearny = names.indexOf("KEARNY ST");
  const hardie = links.find((l) => names[l.name] === "HARDIE PL");
  if (kearny < 0 || !hardie) return;
  const touches = (n) => links.some((l) => l.name === kearny && (l.a === n || l.b === n));
  const [wrong, right] = touches(hardie.b) && !touches(hardie.a) ? [hardie.b, hardie.a] : touches(hardie.a) && !touches(hardie.b) ? [hardie.a, hardie.b] : [null, null];
  if (wrong === null) return;
  const x = nodes[2 * right] / 10, z = nodes[2 * right + 1] / 10;
  for (const l of links) {
    if (l.name !== kearny) continue;
    if (l.a === wrong) {
      l.a = right;
      l.pts[0] = x;
      l.pts[1] = z;
    }
    if (l.b === wrong) {
      l.b = right;
      l.pts[l.pts.length - 2] = x;
      l.pts[l.pts.length - 1] = z;
    }
  }
}
