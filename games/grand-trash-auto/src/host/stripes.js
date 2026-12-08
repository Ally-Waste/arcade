// Painted lines on the ground: kerb lines, the double yellow, stop lines and
// parking bays. A line 12 cm wide is thinner than a pixel from mid-distance,
// so drawn as plain geometry it breaks into dots that crawl as the camera
// moves. These are kept at least MIN_PX wide on screen and faded by the same
// amount, which is what the line would look like averaged over its pixel:
// solid and steady at any distance.

import * as THREE from "three";

const MIN_PX = 1.6; // drawing-buffer pixels
export const stripeRes = { value: new THREE.Vector2(1, 1) }; // drawing-buffer size, set on resize

const mats = new Map();
function stripeMaterial(color) {
  if (mats.has(color)) return mats.get(color);
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, transparent: true, depthWrite: false });
  m.onBeforeCompile = (s) => {
    s.uniforms.uRes = stripeRes;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aAcross;\nattribute float aSide;\nuniform vec2 uRes;\nvarying float vStripe;")
      .replace(
        "#include <begin_vertex>",
        `vec3 centre = position - aSide * aAcross;
        vec4 e0 = projectionMatrix * modelViewMatrix * vec4(centre + aAcross, 1.0);
        vec4 e1 = projectionMatrix * modelViewMatrix * vec4(centre - aAcross, 1.0);
        float grow = 1.0;
        if (e0.w > 0.0 && e1.w > 0.0) {
          float px = length((e0.xy / e0.w - e1.xy / e1.w) * uRes * 0.5);
          grow = clamp(${MIN_PX.toFixed(2)} / max(px, 1e-4), 1.0, 16.0);
        }
        vStripe = 1.0 / grow;
        vec3 transformed = centre + aSide * aAcross * grow;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vStripe;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.a *= vStripe;");
  };
  mats.set(color, m);
  return m;
}

// Collects a street's lines of one colour, then makes them one mesh.
// Rectangles are given in the street's frame, as `at` takes them: across the
// street (x), along it (s) and height (y); w is the size across, l along.
export class Stripes {
  constructor(color) {
    this.color = color;
    this.rects = [];
  }

  add(x, s, y, w, l) {
    this.rects.push([x, s, y, w, l]);
  }

  mesh() {
    if (!this.rects.length) return null;
    const pos = [], across = [], side = [], normal = [], index = [];
    this.rects.forEach(([x, s, y, w, l], i) => {
      // The narrow side is the one that gets held at a pixel.
      const narrowX = w <= l;
      const hw = w / 2, hl = l / 2;
      const a = narrowX ? [hw, 0, 0] : [0, 0, hl];
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (const [cx, cs] of corners) {
        pos.push(x + cx * hw, y, -(s + cs * hl));
        across.push(...a);
        side.push(narrowX ? cx : -cs);
        normal.push(0, 1, 0);
      }
      const b = i * 4;
      index.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute("aAcross", new THREE.Float32BufferAttribute(across, 3));
    g.setAttribute("aSide", new THREE.Float32BufferAttribute(side, 1));
    g.setIndex(index);
    const m = new THREE.Mesh(g, stripeMaterial(this.color));
    m.receiveShadow = true;
    m.frustumCulled = false; // lines grow in the vertex shader; the street's own culling is enough
    m.userData.merged = true; // its geometry is its own
    return m;
  }
}
