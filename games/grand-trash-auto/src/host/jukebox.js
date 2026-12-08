// A jukebox for the big screen. It plays 30-second highlights of the songs in
// public/music, and the music follows the game: a few songs belong to a
// moment (the opening, the last seconds, the lobby, the score screen) and
// the rest to a part of town, so what plays is where the truck is. Songs
// whose file is missing are greyed. The songs are licensed and not in the
// repository (public/music/README.txt), so without them the jukebox is silent.

import { BASE } from "../shared/base.js";

const CLIP = 30;
const FADE = 1.5;
const VOLUME = 0.55;
const SWITCH_AFTER = 6; // seconds a song gets before the part of town the truck has moved to takes over

export class Jukebox {
  constructor(root) {
    this.root = root;
    this.tracks = [];
    this.i = -1;
    this.on = false;
    this.muted = false;
    this.fired = new Set(); // songs whose moment has come this shift
    this.queued = null; // a song waiting for the one playing to have had its turn
    this.zone = null; // the part of town the truck is in: garden, strip, luxury, urban
    this.plays = 0; // counts songs started, to tell which was heard longest ago
    this.pin = null; // a song to keep coming back to (lobby, results)
    this.userOff = false; // the music was turned off by hand
    this.held = false; // paused along with the game
    // A browser that held a song back lets it go on the next click or key.
    for (const type of ["pointerdown", "keydown"]) addEventListener(type, () => this.on && !this.held && this.deck.el.paused && this.start(this.deck), true);
    // Two players: one sounds while the other holds the next song, already
    // loaded and wound to its highlight, so songs cross-fade with no gap.
    this.decks = [0, 1].map(() => {
      const el = new Audio();
      el.preload = "auto";
      const deck = { el, i: -1, live: false, outAt: 0, outFrom: 0 };
      el.addEventListener("ended", () => deck === this.deck && this.on && this.next());
      el.addEventListener("error", () => deck === this.deck && this.on && deck.i >= 0 && this.next());
      return deck;
    });
    this.deck = this.decks[0];
    setInterval(() => this.tick(), 40);
    root.innerHTML = `<button class="jb-now" title="J: play or stop · N: next"><b>♪</b><span><i class="jb-title">Jukebox</i><small class="jb-artist">Loading…</small></span><em class="jb-bar"><u></u></em></button><ol class="jb-list"></ol>`;
    this.title = root.querySelector(".jb-title");
    this.artist = root.querySelector(".jb-artist");
    this.bar = root.querySelector(".jb-bar u");
    this.list = root.querySelector(".jb-list");
    root.querySelector(".jb-now").addEventListener("click", () => this.toggle());
    this.list.addEventListener("click", (e) => {
      const li = e.target.closest("li[data-i]");
      if (li && !li.classList.contains("missing")) this.play(Number(li.dataset.i));
    });
    this.load();
  }

  async load() {
    try {
      const all = await (await fetch(BASE + "music/tracks.json")).json();
      // Which song files are there is known when the game is built (vite.config.js), so a missing one is never
      // asked for.
      this.tracks = all.map((t) => ({ ...t, ok: __SONG_FILES__.includes(t.file) }));
    } catch {
      this.tracks = [];
    }
    this.pin = this.find("lobby");
    this.render();
  }

  get ready() {
    return this.tracks.some((t) => t.ok);
  }

  render() {
    this.list.innerHTML = this.tracks
      .map((t, i) => `<li data-i="${i}" class="${t.ok ? "" : "missing"}${i === this.i && this.on ? " playing" : ""}"><b>${t.title}</b>${t.artist ? `<small>${t.artist}</small>` : ""}</li>`)
      .join("");
    const t = this.on ? this.tracks[this.i] : null;
    this.root.classList.toggle("on", !!t);
    this.title.textContent = t ? t.title : "Jukebox";
    this.artist.textContent = t?.artist ?? "";
    if (!t) this.bar.style.width = "0";
  }

  toggle() {
    this.userOff = this.on;
    if (this.on) this.stop();
    else this.next();
    return this.on;
  }

  // The song that belongs to a moment of the game (see README.txt), or null.
  find(when) {
    const i = this.tracks.findIndex((t) => t.ok && t.when === when);
    return i < 0 ? null : i;
  }

  // A new shift: no moment has come yet, and every part of town starts on
  // its first song.
  reset() {
    this.fired.clear();
    this.queued = this.pin = this.zone = null;
    this.userOff = false;
    for (const t of this.tracks) t.last = 0;
  }

  // A moment of the game has come: bring in its song at once, once a shift.
  // `pin` keeps it coming back, and the parts of town out of it, until the
  // next reset.
  trigger(when, { pin = false } = {}) {
    const i = this.find(when);
    if (pin) this.pin = i;
    if (i === null || this.fired.has(i)) return;
    this.fired.add(i);
    if (this.userOff || (this.on && this.i === i)) return;
    this.queued = null;
    this.play(i);
  }

  // The song for a part of town: of those that belong there, the one heard
  // longest ago (the first listed, to begin with). `not` is passed over
  // where there is a choice. Null where no song belongs.
  pickFor(zone, not = -1) {
    const all = this.tracks.map((t, i) => i).filter((i) => this.tracks[i].ok && this.tracks[i].where?.includes(zone));
    const from = all.length > 1 ? all.filter((i) => i !== not) : all;
    return from.sort((x, y) => (this.tracks[x].last || 0) - (this.tracks[y].last || 0) || x - y)[0] ?? null;
  }

  // The truck is in another part of town. If the song playing does not
  // belong there, one that does is lined up; tick() brings it in once the
  // song playing has had a few seconds (the opening song is never cut).
  setZone(zone) {
    if (zone === this.zone) return;
    // The strip between properties is a short drive with a sound of its own:
    // its song comes in the moment the truck turns onto it and goes the
    // moment it turns off, not a few seconds later like the rest.
    this.sharp = zone === "strip" || this.zone === "strip";
    this.zone = zone;
    if (this.userOff || this.pin !== null || !this.on) return;
    this.queued = this.tracks[this.i]?.where?.includes(zone) ? null : this.pickFor(zone);
  }

  // Skip by hand: the next song on the list, whatever its moment.
  skip() {
    this.queued = this.pin = null;
    const i = this.after(this.i);
    if (i < 0) return this.stop();
    this.play(i);
  }

  // What follows the song playing: one that is waiting, the pinned one, the
  // sunrise song after the opener, the next song for this part of town, or
  // (nowhere in particular: the music was started by hand) the next on the list.
  upNext() {
    if (!this.ready) return -1;
    if (this.queued !== null) return this.queued;
    if (this.pin !== null) return this.pin;
    if (this.tracks[this.i]?.when === "start" && this.find("sunrise") !== null) return this.find("sunrise");
    const here = this.zone === null ? null : this.pickFor(this.zone, this.i);
    return here ?? this.after(this.i);
  }

  // The song a shift opens with: the first one that carries turn cues.
  opener() {
    return this.tracks.findIndex((t) => t.ok && t.cues?.length);
  }

  // Where the live song is, in its own seconds.
  position() {
    return this.on && !this.deck.el.paused ? { track: this.tracks[this.i], at: this.deck.el.currentTime } : null;
  }

  // Hold the music while the game is paused, so the two stay in step.
  hold(yes) {
    this.held = yes;
    if (!this.on) return;
    if (yes) this.deck.el.pause();
    else this.start(this.deck);
  }

  stop() {
    this.on = false;
    for (const d of this.decks) {
      d.el.pause();
      d.live = false;
    }
    this.render();
  }

  after(i) {
    if (!this.ready) return -1;
    do i = (i + 1) % this.tracks.length;
    while (!this.tracks[i].ok);
    return i;
  }

  next() {
    const i = this.upNext();
    this.queued = null;
    if (i < 0) return this.stop();
    this.play(i);
  }

  // Load a song into a player and wind it to its highlight, silently.
  cue(deck, i) {
    if (deck.i === i) return;
    const t = this.tracks[i];
    deck.i = i;
    deck.el.src = `${BASE}music/${t.file}`;
    deck.el.addEventListener("loadedmetadata", () => deck.i === i && !deck.live && (deck.el.currentTime = t.start || 0), { once: true });
    deck.el.load();
  }

  play(i) {
    const from = this.deck;
    const to = this.decks.find((d) => d !== from);
    if (from.live) Object.assign(from, { live: false, outAt: performance.now(), outFrom: from.el.volume });
    this.cue(to, i);
    const t = this.tracks[i];
    t.last = ++this.plays;
    this.i = i;
    this.on = true;
    this.deck = to;
    to.live = true;
    to.el.volume = 0;
    const begin = () => {
      if (to.i !== i || !to.live) return;
      if (Math.abs(to.el.currentTime - (t.start || 0)) > 0.3) to.el.currentTime = t.start || 0;
      this.start(to);
    };
    if (to.el.readyState >= 1) begin();
    else to.el.addEventListener("loadedmetadata", begin, { once: true });
    this.render();
  }

  // Start a player. A browser can refuse (it wants a click first, or the
  // request was cut across by another); that is not the end of the music:
  // tick() keeps trying, and the next click or key press tries at once.
  start(deck) {
    deck.triedAt = performance.now();
    deck.el.play().catch((err) => console.warn(`Jukebox: "${this.tracks[deck.i]?.title}" did not start (${err?.name}: ${err?.message}); trying again`));
  }

  // The song that should be sounding is not: try again, reload it if that
  // goes on, and after that give it up for the next one.
  revive(deck) {
    const now = performance.now();
    deck.stuckAt ??= now;
    if (now - (deck.triedAt ?? 0) < 600) return;
    const stuck = now - deck.stuckAt;
    if (stuck > 9000) {
      deck.stuckAt = null;
      console.warn(`Jukebox: giving up on "${this.tracks[this.i]?.title}"`);
      const i = this.after(this.i);
      if (i >= 0 && i !== this.i) return this.play(i);
    } else if (stuck > 4000 && !deck.reloaded) {
      deck.reloaded = true;
      const i = deck.i;
      deck.i = -1;
      this.cue(deck, i);
    }
    this.start(deck);
  }

  setMuted(muted) {
    this.muted = muted;
    this.tick();
  }

  // Fade the live player in, hand over to the next song as it fades out.
  tick() {
    const level = this.muted ? 0 : VOLUME;
    for (const d of this.decks) {
      if (d.live || !d.outAt) continue;
      const k = 1 - (performance.now() - d.outAt) / (FADE * 1000);
      if (k > 0) d.el.volume = this.muted ? 0 : d.outFrom * k;
      else {
        d.outAt = 0;
        d.el.pause();
        if (this.on) this.cue(d, this.upNext());
      }
    }
    if (!this.on) return;
    const d = this.deck;
    if (d.el.paused && !this.held) this.revive(d);
    else d.stuckAt = d.reloaded = null;
    const song = this.tracks[this.i];
    const at = d.el.currentTime - (song.start || 0);
    // A highlight is 30 seconds; the lobby and score-screen songs run to their end.
    const clip = song.full && this.pin === this.i ? Math.max(CLIP, (d.el.duration || Infinity) - (song.start || 0)) : CLIP;
    // The truck has moved on and this song has had its few seconds: hand over.
    // The opening song is left to finish, since the truck is turning to it.
    if (this.queued !== null && this.pin === null && !song.cues?.length && at >= (this.sharp ? 0.4 : SWITCH_AFTER)) {
      this.sharp = false;
      return this.next();
    }
    d.el.volume = level * Math.max(0, Math.min(1, at / FADE));
    this.bar.style.width = `${Math.max(0, Math.min(100, (at / clip) * 100))}%`;
    // Have the next song waiting well before it is needed.
    const idle = this.decks.find((x) => x !== d);
    const up = this.upNext();
    if (!idle.outAt && at > 2 && up !== this.i) this.cue(idle, up);
    if (at >= clip - FADE) this.next();
  }
}
