// Doorstep Dash's server, inside the arcade's worker (worker/index.js sends it /doorstep-dash/room/... and
// /doorstep-dash/api/scores). Two Durable Objects, bound in wrangler.jsonc:
//  - Room  (DOORSTEP_ROOMS, /doorstep-dash/room/ABCD): a WebSocket relay between the booth screen (the host) and the
//    phones in that room. It stores nothing.
//  - Board (DOORSTEP_BOARD, /doorstep-dash/api/scores): the game's leaderboard (names, times, golden bags, badges),
//    kept in the Durable Object's own SQLite storage.
// Previews get no bindings, so there both answer 503: solo play works, co-op and the leaderboard don't.
// Plain classes, not extending Cloudflare's DurableObject base, so the arcade's Node tests can load this file.

// Served at the site's root, or under /doorstep-dash/ in the Ally arcade: rooms and scores answer at both.
const ROOM = /^\/doorstep-dash\/room\/([A-HJ-NP-Z]{4})$/, SCORES = "/doorstep-dash/api/scores";
export const DOORSTEP_PREFIX = "/doorstep-dash/";

// Only the game's own pages may use a room or post a score: a browser on another website sends its own address as
// Origin, so it's turned away. (Tools that send no Origin get through, so the score post limit below still matters.)
const sameSite = request => {
  const o = request.headers.get("Origin");
  if (!o) return true;
  try { return new URL(o).host === new URL(request.url).host; } catch { return false; }
};

// Answers a room or score request, or returns null for anything else (the game's files, served by the arcade).
export async function doorstepDash(request, env) {
  const path = new URL(request.url).pathname, m = path.match(ROOM);
  if (!m && path !== SCORES) return null;
  if ((m || request.method !== "GET") && !sameSite(request)) return new Response("Not from this site", { status: 403 });
  if (!env.DOORSTEP_ROOMS || !env.DOORSTEP_BOARD) return new Response("Not on this preview", { status: 503 });
  if (m) {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    return env.DOORSTEP_ROOMS.getByName(m[1]).fetch(request);
  }
  return env.DOORSTEP_BOARD.getByName("main").fetch(request);
}

// Leaderboard: one row per finished shift (at least one golden bag) is kept; each board shows every name (or pair of
// names) once, with its best time, fastest first. One board per stop, per way of playing (Free Play or Story) and per
// mode (solo or co-op): Fern, 11 Nov 2026. Pages from before Free Play send no play and count as Story.
// GET /api/scores?level=0&mode=coop&play=free → {top}. POST {level, mode, play, names, time, gold, marks} → {top, rank}.
// marks is which badges were earned ([grit, integrity, noJerks]); older pages send only a badges count.
const MODES = ["solo", "coop"], PLAYS = ["free", "story"], TOP = 5;
const cleanName = raw => String(raw || "").replace(/[^\p{L}\p{N} '\-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 12);
// Names the leaderboard refuses. The same lists and badName are in public/index.html (cleanName), which turns such a
// name into "Raccoon 1" before it's ever shown; here they stop a score posted around the game. BLOCK_ANY: refused
// anywhere inside a word; BLOCK_WORD: only as a whole word, since they hide inside ordinary names (Cass, Hancock).
// Number swaps count (sh1t), and so do letters typed apart (f u c k).
const BLOCK_ANY = ["fuck", "fuk", "fck", "shit", "bitch", "cunt", "nigg", "fagg", "whore", "slut", "bastard", "penis", "vagina",
  "dildo", "porn", "hitler", "pussy", "twat", "wank", "jizz", "retard", "asshole", "dumbass", "boner", "horny"];
const BLOCK_WORD = ["ass", "arse", "dick", "cock", "cum", "sex", "sexy", "tit", "tits", "boob", "boobs", "rape", "nazi", "kkk", "fag", "hoe"];
function badName(n) {
  const words = String(n).toLowerCase().replace(/[013457]/g, c => "oieast"["013457".indexOf(c)]).split(/[^\p{L}]+/u).filter(Boolean);
  const runs = words.join(" ").replace(/\b(\p{L}) (?=\p{L}\b)/gu, "$1").split(" ");
  return [...words, ...runs].some(w => BLOCK_WORD.includes(w) || BLOCK_ANY.some(b => w.includes(b)));
}
const POSTS_PER_MINUTE = 10;   // scores one address may post in a minute (a real shift takes minutes)
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export class Board {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS scores (id INTEGER PRIMARY KEY AUTOINCREMENT, level INTEGER, mode TEXT,
      names TEXT, time REAL, badges INTEGER, at INTEGER)`);
    // Added later: golden bags and which badges (a bit each). Rows saved before then leave them empty.
    for (const col of ["gold INTEGER", "marks INTEGER", "play TEXT"]) try { this.sql.exec(`ALTER TABLE scores ADD COLUMN ${col}`); } catch {}
  }

  // (each name once: its fastest run, with that run's golden bags and badges)
  top(level, mode, play) {
    return this.sql.exec("SELECT names, MIN(time) AS time, badges, gold, marks FROM scores WHERE level = ? AND mode = ? AND play = ? GROUP BY lower(names) ORDER BY time, badges DESC LIMIT ?", level, mode, play, TOP)
      .toArray().map(r => ({ names: JSON.parse(r.names), time: r.time, badges: r.badges, gold: r.gold,
        marks: r.marks == null ? null : [0, 1, 2].map(k => !!(r.marks >> k & 1)) }));
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === "GET") {
      const level = Number(url.searchParams.get("level")), mode = url.searchParams.get("mode"), play = url.searchParams.get("play") || "story";
      if (!Number.isInteger(level) || level < 0 || level > 19 || !MODES.includes(mode) || !PLAYS.includes(play)) return json({ error: "bad query" }, 400);
      return json({ top: this.top(level, mode, play) });
    }
    // Removing a score: DELETE /api/scores?name=Someone with the header x-admin-key set to the SCORES_ADMIN_KEY secret
    // (`npx wrangler secret put SCORES_ADMIN_KEY`) deletes every run with that name in it, on every board. With no
    // secret set, nobody can delete.
    if (request.method === "DELETE") {
      const key = this.env.SCORES_ADMIN_KEY, name = cleanName(url.searchParams.get("name")).toLowerCase();
      if (!key || request.headers.get("x-admin-key") !== key) return json({ error: "not allowed" }, 403);
      if (!name) return json({ error: "no name" }, 400);
      const gone = this.sql.exec("DELETE FROM scores WHERE lower(names) LIKE ?", `%${JSON.stringify(name)}%`).rowsWritten;
      return json({ deleted: gone });
    }
    if (request.method !== "POST") return json({ error: "method" }, 405);
    // At most POSTS_PER_MINUTE scores a minute from one address (kept in memory only; nothing about it is stored).
    const ip = request.headers.get("CF-Connecting-IP") || "local", now = Date.now();
    this.posts ??= new Map();
    const recent = (this.posts.get(ip) || []).filter(t => now - t < 60000);
    if (recent.length >= POSTS_PER_MINUTE) return json({ error: "slow down" }, 429);
    this.posts.set(ip, [...recent, now]);
    if (this.posts.size > 5000) this.posts.clear();
    let s; try { s = await request.json(); } catch { return json({ error: "bad json" }, 400); }
    const level = s.level, mode = s.mode, play = s.play ?? "story", time = Math.round(Number(s.time)*10)/10;
    const marks = Array.isArray(s.marks) && s.marks.length === 3 ? s.marks.reduce((m, on, k) => m | (on ? 1 << k : 0), 0) : null;
    const badges = marks == null ? s.badges : s.marks.filter(Boolean).length, gold = s.gold ?? null;
    const names = (Array.isArray(s.names) ? s.names : []).slice(0, mode === "solo" ? 1 : 2).map(cleanName).filter(Boolean);
    if (!Number.isInteger(level) || level < 0 || level > 19 || !MODES.includes(mode) || !PLAYS.includes(play) || !(time >= 10 && time <= 900)
      || !Number.isInteger(badges) || badges < 0 || badges > 3 || (gold !== null && ![1, 2, 3].includes(gold))
      || names.length !== (mode === "solo" ? 1 : 2) || names.some(badName)) return json({ error: "bad score" }, 400);
    this.sql.exec("INSERT INTO scores (level, mode, play, names, time, badges, gold, marks, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      level, mode, play, JSON.stringify(names), time, badges, gold, marks, Date.now());
    // the place of this name's best time among everyone else's best
    const who = JSON.stringify(names).toLowerCase();
    const best = this.sql.exec("SELECT MIN(time) AS t FROM scores WHERE level = ? AND mode = ? AND play = ? AND lower(names) = ?", level, mode, play, who).one().t;
    const rank = this.sql.exec("SELECT COUNT(*) AS n FROM (SELECT MIN(time) AS t FROM scores WHERE level = ? AND mode = ? AND play = ? AND lower(names) != ? GROUP BY lower(names)) WHERE t < ?",
      level, mode, play, who, best).one().n + 1;
    return json({ top: this.top(level, mode, play), rank });
  }
}

// Room: one per 4-letter code. The booth screen joins with ?role=host, phones without; each phone gets slot 0 or 1,
// and the relay stamps every phone message with its slot before passing it to the host (and host messages to phones).
export class Room {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const role = url.searchParams.get("role") === "host" ? "host" : "pad";
    const [client, server] = Object.values(new WebSocketPair());

    if (role === "host") {
      // The screen sends a secret key it made when it opened the room. While a screen is connected, only the same key
      // may take its place (that screen reconnecting), so someone who sees the code can't push the booth screen out.
      const key = String(url.searchParams.get("key") || "").slice(0, 64), hosts = this.ctx.getWebSockets("host");
      if (!key || hosts.some(h => h.deserializeAttachment().key !== key)) return new Response("Room in use", { status: 409 });
      for (const old of hosts) old.close(4000, "Replaced by a new screen");
      this.ctx.acceptWebSocket(server, ["host"]);
      server.serializeAttachment({ role, key });
      this.toPads({ t: "host", on: true });
    } else {
      // Two players per room. A phone that reconnects asks for its old slot back.
      const taken = this.ctx.getWebSockets("pad").map(ws => ws.deserializeAttachment().slot);
      const want = Number(url.searchParams.get("slot"));
      const slot = [0, 1].includes(want) && !taken.includes(want) ? want : [0, 1].find(s => !taken.includes(s));
      if (slot === undefined) return new Response("Room is full", { status: 409 });
      this.ctx.acceptWebSocket(server, ["pad"]);
      server.serializeAttachment({ role, slot });
      server.send(JSON.stringify({ t: "welcome", slot, host: this.ctx.getWebSockets("host").length > 0 }));
      this.toHost({ t: "join", slot });
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, data) {
    if (typeof data !== "string" || data.length > 2048) return;
    let msg; try { msg = JSON.parse(data); } catch { return; }
    const me = ws.deserializeAttachment();
    if (me.role === "pad") { msg.slot = me.slot; this.toHost(msg); return; }
    for (const pad of this.ctx.getWebSockets("pad"))
      if (msg.slot === undefined || pad.deserializeAttachment().slot === msg.slot) pad.send(data);
  }

  webSocketClose(ws) {
    const me = ws.deserializeAttachment();
    if (me.role === "pad") this.toHost({ t: "leave", slot: me.slot });
    else this.toPads({ t: "host", on: false });
    try { ws.close(); } catch {}   // answer the close so the other side isn't left waiting in "closing"
  }

  toHost(msg) { const s = JSON.stringify(msg); for (const h of this.ctx.getWebSockets("host")) h.send(s); }
  toPads(msg) { const s = JSON.stringify(msg); for (const p of this.ctx.getWebSockets("pad")) p.send(s); }
}