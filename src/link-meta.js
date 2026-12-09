// What a shared link shows in Messages, Slack and the like: Open Graph and
// Twitter card tags, written into each built page by tools/link-meta.mjs
// after `npm run build`, so every game gets them however its page is made.
// The images are public/og.jpg (the gallery: every game's card) and
// public/og/<slug>.jpg (one game), made by `node tools/link-images.mjs`.
// A game's link also names its card's H.264 loop as og:video, which
// Messages plays muted in the preview; others show the image.

import { previewMedia } from "./games.js";

export const SITE = "https://arcade.allywaste.com";
export const SITE_NAME = "Ally Arcade";
export const SITE_BLURB = "Good, clean fun. Games from Ally Waste.";

export const linkImage = (slug) => (slug ? `/og/${slug}.jpg` : "/og.jpg");

// The gallery's card, or a game's.
export const linkCard = (game) =>
  game
    ? {
        title: game.title,
        description: game.blurb ?? `${game.title} by ${game.author}. Good, clean fun from Ally Waste.`,
        path: `/${game.slug}/`,
        image: linkImage(game.slug),
        video: previewMedia(game.slug).h264,
      }
    : { title: SITE_NAME, description: SITE_BLURB, path: "/", image: linkImage() };

const attr = (text) => text.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);

export function linkTags({ title, description, path, image, video }) {
  const tags = [
    ["property", "og:type", "website"],
    ["property", "og:site_name", SITE_NAME],
    ["property", "og:title", title],
    ["property", "og:description", description],
    ["property", "og:url", SITE + path],
    ["property", "og:image", SITE + image],
    ["property", "og:image:width", "1200"],
    ["property", "og:image:height", "630"],
    ["property", "og:image:alt", title],
    ...(video
      ? [
          ["property", "og:video", SITE + video],
          ["property", "og:video:secure_url", SITE + video],
          ["property", "og:video:type", "video/mp4"],
          ["property", "og:video:width", "960"],
          ["property", "og:video:height", "600"],
        ]
      : []),
    ["name", "twitter:card", "summary_large_image"],
    ["name", "twitter:title", title],
    ["name", "twitter:description", description],
    ["name", "twitter:image", SITE + image],
  ];
  return tags.map(([key, name, value]) => `<meta ${key}="${name}" content="${attr(value)}" />`).join("\n  ");
}

// A page's HTML with its own og:/twitter: tags swapped for the card's.
export function withLinkTags(html, card) {
  if (!html.includes("</head>")) throw new Error("page has no </head>");
  const kept = html.replace(/[ \t]*<meta\s+(?:property|name)="(?:og|twitter):[^"]*"[^>]*>\s*\n?/g, "");
  return kept.replace("</head>", `  ${linkTags(card)}\n</head>`);
}
