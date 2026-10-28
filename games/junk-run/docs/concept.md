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

4. No one waits at a stop. Each stop is a large junk pile on the curb, several pieces (a couch, a mattress, boxes, bags), and the heavier stops have the bigger piles. The whole pile goes in the box.
5. The game is desktop only for now, so it can be heavy and loads lazily. The title, the font and a loading bar come up first; three.js, the district and the art load after them, and Enter starts once everything has arrived.

Nick changed three more on 2026-10-27, after the traffic landed. They replace the box of 8 units, the trips to the station mid-shift and the box meter:

6. A shift is five stops. It should feel short.
7. The truck's load is not shown. The roll-up door stays closed, with the Ally lockup on it, and the HUD shows one fullness bar instead of the 8 cells. The box holds all five piles, so the bar reaches full at the fifth stop.
8. The shift ends at the dump. After the fifth stop the arrow points to the transfer station; dumping there finishes the shift, with a bonus for the time left, and the result card follows. The 60 s clock and the Fast, OK and Slow bonuses stay, so a clock that runs out first ends the shift short of the dump.

And three on the feel:

9. Clean driving pays. Reaching a stop, or the station, without a crash since the last one pays a Clean bonus, and clean stops in a row raise it a step each (250 points a step since decision 17). A crash (a hit the truck drove into at 3 m/s or more, or a reset with R) ends the streak. Settling straight into the ring, fully inside, without rolling through it first, pays a Smooth bonus of 50. Both are banked with the pile (decision 12). Every award pops up under the score and settles into it, and the result card shows the best clean streak.
10. Hits look and feel like hits, scaled by how hard: sparks and paint chips off the contact point, a camera shake and a field-of-view punch, a warm flash at the screen's edges, the body jolting on its springs, and the existing bump and crunch sounds. Cars that are hit shove and spin. No words: a hit still costs only speed and the multiplier.
11. A clean turn pays a little: sweeping 70° or more through a corner within four seconds, above walking pace, without a wheel of the truck's footprint over the sidewalk or a hit on the way, is +25 with its own pop that swings in on the turn.

Nick took three from the engagement research on 2026-10-27, so that stylish and safe driving both pay and each stop and the shift end on a payoff:

12. The stop banks the multiplier. Tricks on the way (air, drifts and, since decision 16, perfect lines and shortcuts) build ×1 to ×4 and it holds; stopping in the ring banks it, multiplying the whole stop payout (the pile's full weight, Clean and Smooth), and the next leg starts at ×1. A crash loses only the multiplier not yet banked. Every piece of a pile counts, so a pile weighs 580 to 765 lb. The payout pops show the weight and each bonus, then the multiplier slamming into the total. Decision 17 has the autopilot's score split. The multiplier no longer decays with time, because a 4 s decay emptied it before almost every stop and banking then paid nothing.
13. The pickup beat. Within 60 m the beacon fades to a thin line. While the crew loads, the camera swings 15° toward the curb so the pile is in view, the rear squats a little as each piece lands, and the last piece lands with a 90 ms hit stop and a ding. The curb is left bare.
14. The dump finale. At the station the camera cuts to a wide shot of the shed and the load cascades onto the heap at half speed while the pounds count up with each landing. The card stands to one side so the heap stays in shot, a new personal best gets its own line and chime, and the station shows no rank, because the dump buys no time: the time left is the finish bonus. With reduced motion there is no cut and no slow motion.

And one more from Nick:

15. Comic call-outs. When something happens a burst pops up near the truck, a jagged starburst with a dark outline and a halftone fill around one word in the pixel face: BONK!, CLANG! or CRUNCH! for a hit (bigger for a harder one; a scrape gets nothing), SKRRT! or SWOOSH! for a drift, SMOOTH! for a perfect line, NICE TURN! for a clean turn, SHORTCUT! down an alley, GRIT! up a steep block, WHOOSH! or AIR! for air, NAILED IT! or BULLSEYE! for a smooth stop, SPEEDY! for a Fast one, CLEAN! for a clean leg, BANKED ×N! for a banked multiplier and KA-BLAM! for the dump. One at a time, the most important first (bank, stop, grit, hit, air, shortcut, drift and line, turn), at least 0.8 s apart, and only the dump's during the finale. A hit's word is play, not blame: never a scolding word or a penalty banner. Accent fills for good moments, warm orange for hits. With reduced motion it fades instead of popping.

## Brand

Nick on 2026-10-27: Ally's prospects are property managers, and an Ally truck rewarded for reckless driving near other people sends the wrong message. The thrill stays (the clock, speed, the hills, air); the score rewards a skilled, on-time pro, not a reckless taxi. Each change is anchored lightly to Ally's stated values (allywaste.com/about); the game shows them by how it scores, never by naming them on screen.

16. No near misses (Safety). Passing close to cars, buses or cable cars is no longer a trick and has no call-out. The tricks involve nobody else: air off a crest, a drift held for a second, a perfect line (a clean turn of 70° or more taken above 8 m/s all the way, never sliding more than 0.15 rad and touching nothing) and a shortcut (40 m down an alley, once per alley). The precise stop stays.
17. Top scores need clean driving (Safety). A hit is anything the truck drives into at 2 m/s or more; it forfeits the leg's Clean bonus and the unbanked multiplier and restarts the clean streak. Clean pays 250 points a step of the streak and is banked with the multiplier. Scoring the autopilot's own shifts again as if they had no hits (`tools/simulate.mjs`) roughly doubles them: pace 1.25 scores 10,550 with its 3 hits and 17,300 without, which beats the fast pace-1.7 shift with its 2 hits (11,785).
18. Traffic reacts softly (No jerks). A bump stops the truck short as a wall would and costs its speed and time; the other vehicle only stops, nudged a few centimetres, and honks. Drivers who must brake hard for the truck honk too. Nothing spins or flies. The truck's own horn is a friendly double toot, never a held blast. Hit call-outs stay playful (BONK!) and never blame.
19. The property manager's rating leads the result card (Exceed, Integrity, Reliability). The card opens with the pickups made ("5/5"), then one to five stars: on time (Fast or OK) at every stop and the dump, every curb left clear (a pile counts only when all of it is in the box), and no hits. Only a shift with all three earns five, and a five-star shift gets the finale's chime as a new best does. A shift with no hits gets a small SAFE stamp beside the stars. No explanatory text.
20. The clock is a pickup window (Reliability), said once during the countdown: "5 pickups · window closes in 60". Nowhere else.
21. Grit. Climbing a steep block (15% or more, as Mason's 20.5%, Jones's 19.3% and Taylor's 18.7% blocks are) by 10 m or more without dropping below 3 m/s or hitting anything pays a small bonus with a GRIT! call-out.
22. Recycling, honestly. Ally recycles some of what it hauls, but the share is not known and is probably small, so there are no percentages or diversion claims anywhere. In the finale the appliances (fridge, washer, dryer) peel off to a walled recycling bay at the back of the shed. Nothing else changes, and the card shows no recycling stat. The site's 99.7% show-up rate is not quoted either.
23. No cars (supersedes 6 and 18). Nick: car crashes are too bad a look for this company. The cars and Muni buses are gone, and nothing the truck can hit is a vehicle. The cable cars stay as the city's life on the real California and Powell lines with their bells: one brakes to a stop at least 6 m short of the truck when it is on the rails ahead and waits, and a truck driven into one is halted softly, with no hit, effect, call-out or cost. Hits are only with buildings and walls.

## Changes from the concept

Made while building the loop on 2026-10-27. Run lengths come from `node games/junk-run/tools/simulate.mjs`, which plays whole shifts with the autopilot at several paces under the real rules.

1. **The ranks buy back +30, +20 and +8 s instead of +8, +4 and +1, and the dump pays 10 points for each second left.** A stop takes 12 to 45 s to reach in this district, so the concept's +8 s gives back too little of it. With the new numbers the autopilot at pace 0.8 runs out of time at the second stop (98 s), pace 1 dumps with 7 s left after 183 s, pace 1.25 with 36 s left after 154 s, and pace 1.7 with 73 s left after 137 s. A decent driver finishes in about two and a half minutes, a careful one does not finish.
2. **Stops are curb lanes on real blocks, not intersections.** Each stop is written as a block of a named street and a curb side, and resolves at load against the district's centrelines, curb outlines and building fronts to a ring 3 m off the curb, with the pile on the sidewalk behind it. The transfer station is on Harrison St between 4th and 3rd, the block beside the I-80 viaduct: an open tipping-floor shed (34 by 26 m) with Ally signage on the lot behind the curb, in place of the low building that stood there, and its ring is inside, so the truck drives in to dump. Freeways are not in the district file, so the viaduct's place is from the real map, not the data.
3. **Item weights and units:** couch 150 lb and 3 units, fridge 250 and 3, washer 170 and 3, dresser 120 and 2, dryer 120 and 2, desk 90 and 2, recliner 90 and 2, armchair 70 and 2, mattress 60 and 2, bookshelf 60 and 2, box spring 45 and 2, TV 40 and 1. The concept's pile of bags and boxes is gone: Nick says bulk junk is the bulky stuff left at properties that will not fit in a dumpster, never bagged trash. The art pass owns these numbers in `src/junk-models.js`.
4. **The five stops show off the district, the same every shift:** Market St 800 ft from the start, up Powell to Post across the crossings where the air is, back down to 4th and Jessie, Minna St (an alley a truck barely fits, and the shortcut), 3rd and Folsom, then the station. The top of Nob Hill was tried as the climb and dropped: the leg up and back added a minute to a shift that should feel short.
5. **The multiplier holds until the next stop banks it** (decision 12); it fell a step every 4 s without a trick until banking came in, which emptied it before most stops. A drift is the nose more than 0.25 rad off the direction of travel for a second, which grip alone never reaches. A reset with R counts as a collision.
6. **Traffic stops for most red lights.** The concept's v1 traffic ignored signals; it now runs on the district's lanes and obeys the art's signals loosely: one driver in eight runs reds, nobody yields at unsignalled corners beyond not driving into whoever is already crossing, and drivers notice the truck only 6 to 32 m ahead. Cars, Muni buses and cable cars run on the real California and Powell lines (`src/traffic.js`). Bumping one is soft (decision 18). Traffic thickens from 56 to 84 cars over the first three minutes of a shift.
7. **The result card shows the score, pounds hauled, communities served (one per stop), the best multiplier and the time bonus.** The title shows the key row and the personal best, as Breezeway Rush's does. The game pauses itself when the window loses focus.
8. **Every pile is big: eight bulky pieces.** Each stop names three or four headline pieces in `src/dispatch.js` and is topped up to eight with more bulky stuff (a mattress, a box spring, a chair, a desk, an old TV), heaped by the junk models' own pile layout and spilling over the curb. Every piece counts toward the weight and the box. Piles are built at load, because one takes tens of milliseconds. Nick: bulk junk is almost never bagged trash, which stays in the dumpsters, so there are no bags or boxes.
9. **Crests give air at sensible speeds.** The truck's gravity is lighter on the ground (3 m/s², was 5) and in the air (7.5, was 10). Off the steep blocks of Mason, Jones and Taylor that is 0.4 to 0.7 s of air at 35 mph, and on Powell 0.35 to 0.5 s at 40 (`tests/air.test.js`); the flats stay on the ground at 50.
