# Junk Run concept

Game 2 of the Ally Arcade, desktop and keyboard. Rewritten 2026-10-27 for the time trial; the History section at the
end says what it replaced and why.

## Pitch

An official Ally time trial through real San Francisco. The streets are closed and roped off. You drive an Ally
bulk-removal box truck from the start gantry to five bulk-junk stops in order, then to the transfer station to dump,
as fast as you can. Time is the only score. Every stop is a big pile of furniture an apartment community needs gone,
so the race is the job done well: in order, on time, nothing left on the curb.

## Why a time trial

Ally's prospects are apartment property managers. A Crazy Taxi game shows an Ally truck tearing through traffic,
which is the wrong message. Nick: "make this feel like an official race where certain streets have been cleared and
roped off. It's simply just a time trial to get to each bulk stop in order and then to the dump in the fastest time
possible." A closed course gives the rush a reason and keeps everyone else out of it. Nobody is on the course but the
truck: no pedestrians, no cars, no buses. Barrier contact is normal racing, not a crash. The game shows Ally's values
(allywaste.com/about) by how it plays, never by naming them: Safety (a closed course and a SAFE stamp), Exceed (beat
your own time), Grit (the climb), Integrity (every pile, in order, in full).

## The run

1. **Title.** The truck waits behind the start gantry. Enter starts.
2. **Countdown.** Three seconds at the gantry. Its five start lights fill red, then all turn green at GO.
3. **Drive.** The stopwatch counts up from GO. Barriers line the course and every side street is barricaded, so the
   way is the open street. A chevron board on the barricade straight ahead of a turn points the way. A beacon over the
   rooftops marks the next stop.
4. **Stop.** Each stop has a numbered arch over the street and a ring in the curb lane beside the pile. Stop fully
   inside the ring and the crew loads in a second; partly inside, they walk and it takes three. The ring fills, the
   camera swings toward the curb, each piece arcs into the box and the springs squat, the last piece lands with a short
   hit-stop and a ding, and the curb is bare. The stop's split shows under the watch for a moment, with the gap to
   the personal best's split: green ahead, red behind.
5. **Dump.** After the fifth stop the box is full and the station is next. Drive into the shed and stop in its ring.
   The watch stops. A slow-motion wide shot shows the load cascading onto the tipping floor, the appliances peeling off
   to the recycling bay, the pounds counting up.
6. **Result.** The time, New best or the best time, the six splits with their gaps to the best run's, 5/5 pickups, and
   a SAFE stamp for a run with no barrier contacts. Enter runs again.

Stops count only in order; a later stop's ring does nothing early. Backspace, or R held for 0.4 s, restarts from the
countdown at any moment, because time trials live on quick retries. Esc pauses.

Skill pays only in time. Stopping fully inside a ring saves two seconds over stopping half in. A barrier contact
bounces the truck off and costs its speed. Good lines and air carry speed. Nothing else scores.

Call-outs are comic flavour and never blame: NAILED IT! for settling fully inside a ring first time, GRIT! for a steep
climb taken without stalling, WHOOSH! or AIR! off a crest, SKRRT! for a held drift, SMOOTH! for a clean line through
a corner, SHORTCUT! down the alleys, BONK! for a barrier, KA-BLAM! at the dump.

The personal best (time and splits) lives in `localStorage` (`junk-run-record`). A run is plain state, the truck a
plain object stepped at 120 Hz, so a ghost could record it later.

## The course

![The course](course-map.svg)

2.66 km, written as streets in `src/course.js` and drawn from the district data by `tools/course-map.mjs`. It is laid
out like a track, for rhythm rather than the shortest errand:

| Leg | Length | What it asks |
| --- | --- | --- |
| Start: Powell St, from Sutter up to Pine | 210 m | A standing start into the climb past Union Square, 12.5 to 13.8%. The Bush crossing is a crest: at 40 mph it gives air |
| Stop 1, Nob Hill: right onto Pine | | A summit stop 55 m after a 90° turn at the top |
| Pine St, down to Kearny | 424 m | The plunge: 4.8%, then 14% and 12.2%. The Stockton and Grant crossings are ski jumps, then hard braking for the right onto Kearny at the bottom |
| Stop 2: Kearny St, Sutter to Post | 455 m | The long flat run back down, fast |
| Market St, Kearny to 4th | 300 m | A fast kink onto the widest street in the city, a stop on it, then a hard left |
| Stops 3, 4 and 5: 4th St into SoMa | 582 m | Two stops a block apart, across Mission and Howard |
| Folsom, 3rd, Harrison | 687 m | Three right-angle corners round a block, then the finale down Harrison into the station |
| The shortcut | 251 m | Mabini, Bonifacio and Lapu-Lapu, narrow streets through that block, cut 241 m off the last leg for four tight corners between barriers |

Nob Hill's real grades are Mason 20.5%, Jones 19.3%, Taylor 18.7% and Powell 14 to 15% (the spike's checks). The
course takes Powell up and Pine down because they are the steep blocks nearest Market; Mason, Jones and Taylor sit
further west and would add half a kilometre each way.

Stand-in drivers (`node games/junk-run/tools/simulate.mjs`, the autopilot on the real barriers): pace 1.25 runs
139 s, pace 1.8 124 s (122 s with the shortcut), pace 2.5 117 s (119 s with it, after five contacts in the alleys).
The truck's top speed, about 63 mph on the flat, caps them on the straights. A good human should land near 110 to
120 s, a guess no one has played yet. That is above the 70 to 110 s target: the hill and the station sit 1.3 km apart
across Market, and five stops cost about four seconds each. The cheapest cuts, if Nick wants them, are moving the
station along Harrison toward 3rd (saves about 140 m) or dropping the block round Folsom and 3rd and its shortcut
(saves about 430 m).

How the course is built (`src/course.js`): the route follows each named street to the next crossing. Water-filled
barriers stand 0.4 m out from every curb of the course's streets, and at its half width where a street has no curb.
A barricade closes every side street, curb to curb. Every curb near the course is solid behind them. The stops' bays
and the station's driveway are left open. `tests/course.test.js` flood-fills the ground a truck can reach from the
start and fails if any of it lies off the course. Street furniture on the course is removed. Cable cars run only on
the longest stretch of each line clear of the course and turn round short of its barricades.

## Controls, camera, HUD

W or ↑ gas, S or ↓ brake then reverse, A and D or ← and → steer, Space handbrake slide, H horn, M sound, Esc pause,
Backspace or held R restart, Enter start. The HUD is the stopwatch, the split, the box meter and the mph. Nothing
else. The chase camera sits high for an 11.5 ft truck and looks 80 ft ahead, so a crest shows the street beyond it.

## What a player learns without reading

Ally sends a truck to apartment communities, takes the bulky things residents leave at the curb, takes them to the
transfer station, and does it fast and safe. The game shows it: a big pile at each stop, a bare curb after, the box
filling and emptying at the station, the Ally mark on the truck, the barriers and the arches. Test: ask a cold tester
what the truck does. Pass when four of five say some version of "picks up furniture people leave at apartments and
takes it to the dump".

## Look and audio

The same house as Breezeway Rush: a stylised San Francisco from real footprints, the Ally palette, Geist Pixel digits,
late-afternoon light. The course is dressed as an event: white and Ally Green water barriers, a fence on top with Ally
lockup banners and green scrim, chevron boards in the HUD's yellow-green, Ally Green truss arches with pixel-face
panels (START, the stop numbers, a chequered FINISH). The truck's roll-up door stays closed with the lockup across it,
and one fullness meter stands for the load.

Audio is in `docs/audio.md`: the music builds with the course and comes in sooner on a run ahead of the best, the
last leg brings in the tension layer, and each stop stings (brighter when ahead).

## Brand

Standing decisions from Nick:

- No pedestrians, no cars, no buses. Cable cars run on their own lines, off the course.
- Never bagged trash. A pile is large bulky items, eight pieces.
- The load is not shown in the truck: the door is closed, and one meter stands for the box.
- Comic call-outs, never blame. The game never scolds.
- Minimal text, Geist Pixel house style. Less is more.
- No invented stats. No recycling percentages; the appliances go to a recycling bay and nothing claims a share.

## Not yet

- Ghost replay and medals (not approved yet; the run state is ready to record).
- A second course, the booth's attract loop and initials, a gamepad or wheel.

## Risks

| Risk | How we test it |
| --- | --- |
| A good run is longer than the 70 to 110 s target | Nick and two cold testers each run it five times on the preview. Under 110 s for the best of them, or a cut from the course section above |
| Barriers everywhere read as a maze, not a route | Cold testers: count wrong turns and "where now" remarks. The chevrons and the beacon should carry it; a subtle arrow at junctions is the fallback |
| The shortcut is not worth the risk | Its stand-in gain is 2 s with contacts. If testers never take it twice, open a wider cut or move the station toward 3rd |
| Performance on ordinary laptops | The course adds about 0.5 M triangles and up to 46 draws per view on the M4 Max (see the PR). Measure a 2022 laptop before launch |

## History

Junk Run was approved on 2026-10-27 as a Crazy Taxi game: a 60 s clock that stops bought back, ranks, a trick
multiplier banked at each stop, Clean and Smooth bonuses, a property manager's star rating, and traffic. Over that
day Nick removed the traffic, then the cars and buses ("car crashes are too bad a look for this company"), then the
near-miss tricks, and asked that the score reward a careful pro. On the evening of 2026-10-27 he replaced the open
city with this closed-course time trial so the rush has a reason and nothing on the course can be hit but barriers.
The points, the multiplier, the clock, the ranks, the stars and the floating arrow were deleted, not hidden. What
carried over: the district and its renderer, the truck and its handling, the bulky piles and the pickup beat, the
transfer station and its finale, the call-outs, the music and the effects.
