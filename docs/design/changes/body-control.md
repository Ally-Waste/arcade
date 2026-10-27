# Body control spike

Status: a one-day spike on the `body-control` branch. The game and its page are unchanged. The branch adds a lab page and a pure detector module, and asks one question. Can webcam body tracking drive left, right, jump and slide at a booth with good enough timing and few enough false triggers?

## Answer

Probably yes for jump and duck, with a caveat on lanes, pending a human test. On this Mac the model is fast enough to leave room. MediaPipe Pose Landmarker takes 9 to 12 ms per frame, so inference is not the limit. The limit is the body. A jump fires during push-off, about when the feet leave the ground, so the player feels only the system latency. A lane change fires about 165 ms after the step starts, about 70% of the way through a 0.4 s step. Lanes are the slowest input and the one to tune first.

Nothing here has seen a real person. The real-model runs used a rendered stand-in (the valet) played into Chrome as a fake camera. The next step is ten minutes of drill mode with Nick in front of the booth camera. See [What a human test must settle](#what-a-human-test-must-settle).

![The lab page during a run of the valet clip](body-control/lab.webp)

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

The spike uses `numPoses: 1`. A booth build would run `numPoses: 2` or 3 and pick the player itself.

1. At calibration, pick the pose with the longest torso, which is the nearest person, whose shoulders, hips and ankles are all visible.
2. On every later frame, keep the pose whose hip midpoint is closest to the player's last one, within half a shoulder width.
3. Switch to a different person only after the player has been missing for 1 s, and then recalibrate.

Inference cost per extra pose was not measured. Floor tape at 2.5 m and a camera angle that keeps the aisle out of frame do much of the same work for free.

## What booth integration needs

- **An input source in `src/game/input.js`.** `InputController.dispatch(action, "camera")` already exists for this. A body adapter owns the camera and the landmarker and calls `dispatch(event.type, "camera")` for each detector event. It calls `detector.syncLane(model.lane)` when a run starts.
- **A calibration screen** before each run. It shows the camera feed with a front-facing outline to stand in, the 1 s hold, and the lane strip for a test step.
- **Body-mode tuning.** A lower top speed than the 25 units/s cap keeps obstacles readable for longer. Wider gaps between consecutive actions give the body time to recover. Both values should come from drill-mode numbers on real players, not from this doc.
- **A vendored model.** The spike fetches `pose_landmarker_lite.task` (5.8 MB) from `storage.googleapis.com`. The booth build should ship it in `public/` so the booth works offline. Vite already bundles the WASM from the npm package (13.5 MB, 4.0 MB gzipped). It loads only on the lab page today.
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
