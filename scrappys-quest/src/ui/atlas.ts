import type * as Phaser from 'phaser';

import type { Rig, RigPart } from '../../scripts/atlas';
import { ATLAS } from '../generated/atlas';

// All art is baked into packed sheets by scripts/atlas.ts, in groups: core art loads at boot,
// and each zone loads the groups its props and monsters need (the rest are let go). A frame is
// named by its art key, like "props/maple/oakTree" or "rig/bagGrunt/head".

export type { Rig, RigPart };

export const RIGS = new Map<string, Rig>(Object.entries(ATLAS.rigs));
// Gear overlays, split like rigs; keyed by gear id.
export const GEAR_PARTS = new Map<string, RigPart[]>(Object.entries(ATLAS.gear));

const pageKey = (group: string, index: number) => `atlas/${group}/${index}`;
const PAGE_OF = new Map<string, string>();
const GROUP_OF = new Map<string, string>();
for (const [group, pages] of Object.entries(ATLAS.groups)) {
  pages.forEach((page, i) => {
    for (const key of Object.keys(page.frames)) {
      PAGE_OF.set(key, pageKey(group, i));
      GROUP_OF.set(key, group);
    }
  });
}

// The texture and frame to draw an art key with. Textures made at runtime pass through.
export function frameOf(key: string): [string, string | undefined] {
  const page = PAGE_OF.get(key);
  return page ? [page, key] : [key, undefined];
}

export function hasArt(scene: Phaser.Scene, key: string): boolean {
  const [texture, frame] = frameOf(key);
  return scene.textures.exists(texture) && (!frame || scene.textures.get(texture).has(frame));
}

export function groupOf(key: string): string | undefined {
  return GROUP_OF.get(key);
}

export function rigGroup(rigId: string): string | undefined {
  const part = RIGS.get(rigId)?.parts[0];
  return part && GROUP_OF.get(part.key);
}

// Queues the sheets of any of these groups not yet loaded. Returns true when something was queued.
function queue(scene: Phaser.Scene, groups: Iterable<string>): boolean {
  let queued = false;
  for (const group of groups) {
    (ATLAS.groups[group] ?? []).forEach((page, i) => {
      const key = pageKey(group, i);
      if (scene.textures.exists(key)) return;
      scene.textures.once(`addtexture-${key}`, () => {
        const texture = scene.textures.get(key);
        for (const [name, [x, y, w, h]] of Object.entries(page.frames)) texture.add(name, 0, x, y, w, h);
      });
      scene.load.image(key, page.url);
      queued = true;
    });
  }
  return queued;
}

// For a scene's preload: its loader runs the queued sheets before create.
export function preloadGroups(scene: Phaser.Scene, groups: Iterable<string>) {
  queue(scene, groups);
}

// Loads these groups, then calls done (right away when they're already in).
export function loadGroups(scene: Phaser.Scene, groups: Iterable<string>, done: () => void) {
  if (!queue(scene, groups)) return done();
  scene.load.once('complete', done);
  scene.load.start();
}

// Frees every group's sheets except core and the ones kept.
export function releaseGroups(scene: Phaser.Scene, keep: Set<string>) {
  for (const [group, pages] of Object.entries(ATLAS.groups)) {
    if (group === 'core' || keep.has(group)) continue;
    pages.forEach((_, i) => {
      const key = pageKey(group, i);
      if (scene.textures.exists(key)) scene.textures.remove(key);
    });
  }
}
