"""Street trees: a bent, tapering trunk with boughs, and a crown made of a
few hundred leaf cards over a dark core, so the outline is leaves rather
than a ball. Also paints the leaf texture the cards use (four sprigs in a
2 x 2 sheet) to public/assets/tex/leaves.png.

Run with:  blender -b -P tools/blender/build_trees.py
"""

import math
import os
import struct
import sys
import zlib

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from kit import Kit  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..", "..", "public", "assets")
OUT = os.path.join(ROOT, "models", "built")


def norm(v):
    n = math.sqrt(sum(c * c for c in v)) or 1
    return tuple(c / n for c in v)


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def limb(k, path, r0, r1, sides=8):
    """A tube along a list of points, tapering from r0 to r1."""
    verts, faces, uvs = k._part("bark")
    n = len(verts)
    for i, p in enumerate(path):
        d = norm(tuple(b - a for a, b in zip(path[max(0, i - 1)], path[min(len(path) - 1, i + 1)])))
        u = norm(cross(d, (0.3, 0.9, 0.1) if abs(d[2]) > 0.9 else (0, 0, 1)))
        v = cross(d, u)
        r = r0 + (r1 - r0) * i / (len(path) - 1)
        for j in range(sides):
            a = 2 * math.pi * j / sides
            verts.append(tuple(p[c] + r * (math.cos(a) * u[c] + math.sin(a) * v[c]) for c in range(3)))
    for i in range(len(path) - 1):
        for j in range(sides):
            m = (j + 1) % sides
            faces.append((n + i * sides + j, n + i * sides + m, n + (i + 1) * sides + m, n + (i + 1) * sides + j))
            uvs.append([(j / sides, i), (m / sides, i), (m / sides, i + 1), (j / sides, i + 1)])


def blob(k, mat, c, r, squash=0.8):
    """A rough ball of dark leaves at the heart of a bough."""
    rings, segs = 5, 8
    pts = []
    for i in range(rings + 1):
        t = math.pi * i / rings
        for j in range(segs):
            a = 2 * math.pi * j / segs
            w = r * (0.85 + 0.3 * k.rnd.random())
            pts.append((c[0] + w * math.sin(t) * math.cos(a), c[1] + w * math.sin(t) * math.sin(a), c[2] + w * squash * math.cos(t)))
    for i in range(rings):
        for j in range(segs):
            m = (j + 1) % segs
            quad = [pts[i * segs + j], pts[(i + 1) * segs + j], pts[(i + 1) * segs + m], pts[i * segs + m]]
            k.raw(mat, quad, [(0, 0), (1, 0), (1, 1), (0, 1)], [norm(tuple(p[x] - c[x] for x in range(3))) for p in quad])


def tree(name, seed, height, spread, trunk, cards, squash=0.8):
    k = Kit(seed)
    r = k.rnd
    # Trunk: a few leaning steps up to where the crown starts.
    fork = height * trunk
    path, x, y = [(0, 0, -0.1)], 0, 0
    for i in range(1, 6):
        x += (r.random() - 0.5) * 0.22
        y += (r.random() - 0.5) * 0.22
        path.append((x, y, fork * i / 5))
    limb(k, [(0, 0, -0.1), (0, 0, 0.12)], 0.36, 0.22)  # root flare
    limb(k, path, 0.21, 0.13)
    top = path[-1]
    centre = (top[0], top[1], fork + (height - fork) * 0.5)
    crown_h = (height - fork) / 2

    # Boughs, each ending in a clump of leaves.
    clumps = []
    n = 7
    for i in range(n):
        a = 2 * math.pi * i / n + r.random() * 0.6
        lift = 0.15 + 0.85 * r.random() if i else 1.0
        out = spread * (0.75 if i else 0.0) * (0.7 + 0.3 * r.random()) * math.sqrt(1 - (lift * 0.75) ** 2)
        end = (top[0] + out * math.cos(a), top[1] + out * math.sin(a), fork + (height - fork) * (0.25 + 0.55 * lift))
        mid = tuple(top[c] + (end[c] - top[c]) * 0.5 + (0.25 if c == 2 else 0) for c in range(3))
        limb(k, [top, mid, end], 0.1, 0.03, 6)
        size = spread * (0.5 + 0.14 * r.random())
        clumps.append((end, size))
        blob(k, "leaf_core", end, size * 0.66, squash)

    for i in range(cards):
        c, size = clumps[i % len(clumps)]
        # A direction on the ball, favouring the top and sides over the underside.
        while True:
            d = norm((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 1)))
            if d[2] > -0.45 or r.random() < 0.25:
                break
        reach = size * (0.72 + 0.33 * r.random())
        p = (c[0] + d[0] * reach, c[1] + d[1] * reach, c[2] + d[2] * reach * squash)
        face = norm((d[0] + r.gauss(0, 0.5), d[1] + r.gauss(0, 0.5), d[2] + r.gauss(0, 0.5)))
        u = norm(cross(face, (0, 0, 1) if abs(face[2]) < 0.9 else (1, 0, 0)))
        v = cross(face, u)
        roll = r.random() * math.tau
        u, v = (
            tuple(math.cos(roll) * u[x] + math.sin(roll) * v[x] for x in range(3)),
            tuple(-math.sin(roll) * u[x] + math.cos(roll) * v[x] for x in range(3)),
        )
        s = (0.55 + 0.3 * r.random()) * min(1.25, spread / 2.2)
        quad = [tuple(p[x] + s * (a * u[x] + b * v[x]) for x in range(3)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        cell = r.randrange(4)
        u0, v0 = (cell % 2) * 0.5, (cell // 2) * 0.5
        # Light the card as part of the whole crown, not as a flat square.
        soft = [norm((q[0] - centre[0], q[1] - centre[1], (q[2] - centre[2]) / max(0.5, crown_h / spread) + 0.6 * spread)) for q in quad]
        k.raw("leaves", quad, [(u0, v0), (u0 + 0.5, v0), (u0 + 0.5, v0 + 0.5), (u0, v0 + 0.5)], soft)
    k.export(os.path.join(OUT, f"{name}.glb"), smooth={"bark"})


def leaf_sheet(path, size=512, seed=11):
    """Four sprigs of leaves, with see-through gaps and a green surround so
    the edges do not go dark when the texture is shrunk."""
    rnd = np.random.default_rng(seed)
    rgb = np.zeros((size, size, 3), np.float32)
    rgb[:] = (52, 82, 34)
    alpha = np.zeros((size, size), np.float32)
    half = size // 2
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    for cell in range(4):
        cx, cy = (cell % 2) * half + half / 2, (cell // 2) * half + half / 2
        for i in range(120):
            # Leaves radiate from the middle of the sprig and thin out at its edge.
            a = rnd.uniform(0, math.tau)
            d = half * 0.42 * math.sqrt(rnd.uniform(0, 1))
            lx, ly = cx + d * math.cos(a), cy + d * math.sin(a)
            turn = a + rnd.normal(0, 0.7)
            length, width = rnd.uniform(15, 25), rnd.uniform(6, 10)
            dx, dy = xx - lx, yy - ly
            along = dx * math.cos(turn) + dy * math.sin(turn)
            across = -dx * math.sin(turn) + dy * math.cos(turn)
            taper = np.clip(1 - (along / length) ** 2, 0, 1)
            inside = (np.abs(along) < length) & (np.abs(across) < width * taper)
            shade = rnd.uniform(0.6, 1.25) * (0.75 + 0.5 * i / 120)
            tint = np.array([58 + rnd.uniform(-10, 26), 96 + rnd.uniform(-14, 22), 38 + rnd.uniform(-8, 10)]) * shade
            vein = np.abs(across) < 0.7
            rgb[inside] = tint
            rgb[inside & vein] = tint * 1.18
            alpha[inside] = 1
    img = np.dstack([np.clip(rgb, 0, 255), alpha * 255]).astype(np.uint8)[::-1]
    rows = b"".join(b"\x00" + row.tobytes() for row in img)

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))
    print("wrote", path)


leaf_sheet(os.path.join(ROOT, "tex", "leaves.png"))
tree("tree_a", 21, 7.2, 2.5, 0.38, 340)
tree("tree_b", 22, 6.0, 2.9, 0.36, 380, squash=0.7)
tree("tree_c", 23, 9.0, 2.2, 0.34, 360, squash=1.05)
