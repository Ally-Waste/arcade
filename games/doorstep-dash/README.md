# Doorstep Dash

A raccoon valet crew collects residents' trash at apartment communities around Denver before the truck leaves. Play solo, or as a crew of two with phones as controllers. By Fern Pfleger.

The communities are inspired by Ally Waste properties. Their names and layouts are invented or simplified for the game.

## Run

`npm run dev:doorstep-dash` serves the game alone (solo play). For co-op rooms and the leaderboard, run the arcade's worker: `npm run dev:worker`, then open `/doorstep-dash/`.

## Files

- `index.html`: the whole game. Three.js r128 comes from a CDN, and every script is classic, so Vite copies the page as is.
- `public/avatars.js`, `public/vendor/`: the crew's animal portraits and the QR-code library.
- `public/design/`: the map explorer (`explore.html`, linked from Settings as "Explore the maps"): the route map and every stop in 3D, view-only, one at a time. `map-sandbox.*` and `level-sandbox.*` load the game page and show its scene; off this game's own machine they hide every editing tool.
- `public/play/`: the phone controller. A player scans the screen's QR code (or types its 4-letter room code) to join.
- `server.js`: the game's server, inside the arcade's worker (`worker/index.js`). It has two Durable Objects, bound in `wrangler.jsonc`:
  - **Rooms** (`DOORSTEP_ROOMS`, `/doorstep-dash/room/ABCD`): a WebSocket relay between the screen and up to two phones. They store nothing. Each screen holds a secret key for its room, so someone who sees the code can join as a phone but can't replace the screen.
  - **Leaderboard** (`DOORSTEP_BOARD`, `/doorstep-dash/api/scores`): the top times per stop, mode and way of playing, with names, golden bags and badges. Names pass a blocked-words filter (here and in the game), posts must come from the arcade's own pages, and one address may post 10 scores a minute.
- Previews get no bindings, so co-op and the leaderboard answer 503 there. Solo play works.

## Gallery preview

The card's preview (`public/previews/doorstep-dash.webp`, `.av1.mp4`, `.h264.mp4`) is the first stop's opening, recorded from the production build:

```sh
npm run build && npx vite preview --port 4871 --strictPort &
node tools/capture-preview.mjs doorstep-dash --url http://127.0.0.1:4871/ --start canvas --query "level=1&name=Crew" --warmup 1
```

## Removing a score

Set the secret once (`npx wrangler secret put SCORES_ADMIN_KEY`), then:

```sh
curl -X DELETE -H "x-admin-key: <the key>" "https://arcade.allywaste.com/doorstep-dash/api/scores?name=<name>"
```

This deletes every run with that name in it. With no secret set, nobody can delete.

## Where the game is made

The game is built in its own private repo, alongside its level editors, reference material and iPhone app. Updates come here as a copy of the player files, in a pull request.
