import * as THREE from "three";

// The Ally Waste bin residents set out on collection night: a 13-gallon
// household can with a fitted lid. Match these to the reference photo.
// Colours and centerY apply at runtime; a change to the logo widths or
// showWordmark needs `node tools/bin-logo.mjs` to redraw the mask.
export const BIN = {
  body: "#2b2f2c",
  lid: "#232724",
  roughness: 0.72,
  logo: {
    mark: "#7eb141",
    wordmark: "#e4e8e0",
    showWordmark: true,
    // Fractions of the bin's width, and of the body's height for the centre.
    markWidth: 1 / 3,
    wordmarkWidth: 0.62,
    centerY: 0.6,
  },
};

// Real size in metres, scaled into game units to sit in the bag's old
// footprint: about 0.84 wide, 1.3 tall, inside the 0.54 service ring.
const SCALE = 2.1;
const WIDTH = 0.4,
  DEPTH = 0.3,
  RADIUS = 0.05,
  BODY_TOP = 0.548;
// The walkway's top face is at y 0.035 in game units; the base sinks a hair
// into it so the rim of the base never flickers against the paving.
const GROUND = 0.031;
const CORNER_STEPS = 3;

// [height, inset from the lid outline]. Each pair of rings is one band.
const BODY = [
  [0, 0.032],
  [0.014, 0.02],
  [BODY_TOP, 0],
];
const LID = [
  [BODY_TOP, -0.008],
  [0.588, -0.008],
  [0.596, 0.006],
  [0.614, 0.055],
  [0.621, 0.115],
];
const HANDLE = { width: 0.15, depth: 0.026, height: 0.013 };

function ring(y, inset) {
  const a = WIDTH / 2 - inset,
    b = DEPTH / 2 - inset,
    r = Math.max(0.012, RADIUS - inset);
  const points = [];
  for (let q = 0; q < 4; q++) {
    const cx = (q === 0 || q === 3 ? 1 : -1) * (a - r),
      cz = (q < 2 ? 1 : -1) * (b - r);
    for (let k = 0; k <= CORNER_STEPS; k++) {
      const theta = ((q + k / CORNER_STEPS) * Math.PI) / 2;
      points.push({
        p: new THREE.Vector3(cx + r * Math.cos(theta), y, cz + r * Math.sin(theta)),
        tangent: new THREE.Vector3(-Math.sin(theta), 0, Math.cos(theta)),
      });
    }
  }
  return points;
}

// The only flat span facing +z runs from the last point of the first corner
// to the first point of the second.
const FRONT = CORNER_STEPS;

export function binGeometry() {
  const position = [],
    normal = [],
    uv = [],
    color = [];
  const body = new THREE.Color(BIN.body),
    lid = new THREE.Color(BIN.lid);
  const { logo } = BIN;
  const span = WIDTH - 2 * RADIUS;
  const logoCenter = logo.centerY * BODY_TOP;
  const tri = (verts, c, uvs = null) => {
    for (let i = 0; i < 3; i++) {
      const [p, n] = verts[i];
      position.push(p.x, p.y, p.z);
      normal.push(n.x, n.y, n.z);
      color.push(c.r, c.g, c.b);
      if (uvs) uv.push(...uvs[i]);
      else uv.push(0, 0);
    }
  };
  const planar = (p) => [
    0.5 + p.x / span,
    0.5 + (p.y - logoCenter) / span,
  ];
  const loft = (profile, c, logoBand = -1) => {
    const rings = profile.map(([y, inset]) => ring(y, inset));
    for (let band = 0; band < rings.length - 1; band++) {
      const lower = rings[band],
        upper = rings[band + 1];
      const normals = lower.map((v, i) =>
        new THREE.Vector3()
          .subVectors(upper[i].p, v.p)
          .cross(v.tangent)
          .normalize(),
      );
      for (let i = 0; i < lower.length; i++) {
        const j = (i + 1) % lower.length;
        const a = [lower[i].p, normals[i]],
          b = [lower[j].p, normals[j]],
          cU = [upper[j].p, normals[j]],
          d = [upper[i].p, normals[i]];
        const uvs =
          band === logoBand && i === FRONT
            ? [a, b, cU, d].map(([p]) => planar(p))
            : null;
        tri([a, cU, b], c, uvs && [uvs[0], uvs[2], uvs[1]]);
        tri([a, d, cU], c, uvs && [uvs[0], uvs[3], uvs[2]]);
      }
    }
    return rings;
  };
  const cap = (points, up, c) => {
    const n = new THREE.Vector3(0, up ? 1 : -1, 0);
    for (let i = 1; i < points.length - 1; i++) {
      const order = up
        ? [points[0], points[i + 1], points[i]]
        : [points[0], points[i], points[i + 1]];
      tri(order.map((v) => [v.p, n]), c);
    }
  };
  const bodyRings = loft(BODY, body, 1);
  cap(bodyRings[0], false, body);
  const lidRings = loft(LID, lid);
  cap(lidRings.at(-1), true, lid);
  const top = LID.at(-1)[0];
  const h = HANDLE,
    x = h.width / 2,
    z0 = -h.depth / 2,
    z1 = h.depth / 2;
  const v = (px, py, pz) => new THREE.Vector3(px, py, pz);
  const quad = (p0, p1, p2, p3, n) => {
    tri([[p0, n], [p1, n], [p2, n]], lid);
    tri([[p0, n], [p2, n], [p3, n]], lid);
  };
  const y1 = top + h.height;
  quad(v(-x, y1, z1), v(x, y1, z1), v(x, y1, z0), v(-x, y1, z0), v(0, 1, 0));
  quad(v(-x, top, z1), v(x, top, z1), v(x, y1, z1), v(-x, y1, z1), v(0, 0, 1));
  quad(v(x, top, z0), v(-x, top, z0), v(-x, y1, z0), v(x, y1, z0), v(0, 0, -1));
  quad(v(x, top, z1), v(x, top, z0), v(x, y1, z0), v(x, y1, z1), v(1, 0, 0));
  quad(v(-x, top, z0), v(-x, top, z1), v(-x, y1, z1), v(-x, y1, z0), v(-1, 0, 0));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  geometry.scale(SCALE, SCALE, SCALE);
  geometry.translate(0, GROUND, 0);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

// The logo texture is a mask, not colour: red is the leaf mark, green the
// wordmark. The shader mixes the brand colours over the vertex colour, so
// BIN stays the only place to change them. tools/bin-logo.mjs draws the mask
// from this layout; the texture spans the flat front face edge to edge.
export const LOGO_SIZE = 256;

// Pixel boxes for each part, given each mask's width / height.
export function logoLayout(aspect) {
  const { logo } = BIN;
  const px = (fraction) => (fraction * WIDTH * LOGO_SIZE) / (WIDTH - 2 * RADIUS);
  const markW = px(logo.markWidth),
    markH = markW / aspect.mark,
    wordW = px(logo.wordmarkWidth),
    wordH = wordW / aspect.wordmark,
    gap = markH * 0.16,
    total = markH + (logo.showWordmark ? gap + wordH : 0),
    top = (LOGO_SIZE - total) / 2;
  const box = (w, h, y) => ({
    x: Math.round((LOGO_SIZE - w) / 2),
    y: Math.round(y),
    w: Math.round(w),
    h: Math.round(h),
  });
  return {
    mark: box(markW, markH, top),
    wordmark: logo.showWordmark ? box(wordW, wordH, top + markH + gap) : null,
  };
}

export function createBin() {
  let loaded;
  // A missing mask leaves a plain bin rather than holding up Play.
  const ready = new Promise((resolve) => (loaded = resolve));
  const mask = new THREE.TextureLoader().load(
    "/assets/textures/bin-logo.png",
    loaded,
    undefined,
    loaded,
  );
  mask.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: BIN.roughness,
    // Assigned so three compiles in the UV varying; the shader below reads
    // it as a mask instead of multiplying it in as colour.
    map: mask,
  });
  const uniforms = {
    markColor: { value: new THREE.Color(BIN.logo.mark) },
    wordColor: { value: new THREE.Color(BIN.logo.wordmark) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform vec3 markColor;\nuniform vec3 wordColor;",
      )
      .replace("#include <map_fragment>", "")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec2 logo = texture2D(map, vMapUv).rg;
        diffuseColor.rgb = mix(mix(diffuseColor.rgb, markColor, logo.r), wordColor, logo.g);`,
      );
  };
  const mesh = new THREE.Mesh(binGeometry(), material);
  mesh.castShadow = mesh.receiveShadow = true;
  const bin = new THREE.Group();
  bin.name = "Ally Waste bin";
  bin.add(mesh);
  return { bin, ready };
}
