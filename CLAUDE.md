# Breezeway Rush

Phone-first. The booth build at the convention runs on a machine we bring; the phone is the hard target and sets every budget.

## Budgets

Measured with `npm run measure` (desktop) and `npm run measure -- --phone`, on the production build.

| Metric | Budget |
| --- | --- |
| First load to Play enabled | under 3 MB transferred |
| Frame time, phone profile | p95 under 16.7 ms |
| Draw calls while running | under 150 |
| Triangles per frame | under 1.5 M |

A PR that touches rendering, assets, or the sim posts before and after numbers from `npm run measure` in its description. The numbers describe the machine that ran them. The `--phone` profile runs on this Mac's GPU, so it proves layout and pixel count only. Phone frame times need a real phone.

Baseline at the start of the polish program (2026-10-26, Mac, Chrome, production build): 8.3 MB first load, 615 draw calls, 8.1 M triangles per frame, p95 17.4 ms at 1440×900@2x.

## Working here

- `npm test` runs the sim and route tests. `npm run build` must pass before a PR.
- Measure after any rendering change. A green build is not proof.
- Keep the page simple. No eyebrow labels, no explanatory text that the game can show by playing.
