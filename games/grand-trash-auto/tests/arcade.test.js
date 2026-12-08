// How the game sits in the arcade: its leaderboard rules and its part of the worker.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkScore } from "@arcade/leaderboard/rules";
import config, { VS_SECONDS, VS_TEAMS } from "../leaderboard.config.js";
import { grandTrashAuto } from "../server.js";
import { VS_LENGTHS } from "../src/game/sim.js";
import { TEAMS } from "../src/shared/teams.js";

const friendly = (score, details) => checkScore(config, "friendly", { name: "ABC", score, details });
const vs = (score, details) => checkScore(config, "vs", { name: "ABC", score, details });

test("the VS board knows the game's shift lengths and both teams' colours", () => {
  assert.deepEqual(VS_SECONDS, VS_LENGTHS);
  assert.deepEqual(VS_TEAMS, TEAMS.slice(0, 2).map((t) => t.name.toLowerCase()));
});

test("a Friendly score keeps its yards, happiness and bumps, and nothing else", () => {
  assert.deepEqual(friendly(4210, { yards: 64, happy: 82, bumps: 3 }).entry, { name: "ABC", score: 4210, details: { yards: 64, happy: 82, bumps: 3 } });
  assert.ok(friendly(4210, { yards: 64, happy: 82 }).error, "bumps missing");
  assert.ok(friendly(4210, { yards: 64, happy: 82, bumps: 3, crew: 4 }).error, "an extra key");
  assert.ok(friendly(4210, { yards: 64, happy: 101, bumps: 3 }).error, "happiness over 100");
  assert.ok(friendly(4210, { yards: 6.5, happy: 82, bumps: 3 }).error, "fractional yards");
  assert.ok(friendly(-1, { yards: 0, happy: 0, bumps: 0 }).error, "negative score");
  assert.ok(friendly(100001, { yards: 0, happy: 0, bumps: 0 }).error, "score past the cap");
  assert.ok(friendly(12.5, { yards: 0, happy: 0, bumps: 0 }).error, "fractional score");
});

test("a VS score keeps its team's colour, whether it won and the shift's length", () => {
  assert.deepEqual(vs(3100, { team: "pink", won: true, secs: 120 }).entry.details, { team: "pink", won: true, secs: 120 });
  assert.ok(vs(3100, { team: "cyan", won: true, secs: 120 }).error, "a team VS doesn't have");
  assert.ok(vs(3100, { team: "pink", won: "yes", secs: 120 }).error, "won must be a boolean");
  assert.ok(vs(3100, { team: "pink", won: true, secs: 100 }).error, "not a VS length");
  assert.ok(vs(3100, { team: "pink", won: true }).error, "secs missing");
});

const env = (rooms) => ({
  GTA_ROOMS: rooms,
  ASSETS: { fetch: async (r) => new Response(`asset ${new URL(r.url).pathname}`, { headers: { "content-type": "text/html" } }) },
});
const at = (path, init) => new Request(`https://arcade.test${path}`, init);

test("rooms: a code from the game's own pages, 403 from another site, 503 on a preview with no rooms", async () => {
  const rooms = { getByName: () => ({ fetch: async () => new Response("room") }) };
  const made = await grandTrashAuto(at("/grand-trash-auto/api/rooms", { method: "POST", headers: { Origin: "https://arcade.test" } }), env(rooms));
  assert.match((await made.json()).code, /^[A-HJ-NP-Z]{4}$/);
  const foreign = await grandTrashAuto(at("/grand-trash-auto/api/rooms", { method: "POST", headers: { Origin: "https://elsewhere.test" } }), env(rooms));
  assert.equal(foreign.status, 403);
  assert.equal((await grandTrashAuto(at("/grand-trash-auto/api/rooms", { method: "POST" }), env(undefined))).status, 503);
  assert.equal((await grandTrashAuto(at("/grand-trash-auto/api/rooms/ABCD/ws"), env(rooms))).status, 426);
});

test("presenter mode is the big screen's page; the game's other files are left to the arcade", async () => {
  assert.equal(await (await grandTrashAuto(at("/grand-trash-auto/pres?x=1"), env())).text(), "asset /grand-trash-auto/");
  assert.equal(await grandTrashAuto(at("/grand-trash-auto/assets/models/CarConcept.glb"), env()), null);
  assert.equal(await grandTrashAuto(at("/grand-trash-auto/"), env()), null);
});

test("songs answer a Range request with just those bytes", async () => {
  const song = { ASSETS: { fetch: async () => new Response(new Uint8Array(100), { headers: { "content-type": "audio/mp4" } }) } };
  const part = await grandTrashAuto(at("/grand-trash-auto/music/song1.m4a", { headers: { Range: "bytes=10-19" } }), song);
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), "bytes 10-19/100");
  assert.equal((await part.arrayBuffer()).byteLength, 10);
});

test("no song is listed under a name of its own: song1… in tracks.json, no artists", () => {
  const tracks = JSON.parse(readFileSync(new URL("../public/music/tracks.json", import.meta.url), "utf8"));
  tracks.forEach((t, i) => {
    assert.equal(t.file, `song${i + 1}.m4a`);
    assert.equal(t.title, `Song ${i + 1}`);
    assert.equal(t.artist, undefined);
  });
});
