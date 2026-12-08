import "./site.css";
import "./home.css";

document.querySelector("#year").textContent = new Date().getFullYear();

// A card's preview loads only once someone shows interest in that game:
// hover or keyboard focus with a mouse, scrolled into view on touch. The
// video fades in over its poster once it is actually playing. Reduced motion
// and Save-Data keep the poster.
const still =
  matchMedia("(prefers-reduced-motion: reduce)").matches ||
  navigator.connection?.saveData;

// AV1 first for the browsers that can decode it, H.264 for everyone else.
const CODECS = [
  ["av1", 'video/mp4; codecs="av01.0.04M.08"'],
  ["h264", 'video/mp4; codecs="avc1.640028"'],
];

function preview(card) {
  const video = card.querySelector("video");
  let wanted = false;
  video.addEventListener("playing", () => card.classList.toggle("live", wanted));
  return (on) => {
    if (on === wanted) return;
    wanted = on;
    if (!on) {
      card.classList.remove("live");
      video.pause();
      return;
    }
    if (!video.firstElementChild) {
      for (const [codec, type] of CODECS)
        video.append(Object.assign(document.createElement("source"), { src: video.dataset[codec], type }));
      video.load();
    } else video.currentTime = 0;
    video.play().catch(() => {});
  };
}

if (!still) {
  const cards = document.querySelectorAll(".game-card");
  if (matchMedia("(hover: none)").matches) {
    const toggles = new Map([...cards].map((card) => [card, preview(card)]));
    const seen = new IntersectionObserver(
      (entries) => entries.forEach((e) => toggles.get(e.target)(e.isIntersecting)),
      { threshold: 0.6 },
    );
    cards.forEach((card) => seen.observe(card));
  } else
    for (const card of cards) {
      const show = preview(card);
      const sync = () => show(card.matches(":hover, :focus-visible"));
      for (const type of ["pointerenter", "pointerleave", "focus", "blur"])
        card.addEventListener(type, () => requestAnimationFrame(sync));
    }
}
