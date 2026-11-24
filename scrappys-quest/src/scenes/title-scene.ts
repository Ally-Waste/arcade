import * as Phaser from 'phaser';

import { audio } from '../audio';
import { CLASSES } from '../content/classes';
import { newCharacter } from '../engine/character';
import type { Actor, Character, ClassId } from '../engine/types';
import { createWorld } from '../engine/world';
import { deleteCharacter, loadCharacters } from '../save';
import { session } from '../session';
import { poseFor } from '../ui/animate';
import { frameOf, hasArt, loadGroups } from '../ui/atlas';
import { RigSprite } from '../ui/rig-sprite';
import { COLORS, HEIGHT, WIDTH } from '../ui/theme';
import { art, button, clearScene, panel, text } from '../ui/widgets';

const DEFAULT_NAMES: Record<ClassId, string> = { valet: 'Scrappy', tech: 'Chip' };

// Character select: continue a saved squirrel, or make a new one.
export class TitleScene extends Phaser.Scene {
  private previews: { rig: RigSprite; fake: Actor }[] = [];
  private mode: 'list' | 'new' = 'list';
  private pick: ClassId = 'valet';
  private name = DEFAULT_NAMES.valet;
  private nameText?: Phaser.GameObjects.Text;

  constructor() {
    super('title');
  }

  create() {
    this.mode = loadCharacters().length ? 'list' : 'new';
    audio.music('title');
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => this.onKey(e));
    this.events.once('shutdown', () => this.input.keyboard?.removeAllListeners());
    // The backdrop borrows Maple Court's props.
    loadGroups(this, ['maple'], () => this.draw());
  }

  private backdrop() {
    this.previews = [];
    if (hasArt(this, 'tiles/grass')) this.add.tileSprite(0, 0, WIDTH, HEIGHT, ...frameOf('tiles/grass')).setOrigin(0, 0);
    const props: [string, number, number][] = [
      ['props/maple/apartmentBlock', 300, 330],
      ['props/maple/oakTree', 80, 420],
      ['props/maple/roundTree', 1840, 430],
      ['props/town/parkedTruck', 1600, 360],
      ['props/maple/hedge', 620, 380],
      ['props/maple/streetLamp', 1300, 340],
    ];
    for (const [key, x, y] of props) if (hasArt(this, key)) this.add.image(x, y, ...frameOf(key)).setOrigin(0.5, 1);
    this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, COLORS.night, 0.35);
    const title = text(this, WIDTH / 2, 120, "Scrappy's Quest", { display: true, size: 116, strokeWidth: 16 });
    this.tweens.add({ targets: title, scale: 1.02, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    text(this, WIDTH / 2, 215, 'AN ALLY WASTE ADVENTURE', { display: true, size: 36, color: COLORS.allyGreenLight });
  }

  private draw() {
    clearScene(this);
    this.backdrop();
    if (this.mode === 'list') this.drawList();
    else this.drawNew();
  }

  private drawList() {
    const chars = loadCharacters();
    text(this, WIDTH / 2, 300, 'Pick your squirrel', { display: true, size: 40 });
    chars.slice(0, 6).forEach((c, i) => {
      const x = WIDTH / 2 + ((i % 3) - 1) * 480;
      const y = 470 + Math.floor(i / 3) * 280;
      const card = this.add.container(x, y);
      card.add(panel(this, 0, 0, 440, 240));
      card.add(art(this, -130, 0, CLASSES[c.classId].portrait, 150));
      card.add(text(this, 60, -70, c.name, { display: true, size: 40, color: COLORS.ink, stroke: COLORS.cream, shadow: false }));
      card.add(text(this, 60, -20, `Level ${c.level} ${CLASSES[c.classId].name}`, { size: 24, weight: 700, color: COLORS.muted }));
      card.add(button(this, 60, 40, 220, 64, 'Continue', () => this.start(c, i, 'normal'), { size: 26 }));
      if (c.overtimeUnlocked) card.add(button(this, 60, 100, 220, 52, 'Overtime', () => this.start(c, i, 'overtime'), { size: 22, color: 'orange' }));
      card.add(button(this, 196, -92, 44, 44, 'X', () => {
        deleteCharacter(i);
        this.draw();
      }, { size: 20, color: 'gray' }));
    });
    if (chars.length < 6) button(this, WIDTH / 2, HEIGHT - 110, 420, 96, 'New Squirrel', () => {
      this.mode = 'new';
      this.draw();
    }, { size: 40, color: 'orange' });
  }

  private drawNew() {
    text(this, WIDTH / 2, 290, 'Choose a class', { display: true, size: 40 });
    (['valet', 'tech'] as ClassId[]).forEach((id, i) => {
      const def = CLASSES[id];
      const x = WIDTH / 2 + (i === 0 ? -380 : 380);
      const y = 590;
      const chosen = this.pick === id;
      const card = panel(this, x, y, 640, 500);
      card.setInteractive({ useHandCursor: true });
      card.on('pointerdown', () => {
        this.pick = id;
        this.name = DEFAULT_NAMES[id];
        audio.sfx('click');
        this.draw();
      });
      if (chosen) this.add.rectangle(x, y, 650, 510).setStrokeStyle(10, COLORS.hazardYellow);
      text(this, x, y - 200, def.name, { display: true, size: 58 });
      text(this, x + 130, y - 40, def.blurb, { size: 26, weight: 600, wrap: 300, color: COLORS.ink });
      text(this, x + 130, y + 120, def.trees.join(' · '), { size: 22, weight: 700, color: COLORS.allyGreenDark, wrap: 300 });
      const rig = new RigSprite(this, x - 150, y + 190, def.rig, 0.62, 1);
      const fake = { state: 'idle', stateTime: i, id: i, buffs: {}, action: undefined } as unknown as Actor;
      this.previews.push({ rig, fake });
    });
    this.add.rectangle(WIDTH / 2, HEIGHT - 120, 520, 76, 0xfbf3e0).setStrokeStyle(6, COLORS.outline);
    this.nameText = text(this, WIDTH / 2, HEIGHT - 120, this.name, { display: true, size: 40, color: COLORS.ink, stroke: COLORS.cream, shadow: false });
    text(this, WIDTH / 2, HEIGHT - 180, 'Name (type to change)', { size: 22, weight: 700, color: COLORS.white, stroke: COLORS.outline, strokeWidth: 4 });
    button(this, WIDTH / 2 + 460, HEIGHT - 120, 300, 90, "Let's Roll!", () => this.create_(), { size: 36 });
    if (loadCharacters().length) button(this, WIDTH / 2 - 460, HEIGHT - 120, 220, 80, 'Back', () => {
      this.mode = 'list';
      this.draw();
    }, { size: 30, color: 'gray' });
  }

  private onKey(e: KeyboardEvent) {
    if (this.mode !== 'new') return;
    if (e.key === 'Enter') return this.create_();
    if (e.key === 'Backspace') this.name = this.name.slice(0, -1);
    else if (e.key.length === 1 && /[\w '-]/.test(e.key) && this.name.length < 14) this.name += e.key;
    else return;
    this.nameText?.setText(this.name || ' ');
  }

  private create_() {
    const c = newCharacter(this.pick, this.name.trim() || DEFAULT_NAMES[this.pick]);
    this.start(c, -1, 'normal');
  }

  private start(c: Character, slot: number, difficulty: Character['difficulty']) {
    c.difficulty = difficulty;
    session.character = c;
    session.slot = slot;
    session.world = createWorld(c, Date.now() | 0);
    audio.sfx('go');
    this.cameras.main.fadeOut(300, 27, 35, 64);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('game'));
  }

  update(_t: number, delta: number) {
    for (const p of this.previews) {
      if (!p.rig.active) continue;
      p.fake.stateTime += delta / 1000;
      p.rig.pose(poseFor(p.fake, true));
    }
  }
}
