import * as Phaser from 'phaser';

import { GEAR_PARTS, RIGS, type Rig, frameOf, hasArt } from './atlas';

export interface PartPose {
  rot?: number;
  dx?: number;
  dy?: number;
  sx?: number;
  sy?: number;
}

// A pose, written as if the art faces right. Angles are degrees, positive is clockwise.
export interface Pose {
  root?: PartPose;
  parts?: Record<string, PartPose>;
  // Shows the hurt face or head in place of the normal one.
  hurt?: boolean;
}

const ALTERNATES: Record<string, string> = { head: 'headHurt', face: 'faceHurt' };

// A character built from its rig's parts, posed every frame by the battle animator.
export class RigSprite extends Phaser.GameObjects.Container {
  readonly rig: Rig;
  private figure: Phaser.GameObjects.Container;
  private images = new Map<string, Phaser.GameObjects.Image>();
  private base = new Map<string, { x: number; y: number }>();
  // +1 when the art is drawn facing right (heroes), -1 for left-facing art (enemies).
  private artFacing: 1 | -1;
  private baseScale: number;
  // -1 when the art is mirrored to face the other way.
  private flip: 1 | -1 = 1;
  private baseTint?: number;
  private baseTintMode: Phaser.TintModes = Phaser.TintModes.MULTIPLY;
  private flashing = false;
  // Gear images riding on each body part.
  private gear = new Map<string, Phaser.GameObjects.Image[]>();
  private gearIds: string[] = [];

  constructor(scene: Phaser.Scene, x: number, y: number, rigId: string, scale: number, artFacing: 1 | -1) {
    super(scene, x, y);
    const rig = RIGS.get(rigId);
    if (!rig) throw new Error(`Missing rig ${rigId}`);
    this.rig = rig;
    this.artFacing = artFacing;
    this.baseScale = scale;
    this.figure = scene.add.container(0, 0);
    for (const part of rig.parts) {
      if (!hasArt(scene, part.key)) continue;
      const img = scene.add.image(part.pivotX - rig.groundX, part.pivotY - rig.groundY, ...frameOf(part.key));
      img.setOrigin((part.pivotX - part.x) / part.width, (part.pivotY - part.y) / part.height);
      this.images.set(part.name, img);
      this.base.set(part.name, { x: img.x, y: img.y });
      this.figure.add(img);
    }
    this.add(this.figure);
    this.figure.setScale(scale);
    scene.add.existing(this);
    this.setFacing(artFacing);
  }

  has(part: string) {
    return this.images.has(part);
  }

  // Dresses the character in these gear pieces (by gear id), replacing what was on before.
  setGear(ids: string[]) {
    if (ids.join() === this.gearIds.join()) return;
    this.gearIds = [...ids];
    for (const list of this.gear.values()) for (const img of list) img.destroy();
    this.gear.clear();
    for (const id of ids) {
      for (const part of GEAR_PARTS.get(id) ?? []) {
        const host = this.images.get(part.name);
        if (!host || !hasArt(this.scene, part.key)) continue;
        const img = this.scene.add.image(host.x, host.y, ...frameOf(part.key));
        img.setOrigin((part.pivotX - part.x) / part.width, (part.pivotY - part.y) / part.height);
        const index = this.figure.getIndex(host);
        this.figure.addAt(img, part.layer === 'below' ? index : index + 1);
        const list = this.gear.get(part.name) ?? [];
        list.push(img);
        this.gear.set(part.name, list);
        // A hurt head wears the same hat.
        if (part.name === 'head' && this.images.has('headHurt')) {
          const hurtHost = this.images.get('headHurt') as Phaser.GameObjects.Image;
          const hurt = this.scene.add.image(hurtHost.x, hurtHost.y, ...frameOf(part.key)).setOrigin(img.originX, img.originY);
          this.figure.addAt(hurt, this.figure.getIndex(hurtHost) + 1);
          const hl = this.gear.get('headHurt') ?? [];
          hl.push(hurt);
          this.gear.set('headHurt', hl);
        }
      }
    }
    if (this.baseTint !== undefined) this.tint(this.baseTint, this.baseTintMode);
  }

  setFacing(facing: 1 | -1) {
    this.flip = facing === this.artFacing ? 1 : -1;
    this.figure.scaleX = Math.abs(this.figure.scaleX) * this.flip;
  }

  // Applies a pose written for right-facing art; left-facing art gets it mirrored.
  pose(pose: Pose) {
    const m = this.artFacing;
    const root = pose.root ?? {};
    const flip = this.flip;
    this.figure.setPosition((root.dx ?? 0) * m * flip, root.dy ?? 0);
    this.figure.setAngle((root.rot ?? 0) * m * flip);
    this.figure.scaleX = this.baseScale * (root.sx ?? 1) * flip;
    this.figure.scaleY = this.baseScale * (root.sy ?? 1);

    for (const [name, img] of this.images) {
      const p = pose.parts?.[name] ?? {};
      const base = this.base.get(name) ?? { x: 0, y: 0 };
      img.setPosition(base.x + (p.dx ?? 0) * m, base.y + (p.dy ?? 0));
      img.setAngle((p.rot ?? 0) * m);
      img.setScale(p.sx ?? 1, p.sy ?? 1);
      for (const g of this.gear.get(name) ?? []) {
        g.setPosition(img.x, img.y);
        g.setAngle(img.angle);
        g.setScale(img.scaleX, img.scaleY);
      }
    }
    for (const [normal, hurtName] of Object.entries(ALTERNATES)) {
      const hurtImg = this.images.get(hurtName);
      if (!hurtImg) continue;
      this.images.get(normal)?.setVisible(!pose.hurt);
      hurtImg.setVisible(!!pose.hurt);
      for (const g of this.gear.get(normal) ?? []) g.setVisible(!pose.hurt);
      for (const g of this.gear.get(hurtName) ?? []) g.setVisible(!!pose.hurt);
    }
  }

  flash(color = 0xffffff, ms = 80) {
    this.flashing = true;
    for (const img of this.allImages()) img.setTint(color).setTintMode(Phaser.TintModes.FILL);
    this.scene.time.delayedCall(ms, () => {
      this.flashing = false;
      this.tint(this.baseTint, this.baseTintMode);
    });
  }

  // A lasting color wash (the Golden Grabber's rainbow), or undefined to clear it.
  tint(color: number | undefined, mode: Phaser.TintModes = Phaser.TintModes.MULTIPLY) {
    this.baseTint = color;
    this.baseTintMode = mode;
    if (this.flashing) return;
    for (const img of this.allImages()) {
      if (color === undefined) img.clearTint();
      else img.setTint(color).setTintMode(mode);
    }
  }

  private allImages(): Phaser.GameObjects.Image[] {
    return [...this.images.values(), ...[...this.gear.values()].flat()];
  }

  // The rig's on-screen height, for placing health bars and hit sparks.
  get figureHeight(): number {
    return this.rig.groundY * this.baseScale * 0.85;
  }
}
