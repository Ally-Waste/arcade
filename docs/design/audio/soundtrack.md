# Soundtrack

The game's music is "Curbside Disco", an original French-house theme rendered by code in `tools/music/`. Nick picked it from the Phase 1 preview on 2026-10-26. Revise this doc when the music or the way the game plays it changes.

## Brief

Nick asked for "a completely original soundtrack for this game. It should be catchy and memorable. Use Daft Punk as a source of inspiration."

The music is a booth loop as much as a game score. A passer-by hears the hook many times an hour, so it has to stay pleasant on repeat and be hummable after one run.

## Listen

| File | Length | What it is |
| --- | --- | --- |
| `demo-run.mp3` | 60 s | One run as the player hears it. Title for 10 s, the countdown switch on the next barline, the three stems rising with intensity over 40 s, then game over. |
| `preview-a.mp3` | 37.8 s | The Phase 1 preview Nick picked from, rendered at commit 1e65ecc. |
| `sting-a.mp3` | 9.7 s | The Phase 1 game-over idea. The game now powers down the live music instead of a fixed groove bar, then plays the second half of this sting. |

`demo-run.mp3` is built from the encoded game files, so it carries the same codec as the game. It is louder than the game plays it, for listening.

## The theme

The hook is in D major at 124 BPM. It lives in `tools/music/theme.mjs`, apart from any arrangement.

The chords under the hook are IV–V–iii–vi: Gmaj7, A(add9), F#m7, Bm7, one bar each. The melody has a tied anticipation at the end of each half and sits in the singable middle of the range, A4 to F#5.

| Bar | Chord | Melody, in 16th steps from the downbeat |
| --- | --- | --- |
| 1 | Gmaj7 | D5 (0), D5 (2), B4 (4), D5 held (6), E5 (12), F#5 (14) tied over the barline |
| 2 | A(add9) | F#5 held to step 4, E5 (6), D5 (8), E5 held (10) |
| 3 | F#m7 | C#5 (0), C#5 (2), A4 (4), C#5 held (6), D5 (12), E5 (14) tied over |
| 4 | Bm7 | E5 held to step 4, D5 (6), C#5 (8), B4 held (10) |
| 4, second time | Bm7 | E5 held to step 4, F#5 (6), E5 (8), D5 held (10) |

Hummed, it is "da-da-DUM da-DAAA, da-DEE" twice, a step lower the second time. The head cell (the first four notes) is the fifth, fifth, third and fifth of the bar's chord. The turnaround repeats that one cell on each new chord, which gives the robotic repetition the style needs. Bar 4 avoids the tonic until the second-time ending.

## Sound

- Four-on-the-floor kick, clap on 2 and 4, an open hat on every offbeat and closed hats on the other 16ths.
- Octave disco bass on 8th notes.
- Five-saw chord stabs on steps 0, 3, 6, 10 and 14 of each bar. The step-14 stab anticipates the next chord. A resonant low-pass sweeps the stabs open over each section.
- A synthesized talkbox carries the hook. It is a saw and pulse carrier through three vowel formant filters, and each note morphs between two vowels so it sounds like a syllable.
- A string pad, an FM bell an octave above the lead, and a 16th-note arpeggio of the stab chords an octave up.
- Everything but the drums pumps against the kick (sidechain).

## Pieces

Each piece is a form, one entry per bar with its chord and section. `tools/music/disco.mjs` generates every part from it.

**Title loop.** 32 bars, 61.9 s. The hook plays from the first beat, so the first tap is answered by the tune.

| Bars | Section |
| --- | --- |
| 1–8 | Hook twice, with the second-time ending. The pad joins in bar 5. |
| 9–12 | Turnaround: Em7, F#m7, Gmaj7, A7sus4 to A7. The stab filter sweeps from 850 Hz to 6.2 kHz. |
| 13–16 | Breakdown. No drums or bass, stabs filtered shut and reopening, the head cell as a teaser, a clap roll and riser. |
| 17–24 | Hook twice with the bell octave. |
| 25–28 | Turnaround. |
| 29–32 | Instrumental groove with the arpeggio, which hands back to bar 1. |

**Gameplay loop.** 16 bars, 31.0 s. Hook twice (bars 1–8), turnaround (9–12), instrumental groove (13–16). It ships as three stems of the same arrangement:

| Stem | Tracks | Plays |
| --- | --- | --- |
| `base` | Kick, clap, open hats, octave bass | Always while running |
| `lift` | Stabs, talkbox lead, risers | From intensity 0.2 to 0.35 |
| `full` | Closed hats, crashes, pad, bell octave, arpeggio | From intensity 0.55 to 0.7 |

**Sting.** 7.5 s. The talkbox sings the hook's second bar over Em7, A7sus4 and D(add9), landing on the tonic for the first time.

There is no Clean Sweep or magnet fill. Both events already have their own sound effects, and a musical fill on top of them adds clutter without telling the player anything new.

## How the game plays it

`src/game/music.js` plays the scene the game is in. `GameAudio.update()` passes it the model state and the run's intensity every frame. It acts only when the wanted scene differs from the one playing.

| Model state | Music |
| --- | --- |
| `ready` (title, menu) | The title loop. |
| `countdown` | The title stops on its next barline, and the three stems start there together. The countdown is 1.95 s, almost exactly one bar. |
| `running` | The stems, with gains set by intensity. |
| `paused` | The same stems, ducked 10.5 dB behind a 900 Hz low-pass. Resume undoes both over about 0.2 s. Restart from pause keeps the stems running and drops the intensity. |
| `over` | The stems slow to a stop over 1.15 s, like a turntable losing power (a `playbackRate` ramp). Then the sting plays. The result card is silent once the sting ends. |

Intensity is 0.6 × speed progress + 0.4 × combo progress. Speed progress is `(model.speed − 12) / 13`, which reaches 1 at the 25 m/s cap. Combo progress is `(model.multiplier − 1) / 4`. Both are in `src/game/music-tracks.js`. Speed reaches its cap about 30 s into a run, which takes intensity to 0.6 and a third of the full stem. A ×2 multiplier at top speed brings the full stem in completely. A hit resets the multiplier and the top layer falls away, so the music tells the player the combo is gone. Stem gains follow intensity with a 0.25 s time constant.

The music bus runs at 0.14 (−17 dB). The title then measures about −32 dBFS RMS at the output. The pickup chime peaks at 0.08 (about −25 dBFS RMS while it sounds), so pickups sit roughly 7 dB above the music. That figure comes from the code's levels. Nobody has checked it by ear on a phone.

The mute button silences the music bus and keeps the loops running, so unmuting comes back in time with the run. Music is never fetched while the game is muted. A character swap does not touch audio.

## Browsers and iOS

- Nothing audio exists before the first gesture. The first `pointerdown`, `pointerup`, `touchend` or `keydown` anywhere on the page creates the AudioContext synchronously inside that event. The Play, resume, sound and settings handlers also call `unlock()` directly. iOS grants the gesture on the end of a touch, so both ends of a pointer are listened to.
- Music loads only once the context is running, which proves a real gesture. The title loads first and starts as soon as it decodes. The stems and sting follow.
- iOS puts the context into `interrupted` after a phone call, Control Center or backgrounding. The next gesture resumes it, and so does showing the page again. A `statechange` listener also retries while the page is visible.
- A hidden tab suspends the context, and showing it resumes.
- The game respects the ringer switch. iOS plays Web Audio in the ambient category, so with the side switch on silent the game is silent. That is deliberate.
- The `?measure=1` card reports `audioState` (the context's state) and `audioUnlock` (the event that last unlocked it). A phone's card shows whether audio ever started.
- Chrome, Firefox and Android get Opus in Ogg. Safari gets HE-AAC in MP4. `music.js` picks Opus when `canPlayType` answers "probably" and falls back to the other format if a decode fails. Playwright's WebKit build answers "probably" for Opus and decodes both formats.

## Seamless loops

- Every loop is a whole number of bars. One bar at 124 BPM is 92,903.2 samples at 48 kHz, so each loop length is rounded once to whole samples (1,486,452 for 16 bars, 2,972,903 for 32).
- The renderer writes a loop into a circular buffer. A note or effect tail that runs past the loop end wraps to the start. Filters, delay, reverb and any limiter run over two copies of the loop, and the second copy is kept, so the tails at the loop start are the ones the loop end feeds. The audio is periodic by construction, and nothing fades at the loop point.
- Each loop file carries 0.25 s of the loop's own end before the loop and 0.25 s of its start after it. Playback uses `AudioBufferSourceNode.loop` with `loopStart` 0.25 s in and `loopEnd` one loop later. The file is periodic across its whole length, so a decoder that does not trim codec priming only moves the window. Chrome leaves 3,074 samples of HE-AAC priming and WebKit leaves 2,112, both well inside the 0.25 s pad.
- The stems are three renders of one arrangement with the same length and padding. They start on one AudioContext time, so they stay phase-aligned.

`tools/music/verify-music.mjs` proves this in Chrome and WebKit on the production build. Every loop in both formats decodes, and an OfflineAudioContext plays across each seam. The high-frequency energy in the 2 ms around the seam is within 3 dB of the same 2 ms in the unbroken file, or more than 20 dB under the file's loud transients. Each stem lines up with its source WAV at one lag per format and browser (Opus 0, HE-AAC 3,074 in Chrome and 2,112 in WebKit). Three stems looping together for three cycles repeat sample for sample.

## Delivery

The music is fetched after the first gesture, so it is never in the first-load-to-Play budget. A browser loads one format.

| Track | Opus (OGG) | HE-AAC (M4A) | Nominal bitrate |
| --- | --- | --- | --- |
| `title`, 62.4 s with pads | 407 KB | 374 KB | 48 kbps |
| `base`, 31.5 s with pads | 183 KB | 158 KB | 40 kbps |
| `lift` | 206 KB | 158 KB | 40 kbps |
| `full` | 233 KB | 159 KB | 40 kbps |
| `sting`, 7.5 s | 50 KB | 46 KB | 48 kbps |
| Total | 1,078 KB | 895 KB | |

Both totals are under the 1.2 MB budget, and `tests/music.test.js` fails the build if either goes over. Opus is variable bitrate and runs a little over its nominal rate on the busy stems. Decoded, the music takes about 64 MB of memory (168 s of 48 kHz stereo float).

## Rebuilding and verifying

- `npm run music` renders every track, encodes `public/assets/audio/`, and builds `docs/design/audio/demo-run.mp3`. It takes about 8 s. WAVs land in `tools/.cache/music/`. Set `FFMPEG` if ffmpeg is not on the path. Every random choice comes from a seeded generator and ffmpeg runs bit-exact, so every output file is byte-identical from run to run.
- `npm run music:verify` builds the game, serves it, and runs the browser checks in Chrome and WebKit. These cover gating before the first gesture, the barline switch, the cross-fade, the pause duck, game over, restart, menu, mute, a character swap, a suspended context, a touch tap on a phone viewport, and the seam and alignment proofs. It needs the WAVs from `npm run music`.
- `MUSIC_REPORT=1 npm run music` prints per-track RMS and peak levels.

The code is in two places.

- `src/game/music-tracks.js` is the one table both sides read: tempo, pad, bars per track, and the intensity and stem-gain mapping.
- `src/game/music.js` is the player. `src/game/audio.js` owns the context, the unlock and the sound effects.
- `tools/music/dsp.mjs` holds the oscillators, filters, reverb, delay, limiter and WAV writer.
- `tools/music/instruments.mjs` holds one function per voice.
- `tools/music/song.mjs` turns a song description into audio, with the loop mode and stem rendering.
- `tools/music/theme.mjs` holds the hook, and `tools/music/disco.mjs` holds the arrangements.
- `tools/music/render.mjs` builds the files, and `tools/music/verify-music.mjs` checks them.

## Originality and licence

The music, its source code and the rendered audio are original works made for Ally Waste. Ally Waste owns them.

- No recording is sampled. There are no third-party loops, sample packs, soundfonts or presets. Every sound comes from oscillators, noise, filters and envelopes in `tools/music/`. The renderer uses only Node built-ins. ffmpeg encodes the output and places no licence on it.
- The hook, the arrangement and the sound design were written for this game. Daft Punk informed the vocabulary only. That vocabulary is four-on-the-floor at 124 BPM, filtered chord stabs with a resonant sweep, sidechain pumping, octave disco bass and a talkbox lead. No melody, bassline, chord loop, lyric or sound-alike cue from any Daft Punk record is used or interpolated.
- The progressions are common-practice ones that no single track owns. They are IV–V–iii–vi under the hook and ii–iii–IV–V in the turnaround.
