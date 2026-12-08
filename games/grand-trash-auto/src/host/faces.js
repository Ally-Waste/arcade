// Portraits for the crew seats the CPU is playing, so the big screen shows a
// teammate there rather than a blank. Three regulars, drawn like the art on a
// crime game's loading screen: bold ink lines, flat cel shading lit from the
// left, a rim of light on the shadow side. Inline SVG on a 128 grid, shown at
// about 58 px, so every shape is big enough to read at that size. The eyes
// blink (see .face in host.css).
//
//   dispatch  Ken: East Asian, fifties, salt-and-pepper slick-back,
//             moustache, headset, toothpick, pencil behind the ear, one
//             eyebrow up.
//   arm       Marco: Mexican, thirties, full beard, orange beanie with
//             safety glasses pushed up on it, hi-vis vest over a hoodie,
//             gold stud.
//   service   Tasha: Black, braids up in a high bun, cat-eye glasses, gold
//             hoops, berry lips, headset, plum blazer, a look that has heard
//             it all.
// Three clearly different skin tones, light to deep.

const INK = "#0b0b0c";
const line = (d, w = 2.4, c = INK) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const fill = (d, c, w = 2.4) => `<path d="${d}" fill="${c}" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round"/>`;
const flat = (d, c, o = 1) => `<path d="${d}" fill="${c}"${o < 1 ? ` opacity="${o}"` : ""}/>`;

function frame(id, glow, body) {
  return `<svg viewBox="0 0 128 128" aria-hidden="true">
    <defs>
      <radialGradient id="bg-${id}" cx="50%" cy="38%" r="72%"><stop offset="0" stop-color="${glow}" stop-opacity="0.55"/><stop offset="0.55" stop-color="#0c1410"/><stop offset="1" stop-color="#030504"/></radialGradient>
    </defs>
    <rect width="128" height="128" fill="url(#bg-${id})"/>
    ${body}
  </svg>`;
}

// An adult's eye: almond white, iris, heavy upper lid, crease and bag.
function eye(cx, cy, { iris = "#3a2a1c", w = 6.5, open = 3.2, lid = 2.6, crease = null, bag = null, liner = null, look = 0.6 } = {}) {
  const l = cx - w, r = cx + w;
  return {
    ball: `<path d="M${l} ${cy} Q${cx} ${cy - open - 1.6} ${r} ${cy} Q${cx} ${cy + open} ${l} ${cy}Z" fill="#f2ede4"/>
      <circle cx="${cx + look}" cy="${cy + 0.2}" r="2.9" fill="${iris}"/><circle cx="${cx + look}" cy="${cy + 0.2}" r="1.3" fill="#050505"/><circle cx="${cx + look - 1}" cy="${cy - 0.9}" r="0.8" fill="#fff"/>`,
    lids: line(`M${l - 0.6} ${cy + 0.3} Q${cx} ${cy - open - 2} ${r + 0.6} ${cy - 0.2}`, lid) +
      (liner ? line(`M${r + 0.2} ${cy - 0.4} L${r + liner[0]} ${cy - liner[1]}`, 2.2) : "") +
      (crease ? line(`M${l + 1} ${cy - open - 1.4} Q${cx} ${cy - open - 4.2} ${r - 1} ${cy - open - 1.6}`, 1.3, crease) : "") +
      (bag ? line(`M${l + 1.5} ${cy + open + 0.6} Q${cx} ${cy + open + 2.6} ${r - 1.5} ${cy + open + 0.4}`, 1.2, bag) : ""),
  };
}
const eyes = (...pair) => `<g class="eyes">${pair.map((e) => e.ball).join("")}</g>${pair.map((e) => e.lids).join("")}`;

function sal() {
  const skin = "#efcfa8", shade = "#d2a77c", deep = "#a8784f", hair = "#6f7378", hairDark = "#2c2e32";
  const l = eye(52.5, 61, { iris: "#24160c", w: 6, open: 2.2, lid: 3, bag: shade, look: 1 });
  const r = eye(75.5, 60.5, { iris: "#24160c", w: 6, open: 2.4, lid: 3, bag: shade, look: 1 });
  return frame("sal", "#19c3d6", `
    ${fill("M12 128C14 109 28 100 45 96L64 108L83 96C100 100 114 109 116 128Z", "#1d8e9b")}
    ${flat("M83 96C100 100 114 109 116 128H90C92 116 90 104 83 96Z", "#136a75")}
    ${fill("M54 98L64 116L74 98Z", "#ece6da", 2)}
    ${line("M55.5 103Q64 115 72.5 103", 1.8, "#e8b931")}
    ${fill("M45 96L55 113L64 108L50 94Z", "#26aab8", 2)}${fill("M83 96L73 113L64 108L78 94Z", "#26aab8", 2)}
    ${fill("M50 82L50 98Q64 108 78 98L78 82Z", shade)}
    ${fill("M41 54C35 52 33 64 37 69C39 72 42 72 43 70Z", skin)}
    ${fill("M87 54C93 52 95 64 91 69C89 72 86 72 85 70Z", shade)}
    ${fill("M41 58C40 37 50 25 64 25C79 25 88 37 87 58C87 69 86 78 82 85C77 93 71 97 64 97C57 97 51 93 46 85C42 78 41 69 41 58Z", skin)}
    ${flat("M64 97C71 97 77 93 82 85C86 78 87 69 87 58C87 49 85 41 80 35C83 48 81 63 77 75C74 85 69 92 64 97Z", shade)}
    ${flat("M46 76C48 88 56 96 64 96C72 96 80 88 82 76C77 84 71 87 64 87C57 87 51 84 46 76Z", "#2b2b2b", 0.16)}
    ${line("M55 74Q52 80 53.5 86M73 74Q76.5 80 75 86", 1.3, deep)}${flat("M50 96Q64 104 78 96L78 90Q64 99 50 90Z", deep, 0.55)}${flat("M44 50C50 40 58 36 64 36C72 36 79 40 84 50C78 44 71 41 64 41C57 41 50 44 44 50Z", deep, 0.35)}
    ${line("M86.5 50C87.5 60 86.5 72 82 83", 1.6, "#5fe4f2")}
    ${fill("M41 55C38 36 48 21 64 20C81 20 90 34 87 55C85 45 82 39 78 35C74 31 69 30 64 31C59 31 54 31 50 35C46 39 43 45 41 55Z", hair)}
    ${line("M47 38C53 30 61 27 70 28M50 42C56 34 64 32 74 33M45 47C49 40 54 37 60 36M72 26C78 28 83 33 85 40", 1.4, hairDark)}${fill("M41 55C40 50 40 46 42 44L44 52Z", hair, 1.6)}${fill("M87 55C88 50 88 46 86 44L84 52Z", hair, 1.6)}
    ${line("M50 35C54 33 59 33 64 35C69 33 74 33 78 35", 1.4, deep)}
    ${fill("M44 53Q52 47.5 61 51L60.5 54Q52 51.5 45 56Z", "#26282b", 1.4)}
    ${fill("M67 49Q75 43 84 48.5L83.5 51.5Q75.5 47 68 52.5Z", "#26282b", 1.4)}
    ${eyes(l, r)}
    ${flat("M65 58C67 64 70 70 70.5 74.5C68.5 75.5 66 75.5 65 74.5Z", shade)}
    ${line("M63.5 57.5C63 63 62 68 60.5 72.5", 1.6, deep)}
    ${line("M57.5 74Q60 77.5 64.5 77.5Q69 77.5 71 74", 2.2)}
    ${fill("M50.5 81C54 76 60 76.5 64 78.5C68 76.5 74 76 77.5 81C78.5 86 76.5 89.5 73.5 88C70 85.5 67.5 84 64 84C60.5 84 58 85.5 54.5 88C51.5 89.5 49.5 86 50.5 81Z", "#3a3c40", 2)}
    ${line("M54 81.5C57 80 61 80 64 81.5M64 81.5C67 80 71 80 74 81.5", 1.1, "#7a7d82")}
    ${line("M57 90.5Q64 92.5 71.5 88.5", 2.2)}
    ${line("M70 89L83 84", 2.2, "#e3c48a")}
    ${line("M84 47L97 38", 4.2, "#f2c230")}${line("M84 47L97 38", 1, INK)}${flat("M96 37.5L100.5 35L98.5 39.5Z", "#2a2a2a")}
    ${line("M38 60C36 25 92 25 90 60", 4.4, "#1b1d20")}
    ${fill("M32.5 53H43V71H32.5Z", "#26282c", 2)}${fill("M85 53H95.5V71H85Z", "#1d1f22", 2)}
    ${line("M37 70Q38 84 46 88", 2.6, "#1b1d20")}${fill("M43 88a3.6 3.2 0 1 0 7.2 0a3.6 3.2 0 1 0 -7.2 0", "#151515", 1.6)}
  `);
}

function dre() {
  const skin = "#b8784a", shade = "#93582f", deep = "#6e3d1f", beard = "#1c1511";
  const l = eye(53, 63, { iris: "#2b1a10", open: 2.4, lid: 3, crease: deep, look: 0.4 });
  const r = eye(75, 63, { iris: "#2b1a10", open: 2.4, lid: 3, crease: deep, look: 0.4 });
  return frame("dre", "#ff7a1a", `
    ${fill("M6 128C8 106 24 97 44 94L64 100L84 94C104 97 120 106 122 128Z", "#2a2c30")}
    ${fill("M10 128C13 110 25 102 41 98L50 128Z", "#d7f23a")}${fill("M118 128C115 110 103 102 87 98L78 128Z", "#b7d12a")}
    ${flat("M14 116L46 112L47.5 118L12.5 122Z", "#e6ecef")}${flat("M114 116L82 112L80.5 118L115.5 122Z", "#c8cfd2")}
    ${line("M40 99C46 106 56 110 64 110C72 110 82 106 88 99", 2.2)}
    ${line("M58 110L57 124M70 110L71 124", 1.8, "#d9d9d9")}
    ${fill("M51 84L50 100Q64 108 78 100L77 84Z", shade)}
    ${line("M73 93l3 3l3-3l-1.5 4.5l1.5 4.5l-3-3l-3 3l1.5-4.5Z", 1.1, "#2b3b5c")}
    ${fill("M44 58C38 56 36 67 40 71C42 74 45 73 46 71Z", skin)}${fill("M84 58C90 56 92 67 88 71C86 74 83 73 82 71Z", shade)}
    <circle cx="40.5" cy="72" r="1.9" fill="#f3c83a" stroke="${INK}" stroke-width="1"/>
    ${fill("M44 58C44 40 52 32 64 32C77 32 84 40 84 58C84 70 83 80 79 88C75 95 70 98 64 98C58 98 53 95 49 88C45 80 44 70 44 58Z", skin)}
    ${flat("M64 98C70 98 75 95 79 88C83 80 84 70 84 58C84 50 82 44 78 40C81 52 79 68 75 79C72 88 68 94 64 98Z", shade)}
    ${line("M83.5 54C84.5 64 83.5 76 79.5 86", 1.6, "#ffb072")}${flat("M51 96Q64 105 77 96L77 90Q64 100 51 90Z", deep, 0.6)}${line("M47 68Q50 72 53 73M81 68Q78 72 75 73", 1.2, deep)}
    ${fill("M44.5 63C44 74 46 84 50 90C55 97 60 99.5 64 99.5C68 99.5 73 97 78 90C82 84 84 74 83.5 63C81.5 71 78.5 77 74.5 80C70.5 83 67.5 83.5 64 83.5C60.5 83.5 57.5 83 53.5 80C49.5 77 46.5 71 44.5 63Z", beard, 2)}
    ${fill("M54 80.5C58 77 62 77 64 78.5C66 77 70 77 74 80.5C70.5 82.5 67.5 82.5 64 81.5C60.5 82.5 57.5 82.5 54 80.5Z", beard, 1.6)}
    ${fill("M58.5 86.5Q64 88.5 69.5 86.5Q64 91 58.5 86.5Z", "#7a3b2a", 1.4)}
    ${fill("M41 53C40 30 52 19 64 19C76 19 88 30 87 53C80 47 72 45 64 45C56 45 48 47 41 53Z", "#ff7a1a")}
    ${line("M50 25L50 44M57 21L57 44M64 20L64 44M71 21L71 44M78 25L78 44", 1.2, "#d55e08")}
    ${fill("M40 54C47 46 56 43.5 64 43.5C72 43.5 81 46 88 54L88 47C81 39.5 72 37 64 37C56 37 47 39.5 40 47Z", "#e2620a")}
    ${fill("M49 38.5H62V45.5H49Z", "rgba(255,214,90,0.6)", 1.8)}${fill("M66 38.5H79V45.5H66Z", "rgba(255,214,90,0.6)", 1.8)}${line("M62 41H66", 2)}
    ${fill("M45 57L60 57.5L60.5 60.5L45.5 60Z", beard, 1.2)}${fill("M68 57.5L83 57L82.5 60L67.5 60.5Z", beard, 1.2)}
    ${line("M76.5 56L74.5 61.5", 1.6, skin)}
    ${eyes(l, r)}
    ${flat("M65 61C67 67 69.5 72 70 76C68 77 66 77 65 76Z", shade)}
    ${line("M63.5 60.5C63 65 62 70 60.5 74", 1.6, deep)}
    ${line("M58.5 75.5Q61 78.5 64.5 78.5Q68 78.5 70 75.5", 2.2)}
  `);
}

function tasha() {
  const skin = "#55301b", shade = "#3c1f0f", deep = "#2a1408", hair = "#120c09";
  const l = eye(53.5, 61.5, { iris: "#2a160a", open: 3, lid: 3, liner: [3.6, 2.6], look: -0.8 });
  const r = eye(74.5, 61.5, { iris: "#2a160a", open: 3, lid: 3, liner: [3.6, 2.6], look: -0.8 });
  return frame("tasha", "#ff4fd8", `
    ${fill("M12 128C14 110 27 101 44 97L64 106L84 97C101 101 114 110 116 128Z", "#5b1a4a")}
    ${flat("M84 97C101 101 114 110 116 128H92C93 116 91 105 84 97Z", "#3f1033")}
    ${fill("M53 99L64 116L75 99Z", "#f2ece6", 2)}
    ${fill("M44 97L57 120L64 108L52 95Z", "#7a2563", 2)}${fill("M84 97L71 120L64 108L76 95Z", "#7a2563", 2)}
    <circle cx="80" cy="112" r="2.6" fill="#e8b931" stroke="${INK}" stroke-width="1.2"/>
    ${line("M46 48C40 62 42 80 46 96C48 106 47 116 44 126M49 46C44 62 46 80 50 96C52 106 51 116 49 126M43 52C37 66 38 84 41 98C42 108 40 118 37 126", 4.6)}
    ${line("M46 48C40 62 42 80 46 96C48 106 47 116 44 126M49 46C44 62 46 80 50 96C52 106 51 116 49 126M43 52C37 66 38 84 41 98C42 108 40 118 37 126", 2.6, "#241812")}
    ${line("M43 60l4 2M42 72l4 2M44 84l4 2M45 96l4 2M45 108l4 2", 1, "#4a382c")}
    ${fill("M53 82L53 99Q64 107 75 99L75 82Z", shade)}
    ${fill("M46 56C41 55 39 65 43 69C45 71 47 70 48 69Z", skin)}${fill("M82 56C87 55 89 65 85 69C83 71 81 70 80 69Z", shade)}
    <circle cx="42" cy="77" r="7" fill="none" stroke="${INK}" stroke-width="4"/><circle cx="42" cy="77" r="7" fill="none" stroke="#e8b931" stroke-width="2.2"/>
    <circle cx="86" cy="77" r="7" fill="none" stroke="${INK}" stroke-width="4"/><circle cx="86" cy="77" r="7" fill="none" stroke="#c99a1f" stroke-width="2.2"/>
    ${fill("M46 57C46 38 54 30 64 30C74 30 82 38 82 57C82 71 79 81 74 88C70 93 67 95.5 64 95.5C61 95.5 58 93 54 88C49 81 46 71 46 57Z", skin)}
    ${flat("M64 95.5C67 95.5 70 93 74 88C79 81 82 71 82 57C82 49 80 43 76 39C79 51 78 66 74 77C71 85 67.5 91 64 95.5Z", shade)}
    ${line("M81.5 52C82.5 63 81 75 76 85", 1.6, "#ff8ce6")}
    ${fill("M45 54C44 36 52 26 64 26C76 26 84 36 83 54C80 44 74 37 64 37C55 37 48 43 45 54Z", hair)}
    ${fill("M51 20a13 12 0 1 0 26 0a13 12 0 1 0 -26 0", hair)}
    ${line("M54 14Q64 8 74 14M52 20Q64 13 76 20M53 26Q64 20 75 26M57 30Q64 27 71 30", 1.1, "#3a2a20")}
    ${line("M50 46Q56 39 64 38M64 38Q72 39 78 46", 1.1, "#3a2a20")}
    ${fill("M45 50Q51.5 44 60 47L59.5 49.5Q52 47.5 46 52Z", hair, 1.2)}
    ${fill("M68 46.5Q76 41 82.5 47L81.5 49Q76 44.5 68.5 49Z", hair, 1.2)}
    ${eyes(l, r)}
    ${fill("M43.5 56.5Q44 54 52 54.5Q61 54.5 62 57Q62 66 53 66.5Q45 66.5 43.5 56.5Z", "rgba(255,170,220,0.14)", 2.4)}
    ${fill("M66 57Q67 54.5 76 54.5Q84 54 84.5 56.5Q83 66.5 75 66.5Q66 66 66 57Z", "rgba(255,170,220,0.14)", 2.4)}
    ${line("M43.5 56.5L40.5 52.5M84.5 56.5L87.5 52.5", 2.6)}${line("M62 57.5Q64 56 66 57.5", 2)}
    ${flat("M65 62C66.5 67 68.5 71 68.5 74.5C67 75.5 65.5 75.5 64.5 74.5Z", shade)}
    ${line("M59.5 74.5Q62 77 64.5 77Q67 77 69 74.5", 2)}
    ${fill("M56 83.5C59 81 62 81.5 64 82.5C66 81.5 69.5 81 72.5 83.5C70 85 67 85.5 64 85C61 85.5 58.5 85 56 83.5Z", "#b3264d", 1.6)}
    ${fill("M56 83.5C59 88.5 69 88.5 72.5 83.5C69.5 85 67 85.5 64 85C61 85.5 58.5 85 56 83.5Z", "#d63a66", 1.6)}
    ${line("M72.5 83.5L74.5 82", 1.6)}
    ${line("M47 54C45 24 85 24 85 56", 3, "#1b1d20")}
    ${fill("M82 52H91V66H82Z", "#202226", 1.8)}
    ${line("M86 65Q86 84 76 88", 2.2, "#1b1d20")}${fill("M72 88a3 2.8 0 1 0 6 0a3 2.8 0 1 0 -6 0", "#151515", 1.4)}
    ${flat("M53 95Q64 103 75 95L75 90Q64 99 53 90Z", deep, 0.55)}${line("M50 66Q53 69 56.5 69.5M78 66Q75 69 71.5 69.5", 1.2, "#7a4628")}
  `);
}

const PORTRAITS = { dispatch: sal, arm: dre, service: tasha };
const cache = {};
export function faceSvg(role) {
  const draw = PORTRAITS[role] ?? sal;
  return (cache[role] ??= draw());
}
