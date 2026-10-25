export class InputController extends EventTarget {
  constructor(target) {
    super();
    this.target = target;
    this.onKey = (event) => {
      if (event.target.closest("dialog, input, select, textarea")) return;
      const action = {
        ArrowLeft: "left",
        KeyA: "left",
        ArrowRight: "right",
        KeyD: "right",
        ArrowUp: "jump",
        KeyW: "jump",
        Space: "jump",
        ArrowDown: "slide",
        KeyS: "slide",
        Escape: "pause",
        KeyP: "pause",
      }[event.code];
      if (
        !action ||
        !this.active ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      )
        return;
      event.preventDefault();
      if (!event.repeat) this.dispatch(action, "keyboard");
    };
    window.addEventListener("keydown", this.onKey);
  }
  // Camera, gamepad, or accessibility adapters can call this same entry point.
  dispatch(action, source = "external") {
    if (["left", "right", "jump", "slide", "pause"].includes(action))
      this.dispatchEvent(
        new CustomEvent("action", { detail: { action, source } }),
      );
  }
  destroy() {
    window.removeEventListener("keydown", this.onKey);
  }
}
