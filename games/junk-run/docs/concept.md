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

After one run a player knows that Ally sends a truck to apartment communities, hauls the bulk items residents leave, and takes them to the transfer station, so the property stays clean. The game shows it: a big pile waits at the curb, the curb is clean when you pass it again, the box fills and empties at the station, the Ally mark rides on the box, and the result card reads pounds hauled, stops and communities served. The only words in a run are the rank word at a stop, the HUD digits and the result card. Test: ask a cold tester what the truck does. Pass when four of five say some version of "picks up furniture people leave at apartments and takes it to the dump".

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

Nick changed two things on 2026-10-27, during the loop build:

4. No one waits at a stop. Each stop is a large junk pile on the curb, several pieces (a couch, a mattress, boxes, bags), and the heavier stops have the bigger piles. The pile's weight and box units are its pieces' added up. The whole pile goes in the box, and a stop is only dispatched when its pile fits; otherwise the arrow goes to the transfer station first.
5. The game is desktop only for now, so it can be heavy and loads lazily. The title, the font and a loading bar come up first; three.js, the district and the art load after them, and Enter starts once everything has arrived.

## Changes from the concept

Made while building the loop on 2026-10-27. Run lengths come from `node games/junk-run/tools/simulate.mjs`, which plays whole shifts with the autopilot at several paces under the real rules.

1. **The ranks buy back +20, +12 and +5 s instead of +8, +4 and +1, and the run to the transfer station is ranked too**, on top of its 2 s a unit. With the concept's numbers every simulated shift ended between 76 and 112 s, whatever the pace, because a stop takes 12 to 40 s to reach in this district and +8 s gives back too little of it. With the new numbers a shift lasts 140, 173 and 236 s at the autopilot's paces 0.8, 1 and 1.25, and 256 s at 1.7: legs lengthen through the ramp, so even a fast driver's shift ends. Bonuses as a share of par were tried and dropped, because a driver quicker than the share never runs out of time.
2. **Stops are curb lanes on real blocks, not intersections.** Each stop is written as a block of a named street and a curb side, and resolves at load against the district's centrelines, curb outlines and building fronts to a ring 3 m off the curb, with the pile on the sidewalk behind it. The transfer station is on Harrison St between 4th and 3rd, the block beside the I-80 viaduct. Freeways are not in the district file, so the viaduct's place is from the real map, not the data.
3. **Item weights and units:** couch 150 lb and 3 units, fridge 250 and 3, mattress 60 and 2, armchair 70 and 2, dresser 120 and 2, TV 40 and 1, boxes 30 and 1, bags 20 and 1. The concept's one-unit pile of bags and boxes is now two pieces. The art pass owns these numbers in `src/junk-models.js`.
4. **The ramp is four boxes of two or three piles.** Box one runs down Market into SoMa, box two stays near the station, box three climbs Powell, box four climbs California to the top of Nob Hill. Each box's piles fill the 8 units exactly, so the arrow turns to the station only with a full box, and each box ends in SoMa. After box four the list loops from box two. Three of the eleven stops after the second are up a hill, not one in three spread evenly, and legs after the first box average about 30 s rather than 20 s, because the station sits at the district's south edge.
5. **The multiplier falls one step for every 4 s without a trick,** rather than all at once. A drift is the nose more than 0.25 rad off the direction of travel for a second, which grip alone never reaches. A reset with R counts as a collision.
6. **Traffic stops for most red lights.** The concept's v1 traffic ignored signals; it now runs on the district's lanes and obeys the art's signals loosely: one driver in eight runs reds, nobody yields at unsignalled corners beyond not driving into whoever is already crossing, and drivers notice the truck only 6 to 32 m ahead. Cars, Muni buses and cable cars on the real California and Powell lines (`src/traffic.js`) feed the near-miss detector. Hitting one costs speed, and the multiplier when the truck drove into it at 3 m/s or more, as a wall does; being rear-ended costs nothing. Traffic thickens from 56 to 84 cars over the first three minutes of a shift.
7. **The result card shows the score, pounds hauled, communities served (one per stop) and the best multiplier.** The title shows the key row and the personal best, as Breezeway Rush's does. The game pauses itself when the window loses focus.
