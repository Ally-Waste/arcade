# Body control spike

Status: a one-day spike on the `body-control` branch. The game and its page are unchanged. The branch adds a lab page and a pure detector module, and asks one question. Can webcam body tracking drive left, right, jump and slide at a booth with good enough timing and few enough false triggers?

## Answer

Probably yes for jump and duck, with a caveat on lanes, pending a human test. On this Mac the model is fast enough to leave room. MediaPipe Pose Landmarker takes 9 to 12 ms per frame, so inference is not the limit. The limit is the body. A jump fires during push-off, about when the feet leave the ground, so the player feels only the system latency. A lane change fires about 165 ms after the step starts, about 70% of the way through a 0.4 s step. Lanes are the slowest input and the one to tune first.

Nothing here has seen a real person. The real-model runs used a rendered stand-in (the valet) played into Chrome as a fake camera. The next step is ten minutes of drill mode with Nick in front of the booth camera. See [What a human test must settle](#what-a-human-test-must-settle).

![The lab page during a run of the valet clip](body-control/lab.webp)

## Body mode

Status: shipped as one of the game's ways to play. On a computer with a camera (a fine pointer and at least one video input), the title offers **Play with your body** under Play. Choosing it asks for the camera and loads the pose model (the preview says "Starting camera…" and "Video stays on this device" meanwhile), then the hands-free flow below runs. **Stop camera** on the preview, shown on the title and at game over, turns it off and puts the keyboard hint back. If the camera is blocked, missing, or the model fails to load, the title says so and keyboard and touch carry on. `?input=body` skips the button and starts body mode straight away, for the booth. Phones are not offered it: the pose model and the 3D world together are too heavy there.

Until a player chooses it, nothing changes: the game never asks for the camera, and MediaPipe, the model and the WASM never download.

![The title screen in body mode, waiting for the player to raise both hands](body-control/game-title-hands.webp)

### Running it at the booth

1. Open `https://arcade.allywaste.com/breezeway-rush/?input=body` in Chrome on the booth machine and allow the camera once. Chrome remembers the grant for the site.
2. For a booth nobody touches, launch Chrome with `--kiosk --autoplay-policy=no-user-gesture-required` and that URL. Kiosk keeps the window full screen. The autoplay flag lets sound start without a click. Without it the game runs silent until someone presses a key.
3. Click the expand button once so the stage fills the TV. Full screen lasts until the page reloads.
4. Put tape on the floor 2.5 m from the camera. Aim the camera so the aisle behind the player is out of frame where you can.

The keyboard still works for an attendant. Enter or Play starts a run, the arrows steer, and Esc pauses.

### The hands-free flow

- **Title and game over.** The camera preview sits at the top right with one cue under it. "Stand in frame" shows until the player has stood still for 1 s with shoulders and hips in view. That is the calibration, and a green bar fills as it runs. Then "Raise both hands" shows. Both wrists held 0.45 torso lengths above the shoulders for 0.5 s starts the run, and the bar fills during the hold. Each raise starts at most one run.
- **Calibration.** It restarts every time the title or game-over screen appears. It also restarts if the player steps a lane's width away before raising their hands, so the centre lane is wherever they stand when they start.
- **During a run.** The preview shrinks to the bottom right. Lanes are absolute. Each frame the adapter compares the detector's lane with `model.lane` and sends left or right until they match. That covers a new run, where the model starts in the centre and the player may not. Jump and slide pass through as they are.
- **Leaving.** If the tracked player is missing for more than 1 s, the run pauses and the cue says "Stand in frame". It resumes on its own once someone has stood still for 1 s. A pause from the keyboard stays paused until the keyboard resumes it.
- **No player.** While nobody is tracked, body mode sends nothing, so a run started from the keyboard plays normally.

### Locking onto the nearest player

The landmarker returns up to 3 poses. `lockPlayer` in `src/game/body-input.js` picks the largest torso, the nearest person. From then on it follows the pose whose hips stay within 1 shoulder width of the player's last position and whose shoulder width stays within 1.3 times the player's. The size check uses shoulder width because a duck shortens the torso. A passer-by more than roughly 0.7 m nearer or farther than a player at 2.5 m fails the size check (guess from 1/distance scaling, not measured). Someone of the same size right beside the player loses to the player, who is nearer the last position. The lock lets go only after the player has been missing for 1 s. If a different person takes the lock mid-run, the run pauses until they calibrate.

### What loads

| | Normal player | `?input=body` |
| --- | --- | --- |
| Game entry `index-*.js` | 503,172 bytes (was 501,662 on `body-control`) | same |
| `body-mode-*.js` and `.css` | not fetched | 151,944 + 894 bytes |
| `vision_wasm_internal.wasm` and loader | not fetched | 13,519,920 bytes (3.97 MB gzipped) + 334,133 bytes |
| `public/body/pose_landmarker_lite.task` | not fetched | 5,777,746 bytes (4.96 MB gzipped) |
| Camera prompt | never | once per site |

The entry grew 1,510 bytes, or 0.84 kB gzipped. That is the dynamic import and Vite's preload helper for it. The CSS entry and the `three` chunk are byte for byte the same as on `body-control`. The model is the float16 lite model from `storage.googleapis.com/mediapipe-models` (Apache 2.0), now served from the site so the booth works offline once the page has loaded. The WASM comes from `@mediapipe/tasks-vision` 1.1.1, as in the lab.

### Code

- `src/game/body-input.js` is still pure. `BodyDetector` gains a `start` event (`handsUpLift`, `handsUpMs`). `lockPlayer` picks the player. `BodyPilot` owns the detector and the lock, and turns each frame plus the game's state and lane into actions. Its `prompt` says which cue to show.
- `src/game/body-mode.js` loads only in body mode. It owns the camera, the landmarker (3 poses, GPU with a CPU fallback), the preview and the cue. It calls `input.dispatch(action, "body")`, and `beginRun` for a start.
- `src/main.js` offers the title's **Play with your body** where a camera exists and imports body mode when it is chosen, or at once with `?input=body`.
- The lab logs the wrists too, and `body-replay.mjs` replays them, so a replay reproduces starts. Older logs replay without starts.

### How body mode was verified

- `npm test` passes 116 tests. `tests/body-mode.test.js` adds 15. They cover a hands-up hold starting once per raise, no start from a short raise, one hand, swinging arms or a jump with the arms thrown overhead, starting only once calibrated, the lock ignoring a larger stranger and a farther one, the lock holding through a short gap and letting go after 1 s, a pilot driving a real `RunnerModel` through start, absolute lanes after a restart, pause and resume, a replaced player, game over and restart, keyboard play with nobody in frame, and the cues.
- `node tools/body-clip.mjs clip.y4m --game` renders the valet through a booth session in 38 s. He stands still, raises both hands, steps left, right, right and left while a second valet jogs across 2.5 m behind him, jumps, ducks, jumps, walks out of frame for 3 s, walks back, and plays on.
- `node tools/body-play.mjs clip.y4m` builds the game, plays that clip into Chrome as the webcam, and reads `window.__model` under `?debug=1`. On this Mac the run started hands-free. The lanes went 0, 1, 2, 1 with the passer-by in frame, and the model jumped and slid. The run paused about 1.4 s after the valet began to walk out and resumed about 1 s after he stopped back in the centre. The script then ended the run with a cart, and the next hands-up restarted it. The same script loads the game without the parameter and saw no camera call, no body-mode file and no preview.
- With the same clip in the lab, the detector fired exactly the scripted events. That is a start, six steps, two jumps and two ducks, plus a left and a right for walking out and back in. The start fired 0.88 s after the valet began to raise his arms. Replaying that log reproduced all 13 events.
- In body mode the running game held 112 to 120 fps at 1920x1080 on this Mac, against 120 without it (debug meter).
- `npm run measure` on desktop, body mode off, alternating branches: `body-control` 111 and 104 fps, 245 to 246 draws. This branch 111, 117 and 88 fps, 245 to 248 draws. Triangles were 3.10 M to 3.19 M on both. Frame times vary run to run on this machine, and the draw counts match.

![A run in body mode, with the camera preview at the bottom right](body-control/game-running-lane.webp)

### What body mode has not been tested on

- A real person in the game. Every run above used the rendered valet.
- How high real people raise their hands. The valet's raised arms read 0.56 torso lengths above the shoulders, so 0.45 leaves room. Wrists below about forehead height will not start a run (guess from typical proportions).
- The booth machine, camera and TV, including the cost of 3 poses per frame there.
- A passer-by walking between the camera and the player, or two people side by side at the same distance.
- Gameplay tuning. Speed and spacing are unchanged. Nick decides after playing whether body mode needs a gentler curve.

## Try it

Open `/tools/body-lab.html` on the branch preview, or run `npm run build && npm run preview` and open `http://127.0.0.1:4173/tools/body-lab.html`. The camera needs HTTPS or localhost.

1. Stand 2 to 3 m back with your whole torso in frame. Stand still until **STAND STILL** clears. That takes about 1 s.
2. Step left and right, jump, and duck. The lane strip and the flash show what the detector saw.
3. Press **D** for drill mode. The page prompts LEFT, RIGHT, JUMP or DUCK. It records the time from prompt to trigger, wrong gestures, and misses (no trigger within 2.5 s).
4. Press **F** whenever the page fires something you did not do. Press **C** to recalibrate.
5. Press **L** to download the session log as JSON.

Query parameters override any key in `BODY_CONFIG` (`?laneEnter=0.7`). They also pick the model (`?model=full`), the delegate (`?delegate=CPU`) and the camera rate (`?fps=30`).

To try other thresholds on a recorded session, run `node tools/body-replay.mjs session.json laneEnter=0.7`. The log keeps the shoulder and hip landmarks of every frame, so the replay sees exactly what the lab saw. Replaying a log with no overrides reproduces its events exactly. I checked this on the valet clip log.

## How the detector works

`src/game/body-input.js` exports `BodyDetector`. Each `update({ t, landmarks })` call takes one frame of 33 normalized landmarks and returns the events that frame fired. An event looks like `{ type: "left" | "right" | "jump" | "slide", t, lag }`. The `type` values are the sim's own commands, so `model.command(event.type)` consumes them as they are. The module has no DOM and no MediaPipe dependency.

It uses only the shoulders (landmarks 11 and 12) and the hips (23 and 24). Calibration records the standing hip midpoint, the shoulder midpoint height, the shoulder width, and the torso length (shoulder midpoint to hip midpoint). The player must hold still for 1 s. Every later measurement is in the player's own units. Lateral offsets are in shoulder widths and vertical ones in torso lengths, so the same motion reads the same at 2 m and at 3 m. A test checks this at two body scales.

- **Lanes.** The detector maps the hip offset from the calibrated centre to three zones, with hysteresis. The view is mirrored, so a step to your left is a left. The detector tracks its own lane and emits one relative `left` or `right` per zone crossed. `syncLane()` realigns it when the game moves the lane itself, such as on a new run.
- **Jump.** A jump fires when hip speed upward passes 2 torso lengths/s while the hips are near standing height. That is push-off, not airtime. Two guards stop false jumps. A 500 ms refractory stops the landing from firing a second jump. While ducked, and for 300 ms after, standing up looks like a push-off. In that window a jump also needs the hips 0.12 torso lengths above standing, which means airborne.
- **Duck.** A duck fires once when the shoulders drop 0.45 torso lengths below standing. It re-arms when they come back within 0.2.
- **Smoothing.** A One Euro filter runs on each signal. Speed is the change over the last 66 ms of filtered samples.
- **Detector lag.** Each event carries `lag`, the time from signal onset to trigger. Onset is the first frame of the run in which the raw, unsmoothed signal passed a small threshold.
- **Lost body.** A frame with a shoulder or hip under 0.5 visibility fires nothing. After 400 ms without the body, the filters restart, so the player coming back in a different spot is not read as a jump.

### Thresholds and why

All thresholds live in `BODY_CONFIG`. A dash in the source column means the value has no measurement behind it.

| Key | Value | Why | Source |
| --- | --- | --- | --- |
| `laneEnter` / `laneExit` | 0.9 / 0.55 shoulder widths | A side step is about 0.55 m, or 1.4 shoulder widths. 0.9 fires at about 70% of the step, and the 0.35 gap absorbs sway. | Synthetic steps in `tests/body-motion.js` |
| `jumpVelocity` | 2 torso lengths/s (1 m/s) | A 10 cm hop leaves the ground at 1.4 m/s (2.8 torso/s). Walking in place peaks at about 0.4 torso/s. | Physics of the synthetic hop |
| `jumpMinLift` | -0.25 torso lengths | Push-off passes this height near full extension. The fast middle of a stand-up from a crouch is lower. | Synthetic hop and duck |
| `jumpAirLift` | +0.12 torso lengths | Standing up never puts the hips above standing height. A jump does. | Synthetic squat jump |
| `jumpRefractoryMs` | 500 | Flight for a 10 cm hop is 0.29 s, and the landing squat follows it. | Synthetic hop |
| `duckEnter` / `duckExit` | 0.45 / 0.2 torso lengths | A countermovement dip of 12 cm drops the shoulders 0.24. A real duck drops them 0.6 to 0.8. | Synthetic hop and duck. Real ducks are a guess |
| `duckRecoveryMs` | 300 | Covers the end of a stand-up after the shoulders re-arm. | Synthetic duck |
| `minCutoff` / `beta` / `dCutoff` | 2 / 3 / 3 | The best setting in the sweep. It costs 0 ms on jumps and lanes and 33 ms on ducks. | `node tools/body-tune.mjs` |
| `velocityWindowMs` | 66 | 33 ms had false triggers at 2 cm of landmark noise. 66 ms had none. | `node tools/body-tune.mjs` |
| `calibrationStillness` | 0.04 torso lengths (std dev) | Passes 2 cm of jitter and fails a player walking into place. | Synthetic noise |
| `minVisibility` | 0.5 | The MediaPipe default for drawing. | - |

The sweep shows that the 66 ms window does most of the smoothing work. With no filter at all, it had zero false triggers at 30 fps across 4 noise levels, 4 wobble seeds, and walking in place. At 60 fps the unfiltered detector had 1 false trigger and the filtered one had 0. That is the case for keeping the filter. The synthetic noise is white, and real jitter is not. Settle the real smoothing setting with `tools/body-replay.mjs` on a human session.

Rejecting stand-ups has a cost. A countermovement dip deeper than `duckEnter` fires a slide, and its jump then waits for the hips to leave the ground. That lands about 50 ms after takeoff. The game handles a slide followed by a jump, because a jump clears `slide`. A test pins this trade-off. Raising `duckEnter` removes the stand-up guard for crouches it no longer counts. Replaying the valet log with `duckEnter=0.9` turned both ducks into jumps. Check any change to the duck thresholds with a replay.

## What the spike measured

Every number is from this Mac (M4 Max) in Chrome launched by Playwright. Inference used the GPU delegate (ANGLE Metal) unless the row says otherwise. Sources are the session logs written by the runs described in [How this was verified](#how-this-was-verified).

| Measure | Result | Source |
| --- | --- | --- |
| Inference, lite, GPU | p50 8.8 to 11.1 ms, p95 11.9 to 14.6 ms | 6 runs, 800 to 1,600 frames each |
| Inference, lite, CPU | p50 11.7 ms, p95 12.0 ms | 1 run |
| Inference, full, GPU | p50 9.4 ms, p95 11.4 ms | 1 run |
| Capture to landmarks | p50 11 to 22 ms, p95 16 to 30 ms | `requestVideoFrameCallback` `captureTime` to the end of `detectForVideo`, 8 runs |
| Pose found | 100% of frames | 7 valet clip runs |
| Detector lag, lanes | 160 to 177 ms | Valet clip, 7 runs. Synthetic 0.4 s step: 167 ms |
| Detector lag, jump | 35 to 110 ms | Valet clip, 7 runs. Synthetic hop: 67 ms, firing 5 ms before takeoff |
| Detector lag, duck | 129 to 139 ms | Valet clip, 7 runs. Synthetic: 133 ms |
| Smoothing cost | 0 or about 35 ms (one frame) per event, p50 0 to 43 ms on jumps and 33 to 38 ms on ducks | Same frames through an unsmoothed shadow detector in the lab, 7 runs |
| False triggers | 0. All 85 events came in the scripted order | 7 valet clip runs. The clip has no bystanders, lighting changes, or real jitter |

Capture to landmarks is about 10 ms more than inference, and it shifts between runs. Chrome calls `requestVideoFrameCallback` on the next compositor frame after a camera frame arrives. That adds 0 to 16.7 ms depending on the phase between the 30 fps camera and the 60 Hz display, and the phase changes per run. `MediaStreamTrackProcessor` delivers frames without waiting for the compositor and could remove that wait. I did not try it. The lite and full models cost the same on this GPU, which suggests a fixed per-frame cost (upload and readback) dominates here. A weaker booth GPU may show the gap. The lab shows inference live, so measure on the booth machine.

The fake camera also found one "pose" in 270 frames of Chrome's default green test pattern. With `numPoses: 1` a bystander or a poster can produce landmarks too.

## Latency budget

This budget runs from the player moving to the game showing the result. Only the middle rows were measured. The rest are labelled guesses.

| Stage | Jump | Lane | Source |
| --- | --- | --- | --- |
| Camera exposure, readout, USB, driver | 30 to 60 ms | same | Guess for a 60 fps UVC webcam. Double it at 30 fps. Not measured |
| Wait for the next frame | 0 to 33 ms | same | 30 fps frame interval |
| Capture to landmarks | 11 to 30 ms | same | Measured above, p50 to p95 |
| MediaPipe's own temporal smoothing | unknown | unknown | Not measured. The clip's onset-to-trigger lags match the synthetic ones, so it does not reshape the motion. Its absolute delay is unknown |
| Detector lag from onset | 35 to 110 ms | 160 to 177 ms | Measured above |
| Sim tick and render | about 17 ms | about 17 ms | One 60 Hz frame. The sim applies the command on its next 1/120 s step |
| TV display lag | 10 to 20 ms in game mode, 50 to 100 ms otherwise | same | Guess. Not measured |

Detector lag overlaps the player's own movement. A jump's onset is the start of push-off, and it fires at about takeoff. What the player feels is everything except that row, roughly 70 to 160 ms (guess) after their feet leave the ground with a TV in game mode. A keyboard press reaches the screen in roughly 30 to 50 ms (guess). Lanes add the step itself, because the trigger waits until the hips are 70% of the way across.

Set that against the program brief's numbers. The box-clearance window is about 1/3 s, and obstacles are readable about 1 s ahead. The player has about 1 s for reaction (roughly 250 ms, guess), the dip and push-off (about 0.37 s in the synthetic hop), and the system (70 to 160 ms). That fits at the start of a run. It gets tight as `speedAt` in `src/game/sequences.js` climbs from 12 to its cap of 25 units/s.

## Risks

- **Latency against the jump window.** The budget above fits on paper, but half its rows are guesses. A camera at 30 fps in low light, or a TV outside game mode, can add 100 ms. Measure from glass to glass at the booth. Film the player and the TV together on a phone at 240 fps and count frames from the feet leaving the ground to the valet jumping.
- **Lanes are slow.** 165 ms of detector lag on top of the step. Lowering `laneEnter` cuts it, at the cost of sway reading as steps. Tune it with drill mode and `body-replay.mjs`.
- **Lighting.** Low light lowers landmark visibility and adds jitter. Many webcams also drop to 15 fps in low light to lengthen exposure. Light the player from the front, avoid a bright window or screen behind them, and lock the camera's frame rate if its driver allows.
- **Crowds.** `numPoses: 1` returns the most confident person, not the player. A bystander walking behind can take over, and the detector will read the jump in position as a lane change. See [Locking onto the player](#locking-onto-the-player).
- **Drift.** The player wanders between runs, and the centre lane is wherever they calibrated. Calibrating at the start of each run fixes this.
- **Calibration posture.** If the player stands turned sideways while calibrating, the shoulder width is small and the lane thresholds shrink with it. The calibration screen should show a front-facing outline to stand in.
- **Deep squat jumps.** These fire a slide first and jump about 50 ms late, as described above.

## Locking onto the player

The lab uses `numPoses: 1`. Body mode runs 3 and picks the player as [described above](#locking-onto-the-nearest-player), a variant of this plan.

1. At calibration, pick the pose with the longest torso, which is the nearest person, whose shoulders, hips and ankles are all visible.
2. On every later frame, keep the pose whose hip midpoint is closest to the player's last one, within half a shoulder width.
3. Switch to a different person only after the player has been missing for 1 s, and then recalibrate.

Inference cost per extra pose was not measured. Floor tape at 2.5 m and a camera angle that keeps the aisle out of frame do much of the same work for free.

## What booth integration needs

- **An input source and a calibration flow.** Built as [body mode](#body-mode). The cue replaces the front-facing outline this list first asked for.
- **Body-mode tuning.** A lower top speed than the 25 units/s cap keeps obstacles readable for longer. Wider gaps between consecutive actions give the body time to recover. Both values should come from drill-mode numbers on real players, not from this doc.
- **A vendored model.** Body mode serves `pose_landmarker_lite.task` from `public/body/`. The lab still fetches it from `storage.googleapis.com`.
- **Measure on the booth machine.** That covers inference, capture to landmarks, and glass to glass with the booth camera and TV.

## What a human test must settle

- Drill-mode times and miss rates for each gesture.
- False triggers per minute of normal play, using the **F** key.
- Whether ducks are as deep as the 0.45 threshold assumes.
- Whether a jump feels on time.
- How jittery real landmarks are at 2 to 3 m in booth light.

Send the downloaded session logs back. `tools/body-replay.mjs` turns them into threshold decisions without another session.

## How this was verified

- `npm test` passes 101 tests, including 11 detector tests in `tests/body-input.test.js`. They drive the detector with synthetic landmark sequences from `tests/body-motion.js`. The sequences cover a step left and back, a step right, a hop, a duck with a slow and a fast stand-up, two ducks in a row, a squat jump, standing wobble at three noise seeds, walking in place, the same motions at 2 m and 3 m, calibration, losing and finding the body, and the smoothing cost.
- `node tools/body-tune.mjs` (30 or 60 fps) sweeps the smoothing settings over the same motions.
- `node tools/body-clip.mjs out.y4m` renders the valet doing the same synthetic moves. It plays 3 s of standing, then left, right, right, left, two hops and two ducks over 25 s. The render is at 640x360, 30 fps, from a camera 3 m back and 1.3 m up. Chrome played the clip as a fake camera (`--use-file-for-fake-video-capture`) into the built lab page. MediaPipe found the pose in every frame. Every loop fired exactly the 8 scripted events and nothing else.
- Chrome's default fake camera, which shows no person, proved that the model loads and the loop runs at the device's 20 fps.
- The same clip run against the branch preview (`https://body-control-ally-arcade.ally-waste.workers.dev/tools/body-lab`, behind basic auth) loaded the model over HTTPS and fired the same scripted events. It is the seventh clip run in the table.
- `npm run build` writes the game's files byte for byte as on `main` (same names, same sizes). The lab builds in a second pass, `tools/body-lab.vite.config.js`. As a second input to the main build it would have split Vite's module-preload polyfill out of the game's bundle.
