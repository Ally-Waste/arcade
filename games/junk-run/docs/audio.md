# Junk Run audio

Everything the player hears is made in code. The soundtrack is rendered offline and shipped as Opus and HE-AAC. The truck and the effects are synthesized in the page. Nothing is recorded, sampled or licensed. Revise this doc when the sound or the way the game plays it changes.

## Soundtrack

"Market Street Mover" is the second theme in the Curbside Disco family. It is in E dorian at 130 BPM, six beats a minute faster than Breezeway Rush. It keeps that game's palette: four-on-the-floor, filtered saw stabs, sidechain pump, a talkbox lead, an FM bell, a string pad and an arpeggio. It plays them as funk house. The bass is a syncopated 16th riff, not octaves. The stabs sit on the offbeats. Synth brass answers the lead, and the chorus climbs C, D, Bm and Em.

| Piece | Length | What it is |
| --- | --- | --- |
| `title` | 32 bars, 59 s | Groove intro, the hook, the chorus, a breakdown with the head as a teaser, the hook again with the bell |
| `base`, `lift`, `full`, `tension` | 24 bars, 44 s | The run loop as four stems of one arrangement: hook, chorus, groove |
| `fast`, `ok`, `slow` | 1 to 1.5 s | The rank stings at a stop or the station |
| `result` | 7 s | After the stems power down: the head over Cmaj7 and B7, landing on E |

The hook is a funk cell on E, G and A over Em9 and A9, sung twice and then climbing over Cmaj7 to a B7 that leans back into E. It is in `games/junk-run/tools/music/mover.mjs` with the arrangement. The renderer, DSP and instruments are Breezeway Rush's (`tools/music/`), imported and unchanged.

| Stem | Tracks | Plays |
| --- | --- | --- |
| `base` | Kick, clap, open hats, bass riff | Always while driving |
| `lift` | Stabs, talkbox, brass, risers | From intensity 0.12 to 0.25 |
| `full` | Closed hats, crashes, pad, bell, arpeggio | From intensity 0.55 to 0.75 |
| `tension` | 16th root pulse, ticking hats, string tremolo | Under 10 s left, full by 8.5 s |

Intensity is 0.5 × speed (8 to 25 m/s) + 0.35 × multiplier (×1 to ×4) + 0.15 × clock pressure (25 s to 10 s left). It rises with a 0.8 s time constant and falls with a 6 s one, so a stop in a ring keeps the lead playing. Cruising alone reaches 0.5. The full layer needs a trick, and losing the multiplier takes it away. Everything is in `src/audio/music-tracks.js`, the one table the renderer and the player both read.

| Shift | Music |
| --- | --- |
| Title | The title loop. |
| Countdown | The title closes down behind a low-pass to 600 Hz and dips 4.4 dB over the three seconds. |
| Go | The four stems start together. |
| Paused | The stems duck 10.5 dB behind a 900 Hz low-pass. The truck goes silent. |
| A stop or the station | The rank sting, over the stems, which dip 4.4 dB while it plays. |
| Over | The stems slow to a stop over 1.15 s, like a turntable losing power, then the result sting. |

Loops are periodic by construction and padded 0.25 s each side, as Breezeway Rush's are (see `docs/design/audio/soundtrack.md`). One-shots lose their decoder priming silence on load, so a sting lands on its event in Safari too.

## The truck

The engine is a turbo inline six behind a five-speed automatic. truck.js has no engine, so `src/audio/engine-model.js` works backwards from road speed, throttle and grade. It produces revs (650 idle, 2,900 redline), the gear, load, uphill strain and turbo boost. The torque converter lets the revs run ahead at a launch. Upshifts come at 2,450 rpm on the gas and 1,650 off it, and 300 later while climbing. Downshifts come at 1,050, or at 1,400 when straining up a hill. A shift cuts the power for 0.28 s and clunks. Lifting off after building boost blows off once. In the air the engine flares toward the redline.

`src/audio/voices.js` turns those numbers into sound in an AudioWorklet. Each firing is a short pulse that rings four fixed exhaust resonances (95, 290, 700 and 1,450 Hz). The pitch follows the revs and the tone stays the truck's. Each cylinder fires a little differently, which gives the idle its lope. Diesel clatter clicks on each firing, louder under load. A climb lifts the lowest resonance and wobbles the revs. The turbo whistles from 2.6 to 6.8 kHz with boost. The tone is weighted to the mids so it reads on laptop speakers, with a cut below 55 Hz and above 5 kHz so three minutes of it stays easy on the ear. Tyre squeal is a narrow wandering band near 1.1 kHz, scaled by sideways slip over 2 to 6 m/s. Road and wind noise rise with speed.

## Effects

`src/audio/sfx.js` holds every one-shot as a function from a seed to samples. It is also the mix sheet: each sound's peak level and which sounds duck the engine and music. The page renders the bank during the title, one sound per idle callback (the longest takes 14 ms), so it downloads nothing.

`src/audio/cues.js` decides what plays. It maps run events and truck state to cues as data, and node tests it.

| What happens | Sound |
| --- | --- |
| Landing after 0.12 s or more of air | Suspension thump, harder up to 0.9 s of air, plus the box rattling |
| A jolt with no air (a sag at speed) | A lighter thump and rattle |
| Wall at 0.6 m/s or more | Bump; at 3 m/s or more (the multiplier-losing hit) a crunch |
| Driving with a load | Loose junk knocking now and then, more with a fuller box |
| Stopping in a ring | Air-brake hiss, once per stop |
| Each piece reaching the box | Its own thunk: couch, fridge, mattress, armchair, dresser, TV, boxes, bags |
| The box filling | A two-bell chime |
| The station | Door and tip, then a crash per piece as it lands, with its own thunk under it |
| Countdown and go | Three B beeps and an E |
| Under 10 s left | A tick each second, harder under 5 |
| Multiplier | Up chimes on E, G and B for ×2, ×3 and ×4; a soft step down; a falling three-note for a crash |
| Backing up | The beeper, once a second |
| H | The horn, a friendly double toot in two tones, 420 and 525 Hz |
| A driver braking hard for the truck, or bumped by it | A quick car honk, quieter the farther away |
| The last piece of a pile in the box | One bright ding |
| Near the cable car lines | A cable car bell rings now and then, placed in the street with HRTF panning |

The thunks are timed by `curbside.js`, which reports what it sees land, so each sound matches its animation.

## Mix

| Bus | Level | Notes |
| --- | --- | --- |
| Music | 0.25 | Ducked 4.4 dB under signals |
| Stings | 0.55 | Beside the music, never ducked |
| Engine | 0.13 | On the truck bus, ducked 7 dB under signals and stings, silent while paused |
| Tyres | 0.2 | Truck bus |
| Horn | 0.3 | Truck bus; honks go to the effects bus |
| Effects | 0.6 | Each sound normalized to its peak in `sfx.js` |

A limiter at -3 dBFS sits on the master. In the recorded minute (`tools/audio-demo.mjs`, Chrome on a Mac, 2026-10-27), driving above 25 mph measures a median -29.7 dBFS RMS of music and -27.3 dBFS RMS of truck. The minute integrates to -18.8 LUFS with a true peak of -4.0 dBTP and never clips. Three earlier recordings landed between -18.6 and -18.8 LUFS. Those are meter readings. Nobody has judged the balance by ear yet.

## Browser rules

- Nothing audio exists before the first key press or click. That gesture creates the AudioContext, and the music fetch starts after it. The title loop comes first, then the stems and stings. A browser loads one format: Opus when it answers "probably", otherwise HE-AAC.
- M mutes the master and is remembered per viewer in `localStorage` (`junk-run-muted`). Music is not fetched while muted.
- A hidden tab suspends the context. iOS's interrupted state resumes on the next gesture, as in Breezeway Rush.

## Rebuilding and checking

- `npm run junk-run:music [-- --out DIR]` renders the soundtrack into `src/audio/music/` byte-identically from run to run, with `title-loop.mp3` and `music-run.mp3` to listen to.
- `node games/junk-run/tools/audio-demo.mjs [--out DIR]` builds, serves and drives the autopilot in Chrome. It records the page's master output to `demo-run.mp3` and checks the rules: nothing before the first key, the title loop, the countdown, the stems on the go, the pause duck, the tension layer, the result sting, mute surviving a reload, and no clipping. It prints the loudness and per-bus levels. To fit the end of a shift into the minute, it cuts the clock to 11 s at 44 s.
- `npm test` covers the drivetrain model, the intensity mapping, the event mapping, and the bank and voices (finite, at level, click-free, deterministic).

| Shipped audio | Opus | HE-AAC |
| --- | --- | --- |
| Title | 402 KB | 357 KB |
| Four stems | 1,173 KB | 855 KB |
| Four stings | 96 KB | 86 KB |
| Total | 1,671 KB | 1,298 KB |

The test fails the build if either total passes 1.8 MB. Junk Run loads lazily and is desktop only, so the music is outside any first-load budget.
