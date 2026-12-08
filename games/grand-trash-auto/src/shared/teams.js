// The teams' looks, in one place: the big screen, the phones and the 3D
// trucks all read these. Friendly is team 0 alone; VS uses 0 and 1.

export const TEAMS = [
  { name: "Green", colour: "#a0ff28", hex: 0xa0ff28 },
  { name: "Pink", colour: "#ff4fd8", hex: 0xff4fd8 },
  { name: "Cyan", colour: "#2ef2ff", hex: 0x2ef2ff },
  { name: "Yellow", colour: "#ffe94a", hex: 0xffe94a },
];

export const MODES = ["friendly", "vs"];

// The seats each mode has: [role, team].
export function seatsFor(mode) {
  if (mode === "vs") return [0, 1].flatMap((team) => [["driver", team], ["arm", team]]);
  return ["driver", "dispatch", "arm", "service"].map((role) => [role, 0]);
}
