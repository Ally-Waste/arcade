"""Apartment buildings for the three property types, modelled with real
depth: windows set back between piers, balconies, storefronts, roofs.

Each building is centred on the origin, sits on the ground, runs along Y and
faces the street at -X. Sizes match what the game places:
  garden   12 deep x 24 long, three floors and a hipped roof
  luxury   16 deep x 36 long, five floors over a garage podium
  tower_*  20 deep, four city towers of different lengths and heights
"""

import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from kit import Kit  # noqa: E402

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "public", "assets", "models", "built")


def facade(k, wall, x_face, sign, y0, y1, z0, floors, floor_h, bay, win_w, win_h, sill, lit=0.35, depth=0.3, balcony=None, glass=("glass_lit", "glass_dark")):
    """A wall along Y at x = x_face, facing sign (-1 is the street side):
    piers and spandrels with the glass set back between them."""
    out, back = x_face, x_face - sign * depth
    xa, xb = sorted((out, back))
    n = max(1, round((y1 - y0) / bay))
    bay = (y1 - y0) / n
    pier = (bay - win_w) / 2
    for f in range(floors):
        zf = z0 + f * floor_h
        k.box(wall, xa, xb, y0, y1, zf, zf + sill)  # under the windows
        k.box(wall, xa, xb, y0, y1, zf + sill + win_h, zf + floor_h)  # over them
        for b in range(n):
            ya = y0 + b * bay
            k.box(wall, xa, xb, ya, ya + pier, zf + sill, zf + sill + win_h)
            k.box(wall, xa, xb, ya + bay - pier, ya + bay, zf + sill, zf + sill + win_h)
            g = glass[0] if k.rnd.random() < lit else glass[1]
            # The pane stands just proud of the back of the reveal. The dark
            # core of the building can sit on that plane, and a lit window
            # sharing it flickers on and off as the camera moves.
            g0, g1 = sorted((back + sign * 0.04, back + sign * 0.01))
            k.box(g, g0, g1, ya + pier, ya + bay - pier, zf + sill, zf + sill + win_h)
            # Frame and a centre mullion, just proud of the glass.
            fx0, fx1 = sorted((back, back + sign * 0.08))
            k.box("trim", fx0, fx1, ya + pier, ya + bay - pier, zf + sill, zf + sill + 0.07)
            k.box("trim", fx0, fx1, ya + pier, ya + bay - pier, zf + sill + win_h - 0.07, zf + sill + win_h)
            k.box("trim", fx0, fx1, ya + bay / 2 - 0.035, ya + bay / 2 + 0.035, zf + sill, zf + sill + win_h)
            k.box("trim", xa - 0.05 if sign < 0 else xb, xa if sign < 0 else xb + 0.05, ya + pier - 0.05, ya + bay - pier + 0.05, zf + sill - 0.08, zf + sill)
            if balcony and balcony(f, b):
                bx0, bx1 = sorted((out, out + sign * 1.3))
                k.box("concrete", bx0, bx1, ya + 0.25, ya + bay - 0.25, zf - 0.02, zf + 0.14)
                rx = out + sign * 1.3
                r0, r1 = sorted((rx, rx - sign * 0.05))
                k.box("metal", r0, r1, ya + 0.25, ya + bay - 0.25, zf + 1.05, zf + 1.1)
                k.box("rail_glass", r0, r1, ya + 0.25, ya + bay - 0.25, zf + 0.14, zf + 1.05)
                for yy in (ya + 0.25, ya + bay - 0.3):
                    k.box("rail_glass", bx0, bx1, yy, yy + 0.05, zf + 0.14, zf + 1.05)


def end_wall(k, wall, y_face, sign, x0, x1, z0, z1):
    ya, yb = sorted((y_face, y_face - sign * 0.3))
    k.box(wall, x0, x1, ya, yb, z0, z1)


def rooftop(k, x0, x1, y0, y1, z, units=3):
    k.box("trim", x0, x1, y0, y0 + 0.25, z, z + 0.7)
    k.box("trim", x0, x1, y1 - 0.25, y1, z, z + 0.7)
    # The side runs stop short of the corners, so no two faces share a plane.
    k.box("trim", x0, x0 + 0.25, y0 + 0.25, y1 - 0.25, z, z + 0.7)
    k.box("trim", x1 - 0.25, x1, y0 + 0.25, y1 - 0.25, z, z + 0.7)
    k.box("roof", x0 + 0.02, x1 - 0.02, y0 + 0.02, y1 - 0.02, z - 0.1, z + 0.08)
    for _ in range(units):
        w, d, h = k.rnd.uniform(1.4, 3), k.rnd.uniform(1.4, 3), k.rnd.uniform(0.9, 1.8)
        cx, cy = k.rnd.uniform(x0 + 2, x1 - 2 - w), k.rnd.uniform(y0 + 2, y1 - 2 - d)
        k.box("metal_light", cx, cx + w, cy, cy + d, z, z + h)
        k.box("metal", cx + 0.15, cx + w - 0.15, cy + 0.15, cy + d - 0.15, z + h, z + h + 0.12)


def garden(seed):
    """A three-storey garden-style walk-up: brick below, plaster above, an
    open stair breezeway in the middle, balconies and a hipped roof."""
    k = Kit(seed)
    D, L, FH, FL = 12, 24, 3.2, 3
    x0, x1, y0, y1, top = -D / 2, D / 2, -L / 2, L / 2, FH * 3
    k.box("core", x0 + 0.3, x1 - 0.3, y0 + 0.3, y1 - 0.3, 0, top)
    for sign, xf in ((-1, x0), (1, x1)):
        for ya, yb in ((y0, -1.6), (1.6, y1)):
            facade(k, "wall_brick", xf, sign, ya, yb, 0, 1, FH, 3.73, 1.7, 1.5, 0.95, balcony=None)
            facade(k, "wall_plaster", xf, sign, ya, yb, FH, 2, FH, 3.73, 1.7, 1.5, 0.95, balcony=lambda f, b: (b + f) % 2 == 0)
        # Breezeway: a dark opening with the stair landings showing.
        xa, xb = sorted((xf, xf - sign * 2.2))
        k.box("shadow", xa if sign > 0 else xa + 0.0, xb, -1.6, 1.6, 0, top - 0.5) if False else None
        k.box("wall_plaster", *sorted((xf, xf - sign * 0.3)), -1.6, 1.6, top - 0.6, top)
        for f in range(1, FL):
            k.box("concrete", *sorted((xf + sign * 0.2, xf - sign * 2.4)), -1.6, 1.6, f * FH - 0.18, f * FH)
            k.box("metal", *sorted((xf + sign * 0.2, xf + sign * 0.15)), -1.6, 1.6, f * FH + 1.0, f * FH + 1.06)
            for yy in (-1.5, -0.75, 0, 0.75, 1.45):
                k.box("metal", *sorted((xf + sign * 0.2, xf + sign * 0.16)), yy, yy + 0.04, f * FH, f * FH + 1.0)
        for i in range(8):  # the first flight
            sx = xf - sign * (0.3 + i * 0.26)
            k.box("concrete", *sorted((sx, sx - sign * 0.26)), -1.5, -0.2, i * 0.2, i * 0.2 + 0.2)
    k.box("shadow", x0 + 2.4, x1 - 2.4, -1.6, 1.6, 0, top - 0.6)
    end_wall(k, "wall_plaster", y0, -1, x0, x1, FH, top)
    end_wall(k, "wall_plaster", y1, 1, x0, x1, FH, top)
    end_wall(k, "wall_brick", y0, -1, x0, x1, 0, FH)
    end_wall(k, "wall_brick", y1, 1, x0, x1, 0, FH)
    k.box("trim", x0 - 0.06, x1 + 0.06, y0 - 0.06, y1 + 0.06, FH - 0.12, FH + 0.06)
    # Hipped roof with eaves.
    e, rise, ridge = 0.7, 2.6, L / 2 - D / 2
    # The tiles start a little above the fascia board: sharing its top plane
    # at the eaves makes the two flicker through each other.
    lift = 0.08
    a, b, c, d = (x0 - e, y0 - e, top + lift), (x1 + e, y0 - e, top + lift), (x1 + e, y1 + e, top + lift), (x0 - e, y1 + e, top + lift)
    r0, r1 = (0, -ridge, top + rise), (0, ridge, top + rise)
    k.box("trim", x0 - e + 0.04, x1 + e - 0.04, y0 - e + 0.04, y1 + e - 0.04, top - 0.18, top + 0.02)
    # Wound anticlockwise seen from outside, so the slopes face the sky.
    k.quad("roof_tile", r0, r1, d, a, "x")
    k.quad("roof_tile", r1, r0, b, c, "x")
    k.tri("roof_tile", r0, a, b, "y")
    k.tri("roof_tile", r1, c, d, "y")
    k.export(os.path.join(OUT, "garden.glb"))


def luxury(seed):
    """A luxury mid-rise: garage podium with shopfront glass, five floors of
    big windows and glass balconies, a set-back penthouse."""
    k = Kit(seed)
    D, L, P, FH = 16, 36, 3.4, 3.0
    x0, x1, y0, y1 = -D / 2, D / 2, -L / 2, L / 2
    top = P + FH * 4
    k.box("concrete", x0, x1, y0, y1, 0, P)
    for sign, xf in ((-1, x0), (1, x1)):
        for i in range(6):  # podium openings: garage entries and lobby glass
            ya = y0 + 1.5 + i * 5.7
            ox0, ox1 = sorted((xf + sign * 0.02, xf - sign * 0.02))
            k.box("store_glass" if i in (2, 3) else "shadow", ox0, ox1, ya, ya + 4.4, 0.15, P - 0.5)
            if i in (2, 3):
                k.box("metal", *sorted((xf + sign * 0.9, xf)), ya - 0.2, ya + 4.6, P - 0.45, P - 0.33)
        k.box("core", x0 + 0.3, x1 - 0.3, y0 + 0.3, y1 - 0.3, P, top)
        facade(k, "wall_dark", xf, sign, y0, y1, P, 4, FH, 4.5, 3.1, 2.1, 0.5, lit=0.45, balcony=lambda f, b: b % 2 == f % 2)
    for sign, yf in ((-1, y0), (1, y1)):
        end_wall(k, "wall_dark", yf, sign, x0, x1, P, top)
    k.box("trim", x0 - 0.1, x1 + 0.1, y0 - 0.1, y1 + 0.1, P - 0.12, P + 0.1)
    k.box("trim", x0 - 0.12, x1 + 0.12, y0 - 0.12, y1 + 0.12, top - 0.05, top + 0.25)
    # Penthouse floor, set back behind a terrace.
    px0, px1, py0, py1 = x0 + 2.2, x1 - 2.2, y0 + 2.2, y1 - 2.2
    k.box("core", px0 + 0.3, px1 - 0.3, py0 + 0.3, py1 - 0.3, top, top + FH)
    for sign, xf in ((-1, px0), (1, px1)):
        facade(k, "trim", xf, sign, py0, py1, top, 1, FH, 3.95, 3.3, 2.3, 0.35, lit=0.6)
    for sign, yf in ((-1, py0), (1, py1)):
        end_wall(k, "trim", yf, sign, px0, px1, top, top + FH)
    for sign, xf in ((-1, x0), (1, x1)):
        k.box("rail_glass", *sorted((xf, xf - sign * 0.05)), y0, y1, top + 0.25, top + 1.2)
    k.box("metal", px0 - 0.8, px1 + 0.8, py0 - 0.8, py1 + 0.8, top + FH, top + FH + 0.22)
    rooftop(k, px0, px1, py0, py1, top + FH + 0.22, 4)
    k.export(os.path.join(OUT, "luxury.glb"))


def tower(name, seed, L, H, style):
    """A city tower: a lit shopfront podium with awnings, a shaft of glass
    between mullions (or punched windows in masonry), a mechanical crown."""
    k = Kit(seed)
    D, P = 20, 4.5
    x0, x1, y0, y1 = -D / 2, D / 2, -L / 2, L / 2
    floors = int((H - P) / 3.6)
    top = P + floors * 3.6
    wall = {"glass": "wall_concrete", "masonry": "wall_brick", "dark": "wall_dark"}[style]
    # Podium: shopfront glass between piers, an awning over each bay.
    k.box("core", x0 + 0.4, x1 - 0.4, y0 + 0.4, y1 - 0.4, 0, P)
    bays = max(2, round(L / 5))
    bw = L / bays
    for sign, xf in ((-1, x0), (1, x1)):
        a, b = sorted((xf, xf - sign * 0.4))
        k.box(wall, a, b, y0, y1, P - 0.9, P)
        k.box(wall, a, b, y0, y1, 0, 0.3)
        for i in range(bays + 1):
            yy = y0 + i * bw
            k.box(wall, a, b, max(y0, yy - 0.3), min(y1, yy + 0.3), 0.3, P - 0.9)
        for i in range(bays):
            ya = y0 + i * bw + 0.3
            g0, g1 = sorted((xf - sign * 0.25, xf - sign * 0.3))
            k.box("store_glass", g0, g1, ya, ya + bw - 0.6, 0.3, P - 0.9)
            k.box("metal", *sorted((xf - sign * 0.2, xf - sign * 0.3)), ya + (bw - 0.6) / 2 - 0.04, ya + (bw - 0.6) / 2 + 0.04, 0.3, P - 0.9)
            if sign < 0 or i % 2 == 0:
                aw = f"awning_{'abc'[(i + seed) % 3]}"
                z = P - 1.0
                k.quad(aw, (xf, ya, z), (xf, ya + bw - 0.6, z), (xf + sign * 1.3, ya + bw - 0.6, z - 0.45), (xf + sign * 1.3, ya, z - 0.45), "z")
                k.quad(aw, (xf + sign * 1.3, ya, z - 0.45), (xf + sign * 1.3, ya + bw - 0.6, z - 0.45), (xf + sign * 1.3, ya + bw - 0.6, z - 0.7), (xf + sign * 1.3, ya, z - 0.7), "x")
    for sign, yf in ((-1, y0), (1, y1)):
        end_wall(k, wall, yf, sign, x0, x1, 0, P)
    k.box("trim", x0 - 0.12, x1 + 0.12, y0 - 0.12, y1 + 0.12, P - 0.1, P + 0.15)
    # Shaft.
    k.box("core", x0 + 0.5, x1 - 0.5, y0 + 0.5, y1 - 0.5, P, top)
    if style == "glass":
        for sign, xf in ((-1, x0), (1, x1)):
            facade(k, "metal", xf, sign, y0 + 0.8, y1 - 0.8, P, floors, 3.6, 3.0, 2.84, 2.9, 0.5, lit=0.55, depth=0.18, glass=("glass_lit", "glass_blue"))
            a, b = sorted((xf, xf - sign * 0.6))
            k.box(wall, a, b, y0, y0 + 0.8, P, top)
            k.box(wall, a, b, y1 - 0.8, y1, P, top)
        for sign, yf in ((-1, y0), (1, y1)):
            ya, yb = sorted((yf, yf - sign * 0.3))
            k.box(wall, x0, x1, ya, yb, P, top)
            for i in range(1, 5):  # a ladder of slot windows up the end walls
                xs = x0 + i * D / 5
                for f in range(floors):
                    g = "glass_lit" if k.rnd.random() < 0.4 else "glass_blue"
                    k.box(g, xs - 0.5, xs + 0.5, *sorted((yf + sign * 0.02, yf)), P + f * 3.6 + 0.8, P + f * 3.6 + 3.0)
    else:
        for sign, xf in ((-1, x0), (1, x1)):
            facade(k, wall, xf, sign, y0, y1, P, floors, 3.6, 3.2, 1.7, 2.0, 0.9, lit=0.5)
        for sign, yf in ((-1, y0), (1, y1)):
            end_wall(k, wall, yf, sign, x0, x1, P, top)
        for f in range(3, floors, 4):  # stone bands every few floors
            z = P + f * 3.6
            k.box("trim", x0 - 0.1, x1 + 0.1, y0 - 0.1, y1 + 0.1, z - 0.15, z + 0.15)
    # Crown.
    k.box("trim", x0 - 0.15, x1 + 0.15, y0 - 0.15, y1 + 0.15, top - 0.1, top + 0.5)
    rooftop(k, x0, x1, y0, y1, top + 0.5, 4)
    mx, my = D * 0.25, L * 0.25
    k.box("metal_light", -mx, mx, -my, my, top + 0.5, top + 4.2)
    k.box("metal", -mx - 0.2, mx + 0.2, -my - 0.2, my + 0.2, top + 4.2, top + 4.45)
    if H > 60:
        k.box("metal", -0.12, 0.12, -0.12, 0.12, top + 4.45, top + 16)
        k.box("beacon", -0.2, 0.2, -0.2, 0.2, top + 16, top + 16.4)
    k.export(os.path.join(OUT, f"{name}.glb"))



# ---- the rest of town: shops you can tell apart, and more ways to live ----


def band(k, mat, x0, x1, y0, y1, z0, z1, t=0.1):
    """A strip of colour standing proud of all four walls."""
    k.box(mat, x0 - t, x0, y0 - t, y1 + t, z0, z1)
    k.box(mat, x1, x1 + t, y0 - t, y1 + t, z0, z1)
    k.box(mat, x0, x1, y0 - t, y0, z0, z1)
    k.box(mat, x0, x1, y1, y1 + t, z0, z1)


def glass_run(k, xf, ya, yb, z0, z1, every=2.4, mat="store_glass"):
    """Shopfront glass on the street face (-x), with mullions and a sill."""
    k.box(mat, xf - 0.05, xf - 0.02, ya, yb, z0, z1)
    n = max(1, round((yb - ya) / every))
    for i in range(n + 1):
        y = ya + (yb - ya) * i / n
        k.box("metal", xf - 0.11, xf - 0.05, y - 0.04, y + 0.04, z0, z1)
    k.box("metal", xf - 0.11, xf - 0.05, ya, yb, z1 - 0.08, z1)
    k.box("metal", xf - 0.11, xf - 0.05, ya, yb, z0, z0 + 0.08)


def canopy(k, mat, x0, x1, y0, y1, z, thick=0.35, posts=True):
    k.box(mat, x0, x1, y0, y1, z, z + thick)
    k.box("trim", x0 + 0.1, x1 - 0.1, y0 + 0.1, y1 - 0.1, z - 0.03, z)
    if posts:
        for x in (x0 + 0.4, x1 - 0.4):
            for y in (y0 + 0.4, y1 - 0.4):
                k.box("metal_light", x - 0.12, x + 0.12, y - 0.12, y + 0.12, 0, z)


def roof_units(k, x0, x1, y0, y1, z, n):
    k.box("roof", x0 + 0.05, x1 - 0.05, y0 + 0.05, y1 - 0.05, z, z + 0.06)
    for _ in range(n):
        w, d, h = k.rnd.uniform(1.4, 2.6), k.rnd.uniform(1.4, 2.6), k.rnd.uniform(0.8, 1.4)
        cx, cy = k.rnd.uniform(x0 + 1.5, x1 - 1.5 - w), k.rnd.uniform(y0 + 1.5, y1 - 1.5 - d)
        k.box("metal_light", cx, cx + w, cy, cy + d, z + 0.06, z + h)


def shop_taco(seed):
    """A 24-hour taco shop: yellow stucco, red stripes, a tiled mansard and a
    drive-through lane under a red canopy."""
    k = Kit(seed)
    D, L, H = 10, 14, 4.0
    x0, x1, y0, y1 = -D / 2, D / 2, -L / 2, L / 2
    k.box("paint_yellow", x0, x1, y0, y1, 0, H)
    band(k, "paint_red", x0, x1, y0, y1, 0, 0.7)
    band(k, "paint_red", x0, x1, y0, y1, H - 0.5, H + 0.5)
    for y in (y0 + 0.2, -2.6, 2.6, y1 - 0.2):  # red piers between the windows
        k.box("paint_red", x0 - 0.14, x0, y - 0.35, y + 0.35, 0.7, H - 0.5)
    glass_run(k, x0, y0 + 0.9, -3.1, 1.0, 3.1)
    glass_run(k, x0, 3.1, y1 - 0.9, 1.0, 3.1)
    k.box("store_glass", x0 - 0.05, x0 - 0.02, -1.6, 1.6, 0.1, 2.9)  # the door
    k.box("metal", x0 - 0.1, x0 - 0.05, -0.04, 0.04, 0.1, 2.9)
    # Tiled mansard along the front and round both ends.
    z0, z1 = H + 0.5, H + 1.7
    k.quad("roof_red", (x0 - 0.7, y0 - 0.7, z0), (x0 + 0.9, y0 + 0.9, z1), (x0 + 0.9, y1 - 0.9, z1), (x0 - 0.7, y1 + 0.7, z0), "x")
    k.quad("roof_red", (x0 - 0.7, y0 - 0.7, z0), (x1 + 0.7, y0 - 0.7, z0), (x1 - 0.9, y0 + 0.9, z1), (x0 + 0.9, y0 + 0.9, z1), "y")
    k.quad("roof_red", (x1 + 0.7, y1 + 0.7, z0), (x0 - 0.7, y1 + 0.7, z0), (x0 + 0.9, y1 - 0.9, z1), (x1 - 0.9, y1 - 0.9, z1), "y")
    k.quad("roof_red", (x1 + 0.7, y0 - 0.7, z0), (x1 + 0.7, y1 + 0.7, z0), (x1 - 0.9, y1 - 0.9, z1), (x1 - 0.9, y0 + 0.9, z1), "x")
    k.box("paint_yellow", x0 - 0.7, x1 + 0.7, y0 - 0.7, y1 + 0.7, H + 0.3, H + 0.5)
    k.box("roof", x0 + 0.9, x1 - 0.9, y0 + 0.9, y1 - 0.9, z1 - 0.4, z1 - 0.05)
    # Drive-through: a pick-up window and a canopy over the lane.
    k.box("store_glass", -1.0, 1.0, y1 + 0.02, y1 + 0.05, 1.1, 2.3)
    canopy(k, "paint_red", -3.2, 3.2, y1, y1 + 4.2, 3.1)
    k.box("paint_yellow", -3.2 - 0.02, 3.2 + 0.02, y1 + 4.2, y1 + 4.24, 3.15, 3.4)
    k.box("metal", x0 + 0.6, x0 + 0.75, y1 + 4.6, y1 + 4.75, 0, 1.9)  # the menu board
    k.box("paint_yellow", x0 + 0.1, x0 + 1.3, y1 + 4.55, y1 + 4.8, 1.3, 2.6)
    for i in range(3):  # tables out front
        yy = y0 + 2.2 + i * 1.9 if i < 2 else y1 - 2.2
        k.box("paint_red", x0 - 2.6, x0 - 1.6, yy - 0.5, yy + 0.5, 0.72, 0.8)
        k.box("metal", x0 - 2.15, x0 - 2.05, yy - 0.05, yy + 0.05, 0, 0.72)
    k.export(os.path.join(OUT, "shop_taco.glb"))


def shop_hardware(seed):
    """A big-box home-improvement store: tilt-up concrete, an orange band, a
    tall entry portal, a fenced garden centre and a lumber canopy."""
    k = Kit(seed)
    D, L, H = 16, 44, 8.5
    x0, x1, y0, y1 = -D / 2, D / 2, -L / 2, L / 2
    k.box("wall_concrete", x0, x1, y0 + 8, y1, 0, H)
    band(k, "paint_orange", x0, x1, y0 + 8, y1, H - 1.7, H + 0.3, 0.12)
    for y in range(int(y0) + 12, int(y1), 6):  # panel joints
        k.box("concrete", x0 - 0.04, x0, y - 0.05, y + 0.05, 0, H - 1.7)
    # The entry: a portal standing forward of the wall, doors in its shadow.
    k.box("wall_concrete", x0 - 2.2, x0, -7, 7, 0, H + 2)
    k.box("paint_orange", x0 - 2.35, x0 - 2.2, -7.15, 7.15, H - 1.2, H + 2.15)
    k.box("paint_orange", x0 - 2.35, x0, -7.15, -7, 0, H + 2.15)
    k.box("paint_orange", x0 - 2.35, x0, 7, 7.15, 0, H + 2.15)
    k.box("shadow", x0 - 2.24, x0 - 2.2, -5, 5, 0, 4.4)
    glass_run(k, x0 - 2.2, -4.2, 4.2, 0.1, 3.6, every=2.1)
    # Contractor doors and the lumber canopy at the far end.
    for y in (9, 13.5):
        k.box("metal_light", x0 - 0.06, x0, y, y + 3.6, 0, 4.2)
        for z in (0.8, 1.6, 2.4, 3.2):
            k.box("metal", x0 - 0.08, x0 - 0.06, y, y + 3.6, z, z + 0.04)
    canopy(k, "paint_orange", x0 - 5.5, x0, 8.4, y1 - 0.5, 5.2, 0.5)
    # Garden centre: a fenced yard under a shade roof, pallets of plants.
    gy0, gy1 = y0, y0 + 8
    for x in (x0, x1 - 2):
        for y in (gy0, gy1 - 0.2):
            k.box("metal", x, x + 0.2, y, y + 0.2, 0, 5)
    k.box("metal_light", x0 - 0.3, x1 - 1.7, gy0 - 0.3, gy1 + 0.1, 5, 5.15)
    for z in (0.4, 1.3, 2.2, 3.1):
        k.box("metal", x0, x0 + 0.05, gy0, gy1, z, z + 0.06)
        k.box("metal", x0, x1 - 2, gy0, gy0 + 0.05, z, z + 0.06)
    for i in range(14):
        y = gy0 + i * (gy1 - gy0) / 14
        k.box("metal", x0, x0 + 0.05, y, y + 0.05, 0, 3.2)
    for i in range(4):
        k.box("leaf_core", x0 + 1 + i * 2.6, x0 + 2.8 + i * 2.6, gy0 + 1.2, gy1 - 1.2, 0.5, 1.2)
        k.box("concrete", x0 + 1 + i * 2.6, x0 + 2.8 + i * 2.6, gy0 + 1.2, gy1 - 1.2, 0, 0.5)
    for i in range(5):  # carts and stacked goods along the front
        k.box("paint_orange", x0 - 1.2, x0 - 0.3, -16 + i * 1.3, -15 + i * 1.3, 0, 1.0)
    roof_units(k, x0, x1, y0 + 8, y1, H, 7)
    k.export(os.path.join(OUT, "shop_hardware.glb"))


def shop_grocery(seed):
    """A supermarket: cream stucco, a red band, a covered arcade along the
    front and a big red gable over the doors."""
    k = Kit(seed)
    D, L, H = 16, 40, 7.5
    x0, x1, y0, y1 = -D / 2, D / 2, -L / 2, L / 2
    k.box("wall_cream", x0, x1, y0, y1, 0, H)
    band(k, "paint_red", x0, x1, y0, y1, H - 1.1, H - 0.3, 0.1)
    band(k, "trim", x0, x1, y0, y1, H - 0.3, H + 0.3, 0.16)
    glass_run(k, x0, y0 + 2, -6, 0.5, 3.3)
    glass_run(k, x0, 6, y1 - 2, 0.5, 3.3)
    glass_run(k, x0, -4.5, 4.5, 0.1, 3.6, every=1.8)
    # Arcade: a roof on columns the length of the front.
    k.box("wall_cream", x0 - 3.4, x0, y0, y1, 4.1, 4.9)
    k.box("paint_red", x0 - 3.5, x0 - 3.4, y0 - 0.05, y1 + 0.05, 4.0, 5.0)
    for i in range(9):
        y = y0 + 0.5 + i * (L - 1) / 8
        k.box("wall_cream", x0 - 3.3, x0 - 2.7, y - 0.3, y + 0.3, 0, 4.1)
    # The gable over the doors.
    k.prism("paint_red", [(-7.5, 4.9), (7.5, 4.9), (0, 10.2)], x0 - 3.7, x0 - 3.2)
    k.box("wall_cream", x0 - 3.3, x0, -7.5, 7.5, 4.9, 7.4)
    for y in (-11, 11):  # cart corrals
        k.box("metal_light", x0 - 6.4, x0 - 4.4, y - 0.05, y + 0.05, 0.9, 1.0)
        k.box("metal_light", x0 - 6.4, x0 - 4.4, y + 1.4, y + 1.5, 0.9, 1.0)
        for x in (x0 - 6.4, x0 - 4.45):
            k.box("metal_light", x, x + 0.05, y - 0.05, y + 1.5, 0, 1.0)
    roof_units(k, x0, x1, y0, y1, H + 0.3, 6)
    k.export(os.path.join(OUT, "shop_grocery.glb"))


def shop_strip(seed):
    """A strip mall: six shopfronts under a stepped parapet, each with its
    own awning."""
    k = Kit(seed)
    D, L, H, N = 12, 36, 4.6, 6
    x0, x1, y0, y1 = -D / 2, D / 2, -L / 2, L / 2
    k.box("wall_tan", x0, x1, y0, y1, 0, H)
    w = L / N
    for i in range(N):
        ya = y0 + i * w
        up = (1.4, 0.6, 1.0)[i % 3]
        k.box("wall_tan" if i % 2 else "wall_cream", x0 - 0.25, x0 + 0.6, ya + 0.1, ya + w - 0.1, H - 0.2, H + up)
        k.box("trim", x0 - 0.33, x0 + 0.68, ya + 0.02, ya + w - 0.02, H + up, H + up + 0.18)
        glass_run(k, x0, ya + 0.6, ya + w - 0.6, 0.35, 2.9, every=1.7)
        aw = f"awning_{'abc'[(i + seed) % 3]}"
        z = 3.5
        k.quad(aw, (x0, ya + 0.4, z), (x0, ya + w - 0.4, z), (x0 - 1.5, ya + w - 0.4, z - 0.5), (x0 - 1.5, ya + 0.4, z - 0.5), "z")
        k.quad(aw, (x0 - 1.5, ya + 0.4, z - 0.5), (x0 - 1.5, ya + w - 0.4, z - 0.5), (x0 - 1.5, ya + w - 0.4, z - 0.8), (x0 - 1.5, ya + 0.4, z - 0.8), "x")
        k.box("wall_tan", x0 - 0.12, x0, ya - 0.25, ya + 0.25, 0, H)
    k.box("wall_tan", x0 - 0.12, x0, y1 - 0.25, y1, 0, H)
    k.box("concrete", x0 - 2.2, x0, y0, y1, 0, 0.16)
    roof_units(k, x0 + 0.6, x1, y0, y1, H, 5)
    k.export(os.path.join(OUT, "shop_strip.glb"))


def shop_gas(seed):
    """A gas station: a lit canopy over two pump islands, a small store behind."""
    k = Kit(seed)
    D, L = 15, 24
    x0, x1, y0, y1 = -D / 2, D / 2, -L / 2, L / 2
    # Store at the back.
    k.box("wall_white", x1 - 6, x1, y0 + 3, y1 - 3, 0, 3.8)
    band(k, "paint_blue", x1 - 6, x1, y0 + 3, y1 - 3, 3.0, 3.8, 0.1)
    glass_run(k, x1 - 6, y0 + 4, y1 - 4, 0.4, 2.8, every=2.2)
    roof_units(k, x1 - 6, x1, y0 + 3, y1 - 3, 3.8, 2)
    # Canopy and pumps.
    cx0, cx1 = x0, x0 + 8
    k.box("paint_blue", cx0, cx1, y0, y1, 5.0, 5.9)
    k.box("paint_red", cx0 - 0.03, cx1 + 0.03, y0 - 0.03, y1 + 0.03, 5.0, 5.2)
    k.box("lamp", cx0 + 0.3, cx1 - 0.3, y0 + 0.3, y1 - 0.3, 4.96, 5.0)
    for y in (-6.5, 6.5):
        k.box("concrete", cx0 + 2.2, cx1 - 2.2, y - 0.7, y + 0.7, 0, 0.2)
        for x in (cx0 + 2.8, cx1 - 2.8):
            k.box("metal_light", x - 0.25, x + 0.25, y - 0.25, y + 0.25, 0.2, 5.0)
        k.box("wall_white", cx0 + 3.5, cx1 - 3.5, y - 0.4, y + 0.4, 0.2, 1.9)
        k.box("paint_red", cx0 + 3.45, cx1 - 3.45, y - 0.42, y + 0.42, 1.5, 1.9)
        k.box("glass_dark", cx0 + 3.6, cx1 - 3.6, y - 0.43, y + 0.43, 1.0, 1.4)
    k.export(os.path.join(OUT, "shop_gas.glb"))


def shop_auto(seed):
    """A tyre and lube garage: three roll-up bays, a glass office, a blue band."""
    k = Kit(seed)
    D, L, H = 12, 22, 5.4
    x0, x1, y0, y1 = -D / 2, D / 2, -L / 2, L / 2
    k.box("wall_white", x0, x1, y0, y1, 0, H)
    band(k, "paint_blue", x0, x1, y0, y1, H - 1.3, H, 0.1)
    band(k, "paint_yellow", x0, x1, y0, y1, H - 1.5, H - 1.3, 0.11)
    for i in range(3):
        ya = y0 + 1 + i * 4.8
        k.box("shadow" if i == 1 else "metal_light", x0 - 0.05, x0 - 0.01, ya, ya + 4, 0, 3.6)
        if i != 1:
            for z in (0.6, 1.2, 1.8, 2.4, 3.0):
                k.box("metal", x0 - 0.07, x0 - 0.05, ya, ya + 4, z, z + 0.04)
        k.box("trim", x0 - 0.09, x0, ya - 0.15, ya, 0, 3.75)
        k.box("trim", x0 - 0.09, x0, ya + 4, ya + 4.15, 0, 3.75)
    glass_run(k, x0, y1 - 6, y1 - 0.8, 0.3, 2.9, every=1.7)
    for i in range(3):  # stacks of tyres outside
        k.lathe("tyre", [(0, 0.2), (0, 0.36), (0.9 + 0.3 * (i % 2), 0.36), (0.9 + 0.3 * (i % 2), 0.2)], 14, (0, 0, 0))
        verts = k.parts["tyre"][0]
        n = 4 * 14
        cx, cy = x0 - 1.2, y1 - 7.5 - i * 0.9
        verts[-n:] = [(cx + vz, cy + vy, vx) for vx, vy, vz in verts[-n:]]
    roof_units(k, x0, x1, y0, y1, H, 3)
    k.export(os.path.join(OUT, "shop_auto.glb"))


def shop_coffee(seed):
    """A drive-through coffee stand: dark siding, a green band, a patio."""
    k = Kit(seed)
    D, L, H = 8, 10, 3.8
    x0, x1, y0, y1 = -D / 2, D / 2, -L / 2, L / 2
    k.box("wall_dark", x0, x1, y0, y1, 0, H)
    band(k, "awning_b", x0, x1, y0, y1, H - 0.8, H + 0.2, 0.1)
    glass_run(k, x0, y0 + 0.8, y1 - 0.8, 0.9, 2.8, every=1.6)
    canopy(k, "awning_b", -2.4, 2.4, y1, y1 + 3.8, 2.9, 0.3)
    k.box("store_glass", -0.9, 0.9, y1 + 0.02, y1 + 0.05, 1.1, 2.2)
    k.box("concrete", x0 - 4, x0, y0, y1, 0, 0.14)
    for y in (-2.6, 2.6):  # patio tables under square umbrellas
        k.box("metal", x0 - 2.05, x0 - 1.95, y - 0.05, y + 0.05, 0.14, 2.5)
        k.box("awning_b", x0 - 3.1, x0 - 0.9, y - 1.1, y + 1.1, 2.4, 2.5)
        k.box("trim", x0 - 2.5, x0 - 1.5, y - 0.5, y + 0.5, 0.82, 0.88)
    roof_units(k, x0, x1, y0, y1, H + 0.2, 1)
    k.export(os.path.join(OUT, "shop_coffee.glb"))


def apt_motel(seed):
    """Two floors of rooms off an outside walkway, motel style: a door and a
    window per room, a rail along the landing, stairs at each end."""
    k = Kit(seed)
    D, L, FH, room = 11, 30, 2.9, 3.75
    x0, x1, y0, y1, top = -D / 2, D / 2, -L / 2, L / 2, FH * 2
    k.box("wall_tan", x0, x1, y0, y1, 0, top)
    k.box("trim", x0 - 2.1, x1 + 0.4, y0 - 0.4, y1 + 0.4, top, top + 0.3)  # the roof oversails the walkway
    k.box("roof", x0 - 2.0, x1 + 0.3, y0 - 0.3, y1 + 0.3, top + 0.3, top + 0.36)
    k.box("concrete", x0 - 1.7, x0, y0, y1, FH - 0.2, FH)  # landing
    k.box("metal", x0 - 1.7, x0 - 1.64, y0, y1, FH + 1.0, FH + 1.06)
    k.box("metal", x0 - 1.7, x0 - 1.64, y0, y1, FH + 0.5, FH + 0.54)
    n = round(L / room)
    for i in range(n + 1):
        y = y0 + i * L / n
        k.box("metal", x0 - 1.72, x0 - 1.6, min(y, y1 - 0.12), min(y, y1 - 0.12) + 0.12, 0, top)
    for f in range(2):
        z = f * FH
        for i in range(n):
            ya = y0 + i * L / n
            door = "paint_teal" if (i + f) % 3 else "paint_orange"
            k.box(door, x0 - 0.05, x0 - 0.01, ya + 0.35, ya + 1.3, z, z + 2.05)
            k.box("trim", x0 - 0.07, x0 - 0.05, ya + 0.27, ya + 1.38, z + 2.05, z + 2.13)
            g = "glass_lit" if k.rnd.random() < 0.35 else "glass_dark"
            k.box(g, x0 - 0.05, x0 - 0.01, ya + 1.7, ya + 3.3, z + 0.9, z + 2.05)
            k.box("trim", x0 - 0.08, x0 - 0.05, ya + 1.62, ya + 3.38, z + 0.82, z + 0.9)
            k.box("metal_light", x0 - 0.3, x0 - 0.05, ya + 2.1, ya + 2.9, z + 0.3, z + 0.75)  # the room's AC
    for end, sgn in ((y0, -1), (y1, 1)):  # a flight of stairs at each end
        for i in range(10):
            ya, yb = sorted((end + sgn * (0.2 + i * 0.3), end + sgn * (0.5 + i * 0.3)))
            h = FH - 0.2 - i * (FH - 0.2) / 10
            k.box("concrete", x0 - 1.6, x0 - 0.4, ya, yb, h - 0.18, h)
    facade(k, "wall_tan", x1, 1, y0, y1, 0, 2, FH, room, 1.4, 1.2, 1.0)
    roof_units(k, x0, x1, y0, y1, top + 0.36, 2)
    k.export(os.path.join(OUT, "apt_motel.glb"))


def apt_student(seed):
    """Four floors of student housing: a plain grid of windows broken up by
    bright panels, a glass lobby under a canopy, a flat roof."""
    k = Kit(seed)
    D, L, FH, FL = 14, 30, 3.0, 4
    x0, x1, y0, y1, top = -D / 2, D / 2, -L / 2, L / 2, FH * 4
    k.box("core", x0 + 0.3, x1 - 0.3, y0 + 0.3, y1 - 0.3, 0, top)
    for sign, xf in ((-1, x0), (1, x1)):
        facade(k, "wall_concrete", xf, sign, y0, y1, 0, FL, FH, 3.0, 1.5, 1.6, 0.9, lit=0.5)
        for i, colour in enumerate(("paint_orange", "paint_blue", "paint_yellow", "paint_blue", "paint_orange")):
            ya = y0 + 3 + i * 6
            f0 = (i * 2 + seed) % 3
            a, b = sorted((xf + sign * 0.02, xf + sign * 0.1))
            k.box(colour, a, b, ya - 0.75, ya - 0.05, f0 * FH + 0.2, min(top, (f0 + 2) * FH) - 0.1)
            k.box(colour, a, b, ya + 3.05, ya + 3.75, f0 * FH + 0.2, min(top, (f0 + 2) * FH) - 0.1)
    for sign, yf in ((-1, y0), (1, y1)):
        end_wall(k, "wall_concrete", yf, sign, x0, x1, 0, top)
        ya, yb = sorted((yf + sign * 0.02, yf + sign * 0.1))
        k.box("paint_orange" if sign < 0 else "paint_blue", x0 + 2, x0 + 5, ya, yb, 0.3, top - 0.3)
    k.box("store_glass", x0 - 0.06, x0 - 0.02, -4.4, 4.4, 0.1, 2.7)  # lobby
    canopy(k, "paint_orange", x0 - 2.6, x0, -4.8, 4.8, 2.85, 0.25)
    for i in range(6):  # bike racks
        k.box("metal_light", x0 - 2.3, x0 - 1.2, 7 + i * 0.7, 7.05 + i * 0.7, 0, 0.8)
    k.box("trim", x0 - 0.1, x1 + 0.1, y0 - 0.1, y1 + 0.1, top - 0.05, top + 0.2)
    rooftop(k, x0, x1, y0, y1, top + 0.2, 4)
    k.export(os.path.join(OUT, "apt_student.glb"))


def apt_modern(seed):
    """Three floors of newer flats: dark brick below, white render above
    inside a projecting frame, glass balconies, a flat roof."""
    k = Kit(seed)
    D, L, FH = 13, 26, 3.1
    x0, x1, y0, y1, top = -D / 2, D / 2, -L / 2, L / 2, FH * 3
    k.box("core", x0 + 0.3, x1 - 0.3, y0 + 0.3, y1 - 0.3, 0, top)
    for sign, xf in ((-1, x0), (1, x1)):
        facade(k, "wall_dark", xf, sign, y0, y1, 0, 1, FH, 4.33, 2.6, 2.0, 0.5, lit=0.4)
        facade(k, "wall_white", xf, sign, y0, y1, FH, 2, FH, 4.33, 2.6, 2.0, 0.5, lit=0.45, balcony=lambda f, b: b % 2 == 0)
        a, b = sorted((xf, xf + sign * 0.55))  # the frame round the upper floors
        k.box("trim", a, b, y0 - 0.2, y0 + 0.15, FH - 0.1, top + 0.3)
        k.box("trim", a, b, y1 - 0.15, y1 + 0.2, FH - 0.1, top + 0.3)
        k.box("trim", a, b, y0 - 0.2, y1 + 0.2, top, top + 0.3)
        k.box("trim", a, b, y0 - 0.2, y1 + 0.2, FH - 0.1, FH + 0.12)
    end_wall(k, "wall_dark", y0, -1, x0, x1, 0, FH)
    end_wall(k, "wall_dark", y1, 1, x0, x1, 0, FH)
    end_wall(k, "wall_white", y0, -1, x0, x1, FH, top)
    end_wall(k, "wall_white", y1, 1, x0, x1, FH, top)
    canopy(k, "metal", x0 - 1.8, x0, -1.8, 1.8, 2.7, 0.14, posts=False)
    rooftop(k, x0, x1, y0, y1, top + 0.02, 3)
    k.export(os.path.join(OUT, "apt_modern.glb"))


def apt_town(seed):
    """A row of four townhomes, each its own colour under its own gable."""
    k = Kit(seed)
    D, W, FH = 10, 6, 3.0
    L = W * 4
    x0, x1, y0, y1, top = -D / 2, D / 2, -L / 2, L / 2, FH * 2
    walls = ("wall_brick", "wall_cream", "wall_dark", "wall_tan")
    doors = ("paint_red", "paint_teal", "paint_yellow", "paint_blue")
    k.box("core", x0 + 0.3, x1 - 0.3, y0 + 0.3, y1 - 0.3, 0, top)
    for i in range(4):
        ya, yb = y0 + i * W, y0 + (i + 1) * W
        wall = walls[(i + seed) % 4]
        step = -0.5 if i % 2 else 0  # every other house stands a little forward
        for sign, xf in ((-1, x0 + step), (1, x1)):
            facade(k, wall, xf, sign, ya, yb, 0, 2, FH, 3.0, 1.3, 1.5, 0.95, lit=0.4)
        if step:
            k.box(wall, x0 + step, x0 + 0.3, ya, ya + 0.3, 0, top)
            k.box(wall, x0 + step, x0 + 0.3, yb - 0.3, yb, 0, top)
        xf = x0 + step
        k.box(doors[i], xf - 0.06, xf - 0.02, ya + 0.35, ya + 1.3, 0, 2.1)
        k.box("concrete", xf - 1.2, xf, ya + 0.1, ya + 1.6, 0, 0.3)
        k.box("metal", xf - 1.3, xf, ya + 0.1, ya + 1.6, 2.4, 2.5)
        k.prism("roof_tile", [(ya - 0.25, top), (yb + 0.25, top), ((ya + yb) / 2, top + 2.3)], xf - 0.5, x1 + 0.5)
        k.box(wall, x0 + 3, x0 + 3.7, (ya + yb) / 2 + 1.2, (ya + yb) / 2 + 1.9, top, top + 2.6)  # chimney
    end_wall(k, walls[seed % 4], y0, -1, x0, x1, 0, top)
    end_wall(k, walls[(3 + seed) % 4], y1, 1, x0, x1, 0, top)
    k.export(os.path.join(OUT, "apt_town.glb"))


def luxury_b(seed):
    """A second luxury block: pale stone, six floors, a taller glass lobby."""
    k = Kit(seed)
    D, L, P, FH, FL = 16, 30, 4.4, 3.1, 6
    x0, x1, y0, y1 = -D / 2, D / 2, -L / 2, L / 2
    top = P + FH * FL
    k.box("wall_white", x0, x1, y0, y1, 0, P)
    for sign, xf in ((-1, x0), (1, x1)):
        if sign < 0:
            glass_run(k, xf, y0 + 2, y1 - 2, 0.3, P - 0.8, every=3.0)
        k.box("metal", *sorted((xf + sign * 1.6, xf)), y0 + 1, y1 - 1, P - 0.6, P - 0.45)
        facade(k, "wall_white", xf, sign, y0, y1, P, FL, FH, 5.0, 3.6, 2.3, 0.4, lit=0.5, balcony=lambda f, b: (b + f) % 3 != 0, glass=("glass_lit", "glass_blue"))
    k.box("core", x0 + 0.3, x1 - 0.3, y0 + 0.3, y1 - 0.3, P, top)
    for sign, yf in ((-1, y0), (1, y1)):
        end_wall(k, "wall_white", yf, sign, x0, x1, P, top)
    for f in range(0, FL + 1, 2):
        z = P + f * FH
        k.box("trim", x0 - 0.1, x1 + 0.1, y0 - 0.1, y1 + 0.1, z - 0.1, z + 0.1)
    k.box("metal", x0 - 0.5, x1 + 0.5, y0 - 0.5, y1 + 0.5, top + 0.1, top + 0.35)
    rooftop(k, x0 + 1, x1 - 1, y0 + 1, y1 - 1, top + 0.35, 4)
    k.export(os.path.join(OUT, "luxury_b.glb"))


os.makedirs(OUT, exist_ok=True)
garden(3)
luxury(5)
tower("tower_a", 11, 22, 46, "glass")
tower("tower_b", 12, 28, 72, "glass")
tower("tower_c", 13, 18, 96, "dark")
tower("tower_d", 14, 30, 38, "masonry")
shop_taco(21)
shop_hardware(22)
shop_grocery(23)
shop_strip(24)
shop_gas(25)
shop_auto(26)
shop_coffee(27)
apt_motel(31)
apt_student(32)
apt_modern(33)
apt_town(34)
luxury_b(35)
