// Serves the built site from Cloudflare assets. The site is open to anyone
// with the link but kept out of search results with X-Robots-Tag.
//
// The root used to be Breezeway Rush, so links into it that carry a query
// (the booth's /?input=body, /?measure=1, /?debug=1) still land on the game.
import { LEADERBOARD_PATH, leaderboard } from "./leaderboard.js";
import { ROUTE_RUSH_API, routeRush } from "./route-rush.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const response =
      url.pathname === "/" && url.search
        ? Response.redirect(new URL(`/breezeway-rush/${url.search}`, url), 302)
        : url.pathname === LEADERBOARD_PATH
          ? await leaderboard(request, env.LEADERBOARD_DB)
          : url.pathname.startsWith(ROUTE_RUSH_API)
            ? await routeRush(request, { DB: env.LEADERBOARD_DB, TOKEN_SECRET: env.ROUTE_RUSH_TOKEN_SECRET, NOW: env.NOW })
            : await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    headers.set("X-Robots-Tag", "noindex, nofollow");
    return new Response(response.body, { status: response.status, headers });
  },
};
