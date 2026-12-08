import { MusicPlayer } from './music';
import { SFX, type SfxName } from './sfx';
import { SONGS, type SongName } from './songs';
import { Synth } from './synth';

// Named for the game's working title; kept so existing saves carry over.
const KEY = 'long-haul:audio:v1';
// The same effect fired faster than this (a fan of cards, a multi-hit) is played once.
const REPEAT_GAP_S = 0.04;

interface AudioPrefs {
  music: boolean;
  sfx: boolean;
}

function loadPrefs(): AudioPrefs {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (raw) return { music: true, sfx: true, ...(JSON.parse(raw) as Partial<AudioPrefs>) };
  } catch {
    // Fall through to defaults.
  }
  return { music: true, sfx: true };
}

// Browsers only allow sound after a click or key press, so the synth starts on the first one.
class GameAudio {
  private synth?: Synth;
  private player?: MusicPlayer;
  private song?: SongName;
  private lastPlayed = new Map<SfxName, number>();
  prefs = loadPrefs();

  constructor() {
    const unlock = () => {
      this.start();
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
    // Capture phase, so the very first click's own sound effect isn't lost.
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
  }

  private start() {
    if (this.synth) return;
    const synth = new Synth(new AudioContext());
    this.synth = synth;
    this.player = new MusicPlayer(synth);
    this.applyPrefs();
    void synth.ctx.resume();
    if (this.song && this.prefs.music) this.player.play(SONGS[this.song]);
  }

  sfx(name: SfxName) {
    const synth = this.synth;
    if (!synth || !this.prefs.sfx || synth.ctx.state !== 'running') return;
    const last = this.lastPlayed.get(name) ?? -1;
    if (synth.now - last < REPEAT_GAP_S) return;
    this.lastPlayed.set(name, synth.now);
    SFX[name](synth, synth.sfx, synth.now + 0.005);
  }

  music(song: SongName | null) {
    this.song = song ?? undefined;
    if (!this.player) return;
    if (!song || !this.prefs.music) this.player.stop();
    else this.player.play(SONGS[song]);
  }

  toggleMusic() {
    this.prefs.music = !this.prefs.music;
    this.savePrefs();
    this.music(this.song ?? null);
  }

  toggleSfx() {
    this.prefs.sfx = !this.prefs.sfx;
    this.savePrefs();
  }

  private applyPrefs() {
    if (this.synth) this.synth.sfx.gain.value = this.prefs.sfx ? 0.7 : 0;
  }

  private savePrefs() {
    this.applyPrefs();
    try {
      globalThis.localStorage?.setItem(KEY, JSON.stringify(this.prefs));
    } catch {
      // Prefs just won't persist.
    }
  }
}

export const audio = new GameAudio();
export type { SfxName, SongName };
