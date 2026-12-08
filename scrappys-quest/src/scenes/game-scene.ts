import * as Phaser from 'phaser';

import { audio } from '../audio';
import type { SongName } from '../audio/songs';
import { CLASSES } from '../content/classes';
import { CONSUMABLES, GEAR_BY_ID, RARITY_COLORS } from '../content/items';
import { CHAMPIONS, MONSTERS } from '../content/monsters';
import { NPCS, markFor, titleFor } from '../content/npcs';
import { SKILL_BY_ID, skillDef } from '../content/skills';
import { zoneDef } from '../content/zones';
import { hero } from '../engine/combat';
import { needsTarget } from '../engine/heroskills';
import type { AudioUiScene } from './audio-ui-scene';
import { SLOTS, TILE, type Actor, type Command, type Drop, type World, type WorldEvent } from '../engine/types';
import { actorAt, saveRun, step } from '../engine/world';
import { saveCharacter } from '../save';
import { session } from '../session';
import { poseFor, staffPose } from '../ui/animate';
import { frameOf, groupOf, hasArt, loadGroups, releaseGroups, rigGroup } from '../ui/atlas';
import { RigSprite } from '../ui/rig-sprite';
import { COLORS, HEIGHT, WIDTH } from '../ui/theme';
import { floatText, sparkle, text } from '../ui/widgets';

const STEP = 1 / 60;
const HERO_SCALE = 0.3;
// Props from these folders have no baked-in ground shadow, so the game draws one.
const SHADOWED = ['props/town/', 'props/maple/', 'props/bulk/'];
const HUD_HEIGHT = 180;

// As in Diablo 2, each champion wears its own color: a soft overlay wash that keeps the art's
// shading and outlines, and a ring in the full color. Keyed by spawn, so it's the same next session.
function championColors(a: Actor): { wash: number; ring: number } {
  const hue = ((a.spawnIndex ?? a.id) * 0.618034) % 1;
  return {
    wash: Phaser.Display.Color.HSLToColor(hue, 0.45, 0.5).color,
    ring: Phaser.Display.Color.HSLToColor(hue, 0.85, 0.62).color,
  };
}

interface ActorView {
  sprite: RigSprite | Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  ring?: Phaser.GameObjects.Ellipse;
  label?: Phaser.GameObjects.Text;
  mark?: Phaser.GameObjects.Text;
}

interface DropView {
  icon: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
}

export interface Hover {
  kind: 'monster' | 'npc' | 'drop' | 'exit' | 'waypoint' | 'stash' | 'portal' | 'none';
  id?: number;
  index?: number;
}

export class GameScene extends Phaser.Scene {
  private world!: World;
  private zoneObjects: Phaser.GameObjects.GameObject[] = [];
  // Props and walls that fade when the hero walks behind them.
  private occluders: Phaser.GameObjects.Image[] = [];
  // Zone art with its bounds, hidden while off screen: every rig part and prop is its own
  // quad, so drawing a whole zone costs thousands of them.
  private culled: { o: Phaser.GameObjects.Image | Phaser.GameObjects.Ellipse; x0: number; y0: number; x1: number; y1: number }[] = [];
  private actorViews = new Map<number, ActorView>();
  private dropViews = new Map<number, DropView>();
  private shotViews = new Map<number, Phaser.GameObjects.Image>();
  private effectViews = new Map<number, Phaser.GameObjects.GameObject & { setPosition: (x: number, y: number) => unknown }>();
  private accumulator = 0;
  private leftHeld = false;
  private leftTarget: Hover = { kind: 'none' };
  private rightHeld = false;
  private keyHeld: number | null = null;
  private pendingClick: Command | null = null;
  hover: Hover = { kind: 'none' };
  // The skill on right click, kept with the character so it survives a reload.
  get selectedSkill(): string | null {
    return this.world?.character.rightSkill ?? null;
  }
  set selectedSkill(id: string | null) {
    this.world.character.rightSkill = id;
  }
  private music?: SongName;
  private saveTimer = 0;
  private builtZone = '';
  // The zone whose art is loading; the world waits until it's in.
  private loadingZone = '';
  private loadingText?: Phaser.GameObjects.Text;
  // The previous zone's art groups, kept for a quick trip back.
  private lastGroups: string[] = [];

  constructor() {
    super('game');
  }

  create() {
    if (!session.world) throw new Error('No world');
    this.world = session.world;
    this.actorViews.clear();
    this.dropViews.clear();
    this.shotViews.clear();
    this.effectViews.clear();
    this.builtZone = '';
    this.loadingZone = '';
    // A new game re-creates the scene; the old one's objects are gone.
    this.aura = undefined;
    this.glowing = undefined;
    this.beacon = undefined;
    // A saved right-click skill must still be learned and usable; otherwise the first hotkey's.
    const c = this.world.character;
    const right = c.rightSkill;
    if (!right || !(c.skills[right] ?? 0) || SKILL_BY_ID[right]?.kind === 'passive') this.selectedSkill = c.hotbar.find(Boolean) ?? null;
    this.cameras.main.setBackgroundColor(0x1c2233);
    this.cameras.main.setRoundPixels(true);
    this.enterZone();

    this.input.mouse?.disableContextMenu();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onPointerDown(p));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (p.button === 0) this.leftHeld = false;
      if (p.button === 2) this.rightHeld = false;
    });
    const kb = this.input.keyboard;
    const hotkeys = ['Q', 'W', 'E', 'R'];
    hotkeys.forEach((k, i) => {
      kb?.on(`keydown-${k}`, () => {
        if (this.hud()?.typing) return;
        this.keyHeld = i;
      });
      kb?.on(`keyup-${k}`, () => {
        if (this.keyHeld === i) this.keyHeld = null;
      });
    });
    ['ONE', 'TWO', 'THREE', 'FOUR'].forEach((k, i) => kb?.on(`keydown-${k}`, () => (this.pendingClick = { ...(this.pendingClick ?? {}), drink: i })));
    const saveOnClose = () => this.save();
    window.addEventListener('beforeunload', saveOnClose);
    this.events.once('shutdown', () => {
      window.removeEventListener('beforeunload', saveOnClose);
      this.input.removeAllListeners();
      kb?.removeAllListeners();
    });
    if (!this.scene.isActive('hud')) this.scene.launch('hud');
    else this.scene.get('hud').scene.restart();
    this.scene.bringToTop('audio-ui');
  }

  private hud(): { blocks: (x: number, y: number) => boolean; typing: boolean } | undefined {
    return this.scene.get('hud') as unknown as { blocks: (x: number, y: number) => boolean; typing: boolean };
  }

  // The art groups a zone needs: its props and decals, and its monsters.
  private zoneGroups(): string[] {
    const zone = this.world.zone;
    const def = zoneDef(zone.id);
    const groups = new Set<string>();
    for (const key of [...def.tiles, def.wall ?? '', ...zone.props.map((p) => p.key), ...zone.decals.map((d) => d.key)]) {
      const group = groupOf(key);
      if (group) groups.add(group);
    }
    const monsters = this.world.actors.filter((a) => a.kind === 'monster' && a.ownerId === undefined);
    for (const m of monsters) {
      const group = rigGroup(MONSTERS[m.defId]?.rig ?? '');
      if (group) groups.add(group);
    }
    // Splitting champions and bosses call in regular monsters mid-fight.
    if (monsters.length) groups.add('enemies');
    return [...groups];
  }

  // Loads the zone's art, then builds it and lets go of art no longer needed.
  private enterZone() {
    const id = this.world.zone.id;
    const groups = this.zoneGroups();
    this.loadingZone = id;
    let ready = false;
    loadGroups(this, groups, () => {
      ready = true;
      if (this.loadingZone !== id) return;
      this.loadingZone = '';
      this.loadingText?.destroy();
      this.loadingText = undefined;
      this.buildZone();
      releaseGroups(this, new Set([...groups, ...this.lastGroups]));
      this.lastGroups = groups;
    });
    if (!ready && !this.loadingText) {
      this.loadingText = text(this, WIDTH / 2, HEIGHT / 2 - 60, 'Loading...', { display: true, size: 56 }).setScrollFactor(0).setDepth(200000);
    }
  }

  // Building the zone's ground, walls, props and decals.
  private buildZone() {
    for (const o of this.zoneObjects) o.destroy();
    this.zoneObjects = [];
    this.occluders = [];
    for (const v of this.actorViews.values()) this.destroyActorView(v);
    this.actorViews.clear();
    for (const v of this.dropViews.values()) {
      v.icon.destroy();
      v.label.destroy();
    }
    this.dropViews.clear();
    for (const v of this.shotViews.values()) v.destroy();
    this.shotViews.clear();
    for (const v of this.effectViews.values()) v.destroy();
    this.effectViews.clear();

    const zone = this.world.zone;
    const def = zoneDef(zone.id);
    this.builtZone = zone.id;
    const W = zone.width * TILE;
    const H = zone.height * TILE;
    this.cameras.main.setBounds(-200, -200, W + 400, H + 400 + HUD_HEIGHT);

    // Ground: a tilemap over a tileset texture built from the zone's tile art.
    const tsKey = `tileset/${zone.id}`;
    const tiles = def.tiles;
    if (!this.textures.exists(tsKey)) {
      const canvas = this.textures.createCanvas(tsKey, 128 * (tiles.length + 1), 128);
      const ctx = canvas?.getContext();
      if (canvas && ctx) {
        tiles.forEach((key, i) => {
          const [texture, name] = frameOf(key);
          if (hasArt(this, key)) {
            const f = this.textures.getFrame(texture, name);
            ctx.drawImage(f.source.image as CanvasImageSource, f.cutX, f.cutY, f.cutWidth, f.cutHeight, i * 128, 0, 128, 128);
          }
          else {
            ctx.fillStyle = '#6a8f4e';
            ctx.fillRect(i * 128, 0, 128, 128);
          }
        });
        ctx.fillStyle = '#1c2233';
        ctx.fillRect(tiles.length * 128, 0, 128, 128);
        canvas.refresh();
      }
    }
    const gw = Math.ceil(zone.width / 2);
    const gh = Math.ceil(zone.height / 2);
    const voidTile = tiles.length;
    const data: number[][] = [];
    for (let gy = 0; gy < gh; gy++) {
      const row: number[] = [];
      for (let gx = 0; gx < gw; gx++) {
        let floor = zone.layout !== 'dungeon';
        if (!floor) {
          for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) if (zone.grid[(gy * 2 + dy) * zone.width + gx * 2 + dx] !== 2) floor = true;
        }
        row.push(floor ? (zone.ground[gy * gw + gx] ?? 0) % tiles.length : voidTile);
      }
      data.push(row);
    }
    const map = this.make.tilemap({ data, tileWidth: 128, tileHeight: 128 });
    const tileset = map.addTilesetImage(tsKey, tsKey, 128, 128, 0, 0);
    if (tileset) {
      const layer = map.createLayer(0, tileset, 0, 0);
      if (layer) {
        layer.setDepth(-100000);
        this.zoneObjects.push(layer);
      }
    }

    // Tunnel walls: one block per wall cell that touches floor.
    if (def.wall) {
      for (let cy = 0; cy < zone.height; cy++) {
        for (let cx = 0; cx < zone.width; cx++) {
          if (zone.grid[cy * zone.width + cx] !== 2) continue;
          let touches = false;
          for (let dy = -1; dy <= 1 && !touches; dy++) for (let dx = -1; dx <= 1; dx++) if (zone.grid[(cy + dy) * zone.width + cx + dx] === 0 || zone.grid[(cy + dy) * zone.width + cx + dx] === 1) touches = true;
          if (!touches) continue;
          const img = this.add.image(cx * TILE, cy * TILE - 48, ...frameOf(def.wall)).setOrigin(0, 0).setDepth((cy + 1) * TILE - 1);
          this.zoneObjects.push(img);
          this.occluders.push(img);
        }
      }
    }

    this.beacon = undefined;
    for (const d of zone.decals) {
      if (!hasArt(this, d.key)) continue;
      const img = this.add.image(d.x, d.y, ...frameOf(d.key)).setDepth(-50000).setAlpha(0.92).setAngle(d.angle ?? 0).setScale(d.scale ?? 1);
      this.zoneObjects.push(img);
      if (d.key === 'props/town/dispatchBeacon') this.beacon = img;
    }
    if (zone.waypoint && zone.id !== 'town' && hasArt(this, 'props/town/dispatchBeacon')) {
      this.beacon = this.add.image(zone.waypoint.x, zone.waypoint.y, ...frameOf('props/town/dispatchBeacon')).setDepth(-40000);
      this.zoneObjects.push(this.beacon);
    }
    for (const p of zone.props) {
      if (!hasArt(this, p.key)) continue;
      const img = this.add.image(p.x, p.y, ...frameOf(p.key)).setOrigin(0.5, 1).setDepth(p.y);
      this.zoneObjects.push(img);
      this.occluders.push(img);
      if (SHADOWED.some((s) => p.key.startsWith(s))) {
        this.zoneObjects.push(this.add.ellipse(p.x, p.y - 6, img.width * 0.85, Math.min(60, img.width * 0.22), 0x000000, 0.18).setDepth(-30000));
      }
    }
    // Exits: an arrow and a label.
    zone.exits.forEach((e) => {
      const dir = e.x < W / 2 && zone.layout !== 'dungeon' ? Math.PI : 0;
      const ax = e.x + (dir === Math.PI ? 90 : zone.layout === 'dungeon' ? 0 : -90);
      const arrow = this.add.image(ax, e.y, ...frameOf('ui/goArrow')).setScale(0.4).setRotation(dir).setDepth(e.y + 2);
      const label = text(this, ax, e.y - 70, e.label, { size: 24, weight: 700, color: COLORS.white, stroke: COLORS.outline, strokeWidth: 5 }).setDepth(90000);
      this.tweens.add({ targets: arrow, x: ax + (dir === Math.PI ? -12 : 12), duration: 500, yoyo: true, repeat: -1 });
      this.zoneObjects.push(arrow, label);
    });
    if (zone.stash) {
      this.zoneObjects.push(text(this, zone.stash.x, zone.stash.y - 190, 'Crew Lockers', { size: 22, weight: 700, color: COLORS.white, stroke: COLORS.outline, strokeWidth: 5 }).setDepth(90000));
    }

    const h = hero(this.world);
    this.culled = this.zoneObjects
      .filter((o): o is Phaser.GameObjects.Image | Phaser.GameObjects.Ellipse => o instanceof Phaser.GameObjects.Image || o instanceof Phaser.GameObjects.Ellipse)
      .map((o) => {
        const b = o.getBounds();
        return { o, x0: b.x, y0: b.y, x1: b.right, y1: b.bottom };
      });
    this.cameras.main.centerOn(h.x, h.y + HUD_HEIGHT / 2);
    this.playZoneMusic();
  }

  private playZoneMusic(boss = false) {
    const song = (boss ? 'boss' : zoneDef(this.world.zone.id).music) as SongName;
    if (song !== this.music) {
      this.music = song;
      audio.music(song);
    }
  }

  private destroyActorView(v: ActorView) {
    v.sprite.destroy();
    v.shadow.destroy();
    v.ring?.destroy();
    v.label?.destroy();
    v.mark?.destroy();
  }

  private makeActorView(a: Actor): ActorView {
    const shadow = this.add.ellipse(a.x, a.y, a.radius * 2.6, a.radius * 0.9, 0x000000, 0.25);
    let sprite: RigSprite | Phaser.GameObjects.Image;
    let label: Phaser.GameObjects.Text | undefined;
    let ring: Phaser.GameObjects.Ellipse | undefined;
    let mark: Phaser.GameObjects.Text | undefined;
    if (a.kind === 'hero') {
      sprite = new RigSprite(this, a.x, a.y, CLASSES[this.world.character.classId].rig, HERO_SCALE, 1);
    } else if (a.kind === 'npc') {
      sprite = new RigSprite(this, a.x, a.y, a.defId, 0.55, 1);
      const def = a.npcRole ? NPCS[a.npcRole] : undefined;
      label = text(this, a.x, a.y - 190, def && a.npcRole ? `${def.name}  ·  ${titleFor(a.npcRole, this.world.character.classId)}` : a.defId, { size: 22, weight: 700, color: COLORS.hazardYellow, stroke: COLORS.outline, strokeWidth: 5 });
      mark = text(this, a.x, a.y - 236, '!', { display: true, size: 52, color: COLORS.hazardYellow, stroke: COLORS.outline, strokeWidth: 8 }).setVisible(false);
    } else if (a.ownerId !== undefined) {
      sprite = this.add.image(a.x, a.y, ...frameOf('props/helpers/valetCart')).setOrigin(0.5, 1).setScale(0.42);
    } else {
      const def = MONSTERS[a.defId];
      sprite = new RigSprite(this, a.x, a.y, def?.rig ?? 'bagGrunt', def?.scale ?? 0.25, -1);
      if (a.champion || a.boss) {
        const color = a.boss ? 0xffd84a : championColors(a).ring;
        ring = this.add.ellipse(a.x, a.y, a.radius * 3.2, a.radius * 1.2, color, 0.35).setStrokeStyle(3, color, 0.9);
      }
    }
    const view = { sprite, shadow, ring, label, mark };
    this.actorViews.set(a.id, view);
    return view;
  }

  private gearIds(): string[] {
    const c = this.world.character;
    return SLOTS.map((s) => c.equipment[s]?.base).filter((id): id is string => !!id && !!GEAR_BY_ID[id]);
  }

  private render() {
    const w = this.world;
    const h = hero(w);
    const cam = this.cameras.main;
    const camY = Math.round(h.y + HUD_HEIGHT / 2 - 40);
    cam.centerOn(Math.round(h.x), camY);
    // What's on screen, with a margin; sprites stand on their feet, so allow extra below.
    this.highlight();
    this.drawAura(h);
    const view = { x0: h.x - WIDTH / 2 - 200, x1: h.x + WIDTH / 2 + 200, y0: camY - HEIGHT / 2 - 200, y1: camY + HEIGHT / 2 + 300 };
    for (const c of this.culled) c.o.setVisible(c.x1 > view.x0 && c.x0 < view.x1 && c.y1 > view.y0 && c.y0 < view.y1);

    // Anything drawn in front of the hero that covers them turns see-through.
    for (const img of this.occluders) {
      const left = img.x - img.displayWidth * img.originX;
      const top = img.y - img.displayHeight * img.originY;
      const covers = img.depth > h.y && h.x + 24 > left && h.x - 24 < left + img.displayWidth && h.y > top + 30 && h.y - 100 < top + img.displayHeight;
      const target = covers ? 0.45 : 1;
      if (img.alpha !== target) img.setAlpha(img.alpha + Math.sign(target - img.alpha) * Math.min(0.08, Math.abs(target - img.alpha)));
    }

    const seen = new Set<number>();
    for (const a of w.actors) {
      seen.add(a.id);
      const v = this.actorViews.get(a.id) ?? this.makeActorView(a);
      const onScreen = a.x > view.x0 && a.x < view.x1 && a.y > view.y0 && a.y < view.y1;
      for (const o of [v.sprite, v.shadow, v.ring, v.label]) o?.setVisible(onScreen);
      if (!onScreen) {
        v.mark?.setVisible(false);
        continue;
      }
      const depth = a.y;
      v.shadow.setPosition(a.x, a.y).setDepth(depth - 2);
      v.ring?.setPosition(a.x, a.y).setDepth(depth - 1);
      v.label?.setPosition(a.x, a.y - 190).setDepth(90000);
      if (v.label && a.kind === 'npc') v.label.setScale(this.hover.kind === 'npc' && this.hover.id === a.id ? 1.15 : 1);
      if (v.mark && a.npcRole) {
        const mark = markFor(a.npcRole, w.character);
        v.mark.setVisible(!!mark);
        if (mark) v.mark.setText(mark).setPosition(a.x, a.y - 236 + Math.sin(w.time * 4) * 6).setDepth(90000);
      }
      if (v.sprite instanceof RigSprite) {
        v.sprite.setPosition(a.x, a.y).setDepth(depth);
        if (a.kind !== 'npc') v.sprite.setFacing(a.facing);
        v.sprite.pose(a.kind === 'npc' ? staffPose(w.time, a.id) : poseFor(a, a.kind === 'hero'));
        if (a.kind === 'hero') v.sprite.setGear(this.gearIds());
        // Chilled trash looks frosty; champions wear their color.
        if (a.buffs.chill > 0) v.sprite.tint(0xbfe6ff);
        else if (a.champion) v.sprite.tint(championColors(a).wash, Phaser.TintModes.OVERLAY);
        else v.sprite.tint(undefined);
      } else {
        v.sprite.setPosition(a.x, a.y).setDepth(depth);
        if (a.ownerId !== undefined) {
          v.sprite.setFlipX(a.facing < 0);
          // Ram: rear back, lunge at the target as the hit lands, then roll back. Beep Beep! lunges harder.
          const act = a.state === 'attack' ? a.action : undefined;
          let lunge = 0;
          if (act) {
            const p = a.stateTime / act.duration;
            const hit = act.impactAt / act.duration;
            const reach = act.skill === 'charge' ? 46 : 30;
            if (p < hit * 0.6) lunge = -12 * (p / (hit * 0.6));
            else if (p < hit) lunge = -12 + (reach + 12) * ((p - hit * 0.6) / (hit * 0.4));
            else lunge = reach * (1 - Math.min(1, (p - hit) / (1 - hit))) ** 2;
          }
          (v.sprite as Phaser.GameObjects.Image).setPosition(a.x + lunge * a.facing, a.y).setAngle(lunge * 0.35 * a.facing).setScale(0.42 * (1 + Math.max(0, lunge) / 300), 0.42 * (1 - Math.max(0, lunge) / 400));
        }
      }
      const fade = a.state === 'dead' ? Math.max(0, 1 - Math.max(0, a.deadTime - 1) / 1.4) : 1;
      const blink = a.kind === 'hero' && a.state === 'dead' ? 0.6 : 1;
      v.sprite.setAlpha(fade * blink);
      v.shadow.setAlpha(0.25 * fade);
      v.ring?.setAlpha(fade);
    }
    for (const [id, v] of this.actorViews) {
      if (seen.has(id)) continue;
      this.destroyActorView(v);
      this.actorViews.delete(id);
    }

    // Drops: an icon on the ground and a name label above it.
    const dropsSeen = new Set<number>();
    for (const d of w.drops) {
      dropsSeen.add(d.id);
      const v = this.dropViews.get(d.id) ?? this.makeDropView(d);
      const bounce = d.age < 0.45 ? Math.sin((d.age / 0.45) * Math.PI) * 40 : 0;
      v.icon.setPosition(d.x, d.y - bounce).setDepth(d.y);
      v.label.setPosition(d.x, d.y - 52).setDepth(80000 + d.y);
      const hovered = this.hover.kind === 'drop' && this.hover.id === d.id;
      v.label.setScale(hovered ? 1.12 : 1);
      v.label.setBackgroundColor(hovered ? '#2a1c12' : '#1b2340cc');
    }
    for (const [id, v] of this.dropViews) {
      if (dropsSeen.has(id)) continue;
      v.icon.destroy();
      v.label.destroy();
      this.dropViews.delete(id);
    }

    const shotsSeen = new Set<number>();
    for (const p of w.projectiles) {
      shotsSeen.add(p.id);
      let img = this.shotViews.get(p.id);
      if (!img) {
        const key = `fx/${p.kind}`;
        // A rolling tote is a big piercing bin.
        const size = p.kind === 'bale' || p.pierce ? 84 : 52;
        img = this.add.image(p.x, p.y, ...frameOf(hasArt(this, key) ? key : 'fx/spark')).setDisplaySize(size, size);
        this.shotViews.set(p.id, img);
      }
      img.setPosition(p.x, p.y - p.z).setDepth(p.y + 40);
      img.setAngle(p.kind === 'bale' || p.pierce ? img.angle + 9 * Math.sign(p.vx || 1) : img.angle + 14);
    }
    for (const [id, img] of this.shotViews) {
      if (shotsSeen.has(id)) continue;
      img.destroy();
      this.shotViews.delete(id);
    }

    const effectsSeen = new Set<number>();
    for (const e of w.effects) {
      effectsSeen.add(e.id);
      let view = this.effectViews.get(e.id);
      if (!view) {
        view = this.makeEffectView(e.kind, e.radius);
        this.effectViews.set(e.id, view);
      }
      view.setPosition(e.x, e.y);
      const obj = view as unknown as Phaser.GameObjects.Image;
      if (e.kind === 'portal') obj.setAngle(obj.angle + 2);
      if (Number.isFinite(e.maxTtl)) obj.setAlpha(Math.min(1, e.ttl / 0.6) * (e.kind === 'stink' ? 0.75 : 1));
    }
    for (const [id, v] of this.effectViews) {
      if (effectsSeen.has(id)) continue;
      v.destroy();
      this.effectViews.delete(id);
    }
  }

  // A glow around the hovered townsperson, drop or beacon, and a hand cursor over anything clickable.
  // Toolbox Talk's protection: a turning hazard-stripe ring and a soft glow at the hero's feet,
  // fading out over its last two seconds.
  private aura?: Phaser.GameObjects.Graphics;
  private drawAura(h: Actor) {
    const left = h.state === 'dead' ? 0 : h.buffs.protectionUp;
    if (left <= 0) {
      this.aura?.clear();
      return;
    }
    const g = (this.aura ??= this.add.graphics());
    const t = this.world.time;
    const fade = Math.min(1, left / 2);
    const pulse = 0.5 + 0.5 * Math.sin(t * 4);
    const rx = 70;
    const ry = 30;
    g.clear().setPosition(h.x, h.y).setDepth(h.y - 3);
    g.fillStyle(COLORS.hazardYellow, (0.1 + 0.08 * pulse) * fade).fillEllipse(0, 0, rx * 2, ry * 2);
    // Eight dashes chasing around the ring.
    for (let k = 0; k < 8; k++) {
      const a0 = t * 1.6 + (k / 8) * Math.PI * 2;
      g.lineStyle(7, k % 2 ? COLORS.outline : COLORS.hazardYellow, 0.85 * fade).beginPath();
      for (let s = 0; s <= 6; s++) {
        const a = a0 + (s / 6) * 0.55;
        const x = Math.cos(a) * rx;
        const y = Math.sin(a) * ry;
        if (s === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.strokePath();
    }
  }

  // The zone's dispatch beacon, so hovering it can light it up.
  private beacon?: Phaser.GameObjects.Image;
  private glowing?: { obj: Phaser.GameObjects.Image; glow: Phaser.Filters.Glow };
  private highlight() {
    const hv = this.hover;
    let target: Phaser.GameObjects.Image | undefined;
    if (hv.kind === 'npc' && hv.id !== undefined) target = this.actorViews.get(hv.id)?.sprite as Phaser.GameObjects.Image | undefined;
    else if (hv.kind === 'drop' && hv.id !== undefined) target = this.dropViews.get(hv.id)?.icon;
    else if (hv.kind === 'waypoint') target = this.beacon;
    if (this.glowing && (this.glowing.obj !== target || !this.glowing.obj.active)) {
      if (this.glowing.obj.active) this.glowing.obj.filters?.internal.remove(this.glowing.glow);
      this.glowing = undefined;
    }
    if (target && !this.glowing) {
      target.enableFilters();
      const glow = target.filters?.internal.addGlow(COLORS.hazardYellow, 9, 0, 1, false, 10, 12);
      if (glow) this.glowing = { obj: target, glow };
    }
    this.input.setDefaultCursor(hv.kind === 'none' ? 'default' : 'pointer');
  }

  private makeDropView(d: Drop): DropView {
    let key = 'items/acornPile';
    let name = `${d.acorns ?? 0} acorns`;
    let color: number = COLORS.gold;
    if (d.item) {
      const gear = GEAR_BY_ID[d.item.base];
      key = gear ? `icon/${gear.id}` : (CONSUMABLES[d.item.base]?.art ?? 'items/waterBottle');
      name = d.item.name;
      color = RARITY_COLORS[d.item.rarity];
    }
    const icon = this.add.image(d.x, d.y, ...frameOf(hasArt(this, key) ? key : 'fx/spark'));
    icon.setScale(Math.min(64 / icon.width, 64 / icon.height)).setOrigin(0.5, 0.85);
    const label = text(this, d.x, d.y - 52, name, { size: 20, weight: 700, color, stroke: COLORS.outline, strokeWidth: 4 });
    label.setPadding(8, 3, 8, 3);
    if (d.item && (d.item.rarity === 'heavyDuty' || d.item.rarity === 'legendary')) sparkle(this, d.x, d.y - 30, [color, 0xffffff], 20);
    const view = { icon, label };
    this.dropViews.set(d.id, view);
    return view;
  }

  private makeEffectView(kind: string, radius: number) {
    switch (kind) {
      case 'portal':
        return this.add.image(0, 0, ...frameOf('ui/portal')).setDisplaySize(170, 170).setDepth(-20000);
      case 'stink':
        return this.add.image(0, 0, ...frameOf('fx/stink')).setDisplaySize(radius * 2, radius * 1.4).setDepth(-20000);
      case 'puddle':
        return this.add.ellipse(0, 0, radius * 2, radius * 1.1, 0x7cc6f0, 0.45).setStrokeStyle(3, 0x4a90c2, 0.8).setDepth(-20000);
      case 'storm':
        // The route's drop zone: a dashed-looking ring on the ground.
        return this.add.ellipse(0, 0, radius * 2, radius * 1.6, COLORS.allyGreen, 0.12).setStrokeStyle(5, COLORS.allyGreenLight, 0.8).setDepth(-20000);
      default:
        return this.add.ellipse(0, 0, radius * 2, radius, 0xffffff, 0.3).setDepth(-20000);
    }
  }

  // The thing under the mouse.
  private findHover(px: number, py: number): Hover {
    const w = this.world;
    const p = this.cameras.main.getWorldPoint(px, py);
    // Drops: the item, its name tag, or close to either. The nearest wins when they overlap.
    let drop: { id: number; d: number } | null = null;
    for (const d of w.drops) {
      const v = this.dropViews.get(d.id);
      const tag = v ? Phaser.Geom.Rectangle.Inflate(v.label.getBounds(), 10, 8) : null;
      const dist = Math.hypot(d.x - p.x, d.y - 24 - p.y);
      if ((tag?.contains(p.x, p.y) || dist < 56) && (!drop || dist < drop.d)) drop = { id: d.id, d: dist };
    }
    if (drop) return { kind: 'drop', id: drop.id };
    // Townsfolk: anywhere on their picture or name, with some room around it.
    for (const a of w.actors) {
      if (a.kind !== 'npc') continue;
      const v = this.actorViews.get(a.id);
      if (!v) continue;
      const box = Phaser.Geom.Rectangle.Inflate((v.sprite as Phaser.GameObjects.Image).getBounds(), 24, 16);
      if (box.contains(p.x, p.y) || v.label?.getBounds().contains(p.x, p.y)) return { kind: 'npc', id: a.id };
    }
    const a = actorAt(w, p.x, p.y);
    if (a) return { kind: a.kind === 'npc' ? 'npc' : 'monster', id: a.id };
    const portal = w.effects.find((e) => e.kind === 'portal');
    if (portal && Math.hypot(portal.x - p.x, portal.y - p.y) < 120) return { kind: 'portal' };
    if (w.zone.waypoint && Math.hypot(w.zone.waypoint.x - p.x, (w.zone.waypoint.y - 30) - p.y) < 130) return { kind: 'waypoint' };
    const lockers = w.zone.stash;
    if (lockers && Math.abs(lockers.x - p.x) < 110 && p.y > lockers.y - 220 && p.y < lockers.y + 30) return { kind: 'stash' };
    const exit = w.zone.exits.findIndex((e) => Math.hypot(e.x - p.x, e.y - p.y) < 140);
    if (exit >= 0) return { kind: 'exit', index: exit };
    return { kind: 'none' };
  }

  private get helpOpen(): boolean {
    return (this.scene.get('audio-ui') as AudioUiScene).helpOpen;
  }

  private onPointerDown(p: Phaser.Input.Pointer) {
    if (this.helpOpen || this.hud()?.blocks(p.x, p.y)) return;
    if (p.button === 2) {
      this.rightHeld = true;
      return;
    }
    if (p.button !== 0) return;
    this.leftHeld = true;
    const hover = this.findHover(p.x, p.y);
    this.leftTarget = hover;
    const world = this.cameras.main.getWorldPoint(p.x, p.y);
    const shift = this.input.keyboard?.addKey('SHIFT').isDown;
    if (shift) this.pendingClick = { attackAt: { x: world.x, y: world.y } };
    else if (hover.kind === 'monster' || hover.kind === 'npc') this.pendingClick = { targetId: hover.id };
    else if (hover.kind === 'drop') this.pendingClick = { pickupId: hover.id };
    else if (hover.kind === 'exit') this.pendingClick = { useExit: hover.index };
    else if (hover.kind === 'waypoint') this.pendingClick = { useWaypoint: true };
    else if (hover.kind === 'stash') this.pendingClick = { useStash: true };
    else if (hover.kind === 'portal') this.pendingClick = { usePortal: true };
    else this.pendingClick = { moveTo: { x: world.x, y: world.y } };
  }

  // This frame's command from clicks, held buttons and keys.
  private readInput(): Command {
    const pointer = this.input.activePointer;
    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const overUi = this.hud()?.blocks(pointer.x, pointer.y) ?? false;
    this.hover = overUi ? { kind: 'none' } : this.findHover(pointer.x, pointer.y);
    const cmd: Command = this.pendingClick ?? {};
    this.pendingClick = null;
    const castAt = (skill: string) => {
      const target = this.hover.kind === 'monster' ? this.hover.id : undefined;
      if (needsTarget(skill) && target === undefined && skill !== 'attack') return { cast: { skill, x: world.x, y: world.y } };
      return { cast: { skill, x: world.x, y: world.y, targetId: target } };
    };
    const c = this.world.character;
    if (this.keyHeld !== null) {
      // Hotkeys just cast; the right-click skill changes only when you pick it.
      const skill = c.hotbar[this.keyHeld];
      if (skill) Object.assign(cmd, castAt(skill));
    } else if (this.rightHeld && this.selectedSkill && !overUi) {
      Object.assign(cmd, castAt(this.selectedSkill));
    } else if (this.leftHeld && !cmd.moveTo && !cmd.targetId && Object.keys(cmd).length === 0 && !overUi) {
      // Holding the button: keep walking, or keep hitting the same target.
      const t = this.leftTarget;
      const alive = t.kind === 'monster' && this.world.actors.some((a) => a.id === t.id && a.state !== 'dead');
      if (alive) cmd.targetId = t.id;
      else if (t.kind === 'none' || t.kind === 'monster') cmd.moveTo = { x: world.x, y: world.y };
    }
    return cmd;
  }

  update(_time: number, delta: number) {
    // The help sheet pauses the game.
    if (this.helpOpen) {
      this.leftHeld = false;
      this.rightHeld = false;
      return;
    }
    if (this.loadingZone) return;
    const dt = Math.min(delta / 1000, 0.05);
    this.accumulator += dt;
    let cmd = this.readInput();
    while (this.accumulator >= STEP) {
      step(this.world, cmd, STEP);
      // Clicks apply once; held movement repeats every frame anyway.
      cmd = cmd.moveTo && !cmd.cast ? { moveTo: cmd.moveTo } : {};
      this.accumulator -= STEP;
      this.handleEvents();
    }
    if (this.world.zone.id !== this.builtZone) {
      this.enterZone();
      if (this.loadingZone) return;
    }
    this.render();
    this.saveTimer -= dt;
    if (this.saveTimer <= 0) {
      this.saveTimer = 20;
      this.save();
    }
  }

  save() {
    this.world.character.run = saveRun(this.world);
    session.slot = saveCharacter(this.world.character, session.slot);
  }

  // Saves, then goes back to the title screen's character list.
  quitToTitle() {
    this.save();
    session.world = undefined;
    this.scene.stop('hud');
    this.cameras.main.fadeOut(250, 27, 35, 64);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('title'));
  }

  private handleEvents() {
    const w = this.world;
    for (const e of w.events) this.onEvent(e);
    w.events = [];
  }

  private onEvent(e: WorldEvent) {
    const w = this.world;
    this.game.events.emit('world-event', e);
    switch (e.kind) {
      case 'hit': {
        floatText(this, e.x + (Math.random() - 0.5) * 30, e.y - 120, String(e.damage), e.heroHit ? 0xff6b5e : 0xfff1a8, e.heroHit ? 30 : 26);
        const v = this.actorViews.get(e.targetId);
        if (v?.sprite instanceof RigSprite) v.sprite.flash(e.heroHit ? 0xff9a8a : 0xffffff, 70);
        audio.sfx(e.heroHit ? 'heroHurt' : 'hit');
        if (e.heroHit) this.cameras.main.shake(90, 0.003);
        break;
      }
      case 'death': {
        const a = w.actors.find((x) => x.id === e.actorId);
        sparkle(this, e.x, e.y - 60, [COLORS.allyGreenLight, COLORS.gold, 0xffffff], a?.boss ? 60 : 18);
        audio.sfx(a?.boss ? 'stageClear' : 'cleanedUp');
        if (a?.boss) {
          this.cameras.main.shake(300, 0.008);
          this.playZoneMusic(false);
        }
        break;
      }
      case 'swing':
        audio.sfx('swing');
        break;
      case 'cast': {
        if (e.skill === 'attack') break;
        const kind = skillDef(e.skill).kind;
        const sound: Record<string, Parameters<typeof audio.sfx>[0]> = { projectile: 'throw', lob: 'throw', throw: 'throw', cone: 'special', nova: 'pound', shout: 'bossRoar', buff: 'power', summon: 'summon', blink: 'jump', dash: 'charge', spin: 'special', storm: 'summon', melee: 'bigHit' };
        const s = sound[kind];
        if (s) audio.sfx(s);
        break;
      }
      case 'burst':
        this.burst(e.x, e.y, e.radius, e.fx);
        break;
      case 'levelUp': {
        const h = hero(w);
        audio.sfx('stageClear');
        sparkle(this, h.x, h.y - 80, [COLORS.gold, 0xffffff, COLORS.allyGreenLight], 70);
        floatText(this, h.x, h.y - 200, `Level ${e.level}!`, COLORS.gold, 54);
        this.save();
        break;
      }
      case 'pickup':
        audio.sfx(e.label.includes('acorn') ? 'coin' : 'click');
        break;
      case 'drop':
        if (e.rarity === 'legendary' || e.rarity === 'heavyDuty') audio.sfx('power');
        break;
      case 'potion':
        audio.sfx('heal');
        break;
      case 'heroDown':
        audio.sfx('heroDown');
        break;
      case 'boss':
        audio.sfx('bossRoar');
        this.playZoneMusic(true);
        break;
      case 'zone':
        this.save();
        break;
      case 'quest':
        audio.sfx('waveClear');
        this.save();
        break;
      case 'waypointFound':
        audio.sfx('go');
        break;
      case 'noHustle':
        audio.sfx('guard');
        break;
      default:
        break;
    }
  }

  private burst(x: number, y: number, radius: number, fx: string) {
    if (fx === 'can' || fx === 'bag') {
      const img = this.add.image(x, y - 300, ...frameOf(`fx/${fx}`)).setDisplaySize(48, 48).setDepth(y + 50);
      this.tweens.add({ targets: img, y, angle: 360, duration: 260, ease: 'Quad.easeIn', onComplete: () => {
        sparkle(this, x, y, [0xcbd5e1, 0xffffff], 6);
        img.destroy();
      } });
      return;
    }
    if (fx === 'sparkle') {
      sparkle(this, x, y - 60, [COLORS.allyGreenLight, 0xffffff], 24);
      return;
    }
    const keys: Record<string, string> = { ice: 'fx/ice', compost: 'fx/compost', splat: 'fx/splat', leaf: 'fx/leaf', box: 'fx/box', drop: 'fx/drop', notice: 'fx/notice' };
    const key = keys[fx];
    if (key && hasArt(this, key)) {
      const img = this.add.image(x, y, ...frameOf(key)).setDisplaySize(radius * 0.6, radius * 0.6).setDepth(y + 60).setAlpha(0.95);
      this.tweens.add({ targets: img, displayWidth: radius * 2, displayHeight: radius * 1.5, alpha: 0, duration: 420, onComplete: () => img.destroy() });
    }
    const ringColor = fx === 'ice' || fx === 'drop' ? 0x9fdcff : fx === 'shout' || fx === 'shield' ? COLORS.hazardYellow : fx === 'compost' ? 0x8fbf4a : fx === 'box' ? 0xc8975a : 0xfff1d6;
    const ring = this.add.ellipse(x, y, 20, 10).setStrokeStyle(8, ringColor, 0.9).setDepth(y + 55);
    this.tweens.add({ targets: ring, width: radius * 2, height: radius * 1.2, alpha: 0, duration: 380, ease: 'Cubic.easeOut', onComplete: () => ring.destroy() });
    if (fx === 'shockwave') this.cameras.main.shake(150, 0.006);
  }

  // Lets the HUD send orders (beacon travel, using a radio).
  command(cmd: Command) {
    this.pendingClick = { ...(this.pendingClick ?? {}), ...cmd };
  }

  // For the HUD: a world point's position on screen.
  toScreen(x: number, y: number): { x: number; y: number } {
    const cam = this.cameras.main;
    return { x: (x - cam.worldView.x) * cam.zoom, y: (y - cam.worldView.y) * cam.zoom };
  }

  // For the HUD: who's under the mouse.
  hoverInfo(): { name: string; hp: number; maxHp: number; sub?: string; boss?: boolean } | null {
    const h = this.hover;
    if (h.kind !== 'monster' || h.id === undefined) return null;
    const a = this.world.actors.find((x) => x.id === h.id);
    if (!a || a.state === 'dead') return null;
    const def = MONSTERS[a.defId];
    const name = a.uniqueName ? `${a.uniqueName} the ${def?.name ?? ''}` : (def?.name ?? a.defId);
    return { name, hp: a.hp, maxHp: a.maxHp, sub: a.champion ? CHAMPIONS[a.champion].name : `Level ${a.level}`, boss: a.boss };
  }

  get screenSize() {
    return { width: WIDTH, height: HEIGHT };
  }
}
