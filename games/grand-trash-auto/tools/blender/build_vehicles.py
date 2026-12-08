"""The Ally pickup, its wheel and the three dump trailers.

Blender is Z-up; the truck's nose points along +Y and the game turns that
into its own forward. The truck sits on the ground at the origin, the wheel
is centred on its axle (which runs along X), and each trailer is centred on
the middle of its bed. Wheels, the door mark, the loader arms and the
beacon are added by the game, which also owns the named materials.

Run with:  blender -b -P tools/blender/build_vehicles.py
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from kit import Kit  # noqa: E402

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "public", "assets", "models", "built")

ROUND = {"paint_white": 0.1, "paint_green": 0.05, "paint_deep": 0.03, "metal_light": 0.025, "metal": 0.02, "trim_black": 0.02}

TRAILER_LENGTH = {14: 4.5, 20: 6, 30: 7.5}  # as in src/game/sim.js
HITCH = 0.7


def arch(k, mat, y, z, r0, r1, x0, x1, steps=10):
    """A wheel arch: half a ring over the wheel at (y, z)."""
    for i in range(steps):
        a, b = math.pi * i / steps, math.pi * (i + 1) / steps
        pts = [
            (y + r0 * math.cos(a), z + r0 * math.sin(a)),
            (y + r1 * math.cos(a), z + r1 * math.sin(a)),
            (y + r1 * math.cos(b), z + r1 * math.sin(b)),
            (y + r0 * math.cos(b), z + r0 * math.sin(b)),
        ]
        k.prism(mat, pts, x0, x1)


def slab(k, mat, a, b, t0, t1, off0, off1, x0, x1):
    """A thin panel lying on the sloping line a -> b of a side profile:
    from t0 to t1 metres along it, between two offsets out of the surface."""
    dy, dz = b[0] - a[0], b[1] - a[1]
    run = math.hypot(dy, dz)
    dy, dz = dy / run, dz / run
    ny, nz = dz, -dy
    if t1 <= 0:
        t1 += run
    pts = [(a[0] + dy * t + ny * o, a[1] + dz * t + nz * o) for t, o in ((t0, off0), (t0, off1), (t1, off1), (t1, off0))]
    area = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(pts, pts[1:] + pts[:1]))
    k.prism(mat, pts if area > 0 else pts[::-1], x0, x1)


def pickup():
    """A crew-cab pickup, 5.36 m long and 2 m wide, on 0.4 m wheels at
    y = +-1.72. The game adds the wheels, the door mark and the beacon."""
    k = Kit(7)
    hw, gw = 1.0, 0.9  # half widths: body, glasshouse
    cowl, brow, back_top, back_low = (1.2, 1.36), (0.55, 1.98), (-1.2, 1.98), (-1.34, 1.36)
    k.prism("paint_white", [(-2.68, 0.5), (2.58, 0.5), (2.68, 0.62), (2.68, 1.2), (2.54, 1.31), (1.2, 1.38), (-2.68, 1.38)], -hw, hw)
    k.prism("paint_white", [back_low, cowl, brow, back_top], -gw, gw)
    k.box("paint_white", -0.55, 0.55, 1.3, 2.4, 1.3, 1.37)  # hood bulge
    # Glass.
    slab(k, "trim_black", cowl, brow, 0.03, -0.03, -0.02, 0.01, -gw + 0.05, gw - 0.05)
    slab(k, "glass", cowl, brow, 0.08, -0.08, -0.02, 0.018, -gw + 0.1, gw - 0.1)
    slab(k, "trim_black", back_top, back_low, 0.04, -0.04, -0.02, 0.01, -gw + 0.06, gw - 0.06)
    slab(k, "glass", back_top, back_low, 0.09, -0.09, -0.02, 0.018, -gw + 0.12, gw - 0.12)
    for sx in (-1, 1):
        a, b = sorted((sx * (gw - 0.005), sx * (gw + 0.006)))
        k.prism("trim_black", [(-1.25, 1.39), (1.1, 1.39), (0.6, 1.94), (-1.14, 1.94)], a, b)
        a, b = sorted((sx * gw, sx * (gw + 0.014)))
        k.prism("glass", [(0.12, 1.44), (1.0, 1.44), (0.57, 1.9), (0.12, 1.9)], a, b)
        k.prism("glass", [(-1.14, 1.44), (0.04, 1.44), (0.04, 1.9), (-1.08, 1.9)], a, b)
        # Mirror.
        a, b = sorted((sx * gw, sx * 1.12))
        k.box("trim_black", a, b, 1.0, 1.06, 1.46, 1.5)
        a, b = sorted((sx * 1.06, sx * 1.2))
        k.box("trim_black", a, b, 0.96, 1.1, 1.42, 1.66)
        # Shut lines, handles, running board.
        a, b = sorted((sx * (hw - 0.004), sx * (hw + 0.004)))
        for y in (1.12, 0.08, -1.3):
            k.box("trim_black", a, b, y - 0.007, y + 0.007, 0.62, 1.38)
        k.box("trim_black", a, b, -1.3, 1.12, 0.6, 0.614)
        a, b = sorted((sx * hw, sx * (hw + 0.03)))
        for y in (0.2, -1.18):
            k.box("metal_light", a, b, y, y + 0.17, 1.2, 1.24)
        a, b = sorted((sx * 0.85, sx * 1.13))
        k.box("metal_light", a, b, -1.15, 1.0, 0.4, 0.46)
        # Wheel wells and arch flares.
        for y in (1.72, -1.72):
            a, b = sorted((sx * 0.6, sx * (hw + 0.004)))
            k.prism("shadow", [(y + 0.44 * math.cos(math.pi * i / 12), 0.4 + 0.44 * math.sin(math.pi * i / 12)) for i in range(13)], a, b)
            k.box("shadow", a, b, y - 0.44, y + 0.44, 0.3, 0.41)
            a, b = sorted((sx * 0.8, sx * (hw + 0.05)))
            arch(k, "trim_black", y, 0.4, 0.43, 0.53, a, b, 12)
        # Tail lamps.
        a, b = sorted((sx * 0.8, sx * (hw + 0.005)))
        k.box("tail", a, b, -2.69, -2.6, 0.95, 1.36)
        # Head lamps and indicators.
        a, b = sorted((sx * 0.62, sx * 0.97))
        k.box("trim_black", a, b, 2.66, 2.69, 0.92, 1.19)
        a, b = sorted((sx * 0.64, sx * 0.9))
        k.box("lamp", a, b, 2.69, 2.7, 0.95, 1.16)
        a, b = sorted((sx * 0.91, sx * 0.96))
        k.box("amber", a, b, 2.69, 2.7, 0.95, 1.16)
        a, b = sorted((sx * 0.62, sx * 0.8))
        k.box("lamp", a, b, 2.74, 2.75, 0.52, 0.6)
    # Grille and bumpers.
    k.box("trim_black", -0.6, 0.6, 2.68, 2.7, 0.68, 1.19)
    for z in (0.76, 0.86, 0.96, 1.06, 1.14):
        k.box("metal_light", -0.57, 0.57, 2.7, 2.712, z - 0.016, z + 0.016)
    k.box("paint_green", -0.14, 0.14, 2.712, 2.722, 0.88, 1.0)
    k.box("metal_light", -1.03, 1.03, 2.56, 2.74, 0.44, 0.68)
    k.box("trim_black", -0.5, 0.5, 2.74, 2.75, 0.5, 0.62)
    k.box("trim", -0.2, 0.2, 2.75, 2.756, 0.5, 0.62)
    k.box("metal_light", -1.03, 1.03, -2.76, -2.6, 0.46, 0.66)
    k.box("trim", -0.2, 0.2, -2.768, -2.76, 0.5, 0.62)
    k.box("metal", -0.05, 0.05, -2.9, -2.7, 0.42, 0.5)  # hitch
    # Bed: a cover over the box, the tailgate's shut lines and handle.
    k.box("trim_black", -hw + 0.07, hw - 0.07, -2.6, -1.42, 1.37, 1.41)
    k.box("trim_black", -0.78, 0.78, -2.686, -2.676, 0.7, 0.71)
    k.box("trim_black", -0.12, 0.12, -2.7, -2.68, 1.2, 1.26)
    k.box("metal", -0.9, 0.9, -1.6, 2.3, 0.36, 0.5)  # underbody
    for x in (-0.35, -0.15, 0.15, 0.35):  # roof markers
        k.box("amber", x - 0.05, x + 0.05, 0.42, 0.5, 1.98, 2.01)
    k.export(os.path.join(OUT, "pickup.glb"), bevel=ROUND)


def wheel():
    """A tyre and a dished steel rim, the same on both faces, 0.55 m radius."""
    k = Kit(3)
    k.lathe("tyre", [(-0.2, 0.33), (-0.225, 0.42), (-0.21, 0.5), (-0.17, 0.54), (-0.1, 0.55), (0.1, 0.55), (0.17, 0.54), (0.21, 0.5), (0.225, 0.42), (0.2, 0.33)], 32)
    for i in range(24):  # tread blocks
        a = 2 * math.pi * i / 24
        c, s = math.cos(a), math.sin(a)
        for x0, x1 in ((-0.16, -0.03), (0.03, 0.16)):
            r0, r1, h = 0.545, 0.562, 0.05
            pts = [(r0 * c - h * s, r0 * s + h * c), (r0 * c + h * s, r0 * s - h * c), (r1 * c + h * s, r1 * s - h * c), (r1 * c - h * s, r1 * s + h * c)]
            k.prism("tyre", pts, x0, x1)
    k.lathe("rim", [(-0.2, 0.33), (-0.21, 0.3), (-0.13, 0.27), (-0.11, 0.14), (-0.17, 0.1), (-0.17, 0.001)], 32)
    k.lathe("rim", [(0.17, 0.001), (0.17, 0.1), (0.11, 0.14), (0.13, 0.27), (0.21, 0.3), (0.2, 0.33)], 32)
    for i in range(8):  # hand holes and wheel nuts
        a = 2 * math.pi * (i + 0.5) / 8
        y, z = 0.2 * math.cos(a), 0.2 * math.sin(a)
        k.box("shadow", -0.135, 0.135, y - 0.03, y + 0.03, z - 0.03, z + 0.03)
        y, z = 0.115 * math.cos(a), 0.115 * math.sin(a)
        k.box("metal_light", -0.19, 0.19, y - 0.012, y + 0.012, z - 0.012, z + 0.012)
    k.export(os.path.join(OUT, "wheel.glb"), smooth={"tyre", "rim"})


def trailer(size):
    k = Kit(size)
    L = TRAILER_LENGTH[size]
    wall = 1.2 + (size - 14) * 0.03
    h = L / 2
    top = 1.1 + wall
    # Frame and deck.
    k.box("metal", -1.22, 1.22, -h, h, 0.82, 1.075)
    for sx in (-1, 1):
        k.box("metal", sx * 0.5 - 0.06, sx * 0.5 + 0.06, -h + 0.2, h, 0.62, 0.82)
    # Sides: plate with ribs and a top rail.
    for sx in (-1, 1):
        a, b = sorted((sx * 1.14, sx * 1.24))
        k.box("paint_deep", a, b, -h, h, 1.07, top)
        n = max(3, round(L / 0.75))
        for i in range(n + 1):
            y = -h + 0.06 + (L - 0.12) * i / n
            a, b = sorted((sx * 1.24, sx * 1.3))
            k.box("paint_deep", a, b, y - 0.045, y + 0.045, 1.0, top)
        a, b = sorted((sx * 1.12, sx * 1.33))
        k.box("metal", a, b, -h - 0.02, h + 0.02, top, top + 0.09)
        a, b = sorted((sx * 1.24, sx * 1.31))
        k.box("metal", a, b, -h, h, 1.0, 1.08)
        for i in range(max(2, round(L / 1.5))):  # tie-down hooks
            y = -h + 0.7 + i * 1.5
            a, b = sorted((sx * 1.3, sx * 1.34))
            k.box("metal_light", a, b, y - 0.04, y + 0.04, 1.3, 1.38)
        a, b = sorted((sx * 1.305, sx * 1.32))
        k.box("amber", a, b, h - 0.5, h - 0.36, 1.0, 1.07)
        k.box("tail", a, b, -h + 0.2, -h + 0.34, 1.0, 1.07)
        a, b = sorted((sx * 0.86, sx * 1.24))
        k.box("trim_black", a, b, -h + 0.42, -h + 0.45, 0.3, 0.86)  # mud flap
    # Bulkhead with the tarp roll and the pump box on the tongue.
    k.box("paint_deep", -1.24, 1.24, h - 0.12, h, 1.07, top + 0.3)
    k.box("metal", -1.26, 1.26, h - 0.14, h + 0.02, top + 0.3, top + 0.38)
    k.lathe("tarp", [(-1.15, 0.001), (-1.15, 0.13), (1.15, 0.13), (1.15, 0.001)], 14, centre=(0, h - 0.3, top + 0.2))
    k.box("metal", -0.45, 0.45, h, h + 0.5, 1.0, 1.55)
    k.box("metal_light", -0.4, 0.4, h + 0.5, h + 0.515, 1.08, 1.47)
    # Barn doors at the back.
    k.box("paint_deep", -1.24, 1.24, -h, -h + 0.1, 1.07, top)
    k.box("trim_black", -0.012, 0.012, -h - 0.004, -h + 0.02, 1.07, top)
    for sx in (-1, 1):
        a, b = sorted((sx * 0.3, sx * 0.34))
        k.box("metal_light", a, b, -h - 0.04, -h, 1.0, top + 0.04)  # locking bars
        a, b = sorted((sx * 0.24, sx * 0.4))
        k.box("metal_light", a, b, -h - 0.055, -h - 0.02, 1.5, 1.56)
        for z in (1.25, top - 0.2):
            a, b = sorted((sx * 1.0, sx * 1.27))
            k.box("metal", a, b, -h - 0.03, -h, z, z + 0.08)  # hinges
        a, b = sorted((sx * 0.78, sx * 1.12))
        k.box("tail", a, b, -h - 0.02, -h, 0.87, 1.0)
        a, b = sorted((sx * 0.62, sx * 0.76))
        k.box("amber", a, b, -h - 0.02, -h, 0.87, 1.0)
    k.box("metal", -1.22, 1.22, -h - 0.06, -h, 0.5, 0.6)
    for sx in (-1, 1):
        k.box("metal", sx * 0.6 - 0.03, sx * 0.6 + 0.03, -h - 0.05, -h, 0.6, 0.84)
    k.box("trim", -0.26, 0.26, -h - 0.025, -h - 0.005, 0.62, 0.76)
    # Tongue, coupler and jack.
    reach = HITCH + 0.6
    k.box("metal", -0.09, 0.09, h, h + reach, 0.68, 0.84)
    for sx in (-1, 1):  # A-frame, stepped in towards the coupler
        for i in range(6):
            t0, t1 = i / 6, (i + 1) / 6
            x = sx * (0.95 - 0.8 * (t0 + t1) / 2)
            k.box("metal", x - 0.06, x + 0.06, h + reach * 0.75 * t0, h + reach * 0.75 * t1 + 0.02, 0.7, 0.82)
    k.box("metal_light", -0.07, 0.07, h + reach - 0.1, h + reach + 0.12, 0.72, 0.9)
    k.box("metal", 0.14, 0.24, h + 0.62, h + 0.72, 0.25, 1.25)
    k.box("metal", 0.08, 0.3, h + 0.56, h + 0.78, 0.18, 0.25)
    k.box("metal_light", 0.24, 0.42, h + 0.65, h + 0.69, 1.19, 1.23)
    # Axle beams; the game hangs the wheels on them.
    for y in axles(size):
        k.box("metal", -1.0, 1.0, y - 0.06, y + 0.06, 0.38, 0.52)
        for sx in (-1, 1):
            k.box("metal", sx * 0.5 - 0.05, sx * 0.5 + 0.05, y - 0.4, y + 0.4, 0.52, 0.62)
    k.export(os.path.join(OUT, f"trailer_{size}.glb"), bevel=ROUND, smooth={"tarp"})


def axles(size):
    """Where the axles sit along the bed (Blender Y), as the game places them."""
    offsets = [-0.6, 0.6] if size >= 30 else [0, 0.9] if size >= 20 else [0.3]
    return [-(TRAILER_LENGTH[size] / 2 - 1.6 + z) for z in offsets]


pickup()
wheel()
for size in TRAILER_LENGTH:
    trailer(size)
