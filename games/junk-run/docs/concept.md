# Junk Run concept

Game 2 of the Ally Arcade. Written 2026-10-27 for Nick to approve before the build. The `junk-run` spike is proving the Market Street, SoMa and Nob Hill district this doc designs for.

## Pitch

You drive an Ally bulk-removal box truck through real San Francisco against a clock. Each stop is a couch, a mattress, a fridge or a pile an apartment community needs gone. Get there fast, stop clean, haul it, go. It is the Crazy Taxi fantasy with the brand's real job inside it: a city you learn, a truck a little too big for it, and a clock only you can refill.

## Core loop

1. **Dispatch.** An arrow with feet and a beacon over the rooftops mark the next stop. One stop at a time.
2. **Drive.** Tricks on the way raise a multiplier from ×1 to ×4: a near miss, airtime off a crest, a drift held for a second, the gap between two cars. It decays after 4 s without a trick and resets on a collision.
3. **Stop.** A green ring on a curb or an apartment loading zone. Stop fully inside and the crew loads in a second. Stop half inside and they walk, which takes three. Par is the straight-line distance at 30 mph. Under par is Fast for +8 s, under 1.5× par is OK for +4 s, slower is Slow for +1 s. The item's weight times the multiplier goes to the score.
4. **Fill.** The box holds 8 units. Items stack visibly in the open back and sway on turns. At 8 the arrow turns to the transfer station.
5. **Dump.** Drive into the station bay. Items fly out, +2 s per unit, and the empty truck gets its next stop.

| Item | Box units | Weight scored |
| --- | --- | --- |
| Couch | 3 | 150 lb |
| Fridge | 3 | 250 lb |
| Mattress | 2 | 60 lb |
| Pile of bags and boxes | 1 | 40 lb |

The clock starts at 60 s and the run ends when it hits zero. No lives, no damage. A collision costs speed and the multiplier, which already costs the rank at the next stop.

Four rules carry Crazy Taxi and they carry this. The clock is the only resource, so tension never drops. The arrow is a bearing, not a route, so knowing the city is the skill that grows. Arrive-and-stop makes the end of every drive a move. Tricks make the drive itself worth a risk. The box and the dump run are the one addition that makes this junk removal.

## What a player learns without reading

After one run a player knows that Ally sends a truck to apartment communities, hauls the bulk items residents leave, and takes them to the transfer station, so the property stays clean. The game shows it: a manager waves beside the pile, the curb is clean when you pass it again, the box fills and empties at the station, the Ally mark rides on the box, and the result card reads pounds hauled, stops and communities served. The only words in a run are the rank word at a stop, the HUD digits and the result card. Test: ask a cold tester what the truck does. Pass when four of five say some version of "picks up furniture people leave at apartments and takes it to the dump".

## Controls, camera, feel

Up or W is gas, Down or S is brake then reverse, Left and Right or A and D steer, Space is the handbrake, R resets to the nearest road, Esc pauses, Enter starts. The HUD is the clock, the score, the multiplier, the arrow with feet, and an 8-cell box meter. Nothing else.

The chase camera sits higher and farther back than a car's because the truck is 11.5 ft tall, and it looks at the road 80 ft ahead rather than at the truck, so a crest shows the street beyond instead of sky. Field of view widens with speed, the camera lags on turns and dips on landing, starting from the Breezeway Rush feel-pass numbers.

The first ten seconds: the truck lurches and squats on the first press of gas, the box sways, the first near miss thumps and chimes the multiplier, and the first stop is 800 ft straight down Market, so the player is inside a ring within 15 s and sees "Fast". The handbrake slide into that ring is the move everyone should discover.

## San Francisco

Market Street is the spine, wide and diagonal, with streetcar wires and the Ferry Building at its east end. SoMa is the shortcut layer, long blocks cut by alleys (Minna, Natoma, Jessie, Stevenson) a truck barely fits. Nob Hill is the fun layer. The California Street cable car line crosses it, and Powell, Mason, Taylor and Jones pass 20% grade on some blocks, where a crest at speed is airtime and the descent toward Market is a ski jump. Landmarks are compass points. Salesforce Tower is east, Grace Cathedral is the summit, the ballpark is south.

Dispatch order teaches the map. The first minute's stops sit on the flats along Market, the next go up Powell or Mason, then across SoMa to the transfer station at its south edge under the freeway, a stand-in for the real one on Tunnel Avenue. Beacons show over the buildings, so the player sees the target before knowing the way and learns on the second run that the alley is faster. Guidance is the arrow and the beacon, never a route line. A route line turns driving into following, and the arrow makes the city the progression, which is the genre's replay hook. One-way signs are decoration. Drive either way.

A bigger map adds Lombard and Hyde as the postcard jumps, the Embarcadero under the Bay Bridge, Chinatown, the real transfer station, and a long-haul stop that pays big time for a far pickup.

## Session, difficulty, booth

A run is two to four minutes, about one stop every 20 s. The ramp lives in the dispatch list. Distance and hills rise through the run, traffic thickens with time, and from the third stop on, one stop in three is up a hill. Replay hooks are the personal best in pounds, the best single haul, the shortcuts a player finds, and initials on the booth leaderboard.

The booth is the same build with `?booth=1`: an attract loop in which the truck drives the city on autopilot, a three-minute clock cap so no one hogs the machine, initials entry, idle reset, and a QR to the arcade home. Keyboard works at the booth. A gamepad or wheel comes later.

## Look and audio

The same house as Breezeway Rush. A stylised San Francisco built from real footprints with procedural facades, the Ally palette on the truck and HUD, Geist Pixel digits, late-afternoon light with marine fog rolling in from the west, which also hides the level-of-detail edge. The truck is a generic cab-over box truck in Ally Green with the leaf mark on the box and no manufacturer badges. Its roll-up door stays open to show the load.

Audio: an engine with a turbo whistle, a box rattle that grows with the load, item thunks on load and dump, tyre squeal, and a cable car bell as the city's sound. The music is a second, faster theme in the Curbside Disco family, rendered in code the same way, with a short sting per rank at a stop.

## Scope

| v1 | Later |
| --- | --- |
| Market, SoMa and Nob Hill district | The wider city and the real transfer station |
| One truck, four item types, assigned stops | A choice of fares, long-haul stops |
| Clock, ranks, multiplier, box and dump run | Pedestrians who dive clear |
| Arrow and beacon, keyboard, personal best | Gamepad or wheel, booth kiosk mode, mobile |
| Traffic on lanes that ignores signals | Signals, time of day, truck skins |

Phones get a "desktop only for now" card. The game lives in `games/junk-run/`, is served at `/junk-run/`, and is not held to the Breezeway Rush phone budgets. Breezeway Rush's build stays unchanged.

## Risks

| Risk | How we test it |
| --- | --- |
| An 11.5 ft truck on 20% grades feels like a boat, or flips | Greybox the district with the truck and no art in week one. Cold testers reach the first stop in under 20 s and ask to go again unprompted, or physics is the next task, not art. |
| Arrow-only guidance frustrates | Five cold testers. Count stops per minute and "where is it" remarks. Under two stops in the first minute means a taller beacon or a minimap. A route line is the last resort. |
| Real city data at 60 fps on an ordinary laptop | slop-sanfrancisco needs WebGPU. The spike measures draws, triangles and frame time, like `npm run measure` does today, in Chrome and Safari on a 2022 laptop, and decides WebGL2 or WebGPU. The fallback is a smaller detailed core with simpler facades. |

## Names

Junk Run is the working title. Proposed: Big Haul, Bulk Rush, Hill Haul, Fog City Haul, Curb Call. Big Haul is the recommendation. Two short words, it says the job, and it reads well in Geist Pixel. Bulk Rush is the series rhyme with Breezeway Rush. Run a trademark search before any name goes on a title card.

## Decisions

Nick approved the concept on 2026-10-27 and took the recommended answers:

1. No pedestrians in v1. Cars, buses, cable cars and street furniture are the traffic.
2. Stops are assigned in v1. Choosing between a near, light pickup and a far, heavy one is the first v2 feature.
3. Careless driving costs speed and the multiplier, nothing more. The game never scolds.

Distances in the HUD are in feet and miles. The name stays Junk Run until one of the names above clears a trademark search.

## Changes from the concept

Made while building the loop on 2026-10-27. Run lengths come from `node games/junk-run/tools/simulate.mjs`, which plays whole shifts with the autopilot at three paces under the real rules.

1. **A rank buys back a share of par, not a fixed time.** Fast returns 1.0 × par, OK 0.7 × par, Slow 0.3 × par; the station still pays 2 s a unit. With +8/+4/+1 s, every simulated shift ended between 80 and 116 s, whatever the pace, because a stop takes 15 to 40 s to reach and +8 s gives back too little of it. Shares of par give 148, 155 and 196 s at the autopilot's paces 0.8, 1 and 1.25 (1.25 tops out at 67 mph and takes corners near 20 mph), and they keep a far stop fair, which is where the long-haul idea in the bigger map was heading. The first stop reads "Fast +18".
2. **Stops are curb lanes on real blocks, not intersections.** Each stop is written as a block of a named street and a curb side, and resolves at load against the district's centrelines, curb outlines and building fronts to a ring 3 m off the curb. The transfer station is on Harrison St between 4th and 3rd, the block beside the I-80 viaduct, and the district's southernmost stop. Freeways are not in the district file, so the viaduct's place is from the real map, not the data.
3. **The ramp is three boxes of 4 to 6 stops.** Box one stays on the flats along Market and in SoMa, box two climbs Powell, box three crosses the Financial District to the top of Nob Hill. Each box's items fill the 8 units exactly, so the arrow turns to the station only with a full box, and each box ends in SoMa near the station. After box three the list loops from box two. Legs average about 30 s after the first box, longer than the concept's 20 s, because the station sits at the district's south edge.
4. **The multiplier falls one step for every 4 s without a trick,** rather than all at once. A reset with R counts as a collision.
5. **Near misses are built and tested but never fire yet.** No traffic or street furniture exists to pass, so the game hands the detector an empty list until traffic lands.
6. **The result card shows the score, pounds hauled, communities served (one per stop) and the best multiplier.** The title shows the key row and the personal best, as Breezeway Rush's does. The game pauses itself when the window loses focus.
