# Crazy Cube Golf artwork

**Crazy Cube Golf** uses the tagline **Square courses, chaos all round.** The theme colour is `#1f6b3a`.

## Production files

All image paths below are relative to `public/assets/`.

| File | Pixels | Use |
| --- | --- | --- |
| `img/og-image.jpg` | 1200 × 630 | Open Graph and Twitter large card, progressive JPEG under 250 KB |
| `ui/logo.webp` | 1100 × 560 | Transparent title with the tagline in Inter ExtraBold Italic |
| `ui/logo-blank.webp` | 1100 × 560 | Matching title with an empty green panel for the loading bar |
| `ui/favicon-32.png` | 32 × 32 | Browser tab |
| `ui/apple-touch-icon.png` | 180 × 180 | iOS home screen |
| `ui/icon-192.png`, `ui/icon-512.png` | 192 × 192, 512 × 512 | Installed app icons |
| `startup/*.png` | Dimensions in filenames | Portrait and landscape iOS launch images for 16 device profiles |

The app icons share one grass cube, golf ball and pennant on a full-bleed green square. The operating system supplies the corner mask. `scripts/icons.py` draws them in true isometric (`python3 scripts/icons.py` from the repository root, with Pillow), so the generated app mark below is no longer used. `public/site.webmanifest` uses relative icon URLs, scope and start URL so it works under the GitHub Pages repository path. In `index.html`, Vite expands `%BASE_URL%` for local files and the site metadata plugin expands `__SITE_URL__` for absolute social URLs.

## Regenerate the launch images

From the repository root with Python 3 and Pillow installed, run `python3 scripts/startup-images.py`. This only needs the shipped `logo-blank.webp`. Replace the startup links in `index.html` with the printed lines if the device list changes.

The script centres the blank logo at the same width as `#splash .logo`, using `min(80vw, 440px, 120vh)`. It flattens the logo against the theme colour and uses an optimised 128-colour PNG palette. The offline service worker skips `assets/startup/`. The inline script starts the yellow bar after two animation frames and eases it towards 88%. The game entry point owns the final fill to 100%, fade and removal of `#splash`.

## Original artwork and prompts

The built-in image generation tool made three separate PNGs. The concept images were viewed for style only. The title is shared between the social card and the two WebPs. The tagline was typeset in Pillow so the spelling, comma and final stop are identical everywhere. Keep the original PNGs outside `public/` to avoid precaching them.

### Course · opaque RGB · 1734 × 907

> Use case: ads-marketing. Original text-free illustration for a Crazy Cube Golf social card. Very wide landscape 1.91:1, full bleed. A sunny blue sky with a few long flat white rectangular clouds and a spectacular floating miniature square crazy golf course viewed from above at a three-quarter angle. Asymmetrical poster composition is essential: the entire course occupies the RIGHT 62% of the canvas, centred at x=69%, leaving the left 38% as calm clean blue sky for a title to be typeset later. No text anywhere. Look down steeply enough to see the whole playing surface. Fill the height with the island, keep it large. A single thick square slab of blocky earth with a grassy top, turned slightly to show two edges. Its top is divided by low pale stone brick walls into a clearly readable THREE BY THREE grid of nine equal square mini golf holes. Back row: red brick windmill with four big oak plank sails, small stone castle with drawbridge over a blue moat, stepped charcoal cube volcano with bright orange flowing lava. Centrepiece: one giant floating tilted golden yellow cube above the middle green. Around it: a wooden loop-the-loop, pinball bumpers, a pipe, and a ramp over a turquoise pond. On the nearest green a prominent bright white golf ball and a vivid red triangular flag on a white pole in a dark cup. Vibrant lime checker-mown putting lanes edged in oak. A few cubic trees. Crisp original chunky low-poly voxel game art, subtle 16x16 pixel textures, large simple shapes, strong readable silhouettes. Delicious saturated colour, sunlight from upper left and rich cool shadows, dimensional polished 3D key art. No people, mascots, letters, logos, numbers, interface, copied game assets or watermark.

### Title · transparent RGBA · 1920 × 819

> Use case: logo-brand. Create a clean, punchy original typographic game logo on true transparent background. A wide horizontal lockup, tightly stacked in exactly TWO centred lines. Top line reads "CRAZY CUBE" with a clear word space, bottom line reads "GOLF" in much bigger letters. Exact complete title "CRAZY CUBE GOLF". Top line bright warm golden yellow faces with orange extrusion, bottom line warm ivory-white faces with aqua shadow facets. Heavy playful blocky custom sans lettering with squared counters, cropped corners, chunky dimensional extrusions, crisp graphic highlights, deep forest green outlines and a dark teal offset shadow joined into one compact silhouette. A small bright red triangular golf pennant on a white pole anchored to the top of the F, a single little white dimpled golf ball to the left of G. Both nestled in the space at the sides of the second line. Front-facing letters, level, strong readable word shapes with joyful arcade energy. Clean flat vector-like colour planes, minimal detail, no distress. Use the full landscape canvas with a thin transparent margin around the complete mark. No tagline, no ribbon, no scenery, no other text, no outer badge, no existing game font, no branding from other games.

### App mark · transparent RGBA · 1254 × 1254

> Use case: logo-brand. Square app icon artwork with true transparent background. A single bold, friendly, very simple isometric grass-topped cube with a big red golf pennant and a single large white golf ball. Centre the mark, fill the square. Lime green diamond-shaped putting green on top, darker green vertical block sides with a few large square facets, dark forest teal outline. Large white golf ball sitting on the left of the green. A thick white pole rises on the right from a small dark cup, flying a bright scarlet triangular flag pointing left. Exaggerate the ball and flag for legibility at 32 pixels. Clean flat vector-like colour shapes, crisp edges, high contrast. No texture noise, no other objects, no letters or numbers, no drop shadow outside the cube, no frame, no square tile behind it, no existing game assets.

## Export from the three originals

The following Pillow recipe uses the original image sizes above. Save the generated PNGs as `course.png`, `title.png` and `icon.png` in a working directory outside the repository, alongside `Inter-ExtraBoldItalic.otf`. Run this snippet from the repository root with `ART_DIR` set to that directory. Fresh generations will vary. Adjust the crop boxes, sky split and title placement to suit new originals, and inspect the 32 px icon and title spelling before shipping.

```python
import os
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

source = Path(os.environ['ART_DIR'])
ui = Path('public/assets/ui')
scale = Image.Resampling.LANCZOS
title = Image.open(source / 'title.png').crop((54, 77, 1841, 801)).resize((1100, 446), scale)
title.putalpha(title.getchannel('A').point(lambda a: 0 if a < 20 else 255 if a > 235 else a))
logo = Image.new('RGBA', (1100, 560))
logo.alpha_composite(title)
strip = Image.new('RGBA', (2200, 240))
draw = ImageDraw.Draw(strip)
for y, colour in [(34, '#002d27'), (18, '#004335')]:
    draw.polygon([(144, y), (2056, y), (2086, y+30), (2086, y+168),
                  (2056, y+198), (144, y+198), (114, y+168), (114, y+30)], fill=colour)
logo.alpha_composite(strip.resize((1100, 120), scale), (0, 440))
logo.save(ui / 'logo-blank.webp', quality=91, method=5)
font = ImageFont.truetype(str(source / 'Inter-ExtraBoldItalic.otf'), 114)
tag = 'Square courses, chaos all round.'
l, t, r, b = draw.textbbox((0, 0), tag, font=font)
draw.text(((2200-l-r)/2, (234-t-b)/2), tag, font=font, fill='#fff9dd')
logo.alpha_composite(strip.resize((1100, 120), scale), (0, 440))
logo.save(ui / 'logo.webp', quality=91, method=5)

art = Image.open(source / 'course.png').convert('RGB')
W, H = art.size

def sky_behind(box):
    x0, y0, x1, y1 = box
    left = art.crop((x0, y0, x0 + 1, y1)).resize((x1 - x0, y1 - y0))
    right = art.crop((x1 - 1, y0, x1, y1)).resize((x1 - x0, y1 - y0))
    return Image.composite(right, left, Image.linear_gradient('L').rotate(90).resize((x1 - x0, y1 - y0)))

# Paint out the cloud cut by the right edge; lift the one the title would hide to fly it on the right.
art.paste(art.crop((1618, 63, W, 64)).resize((W - 1618, 63)), (1618, 0))
CLOUD = (24, 124, 224, 179)
behind = sky_behind(CLOUD)
cloud = art.crop(CLOUD)
cloud_matte = ImageChops.difference(cloud, behind).convert('L').point(lambda v: max(0, min(255, (v - 10) * 6)))
art.paste(behind, CLOUD[:2])
# Keep the title and the island 72 px in from the sides: the island (x 512-1725 in the art) is scaled to 0.6 with
# its right edge on the margin and its dirt running off the bottom; the sky is stretched out from the art's edges.
s, island_right = 0.6, 1128
L, T = round(island_right / s - 1725), round(630 / s - H)
R = round(1200 / s) - L - W
big = Image.new('RGB', (L + W + R, T + H))
big.paste(art, (L, T))
big.paste(art.crop((0, 0, 1, H)).resize((L, H)), (0, T))
big.paste(art.crop((W - 1, 0, W, H)).resize((R, H)), (L + W, T))
big.paste(art.crop((0, 0, W, 1)).resize((W, T)), (L, 0))
big.paste(art.getpixel((0, 0)), (0, 0, L, T))
big.paste(art.getpixel((W - 1, 0)), (L + W, 0, L + W + R, T))
card = big.resize((1200, 630), scale)
edge = Image.new('L', card.size, 255)
ImageDraw.Draw(edge).rectangle((L * s + 12, T * s + 12, (L + W) * s - 12, 630), fill=0)
card = Image.composite(card.filter(ImageFilter.GaussianBlur(10)), card, edge.filter(ImageFilter.GaussianBlur(10)))
glow = Image.new('L', card.size)
ImageDraw.Draw(glow).rectangle((0, 0, round(L * s) + 120, round(T * s) + 110), fill=255)
card = Image.composite(card.filter(ImageFilter.GaussianBlur(45)), card, glow.filter(ImageFilter.GaussianBlur(50)))
size = (round(cloud.width * s), round(cloud.height * s))
card.paste(cloud.resize(size, scale), (1008, 40), cloud_matte.resize(size, scale))
brand = logo.resize((400, 204), scale)
card.paste(brand, (72, 150), brand)
out = Path('public/assets/img/og-image.jpg')
card.save(out, quality=89, optimize=True, subsampling=2, progressive=True)
assert out.stat().st_size < 250_000
```

After a logo change, regenerate the launch images and check that the bar still fits the panel. Run `npm run build` and check the social URLs in `dist/index.html`.
