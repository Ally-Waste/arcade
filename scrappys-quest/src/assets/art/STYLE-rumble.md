# Art guide: Scrappy's Curbside Rumble

An original, family-friendly side-scrolling brawler for Ally Waste (valet trash and bulk pickup). Scrappy the squirrel walks right through night-time apartment properties, "cleaning up" mischievous trash characters. Nobody gets hurt: hits are cartoon bonks with stars, and cleaned-up trash pops into recycling sparkles.

The look matches our first game, Scrappy's Clean Sweep. Its style guide is the source of truth for palette, outlines, shading and faces: `/Users/matthewwilliamson/Desktop/Repos/ally-scrappy-game/src/assets/art/STYLE.md`. Its finished art is the reference to match: `/Users/matthewwilliamson/Desktop/Repos/ally-scrappy-game/src/assets/art/` (especially `characters/`, `scenes/`, `icons/`). Reuse its designs: our characters are the same characters, now rigged to move.

## Technical rules (same as game one)

- Root `<svg xmlns="http://www.w3.org/2000/svg" viewBox="...">`, no `width`/`height`.
- No `<text>`, letters or digits, no `<image>`, no external refs, no `<style>`; presentation attributes only.
- Every `id` is prefixed with the file name, e.g. `bagGrunt-shine`.
- Outline `#2a1c12`, round joins and caps. Cel shading: base, one shadow shape lower right, highlights upper left.
- Check every file: `xmllint --noout file.svg`, then `qlmanage -t -s 512 -o <dir> file.svg` and Read the PNG.

## Rigged characters (the important part)

Characters are animated by rotating and moving their **parts**. Each rig is **one SVG file** whose root contains one top-level `<g>` per part, in back-to-front order. The game splits the file into one texture per part and rotates each part around its pivot.

Each part group:

- `id="<file>-<part>"`, e.g. `scrappyValet-armFront`. (Use the camelCase file name prefix.)
- `data-pivot="X Y"` in viewBox units: the joint the part rotates around.
- Contains only that part. No transforms on the top-level group itself (put transforms on children if you need them).

**Coordinate contract**

- Viewbox `0 0 512 512` for heroes and normal enemies, `0 0 768 768` for minibosses and bosses.
- The character stands on the ground at **(256, 490)** (bosses **(384, 740)**): the midpoint between the feet. Do **not** draw a contact shadow; the game draws shadows.
- Heroes face **right**; enemies face **left**.
- Draw the **neutral standing pose**: legs straight down and slightly apart, arms hanging down and a little forward (about 15° off vertical), head upright.
- **Overlap joints.** Each limb extends 12–20 px past its pivot into the body, rounded at the joint end, so it can rotate ±70° without showing a gap. The body covers the joint area so the overlap hides under it (or above it, for the front limbs).
- Keep parts separable: no shape may belong to two parts.

**Hero parts** (all required, in this order):

1. `tail` (pivot: base of the tail at the lower back)
2. `armBack` (pivot: shoulder)
3. `legBack` (pivot: hip)
4. `body` (torso, vest, belly; pivot: center of the hips)
5. `legFront` (pivot: hip)
6. `head` (pivot: base of the neck)
7. `headHurt`: the same head with a wincing "ow!" face (eyes squeezed shut, wobbly mouth). Same pivot, and drawn in the same place, so it overlaps `head` in the raw file. That's expected: the game shows one or the other.
8. `armFront` (pivot: shoulder; includes the hand and anything held)

**Enemy parts** (`body` required; use whatever else the design needs, in this back-to-front order):
`tail`, `armBack`, `legBack`, `body`, `legFront`, `head`, `headHurt`, `face`, `faceHurt`, `lid`, `armFront`, `extra`

- Trash-bag-style enemies usually have their face on the body: draw the face as its own `face` part (pivot: face center) plus a `faceHurt` version in the same place.
- `lid` is for bin lids, box flaps, the dumpster lid and so on (pivot: the hinge).
- `extra` is any extra moving bit (mattress springs, the compactor ram); pivot where it attaches.

## Asset list

Folder layout: `src/assets/art/<group>/<name>.svg`.

### rigs/heroes

- `scrappyValet.svg`: Scrappy as a Valet (match `characters/scrappy-valet.svg` from game one). Ally-green vest with a yellow stripe, tan-yellow gloves with green cuffs, trash grabber held in the **front** hand pointing forward and down.
- `scrappyBulktech.svg`: Scrappy as a Bulk Tech (match `characters/scrappy-bulktech.svg`): yellow hard hat (part of `head`/`headHurt`), orange hi-vis vest, big work gloves. No hand truck; the front hand is a big gloved fist.
- `portraitValet.svg`, `portraitBulktech.svg` (viewBox `0 0 160 160`): HUD head-and-shoulders portraits in a round frame.

### rigs/enemies (viewBox 512)

- `bagGrunt.svg`: the basic grunt. A tied black trash bag with stubby arms and feet (based on `characters/untiedBag.svg`), a mischievous face.
- `litterBug.svg`: a small, fast hopping clump of litter (based on `characters/looseTrash.svg`). About 55% of the height of the others.
- `boxBrute.svg`: a stack of three cardboard boxes with flap-arms (based on `characters/boxTower.svg`). Big and slow.
- `leakyBag.svg`: a green organic bag (based on `characters/leakyBag.svg`). Throws splats.
- `wishcycler.svg`: a blue recycling bin with a bag hat (based on `characters/wishcycler.svg`). `lid` part. Rolls and charges.
- `trashPanda.svg`: a NEW character, a cute, sneaky raccoon bandit in a little striped shirt with a burglar mask (his natural markings). Steals pickups and runs. Friendly-mischievous, not scary.

### rigs/bosses (viewBox 768)

- `couchPotato.svg`: miniboss (based on `characters/couchPotato.svg`). Stubby wooden legs as `legBack`/`legFront`, cushion `lid`.
- `mattressMonster.svg`: miniboss (based on `characters/mattressMonster.svg`). Springs as `extra`.
- `overflow.svg`: stage 1 boss, a big green dumpster (based on `characters/overflow.svg`). `lid` part, stubby arms, wheels as legs.
- `fridgeasaurus.svg`: stage 2 boss (based on `characters/fridgeasaurus.svg`). The door as `lid` (hinge on the left/back), tail as `tail`.
- `compactorKing.svg`: stage 3 boss (based on `characters/compactorKing.svg`). The ram as `extra`, crown on `head`.

### props (static, viewBox as noted, ground point at bottom center)

- `trashCan.svg` (0 0 160 200): a metal curbside can with a lid. Breakable: it holds pickups.
- `trashCanDented.svg` (0 0 160 200): the same can, dented and tipped open after being hit.
- `cone.svg` (0 0 120 160): an orange safety cone.
- `puddle.svg` (0 0 240 80): a slippery wet puddle seen from a 3/4 angle (a floor decal).
- `wetFloorSign.svg` (0 0 120 180): a yellow wet-floor sign (no letters).
- `valetCart.svg` (0 0 260 200): an Ally-green valet cart, for decoration.

### projectiles and fx (viewBox 0 0 96 96)

- `splat.svg`: a thrown organic goo blob (green-brown, cartoony, not gross).
- `can.svg`: a spinning soda can.
- `crown.svg`: the Compactor King's thrown crown.
- `bag.svg`: a small tied bag (thrown by the Overflow).
- `star.svg`: a bonk star (yellow, chunky).
- `sparkle.svg`: a recycling sparkle burst (green and white).

### pickups (viewBox 0 0 96 96, ground point bottom center)

- `waterBottle.svg` (small heal), `granolaBar.svg` (medium heal), `pizzaSlice.svg` (big heal; it's fine, it's a treat), `hardHat.svg` (armor), `goldenAcorn.svg` (score), `grabberPlus.svg` (a golden trash grabber: temporary power-up), `headlamp.svg` (brighter, hits harder), `hiVisVest.svg` (protection), `workBoots.svg` (faster, sure-footed).

### stages (full-bleed, one far layer and four floor segments per stage)

Each stage scrolls left to right. It has:

- `stageN-far.svg` (viewBox `0 0 2880 1080`): the distant layer (sky, moon, skyline, treetops). It scrolls slowly behind everything. Keep the bottom 45% plain-ish, because the near layer covers it.
- `stageN-1.svg` … `stageN-4.svg` (viewBox `0 0 1920 1080` each): the near layer, laid edge to edge into a 7680-px-wide stage. It has **transparent sky above the buildings/fences**, so the far layer shows through. Building facades, doors, windows, fences, dumpsters in the background, and the **walkable floor from y 620 to y 1080** (the play lane is y 650–1040). **Seams must match:** at x = 0 and x = 1920 every segment has the same horizon, floor and wall-base heights and colors, so segments tile cleanly. Keep the floor readable and fairly calm so characters pop; put detail on the walls.
  - **Stage 1 "Maple Court Apartments"** (night): exterior apartment walkways with doors, lit windows and bags set out by doors (segments 1–2), a courtyard with a pool fence and palm trees (3), and the dumpster enclosure with floodlights (4, the boss arena).
  - **Stage 2 "Oak Hollow Bulk Day"** (dusk, purple-orange sky): a parking lot with painted lines and parked cars (1–2), the bulk area with old furniture piles behind a fence (3), and the loading dock (4).
  - **Stage 3 "The Compactor Yard"** (late night, starry): an Ally truck yard with green garbage trucks (no text) (1–2), recycling bale stacks (3), and the big compactor arena with hazard stripes and spotlights (4).

### ui (viewBox as noted)

- `logo.svg` (0 0 1400 420): the game's title art. A chunky, original logo *shape* (badge or banner with a cartoon trash can and Scrappy's tail) with an empty center where the game draws the title text. No letters.
- `goArrow.svg` (0 0 220 140): a flashing "go right" arrow, chunky and yellow.
- `heartFull.svg`, `heartEmpty.svg` (0 0 64 64): lives.
