// Serves the built site from Cloudflare assets behind HTTP basic auth while
// the game is a prototype. Credentials are Worker secrets: PREVIEW_USER and
// PREVIEW_PASSWORD. With no password set the site stays locked rather than
// open. Remove the check (or the secrets) at launch.
export default {
  async fetch(request, env) {
    if (!env.PREVIEW_PASSWORD)
      return new Response("Preview locked.", { status: 503 });
    const expected = `Basic ${btoa(`${env.PREVIEW_USER ?? "ally"}:${env.PREVIEW_PASSWORD}`)}`;
    const given = request.headers.get("Authorization") ?? "";
    if (!timingSafeEqual(given, expected))
      return new Response("Ally Arcade preview. Sign in to play.", {
        status: 401,
        headers: {
          "WWW-Authenticate": 'Basic realm="Ally Arcade preview", charset="UTF-8"',
          "Cache-Control": "no-store",
        },
      });
    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    headers.set("X-Robots-Tag", "noindex, nofollow");
    return new Response(response.body, { status: response.status, headers });
  },
};

function timingSafeEqual(a, b) {
  const enc = new TextEncoder();
  const x = enc.encode(a), y = enc.encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
