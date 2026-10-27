// Serves the built site from Cloudflare assets. The site is open to anyone
// with the link but kept out of search results with X-Robots-Tag.
export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    headers.set("X-Robots-Tag", "noindex, nofollow");
    return new Response(response.body, { status: response.status, headers });
  },
};
