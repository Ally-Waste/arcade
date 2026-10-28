// Keyboard to truck controls. Steering eases in and snaps back faster, so a tap is a nudge and a hold is a turn.

const KEYS = {
  throttle: ["KeyW", "ArrowUp"],
  brake: ["KeyS", "ArrowDown"],
  left: ["KeyA", "ArrowLeft"],
  right: ["KeyD", "ArrowRight"],
  handbrake: ["Space"],
  horn: ["KeyH"],
  restart: ["Backspace"],
};
const CAPTURED = new Set(Object.values(KEYS).flat());

export function createInput(onPress) {
  const held = new Set();
  const controls = { throttle: 0, brake: 0, steer: 0, handbrake: false, horn: false };
  const any = (name) => KEYS[name].some((k) => held.has(k));
  addEventListener("keydown", (e) => {
    if (CAPTURED.has(e.code)) e.preventDefault();
    if (!e.repeat) onPress(e.code);
    held.add(e.code);
  });
  addEventListener("keyup", (e) => held.delete(e.code));
  addEventListener("blur", () => held.clear());
  return {
    controls,
    // True while the key is held.
    down: (code) => held.has(code),
    update(dt) {
      const target = (any("right") ? 1 : 0) - (any("left") ? 1 : 0);
      const rate = target === 0 || Math.sign(target) !== Math.sign(controls.steer) ? 10 : 5;
      controls.steer += (target - controls.steer) * (1 - Math.exp(-rate * dt));
      controls.throttle = any("throttle") ? 1 : 0;
      controls.brake = any("brake") ? 1 : 0;
      controls.handbrake = any("handbrake");
      controls.horn = any("horn");
      return controls;
    },
  };
}
