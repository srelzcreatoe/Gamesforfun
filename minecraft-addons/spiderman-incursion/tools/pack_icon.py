"""Draws the 256x256 pack_icon.png for both packs: half Spider-Man, half Doom, two worlds colliding
behind them. The faces are close-ups of the add-on's own models (preview scene 'face', rendered on
black and on white so the outline can be cut out exactly). Pass the folder with the four renders:
face_spider_000000.png, face_spider_ffffff.png, face_doom_000000.png, face_doom_ffffff.png."""
import math
import os
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
N = 1024


def cutout(folder, who):
    k = np.asarray(Image.open(os.path.join(folder, f'face_{who}_000000.png')).convert('RGB')).astype(float)
    w = np.asarray(Image.open(os.path.join(folder, f'face_{who}_ffffff.png')).convert('RGB')).astype(float)
    a = np.clip(1 - (w - k).mean(axis=2) / 255, 0, 1)
    rgb = np.where(a[..., None] > 0.01, k / np.maximum(a[..., None], 0.01), 0)
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), a * 255]).astype('uint8'), 'RGBA')


def planet(size, base, land, light, seed):
    """A blocky little world, lit from one side."""
    rng = np.random.default_rng(seed)
    cells = 26
    noise = np.zeros((cells, cells))
    for f, amp in ((4, 1.0), (7, 0.6), (13, 0.35)):
        g = Image.fromarray((rng.random((f, f)) * 255).astype('uint8')).resize((cells, cells), Image.BICUBIC)
        noise += np.asarray(g) / 255 * amp
    noise = (noise - noise.min()) / (noise.max() - noise.min())
    out = Image.new('RGBA', (cells, cells))
    px = out.load()
    for y in range(cells):
        for x in range(cells):
            dx, dy = (x + 0.5) / cells * 2 - 1, (y + 0.5) / cells * 2 - 1
            r = math.hypot(dx, dy)
            if r > 1:
                continue
            z = math.sqrt(1 - r * r)
            lum = max(0.12, dx * light[0] + dy * light[1] + z * 0.55) * 1.15
            c = land if noise[y, x] > 0.52 else base
            px[x, y] = tuple(int(min(255, v * lum)) for v in c) + (255,)
    return out.resize((size, size), Image.NEAREST)


def glow(im, color, radius, gain=1.0):
    a = im.getchannel('A').filter(ImageFilter.GaussianBlur(radius)).point(lambda v: int(min(255, v * gain)))
    g = Image.new('RGBA', im.size, color + (0,))
    g.putalpha(a)
    return g


def icon(folder):
    # sky: crimson on the left, green on the right, dark towards the edges
    yy, xx = np.mgrid[0:N, 0:N] / N
    left, right = np.array([176, 20, 44]), np.array([18, 128, 62])
    t = np.clip((xx - 0.5 + (yy - 0.5) * 0.24) * 5 + 0.5, 0, 1)[..., None]
    c = left * (1 - t) + right * t
    fall = np.clip(1.12 - np.hypot(xx - 0.5, yy - 0.34) * 1.25, 0.1, 1)[..., None]
    im = Image.fromarray(np.dstack([c * fall, np.full((N, N), 255)]).astype('uint8'), 'RGBA')
    # rays from the point of impact
    rays = Image.new('RGBA', (N, N))
    d = ImageDraw.Draw(rays)
    cx, cy = N * 0.5, N * 0.2
    for k in range(22):
        a = k / 22 * math.tau + 0.08
        w = 0.05 if k % 2 else 0.09
        d.polygon([(cx, cy), (cx + math.cos(a - w) * 1500, cy + math.sin(a - w) * 1500), (cx + math.cos(a + w) * 1500, cy + math.sin(a + w) * 1500)],
                  fill=(255, 236, 200, 34))
    im.alpha_composite(rays)
    # the two worlds
    for size, x, y, base, land, light, seed in ((430, -60, -110, (40, 96, 190), (74, 168, 84), (0.75, 0.55), 4),
                                                (430, N - 370, -110, (96, 40, 44), (206, 92, 52), (-0.75, 0.55), 9)):
        p = planet(size, base, land, light, seed)
        layer = Image.new('RGBA', (N, N))
        layer.alpha_composite(p, (max(0, x), max(0, y)), (max(0, -x), max(0, -y)))
        im.alpha_composite(glow(layer, (255, 210, 150), 26, 0.8))
        im.alpha_composite(layer)
    flash = Image.new('RGBA', (N, N))
    ImageDraw.Draw(flash).ellipse([cx - 90, cy - 170, cx + 90, cy + 130], fill=(255, 250, 230, 255))
    im.alpha_composite(flash.filter(ImageFilter.GaussianBlur(46)))
    # the two faces, split by a jagged tear
    size = int(N * 1.42)
    off = (int(N / 2 - size * 0.522), int(N * 0.1))
    off2 = (int(N / 2 - size * 0.478), int(N * 0.1))
    tear = [(0.55, 0.0), (0.5, 0.14), (0.56, 0.3), (0.47, 0.44), (0.54, 0.6), (0.45, 0.76), (0.5, 0.88), (0.44, 1.0)]
    line = [(int(x * N), int(y * N)) for x, y in tear]
    halves = Image.new('RGBA', (N, N))
    for who, o, side in (('spider', off, 0), ('doom', off2, 1)):
        face = cutout(folder, who).resize((size, size), Image.LANCZOS)
        layer = Image.new('RGBA', (N, N))
        layer.alpha_composite(face.crop((-o[0], 0, -o[0] + N, N - o[1])), (0, o[1]))
        mask = Image.new('L', (N, N), 0)
        poly = [(0, 0)] + line + [(0, N)] if side == 0 else [(N, 0)] + line + [(N, N)]
        ImageDraw.Draw(mask).polygon(poly, fill=255)
        layer.putalpha(ImageChops.multiply(layer.getchannel('A'), mask))
        halves.alpha_composite(layer)
    im.alpha_composite(glow(halves, (0, 0, 0), 26, 1.0))
    im.alpha_composite(halves)
    # the tear itself glows
    crack = Image.new('RGBA', (N, N))
    d = ImageDraw.Draw(crack)
    d.line(line, fill=(255, 176, 70, 255), width=40, joint='curve')
    im.alpha_composite(crack.filter(ImageFilter.GaussianBlur(20)))
    im.alpha_composite(crack.filter(ImageFilter.GaussianBlur(5)))
    d = ImageDraw.Draw(im)
    d.line(line, fill=(255, 246, 220, 255), width=13, joint='curve')
    # vignette and frame
    v = np.clip((np.hypot(xx - 0.5, yy - 0.5) - 0.44) * 2.1, 0, 0.75)
    im.alpha_composite(Image.fromarray(np.dstack([np.zeros((N, N, 3)), v * 255]).astype('uint8'), 'RGBA'))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, N - 1, N - 1], outline=(10, 6, 14, 255), width=26)
    d.rectangle([26, 26, N - 27, N - 27], outline=(255, 196, 84, 255), width=9)
    return im.convert('RGB').resize((256, 256), Image.LANCZOS)


if __name__ == '__main__':
    im = icon(sys.argv[1])
    for pack in ('BP', 'RP'):
        im.save(os.path.join(ROOT, 'packs', pack, 'pack_icon.png'))
    print('pack icons ok')
