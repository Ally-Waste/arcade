# Scrappy's Quest — Plan

An original, family-friendly Ally Waste action RPG in the classic click-to-move loot-and-level style. Pick a squirrel (the Valet or the Tech), run routes out of Ally Headquarters, clean up mischievous trash, level up, spend skill points, and kit yourself out in safety gear that shows on your character. Zones are randomized every run and loot is rolled, so it replays well. The tone is bright and friendly: sunny suburbs, dusk lots, tidy tunnels.

Third Ally game, after [Scrappy's Clean Sweep](../ally-scrappy-game) (card game) and [Scrappy's Curbside Rumble](../ally-curbside-rumble) (brawler). It reuses Rumble's trash cast, rig animation, synth and UI kit.

## Status

**Playable start to finish.** Two classes with full skill trees, six zones generated fresh every run, bosses and jobs for each, 27 pieces of drawn gear that show on the squirrel, rolled loot with Legendary items, HQ's shops, lockers and fast travel, saves, music and sound. 22 engine tests and a balance bot that plays the whole district.

## Core loop

- **Move and fight with the mouse.** Left click walks, or attacks what's under the cursor (hold to keep going). Right click uses the selected skill at the cursor. Q W E R are skill hotkeys. The belt has a fixed slot for each consumable: 1 water, 2 coffee, 3 sports drink, 4 the dispatch radio. I opens gear, T the skill tree, Tab the map.
- **Pep and Hustle.** Pep is life. Hustle powers skills. Both regenerate slowly; drinks refill them (water bottle for Pep, coffee thermos for Hustle, sports drink for both).
- **Level up.** XP from cleaning up trash. Each level gives 1 skill point and 3 stat points (Muscle, Grit, Smarts).
- **Loot.** Trash drops acorns (money), drinks, dispatch radios and gear. Gear comes in Basic, Upgraded (1–2 bonuses), Heavy Duty (3–5 bonuses) and Legendary (hand-made named items).
- **Town.** Ally Headquarters. Click a townsperson to talk: each has a greeting, gossip that changes as you clear the district, and jobs. A **!** over a head means a job on offer, a **?** means a thank-you waiting. A job goes in your jobs log (J) only once you accept it, though cleaning up its boss finishes it either way.
  - **Dot, SDM** (an owl; an RM to a Valet, whose manager is the DM): the first jobs, at Maple Court and Oak Hollow.
  - **Rory, RM** (a fox): the Chute Tunnels and Pinecone Point jobs.
  - **Dale, DM** (a bear; an RM to a Tech, whose manager is the SDM): the Compactor Yard job, and the Route Audit side job (light every dispatch beacon).
  - **Buck, Fleet & Safety** (a beaver): buys and sells gear; new stock every trip back.
  - **Hazel, Kitchen** (a rabbit): water, coffee, sports drinks and radios.
  - The crew lockers (stash) and the dispatch beacon (fast travel). A dispatch radio calls a ride back to HQ and back out again. J opens the jobs log.
- **Death** sends you back to HQ with full Pep, minus 10% of your acorns.

## Classes

| | Valet | Tech |
| --- | --- | --- |
| Squirrel | Slim red squirrel, Ally-green polo | Sturdy grey squirrel, navy work tee |
| Style | Caster: ranged skills, a summoned valet cart | Bruiser: heavy melee, shouts, stomps |
| Stats | Muscle 10, Grit 12, Smarts 20 | Muscle 20, Grit 16, Smarts 8 |
| Trees | Pitch In, throwing from range (Bag Toss, Cardboard Breakdown, Strong Arm, Rolling Tote, Full Route), Cart Crew, valet carts that fight beside you (Valet Cart, Tune-Up, Beep Beep!, Full Fleet, Zero Incidents) | Heavy Lifting (Heavy Lift, Sweep, Break It Down, Bin Toss, Strap Down), Safety First (Toolbox Talk, Dolly Dash, Stay Hydrated, All Stop!, Safety Record) |

Each tree has five skills unlocked at levels 1, 3, 6, 9 and 12 (all open by the end of the district), ranked 1–10. A skill needs a point in the one above it.

## Equipment (shown on the squirrel)

Slots: head, body, hands, feet, tool. Every base type has its own art and base stats:

- **Head:** Bump Cap, Cap-Style Hard Hat, Vented Hard Hat, Full-Brim Hard Hat, Headlamp Helmet
- **Body:** Mesh Safety Vest, Class 2 Vest, Surveyor Vest, Class 3 Jacket, Hi-Vis Rain Slicker
- **Hands:** Cotton, Leather Work, Nitrile, Cut-Resistant Gloves
- **Feet:** Canvas Work Shoes, Leather Work Boots, Steel-Toe Boots, Rubber Rain Boots, Composite-Toe Boots
- **Tools:** Trash Grabber, Push Broom, Snow Shovel, Heavy Rake (melee); Flashlight, Two-Way Radio, Spray Bottle, Ally Home Tablet (caster)

## World: the Acorn District

| Zone | Levels | Layout | Boss |
| --- | --- | --- | --- |
| Ally Headquarters | town | handmade | |
| Maple Court Apartments | 1–2 | outdoor, with parking lots | The Overflow |
| Oak Hollow Bulk Lot | 4–5 | outdoor | Couch Potato |
| The Chute Tunnels (2 levels) | 6–9 | rooms and halls | Mattress Monster |
| Pinecone Point | 10–11 | outdoor | Fridge-a-saurus |
| The Compactor Yard | 12–13 | outdoor | Compactor King |

Zones are generated from a seed each run. Packs of trash roam them, with occasional champion packs (named modifiers like Extra Messy or Speedy) and a boss at the far end. Beating the Compactor King unlocks **Overtime**: the same district at higher levels with better loot.

## Tech

- `src/engine/`: a pure TypeScript fixed-60 Hz simulation (zones, pathfinding, combat, skills, AI, loot, characters), with no Phaser imports, so it's unit-tested and a bot can play it headlessly.
- `src/content/`: classes, skills, items and affixes, monsters, zones and quests as data.
- Rendering: Phaser 4 at 1920×1080. 3/4 top-down, 64 px collision grid, 128 px ground tiles, y-sorted props and characters. Characters are the rigged SVGs (Rumble's trash cast plus two new squirrels), with gear overlays attached to body parts.
- Art: `scripts/atlas.ts` bakes every SVG into packed PNG sheets (rigs split into parts, gear icons cropped to the piece) in groups: core art, each zone's props, the regular monsters, and each boss. Boot loads core; each zone loads its groups on the way in and lets go of ones no longer needed. Vite runs the bake on start and when an SVG changes; the sheets are generated, not committed.
- Saves: characters in localStorage. Each keeps its run's map seed plus, per zone visited, which spawns still stand, which cells were seen and whether the boss is down (packed bits, about 10 KB with every zone visited), so the next session brings the same maps back. Overtime starts a new run with new maps. Drops left on the ground aren't kept.
- Art contract: `src/assets/art/STYLE.md` and `art-reference/skeleton.svg`.

## Balance

The numbers follow Diablo 2 on Normal as closely as the game allows:

- **Leveling** uses Diablo 2's experience table (500 XP for level 2, 57,715 total for level 10) and its level-gap rule (full XP within 5 levels, then 81%, 62%, 43%, 24% and 5% for trash further below you).
- **Monsters** use Diablo 2-sized base stats and per-level growth, fitted to the Fallen line (level 1, 5, 7 and 10 have 1–4, 4–9, 4–12 and 8–19 hit points and give 18, 42, 53 and 72 XP). Trash comes in Diablo 2-sized packs, champions are 2 levels above the area, and zone levels follow Act 1's areas from the Blood Moor (1) to the Catacombs (12–13).
- **Loot** follows Act 1's treasure classes roughly, trimmed by a quarter: most trash drops nothing, about 1 kill in 13 drops gear, and of that about 1 in 5 is Upgraded, 1 in 50 Heavy Duty and 1 in 125 Legendary. Champions usually leave drinks; bosses drop a pile.
- **Zones** are about twice the area with about 1,300 monsters in all, near Act 1's count.
- **Regen** is the one place it stays off Diablo 2, which has no natural life regen and refills mana in two minutes. Here Pep refills 0.15% a second (about 11 minutes from empty) and Hustle in 90 seconds, and regen on gear stays small next to that; at Diablo 2's rates the bot (which never backs off) died over and over.
- **Hitting** a monster wakes its whole pack, so trash can't be picked off one at a time from range.

`npm run quest:balance -- [runs]` has a bot play the whole district with each class: it spends points on a simple build, clears most of each zone (`CLEAR=0.7`), drinks when low, skips drops it has no room for, wears better gear, rides back to restock and takes each exit once the boss is down. `CLASS=valet`, `SEED=…`, `LIMIT=<minutes>` and `DEBUG=1` narrow and explain a run.

October 2026, 4 runs each, against Diablo 2 Act 1 Normal (Diablo 2 figures are rough):

| | Valet | Tech | Diablo 2 |
| --- | --- | --- | --- |
| Kills to level 4 / 8 / 12 | 127 / 541 / 895 | 131 / 556 / 911 | ~100 / ~415 / ~800 |
| Level at the last boss | 13 | 13 | ~14–16 at Andariel |
| Hits per trash kill | 2.0 | 2.2 | 1–3 |
| Pep drinks per minute | 3.8 | 3.2 | ~1–2 |
| Gear per 100 kills | 13.6 | 12.6 | ~10, plus champions and bosses |
| Upgraded / Heavy Duty / Legendary per game | 37 / 8 / 2.3 | 32 / 7 / 1.8 | a few dozen magic, a handful of rares, 1–3 uniques |
| Deaths per game | 1.3 | 1.3 | few |
| Bot time | 40 min | 63 min | Act 1 takes most players 1.5–3 hours |

Deaths and bot time were measured again after the latest regen cut; the other rows predate it. The bot finishes about two levels behind a typical Diablo 2 player because it skips 30% of the trash, and it drinks more than a player would because it never steps back out of a crowd.

The bot found several real bugs on the way, now covered by tests: a boss that summoned ranged trash forever, loot landing inside walls, a champion's extra friend spawning inside the zone's edge, a prop walling the tunnels' exit and boss off on a few seeds, and the hero walking in place forever at targets it couldn't reach (including when the mouse is held on the target).

## Next

- Hand-play both classes and retune from feel.
- Tune Overtime against Diablo 2's Nightmare (not measured yet).
- An act 2 (a new district) and more Legendaries.
- Sets of matching gear, and a few gem-like upgrades for tools.
- Touch controls.
- Brand sign-off from whoever owns the Ally Waste brand.

