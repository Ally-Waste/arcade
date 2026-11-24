import * as Phaser from 'phaser';

import { audio } from '../audio';
import { frameOf, hasArt } from './atlas';
import { BODY_FONT, COLORS, DISPLAY_FONT, hex } from './theme';

type Scene = Phaser.Scene;

export interface TextOptions {
  size?: number;
  color?: number;
  display?: boolean;
  weight?: 500 | 600 | 700;
  stroke?: number;
  strokeWidth?: number;
  wrap?: number;
  align?: 'left' | 'center' | 'right';
  originX?: number;
  originY?: number;
  shadow?: boolean;
}

// Display text (Lilita One) is white with a dark outline by default, like a card game's titles and numbers.
export function text(scene: Scene, x: number, y: number, value: string, opts: TextOptions = {}) {
  const display = opts.display ?? false;
  const stroke = opts.stroke ?? (display ? COLORS.outline : undefined);
  const t = scene.add
    .text(x, y, value, {
      fontFamily: display ? DISPLAY_FONT : BODY_FONT,
      fontSize: `${opts.size ?? 24}px`,
      fontStyle: display ? 'normal' : String(opts.weight ?? 600),
      color: hex(opts.color ?? (display ? COLORS.white : COLORS.ink)),
      align: opts.align ?? 'center',
      wordWrap: opts.wrap ? { width: opts.wrap, useAdvancedWrap: true } : undefined,
      stroke: stroke !== undefined ? hex(stroke) : undefined,
      strokeThickness: stroke !== undefined ? (opts.strokeWidth ?? Math.max(4, Math.round((opts.size ?? 24) / 6))) : 0,
    })
    .setOrigin(opts.originX ?? 0.5, opts.originY ?? 0.5);
  if (opts.shadow ?? display) t.setShadow(0, 4, 'rgba(0,0,0,0.35)', 0, true, false);
  return t;
}

// Draws the SVG sprite, or a labeled placeholder if that art hasn't been made yet.
export function art(scene: Scene, x: number, y: number, key: string, width: number, height?: number) {
  if (hasArt(scene, key)) {
    const img = scene.add.image(x, y, ...frameOf(key));
    if (height === undefined) img.setScale(width / img.width);
    else img.setDisplaySize(width, height);
    return img;
  }
  const h = height ?? width;
  return scene.add.rectangle(x, y, width, h, 0xd6d3cc).setStrokeStyle(3, COLORS.outline);
}

export type ButtonColor = 'green' | 'orange' | 'gray';

export interface ButtonOptions {
  color?: ButtonColor;
  size?: number;
  disabled?: boolean;
}

export function button(
  scene: Scene,
  x: number,
  y: number,
  width: number,
  height: number,
  label: string,
  onClick: () => void,
  opts: ButtonOptions = {},
): Phaser.GameObjects.Container {
  const color = opts.disabled ? 'gray' : (opts.color ?? 'green');
  const key = `ui/button-${color}`;
  const bg = hasArt(scene, key)
    ? scene.add.nineslice(0, 0, ...frameOf(key), width, height, 40, 40, 40, 40)
    : scene.add.rectangle(0, 0, width, height, COLORS.allyGreen).setStrokeStyle(4, COLORS.outline);
  const caption = text(scene, 0, -3, label, {
    display: true,
    size: opts.size ?? Math.round(height * 0.38),
    color: opts.disabled ? 0xd9d4cc : COLORS.white,
    wrap: width > 100 ? width - 30 : undefined,
  });
  const container = scene.add.container(x, y, [bg, caption]);
  container.setSize(width, height);
  if (!opts.disabled) {
    bg.setInteractive({ useHandCursor: true });
    bg.on('pointerover', () => scene.tweens.add({ targets: container, scale: 1.05, duration: 90 }));
    bg.on('pointerout', () => scene.tweens.add({ targets: container, scale: 1, duration: 90 }));
    bg.on('pointerdown', () => {
      audio.sfx('click');
      scene.tweens.add({ targets: container, scale: 0.95, duration: 60, yoyo: true });
      onClick();
    });
  }
  return container;
}

export function panel(scene: Scene, x: number, y: number, width: number, height: number) {
  if (hasArt(scene, 'ui/panel')) {
    return scene.add.nineslice(x, y, ...frameOf('ui/panel'), width, height, 48, 48, 48, 48);
  }
  return scene.add.rectangle(x, y, width, height, COLORS.cream).setStrokeStyle(6, COLORS.outline);
}

export function ribbon(scene: Scene, x: number, y: number, width: number, label: string, size = 44) {
  const parts: Phaser.GameObjects.GameObject[] = [];
  if (hasArt(scene, 'ui/ribbon')) {
    parts.push(scene.add.nineslice(0, 0, ...frameOf('ui/ribbon'), width, 120, 150, 150, 0, 0));
  } else {
    parts.push(scene.add.rectangle(0, 0, width, 90, COLORS.allyGreen).setStrokeStyle(6, COLORS.outline));
  }
  parts.push(text(scene, 0, -8, label, { display: true, size }));
  return scene.add.container(x, y, parts);
}

// A framed bar with an animated fill. Used for Pep and Mess.
export class Bar extends Phaser.GameObjects.Container {
  private fill: Phaser.GameObjects.Graphics;
  private label: Phaser.GameObjects.Text;
  private shown = 0;
  private max = 1;

  constructor(
    scene: Scene,
    x: number,
    y: number,
    private barWidth: number,
    private color: number,
    private shade: number,
    private format: (value: number, max: number) => string = (v, m) => `${v}/${m}`,
  ) {
    super(scene, x, y);
    const height = 48;
    const frame = hasArt(scene, 'ui/bar-frame')
      ? scene.add.nineslice(0, 0, ...frameOf('ui/bar-frame'), barWidth, height, 24, 24, 20, 20)
      : scene.add.rectangle(0, 0, barWidth, height, 0x3a2a1e).setStrokeStyle(4, COLORS.outline);
    this.fill = scene.add.graphics();
    this.label = text(scene, 0, -1, '', { display: true, size: 26 });
    this.add([frame, this.fill, this.label]);
    scene.add.existing(this);
  }

  setValue(value: number, max: number, animate = true) {
    this.max = max;
    this.label.setText(this.format(value, max));
    const from = { v: this.shown };
    if (!animate) {
      this.shown = value;
      this.draw();
      return this;
    }
    this.scene.tweens.add({
      targets: from,
      v: value,
      duration: 350,
      ease: 'Cubic.easeOut',
      onUpdate: () => {
        this.shown = from.v;
        this.draw();
      },
    });
    return this;
  }

  private draw() {
    const trackW = this.barWidth - 20;
    const ratio = this.max > 0 ? Phaser.Math.Clamp(this.shown / this.max, 0, 1) : 0;
    const w = Math.max(0, trackW * ratio);
    this.fill.clear();
    if (w <= 0) return;
    const left = -trackW / 2;
    this.fill.fillStyle(this.shade, 1);
    this.fill.fillRoundedRect(left, -14, w, 28, Math.min(14, w / 2));
    this.fill.fillStyle(this.color, 1);
    this.fill.fillRoundedRect(left, -14, w, 18, Math.min(9, w / 2));
    this.fill.fillStyle(0xffffff, 0.3);
    this.fill.fillRoundedRect(left + 6, -11, Math.max(0, w - 12), 5, 2);
  }
}

export function badge(scene: Scene, x: number, y: number, iconKey: string, value: string, size = 64) {
  const icon = art(scene, 0, 0, iconKey, size);
  const label = text(scene, 0, 2, value, { display: true, size: Math.round(size * 0.45) });
  return scene.add.container(x, y, [icon, label]);
}

export function stars(scene: Scene, x: number, y: number, count: number, size = 56) {
  const parts = [0, 1, 2].map((i) =>
    art(scene, (i - 1) * size * 1.05, i === 1 ? -size * 0.15 : 0, i < count ? 'icons/star' : 'icons/star-empty', size),
  );
  return scene.add.container(x, y, parts);
}

export function floatText(scene: Scene, x: number, y: number, value: string, color: number, size = 56) {
  const t = text(scene, x, y, value, { display: true, size, color, strokeWidth: 8 });
  t.setDepth(200000).setScale(0.3);
  scene.tweens.add({ targets: t, scale: 1, duration: 180, ease: 'Back.easeOut' });
  scene.tweens.add({
    targets: t,
    y: y - 90,
    alpha: 0,
    delay: 450,
    duration: 700,
    ease: 'Cubic.easeIn',
    onComplete: () => t.destroy(),
  });
}

export function sparkle(scene: Scene, x: number, y: number, tint: number[], quantity = 18) {
  if (!scene.textures.exists('fx/spark')) return;
  const emitter = scene.add.particles(x, y, 'fx/spark', {
    speed: { min: 180, max: 520 },
    angle: { min: 0, max: 360 },
    lifespan: { min: 350, max: 750 },
    scale: { start: 1.1, end: 0 },
    gravityY: 500,
    tint,
    emitting: false,
  });
  emitter.setDepth(200000);
  emitter.explode(quantity);
  scene.time.delayedCall(900, () => emitter.destroy());
}

// DisplayList.removeAll only detaches objects. Destroy them so old buttons stop taking input.
export function clearScene(scene: Scene) {
  for (const child of [...scene.children.list]) child.destroy();
}

export function shade(scene: Scene, alpha = 0.7) {
  return scene.add
    .rectangle(scene.scale.width / 2, scene.scale.height / 2, scene.scale.width, scene.scale.height, COLORS.night, alpha)
    .setInteractive();
}
