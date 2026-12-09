// The arcade's games in gallery order, each credited to its author on its card.
// Each slug is a page at /<slug>/ (its own <slug>/index.html) and owns its
// gallery media in public/previews/, made by `node tools/capture-preview.mjs
// <slug>`. Read at build time only: the gallery's markup comes from here, so no
// game data ships to the browser.
// build: a game that is its own Vite root, built by its own config into
// dist/<slug>/ (npm run build runs it after the site's pass).
// blurb: what a shared link to the game says (src/link-meta.js has the default).
export const GAMES = [
  { slug: "breezeway-rush", title: "Breezeway Rush", author: "Nick Randall", blurb: "Good, clean fun. Ally Waste’s valet trash runner." },
  { slug: "scrappys-quest", title: "Scrappy's Quest", author: "Matthew Williamson" },
  { slug: "junk-run", title: "Junk Run", author: "Nick Randall", build: "games/junk-run/vite.config.js" },
  { slug: "route-rush", title: "Route Rush", author: "Ethan Salisbury", build: "games/route-rush/vite.config.js" },
  { slug: "doorstep-dash", title: "Doorstep Dash", author: "Fern Pfleger", build: "games/doorstep-dash/vite.config.js" },
  { slug: "grand-trash-auto", title: "Grand Trash Auto", author: "Mani Kandan", build: "games/grand-trash-auto/vite.config.js" },
];

export const previewMedia = (slug) => ({
  poster: `/previews/${slug}.webp`,
  av1: `/previews/${slug}.av1.mp4`,
  h264: `/previews/${slug}.h264.mp4`,
});
