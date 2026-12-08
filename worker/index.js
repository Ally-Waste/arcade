// Serves the built site from Cloudflare assets. The site is open to anyone
// with the link but kept out of search results with X-Robots-Tag.
//
// The root used to be Breezeway Rush, so links into it that carry a query
// (the booth's /?input=body, /?measure=1, /?debug=1) still land on the game.
import { LEADERBOARD_PREFIX, leaderboard } from "./leaderboard.js";
import { DOORSTEP_PREFIX, doorstepDash } from "../games/doorstep-dash/server.js";

// Doorstep Dash's Durable Objects (its co-op rooms and its leaderboard), bound in wrangler.jsonc.
export { Room as DoorstepDashRoom, Board as DoorstepDashBoard } from "../games/doorstep-dash/server.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Doorstep Dash's rooms and scores. A room's answer is a WebSocket, returned as is: copying it below would drop it.
    const doorstep = url.pathname.startsWith(DOORSTEP_PREFIX) ? await doorstepDash(request, env) : null;
    if (doorstep && doorstep.webSocket) return doorstep;
    const response =
      doorstep ??
      (url.pathname === "/" && url.search
        ? Response.redirect(new URL(`/breezeway-rush/${url.search}`, url), 302)
        : url.pathname.startsWith(LEADERBOARD_PREFIX)
          ? await leaderboard(request, env)
          : await env.ASSETS.fetch(request));
    const headers = new Headers(response.headers);
    headers.set("X-Robots-Tag", "noindex, nofollow");
    return new Response(response.body, { status: response.status, headers });
  },
};
