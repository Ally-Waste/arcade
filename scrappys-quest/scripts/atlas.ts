// Bakes every SVG under src/assets/art into packed PNG sheets, one set per art group, and writes
// src/generated/atlas.ts: where each frame sits, how each rig splits into parts, and the gear
// icons. The game loads the core group at boot and a zone's groups when it's entered
// (see src/ui/atlas.ts). The arcade's Vite config runs this on start and whenever an SVG changes;
// `npm run atlas` runs it by hand. It skips the work when nothing changed since the last bake.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderAsync } from '@resvg/resvg-js';
import { encode } from 'fast-png';
import { MaxRectsPacker } from 'maxrects-packer';

// The game's folder in the arcade. Its sheets go in the arcade's public/scrappys-quest/, so the page
// at /scrappys-quest/ loads them from atlas/ beside it.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(ROOT, '../public/scrappys-quest');
export const ART_DIR = join(ROOT, 'src/assets/art');
const OUT_DIR = join(PUBLIC, 'atlas');
const MANIFEST = join(ROOT, 'src/generated/atlas.ts');
// Phones guarantee 4096 textures; 2048 keeps each upload small and packs well.
const PAGE = 2048;
const GAP = 4;
// Transparent margin kept around each trimmed rig part, so rotated parts never clip.
const PAD = 14;
const ICON = 160;
// Tiles repeat edge to edge, so their border pixels are copied outward into the gap.
const EXTRUDE = 2;

export interface RigPart {
  name: string;
  key: string;
  // Where the trimmed frame sits in the original viewBox.
  x: number;
  y: number;
  width: number;
  height: number;
  pivotX: number;
  pivotY: number;
  // Gear only: drawn just above or just below the body part it rides on.
  layer?: 'above' | 'below';
}

export interface Rig {
  id: string;
  size: number;
  groundX: number;
  groundY: number;
  parts: RigPart[];
}

export interface AtlasPage {
  url: string;
  width: number;
  height: number;
  frames: Record<string, [number, number, number, number]>;
}

export interface AtlasManifest {
  hash: string;
  groups: Record<string, AtlasPage[]>;
  rigs: Record<string, Rig>;
  gear: Record<string, RigPart[]>;
}

interface Bitmap {
  width: number;
  height: number;
  data: Uint8Array;
}

interface Sprite extends Bitmap {
  key: string;
  extrude: boolean;
}

// Core art is needed everywhere. Zone props, the regular monsters and each boss load on demand.
export function groupOf(key: string): string {
  const [top, folder, name] = key.split('/');
  if (top === 'props' && folder !== 'town' && folder !== 'helpers') return folder as string;
  if (top === 'rigs' && folder === 'enemies') return 'enemies';
  if (top === 'rigs' && folder === 'bosses') return `boss-${name}`;
  return 'core';
}

function isRig(key: string) {
  return key.startsWith('rigs/') && !key.includes('/portrait');
}

// The townspeople are baked twice: whole, for the talk panel, and as a rig, to stand in town.
function isStaff(key: string) {
  return key.startsWith('npcs/');
}

function listSvgs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return listSvgs(path);
    return e.name.endsWith('.svg') ? [path] : [];
  });
}

// Renders an SVG at its viewBox size (or the size it names), with straight alpha.
async function rasterize(svg: string): Promise<Bitmap> {
  const image = await renderAsync(svg, { fitTo: { mode: 'original' } });
  const data = new Uint8Array(image.pixels);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] as number;
    if (a === 0 || a === 255) continue;
    for (let c = 0; c < 3; c++) data[i + c] = Math.min(255, Math.round(((data[i + c] as number) * 255) / a));
  }
  return { width: image.width, height: image.height, data };
}

// The smallest box holding every visible pixel, or null when nothing shows.
function opaqueBounds(b: Bitmap) {
  let x0 = b.width;
  let y0 = b.height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < b.height; y++) {
    for (let x = 0; x < b.width; x++) {
      if ((b.data[(y * b.width + x) * 4 + 3] as number) < 8) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

function crop(b: Bitmap, x: number, y: number, width: number, height: number): Bitmap {
  const data = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    const sy = y + row;
    if (sy < 0 || sy >= b.height) continue;
    for (let col = 0; col < width; col++) {
      const sx = x + col;
      if (sx < 0 || sx >= b.width) continue;
      data.set(b.data.subarray((sy * b.width + sx) * 4, (sy * b.width + sx) * 4 + 4), (row * width + col) * 4);
    }
  }
  return { width, height, data };
}

// The root <svg>'s attributes and its direct children, each as its own markup.
function splitSvg(svg: string) {
  const open = /<svg\b[^>]*>/.exec(svg);
  if (!open) throw new Error('Not an SVG');
  const children: string[] = [];
  const tag = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)[^>]*?(\/?)>/g;
  tag.lastIndex = open.index + open[0].length;
  let depth = 0;
  let start = 0;
  for (let m = tag.exec(svg); m; m = tag.exec(svg)) {
    if (m[0].startsWith('<!--')) continue;
    const [, closing, name, selfClosing] = m;
    if (closing) {
      if (depth === 0 && name === 'svg') break;
      depth--;
      if (depth === 0) children.push(svg.slice(start, m.index + m[0].length));
    } else {
      if (depth === 0) start = m.index;
      if (selfClosing) {
        if (depth === 0) children.push(m[0]);
      } else depth++;
    }
  }
  return { root: open[0], children };
}

function attr(markup: string, name: string): string | undefined {
  const open = /^<[^>]*>/.exec(markup)?.[0] ?? '';
  return new RegExp(`\\s${name}="([^"]*)"`).exec(open)?.[1];
}

const SVG_NS = 'http://www.w3.org/2000/svg';

// Splits a rig (or gear piece) into one trimmed frame per top-level <g id>, plus the rig layout.
async function splitRig(key: string, source: string, gear: boolean) {
  const id = key.split('/').pop() as string;
  const { root, children } = splitSvg(source);
  const [vx = 0, vy = 0, size = 512, height = size] = (attr(root, 'viewBox') ?? '0 0 512 512').split(/[\s,]+/).map(Number);
  const defs = children.filter((c) => c.startsWith('<defs')).join('');
  // A part hidden in the whole picture (closed eyelids) is still drawn as a part.
  const groups = children.filter((c) => c.startsWith('<g') && attr(c, 'id')).map((c) => c.replace(/^(<g[^>]*?) display="none"/, '$1'));
  const sprites: Sprite[] = [];
  // Square rigs stand a little above their bottom edge; anything else stands on it.
  const groundY = height !== size ? height : size === 768 ? 740 : 490;
  const rig: Rig = { id, size, groundX: size / 2, groundY, parts: [] };
  const box = `${vx} ${vy} ${size} ${height}`;
  // Each drawn part and its visible bounds in viewBox units, for the gear icon.
  const shown: { g: string; x: number; y: number; width: number; height: number }[] = [];
  const renders = await Promise.all(groups.map((g) => rasterize(`<svg xmlns="${SVG_NS}" viewBox="${box}">${defs}${g}</svg>`)));
  groups.forEach((g, i) => {
    const rawId = attr(g, 'id') as string;
    const name = rawId.slice(rawId.indexOf('-') + 1);
    const full = renders[i] as Bitmap;
    const b = opaqueBounds(full);
    if (!b) return;
    shown.push({ g, x: vx + b.x, y: vy + b.y, width: b.width, height: b.height });
    const px0 = b.x - PAD;
    const py0 = b.y - PAD;
    const frame = crop(full, px0, py0, b.width + PAD * 2, b.height + PAD * 2);
    const partKey = `${gear ? 'gearpart' : 'rig'}/${id}/${name}`;
    const [pivotX, pivotY] = (attr(g, 'data-pivot') ?? `${vx + b.x + b.width / 2} ${vy + b.y + b.height}`).split(/[\s,]+/).map(Number);
    sprites.push({ key: partKey, extrude: false, ...frame });
    rig.parts.push({
      name,
      key: partKey,
      x: vx + px0,
      y: vy + py0,
      width: frame.width,
      height: frame.height,
      pivotX: pivotX ?? 0,
      pivotY: pivotY ?? 0,
      layer: attr(g, 'data-layer') === 'below' ? 'below' : 'above',
    });
  });
  if (gear && shown.length) {
    // A square icon around the whole piece. Pieces worn far apart, like gloves, are slid
    // together first so the icon isn't mostly gap.
    const left = Math.min(...shown.map((p) => p.x));
    const spread = Math.max(...shown.map((p) => p.x + p.width)) - left;
    const sparse = spread > shown.reduce((n, p) => n + p.width, 0) * 1.15;
    const shift = new Map<string, number>();
    let cursor = left;
    for (const p of [...shown].sort((a, b) => a.x - b.x)) {
      shift.set(p.g, sparse ? cursor - p.x : 0);
      cursor += p.width * 1.08;
    }
    // Drawn in the original order, so layering stays as authored.
    const placed = shown.map((p) => {
      const dx = shift.get(p.g) ?? 0;
      return { ...p, x: p.x + dx, g: `<g transform="translate(${dx} 0)">${p.g}</g>` };
    });
    const x0 = Math.min(...placed.map((p) => p.x));
    const y0 = Math.min(...placed.map((p) => p.y));
    const x1 = Math.max(...placed.map((p) => p.x + p.width));
    const y1 = Math.max(...placed.map((p) => p.y + p.height));
    const side = Math.max(x1 - x0, y1 - y0) * 1.1;
    const view = `${(x0 + x1) / 2 - side / 2} ${(y0 + y1) / 2 - side / 2} ${side} ${side}`;
    const body = placed.map((p) => p.g).join('');
    const icon = await rasterize(`<svg xmlns="${SVG_NS}" viewBox="${view}" width="${ICON}" height="${ICON}">${defs}${body}</svg>`);
    sprites.push({ key: `icon/${id}`, extrude: false, ...icon });
  }
  return { rig, sprites };
}

function blit(page: Uint8Array, pageWidth: number, s: Sprite, x: number, y: number) {
  for (let row = 0; row < s.height; row++) {
    page.set(s.data.subarray(row * s.width * 4, (row + 1) * s.width * 4), ((y + row) * pageWidth + x) * 4);
  }
  if (!s.extrude) return;
  const at = (px: number, py: number) => ((py * pageWidth + px) * 4) as number;
  for (let e = 1; e <= EXTRUDE; e++) {
    for (let row = -e; row < s.height + e; row++) {
      const sy = Math.min(s.height - 1, Math.max(0, row));
      page.copyWithin(at(x - e, y + row), at(x, y + sy), at(x, y + sy) + 4);
      page.copyWithin(at(x + s.width - 1 + e, y + row), at(x + s.width - 1, y + sy), at(x + s.width - 1, y + sy) + 4);
    }
    for (let col = 0; col < s.width; col++) {
      page.copyWithin(at(x + col, y - e), at(x + col, y), at(x + col, y) + 4);
      page.copyWithin(at(x + col, y + s.height - 1 + e), at(x + col, y + s.height - 1), at(x + col, y + s.height - 1) + 4);
    }
  }
}

const SELF = readFileSync(fileURLToPath(import.meta.url));
const CACHE_DIR = join(ROOT, '../node_modules/.cache/scrappys-quest-atlas');

function sourceHash(files: string[]) {
  const hash = createHash('sha256');
  hash.update(SELF);
  for (const f of files) hash.update(relative(ART_DIR, f)).update(readFileSync(f));
  return hash.digest('hex').slice(0, 12);
}

interface Baked {
  group: string;
  sprites: Sprite[];
  rig?: Rig;
  gear?: boolean;
}

// One SVG's frames, cached on disk by its content so an edit only re-renders that file.
async function bakeFile(key: string, source: string): Promise<Baked> {
  const cacheFile = join(CACHE_DIR, `${createHash('sha256').update(SELF).update(key).update(source).digest('hex').slice(0, 24)}.bin`);
  if (existsSync(cacheFile)) {
    const buf = readFileSync(cacheFile);
    const headerLength = buf.readUInt32LE(0);
    const header = JSON.parse(buf.subarray(4, 4 + headerLength).toString('utf8')) as Omit<Baked, 'sprites'> & { sprites: Omit<Sprite, 'data'>[] };
    let at = 4 + headerLength;
    const sprites = header.sprites.map((s) => {
      const data = new Uint8Array(buf.subarray(at, at + s.width * s.height * 4));
      at += data.length;
      return { ...s, data };
    });
    return { ...header, sprites };
  }
  const group = groupOf(key);
  const gear = key.startsWith('gear/');
  let baked: Baked;
  if (isRig(key) || gear) {
    const { rig, sprites } = await splitRig(key, source, gear);
    baked = { group, sprites, rig, gear };
  } else if (isStaff(key)) {
    const { rig, sprites } = await splitRig(key, source, false);
    baked = { group, sprites: [{ key, extrude: false, ...(await rasterize(source)) }, ...sprites], rig };
  } else baked = { group, sprites: [{ key, extrude: key.startsWith('tiles/'), ...(await rasterize(source)) }] };
  const header = Buffer.from(JSON.stringify({ ...baked, sprites: baked.sprites.map(({ data: _, ...s }) => s) }));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(header.length);
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(cacheFile, Buffer.concat([length, header, ...baked.sprites.map((s) => s.data)]));
  return baked;
}

export async function bakeAtlas(log: (line: string) => void = console.log) {
  const files = listSvgs(ART_DIR).sort();
  const hash = sourceHash(files);
  if (existsSync(MANIFEST)) {
    const old = readFileSync(MANIFEST, 'utf8');
    const urls = [...old.matchAll(/"url":"([^"]+)"/g)].map((m) => m[1] as string);
    if (old.includes(`"hash":"${hash}"`) && urls.every((url) => existsSync(join(PUBLIC, url)))) return;
  }
  const started = performance.now();
  const sprites = new Map<string, Sprite[]>();
  const manifest: AtlasManifest = { hash, groups: {}, rigs: {}, gear: {} };
  const add = (group: string, list: Sprite[]) => sprites.set(group, [...(sprites.get(group) ?? []), ...list]);

  const baked = await Promise.all(files.map((file) => bakeFile(relative(ART_DIR, file).replace(/\.svg$/, ''), readFileSync(file, 'utf8'))));
  for (const b of baked) {
    if (b.rig && b.gear) manifest.gear[b.rig.id] = b.rig.parts;
    else if (b.rig) manifest.rigs[b.rig.id] = b.rig;
    add(b.group, b.sprites);
  }

  rmSync(OUT_DIR, { recursive: true, force: true });
  mkdirSync(OUT_DIR, { recursive: true });
  let bytes = 0;
  for (const [group, list] of [...sprites].sort(([a], [b]) => a.localeCompare(b))) {
    const packer = new MaxRectsPacker<{ width: number; height: number; x: number; y: number; data: Sprite }>(PAGE, PAGE, GAP, {
      smart: true,
      pot: false,
      square: false,
      allowRotation: false,
      border: GAP,
    });
    packer.addArray(list.map((s) => ({ width: s.width, height: s.height, x: 0, y: 0, data: s })));
    manifest.groups[group] = packer.bins.map((bin, i) => {
      const data = new Uint8Array(bin.width * bin.height * 4);
      const frames: AtlasPage['frames'] = {};
      for (const r of bin.rects) {
        blit(data, bin.width, r.data, r.x, r.y);
        frames[r.data.key] = [r.x, r.y, r.width, r.height];
      }
      const png = encode({ width: bin.width, height: bin.height, data, channels: 4, depth: 8 }, { zlib: { level: 9 } });
      bytes += png.length;
      const url = `atlas/${group}-${i}.${hash}.png`;
      writeFileSync(join(PUBLIC, url), png);
      return { url, width: bin.width, height: bin.height, frames };
    });
  }
  mkdirSync(dirname(MANIFEST), { recursive: true });
  writeFileSync(
    MANIFEST,
    `// Generated by scripts/atlas.ts from src/assets/art. Don't edit.\nimport type { AtlasManifest } from '../../scripts/atlas';\n\nexport const ATLAS: AtlasManifest = ${JSON.stringify(manifest)};\n`,
  );
  const pages = Object.values(manifest.groups).flat();
  const pixels = pages.reduce((n, p) => n + p.width * p.height, 0);
  log(
    `atlas: ${files.length} SVGs into ${pages.length} sheets across ${Object.keys(manifest.groups).length} groups, ` +
      `${(bytes / 1e6).toFixed(1)} MB of PNG, ${((pixels * 4) / 1e6).toFixed(0)} MB of texture memory, in ${((performance.now() - started) / 1000).toFixed(1)}s`,
  );
}

