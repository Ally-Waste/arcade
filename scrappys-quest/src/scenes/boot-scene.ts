import * as Phaser from 'phaser';

import { preloadGroups } from '../ui/atlas';
import { COLORS, HEIGHT, WIDTH } from '../ui/theme';
import { text } from '../ui/widgets';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  preload() {
    this.cameras.main.setBackgroundColor(COLORS.night);
    text(this, WIDTH / 2, HEIGHT / 2 - 80, "Scrappy's Quest", { display: true, size: 72 });
    const track = this.add.rectangle(WIDTH / 2, HEIGHT / 2 + 20, 600, 28, 0x0f1428).setStrokeStyle(4, COLORS.outline);
    const fill = this.add.rectangle(track.x - 296, track.y, 0, 20, COLORS.allyGreen).setOrigin(0, 0.5);
    this.load.on('progress', (p: number) => fill.setSize(592 * p, 20));
    // Maple Court's props dress the title screen.
    preloadGroups(this, ['core', 'maple']);
  }

  create() {
    const g = this.add.graphics();
    g.fillStyle(0xffffff, 1);
    g.fillCircle(8, 8, 8);
    g.generateTexture('fx/spark', 16, 16);
    g.clear();
    g.fillStyle(0xffffff, 1);
    g.fillCircle(64, 64, 64);
    g.generateTexture('fx/disc', 128, 128);
    g.destroy();
    this.scene.launch('audio-ui');
    this.scene.start('title');
  }
}
