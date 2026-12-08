"""The other cars on the street: a hatchback, a saloon (also the taxi) and a
panel van, built the same way as the Ally pickup so they sit next to it.

Blender is Z-up; each nose points along +Y, the car sits on the ground at
the origin. The game adds the wheels (see CARS in src/host/cars.js, which
repeats the wheel positions below) and owns the named materials: car_paint
is recoloured per car, car_lamp and car_tail light up on cars that are
being driven.

Run with:  blender -b -P tools/blender/build_cars.py
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from kit import Kit  # noqa: E402

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "public", "assets", "models", "built")


# arch and slab are the pickup's, from build_vehicles.py (which builds on import).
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


ROUND = {"car_paint": 0.07, "metal_light": 0.02, "trim_black": 0.015}


def clip(poly, y, keep_front):
    """The part of a (y, z) polygon in front of (or behind) the line at y."""
    out = []
    for a, b in zip(poly, poly[1:] + poly[:1]):
        ina = (a[0] >= y) == keep_front
        inb = (b[0] >= y) == keep_front
        if ina:
            out.append(a)
        if ina != inb:
            t = (y - a[0]) / (b[0] - a[0])
            out.append((y, a[1] + (b[1] - a[1]) * t))
    return out


def shrink(poly, by):
    cy = sum(p[0] for p in poly) / len(poly)
    cz = sum(p[1] for p in poly) / len(poly)
    out = []
    for y, z in poly:
        d = math.hypot(y - cy, z - cz)
        k = max(0.0, 1 - by / d)
        out.append((cy + (y - cy) * k, cz + (z - cz) * k))
    return out


def sides(k, hw, wheels, r, sill, belt, y0, y1, doors):
    """What both flanks share: wells, arches, shut lines, handles, mirrors."""
    for sx in (-1, 1):
        for y in wheels:
            a, b = sorted((sx * (hw - 0.4), sx * (hw + 0.004)))
            k.prism("shadow", [(y + (r + 0.05) * math.cos(math.pi * i / 12), r + (r + 0.05) * math.sin(math.pi * i / 12)) for i in range(13)], a, b)
            k.box("shadow", a, b, y - r - 0.05, y + r + 0.05, sill - 0.04, r + 0.01)
            a, b = sorted((sx * (hw - 0.2), sx * (hw + 0.03)))
            arch(k, "trim_black", y, r, r + 0.04, r + 0.11, a, b, 12)
        a, b = sorted((sx * (hw - 0.004), sx * (hw + 0.004)))
        for y in doors:
            k.box("trim_black", a, b, y - 0.006, y + 0.006, sill + 0.1, belt)
        a, b = sorted((sx * hw, sx * (hw + 0.025)))
        for y in doors[1:]:
            k.box("metal_light", a, b, y + 0.06, y + 0.2, belt - 0.14, belt - 0.11)
        # Sill trim between the wheels.
        a, b = sorted((sx * (hw - 0.1), sx * (hw + 0.012)))
        k.box("trim_black", a, b, wheels[1] + r + 0.12, wheels[0] - r - 0.12, sill - 0.02, sill + 0.08)
        # Mirror.
        a, b = sorted((sx * (hw - 0.06), sx * (hw + 0.2)))
        k.box("trim_black", a, b, doors[0] - 0.22, doors[0] - 0.1, belt + 0.02, belt + 0.16)


def lamps(k, hw, y_front, y_back, z_head, z_tail, tall_tail=0.14):
    for sx in (-1, 1):
        a, b = sorted((sx * (hw - 0.42), sx * (hw - 0.04)))
        k.box("trim_black", a, b, y_front - 0.02, y_front + 0.012, z_head - 0.09, z_head + 0.09)
        a, b = sorted((sx * (hw - 0.4), sx * (hw - 0.07)))
        k.box("car_lamp", a, b, y_front, y_front + 0.02, z_head - 0.065, z_head + 0.065)
        a, b = sorted((sx * (hw - 0.4), sx * (hw - 0.03)))
        k.box("car_tail", a, b, y_back - 0.02, y_back + 0.03, z_tail - tall_tail / 2, z_tail + tall_tail / 2)


def bumpers(k, hw, y_front, y_back, z):
    k.box("trim_black", -hw + 0.02, hw - 0.02, y_front - 0.16, y_front + 0.03, z, z + 0.2)
    k.box("trim_black", -hw + 0.02, hw - 0.02, y_back - 0.03, y_back + 0.16, z, z + 0.2)
    k.box("trim", -0.24, 0.24, y_front + 0.03, y_front + 0.036, z + 0.05, z + 0.16)
    k.box("trim", -0.24, 0.24, y_back - 0.036, y_back - 0.03, z + 0.24, z + 0.35)


def saloon(name, L, hw, wheels, r, cowl, brow, back_top, back_low, tail, hatch=False):
    """A three-box (or, with `hatch`, two-box) car from its side profile."""
    k = Kit(11)
    f, b = L / 2, -L / 2
    gw = hw - 0.1
    sill, belt = 0.3, cowl[1]
    nose = belt - 0.2
    k.prism("car_paint", [(b + 0.08, sill), (f - 0.12, sill), (f, sill + 0.14), (f, nose - 0.14), (f - 0.14, nose), cowl, (back_low[0], belt), (b + 0.02, tail), (b, tail - 0.12)], -hw, hw)
    k.prism("car_paint", [back_low, cowl, brow, back_top], -gw, gw)
    slab(k, "trim_black", cowl, brow, 0.02, -0.02, -0.02, 0.008, -gw + 0.04, gw - 0.04)
    slab(k, "glass", cowl, brow, 0.07, -0.06, -0.02, 0.016, -gw + 0.09, gw - 0.09)
    slab(k, "trim_black", back_top, back_low, 0.03, -0.03, -0.02, 0.008, -gw + 0.05, gw - 0.05)
    slab(k, "glass", back_top, back_low, 0.08, -0.08, -0.02, 0.016, -gw + 0.1, gw - 0.1)
    house = [back_low, cowl, brow, back_top]
    pillar = (brow[0] + back_top[0]) / 2 + 0.1
    for sx in (-1, 1):
        a, c = sorted((sx * (gw - 0.004), sx * (gw + 0.006)))
        k.prism("trim_black", shrink(house, 0.03), a, c)
        a, c = sorted((sx * gw, sx * (gw + 0.013)))
        glass = shrink([(back_low[0], belt + 0.03), (cowl[0], belt + 0.03), brow, back_top], 0.09)
        k.prism("glass", clip(glass, pillar + 0.035, True), a, c)
        k.prism("glass", clip(glass, pillar - 0.035, False), a, c)
    sides(k, hw, wheels, r, sill, belt, b, f, [cowl[0] - 0.05, pillar, back_top[0] - (0.0 if hatch else 0.05)])
    lamps(k, hw, f, b, nose - 0.1, tail - 0.08 if hatch else tail - 0.1)
    # Grille.
    k.box("trim_black", -hw + 0.46, hw - 0.46, f, f + 0.012, nose - 0.2, nose - 0.02)
    for z in (nose - 0.15, nose - 0.08):
        k.box("metal_light", -hw + 0.5, hw - 0.5, f + 0.012, f + 0.02, z - 0.012, z + 0.012)
    bumpers(k, hw, f, b, sill + 0.02)
    k.box("metal", -hw + 0.12, hw - 0.12, b + 0.4, f - 0.4, sill - 0.06, sill + 0.04)  # underbody
    k.export(os.path.join(OUT, f"{name}.glb"), bevel=ROUND)


def van():
    """A panel van: short bonnet, upright screen, a long windowless box."""
    k = Kit(13)
    L, hw, r = 5.3, 1.02, 0.38
    f, b = L / 2, -L / 2
    wheels = (1.72, -1.5)
    sill, belt, top = 0.34, 1.32, 2.3
    cowl, brow = (2.02, 1.3), (1.42, 2.16)
    k.prism("car_paint", [(b + 0.06, sill), (f - 0.2, sill), (f, sill + 0.16), (f, 1.0), (f - 0.2, 1.22), cowl, brow, (1.0, top), (b + 0.08, top), (b, top - 0.1)], -hw, hw)
    slab(k, "trim_black", cowl, brow, 0.03, -0.03, -0.02, 0.008, -hw + 0.1, hw - 0.1)
    slab(k, "glass", cowl, brow, 0.08, -0.08, -0.02, 0.016, -hw + 0.15, hw - 0.15)
    for sx in (-1, 1):
        a, c = sorted((sx * (hw - 0.004), sx * (hw + 0.012)))
        k.prism("trim_black", [(0.78, belt + 0.02), (1.92, belt + 0.02), (1.42, 2.1), (0.78, 2.1)], a, c)
        a, c = sorted((sx * hw, sx * (hw + 0.018)))
        k.prism("glass", [(0.84, belt + 0.08), (1.8, belt + 0.08), (1.38, 2.04), (0.84, 2.04)], a, c)
        # The sliding door's track and shut lines on the box.
        a, c = sorted((sx * (hw - 0.004), sx * (hw + 0.005)))
        k.box("trim_black", a, c, -0.55, 0.62, 1.55, 1.566)
        k.box("trim_black", a, c, -0.56, -0.548, sill + 0.1, top - 0.14)
        a, c = sorted((sx * 0.18, sx * 0.86))
        k.box("trim_black", a, c, b - 0.012, b + 0.004, 1.42, 2.02)
        a, c = sorted((sx * 0.22, sx * 0.82))
        k.box("glass", a, c, b - 0.02, b - 0.01, 1.46, 1.98)
    k.box("trim_black", -0.006, 0.006, b - 0.008, b + 0.004, sill + 0.2, top - 0.14)
    sides(k, hw, wheels, r, sill, belt, b, f, [1.98, 0.7])
    lamps(k, hw, f, b, 1.02, 1.2, tall_tail=0.5)
    k.box("trim_black", -hw + 0.46, hw - 0.46, f, f + 0.012, 0.86, 1.08)
    for z in (0.92, 1.0):
        k.box("metal_light", -hw + 0.5, hw - 0.5, f + 0.012, f + 0.02, z - 0.012, z + 0.012)
    bumpers(k, hw, f, b, sill + 0.02)
    k.box("metal", -hw + 0.12, hw - 0.12, b + 0.4, f - 0.4, sill - 0.06, sill + 0.04)
    k.export(os.path.join(OUT, "car_van.glb"), bevel=ROUND)


if __name__ == "__main__":
    # Wheel centres (front, rear) and radius are repeated in src/host/cars.js.
    saloon("car_hatch", 4.1, 0.9, (1.28, -1.22), 0.33, cowl=(0.92, 1.0), brow=(0.3, 1.5), back_top=(-1.42, 1.5), back_low=(-1.96, 1.0), tail=0.98, hatch=True)
    saloon("car_saloon", 4.7, 0.92, (1.45, -1.38), 0.34, cowl=(1.02, 0.98), brow=(0.36, 1.44), back_top=(-1.0, 1.44), back_low=(-1.7, 0.98), tail=0.96)
    van()
