import { previewMedia } from "./games.js";

const arrow =
  '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6"/></svg>';

export const galleryHTML = (games) =>
  games
    .map(({ slug, title }, i) => {
      const { poster, av1, h264 } = previewMedia(slug);
      return `<li style="--i: ${i}"><a class="game-card" href="/${slug}/">
        <span class="game-screen">
          <img src="${poster}" alt="" width="960" height="600" decoding="async" ${i < 3 ? 'fetchpriority="high"' : 'loading="lazy"'} />
          <video muted loop playsinline disablepictureinpicture preload="none" aria-hidden="true" tabindex="-1" data-av1="${av1}" data-h264="${h264}"></video>
        </span>
        <span class="game-title">${title}${arrow}</span>
      </a></li>`;
    })
    .join("\n");
