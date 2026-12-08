# Game modes: Friendly and VS

The contract every piece of the game-mode work is built against. If a piece
needs to depart from it, change this file in the same commit and say so.

## What the player sees

1. Title screen, "Press start".
2. **Mode pick:** two tiles, **Friendly** and **VS**.
3. Lobby for that mode, then the shift.

**Friendly** is the game as it was: one truck, one team of up to four
(driver, dispatcher, technician, customer service), one team score.

**VS** is two teams in the same town at the same time, on one big screen,
split down the middle, one half following each truck.

- Each team is a **driver** and a **technician**. There is no dispatcher or
  customer service seat in VS; the CPU does both for each team.
- Any seat nobody takes is played by the CPU, the driver's included. One
  person can play VS against a CPU truck.
- The trucks share the streets and everything on them. A pickup one team
  takes is gone for the other. Trucks can bump each other.
- Each team has its own score, trailer, route and mini-games. Highest score
  when the clock runs out wins.
- VS scores go on their own leaderboard, never the Friendly one.

**A driver with no human technician (either mode)** plays that truck's mini-games
and valet hallway themself: on their phone if they steer with a phone, on the
big screen with the mouse if they steer by webcam or keys (Friendly only; in
VS every human driver steers with a phone). The timed kerbside grabs stay with
the CPU technician.

## Teams

`src/shared/teams.js` is the one place team looks live.

| index | name | colour |
| --- | --- | --- |
| 0 | Green | `#a0ff28` |
| 1 | Pink | `#ff4fd8` |
| 2 | Cyan | `#2ef2ff` |
| 3 | Yellow | `#ffe94a` |

Friendly is team 0 alone. VS uses teams 0 and 1. The rules and the drawing
code take any number of teams up to four, so a later four-truck mode is a
lobby change and a screen layout, not a rewrite.

## Rules (`src/game`)

The town and the crews are separate things:

- **Town:** the street grid, what is on each street (pickups, obstacles,
  people, traffic), stoplights, roadworks, the shift clock, the dice that
  laid it out. One per shift.
- **Crew:** a truck and everything that belongs to it: where it is, its
  trailer and load, score, customer mood, chain, stats, route goal and plan,
  rush order, mini-game or valet run under way, complaints, which seats are
  bots.

`Sim` stays the name of a crew and keeps its public surface (`truck`, `seg`,
`score`, `view()`, `act()`, `input()`, `step()`, `events`, `edges`, ...), so
the 3D code, the phones' views, the lab tools and the tests that hold one
`Sim` keep working. `new Sim({ seed, ... })` with no town makes its own, which
is Friendly.

`Match` runs a shift:

```js
const match = new Match({ seed, mode, services, crews: [{ bots, driver }, ...] });
match.town          // the shared town
match.crews         // Sim[], one per team, crews[i].team === i
match.step(dt, steers)   // steers[i] for each crew; a CPU driver's is ignored
match.done
match.results()     // [{ team, score, stats, place }] best first
```

- `mode: "friendly"` has exactly one crew and plays as today, replay traces
  and the scripted musical opening included.
- `mode: "vs"`: no scripted opening; dispatcher and customer service are
  always bots; trucks start side by side on the opening street.
- A crew's `driver: "cpu"` is steered by the rules themselves (the stand-in
  driver in `autodrive.js`).
- Truck against truck is a bump for both: a shove apart and the usual small
  penalty, with a cool-down so two trucks leaning on each other do not drain
  their scores.
- A pickup belongs to whoever takes it first. What a crew alone needs to
  remember about a pickup (its bot's dice, a grab in progress) lives with the
  crew, not on the pickup.
- **Who plays the mini-games:** each crew has `jobsBy`: `"arm"` (a human
  technician), `"driver"` (human driver, no human technician) or `"cpu"`. Only
  `"cpu"` is played by the rules; job and valet input is accepted from the
  role named. The kerbside grab bot follows `bots.arm` alone.

### How it is built (`src/game/sim.js`, `src/game/match.js`)

- `Town` (sim.js) is the town; `Sim` is a crew in one (`sim.town`,
  `sim.team`, `sim.driver`, `sim.jobsBy`). `Match` lives in `match.js`.
- A crew spec is `{ bots, driver, jobsBy, merged }`. `driver` is `"human"`
  (default) or `"cpu"`. `jobsBy` unset follows the technician's seat: a bot
  technician means `"cpu"`, a person means `"arm"`. Pass `"driver"` for a human
  driver with no human technician; nothing guesses it. With `"cpu"` the technician's
  phone (`"arm"`) is still listened to, as it always was.
- In VS, `bots.dispatch` and `bots.service` are forced on; `bots.arm`
  defaults on. Phones' input goes to their own crew:
  `match.crews[team].input(role, m)`.
- `crew.view()` has `team`, `jobsBy`, and in a shared town
  `rivals: [{ team, score }]`. A driver's phone turns into the mini-game or
  valet hallway while `jobsBy` is `"driver"` and one is under way.
  In a shared town every event has `team` too (Friendly's events are
  unchanged).
- `crew.rivals()` lists the other trucks near the crew's street as things in
  the road, in its own frame; the stand-in driver steers round them.
- `toMatchTrace(match)` and `replayMatch(trace)` (trace.js) record and play
  back a whole match. `toTrace`/`replay` stay for Friendly.

### Town or crew: what was decided

The test for each piece: is it a fact about the town or about one crew?

- **Streets, pickups and obstacles:** the town's. Taken (`got`) is the
  town's: the first crew to take a pickup has it. Missed, logged as a lead
  and an excluded item left on the kerb (`missed`, `lead`, `skipped`) are
  each crew's, so a pickup one crew drove past is still there for the other.
  So are the auto technician's dice for a pickup and whether it has decided on
  it, and whether a crew has hit an obstacle (each crew pays for what it
  hits).
- **Which way a street faces:** in a shared town a street's contents stay in
  one frame (northbound or eastbound) and never turn round, because another
  truck may be on it the other way. Each crew's `seg.bins` and
  `seg.obstacles` are a lens on them in the frame it is driving; positions
  read and written through the lens are turned for it. A town of its own
  turns its streets as before.
- **Residents crossing:** the town's; they move once a step, for the first
  truck on the street that step, and only go back to the kerb when no other
  truck is on the street.
- **A commute leg's light and the slow car on it:** each crew's. Each truck
  meets its own light and its own car on the way to it.
- **Leveling runs:** the dumpsters' bags are the town's. Which dumpster is
  the "take" one is set by the first crew to start down the street while
  the run is untouched.
- **Roadworks:** the town's. One clock and one set of dice for the town;
  they close a street at a property some crew is working (not on the GPS),
  out of every crew's way, and every crew hears about them. In Friendly the
  crew runs them in its own step, as before; in a shared town the Match runs
  them after the crews step.
- **Closures the dispatcher hears about** (the 20% roll as a street is
  turned onto): rolled by the crew, but the street closes for everyone, so
  it is never one another crew has in play.
- **Rush orders:** each crew's. Each crew gets its own, pays double only for
  it, and lapses on its own clock. A rival can still clean the street first.
- **Mini-games and the valet run, once a shift:** each crew's. Each crew
  plays each mini-game once. Each crew has one valet run; a valet stop taken
  by a crew that has had its run pays as a plain stop, and the other valet
  stops turn into plain bags only once every crew has had its run.
- **Complaints, callbacks, satisfaction, chain, stats, score:** each
  crew's. (In VS customer service is always a bot, so no callbacks are
  promised.)
- **Dice.** The town has the layout dice (`town.r`) and the road dice
  (`town.r2`, for roadworks). A crew of its own town borrows both, which is
  why Friendly and its traces play exactly as before. In a shared town each
  crew has its own pair for everything it rolls (lights, complaints, its
  dispatcher, rush orders, mini-game layouts), seeded the same for every
  team so both start with the same luck; an auto technician's dice for a pickup
  come from the pickup's id, the same for every team.
- **Ids** for everything in the town (pickups, obstacles, complaints,
  streets driven) come from one counter on the town.
- **Order in a step:** the Match works out every CPU driver's wheel first,
  then steps the crews, taking turns going first each step so a pickup two
  trucks reach in the same step is not always the same team's, then bumps,
  then roadworks. Same seed, crews and input: the same match.
- **Bumps:** trucks are boxes (cab and trailer) on the ground. Overlapping
  trucks are pushed apart, slowed, and lose any assisted turn under way. The
  knock (-75, chain broken, a short recovery, a `crash` event with
  `what: "truck"` and `truck: <other team>`) is charged when they touch, and
  again only after they have been apart for two seconds.
- **Start:** side by side on the opening street, team 0 in Friendly's spot,
  then the lane inside it, the kerb lane, and the first lane over the line.
- **Results:** `score` is the final score (with the satisfaction and
  productivity bonuses), best first; ties share a place.

## Room and phones

Seats are a role and a team. Friendly: `driver`, `dispatch`, `arm`, `service`
on team 0. VS: `driver` and `arm` on teams 0 and 1.

| from | message | notes |
| --- | --- | --- |
| screen → room | `{ t: "mode", mode }` | the room keeps it, clears seats the mode does not have, and tells everyone |
| room → all | `{ t: "crew", mode, crew, teams, phones }` | `teams[i] = { driver?, arm?, ... }` names by role; `crew` stays as it was (team 0) so nothing old breaks |
| phone → room | `{ t: "join", role, team, name }` | `team` defaults to 0; refused (`taken`) if held or not a seat in this mode |
| room → phone | `{ t: "joined", role, team, name }` | |
| room → phone | `{ t: "taken", role, team }` | |
| phone → screen | `{ t: "in", role, team, m }` | the room stamps `role` and `team` from the seat |
| screen → phones | `{ t: "state", team, ... }` | one per team each send; the room passes it only to that team's seated phones. Only a **number** `team` routes: Friendly's state keeps sending its team *name* in `team` (a string) and, like any message with no number `team`, goes to every phone, as now |
| screen → phones | `{ t: "board", team?, entry: { rank } }` | a score was saved: Friendly's goes to every phone, a VS team's (number `team`) to that team's |

A VS team's state is `{ t: "state", team, phase, view: crew.view(), ev, map }`
while playing, and `{ t: "state", team, phase: "over", result: { team: <name>,
score, rivals: [{ team, score }] } }` at the end (final scores); the phones
say won, lost or tied from `score` against `rivals`.

Leaderboards are the arcade's shared ones (`packages/leaderboard`, boards
`friendly` and `vs` in `leaderboard.config.js`), saved by the big screen
under three-letter initials typed on the results. Friendly: one row per
shift, with `{ yards, happy, bumps }`. VS: one row per team that had a person
in it, signed on its own card, with `{ team: "green" | "pink", won, secs }`
(a tie is a win for both; `secs` is the shift's length). A team the CPU
played alone, and a Friendly shift nobody played, are not offered.

The big screen tells the room its mode (`{ t: "mode" }`) on every connect and
on every pick. Runs that skip the title cover (`navigator.webdriver`, `?dev`,
`?demo`) skip the mode pick too and open in Friendly; `?mode=vs` or
`?mode=friendly` picks without the screen. The VS shift starts in
`startVsShift({ mode, teams, services })` in `src/host/main.js`.

## Big screen

- Friendly: one view, as now.
- VS: two views side by side, each with its own chase camera and a compact
  HUD in its team's colour (score, trailer, next turn, callouts). The clock is
  shared and sits between them.
- Friendly, driver on the big screen and no technician: the mini-game pop-out
  takes the mouse, and the valet hallway a click on either half or the arrow
  keys (`jobsHere()` in `src/host/main.js`).
- Each truck wears its team colour: paint accent, underglow, trailer.
- Split screen draws the town twice, so each view runs lighter (no contact
  shading, fewer pixels) and must hold a smooth frame rate.

### How it is built (`src/host/world.js`, `src/host/main.js`)

- `world.render(sim, ...)` is Friendly, one view, as before.
  `world.renderMatch(match, dt, now, froms)` draws VS: a truck per crew,
  painted in its team's colour (side band, roof panel, underglow, trailer
  trim and plate; the door mark stays), and a view per truck side by side.
- A shared street is drawn once, in its own (northbound or eastbound) frame:
  its pickups, rings and obstacles (`world.streets`). Each crew's stoplight,
  route boards and traffic on the streets it has in play are its own
  (`world.lanes`); a view shows only its own crew's lights and boards, and
  only its own route ribbon. A pickup taken goes on the trailer of the team
  whose `got` event named it.
- Each view: its own chase camera, mirror (redrawn every fourth frame, the
  views taking turns) and sun, whose shadow map is redrawn every other frame
  (the views take turns, so the town's shadows cost a frame what one view's
  do). No contact shading; both views together get 1.25 million pixels.
  Streets wholly out of a view are skipped for it.
- `main.js`: the VS loop is the `// ---- VS play ----` block (`startVsShift`,
  `vsFrame`, `vsEnd`). Phone input goes to `match.crews[team]`; a team with no
  phone on the driver's seat is the CPU's. One state message per team. Each
  half has its own HUD; mini-game and valet pop-outs sit in their team's half.
  Each team's sounds come from its side of the room; the same sound from both
  at once plays once.

## Out of scope for now

Four solo drivers on a 2x2 screen. The engine allows it; the lobby and the
screen layout for it are not built.
