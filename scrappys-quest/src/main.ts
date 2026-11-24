// Runs first: brings saves over from quest.allywaste.com before anything reads storage.
import './handoff';

import '@fontsource/lilita-one/400.css';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';

import * as Phaser from 'phaser';

import { AudioUiScene } from './scenes/audio-ui-scene';
import { BootScene } from './scenes/boot-scene';
import { GameScene } from './scenes/game-scene';
import { HudScene } from './scenes/hud-scene';
import { TitleScene } from './scenes/title-scene';
import { COLORS, HEIGHT, WIDTH, hex } from './ui/theme';

// Phaser measures text when it's created, so the web fonts must be ready first.
await Promise.all([
  document.fonts.load('40px "Lilita One"'),
  document.fonts.load('500 20px Fredoka'),
  document.fonts.load('600 20px Fredoka'),
  document.fonts.load('700 20px Fredoka'),
]);

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: WIDTH,
  height: HEIGHT,
  backgroundColor: hex(COLORS.night),
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  // Right click casts, so the browser menu stays out of the way.
  disableContextMenu: true,
  // HudScene and AudioUiScene draw over the world.
  scene: [BootScene, TitleScene, GameScene, HudScene, AudioUiScene],
});

if (import.meta.env.DEV) {
  // Handy for poking at scenes from the browser console.
  Object.assign(window, { game });
  // A hidden editor preview pane never fires requestAnimationFrame; keep the game ticking there.
  let ticked = false;
  requestAnimationFrame(() => (ticked = true));
  setTimeout(() => {
    if (!ticked) setInterval(() => game.step(performance.now(), 1000 / 60), 1000 / 60);
  }, 1000);
}
