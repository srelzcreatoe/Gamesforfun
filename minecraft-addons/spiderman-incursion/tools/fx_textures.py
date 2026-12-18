"""Textures for the effect models added in 2.1 (seeded, so every build gives the same pixels).

Run: python3 tools/fx_textures.py   (build_assets.py also regenerates other textures with fresh
noise, so this file is kept separate and only writes its own images.)
"""
import math
import os
import random

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENT = os.path.join(ROOT, 'packs', 'RP', 'textures', 'spidey', 'entity')


def clamp(v):
    return max(0, min(255, int(v)))


def sym_aura():
    """Wet black symbiote: near-black with blue-violet sheen and thin white highlights."""
    rnd = random.Random(96283)
    w, h = 64, 32
    im = Image.new('RGBA', (w, h))
    px = im.load()
    for y in range(h):
        for x in range(w):
            n = rnd.random()
            sheen = (math.sin(x * 0.55 + y * 0.18) + 1) * 0.5
            base = 9 + n * 7 + sheen * 14
            px[x, y] = (clamp(base * 0.9), clamp(base * 0.85), clamp(base * 1.35 + 4), 255)
    # glossy streaks running along the length (the cubes' long sides map along x and y)
    for _ in range(46):
        x0, y0 = rnd.randrange(w), rnd.randrange(h)
        ln = rnd.randint(2, 6)
        horiz = rnd.random() < 0.5
        for k in range(ln):
            x, y = (x0 + k, y0) if horiz else (x0, y0 + k)
            if 0 <= x < w and 0 <= y < h:
                fade = 1 - abs(k - ln / 2) / (ln / 2 + 0.5)
                r, g, b, _ = px[x, y]
                px[x, y] = (clamp(r + 120 * fade), clamp(g + 120 * fade), clamp(b + 150 * fade), 255)
    # a faint violet vein glow
    for _ in range(10):
        x, y = rnd.randrange(w), rnd.randrange(h)
        for k in range(rnd.randint(3, 7)):
            x = (x + rnd.choice((-1, 0, 1))) % w
            y = (y + 1) % h
            r, g, b, _ = px[x, y]
            px[x, y] = (clamp(r + 28), clamp(g + 6), clamp(b + 46), 255)
    im.save(os.path.join(ENT, 'sym_aura.png'))


def particle_cells():
    """Adds cells to the particle atlas (8x8 cells on 64x64): 10 = a slash streak, 11 = a soft dot."""
    path = os.path.join(ROOT, 'packs', 'RP', 'textures', 'spidey', 'particles.png')
    im = Image.open(path).convert('RGBA')
    px = im.load()
    def cell(n):
        return (n % 8) * 8, (n // 8) * 8
    cx, cy = cell(10)
    for y in range(8):
        for x in range(8):
            # bright core along the middle row, tapering at both ends
            v = max(0.0, 1 - abs(y - 3.5) / 2.2) * (1 - abs(x - 3.5) / 4.6)
            px[cx + x, cy + y] = (255, 255, 255, clamp(255 * v))
    cx, cy = cell(11)
    for y in range(8):
        for x in range(8):
            d = math.hypot(x - 3.5, y - 3.5) / 3.8
            px[cx + x, cy + y] = (255, 255, 255, clamp(255 * max(0.0, 1 - d) ** 1.4))
    im.save(path)


def main():
    os.makedirs(ENT, exist_ok=True)
    sym_aura()
    particle_cells()
    print('fx textures ok')


if __name__ == '__main__':
    main()
