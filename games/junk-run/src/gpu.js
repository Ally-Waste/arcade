// The renderer and the quality tier the art builds for, set once the renderer exists. Listeners rebuild what
// depends on the tier (shadow map size and range, the post stack) when it changes. The post stack installs
// `pipeline(scene, camera)` to draw a frame through it and `resize(w, h)` for its targets; without them a frame is
// a direct render.
const listeners = [];
export const gpu = {
  renderer: null,
  backend: "unknown",
  device: "unknown",
  pipeline: null,
  resize: null,
  tier: "high",
  setTier(tier) {
    if (tier === gpu.tier && listeners.length) return;
    gpu.tier = tier;
    for (const fn of listeners) fn(tier);
  },
  onTier(fn) {
    listeners.push(fn);
  },
};
