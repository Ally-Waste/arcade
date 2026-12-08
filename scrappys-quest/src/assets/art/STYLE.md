# Scrappy's Quest — Art Contract

A family-friendly, bright action RPG for Ally Waste. Seen from a cozy 3/4 top-down camera (like a farming sim, not isometric). It is **not** dark or spooky: sunny suburbs, dusk parking lots, tidy tunnels with good lighting. Cartoon trash characters are mischievous, never scary.

## Shared look (same as the earlier Ally games)

Read `STYLE-rumble.md` in this folder and match it exactly: chunky rounded shapes, a dark warm outline `#2a1c12` at 4 px (6 px on big props, 3 px on small details) with round joins and caps, flat fills with one darker offset shadow shape and one lighter clipped highlight, little white sparkle stars on special items, no gradients except soft glows, no text or letters anywhere.

Palette: Ally green `#7EB141` (dark `#4f7a24`, light `#a9d46f`), cream `#fbf3e0`, night navy `#1b2340`, hazard yellow `#facc15`, hi-vis lime `#d4ff3a`, safety orange `#f97316`, brown fur `#b5652b`, grey fur `#8a8f99`, sky `#7cc6f0`.

Every SVG: valid XML (`xmllint --noout`), ids prefixed with the file name so they never collide, under 25 KB (gear and icons under 10 KB).

## Heroes: two different squirrels on one skeleton

`art-reference/skeleton.svg` (repo root) is the mannequin. **Both squirrels and every gear piece are drawn against exactly that geometry**, so any gear fits either squirrel. Facing right, `viewBox="0 0 512 512"`, ground point (256, 490). The squirrels will be displayed at about 140 px tall, so shapes must stay bold.

Each rig SVG has these top-level groups in this order, each with `id="<file>-<part>"` and the exact `data-pivot`:

| part | data-pivot | what it is |
| --- | --- | --- |
| tail | 206 425 | the tail, free shape, behind everything |
| armBack | 214 318 | far arm, shoulder tucked behind the torso's top-back corner, paw centre (196 398) r 18 |
| legBack | 216 446 | far leg, foot ellipse centre (214 472) radii 36 × 14 |
| body | 244 446 | pear-shaped torso: narrow rounded shoulders on top (corners near (214 314) and (288 314)), wider hips (x 182–318 at y 420), bottom y 444, plus the base shirt |
| legFront | 272 446 | near leg, foot ellipse centre (278 474) radii 40 × 15, toe right |
| head | 254 305 | skull ellipse centre (262 205) radii 96 × 86, ears, face, snout to x 372 |
| headHurt | 254 305 | the same head with squeezed-shut eyes and an "oof" mouth |
| armFront | 288 316 | near arm: round shoulder on the pivot, short sleeve, fur forearm, paw centre (312 402) r 19 |

**Morphology (important):** arms hang from the shoulders at the top corners of the torso and run down its sides; they never start in the middle of the chest. Each arm is one continuous limb so it reads the same at any rotation: a round shoulder centred on the part's pivot, a short sleeve in the shirt colour that tapers down the arm and ends in a hem, a fur forearm with a slight bend at the elbow (elbow back, paw forward) tapering to the wrist, and a fist with the thumb wrapped over the grip. Everything is outlined all round. Near arm: shoulder (288 321) r 22, elbow (295 360), paw (312 402); far arm: shoulder (214 322) r 20, elbow (208 360), paw (196 398). The far arm sits behind the torso so mostly its forearm and paw show. The skull overlaps the top of the torso so there's no visible neck. Check this in the rendered PNG before finishing.

Paws and feet are bare (gear covers them). The body group includes a simple base shirt so the squirrel never looks undressed.

- `rigs/heroes/valetSquirrel.svg`: the **Valet**. A slim, bright red-brown squirrel (`#c4622d` fur, cream belly), huge fluffy curled tail, tall tufted ears, big friendly eyes, freckles. Base shirt: Ally-green polo with a little white collar.
- `rigs/heroes/techSquirrel.svg`: the **Tech**. A sturdy grey squirrel (`#8a8f99` fur, pale belly), broad cheeks, short rounded ears with a notch in one, thick bottle-brush tail, a confident grin. Base shirt: navy work tee with rolled sleeves. Clearly a different squirrel from the Valet at a glance, but on the same skeleton.
- `rigs/heroes/portraitValet.svg`, `rigs/heroes/portraitTech.svg` (`viewBox 0 0 256 256`, plain art, not a rig): head-and-shoulders portraits in a round frame for the HUD.

## Gear overlays (shown on the squirrel)

Each gear piece is one SVG in `gear/<slot>/<id>.svg` with `viewBox="0 0 512 512"`, drawn over the skeleton, and nothing else in the file. Its top-level groups are named `<id>-<part>` with **the same `data-pivot` as that skeleton part**, and `data-layer="above"` (drawn just above that part) or `data-layer="below"` (just below it). The game rotates each group with its part, and also uses the whole SVG, trimmed, as the inventory icon, so the pieces should look good together too.

- **head** (`<id>-head`, above): sits on the skull top. Leave the face (eye at (305 190), snout) visible.
- **body** (`<id>-body`, above): covers the pear-shaped torso. Vests are open-sided over the shirt; jackets cover it. Sleeves, if any, go on `<id>-armFront`/`<id>-armBack` groups (above), following the arm's taper a few units wider than the shirt sleeve so it never peeks out.
- **feet** (`<id>-legFront` and `<id>-legBack`, above): cover each foot ellipse and the lower leg, soles on y 486–488.
- **hands** (`<id>-armFront` and `<id>-armBack`, above): cover each fist (a little larger than the paw, thumb included on the near arm) plus a cuff that hugs the forearm, following its taper.
- **weapon** (`<id>-armFront`, **below**, so the paw wraps the handle): gripped at (312 402). In the rest pose the tool's working end points down and forward toward about (400 488). Tools may extend outside the 512 box a little.

Each type must look clearly different in shape, not just colour, because players compare them on the character.

| slot | id | name | look |
| --- | --- | --- | --- |
| head | bumpCap | Bump Cap | navy baseball cap with a hard shell, short brim forward |
| head | capHardHat | Cap-Style Hard Hat | classic yellow hard hat with a front peak and a center ridge |
| head | ventedHardHat | Vented Hard Hat | white hard hat with vent slots and an Ally-green leaf sticker |
| head | fullBrimHardHat | Full-Brim Hard Hat | orange hard hat with a brim all the way around |
| head | headlampHelmet | Headlamp Helmet | lime helmet with a chunky headlamp glowing at the front |
| hands | cottonGloves | Cotton Gloves | white knit gloves with grey dots |
| hands | leatherGloves | Leather Work Gloves | tan leather gloves with a big cuff |
| hands | nitrileGloves | Nitrile Gloves | thin blue gloves, snug |
| hands | cutGloves | Cut-Resistant Gloves | grey woven gloves with bright orange palms and knuckle pads |
| body | meshVest | Mesh Safety Vest | thin lime mesh vest, one silver stripe |
| body | class2Vest | Class 2 Vest | orange vest with two silver stripes and a zipper |
| body | surveyorVest | Surveyor Vest | lime vest with lots of pockets and a radio clip |
| body | class3Jacket | Class 3 Jacket | chunky lime jacket with collar, sleeves to the elbow, wide stripes |
| body | rainSlicker | Hi-Vis Rain Slicker | glossy yellow raincoat with hood down and stripes |
| feet | canvasShoes | Canvas Work Shoes | grey canvas shoes, white soles |
| feet | leatherBoots | Leather Work Boots | brown ankle boots with laces |
| feet | steelToeBoots | Steel-Toe Boots | black tall boots with a shiny steel toe cap |
| feet | rainBoots | Rubber Rain Boots | glossy yellow rubber boots |
| feet | compositeBoots | Composite-Toe Boots | sleek olive hiking-style boots, orange laces |
| weapon | trashGrabber | Trash Grabber | long silver grabber with a green trigger and claw |
| weapon | pushBroom | Push Broom | wide push broom, red bristle head |
| weapon | snowShovel | Snow Shovel | big blue scoop shovel |
| weapon | heavyRake | Heavy Rake | wooden landscape rake with a wide metal head |
| weapon | flashlight | Flashlight | chunky yellow flashlight with a little beam glow |
| weapon | radio | Two-Way Radio | black radio with an antenna and a green light |
| weapon | sprayBottle | Spray Bottle | teal spray bottle, trigger nozzle |
| weapon | allyTablet | Ally Home Tablet | rugged green-cased tablet with a glowing map on the screen (no text) |

## World (3/4 top-down)

The world grid is 64 px. Ground tiles are 128 × 128 (`viewBox="0 0 128 128"`), **seamless on all four edges**, calm and low-contrast so characters pop. Props are drawn at world size (their viewBox is their size in world pixels), seen from a slightly raised front view, with the **ground contact at the bottom centre** of the viewBox. Big props block movement over a footprint at their base (listed as tiles wide × tiles deep).

Walls for indoor areas are `viewBox="0 0 64 112"`: a 64 × 64 top face (y 0–64) and a 48 px front face below it (y 64–112), drawn so a row of walls tiles seamlessly left to right.

Decals (no collision) are flat ground details: cracks, leaves, painted lines, puddles. Keep them subtle.

### Town: Ally Headquarters (`tiles/` and `props/town/`)
- tiles: `yardAsphalt`, `yardConcrete`
- props: `dispatchOffice` (384 × 288, footprint 6×2), `supplyCage` (256 × 224, 4×2), `lockerBank` (192 × 192, 3×1), `parkedTruck` (352 × 224, green Ally garbage truck, 5×2), `rollCarts` (128 × 112, a row of green and blue carts, 2×1), `lightPole` (64 × 256, 1×1), `yardFence` (128 × 96 chain-link segment, 2×1), `flowerPlanter` (128 × 96, 2×1)
- `props/town/dispatchBeacon` (192 × 128, decal-like pad with a green beacon light: the fast-travel point)

### Maple Court Apartments (`props/maple/`)
- tiles: `grass`, `grass2` (a variant), `sidewalk`, `asphalt`
- props: `apartmentBlock` (512 × 352, 8×3), `oakTree` (192 × 256, 1×1), `roundTree` (176 × 224, 1×1), `hedge` (128 × 96, 2×1), `bench` (128 × 80, 2×1), `mailboxes` (96 × 128, 1×1), `carRed` and `carBlue` (224 × 128, 3×1), `dumpsterEnclosure` (256 × 192, 4×2), `streetLamp` (64 × 224, 1×1)
- decals: `flowerBed`, `leaves`, `crack`

### Oak Hollow Bulk Lot (`props/bulk/`)
- tiles: `gravel`, `lotAsphalt` (with faded parking lines that still tile)
- props: `couchPile` (192 × 160, 3×1), `mattressStack` (192 × 160, 3×1), `appliancePile` (192 × 176, 3×1), `pallets` (128 × 96, 2×1), `woodFence` (128 × 112, 2×1), `rollOff` (320 × 192, a big roll-off container, 5×2), `cones` (96 × 80, 1×1), `brushPile` (160 × 112, 2×1)
- decals: `oilStain`, `paintLines`

### The Chute Tunnels (`props/tunnels/`), an underground service tunnel, bright and clean-ish
- tiles: `tunnelFloor`, `tunnelFloor2`
- walls: `tunnelWall` (64 × 112)
- props: `chuteBin` (128 × 128, 2×1), `pipeRun` (128 × 96, 2×1), `crateStack` (128 × 128, 2×1), `wallLight` (64 × 112, sits on a wall, no footprint)
- decals: `drain`, `puddle`, `hazardStripe`

### Pinecone Point (`props/pine/`), a wooded hillside community at golden hour
- tiles: `pineGrass`, `trail`
- props: `pineTree` (192 × 288, 1×1), `boulder` (128 × 96, 2×1), `log` (192 × 96, 3×1), `picnicTable` (160 × 112, 2×1), `recycleStation` (192 × 160, 3×1), `cabin` (384 × 320, 6×3)
- decals: `needles`, `pinecones`

### The Compactor Yard (`props/yard/`), the big final yard at night, lit by friendly floodlights
- tiles: `yardDark`, `hazardConcrete`
- props: `baleStack` (192 × 160, 3×1), `compactor` (384 × 288, 6×2), `yardTruck` (352 × 224, 5×2), `barrels` (128 × 112, 2×1), `lightTower` (96 × 320, 1×1), `container` (320 × 176, 5×2)
- decals: `hazardLines`, `scuffs`

## NPCs (`npcs/`, `viewBox 0 0 256 320`, ground at bottom centre, facing the viewer)
Each is drawn whole for the talk panel and split into parts to stand in town, so every shape sits in a top-level `<g id="<name>-<part>" data-pivot="x y">`, in drawing order. Parts the idle pose moves (`staffPose` in `src/ui/animate.ts`): `body` and `chest` (breathe), `head`, `blink` (closed eyelids, `display="none"` so the whole picture keeps its eyes open), `armBack`, `armFront`, `tail`, `earBack`, `earFront`, `paws`, `sparkle1`–`3`. `legs` and `counter` stay still.
- `dispatcher`: Dot the SDM, an owl with a headset and clipboard (gives jobs)
- `regionalManager`: Rory the RM, a fox in a navy quarter-zip with a tablet (gives jobs)
- `districtManager`: Dale the DM, a bear in an Ally-green fleece vest with a travel mug (gives jobs)
- `fleetSafety`: Buck at Fleet & Safety, a beaver in a hard hat and hi-vis vest behind a counter of safety gear (buys and sells gear)
- `hqAttendant`: Hazel at the Kitchen tent, a rabbit in a polo and visor behind a folding table (drinks and radios)

HQ also has `props/town/hqTent` (a pop-up canopy, 5×2 tiles) and the clickable `lockerBank` (the stash).

## Items (`items/`, `viewBox 0 0 96 96`, ground at bottom centre)
Already here: `waterBottle`, `granolaBar`, `pizzaSlice`, `goldenAcorn`, `hardHat`, `headlamp`, `hiVisVest`, `workBoots`, `grabberPlus`. New:
- `coffeeThermos` (restores Hustle), `sportsDrink` (restores both), `dispatchRadio` (a handheld radio: calls a ride back to HQ), `acornPile` (a little pile of golden acorns: money on the ground)

## Skills (`skills/`, `viewBox 0 0 96 96`)
Rounded-square icons with a coloured backing: green backing for Valet skills, orange for Tech skills, a 4 px outline, one bold pictogram, no text.

| id | pictogram |
| --- | --- |
| bagToss | a tied trash bag flying with motion lines |
| cardboardBreakdown | a cardboard box bursting flat |
| strongArm | a flexed squirrel arm holding a tied bag, with throw swooshes |
| rollingTote | a 96-gallon wheeled tote rolling with speed lines |
| fullRoute | tied bags raining onto a landing ring |
| valetCart | a little green valet cart with a happy face |
| tuneUp | the valet cart with a wrench across its corner |
| beepBeep | the valet cart charging, with honk arcs and speed lines |
| fullFleet | two valet carts, one rolling in behind the other, and a plus |
| zeroIncidents | a shield with a big check and a star |
| heavyLift | a squirrel arm lifting a heavy bag with a strain mark |
| sweep | a push broom with a wide arc swoosh |
| breakItDown | a rubber mallet smashing a dresser into planks |
| binToss | a trash bin flying, spinning |
| strapDown | a ratchet strap whipping in a circle |
| toolboxTalk | a megaphone with a shield |
| dollyDash | a loaded hand truck charging with speed lines |
| stayHydrated | a water bottle with a green plus and droplets |
| allStop | a stop sign hand with a ring burst |
| safetyRecord | a gold medal with a hard hat on it |

Valet trees are Pitch In (tree 0: throwing from range) and Cart Crew (tree 1: valet carts that fight beside you); Tech trees are Heavy Lifting and Safety First. Every skill is something a Valet or Bulk Tech really does on the job.

## UI and effects (`ui/`, `fx/`)
- `ui/hudBar` (`viewBox 0 0 1920 180`): the bottom HUD tray in Ally style, a wooden-trimmed cream panel with an Ally-green top edge, with open round wells at the far left (x 40–200) and far right (x 1720–1880) where the Pep and Hustle gauges sit, and a strip of 8 square slots in the middle (skills and drinks). Leave the wells and slots empty (just recessed frames).
- `ui/gaugeFrame` (`viewBox 0 0 200 200`): a round glass jug-style frame with a highlight and a transparent centre circle (radius 72), drawn to sit over a coloured fill.
- `ui/itemSlot` (`viewBox 0 0 96 96`): an empty inventory slot, recessed cream tile.
- `ui/portal` (`viewBox 0 0 192 192`): a friendly swirling green "ride back" portal ring with a tiny truck silhouette inside.
- `ui/icons/*` (`viewBox 0 0 96 96`): the HUD's icon buttons (gear, skills, jobs, map) and the top-right help, sound and music toggles. Cream bevelled tiles with one bold pictogram.
- `props/maple/parkingStall`, `crosswalk`: painted decals for Maple Court's parking lots (the cars only park in lot stalls).
- `fx/bottle`, `fx/compost`, `fx/bale`, `fx/bin`, `fx/leaf`, `fx/ice`, `fx/stink` (`viewBox 0 0 96 96`): skill projectiles and puffs.
