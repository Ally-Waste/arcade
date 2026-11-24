// The arcade's games in gallery order. Each slug is a page at /<slug>/ (its
// own <slug>/index.html) and owns its gallery media in public/previews/, made
// by `node tools/capture-preview.mjs <slug>`. Read at build time only: the
// gallery's markup comes from here, so no game data ships to the browser.
// build: a game that is its own Vite root, built by its own config into
// dist/<slug>/ (npm run build runs it after the site's pass).
export const GAMES = [
  { slug: "breezeway-rush", title: "Breezeway Rush" },
  { slug: "junk-run", title: "Junk Run", build: "games/junk-run/vite.config.js" },
];

export const previewMedia = (slug) => ({
  poster: `/previews/${slug}.webp`,
  av1: `/previews/${slug}.av1.mp4`,
  h264: `/previews/${slug}.h264.mp4`,
});
