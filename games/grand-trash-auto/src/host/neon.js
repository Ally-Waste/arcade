// Neon shop signs and lit billboards for the mid-rise and high-rise
// streets. Every business here is made up, apart from Ally Waste's own
// board. A sign is a picture of glowing tubes on a dark panel; after dark
// it is drawn brighter than white, so the glow pass blooms it and the wet
// road picks it up.

import * as THREE from "three";
import { dimmer } from "./fx.js";

export const NEON = { green: "#a0ff28", magenta: "#ff2bd6", cyan: "#19e3ff" };
// [name, tube colour]
export const NEON_SHOPS = [
  ["NEON NOODLE", "magenta"], ["MIRA RAMEN", "cyan"], ["VOLT ARCADE", "green"], ["LUNA LAUNDRY", "cyan"],
  ["PIXEL PAWN", "magenta"], ["BYTE CAFE", "green"], ["OKO SUSHI", "magenta"], ["24H MART", "green"],
  ["NITRO GARAGE", "cyan"], ["KARAOKE NOVA", "magenta"], ["HOTEL ORBIT", "cyan"], ["CLUB HALO", "magenta"],
  ["ZERO BAR", "green"], ["MIDNIGHT DINER", "cyan"], ["DRIFT TYRES", "green"], ["GLOW NAILS", "magenta"],
];
export const NEON_BLADES = [["RAMEN", "magenta"], ["ARCADE", "green"], ["HOTEL", "cyan"], ["BAR", "magenta"], ["KARAOKE", "cyan"], ["OPEN 24H", "green"], ["DINER", "magenta"], ["SUSHI", "cyan"], ["TYRES", "green"]];
// [headline, small print, background, ink, accent]
export const BILLBOARDS = [
  ["ALLY", "NIGHT SHIFT. CLEAN STREETS.", "#0d140a", "#ffffff", NEON.green],
  ["NOVA COLA", "TASTE THE NIGHT", "#2a0620", "#ffffff", NEON.magenta],
  ["ORBIT MOBILE", "SIGNAL ON EVERY STREET", "#03202a", "#ffffff", NEON.cyan],
  ["DRIFT ENERGY", "STAY SHARP TILL SUNRISE", "#101a04", "#ffffff", NEON.green],
  ["HALO FM 99.9", "THE CITY AFTER DARK", "#1f0a2e", "#ffffff", NEON.magenta],
];

let allyLogo = null; // the white Ally Waste wordmark, once it has loaded
export function setAllyLogo(img) {
  allyLogo = img;
}

function texture(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function rounded(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

// Tubes: a wide soft glow in the colour, then the bright core.
function tubes(g, colour, draw) {
  g.lineJoin = g.lineCap = "round";
  g.shadowColor = colour;
  for (const [blur, ink] of [[30, colour], [14, colour], [0, "#ffffff"]]) {
    g.globalAlpha = blur ? 1 : 0.55; // the white core is thin: the tube keeps its colour
    g.shadowBlur = blur;
    draw(ink, blur === 0);
  }
  g.shadowBlur = 0;
  g.globalAlpha = 1;
}

// Draw one sign's tubes: a framed dark panel, the name across it (or down
// it, for a blade sign that hangs off the wall).
function drawSign(g, W, H, text, colour) {
  const upright = H > W;
  g.fillStyle = "rgb(7,9,13)";
  rounded(g, 4, 4, W - 8, H - 8, 18);
  g.fill();
  tubes(g, colour, (ink, core) => {
    g.strokeStyle = ink;
    g.lineWidth = core ? 3 : 6;
    rounded(g, 14, 14, W - 28, H - 28, 12);
    g.stroke();
  });
  g.textAlign = "center";
  g.textBaseline = "middle";
  tubes(g, colour, (ink, core) => {
    g.fillStyle = core ? "#ffffff" : ink;
    if (upright) {
      const step = Math.min(92, (H - 70) / text.length);
      g.font = `800 ${Math.min(84, step * 1.05)}px Geist, system-ui, sans-serif`;
      [...text].forEach((ch, i) => g.fillText(ch, W / 2, H / 2 + (i - (text.length - 1) / 2) * step + 4, W - 50));
    } else {
      g.font = "italic 800 84px Geist, system-ui, sans-serif";
      g.fillText(text, W / 2, H / 2 + 6, W - 70);
    }
  });
}

function drawBoard(g, W, H, [head, small, bg, ink, accent]) {
  const wash = g.createLinearGradient(0, 0, W, H);
  wash.addColorStop(0, bg);
  wash.addColorStop(1, "#050608");
  g.fillStyle = wash;
  g.fillRect(0, 0, W, H);
  // A slash of the accent colour across the corner, as on the HUD.
  g.fillStyle = accent;
  g.globalAlpha = 0.9;
  g.beginPath();
  g.moveTo(W * 0.74, 0);
  g.lineTo(W, 0);
  g.lineTo(W, H * 0.42);
  g.fill();
  g.globalAlpha = 1;
  g.textAlign = "left";
  g.textBaseline = "middle";
  g.fillStyle = ink;
  if (head === "ALLY" && allyLogo) {
    const lw = W * 0.72;
    g.drawImage(allyLogo, 44, H * 0.2, lw, (lw * 178) / 955);
  } else {
    g.font = "italic 800 104px Geist, system-ui, sans-serif";
    g.fillText(head === "ALLY" ? "ALLY WASTE" : head, 44, H * 0.38, W - 150);
  }
  g.fillStyle = accent;
  g.font = "700 44px Geist, system-ui, sans-serif";
  g.fillText(small, 46, H * 0.74, W - 90);
  g.strokeStyle = accent;
  g.lineWidth = 10;
  g.strokeRect(5, 5, W - 10, H - 10);
}

// Every sign in town is painted once onto two sheets (the neon, the
// billboards), so a whole street of them is a couple of things to draw.
// Each kind has its cell size on the sheet and a way to find a cell.
const SHEET = { shop: [640, 160], blade: [160, 640], board: [768, 384] };
const cellOf = {
  shop: (i) => [(i % 3) * 680 + 4, Math.floor(i / 3) * 166 + 2],
  blade: (i) => [i * 170 + 4, 1010],
  board: (i) => [(i % 2) * 768, Math.floor(i / 2) * 384],
};
const SIZE = { shop: [2048, 2048], blade: [2048, 2048], board: [1536, 1152] };
let sheets = null;
function paint() {
  const cells = (g, kind, list, draw) => list.forEach((item, i) => {
    const [x, y] = cellOf[kind](i);
    const [W, H] = SHEET[kind];
    g.save();
    g.translate(x, y);
    g.beginPath();
    g.rect(0, 0, W, H);
    g.clip();
    draw(g, W, H, item);
    g.restore();
  });
  const neon = texture(2048, 2048, (g) => {
    cells(g, "shop", NEON_SHOPS, (c, W, H, [text, tint]) => drawSign(c, W, H, text, NEON[tint]));
    cells(g, "blade", NEON_BLADES, (c, W, H, [text, tint]) => drawSign(c, W, H, text, NEON[tint]));
  });
  const boards = texture(1536, 1152, (g) => cells(g, "board", BILLBOARDS, drawBoard));
  const tubesMat = dimmer(new THREE.MeshBasicMaterial({ map: neon, alphaTest: 0.5 }), 0.5, 1.45);
  const boardMat = dimmer(new THREE.MeshBasicMaterial({ map: boards }), 0.8, 1.12);
  sheets = { shop: tubesMat, blade: tubesMat, board: boardMat };
}

// The i-th sign of a kind ("shop", "blade" or "board"), w x h metres. The
// street's signs are folded into one mesh once it is laid out.
export function signMesh(kind, i, w, h) {
  if (!sheets) paint();
  const [x, y] = cellOf[kind](i);
  const [W, H] = SHEET[kind];
  const [SW, SH] = SIZE[kind];
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, (x + uv.getX(k) * W) / SW, 1 - (y + (1 - uv.getY(k)) * H) / SH);
  const mesh = new THREE.Mesh(geo, sheets[kind]);
  mesh.userData.merged = true; // its geometry is its own, and goes with the street
  return mesh;
}
