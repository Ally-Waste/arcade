# Soundtrack

Written 2026-10-26 with the first preview. Revise it when Nick picks a style and again when the music ships in the game.

## Brief

Nick asked for "a completely original soundtrack for this game. It should be catchy and memorable. Use Daft Punk as a source of inspiration."

The music is a booth loop as much as a game score. A passer-by hears the hook many times an hour, so it has to stay pleasant on repeat and be hummable after one run.

As of 2026-10-26, Candidate A is rendered. Nick will pick the final style from reference tracks before anything else is composed. The engine in `tools/music/` will be aimed at that style, so this doc covers the theme, Candidate A and the engine. The gameplay plan waits for the style.

## Listen

| File | Length | What it is |
| --- | --- | --- |
| `preview-a.mp3` | 37.8 s | Candidate A, "Curbside Disco". The theme as bright French house. |
| `sting-a.mp3` | 9.7 s | Game-over idea A. The groove powers down like a stopped turntable, then the talkbox sings the hook's answer over ii–V–I. |

Every file is 192 kbps MP3 for listening only. The game will ship different encodes (see Delivery).

## The theme

The hook is in D major at 124 BPM. It lives in `tools/music/theme.mjs`, apart from any arrangement, so a new style can re-score it.

The chords under the hook are IV–V–iii–vi: Gmaj7, A(add9), F#m7, Bm7, one bar each. The melody has a tied anticipation at the end of each half and sits in the singable middle of the range, A4 to F#5.

| Bar | Chord | Melody, in 16th steps from the downbeat |
| --- | --- | --- |
| 1 | Gmaj7 | D5 (0), D5 (2), B4 (4), D5 held (6), E5 (12), F#5 (14) tied over the barline |
| 2 | A(add9) | F#5 held to step 4, E5 (6), D5 (8), E5 held (10) |
| 3 | F#m7 | C#5 (0), C#5 (2), A4 (4), C#5 held (6), D5 (12), E5 (14) tied over |
| 4 | Bm7 | E5 held to step 4, D5 (6), C#5 (8), B4 held (10) |
| 4, second time | Bm7 | E5 held to step 4, F#5 (6), E5 (8), D5 held (10) |

Hummed, it is "da-da-DUM da-DAAA, da-DEE" twice, a step lower the second time. The head cell (the first four notes) is the fifth, fifth, third, fifth of the bar's chord. The arrangement reuses that one cell in its turnaround and tag. It moves through new chords and is never developed into new material, which gives the robotic repetition the style needs. Bar 4 avoids the tonic until the second-time ending. The piece lands on D only at its very end.

## Candidate A, "Curbside Disco"

Form, 18 bars: intro 4, hook 8 (two passes), turnaround 4, tag 1, final hit 1.

- Intro. Four-on-the-floor kick under disco chord stabs. The stabs pass through a resonant low-pass that opens from 300 Hz to 2.6 kHz over four bars. Bass, open hats and clap join in bar 3. The talkbox sings the head cell once as a teaser. A clap roll and a noise riser lead into the hook.
- Hook. Octave disco bass on 8th notes. Five-saw chord stabs play a syncopated pattern (steps 0, 3, 6, 10 and 14), and the step-14 stab anticipates the next chord. The open hat sits on every offbeat and closed hats fill in the 16ths. Everything except the drums pumps against the kick. The talkbox carries the melody. The second pass adds a soft string pad and an FM bell an octave up.
- Turnaround. Em7, F#m7, Gmaj7, A7sus4 to A7 (ii–iii–IV–V). The stab filter drops to 850 Hz and sweeps up to 6 kHz across the four bars. The talkbox repeats the head cell on each chord, then climbs to A5.
- Tag and end. Gmaj7 with the head cell, then a full stop on D(add9) with the melody tied into it.

The talkbox is synthesized, with no voice recording. A saw and pulse carrier (plus a quiet octave-down saw) passes through three formant band-pass filters at vowel frequencies. Each note morphs from an onset vowel to a sung vowel ("oo-ah", "ee-eh") over 90 ms, so each note sounds like a syllable. It glides legato between notes, and vibrato comes in after 180 ms.

## How the game will use it

The detailed gameplay plan waits for the style pick. These parts hold whatever the style turns out to be.

- Title loop of about 32 bars. Gameplay music as three stems of one loop: base groove, then chords and lead, then full with hats, arps and the lead octave. A game-over sting and a short result-card loop.
- One intensity number drives the stem gains. Intensity = 0.6 × speed progress + 0.4 × combo progress. Speed progress is `(model.speed − 12) / 13`, which reaches 1 at the 25 m/s cap (`speedAt` in `src/game/sequences.js`). Combo progress is `(model.multiplier − 1) / 4`. Speed alone reaches its cap about 30 s into a run and caps intensity at 0.6, so the full stem needs a combo as well. A hit resets the multiplier, the top layer falls away, and rebuilding the combo brings it back. The music reports the combo without a HUD element.
- Stem fades are 2-beat ramps on the AudioContext clock. Pause ducks the music 12 dB behind a low-pass. Music sits about 8 dB under the sound effects so pickups still read.

## Seamless loops

This is the design for the in-game loops. The renderer does not write loops yet.

- Every loop is a whole number of bars. One bar at 124 BPM is 92,903.2 samples at 48 kHz, so the loop length is rounded once to whole samples.
- The renderer writes the loop into a circular buffer. A note or effect tail that runs past the loop end wraps to the start. Delay and reverb run over two passes, and the second pass is kept, so the tails at the loop start are the ones the loop end feeds. The audio is then periodic by construction. Nothing fades at the loop point.
- Each encoded file carries 0.25 s of the loop's own end before the loop and 0.25 s of its start after it. Codec priming and padding then fall outside the loop. Playback uses `AudioBufferSourceNode.loop` with `loopStart` and `loopEnd` set 0.25 s in. The file is periodic across its whole length, so a decoder that trims the priming slightly differently moves the window but still loops cleanly.
- Gameplay stems are rendered from one arrangement with the same length and padding. They start on one `AudioContext` time, so they stay phase-aligned for as long as the run lasts.
- Verification renders the loop point in an OfflineAudioContext harness. It checks for zero discontinuity at the seam and for stems that stay aligned after several loops.

## Delivery

The music is fetched only after the first tap or click, so it is never in the first-load-to-Play budget. The title loop starts streaming on the title screen. The gameplay stems load after Play.

| Asset | Opus (OGG) | AAC (M4A) |
| --- | --- | --- |
| Title loop, 32 bars (62 s) | 48 kbps, about 380 KB | HE-AAC 48 kbps, about 380 KB |
| Three gameplay stems, 16 bars (31 s) each | 40 kbps, about 470 KB total | HE-AAC 40 kbps, about 470 KB total |
| Sting, 10 s | 64 kbps, about 80 KB | 64 kbps, about 80 KB |
| Result loop, 15.5 s | 40 kbps, about 80 KB | 40 kbps, about 80 KB |
| Total per browser | about 1.0 MB | about 1.0 MB |

A browser loads one format, chosen with `canPlayType`. The budget is 1.2 MB. These sizes are estimates from the bitrates and lengths. They assume a 124 BPM style, and the encoded sizes will be reported when the music ships.

## Rebuilding

`npm run music` renders every piece to WAV in `tools/.cache/music/` and encodes the MP3s here. Pass piece names to render a subset (`npm run music -- sting-a`) and `--wav-dir` to put the WAVs elsewhere. Set `FFMPEG` if ffmpeg is not on the path. A render takes under 2 s per piece. The output is bit-identical from run to run, because every random choice comes from a seeded generator. `MUSIC_REPORT=1` prints per-track RMS and peak levels, which is how the mix was balanced.

The code lives in `tools/music/`.

- `dsp.mjs` holds the oscillators, filters, reverb, delay, limiter and WAV writer.
- `instruments.mjs` holds one function per voice.
- `song.mjs` turns a song description (tracks of events in bars and 16th steps) into audio.
- `theme.mjs` holds the hook.
- `candidate-a.mjs` holds the Candidate A arrangement and its sting.

`instruments.mjs` also has voices that Candidate A does not use yet. These are a resonant robot bass, a filtered arpeggio pluck, synth brass with an optional pitch sag, a saturated sub hit and a silent trigger voice that pumps the sidechain where no kick plays. They are there for the next style.

## Originality and licence

The music, its source code and the rendered audio are original works made for Ally Waste. Ally Waste owns them.

- No recording is sampled. There are no third-party loops, sample packs, soundfonts or presets. Every sound comes from oscillators, noise, filters and envelopes in `tools/music/`. The renderer uses only Node built-ins. ffmpeg encodes the output and places no licence on it.
- The hook, the arrangements and the sound design were written for this game. Daft Punk informed the vocabulary only. That vocabulary is four-on-the-floor at 124 BPM, filtered chord stabs with a resonant sweep, sidechain pumping, octave disco bass and a talkbox lead. No melody, bassline, chord loop, lyric or sound-alike cue from any Daft Punk record is used or interpolated.
- The progressions are common-practice ones that no single track owns. They are IV–V–iii–vi under the hook and ii–iii–IV–V in the turnaround.
