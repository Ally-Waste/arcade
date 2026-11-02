import * as Phaser from 'phaser';

import { audio } from '../audio';
import { RARITY_COLORS, RARITY_NAMES } from '../content/items';
import type { Rarity } from '../engine/types';
import type { GameScene } from './game-scene';
import { frameOf } from '../ui/atlas';
import { COLORS, HEIGHT, WIDTH } from '../ui/theme';
import { art, button, panel, text } from '../ui/widgets';

const Y = 46;
const SIZE = 60;

// The help, sound and music buttons that sit above every other scene, and the help sheet.
// H opens help; M and N toggle music and sound.
export class AudioUiScene extends Phaser.Scene {
  private musicIcon!: Phaser.GameObjects.Image;
  private sfxIcon!: Phaser.GameObjects.Image;
  private help?: Phaser.GameObjects.Container;
  private menu?: Phaser.GameObjects.Container;

  constructor() {
    super('audio-ui');
  }

  // The game pauses and ignores world clicks while the help sheet or the menu is up.
  get helpOpen(): boolean {
    return !!this.help || !!this.menu;
  }

  create() {
    this.iconButton(WIDTH - 182, 'ui/icons/help', 'How to play (H)', () => this.toggleHelp());
    this.sfxIcon = this.iconButton(WIDTH - 114, 'ui/icons/soundOn', 'Sound (N)', () => this.flip(() => audio.toggleSfx()));
    this.musicIcon = this.iconButton(WIDTH - 46, 'ui/icons/musicOn', 'Music (M)', () => this.flip(() => audio.toggleMusic()));
    const kb = this.input.keyboard;
    // Letter keys belong to the name field on the title screen.
    const hotkey = (fn: () => void) => () => {
      if (!this.scene.isActive('title')) fn();
    };
    kb?.on('keydown-M', hotkey(() => this.flip(() => audio.toggleMusic())));
    kb?.on('keydown-N', hotkey(() => this.flip(() => audio.toggleSfx())));
    kb?.on('keydown-H', hotkey(() => this.toggleHelp()));
    // In a game the HUD handles Esc (closing windows first, then this menu); elsewhere it closes help.
    kb?.on('keydown-ESC', () => {
      if (!this.scene.isActive('hud') && this.help) this.toggleHelp();
    });
    this.redraw();
  }

  private iconButton(x: number, key: string, label: string, onClick: () => void) {
    const icon = art(this, x, Y, key, SIZE) as Phaser.GameObjects.Image;
    const tip = text(this, x, Y + 52, label, { size: 18, weight: 700, color: COLORS.white, stroke: COLORS.outline, strokeWidth: 4 }).setVisible(false);
    icon.setInteractive({ useHandCursor: true });
    icon.on('pointerover', () => {
      icon.setDisplaySize(SIZE * 1.08, SIZE * 1.08);
      tip.setVisible(true).setX(Math.min(x, WIDTH - tip.width / 2 - 8));
    });
    icon.on('pointerout', () => {
      icon.setDisplaySize(SIZE, SIZE);
      tip.setVisible(false);
    });
    icon.on('pointerdown', onClick);
    return icon;
  }

  private flip(onToggle: () => void) {
    onToggle();
    audio.sfx('click');
    this.redraw();
  }

  private redraw() {
    this.musicIcon.setTexture(...frameOf(audio.prefs.music ? 'ui/icons/musicOn' : 'ui/icons/musicOff')).setDisplaySize(SIZE, SIZE);
    this.sfxIcon.setTexture(...frameOf(audio.prefs.sfx ? 'ui/icons/soundOn' : 'ui/icons/soundOff')).setDisplaySize(SIZE, SIZE);
  }

  // Esc in a game: close help or the menu if one is up, otherwise open the menu.
  escape() {
    if (this.help) return this.toggleHelp();
    this.toggleMenu();
  }

  private toggleMenu() {
    audio.sfx('click');
    if (this.menu) {
      this.menu.destroy();
      this.menu = undefined;
      return;
    }
    this.scene.bringToTop();
    const w = 620;
    const h = 380;
    const y0 = HEIGHT / 2 - h / 2 - 40;
    const shade = this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, COLORS.night, 0.55).setInteractive();
    shade.on('pointerdown', () => this.toggleMenu());
    const c = this.add.container(0, 0, [shade, panel(this, WIDTH / 2, y0 + h / 2, w, h).setInteractive()]).setDepth(10);
    c.add(text(this, WIDTH / 2, y0 + 56, 'Paused', { display: true, size: 46, color: COLORS.ink, stroke: COLORS.cream, shadow: false }));
    c.add(button(this, WIDTH / 2, y0 + 160, 420, 80, 'Back to work', () => this.toggleMenu(), { size: 30 }));
    c.add(button(this, WIDTH / 2, y0 + 262, 420, 80, 'Exit', () => {
      this.toggleMenu();
      (this.scene.get('game') as GameScene).quitToTitle();
    }, { size: 30, color: 'orange' }));
    c.add(text(this, WIDTH / 2, y0 + h - 48, 'Progress saved automatically', { size: 20, weight: 600, color: COLORS.muted }));
    this.menu = c;
  }

  private toggleHelp() {
    audio.sfx('click');
    if (this.help) {
      this.help.destroy();
      this.help = undefined;
      return;
    }
    // Over whatever scene is showing, the title screen included.
    this.scene.bringToTop();
    const w = 1500;
    const h = 860;
    const x0 = WIDTH / 2 - w / 2;
    const y0 = HEIGHT / 2 - h / 2 - 10;
    const shade = this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, COLORS.night, 0.55).setInteractive();
    shade.on('pointerdown', () => this.toggleHelp());
    const c = this.add.container(0, 0, [shade, panel(this, WIDTH / 2, y0 + h / 2, w, h).setInteractive()]).setDepth(10);
    c.add(text(this, WIDTH / 2, y0 + 50, 'How to Play', { display: true, size: 46, color: COLORS.ink, stroke: COLORS.cream, shadow: false }));

    const heading = (x: number, y: number, value: string) => c.add(text(this, x, y, value, { display: true, size: 32, color: COLORS.allyGreenDark, stroke: COLORS.cream, shadow: false, originX: 0 }));
    const row = (x: number, y: number, key: string, what: string, keyWidth: number) => {
      c.add(text(this, x, y, key, { size: 23, weight: 700, color: COLORS.ink, originX: 0, originY: 0 }));
      c.add(text(this, x + keyWidth, y, what, { size: 23, weight: 600, color: COLORS.muted, originX: 0, originY: 0, wrap: 640 - keyWidth, align: 'left' }));
    };

    const left = x0 + 60;
    heading(left, y0 + 130, 'Controls');
    const controls: [string, string][] = [
      ['Left click', 'Walk, attack, talk or pick up'],
      ['Hold left click', 'Keep walking or attacking'],
      ['Shift + click', 'Swing in place'],
      ['Right click', 'Use your selected skill'],
      ['Q  W  E  R', 'Use a skill'],
      ['1  2  3  4', 'Water, coffee, sports drink, radio'],
      ['I', 'Gear, pockets and stats'],
      ['T', 'Skill trees'],
      ['J', 'Jobs from the townspeople'],
      ['Tab', 'Map of this place'],
      ['H', 'This help'],
      ['Esc', 'Close windows, or open the menu'],
      ['M  /  N', 'Music / sound on or off'],
    ];
    controls.forEach(([k, v], i) => row(left, y0 + 168 + i * 47, k, v, 210));

    const right = x0 + 790;
    heading(right, y0 + 130, 'What things mean');
    const items: [string, string, string][] = [
      ['items/waterBottle', 'Water Bottle', 'Refills Pep, your life.'],
      ['items/coffeeThermos', 'Coffee Thermos', 'Refills Hustle, which skills use.'],
      ['items/sportsDrink', 'Sports Drink', 'A bit of both.'],
      ['items/dispatchRadio', 'Dispatch Radio', 'A ride to HQ, and back to the same spot.'],
      ['icons/acorn', 'Acorns', 'Money for Fleet & Safety and the Kitchen.'],
    ];
    items.forEach(([key, name, what], i) => {
      const y = y0 + 196 + i * 60;
      c.add(art(this, right + 26, y, key, 54));
      c.add(text(this, right + 70, y - 26, name, { size: 23, weight: 700, color: COLORS.ink, originX: 0, originY: 0 }));
      c.add(text(this, right + 70, y + 2, what, { size: 21, weight: 600, color: COLORS.muted, originX: 0, originY: 0 }));
    });

    // Gear colors get a row of their own under the label, spaced by each name's width.
    const gearY = y0 + 490;
    c.add(text(this, right, gearY, 'Gear colors', { size: 23, weight: 700, color: COLORS.ink, originX: 0, originY: 0 }));
    let chipX = right;
    for (const r of ['basic', 'upgraded', 'heavyDuty', 'legendary'] as Rarity[]) {
      c.add(this.add.circle(chipX + 11, gearY + 52, 11, RARITY_COLORS[r]).setStrokeStyle(3, COLORS.outline));
      const label = text(this, chipX + 30, gearY + 40, RARITY_NAMES[r], { size: 20, weight: 700, color: COLORS.muted, originX: 0, originY: 0 });
      c.add(label);
      chipX += 30 + label.width + 26;
    }
    const marks: [string, string][] = [
      ['! and ?', 'A new job, or a thank-you, waiting'],
      ['Colored glow', 'Champion trash: tough, better loot'],
      ['Gold ring', 'A boss: clean it up to finish a job'],
      ['Beacon', 'Light it, then ride between them'],
    ];
    marks.forEach(([k, v], i) => row(right, gearY + 92 + i * 46, k, v, 165));

    c.add(button(this, WIDTH / 2, y0 + h - 58, 300, 72, 'Got it!', () => this.toggleHelp(), { size: 30 }));
    this.help = c;
  }
}
