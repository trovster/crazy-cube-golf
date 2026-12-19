"""Draws the app icon (grass cube, golf ball, flag in the cup) and writes every size.

True 2:1 isometric, so the bottom edges run parallel to the top ones. Drawn at 4x and scaled down.
Run from the repository root: python3 scripts/icons.py
"""
from pathlib import Path
from PIL import Image, ImageDraw

K = 4  # supersampling: the design is in 512 units
OUT = Path('public/assets/ui')
BG, INK = '#1f6b3a', '#0d3b2e'


def P(x, y):
    return (x * K, y * K)


def lerp(a, b, t):
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


img = Image.new('RGB', (512 * K, 512 * K), BG)
d = ImageDraw.Draw(img)

# The cube: top diamond T L F R, bottom corners straight below by DEPTH.
cx, y0, w, h, DEPTH = 256, 150, 196, 98, 132
T, L, F, R = (cx, y0), (cx - w, y0 + h), (cx, y0 + 2 * h), (cx + w, y0 + h)
Lb, Fb, Rb = (L[0], L[1] + DEPTH), (F[0], F[1] + DEPTH), (R[0], R[1] + DEPTH)


def face(a, b, c, dd, colours, cols=3, rows=2):
    """A side face a-b (top edge) down to dd-c, as a checker of big square facets."""
    for i in range(cols):
        for j in range(rows):
            top0, top1 = lerp(a, b, i / cols), lerp(a, b, (i + 1) / cols)
            bot0, bot1 = lerp(dd, c, i / cols), lerp(dd, c, (i + 1) / cols)
            quad = [lerp(top0, bot0, j / rows), lerp(top1, bot1, j / rows), lerp(top1, bot1, (j + 1) / rows), lerp(top0, bot0, (j + 1) / rows)]
            d.polygon([P(*p) for p in quad], fill=colours[(i + j) % 2])


face(L, F, Fb, Lb, ['#3fa535', '#2f8f2d'])
face(F, R, Rb, Fb, ['#2a8530', '#1f6f28'])
d.polygon([P(*p) for p in (T, R, F, L)], fill='#84db2c')


def line(points, width):
    pts = [P(*p) for p in points]
    d.line(pts, fill=INK, width=width * K, joint='curve')
    for x, y in pts:  # round the corners
        r = width * K / 2
        d.ellipse((x - r, y - r, x + r, y + r), fill=INK)


line([T, R, Rb, Fb, Lb, L, T], 10)  # silhouette
line([L, F, R], 7)
line([F, Fb], 7)

# The cup on the top face, and the flag pole standing in its centre.
cup = (306, 232)
d.ellipse((*P(cup[0] - 40, cup[1] - 20), *P(cup[0] + 40, cup[1] + 20)), fill='#123026', outline=INK, width=5 * K)
pole_top = 40
d.polygon([P(cup[0], pole_top + 6), P(cup[0] - 128, pole_top + 46), P(cup[0], pole_top + 86)], fill='#e8231b', outline=INK, width=6 * K)
d.rounded_rectangle((*P(cup[0] - 9, pole_top), *P(cup[0] + 9, cup[1] + 2)), radius=9 * K, fill='#ffffff', outline=INK, width=5 * K)

# The ball, sitting on the green to the left.
bx, by, br = 184, 200, 62
d.ellipse((*P(bx - br, by - br), *P(bx + br, by + br)), fill='#f6f6f6', outline=INK, width=7 * K)
for dx, dy in [(-22, -14), (4, -26), (24, -6), (-8, 6), (16, 20), (-26, 18), (36, 16)]:
    d.ellipse((*P(bx + dx - 7, by + dy - 6), *P(bx + dx + 7, by + dy + 6)), fill='#c9cdd2')

for name, size in [('favicon-32', 32), ('apple-touch-icon', 180), ('icon-192', 192), ('icon-512', 512)]:
    icon = img.resize((size, size), Image.Resampling.LANCZOS)
    if size > 32:
        icon = icon.quantize(256, dither=Image.Dither.NONE)
    icon.save(OUT / f'{name}.png', optimize=True)
    print(OUT / f'{name}.png')
