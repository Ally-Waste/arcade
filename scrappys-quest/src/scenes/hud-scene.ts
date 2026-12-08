import * as Phaser from 'phaser';

import { audio } from '../audio';
import { CLASSES, MAX_LEVEL, xpToNext } from '../content/classes';
import { BELT_ORDER, CONSUMABLES, GEAR_BY_ID, LEGENDARIES, RARITY_COLORS, RARITY_NAMES, STAT_LABELS } from '../content/items';
import { MAX_RANK, TIER_LEVELS, classSkills, skillDef } from '../content/skills';
import { NPCS, linesFor, newsFor, titleFor } from '../content/npcs';
import { QUESTS, type QuestDef, zoneDef } from '../content/zones';
import { canLearn, compareGear, derive, learn, skillRank, spendStat } from '../engine/character';
import { acceptQuest, hero } from '../engine/combat';
import { beltFromInventory, buy, canWear, equipFromInventory, moveBetween, sell, unequip } from '../engine/inventory';
import { buyPrice, makeConsumable, sellValue } from '../engine/items';
import { SLOTS, TILE, type Item, type NpcRole, type Slot, type World, type WorldEvent } from '../engine/types';
import { drink } from '../engine/world';
import { session } from '../session';
import { hasArt } from '../ui/atlas';
import { COLORS, HEIGHT, WIDTH } from '../ui/theme';
import { art, button, panel, ribbon, text } from '../ui/widgets';
import type { AudioUiScene } from './audio-ui-scene';
import type { GameScene } from './game-scene';

const BAR_Y = HEIGHT - 180;
const SLOT_X = (i: number) => 540 + 120 * i;
const SLOT_Y = BAR_Y + 98;
// The right-click skill's slot sits between the level readout and the hotkeys.
const RIGHT_X = 418;
const KEYS = ['Q', 'W', 'E', 'R'];
const PEP_COLOR = 0xe2463c;
const HUSTLE_COLOR = 0xf59e0b;
// The experience bar covers the HUD's top strip between the two gauges, so panels never hide it.
const XP_X = 250;
const XP_W = WIDTH - 500;
const XP_Y = BAR_Y + 3;
const XP_H = 20;

type PanelId = 'gear' | 'skills' | 'map' | 'jobs' | 'talk' | 'shop' | 'stash' | 'waypoint';
// Panels that sit on the left; only one at a time.
const LEFT_PANELS: PanelId[] = ['skills', 'jobs', 'talk', 'shop', 'stash', 'waypoint'];

// One line of a tooltip: text, color, optional size and space above.
type TipLine = { t: string; color: number; size?: number; gap?: number };

const SLOT_NAMES: Record<Slot, string> = { weapon: 'Tool', head: 'Head', body: 'Body', hands: 'Hands', feet: 'Feet' };

export function itemArt(item: Item): string {
  const gear = GEAR_BY_ID[item.base];
  if (gear) return `icon/${gear.id}`;
  return CONSUMABLES[item.base]?.art ?? 'items/waterBottle';
}

export class HudScene extends Phaser.Scene {
  private world!: World;
  private pepFill!: Phaser.GameObjects.Graphics;
  private hustleFill!: Phaser.GameObjects.Graphics;
  private pepText!: Phaser.GameObjects.Text;
  private hustleText!: Phaser.GameObjects.Text;
  private xpFill!: Phaser.GameObjects.Graphics;
  private levelText!: Phaser.GameObjects.Text;
  private xpText!: Phaser.GameObjects.Text;
  private acornText!: Phaser.GameObjects.Text;
  private zoneText!: Phaser.GameObjects.Text;
  private slotIcons: (Phaser.GameObjects.Image | null)[] = [];
  private slotCounts: Phaser.GameObjects.Text[] = [];
  private cooldownShades: Phaser.GameObjects.Graphics[] = [];
  private selectRing!: Phaser.GameObjects.Rectangle;
  // The right-click skill's own slot, left of the hotkeys.
  private rightIcon?: Phaser.GameObjects.Image;
  private rightKey = '';
  private target!: Phaser.GameObjects.Container;
  private targetName!: Phaser.GameObjects.Text;
  private targetSub!: Phaser.GameObjects.Text;
  private targetFill!: Phaser.GameObjects.Graphics;
  private pointBadges: Phaser.GameObjects.Container[] = [];
  private messages: Phaser.GameObjects.Text[] = [];
  private openPanels = new Set<PanelId>();
  private panelLayer!: Phaser.GameObjects.Container;
  private tooltip?: Phaser.GameObjects.Container;
  private deathShade?: Phaser.GameObjects.Container;
  private lastNoHustle = 0;
  // The conversation on screen, and the job being offered in it, if any.
  private talk?: { role: NpcRole; heading: string; line: string; offer?: string };
  private gossip: Partial<Record<NpcRole, number>> = {};
  private shopKind: 'gear' | 'drinks' = 'gear';
  private slotKeys: string[] = [];
  typing = false;

  constructor() {
    super('hud');
  }

  private get game_(): GameScene {
    return this.scene.get('game') as GameScene;
  }

  create() {
    if (!session.world) return;
    this.world = session.world;
    this.openPanels.clear();
    this.messages = [];
    this.slotKeys = [];
    // A new game re-creates the scene, so drop the old game's objects.
    this.slotIcons = [];
    this.slotCounts = [];
    this.cooldownShades = [];
    this.pointBadges = [];
    this.buildBar();
    this.panelLayer = this.add.container(0, 0).setDepth(100);
    this.buildTarget();
    const kb = this.input.keyboard;
    kb?.on('keydown-I', () => this.toggle('gear'));
    kb?.on('keydown-C', () => this.toggle('gear'));
    kb?.on('keydown-T', () => this.toggle('skills'));
    kb?.on('keydown-S', () => this.toggle('skills'));
    kb?.on('keydown-TAB', (e: KeyboardEvent) => {
      e.preventDefault();
      this.toggle('map');
    });
    kb?.on('keydown-J', () => this.toggle('jobs'));
    kb?.on('keydown-ESC', () => {
      if (this.openPanels.size > 0) this.closeAll();
      else (this.scene.get('audio-ui') as AudioUiScene).escape();
    });
    this.game.events.on('world-event', this.onWorldEvent, this);
    this.events.once('shutdown', () => {
      this.game.events.off('world-event', this.onWorldEvent, this);
      kb?.removeAllListeners();
    });
  }

  // Is this screen point over the HUD (so the world shouldn't take the click)?
  blocks(x: number, y: number): boolean {
    if (y > BAR_Y) return true;
    for (const child of this.panelLayer.list) {
      const c = child as Phaser.GameObjects.Container & { panelBounds?: Phaser.Geom.Rectangle };
      if (c.panelBounds?.contains(x, y)) return true;
    }
    return false;
  }

  private buildBar() {
    art(this, WIDTH / 2, BAR_Y + 90, 'ui/hudBar', WIDTH, 180);
    const gauge = (x: number) => {
      const fill = this.add.graphics();
      const mask = this.make.graphics({}, false);
      mask.fillStyle(0xffffff);
      mask.fillCircle(x, BAR_Y + 98, 72);
      fill.setMask(mask.createGeometryMask());
      art(this, x, BAR_Y + 92, 'ui/gaugeFrame', 200, 200);
      return fill;
    };
    this.pepFill = gauge(120);
    this.hustleFill = gauge(WIDTH - 120);
    this.pepText = text(this, 120, BAR_Y + 100, '', { display: true, size: 28 });
    this.hustleText = text(this, WIDTH - 120, BAR_Y + 100, '', { display: true, size: 28 });
    text(this, 120, BAR_Y + 160, 'PEP', { display: true, size: 20, color: 0xffd0c8 });
    text(this, WIDTH - 120, BAR_Y + 160, 'HUSTLE', { display: true, size: 20, color: 0xffe2a8 });

    this.xpFill = this.add.graphics();
    this.xpText = text(this, WIDTH / 2, XP_Y + XP_H / 2 + 1, '', { display: true, size: 17, strokeWidth: 5 });
    this.levelText = text(this, 300, BAR_Y + 70, '', { display: true, size: 30 });
    this.acornText = text(this, 300, BAR_Y + 120, '', { display: true, size: 28, color: COLORS.gold });
    art(this, 238, BAR_Y + 120, 'icons/acorn', 36);
    this.zoneText = text(this, WIDTH / 2, 30, '', { display: true, size: 28 });

    this.selectRing = this.add.rectangle(0, SLOT_Y, 112, 112).setStrokeStyle(6, COLORS.hazardYellow).setVisible(false);
    // The right-click skill, like Diablo's skill button: click it to open the skill tree.
    art(this, RIGHT_X, SLOT_Y + 6, 'ui/itemSlot', 88);
    this.add.rectangle(RIGHT_X, SLOT_Y + 6, 88, 88).setStrokeStyle(4, COLORS.hazardYellow);
    text(this, RIGHT_X, SLOT_Y - 56, 'Right click', { display: true, size: 17, color: COLORS.hazardYellow, strokeWidth: 5 });
    const rightHit = this.add.rectangle(RIGHT_X, SLOT_Y + 6, 88, 88, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    rightHit.on('pointerdown', () => this.toggle('skills'));
    rightHit.on('pointerover', () => {
      const id = this.game_.selectedSkill;
      if (id) this.skillTooltip(id, RIGHT_X, SLOT_Y - 70, 'Right-click a skill in the skill tree (T) to change it.');
      else this.showTooltip([{ t: 'Right-click a skill in the skill tree (T) to put it here.', color: COLORS.white }], RIGHT_X, SLOT_Y - 60);
    });
    rightHit.on('pointerout', () => this.hideTooltip());
    for (let i = 0; i < 8; i++) {
      this.slotIcons.push(null);
      const hit = this.add.rectangle(SLOT_X(i), SLOT_Y, 104, 104, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerdown', (p: Phaser.Input.Pointer) => this.onSlot(i, p));
      hit.on('pointerover', () => this.slotTooltip(i));
      hit.on('pointerout', () => this.hideTooltip());
      const shade = this.add.graphics();
      this.cooldownShades.push(shade);
      text(this, SLOT_X(i) - 38, SLOT_Y - 38, i < 4 ? (KEYS[i] as string) : String(i - 3), { display: true, size: 20 });
      this.slotCounts.push(text(this, SLOT_X(i) + 36, SLOT_Y + 36, '', { display: true, size: 22 }));
    }
    // Menu buttons: a 2x2 block of icons between the belt and the Hustle gauge.
    const menus: [PanelId, string, string, number, number][] = [
      ['gear', 'Gear and stats', 'I', 0, 0],
      ['skills', 'Skills', 'T', 1, 0],
      ['jobs', 'Jobs', 'J', 0, 1],
      ['map', 'Map', 'Tab', 1, 1],
    ];
    for (const [id, label, key, col, row] of menus) {
      const x = 1548 + col * 74;
      const y = BAR_Y + 62 + row * 72;
      const icon = art(this, x, y, `ui/icons/${id}`, 64) as Phaser.GameObjects.Image;
      icon.setInteractive({ useHandCursor: true });
      icon.on('pointerdown', () => this.toggle(id));
      icon.on('pointerover', () => {
        icon.setDisplaySize(70, 70);
        this.showTooltip([{ t: `${label} (${key})`, color: COLORS.white }], x, y - 10);
      });
      icon.on('pointerout', () => {
        icon.setDisplaySize(64, 64);
        this.hideTooltip();
      });
      if (id === 'gear' || id === 'skills') {
        const dot = this.add.circle(x + 26, y - 26, 15, COLORS.orange).setStrokeStyle(3, COLORS.outline);
        const count = text(this, x + 26, y - 27, '', { display: true, size: 18 });
        this.pointBadges.push(this.add.container(0, 0, [dot, count]).setVisible(false));
      }
    }
  }

  private buildTarget() {
    this.targetName = text(this, 0, -28, '', { display: true, size: 30 });
    this.targetSub = text(this, 0, 26, '', { size: 20, weight: 700, color: 0xcfd6e8, stroke: COLORS.outline, strokeWidth: 4 });
    this.targetFill = this.add.graphics();
    const frame = this.add.rectangle(0, 0, 420, 22, 0x2a1c12, 0.8).setStrokeStyle(3, COLORS.outline);
    this.target = this.add.container(WIDTH / 2, 96, [frame, this.targetFill, this.targetName, this.targetSub]).setVisible(false);
  }

  private onSlot(i: number, p: Phaser.Input.Pointer) {
    const c = this.world.character;
    if (i < 4) {
      // Right-clicking a hotkey's skill puts it on right click; nothing else changes it.
      const skill = c.hotbar[i];
      if (skill && p.button === 2) {
        this.game_.selectedSkill = skill;
        audio.sfx('click');
      }
      return;
    }
    if (p.button === 0) drink(this.world, i - 4);
  }

  update() {
    if (!this.world) return;
    const w = this.world;
    const c = w.character;
    const h = hero(w);
    const d = derive(c);
    const fillGauge = (g: Phaser.GameObjects.Graphics, x: number, ratio: number, color: number) => {
      g.clear();
      const top = BAR_Y + 98 + 72 - 144 * Phaser.Math.Clamp(ratio, 0, 1);
      g.fillStyle(color, 1);
      g.fillRect(x - 72, top, 144, 200);
      g.fillStyle(0xffffff, 0.18);
      g.fillRect(x - 72, top, 144, 8);
    };
    fillGauge(this.pepFill, 120, h.hp / h.maxHp, PEP_COLOR);
    fillGauge(this.hustleFill, WIDTH - 120, w.hustle / d.maxHustle, HUSTLE_COLOR);
    this.pepText.setText(`${Math.ceil(h.hp)}`);
    this.hustleText.setText(`${Math.floor(w.hustle)}`);
    this.levelText.setText(`Level ${c.level}`);
    this.acornText.setText(`${c.acorns}`);
    this.zoneText.setText(w.zone.name);
    // Experience: a gold bar on a dark track with tenths marked, like Diablo's.
    const need = xpToNext(c.level);
    const fill = Math.round(XP_W * Math.min(1, c.xp / need));
    const g = this.xpFill.clear();
    g.fillStyle(COLORS.outline, 1).fillRoundedRect(XP_X - 4, XP_Y - 4, XP_W + 8, XP_H + 8, 13);
    g.fillStyle(0x1b2340, 1).fillRoundedRect(XP_X, XP_Y, XP_W, XP_H, 9);
    if (fill > 0) {
      g.fillStyle(COLORS.gold, 1).fillRoundedRect(XP_X, XP_Y, Math.max(XP_H, fill), XP_H, 9);
      g.fillStyle(0xffffff, 0.35).fillRoundedRect(XP_X + 6, XP_Y + 3, Math.max(0, fill - 12), 5, 3);
    }
    g.fillStyle(COLORS.outline, 0.45);
    for (let k = 1; k < 10; k++) g.fillRect(XP_X + (XP_W * k) / 10 - 1, XP_Y + 3, 2, XP_H - 6);
    this.xpText.setText(c.level >= MAX_LEVEL ? 'Max level' : `${c.xp.toLocaleString()} / ${need.toLocaleString()} XP`);

    // Skill and drink slots.
    for (let i = 0; i < 8; i++) {
      const skill = i < 4 ? c.hotbar[i] : null;
      const item = i >= 4 ? c.belt[i - 4] : null;
      const empty = i >= 4 && !item ? CONSUMABLES[BELT_ORDER[i - 4] as string]?.art : undefined;
      const key = skill ? `skills/${skill}` : item ? itemArt(item) : empty ? `empty:${empty}` : '';
      if (key !== this.slotKeys[i]) {
        this.slotKeys[i] = key;
        this.slotIcons[i]?.destroy();
        const artKey = empty ?? key;
        this.slotIcons[i] = artKey && hasArt(this, artKey) ? (art(this, SLOT_X(i), SLOT_Y, artKey, 84) as Phaser.GameObjects.Image) : null;
        if (empty) this.slotIcons[i]?.setAlpha(0.28);
        if (this.slotIcons[i]) this.children.moveBelow(this.slotIcons[i] as Phaser.GameObjects.Image, this.cooldownShades[i] as Phaser.GameObjects.Graphics);
      }
      (this.slotCounts[i] as Phaser.GameObjects.Text).setText(item && (item.count ?? 1) > 1 ? String(item.count) : '');
      const shade = this.cooldownShades[i] as Phaser.GameObjects.Graphics;
      shade.clear();
      if (skill) {
        const rank = skillRank(c, skill);
        const def = skillDef(skill);
        const cd = w.cooldowns[skill] ?? 0;
        const max = def.cooldown(rank);
        if (cd > 0 && max > 0) {
          shade.fillStyle(0x1b2340, 0.65);
          shade.fillRect(SLOT_X(i) - 48, SLOT_Y - 48, 96, 96 * (cd / max));
        } else if (def.kind !== 'passive' && w.hustle < def.cost(rank)) {
          shade.fillStyle(0x1b2340, 0.5);
          shade.fillRect(SLOT_X(i) - 48, SLOT_Y - 48, 96, 96);
        }
      }
    }
    this.groundTooltip();
    const selected = c.hotbar.indexOf(this.game_.selectedSkill ?? '');
    this.selectRing.setVisible(selected >= 0).setX(SLOT_X(Math.max(0, selected)));
    const rightKey = this.game_.selectedSkill ? `skills/${this.game_.selectedSkill}` : '';
    if (rightKey !== this.rightKey) {
      this.rightKey = rightKey;
      this.rightIcon?.destroy();
      this.rightIcon = rightKey && hasArt(this, rightKey) ? (art(this, RIGHT_X, SLOT_Y + 6, rightKey, 72) as Phaser.GameObjects.Image) : undefined;
    }

    const [gearBadge, skillBadge] = this.pointBadges;
    const showBadge = (badge: Phaser.GameObjects.Container | undefined, n: number) => {
      badge?.setVisible(n > 0);
      (badge?.list[1] as Phaser.GameObjects.Text | undefined)?.setText(String(n));
    };
    showBadge(gearBadge, c.statPoints);
    showBadge(skillBadge, c.skillPoints);

    const info = this.game_.hoverInfo();
    this.target.setVisible(!!info);
    if (info) {
      this.targetName.setText(info.name).setColor(info.boss ? '#ffd84a' : info.sub && !info.sub.startsWith('Level') ? '#6ec6ff' : '#ffffff');
      this.targetSub.setText(info.sub ?? '');
      this.targetFill.clear();
      this.targetFill.fillStyle(PEP_COLOR, 1);
      this.targetFill.fillRect(-206, -8, 412 * Math.max(0, info.hp / info.maxHp), 16);
    }

    // The death notice.
    if (h.state === 'dead' && !this.deathShade) {
      this.deathShade = this.add.container(0, 0, [
        this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, 0x1b2340, 0.55),
        text(this, WIDTH / 2, HEIGHT / 2 - 40, 'Oof! Out of Pep.', { display: true, size: 90, color: COLORS.orange }),
        text(this, WIDTH / 2, HEIGHT / 2 + 50, 'The crew is driving you back to HQ...', { size: 34, weight: 700, color: COLORS.white, stroke: COLORS.outline, strokeWidth: 6 }),
      ]).setDepth(500);
    } else if (h.state !== 'dead' && this.deathShade) {
      this.deathShade.destroy();
      this.deathShade = undefined;
    }
  }

  private say(message: string, color: number = COLORS.white, size = 30) {
    const t = text(this, WIDTH / 2, 170, message, { display: true, size, color, wrap: 1200 }).setDepth(50);
    this.messages.unshift(t);
    this.messages.forEach((m, i) => m.setY(170 + i * 46));
    while (this.messages.length > 4) this.messages.pop()?.destroy();
    this.tweens.add({ targets: t, alpha: 0, delay: 3200, duration: 600, onComplete: () => {
      this.messages = this.messages.filter((m) => m !== t);
      t.destroy();
    } });
  }

  private onWorldEvent(e: WorldEvent) {
    switch (e.kind) {
      case 'say':
        this.say(e.text);
        break;
      case 'zone':
        this.closeAll();
        // A new place: the last place's messages no longer apply.
        for (const m of this.messages) m.destroy();
        this.messages = [];
        this.say(zoneDef(e.zoneId).name, COLORS.white, 38);
        break;
      case 'levelUp':
        this.say(`Level ${e.level}! +1 skill point, +3 stat points`, COLORS.gold, 34);
        break;
      case 'quest': {
        const q = QUESTS.find((x) => x.id === e.questId);
        if (q) {
          const r = ribbon(this, WIDTH / 2, 300, 900, 'Job Complete!', 56).setDepth(450);
          this.tweens.add({ targets: r, alpha: 0, delay: 2600, duration: 500, onComplete: () => r.destroy() });
          this.say(`${q.name}: +${q.acorns} acorns, +${q.skillPoints} skill point${q.skillPoints > 1 ? 's' : ''}`, COLORS.gold, 30);
          const next = QUESTS.find((x) => this.world.character.quests[x.id] === 'offered' && !x.side);
          if (next) this.say(`${NPCS[next.giver].name} (${titleFor(next.giver, this.world.character.classId)}) has a new job for you at HQ.`, COLORS.hazardYellow, 26);
        }
        break;
      }
      case 'waypointFound':
        this.say(`Dispatch beacon found: ${zoneDef(e.zoneId).name}`, COLORS.allyGreenLight);
        break;
      case 'inventoryFull':
        this.say(e.belt ? 'No room on your belt for that.' : 'Your pockets are full!', COLORS.orange);
        break;
      case 'noHustle':
        if (this.time.now - this.lastNoHustle > 1500) {
          this.lastNoHustle = this.time.now;
          this.say('Need more Hustle!', HUSTLE_COLOR);
        }
        break;
      case 'pickup':
        if (!e.label.includes('acorn')) this.say(e.label, COLORS.white, 24);
        this.refresh();
        break;
      case 'talk':
        this.talkTo(e.role);
        break;
      case 'stashMenu':
        this.closeAll();
        this.open('stash');
        this.open('gear');
        break;
      case 'waypointMenu':
        this.closeAll();
        this.open('waypoint');
        break;
      case 'potion':
        this.refresh();
        break;
      default:
        break;
    }
  }

  private toggle(id: PanelId) {
    if (this.openPanels.has(id)) this.openPanels.delete(id);
    else {
      // One left-side panel at a time.
      if (LEFT_PANELS.includes(id)) for (const l of LEFT_PANELS) this.openPanels.delete(l);
      // The map fills the screen, so it stands alone.
      if (id === 'map') this.openPanels.clear();
      else this.openPanels.delete('map');
      this.openPanels.add(id);
    }
    audio.sfx('click');
    this.refresh();
  }

  private open(id: PanelId) {
    this.openPanels.add(id);
    this.refresh();
  }

  private closeAll() {
    this.openPanels.clear();
    this.refresh();
  }

  // Rebuilds every open panel from the current state.
  refresh() {
    this.hideTooltip();
    this.panelLayer.removeAll(true);
    if (this.openPanels.has('gear')) this.gearPanel();
    if (this.openPanels.has('skills')) this.skillsPanel();
    if (this.openPanels.has('map')) this.mapPanel();
    if (this.openPanels.has('jobs')) this.jobsPanel();
    if (this.openPanels.has('talk')) this.talkPanel();
    if (this.openPanels.has('shop')) this.shopPanel();
    if (this.openPanels.has('stash')) this.stashPanel();
    if (this.openPanels.has('waypoint')) this.waypointPanel();
  }

  private frame(x: number, y: number, w: number, h: number, title: string, close: PanelId) {
    const c = this.add.container(0, 0) as Phaser.GameObjects.Container & { panelBounds?: Phaser.Geom.Rectangle };
    c.panelBounds = new Phaser.Geom.Rectangle(x, y, w, h);
    const bg = panel(this, x + w / 2, y + h / 2, w, h);
    (bg as Phaser.GameObjects.NineSlice).setInteractive();
    c.add(bg);
    c.add(text(this, x + w / 2, y + 44, title, { display: true, size: 40, color: COLORS.ink, stroke: COLORS.cream, shadow: false }));
    c.add(button(this, x + w - 50, y + 56, 56, 56, 'X', () => {
      this.openPanels.delete(close);
      this.refresh();
    }, { size: 26, color: 'gray' }));
    this.panelLayer.add(c);
    return c;
  }

  private itemSlot(container: Phaser.GameObjects.Container, x: number, y: number, size: number, item: Item | null | undefined, onClick: (right: boolean) => void, extra?: string) {
    container.add(art(this, x, y, 'ui/itemSlot', size));
    if (item) {
      const colorRing = this.add.rectangle(x, y, size - 8, size - 8, RARITY_COLORS[item.rarity], item.rarity === 'basic' ? 0 : 0.18);
      container.add(colorRing);
      const icon = art(this, x, y, itemArt(item), size * 0.8) as Phaser.GameObjects.Image;
      if (icon.width && icon.height) icon.setScale(Math.min((size * 0.82) / icon.width, (size * 0.82) / icon.height));
      if (!canWear(this.world.character, item) && GEAR_BY_ID[item.base]) icon.setTint(0xff9a9a);
      container.add(icon);
      if ((item.count ?? 1) > 1) container.add(text(this, x + size * 0.3, y + size * 0.3, String(item.count), { display: true, size: 20 }));
    }
    const hit = this.add.rectangle(x, y, size, size, 0xffffff, 0.001).setInteractive({ useHandCursor: !!item });
    hit.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (item) onClick(p.button === 2);
    });
    hit.on('pointerover', () => {
      if (item) this.itemTooltip(item, x, y, extra);
    });
    hit.on('pointerout', () => this.hideTooltip());
    container.add(hit);
  }

  private gearPanel() {
    const c = this.world.character;
    const d = derive(c);
    const x0 = WIDTH - 860;
    const p = this.frame(x0, 50, 840, 840, `${c.name}'s Gear`, 'gear');
    // Equipment around a picture of the squirrel.
    const portrait = art(this, x0 + 420, 330, CLASSES[c.classId].portrait, 150);
    p.add(portrait);
    const slotPos: Record<Slot, [number, number]> = { head: [420, 150], weapon: [220, 265], body: [620, 265], hands: [220, 405], feet: [620, 405] };
    for (const slot of SLOTS) {
      const [sx, sy] = slotPos[slot];
      p.add(text(this, x0 + sx, 50 + sy - 62, SLOT_NAMES[slot], { size: 20, weight: 700, color: COLORS.muted }));
      this.itemSlot(p, x0 + sx, 50 + sy + 8, 104, c.equipment[slot], () => {
        unequip(c, slot);
        audio.sfx('click');
        this.refresh();
      });
    }
    const shopOpen = this.openPanels.has('shop');
    const stashOpen = this.openPanels.has('stash');
    p.add(text(this, x0 + 420, 532, `Protection ${d.protection}   ·   Damage ${d.minDamage}–${d.maxDamage}   ·   ${d.swingsPerSecond.toFixed(1)} swings/s`, { size: 22, weight: 700, color: COLORS.ink }));
    const hint = shopOpen ? 'Click your items to sell them.' : stashOpen ? 'Click items to move them into the locker.' : 'Click gear to wear it. Click worn gear to take it off.';
    p.add(text(this, x0 + 420, 564, hint, { size: 19, weight: 600, color: COLORS.muted }));
    // Inventory grid.
    const size = 66;
    c.inventory.forEach((item, i) => {
      const col = i % 10;
      const row = Math.floor(i / 10);
      const extra = shopOpen && item ? `Sells for ${sellValue(item)} acorns` : undefined;
      this.itemSlot(p, x0 + 78 + col * (size + 4), 624 + row * (size + 4), size, item, () => this.onInventoryClick(i), extra);
    });

    // The character sheet sits to the left when nothing else is there.
    if (!LEFT_PANELS.some((id) => this.openPanels.has(id))) this.statsPanel();
  }

  private statsPanel() {
    const c = this.world.character;
    const d = derive(c);
    const p = this.frame(20, 50, 560, 840, CLASSES[c.classId].name, 'gear');
    const lines: [string, string][] = [
      ['Level', `${c.level}`],
      ['Experience', `${c.xp} / ${xpToNext(c.level)}`],
      ['Pep', `${Math.ceil(hero(this.world).hp)} / ${d.maxPep}`],
      ['Hustle', `${Math.floor(this.world.hustle)} / ${d.maxHustle}`],
      ['Protection', `${d.protection}`],
      ['Tool damage', `${d.minDamage}–${d.maxDamage}`],
      ['Skill damage', `+${Math.round((d.skillDamageMult - 1) * 100)}%`],
      ['Walking speed', `${Math.round(d.moveSpeed)}`],
      ['Better gear found', `+${d.itemFind}%`],
      ['More acorns found', `+${d.acornFind}%`],
    ];
    lines.forEach(([k, v], i) => {
      p.add(text(this, 70, 130 + i * 40, k, { size: 24, weight: 700, color: COLORS.muted, originX: 0 }));
      p.add(text(this, 520, 130 + i * 40, v, { size: 24, weight: 700, color: COLORS.ink, originX: 1 }));
    });
    const stats: ['muscle' | 'grit' | 'smarts', string, string][] = [
      ['muscle', 'Muscle', 'Tool damage'],
      ['grit', 'Grit', 'Pep and Protection'],
      ['smarts', 'Smarts', 'Hustle and skill damage'],
    ];
    p.add(text(this, 300, 560, c.statPoints > 0 ? `${c.statPoints} stat points to spend` : 'Stats', { display: true, size: 30, color: c.statPoints > 0 ? COLORS.orange : COLORS.ink, stroke: COLORS.cream, shadow: false }));
    stats.forEach(([id, name, blurb], i) => {
      const y = 630 + i * 74;
      p.add(text(this, 70, y - 12, `${name} ${d[id]}`, { display: true, size: 30, color: COLORS.ink, stroke: COLORS.cream, shadow: false, originX: 0 }));
      p.add(text(this, 70, y + 20, blurb, { size: 19, weight: 600, color: COLORS.muted, originX: 0 }));
      if (c.statPoints > 0) {
        p.add(button(this, 480, y, 70, 60, '+', () => {
          spendStat(c, id);
          this.refresh();
        }, { size: 34 }));
      }
    });
  }

  private onInventoryClick(i: number) {
    const c = this.world.character;
    const item = c.inventory[i];
    if (!item) return;
    if (this.openPanels.has('shop')) {
      const value = sell(c, i);
      audio.sfx('coin');
      this.say(`Sold for ${value} acorns`, COLORS.gold, 24);
    } else if (this.openPanels.has('stash')) {
      if (!moveBetween(c.inventory, i, c.stash)) this.say('The locker is full!', COLORS.orange);
    } else if (CONSUMABLES[item.base]) {
      if (!beltFromInventory(c, i)) this.say('That belt slot is full.', COLORS.orange);
    } else if (!equipFromInventory(c, i)) {
      this.say(`You need to be level ${item.level} for that.`, COLORS.orange);
    } else {
      audio.sfx('armor');
    }
    this.refresh();
  }

  private skillsPanel() {
    const c = this.world.character;
    const p = this.frame(20, 50, 1000, 840, `Skills  ·  ${c.skillPoints} point${c.skillPoints === 1 ? '' : 's'} to spend`, 'skills');
    const trees = CLASSES[c.classId].trees;
    const skills = classSkills(c.classId);
    trees.forEach((name, t) => {
      const cx = 20 + 260 + t * 460;
      p.add(text(this, cx, 142, name, { display: true, size: 32, color: COLORS.allyGreenDark, stroke: COLORS.cream, shadow: false }));
      // A line down the tree: each skill needs a point in the one above it.
      const spine = this.add.graphics();
      spine.lineStyle(6, COLORS.muted, 0.35);
      spine.lineBetween(cx - 130, 232, cx - 130, 232 + 4 * 128);
      p.add(spine);
      for (const s of skills.filter((sk) => sk.tree === t)) {
        const y = 232 + s.tier * 128;
        const rank = c.skills[s.id] ?? 0;
        const lock = canLearn(c, s.id);
        const locked = c.level < TIER_LEVELS[s.tier];
        const icon = art(this, cx - 130, y, `skills/${s.id}`, 92) as Phaser.GameObjects.Image;
        if (locked || (rank === 0 && lock === 'prereq')) icon.setAlpha(0.45);
        p.add(icon);
        p.add(text(this, cx - 70, y - 26, s.name, { display: true, size: s.name.length > 15 ? 22 : 26, color: COLORS.ink, stroke: COLORS.cream, shadow: false, originX: 0 }));
        p.add(text(this, cx - 70, y + 6, locked ? `Unlocks at level ${TIER_LEVELS[s.tier]}` : `Rank ${rank} / ${MAX_RANK}${s.kind === 'passive' ? '  ·  always on' : ''}`, { size: 20, weight: 700, color: locked ? COLORS.orange : COLORS.muted, originX: 0 }));
        if (lock === 'ok') {
          p.add(button(this, cx + 170, y - 10, 64, 56, '+', () => {
            learn(c, s.id);
            audio.sfx('power');
            this.refresh();
          }, { size: 32 }));
        }
        // Hotkey assignment for learned active skills.
        if (rank > 0 && s.kind !== 'passive') {
          KEYS.forEach((k, i) => {
            const on = c.hotbar[i] === s.id;
            p.add(button(this, cx - 54 + i * 44, y + 44, 40, 34, k, () => {
              const old = c.hotbar.indexOf(s.id);
              if (old >= 0) c.hotbar[old] = null;
              c.hotbar[i] = on ? null : s.id;
              this.refresh();
            }, { size: 18, color: on ? 'green' : 'gray' }));
          });
        }
        const usable = rank > 0 && s.kind !== 'passive';
        if (usable && this.game_.selectedSkill === s.id) {
          p.add(this.add.rectangle(cx - 130, y, 104, 104).setStrokeStyle(6, COLORS.hazardYellow));
          p.add(text(this, cx - 130, y + 62, 'Right click', { display: true, size: 16, color: COLORS.hazardYellow, strokeWidth: 5 }));
        }
        const hit = this.add.rectangle(cx - 130, y, 92, 92, 0xffffff, 0.001).setInteractive();
        hit.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
          // Only a right click puts this skill on the right mouse button, and it stays there.
          if (!usable || ptr.button !== 2) return;
          this.game_.selectedSkill = s.id;
          audio.sfx('click');
          this.refresh();
          this.say(`${s.name} is on right click`, COLORS.hazardYellow, 26);
        });
        hit.on('pointerover', () => this.skillTooltip(s.id, cx + 40, y, usable ? (this.game_.selectedSkill === s.id ? 'On your right click' : 'Right-click to put it on your right click') : undefined));
        hit.on('pointerout', () => this.hideTooltip());
        p.add(hit);
      }
    });
  }

  private mapPanel() {
    const w = this.world;
    const z = w.zone;
    const pw = 1240;
    const ph = 860;
    const px = WIDTH / 2 - pw / 2;
    const p = this.frame(px, 30, pw, ph, `${z.name}${z.layout === 'town' ? '' : `  ·  Level ${z.monsterLevel}`}`, 'map');
    const scale = Math.min((pw - 120) / z.width, (ph - 220) / z.height);
    const mw = z.width * scale;
    const mh = z.height * scale;
    const x0 = WIDTH / 2 - mw / 2;
    const y0 = 110 + (ph - 220 - mh) / 2;
    const at = (x: number, y: number) => ({ x: x0 + (x / TILE) * scale, y: y0 + (y / TILE) * scale });
    const seen = (x: number, y: number) => !!z.explored[Math.floor(y / TILE) * z.width + Math.floor(x / TILE)];
    const g = this.add.graphics();
    g.fillStyle(0x2a1c12, 0.12);
    g.fillRoundedRect(x0 - 10, y0 - 10, mw + 20, mh + 20, 14);
    const colors = [0xf3e6c4, 0x9fb07f, 0x5d4a3a];
    for (let y = 0; y < z.height; y++) {
      for (let x = 0; x < z.width; x++) {
        const i = y * z.width + x;
        if (!z.explored[i]) continue;
        g.fillStyle(colors[z.grid[i] ?? 0] ?? 0xf3e6c4, 1);
        g.fillRect(x0 + x * scale, y0 + y * scale, Math.ceil(scale), Math.ceil(scale));
      }
    }
    p.add(g);
    const marker = (x: number, y: number, color: number, r: number, label?: string) => {
      const m = at(x, y);
      p.add(this.add.circle(m.x, m.y, r, color).setStrokeStyle(3, COLORS.outline));
      if (label) p.add(text(this, m.x, m.y - r - 16, label, { size: 18, weight: 700, color: COLORS.ink, stroke: COLORS.cream, strokeWidth: 4 }));
    };
    for (const e of z.exits) if (seen(e.x, e.y)) marker(e.x, e.y, COLORS.hazardYellow, 10, e.label.replace(/^(To|Up to|Down to|Out to) /, ''));
    if (z.waypoint && seen(z.waypoint.x, z.waypoint.y)) marker(z.waypoint.x, z.waypoint.y, COLORS.allyGreen, 10, 'Beacon');
    for (const a of w.actors) {
      if (a.npcRole) marker(a.x, a.y, COLORS.white, 8, NPCS[a.npcRole].name);
      else if (a.boss && a.state !== 'dead' && seen(a.x, a.y)) marker(a.x, a.y, COLORS.red, 10, 'Boss');
    }
    const hr = hero(w);
    marker(hr.x, hr.y, COLORS.orange, 11);
    const legend: [number, string][] = [
      [COLORS.orange, 'You'],
      [COLORS.hazardYellow, 'Way out'],
      [COLORS.allyGreen, 'Dispatch beacon'],
      [COLORS.red, 'Boss'],
    ];
    // Spaced by each label's width and centered as a group.
    const labels = legend.map(([, label]) => text(this, 0, 30 + ph - 50, label, { size: 20, weight: 700, color: COLORS.muted, originX: 0 }));
    const gap = 44;
    let lx = WIDTH / 2 - (labels.reduce((sum, l) => sum + 28 + l.width, 0) + gap * (labels.length - 1)) / 2;
    legend.forEach(([color], i) => {
      const label = labels[i] as Phaser.GameObjects.Text;
      p.add(this.add.circle(lx + 10, 30 + ph - 50, 10, color).setStrokeStyle(3, COLORS.outline));
      p.add(label.setX(lx + 28));
      lx += 28 + label.width + gap;
    });
  }

  private talkTo(role: NpcRole) {
    const c = this.world.character;
    const news = newsFor(role, c);
    this.talk = { role, heading: '', line: NPCS[role].greeting };
    // News comes first, like walking up to someone with something to tell you.
    const thanks = news.thanks[0];
    const brief = news.brief[0];
    if (thanks) this.tellJob(thanks);
    else if (brief) this.tellJob(brief);
    this.openPanels.clear();
    this.openPanels.add('talk');
    audio.sfx('click');
    this.refresh();
  }

  private tellJob(q: QuestDef) {
    if (!this.talk) return;
    const c = this.world.character;
    const state = c.quests[q.id];
    if (state === 'done' && !c.heard.includes(`${q.id}:done`)) c.heard.push(`${q.id}:done`);
    const reward = `${q.acorns} acorns and ${q.skillPoints} skill point${q.skillPoints > 1 ? 's' : ''}`;
    this.talk.offer = state === 'offered' ? q.id : undefined;
    this.talk.heading = state === 'done' ? `Job done: ${q.name}` : state === 'active' ? `Your job: ${q.name}` : q.side ? `Side job: ${q.name}` : `New job: ${q.name}`;
    this.talk.line = state === 'done' ? `${q.thanks}\n\n(You were paid ${reward}.)` : `${q.brief}\n\nPays ${reward}.`;
  }

  private acceptJob(id: string) {
    const q = QUESTS.find((x) => x.id === id);
    if (!this.talk || !q || !acceptQuest(this.world.character, id)) return;
    this.talk.offer = undefined;
    this.talk.heading = `Job accepted: ${q.name}`;
    this.talk.line = `${q.brief}\n\nIt's in your jobs log (J).`;
    audio.sfx('power');
    this.say(`Job accepted: ${q.name}`, COLORS.hazardYellow, 28);
  }

  private talkPanel() {
    const talk = this.talk;
    if (!talk) return;
    const c = this.world.character;
    const def = NPCS[talk.role];
    const p = this.frame(20, 50, 1000, 780, `${def.name}  ·  ${titleFor(talk.role, c.classId)}`, 'talk');
    p.add(art(this, 190, 330, def.art, 230, 290));
    if (talk.heading) p.add(text(this, 360, 130, talk.heading, { display: true, size: 30, color: COLORS.allyGreenDark, stroke: COLORS.cream, shadow: false, originX: 0, originY: 0, wrap: 620, align: 'left' }));
    p.add(text(this, 360, talk.heading ? 180 : 140, `"${talk.line}"`, { size: 27, weight: 600, color: COLORS.ink, wrap: 620, align: 'left', originX: 0, originY: 0 }));

    const options: { label: string; color?: 'green' | 'gray' | 'orange'; onClick: () => void }[] = [];
    const offer = talk.offer;
    if (offer) {
      // A job on the table: take it, or come back to it later.
      options.push({ label: 'Accept the job', color: 'orange', onClick: () => this.acceptJob(offer) });
      options.push({
        label: 'Maybe later',
        color: 'gray',
        onClick: () => {
          talk.offer = undefined;
          talk.heading = '';
          talk.line = def.greeting;
        },
      });
    }
    // A finished job is offered once, for its thank-you; after that it lives in the jobs log (J).
    const thanked = (q: QuestDef) => c.quests[q.id] === 'done' && c.heard.includes(`${q.id}:done`);
    const jobs = offer ? [] : QUESTS.filter((q) => q.giver === talk.role && c.quests[q.id] && !thanked(q));
    const labels = { offered: 'New job', active: 'Job', done: 'Done' } as const;
    for (const q of jobs) {
      const state = c.quests[q.id] ?? 'offered';
      options.push({ label: `${labels[state]}: ${q.name}`, color: state === 'done' ? 'gray' : 'orange', onClick: () => this.tellJob(q) });
    }
    options.push({
      label: 'Talk',
      onClick: () => {
        const lines = linesFor(def, c);
        const next = (this.gossip[talk.role] ?? -1) + 1;
        this.gossip[talk.role] = next;
        talk.heading = '';
        talk.line = lines[next % lines.length] ?? def.greeting;
      },
    });
    if (def.trade) {
      options.push({
        label: def.trade === 'gear' ? 'Buy and sell gear' : 'Buy drinks and radios',
        color: 'green',
        onClick: () => {
          this.shopKind = def.trade ?? 'gear';
          this.openPanels.clear();
          this.openPanels.add('shop');
          this.openPanels.add('gear');
        },
      });
    }
    options.push({ label: 'Goodbye', color: 'gray', onClick: () => this.openPanels.delete('talk') });
    options.forEach((o, i) => {
      p.add(button(this, 670, 760 - (options.length - i) * 84, 620, 72, o.label, () => {
        audio.sfx('click');
        o.onClick();
        this.refresh();
      }, { size: 24, color: o.color ?? 'green' }));
    });
  }

  private jobsPanel() {
    const c = this.world.character;
    const p = this.frame(20, 50, 1000, 840, 'Jobs', 'jobs');
    // Only jobs you've taken: offered ones wait with their giver.
    const known = QUESTS.filter((q) => c.quests[q.id] === 'active' || c.quests[q.id] === 'done');
    if (known.length === 0) {
      p.add(text(this, 520, 300, 'No jobs yet.\n\nTalk to the managers at Ally Headquarters. A ! over someone\'s head means they have work for you.', { size: 26, weight: 600, color: COLORS.muted, wrap: 760 }));
    }
    known.forEach((q, i) => {
      const done = c.quests[q.id] === 'done';
      const giver = NPCS[q.giver];
      const y = 120 + i * 118;
      p.add(text(this, 70, y, `${q.name}${done ? '  (done)' : ''}`, { display: true, size: 28, color: done ? COLORS.allyGreenDark : COLORS.ink, stroke: COLORS.cream, shadow: false, originX: 0, originY: 0 }));
      p.add(text(this, 950, y + 4, `${giver.name} · ${titleFor(q.giver, c.classId)}${q.side ? ' · side job' : ''}`, { size: 20, weight: 700, color: COLORS.muted, originX: 1, originY: 0 }));
      p.add(text(this, 70, y + 40, done ? q.thanks : q.brief, { size: 20, weight: 600, color: COLORS.muted, wrap: 880, align: 'left', originX: 0, originY: 0 }));
    });
    if (c.overtimeUnlocked && c.difficulty === 'normal') {
      p.add(text(this, 520, 800, 'Overtime is open: start a new run from the title screen for a tougher district.', { size: 22, weight: 700, color: COLORS.orange, wrap: 880 }));
    }
  }

  private shopPanel() {
    const c = this.world.character;
    if (this.shopKind === 'drinks') {
      const p = this.frame(20, 50, 1000, 840, `Hazel's Kitchen  ·  ${c.acorns} acorns`, 'shop');
      p.add(art(this, 860, 470, NPCS.kitchen.art, 200, 250));
      p.add(text(this, 520, 140, 'Click to buy. Hover to see prices. Click your items to sell them.', { size: 22, weight: 600, color: COLORS.muted }));
      ['waterBottle', 'coffeeThermos', 'sportsDrink', 'dispatchRadio'].forEach((base, i) => {
        const sample = makeConsumable({ ...c, nextUid: -1 }, base, 1);
        const x = 140 + (i % 2) * 300;
        const y = 280 + Math.floor(i / 2) * 260;
        this.itemSlot(p, x, y, 130, sample, () => {
          if (buy(c, sample, base)) audio.sfx('coin');
          else this.say(c.acorns < buyPrice(sample) ? 'Not enough acorns!' : 'No room!', COLORS.orange);
          this.refresh();
        }, `Costs ${buyPrice(sample)} acorns`);
        p.add(text(this, x + 80, y - 20, sample.name, { size: 24, weight: 700, color: COLORS.ink, originX: 0, wrap: 180, align: 'left' }));
        p.add(text(this, x + 80, y + 24, `${buyPrice(sample)} acorns`, { size: 22, weight: 700, color: 0xa86a12, originX: 0 }));
      });
      return;
    }
    const p = this.frame(20, 50, 1000, 840, `Buck's Fleet & Safety  ·  ${c.acorns} acorns`, 'shop');
    p.add(text(this, 520, 140, 'Click to buy. Hover to compare. Click your items to sell them.', { size: 22, weight: 600, color: COLORS.muted }));
    p.add(text(this, 520, 176, 'New stock every time you come back to HQ.', { size: 20, weight: 600, color: COLORS.muted }));
    this.world.shop.forEach((item, i) => {
      const col = i % 6;
      const row = Math.floor(i / 6);
      this.itemSlot(p, 130 + col * 150, 290 + row * 150, 120, item, () => {
        if (buy(c, item)) {
          this.world.shop.splice(this.world.shop.indexOf(item), 1);
          audio.sfx('coin');
        } else this.say(c.acorns < buyPrice(item) ? 'Not enough acorns!' : 'No room!', COLORS.orange);
        this.refresh();
      }, `Costs ${buyPrice(item)} acorns`);
    });
  }

  private stashPanel() {
    const c = this.world.character;
    const p = this.frame(20, 50, 1000, 840, 'Crew Lockers', 'stash');
    p.add(text(this, 520, 140, 'Click to take items back.', { size: 22, weight: 600, color: COLORS.muted }));
    c.stash.forEach((item, i) => {
      const col = i % 10;
      const row = Math.floor(i / 10);
      this.itemSlot(p, 110 + col * 88, 200 + row * 84, 80, item, () => {
        if (!moveBetween(c.stash, i, c.inventory)) this.say('Your pockets are full!', COLORS.orange);
        this.refresh();
      });
    });
  }

  private waypointPanel() {
    const c = this.world.character;
    const p = this.frame(20, 50, 700, 720, 'Dispatch Beacon', 'waypoint');
    p.add(text(this, 370, 128, 'Where to?', { size: 24, weight: 600, color: COLORS.muted }));
    const zones = ['town', 'maple', 'bulk', 'tunnels1', 'pine', 'compactor'];
    zones.forEach((id, i) => {
      const found = c.waypoints.includes(id);
      const here = this.world.zone.id === id;
      p.add(button(this, 370, 214 + i * 92, 520, 76, found ? zoneDef(id).name : '???', () => {
        if (!found || here) return;
        this.game_.command({ travel: id });
        this.closeAll();
      }, { size: 26, color: here ? 'gray' : found ? 'green' : 'gray', disabled: !found }));
    });
  }

  // Gear lying on the ground gets the same compare tooltip while the mouse is on it.
  private groundTip?: number;
  private groundTooltip() {
    const hv = this.game_.hover;
    const drop = hv.kind === 'drop' ? this.world.drops.find((d) => d.id === hv.id) : undefined;
    if (drop?.item && GEAR_BY_ID[drop.item.base]) {
      if (this.groundTip === drop.id) return;
      const p = this.game_.toScreen(drop.x, drop.y - 52);
      this.itemTooltip(drop.item, p.x, p.y);
      this.groundTip = drop.id;
    } else if (this.groundTip !== undefined) {
      this.groundTip = undefined;
      this.hideTooltip();
    }
  }

  // An item's own lines: name, kind, stats, level and flavor.
  private itemLines(item: Item): TipLine[] {
    const c = this.world.character;
    const gear = GEAR_BY_ID[item.base];
    const lines: TipLine[] = [{ t: item.name, color: RARITY_COLORS[item.rarity], size: 30 }];
    if (gear) {
      lines.push({ t: `${RARITY_NAMES[item.rarity]} ${gear.name}`, color: 0xcfd6e8 });
      if (item.protection) lines.push({ t: `Protection ${item.protection}`, color: 0xffffff });
      if (gear.damage) lines.push({ t: `Damage ${gear.damage[0]}–${gear.damage[1]}  ·  ${gear.speed} swings/s`, color: 0xffffff });
      for (const [stat, v] of Object.entries(gear.innate ?? {})) lines.push({ t: STAT_LABELS[stat as keyof typeof STAT_LABELS](v as number), color: 0xcfd6e8 });
      for (const a of item.affixes) lines.push({ t: STAT_LABELS[a.stat](a.value), color: 0x6ec6ff });
      lines.push({ t: `Needs level ${item.level}`, color: c.level >= item.level ? 0xcfd6e8 : 0xff8a7a });
      const leg = item.legendaryId ? LEGENDARIES.find((l) => l.id === item.legendaryId) : undefined;
      if (leg) lines.push({ t: `"${leg.flavor}"`, color: 0xff9a3c });
    } else {
      const def = CONSUMABLES[item.base];
      if (def) lines.push({ t: def.blurb, color: 0xffffff });
    }
    return lines;
  }

  // Gear tooltips compare with what's worn, like Diablo: a "Wearing now" box beside this one,
  // and this item's box lists every stat that would change, green if better and red if worse.
  private itemTooltip(item: Item, x: number, y: number, extra?: string) {
    this.hideTooltip();
    const c = this.world.character;
    const gear = GEAR_BY_ID[item.base];
    const lines = this.itemLines(item);
    const worn = gear ? c.equipment[gear.slot] : undefined;
    const comparing = gear && worn !== item;
    if (comparing) {
      const changes = compareGear(c, item);
      lines.push({ t: worn ? 'If you wear it instead:' : `If you wear it (${SLOT_NAMES[gear.slot]} slot is empty):`, color: COLORS.white, gap: 10 });
      if (!changes.length) lines.push({ t: 'No change to your stats', color: 0x9aa3b5 });
      for (const ch of changes) lines.push({ t: `${ch.sign > 0 ? '▲' : '▼'} ${ch.label}  ${ch.before} → ${ch.after}`, color: ch.sign > 0 ? 0x86e07a : 0xff7a6b });
    }
    if (extra) lines.push({ t: extra, color: COLORS.gold, gap: comparing ? 6 : 0 });
    const main = this.tipBox(lines);
    const boxes = [main];
    if (comparing && worn) boxes.unshift(this.tipBox([{ t: 'Wearing now', color: 0x9aa3b5, size: 20 }, ...this.itemLines(worn)]));
    // Side by side, tops lined up: above the item, or beside it when too tall to fit above,
    // so the pair never covers the item being looked at.
    const gap = 12;
    const total = boxes.reduce((sum, b) => sum + b.w, 0) + gap * (boxes.length - 1);
    const tall = Math.max(...boxes.map((b) => b.h));
    let left = Phaser.Math.Clamp(x - total / 2, 10, WIDTH - total - 10);
    let top = y - tall - 60;
    if (top < 10) {
      left = x - 70 - total >= 10 ? x - 70 - total : Math.min(x + 70, WIDTH - total - 10);
      top = Phaser.Math.Clamp(y - tall / 2, 10, HEIGHT - tall - 10);
    }
    let bx = left;
    for (const b of boxes) {
      b.box.setPosition(bx + b.w / 2, top + 12);
      bx += b.w + gap;
    }
    this.tooltip = this.add.container(0, 0, boxes.map((b) => b.box)).setDepth(1000);
  }

  private skillTooltip(id: string, x: number, y: number, extra?: string) {
    this.hideTooltip();
    const c = this.world.character;
    const s = skillDef(id);
    const rank = skillRank(c, id);
    const lines: { t: string; color: number; size?: number }[] = [{ t: s.name, color: COLORS.hazardYellow, size: 30 }];
    if (rank > 0) {
      lines.push({ t: `Now (rank ${rank}): ${s.describe(rank)}`, color: 0xffffff });
      if (s.kind !== 'passive') lines.push({ t: `Costs ${s.cost(rank)} Hustle`, color: 0xffe2a8 });
    }
    if (rank < MAX_RANK) lines.push({ t: `Next rank: ${s.describe(rank + 1)}`, color: 0xcfd6e8 });
    if (extra) lines.push({ t: extra, color: COLORS.hazardYellow });
    this.showTooltip(lines, x, y);
  }

  private slotTooltip(i: number) {
    const c = this.world.character;
    if (i < 4) {
      const skill = c.hotbar[i];
      if (skill) this.skillTooltip(skill, SLOT_X(i), SLOT_Y - 60, this.game_.selectedSkill === skill ? 'On your right click' : 'Right-click to put it on your right click');
      else this.showTooltip([{ t: 'Learn a skill (T) to put it here.', color: 0xffffff }], SLOT_X(i), SLOT_Y - 60);
    } else {
      const item = c.belt[i - 4];
      const radio = BELT_ORDER[i - 4] === 'dispatchRadio';
      if (item) this.itemTooltip(item, SLOT_X(i), SLOT_Y - 60, radio ? 'Press 4 to call a ride back to HQ' : `Press ${i - 3} to drink`);
      else {
        const name = CONSUMABLES[BELT_ORDER[i - 4] as string]?.name ?? '';
        this.showTooltip([{ t: `${name}: none left`, color: COLORS.white }, { t: "Buy more at Hazel's Kitchen in HQ.", color: 0xcfd6e8 }], SLOT_X(i), SLOT_Y - 60);
      }
    }
  }

  // A tooltip panel, laid out from its top centre; returns its size for placing.
  private tipBox(lines: TipLine[]): { box: Phaser.GameObjects.Container; w: number; h: number } {
    const parts: Phaser.GameObjects.Text[] = [];
    let yy = 0;
    for (const l of lines) {
      yy += l.gap ?? 0;
      const t = text(this, 0, yy, l.t, { size: l.size ?? 22, weight: 700, color: l.color, wrap: 460, stroke: COLORS.outline, strokeWidth: 3, originY: 0 });
      parts.push(t);
      yy += t.height + 4;
    }
    const w = Math.max(...parts.map((p) => p.width)) + 40;
    const bg = this.add.rectangle(0, yy / 2 - 6, w, yy + 24, 0x1b2340, 0.94).setStrokeStyle(4, COLORS.outline);
    return { box: this.add.container(0, 0, [bg, ...parts]), w, h: yy + 24 };
  }

  private showTooltip(lines: TipLine[], x: number, y: number) {
    const { box, w, h } = this.tipBox(lines);
    const yy = h - 24;
    const bx = Phaser.Math.Clamp(x, w / 2 + 10, WIDTH - w / 2 - 10);
    const by = y - yy - 60 < 10 ? y + 70 : y - yy - 60;
    box.setPosition(bx, Phaser.Math.Clamp(by, 10, HEIGHT - yy - 30)).setDepth(1000);
    this.tooltip = box;
  }

  private hideTooltip() {
    this.groundTip = undefined;
    this.tooltip?.destroy();
    this.tooltip = undefined;
  }
}
