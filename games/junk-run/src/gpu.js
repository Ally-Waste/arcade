// The renderer and the quality tier the art builds for, set once the renderer exists. Listeners rebuild what
// depends on the tier (shadow map size and range, the post stack) when it changes.
const listeners = [];
export const gpu = {
  renderer: null,
  device: "unknown",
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
