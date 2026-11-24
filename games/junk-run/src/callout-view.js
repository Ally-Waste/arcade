// The call-out burst on screen: one pooled element, a jagged starburst with a thick dark outline and a halftone
// fill, the word in the house pixel face, popped in at a slight tilt. It hangs in the world near the truck: projected
// from above the cab and pushed up and to the side away from the stop, so it never covers the road ahead.
import * as THREE from "three";

// A 14-point starburst in a 200 x 140 box, jagged by alternating radii.
function burstPoints() {
  const pts = [];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const r = i % 2 ? 0.74 + 0.08 * Math.sin(i * 2.3) : 1;
    pts.push(`${(100 + Math.cos(a) * r * 96).toFixed(1)},${(70 + Math.sin(a) * r * 66).toFixed(1)}`);
  }
  return pts.join(" ");
}

export function createCalloutView(root) {
  root.insertAdjacentHTML(
    "beforeend",
    `<div class="burst" data-burst hidden><div class="burst-in">
      <svg viewBox="-6 -6 212 152" aria-hidden="true">
        <defs><pattern id="halftone" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="1.6" fill="rgba(0,0,0,0.16)"/></pattern></defs>
        <polygon class="burst-fill" points="${burstPoints()}"/>
        <polygon points="${burstPoints()}" fill="url(#halftone)"/>
        <polygon class="burst-line" points="${burstPoints()}"/>
      </svg>
      <b class="pixel"></b>
    </div></div>`,
  );
  const el = root.querySelector("[data-burst]");
  const word = el.querySelector("b");
  const at = new THREE.Vector3();
  const stop = new THREE.Vector3();
  let until = 0;
  let side = 1;

  return {
    // burst from callouts.js take(); time in seconds.
    show(burst, time) {
      word.textContent = burst.word;
      // Ten characters fill the burst at full size; a longer word ("WRONG WAY! ×3") shrinks to stay inside it.
      word.style.fontSize = `${Math.round(30 * Math.min(1, 10 / burst.word.length))}px`;
      el.dataset.tone = burst.tone;
      el.style.setProperty("--scale", burst.scale.toFixed(2));
      el.style.setProperty("--tilt", `${((Math.random() - 0.5) * 16).toFixed(1)}deg`);
      el.hidden = false;
      el.classList.remove("on");
      void el.offsetWidth;
      el.classList.add("on");
      until = time + 0.85;
    },
    // Each frame: follow the truck on screen. anchor: the world point it hangs from; target: the stop.
    update(time, camera, anchor, target) {
      if (el.hidden) return;
      if (time > until) {
        el.hidden = true;
        return;
      }
      at.copy(anchor).project(camera);
      stop.copy(target).project(camera);
      // Away from the stop's side of the screen, so the stop and the road to it stay clear.
      side = stop.x > at.x ? -1 : 1;
      const x = ((at.x + 1) / 2) * innerWidth + side * Math.min(260, innerWidth * 0.16);
      const y = ((1 - at.y) / 2) * innerHeight - Math.min(150, innerHeight * 0.14);
      el.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
    },
  };
}
