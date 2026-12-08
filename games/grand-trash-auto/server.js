// Grand Trash Auto's server, inside the arcade's worker (worker/index.js sends it everything under /grand-trash-auto/
// and serves the game's files itself when this returns null):
//  - POST /grand-trash-auto/api/rooms: a new four-letter room code.
//  - /grand-trash-auto/api/rooms/ABCD/ws: the room's WebSocket, one Room Durable Object per big screen (GTA_ROOMS,
//    bound in wrangler.jsonc). It relays between the screen, which runs the game, and the crew's phones, and keeps
//    who holds which seat. It stores only the room's mode (Friendly or VS).
//  - /grand-trash-auto/pres: presenter mode, the big screen's own page at its own address.
//  - /grand-trash-auto/music/*: the jukebox's songs, answering Range so a song can start at its highlight.
// Scores go to the arcade's shared leaderboard (leaderboard.config.js), not through here. Previews get no bindings,
// so rooms answer 503 there and the big screen plays with the CPU in every seat.
// A plain class, not extending Cloudflare's DurableObject base, so the arcade's Node tests can load this file.
import { MODES, seatsFor } from "./src/shared/teams.js";

export const GTA_PREFIX = "/grand-trash-auto/";
const ROOMS = "/grand-trash-auto/api/rooms";
const ROOM_WS = /^\/grand-trash-auto\/api\/rooms\/([A-Z]{4})\/ws$/;
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

// Only the game's own pages may open a room: a browser on another website sends its own address as Origin.
const sameSite = (request) => {
  const o = request.headers.get("Origin");
  if (!o) return true;
  try {
    return new URL(o).host === new URL(request.url).host;
  } catch {
    return false;
  }
};

// Answers a room, presenter or song request, or returns null for anything else (the game's files).
export async function grandTrashAuto(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const ws = path.match(ROOM_WS);
  if (path === ROOMS || ws) {
    if (!sameSite(request)) return new Response("Not from this site", { status: 403 });
    if (!env.GTA_ROOMS) return json({ error: "no rooms on this preview" }, 503);
    if (!ws) {
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      let code = "";
      for (let i = 0; i < 4; i++) code += CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)];
      return json({ code });
    }
    if (request.headers.get("Upgrade") !== "websocket") return json({ error: "expected websocket" }, 426);
    return env.GTA_ROOMS.getByName(ws[1]).fetch(request);
  }
  if (path === "/grand-trash-auto/pres" || path === "/grand-trash-auto/pres/") {
    return env.ASSETS.fetch(new Request(new URL(`${GTA_PREFIX}${url.search}`, url), request));
  }
  if (path.startsWith("/grand-trash-auto/music/") && path !== "/grand-trash-auto/music/tracks.json") {
    const response = await env.ASSETS.fetch(request);
    return response.ok ? ranged(request, response) : response;
  }
  return null;
}

// The asset store ignores Range, and a song that cannot be seeked starts at 0:00 instead of its highlight.
async function ranged(request, response) {
  const headers = new Headers(response.headers);
  headers.set("Accept-Ranges", "bytes");
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") ?? "");
  if (!m || (!m[1] && !m[2])) return new Response(response.body, { status: response.status, headers });
  const body = await response.arrayBuffer();
  const size = body.byteLength;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || start > end) {
    headers.set("Content-Range", `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(body.slice(start, end + 1), { status: 206, headers });
}

// One room per four-letter code. The screen joins with ?as=host; phones with their own id, and take a seat with
// { t: "join", role, team, name }. Sockets hibernate between messages; keep-alive pings are answered without waking
// the object.
export class Room {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
    // Friendly or VS: the screen sets it, and it outlives the object sleeping.
    this.mode = "friendly";
    ctx.blockConcurrencyWhile(async () => {
      this.mode = (await ctx.storage.get("mode")) ?? "friendly";
    });
  }

  // Whether [role, team] is a seat in the room's mode.
  isSeat(role, team) {
    return seatsFor(this.mode).some(([r, t]) => r === role && t === team);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const [client, server] = Object.values(new WebSocketPair());
    if (url.searchParams.get("as") === "host") {
      for (const old of this.ctx.getWebSockets("host")) old.close(4000, "Another screen took over this room");
      this.ctx.acceptWebSocket(server, ["host"]);
      server.serializeAttachment({ host: true });
    } else {
      const id = (url.searchParams.get("id") || crypto.randomUUID()).slice(0, 40);
      this.ctx.acceptWebSocket(server, ["phone"]);
      server.serializeAttachment({ id, name: "", role: null, team: 0 });
    }
    queueMicrotask(() => this.broadcastLobby());
    return new Response(null, { status: 101, webSocket: client });
  }

  phones() {
    return this.ctx.getWebSockets("phone").map((ws) => ({ ws, team: 0, ...ws.deserializeAttachment() }));
  }

  // teams[i] = { role: name } for each team the mode has. Team 0 is also sent on its own as `crew`.
  teams() {
    const teams = Array.from({ length: Math.max(...seatsFor(this.mode).map(([, t]) => t)) + 1 }, () => ({}));
    for (const p of this.phones()) if (p.role && teams[p.team]) teams[p.team][p.role] = p.name;
    return teams;
  }

  send(ws, data) {
    try {
      ws.send(typeof data === "string" ? data : JSON.stringify(data));
    } catch {
      // The socket closed between lookup and send; its close handler cleans up.
    }
  }

  broadcastLobby() {
    const teams = this.teams();
    const msg = JSON.stringify({ t: "crew", mode: this.mode, crew: teams[0], teams, phones: this.phones().length });
    for (const ws of this.ctx.getWebSockets()) this.send(ws, msg);
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 8000) return;
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    const me = ws.deserializeAttachment();

    if (me.host) {
      if (m.t === "mode") {
        if (!MODES.includes(m.mode)) return;
        this.mode = m.mode;
        await this.ctx.storage.put("mode", m.mode);
        // Seats the new mode does not have are let go.
        for (const p of this.phones()) {
          if (p.role && !this.isSeat(p.role, p.team)) p.ws.serializeAttachment({ id: p.id, name: p.name, role: null, team: 0 });
        }
        this.broadcastLobby();
        return;
      }
      // A message for one team goes to that team's phones; everything else from the screen goes to every phone.
      if (Number.isInteger(m.team)) {
        for (const s of this.ctx.getWebSockets("phone")) {
          const p = s.deserializeAttachment();
          if (p.role && p.team === m.team) this.send(s, raw);
        }
        return;
      }
      for (const s of this.ctx.getWebSockets("phone")) this.send(s, raw);
      return;
    }

    if (m.t === "join") {
      const role = String(m.role ?? "");
      const team = m.team === undefined ? 0 : m.team;
      const name = String(m.name || "").trim().slice(0, 16) || "Crew";
      if (!this.isSeat(role, team)) return this.send(ws, { t: "taken", role, team });
      const holder = this.phones().find((p) => p.role === role && p.team === team && p.ws !== ws);
      if (holder && holder.id !== me.id) return this.send(ws, { t: "taken", role, team });
      if (holder) {
        holder.ws.serializeAttachment({ id: holder.id, name: holder.name, role: null, team: 0 });
        holder.ws.close(4001, "Rejoined from another tab");
      }
      ws.serializeAttachment({ ...me, name, role, team });
      this.send(ws, { t: "joined", role, team, name });
      this.broadcastLobby();
    } else if (m.t === "leave") {
      ws.serializeAttachment({ ...me, role: null });
      this.broadcastLobby();
    } else if (m.t === "in" && me.role) {
      for (const host of this.ctx.getWebSockets("host")) this.send(host, { t: "in", role: me.role, team: me.team ?? 0, m: m.m });
    }
  }

  webSocketClose(ws) {
    const me = ws.deserializeAttachment();
    if (me && !me.host) ws.serializeAttachment({ ...me, role: null });
    this.broadcastLobby();
  }

  webSocketError(ws) {
    this.webSocketClose(ws);
  }
}
