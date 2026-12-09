// Serves the built site from Cloudflare assets. The site is open to anyone
// with the link but kept out of search results with X-Robots-Tag.
//
// The root used to be Breezeway Rush, so links into it that carry a query
// (the booth's /?input=body, /?measure=1, /?debug=1) still land on the game.
import { LEADERBOARD_PREFIX, leaderboard } from "./leaderboard.js";
import { ranged } from "./ranged.js";
import { DOORSTEP_PREFIX, doorstepDash } from "../games/doorstep-dash/server.js";
import { GTA_PREFIX, grandTrashAuto } from "../games/grand-trash-auto/server.js";

// Doorstep Dash's Durable Objects (its co-op rooms and its leaderboard), bound in wrangler.jsonc.
export { Room as DoorstepDashRoom, Board as DoorstepDashBoard } from "../games/doorstep-dash/server.js";
// Grand Trash Auto's room (its big screen and the crew's phones), bound in wrangler.jsonc.
export { Room as GrandTrashAutoRoom } from "../games/grand-trash-auto/server.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Doorstep Dash's rooms and scores. A room's answer is a WebSocket, returned as is: copying it below would drop it.
    // Grand Trash Auto's rooms, presenter page and songs likewise; null for its other files.
    const game = url.pathname.startsWith(DOORSTEP_PREFIX)
      ? await doorstepDash(request, env)
      : url.pathname.startsWith(GTA_PREFIX)
        ? await grandTrashAuto(request, env)
        : null;
    if (game && game.webSocket) return game;
    const response =
      game ??
      (url.pathname === "/" && url.search
        ? Response.redirect(new URL(`/breezeway-rush/${url.search}`, url), 302)
        : url.pathname.startsWith(LEADERBOARD_PREFIX)
          ? await leaderboard(request, env)
          : url.pathname.startsWith("/previews/") && url.pathname.endsWith(".mp4")
            ? await previewVideo(request, env)
            : await env.ASSETS.fetch(request));
    const headers = new Headers(response.headers);
    headers.set("X-Robots-Tag", "noindex, nofollow");
    return new Response(response.body, { status: response.status, headers });
  },
};

// The gallery cards' loops, which a game's link preview also plays.
async function previewVideo(request, env) {
  const response = await env.ASSETS.fetch(request);
  return response.ok ? ranged(request, response) : response;
}
