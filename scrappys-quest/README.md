# Scrappy's Quest

An original, family-friendly Ally Waste action RPG for the browser. Pick a squirrel (the Valet or the Tech), run routes out of Ally Headquarters, clean up mischievous trash, level up, build out a skill tree and gear up in safety equipment that shows on your character. See [PLAN.md](PLAN.md).

It's one of the arcade's games, at `/scrappys-quest/`. From the arcade's root:

```bash
npm run dev               # the arcade; the game is at /scrappys-quest/
npm test                  # the arcade's tests, then this game's (Vitest)
npm run quest:check       # bake the art sheets, then typecheck the game
npm run quest:balance     # a bot plays the whole district with each class
npm run quest:atlas       # bake the art sheets by hand (dev and build do it for you)
```

The art is SVG under `src/assets/art`. `scripts/atlas.ts` bakes it into packed sheets in the arcade's `public/scrappys-quest/atlas/` and writes `src/generated/atlas.ts` (both ignored by git); the arcade's Vite config runs it before serving or building, and again when an SVG changes.

## Saves

The game used to live at quest.allywaste.com, and browsers keep saves per site. That site now forwards players here with their saves in the URL fragment (`#import=…`, never sent to a server); `src/handoff.ts` adds them on arrival, skipping any character already here.

The game is live, so every change must keep existing saves loading. Saves live in each player's browser; `src/save.ts` migrates old ones on load, and `tests/fixtures/` holds a save from each released format that the tests load and play. When the save format changes, add a new fixture and never edit an old one.

## Controls

| | |
| --- | --- |
| Left click | Walk, attack what's under the cursor, talk, pick up, take an exit (hold to keep going) |
| Shift + left click | Swing in place |
| Right click | Use the selected skill at the cursor (hold to repeat) |
| Q W E R | Use that skill |
| Right-click a skill (skill tree or hotbar) | Put it on right click; it stays until you right-click another |
| 1 2 3 4 | Water, coffee, sports drink, radio home |
| I or C | Gear, inventory and stats |
| T or S | Skill trees |
| J | Jobs from the townspeople |
| Tab | Zone map |
| H | How to play: controls and what things mean |
| Esc | Close panels, or open the menu (Exit to the title screen) |
| M / N | Music / sound on or off |
