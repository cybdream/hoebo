"""Regenerate the app icons and favicons from assets/daesoon-logo-transparent.png.

The icons use a light paper background with the logo in dark brown, so they stay
visible on dark docks and taskbars. Run from the repository root:

    python3 scripts/make-icons.py

Requires Pillow and NumPy.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
SOURCE = ASSETS / "daesoon-logo-transparent.png"

PAPER = (244, 239, 229)  # #f4efe5, the site background
INK = (92, 38, 18)  # #5c2612, the site theme colour
SCALE = 4  # draw large, then shrink, for smooth edges


def logo_mask() -> Image.Image:
    """Ink coverage of the logo (0 = paper, 255 = full ink), cropped to the strokes."""
    rgba = np.asarray(Image.open(SOURCE).convert("RGBA")).astype(float)
    coverage = (rgba[:, :, 3] / 255) * (1 - rgba[:, :, :3].mean(axis=2) / 255)
    mask = Image.fromarray(np.clip(coverage * 1.25 * 255, 0, 255).astype(np.uint8), "L")
    return mask.crop(mask.getbbox())


def render(size: int, logo_width: float, rounded: bool, border: bool) -> Image.Image:
    big = size * SCALE
    mask = logo_mask()
    width = round(big * logo_width)
    height = round(width * mask.height / mask.width)
    mask = mask.resize((width, height), Image.LANCZOS)

    canvas = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    shape = Image.new("L", (big, big), 0)
    draw = ImageDraw.Draw(shape)
    if rounded:
        draw.rounded_rectangle((0, 0, big - 1, big - 1), radius=round(big * 0.2), fill=255)
    else:
        draw.rectangle((0, 0, big - 1, big - 1), fill=255)
    canvas.paste(Image.new("RGBA", (big, big), PAPER + (255,)), (0, 0), shape)

    if border:
        inset = round(big * 0.06)
        line = max(SCALE, round(big * 0.022))
        ImageDraw.Draw(canvas).rounded_rectangle(
            (inset, inset, big - 1 - inset, big - 1 - inset),
            radius=round(big * 0.15),
            outline=INK + (255,),
            width=line,
        )

    ink = Image.new("RGBA", (width, height), INK + (255,))
    canvas.paste(ink, ((big - width) // 2, (big - height) // 2), mask)
    return canvas.resize((size, size), Image.LANCZOS)


def save(image: Image.Image, name: str, opaque: bool) -> None:
    if opaque:
        image = image.convert("RGB")
    image.save(ASSETS / name)
    print("wrote", name)


def main() -> None:
    # "any" icons: rounded paper tile with a brown frame, transparent corners.
    for size in (192, 512):
        save(render(size, 0.74, rounded=True, border=True), f"icon-{size}.png", opaque=False)
    # Maskable icons: full bleed, logo inside the 80% safe circle.
    for size in (192, 512):
        save(render(size, 0.70, rounded=False, border=False), f"icon-maskable-{size}.png", opaque=True)
    # iOS rounds the corners itself and needs an opaque image.
    save(render(180, 0.80, rounded=False, border=False), "apple-touch-icon.png", opaque=True)
    # Browser tab / shortcut icons.
    for size in (32, 48, 96):
        save(render(size, 0.86, rounded=True, border=False), f"favicon-{size}.png", opaque=False)


if __name__ == "__main__":
    main()
