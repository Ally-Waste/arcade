// Explicit UI for repeatable art/animation reviews. Only mounted with ?debug=1.
// These rehearsals never enter personal records.
export function mountReviewControls({ rehearse, command, home }) {
  const state = { speed: 1, frozen: false, step: 0 };
  const panel = document.createElement("aside");
  panel.className = "review-controls";
  panel.setAttribute("aria-label", "Animation review");
  panel.innerHTML = `<span>ANIMATION REVIEW</span><button data-action="magnet">Magnet rehearsal</button><button data-action="run">Run rehearsal</button><button data-action="sequence">Sequence rehearsal</button><button data-action="jump">Jump</button><button data-action="slide">Slide</button><button data-action="slow" aria-pressed="false">Slow motion</button><button data-action="freeze" aria-pressed="false">Freeze frame</button><button data-action="step">Step frame</button><button data-action="home">Title screen</button>`;
  panel.addEventListener("click", (event) => {
    const action = event.target.dataset.action;
    if (!action) return;
    if (action === "magnet" || action === "run" || action === "sequence") {
      state.frozen = false;
      state.step = 0;
      rehearse(action);
    }
    if (action === "jump" || action === "slide") command(action);
    if (action === "slow") {
      state.speed = state.speed === 1 ? 0.2 : 1;
      event.target.setAttribute("aria-pressed", String(state.speed !== 1));
    }
    if (action === "freeze") {
      state.frozen = !state.frozen;
      event.target.setAttribute("aria-pressed", String(state.frozen));
    }
    if (action === "step") {
      state.frozen = true;
      state.step = 1 / 30;
    }
    if (action === "home") {
      state.frozen = false;
      state.speed = 1;
      home();
    }
    panel
      .querySelector('[data-action="freeze"]')
      .setAttribute("aria-pressed", String(state.frozen));
  });
  document.body.append(panel);
  return state;
}
