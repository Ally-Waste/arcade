export const WIDTH = 1920;
export const HEIGHT = 1080;
export const DISPLAY_FONT = '"Lilita One", "Arial Rounded MT Bold", sans-serif';
export const BODY_FONT = 'Fredoka, "Trebuchet MS", sans-serif';

// Shared with Scrappy's Clean Sweep. Ally green is the brand color from the Ally Home manifest.
export const COLORS = {
  allyGreen: 0x7eb141,
  allyGreenDark: 0x4f7a24,
  allyGreenLight: 0xa9d46f,
  outline: 0x2a1c12,
  ink: 0x2a1c12,
  cream: 0xfbf3e0,
  night: 0x1b2340,
  muted: 0x7d7468,
  orange: 0xf97316,
  red: 0xef4444,
  pep: 0xe2463c,
  pepDark: 0x9f1f18,
  gold: 0xf5b925,
  mess: 0x8b5cf6,
  messDark: 0x5b2bc4,
  hazardYellow: 0xfacc15,
  white: 0xffffff,
} as const;

export function hex(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}
