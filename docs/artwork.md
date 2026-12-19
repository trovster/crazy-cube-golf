# Crazy Cube Golf artwork

**Crazy Cube Golf (CCG)** uses the tagline **Square courses, chaos all round.** The theme colour is `#1f6b3a`.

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

The app icons share one grass cube, golf ball and pennant on a full-bleed green square. The operating system supplies the corner mask. `public/site.webmanifest` uses relative icon URLs, scope and start URL so it works under the GitHub Pages repository path. In `index.html`, Vite expands `%BASE_URL%` for local files and the site metadata plugin expands `__SITE_URL__` for absolute social URLs.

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
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

source = Path(os.environ['ART_DIR'])
ui = Path('public/assets/ui')
scale = Image.Resampling.LANCZOS
mark = Image.open(source / 'icon.png').crop((101, 3, 1153, 1254))
for name, size in [('favicon-32', 32), ('apple-touch-icon', 180), ('icon-192', 192), ('icon-512', 512)]:
    icon = Image.new('RGB', (size, size), '#1f6b3a')
    fg = ImageOps.contain(mark, (round(size * 0.91),) * 2, scale)
    icon.paste(fg, ((size - fg.width) // 2, (size - fg.height) // 2), fg)
    if size > 32:
        icon = icon.quantize(256, dither=Image.Dither.NONE)
    icon.save(ui / f'{name}.png', optimize=True)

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

art = Image.open(source / 'course.png')
card = Image.new('RGB', (1200, 630))
# Give the lettering more room in the sky without covering the near-left green.
card.paste(art.crop((0, 0, 500, 907)).resize((445, 580), scale), (0, 50))
card.paste(art.crop((500, 0, 1734, 907)).resize((755, 580), scale), (445, 50))
sky = card.crop((0, 50, 1200, 51)).resize((1200, 50)).filter(ImageFilter.GaussianBlur(6))
card.paste(sky, (0, 0))
brand = logo.resize((442, 225), scale)
card.paste(brand, (32, 191), brand)
out = Path('public/assets/img/og-image.jpg')
card.save(out, quality=89, optimize=True, subsampling=2, progressive=True)
assert out.stat().st_size < 250_000
```

After a logo change, regenerate the launch images and check that the bar still fits the panel. Run `npm run build` and check the social URLs in `dist/index.html`.
