"""Draw the DaResume mark and write the icon files the app ships.

The mark is drawn from geometry rather than traced from a picture, so it stays sharp at
any size and uses the exact palette in theme.css. Two variants exist because the brand
primary is also the nav bar colour: the bare mark would vanish there, so the nav uses the
version sitting on a white tile.

Run by hand when the mark changes:
    backend/.venv/bin/python scripts/make_logo.py
"""

from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "frontend" / "public"

PRIMARY = (79, 110, 158, 255)  # #4F6E9E, the D
PAPER = (255, 255, 255, 255)
RULE = (127, 166, 218, 255)  # #7FA6DA, the lines on the page
ACCENT = (52, 193, 136, 255)  # #34C188, the match marker

BOX = 64  # everything below is in a 64x64 grid
SS = 8  # supersample factor, downsampled at the end for clean edges


def draw_mark(d: ImageDraw.ImageDraw, s: int) -> None:
    def r(*v: float) -> tuple[float, ...]:
        return tuple(x * s for x in v)

    # The D: a softly squared left half joined to a true half circle on the right. Pillow
    # gives a shape only one corner radius, so the two halves are drawn and unioned.
    d.rounded_rectangle(r(5, 5, 32, 59), radius=10 * s, corners=(True, False, False, True), fill=PRIMARY)
    d.pieslice(r(5, 5, 59, 59), start=-90, end=90, fill=PRIMARY)

    # The page sits fully inside the D. Letting it break the left edge reads as a sticker on
    # a blob, because the stem of blue down the left is what makes the shape a letter.
    d.rounded_rectangle(r(10, 14, 37, 50), radius=4.5 * s, fill=PAPER)
    for y, width in ((21, 17), (27, 13), (33, 9.5)):
        d.rounded_rectangle(r(15, y, 15 + width, y + 3.2), radius=1.6 * s, fill=RULE)

    # The accent square. Kept clear of the bowl on the right, because the crescent of blue
    # is the only thing that makes the shape read as a D rather than a circle.
    d.rounded_rectangle(r(31, 32, 49, 50), radius=5.5 * s, fill=ACCENT)


def render(tile: bool) -> Image.Image:
    mark = Image.new("RGBA", (BOX * SS, BOX * SS), (0, 0, 0, 0))
    draw_mark(ImageDraw.Draw(mark), SS)
    if not tile:
        return mark

    img = Image.new("RGBA", (BOX * SS, BOX * SS), (0, 0, 0, 0))
    ImageDraw.Draw(img).rounded_rectangle(
        (0, 0, BOX * SS - 1, BOX * SS - 1), radius=15 * SS, fill=PAPER
    )
    inner = round(BOX * SS * 0.82)
    offset = (BOX * SS - inner) // 2
    img.alpha_composite(mark.resize((inner, inner), Image.LANCZOS), (offset, offset))
    return img


def save(img: Image.Image, name: str, size: int) -> None:
    img.resize((size, size), Image.LANCZOS).save(OUT / name, optimize=True)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    tiled, bare = render(tile=True), render(tile=False)

    # 256 is 4x the largest place either renders, so anything bigger is dead weight.
    save(tiled, "logo.png", 256)
    save(bare, "logo-mark.png", 256)
    save(tiled, "apple-touch-icon.png", 180)
    tiled.resize((64, 64), Image.LANCZOS).save(
        OUT / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)]
    )
    print(f"wrote logo.png, logo-mark.png, apple-touch-icon.png, favicon.ico to {OUT}")


if __name__ == "__main__":
    main()
