// The Breezeway Rush theme, shared by every arrangement.
// Hook: four bars over IV V iii vi in D major (Gmaj7 A F#m7 Bm7).
// Phrase tokens are "step:len:note[:vowel]" per bar; vowels only matter to
// the talkbox. The head cell is 5 5 3 5 of the bar's chord (D D B D over G).
export const HOOK = [
  "0:2:D5:u>a 2:2:D5:u>a 4:2:B4:i>e 6:6:D5:o>a 12:2:E5:e 14:6:F#5:i>a",
  "6:2:E5:e 8:2:D5:o 10:4:E5:e>a",
  "0:2:C#5:u>a 2:2:C#5:u>a 4:2:A4:i>e 6:6:C#5:o>a 12:2:D5:e 14:6:E5:i>a",
  "6:2:D5:o 8:2:C#5:e 10:6:B4:o>a",
];

// Bar four of the second pass resolves up to the third instead of the root.
export const HOOK_ANSWER = "6:2:F#5:e 8:2:E5:o 10:6:D5:u>a";

// The head cell on any triad: fifth, fifth, third, fifth.
export const head = (fifth, third, tail = "") => `0:2:${fifth}:u>a 2:2:${fifth}:u>a 4:2:${third}:i>e 6:6:${fifth}:o>a ${tail}`.trim();
