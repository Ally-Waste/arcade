// The facade atlas: one cell per style, one bay wide and one floor tall, upper floors in the top half and the
// ground floor in the bottom half. Pixels are weights the building shader mixes: red wall, green trim, blue glass.
import * as THREE from "three";
import { ATLAS_CELLS, STYLES } from "./look.js";

const S = 128;

export function facadeAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = S * ATLAS_CELLS;
  canvas.height = S * 2;
  const ctx = canvas.getContext("2d");
  for (const [name, style] of Object.entries(STYLES)) {
    for (const [row, ground] of [[0, false], [1, true]]) {
      ctx.save();
      ctx.translate(style.cell * S, row * S);
      ctx.beginPath();
      ctx.rect(0, 0, S, S);
      ctx.clip();
      const pen = createPen(ctx);
      (PAINTERS[name] ?? PAINTERS.plain)(pen, ground);
      ctx.restore();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 8;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
}

// Drawing with weights: wall(shade), trim(amount), glass(amount), or a mix.
function createPen(ctx) {
  const fill = (r, g, b) => (ctx.fillStyle = `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`);
  return {
    wall(x, y, w, h, shade = 1) {
      fill(shade, 0, 0);
      ctx.fillRect(x, y, w, h);
    },
    trim(x, y, w, h, amount = 1) {
      fill(0, amount, 0);
      ctx.fillRect(x, y, w, h);
    },
    glass(x, y, w, h, amount = 1, shade = 0) {
      fill(shade, 0, amount);
      ctx.fillRect(x, y, w, h);
    },
    dark(x, y, w, h, v = 0.12) {
      fill(v, 0, 0);
      ctx.fillRect(x, y, w, h);
    },
    arch(x, y, w, h, kind) {
      const r = w / 2;
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      ctx.lineTo(x, y + r);
      ctx.arc(x + r, y + r, r, Math.PI, 0);
      ctx.lineTo(x + w, y + h);
      ctx.closePath();
      if (kind === "glass") fill(0, 0, 1);
      else if (kind === "trim") fill(0, 1, 0);
      else fill(0.2, 0, 0);
      ctx.fill();
    },
    lancet(x, y, w, h) {
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      ctx.lineTo(x, y + w);
      ctx.quadraticCurveTo(x, y, x + w / 2, y - w * 0.2);
      ctx.quadraticCurveTo(x + w, y, x + w, y + w);
      ctx.lineTo(x + w, y + h);
      ctx.closePath();
      fill(0, 0, 1);
      ctx.fill();
    },
    circle(cx, cy, r, kind, amount = 1) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      if (kind === "trim") fill(0, amount, 0);
      else if (kind === "glass") fill(0, 0, amount);
      else fill(amount, 0, 0);
      ctx.fill();
    },
    line(x0, y0, x1, y1, width, v = 0.1) {
      ctx.strokeStyle = `rgb(${Math.round(v * 255)},0,0)`;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    },
  };
}

// A window: a trim frame, glass, a dark reveal along the top and left where the frame shades it.
function pane(p, x, y, w, h, frame = 5, { muntins = 0, sill = true } = {}) {
  p.trim(x - frame, y - frame, w + 2 * frame, h + 2 * frame);
  p.glass(x, y, w, h);
  p.dark(x, y, w, 4, 0.05);
  p.dark(x, y, 3, h, 0.05);
  for (let k = 1; k <= muntins; k++) p.trim(x, y + (h * k) / (muntins + 1) - 1.5, w, 3);
  if (sill) p.trim(x - frame - 4, y + h + frame, w + 2 * frame + 8, 5);
}

function storefront(p, { awning = true } = {}) {
  p.wall(0, 0, S, S);
  p.glass(12, 34, S - 24, S - 40);
  p.trim(12, 34, S - 24, 4);
  p.trim(S / 2 - 2, 34, 4, S - 40);
  p.dark(12, S - 8, S - 24, 8, 0.25);
  if (awning) {
    p.trim(6, 14, S - 12, 16);
    p.dark(6, 30, S - 12, 4, 0.2);
  }
}

const PAINTERS = {
  glass(p, ground) {
    p.glass(0, 0, S, S, 1, 0);
    for (let x = 0; x < S; x += 32) p.trim(x, 0, 3, S, 0.75);
    if (ground) {
      p.trim(0, 0, S, 10, 0.9);
      p.dark(0, 10, S, 4, 0.1);
      p.trim(0, S - 6, S, 6, 0.9);
    } else {
      p.trim(0, S - 14, S, 14, 0.55);
      p.dark(0, S - 16, S, 2, 0.05);
    }
  },
  ribbon(p, ground) {
    if (ground) return storefront(p, { awning: false });
    p.wall(0, 0, S, S);
    p.glass(0, 18, S, 62);
    p.dark(0, 18, S, 4, 0.06);
    for (let x = 0; x < S; x += 64) p.trim(x, 18, 4, 62, 0.8);
    p.wall(0, 80, S, 4, 0.82);
    for (let y = 92; y < S; y += 12) p.wall(0, y, S, 1, 0.92);
  },
  stone(p, ground) {
    p.wall(0, 0, S, S);
    if (ground) {
      for (let y = 40; y < S; y += 16) p.wall(0, y, S, 2, 0.86);
      p.arch(22, 30, 84, 98, "dark");
      p.arch(28, 36, 72, 92, "glass");
      p.trim(0, 0, S, 12);
      p.dark(0, 12, S, 3, 0.3);
      return;
    }
    p.trim(38, 14, 52, 8);
    pane(p, 44, 28, 40, 70, 4, { muntins: 1 });
    p.wall(0, S - 2, S, 2, 0.9);
  },
  loft(p, ground) {
    p.wall(0, 0, S, S);
    for (let y = 2; y < S; y += 6) p.wall(0, y, S, 1, 0.84);
    for (let y = 2; y < S; y += 12) for (let x = (y / 6) % 2 ? 0 : 6; x < S; x += 12) p.wall(x, y - 6, 1, 6, 0.88);
    if (ground) {
      p.trim(18, 30, 92, 98, 0.85);
      for (let y = 36; y < S; y += 7) p.wall(18, y, 92, 1, 0.35);
      p.trim(10, 22, 108, 8);
      return;
    }
    p.trim(14, 16, 100, 4);
    p.glass(18, 22, 92, 78);
    for (let x = 18; x <= 110; x += 23) p.dark(x - 1.5, 22, 3, 78, 0.2);
    for (let y = 22; y <= 100; y += 26) p.dark(18, y - 1.5, 92, 3, 0.2);
    p.trim(12, 102, 104, 7);
  },
  victorian(p, ground) {
    p.wall(0, 0, S, S);
    for (let y = 4; y < S; y += 8) p.wall(0, y, S, 2, 0.88);
    if (ground) {
      p.trim(16, 44, 96, 84, 0.95);
      for (let y = 54; y < S; y += 18) p.wall(22, y, 84, 2, 0.6);
      p.trim(10, 34, 108, 8);
      p.dark(10, 42, 108, 3, 0.3);
      return;
    }
    p.trim(6, 0, S - 12, 7);
    p.trim(34, 10, 60, 10);
    p.dark(34, 20, 60, 2, 0.3);
    pane(p, 42, 28, 44, 76, 6, { muntins: 1 });
    p.trim(4, 0, 6, S, 0.9);
    p.trim(S - 10, 0, 6, S, 0.9);
  },
  apartment(p, ground) {
    p.wall(0, 0, S, S);
    if (ground) {
      p.wall(0, 0, S, S, 0.95);
      pane(p, 20, 40, 34, 58, 5, { sill: false });
      p.trim(70, 36, 42, 92);
      p.glass(76, 44, 30, 84, 0.8);
      p.trim(0, 18, S, 8);
      return;
    }
    pane(p, 20, 26, 32, 70, 5, { muntins: 1 });
    pane(p, 76, 26, 32, 70, 5, { muntins: 1 });
  },
  chinatown(p, ground) {
    p.wall(0, 0, S, S);
    if (ground) {
      p.trim(0, 4, S, 22);
      p.dark(0, 26, S, 3, 0.2);
      p.glass(14, 36, S - 28, 84);
      p.trim(S / 2 - 2, 36, 4, 84);
      return;
    }
    pane(p, 26, 16, 76, 64, 4, { sill: false });
    p.trim(S / 2 - 2, 16, 4, 64);
    p.trim(14, 86, 100, 6);
    for (let x = 16; x < 114; x += 9) p.trim(x, 92, 3, 22);
    p.trim(14, 112, 100, 5);
    p.dark(14, 117, 100, 4, 0.35);
  },
  plain(p, ground) {
    p.wall(0, 0, S, S);
    if (ground) {
      p.trim(14, 28, 100, 100, 0.85);
      for (let y = 34; y < S; y += 8) p.wall(14, y, 100, 1, 0.4);
      return;
    }
    pane(p, 46, 34, 36, 44, 4);
  },
  pyramid(p) {
    p.wall(0, 0, S, S);
    for (const x of [14, 78]) {
      p.dark(x - 4, 24, 44, 72, 0.6);
      p.glass(x, 28, 36, 64);
      p.dark(x, 28, 36, 6, 0.05);
    }
  },
  salesforce(p, ground) {
    p.glass(0, 0, S, S, 0.95, 0.1);
    for (let x = 0; x < S; x += 32) p.trim(x, 0, 7, S, 0.85);
    p.trim(0, S - 6, S, 6, 0.45);
    if (ground) p.trim(0, 0, S, 18, 0.9);
  },
  ferry(p, ground) {
    p.wall(0, 0, S, S);
    if (ground) {
      p.arch(14, 16, 100, 112, "dark");
      p.arch(22, 26, 84, 102, "glass");
      p.trim(0, 0, S, 8);
      return;
    }
    p.trim(0, S - 10, S, 10);
    p.arch(36, 22, 56, 82, "trim");
    p.arch(42, 28, 44, 76, "glass");
  },
  cathedral(p) {
    p.wall(0, 0, S, S);
    for (let y = 8; y < S; y += 16) p.wall(0, y, S, 1, 0.9);
    p.dark(44, 14, 40, 114, 0.5);
    p.lancet(48, 20, 32, 108);
    p.trim(62, 20, 4, 108, 0.8);
  },
  clock(p) {
    p.wall(0, 0, S, S);
    p.circle(64, 64, 56, "trim", 0.6);
    p.circle(64, 64, 50, "trim", 1);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      p.line(64 + Math.cos(a) * 42, 64 + Math.sin(a) * 42, 64 + Math.cos(a) * 47, 64 + Math.sin(a) * 47, 4);
    }
    p.line(64, 64, 64, 28, 5);
    p.line(64, 64, 88, 74, 5);
  },
};
