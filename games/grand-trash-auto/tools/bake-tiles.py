"""Bake the title screen's colour treatment into its tiles.

The cover used to tint each shot in the browser (a saturate/contrast filter and
a soft-light colour wash on twelve drifting layers), which the browser had to
redo on every frame. This does it once: assets-src/tiles/*.webp (the plain
shots) -> public/tiles/*.webp. Run it again after changing a shot or the wash.

    python3 tools/bake-tiles.py
"""
import glob, os
from PIL import Image, ImageChops, ImageEnhance

WASH_FROM = (160, 255, 40, 0.55)   # top left
WASH_TO = (46, 242, 255, 0.35)     # bottom right
DARK = {"drive-dusk": 0.62}        # the shot behind the title is dimmed
LOOK = {"drive-dusk": (1.4, 1.15)}  # saturate, contrast; the rest get the default
DEFAULT = (1.35, 1.12)

def ramp(size, a, b):
    """A diagonal gradient from a (top left) to b (bottom right), single channel."""
    small = Image.new("L", (64, 64))
    small.putdata([round(a + (b - a) * (x + y) / 126) for y in range(64) for x in range(64)])
    return small.resize(size, Image.BILINEAR)

here = os.path.dirname(os.path.abspath(__file__))
for src in sorted(glob.glob(os.path.join(here, "..", "assets-src", "tiles", "*.webp"))):
    name = os.path.splitext(os.path.basename(src))[0]
    im = Image.open(src).convert("RGB")
    sat, con = LOOK.get(name, DEFAULT)
    im = ImageEnhance.Contrast(ImageEnhance.Color(im).enhance(sat)).enhance(con)
    if name in DARK:
        im = ImageEnhance.Brightness(im).enhance(DARK[name])
    colour = Image.merge("RGB", [ramp(im.size, WASH_FROM[i], WASH_TO[i]) for i in range(3)])
    alpha = ramp(im.size, WASH_FROM[3] * 255, WASH_TO[3] * 255)
    im = Image.composite(ImageChops.soft_light(im, colour), im, alpha)
    im.save(os.path.join(here, "..", "public", "tiles", name + ".webp"), quality=82, method=6)
    print(name)
