"""16x16 vanilla-style item icons: hand-drawn ASCII art plus a few procedural shapes."""
import math

from PIL import Image

from modelkit import hex_rgb

OUT = '#1c1410'   # default outline colour for 'k'


def draw(rows, pal):
    """rows: up to 16 strings; '.' = transparent; other chars map through pal (k defaults to outline)."""
    assert len(rows) <= 16, len(rows)
    img = Image.new('RGBA', (16, 16), (0, 0, 0, 0))
    top = (16 - len(rows)) // 2
    for y, row in enumerate(rows):
        assert len(row) <= 16, (row, len(row))
        left = (16 - len(row)) // 2 if len(row) < 16 else 0
        for x, ch in enumerate(row):
            if ch == '.':
                continue
            col = pal.get(ch, OUT if ch == 'k' else None)
            assert col is not None, f'no colour for {ch!r}'
            r, g, b, a = hex_rgb(col)
            img.putpixel((left + x, top + y), (r, g, b, a))
    return img


def _mix(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def orb(base, light, dark, rx=5.5, ry=5.5, cx=7.5, cy=7.5, spots=None, glow=None):
    """Shaded sphere / egg with a pixel outline (used for pearls, eyes, eggs, embers)."""
    img = Image.new('RGBA', (16, 16), (0, 0, 0, 0))
    b, l, d = hex_rgb(base)[:3], hex_rgb(light)[:3], hex_rgb(dark)[:3]
    inside = [[False] * 16 for _ in range(16)]
    for y in range(16):
        for x in range(16):
            nx, ny = (x - cx) / rx, (y - cy) / ry
            r2 = nx * nx + ny * ny
            if r2 <= 1.0:
                inside[y][x] = True
                shade = -0.55 * nx - 0.65 * ny + 0.45 * math.sqrt(max(0, 1 - r2))
                col = _mix(b, l, min(1, shade)) if shade > 0 else _mix(b, d, min(1, -shade * 1.4))
                img.putpixel((x, y), col + (255,))
    for y in range(16):
        for x in range(16):
            if not inside[y][x] and any(0 <= x + dx < 16 and 0 <= y + dy < 16 and inside[y + dy][x + dx]
                                        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                img.putpixel((x, y), hex_rgb(OUT))
    hx, hy = int(cx - rx * 0.4), int(cy - ry * 0.45)
    img.putpixel((hx, hy), (255, 255, 255, 255))
    if spots:
        for (x, y), c in spots.items():
            if inside[y][x]:
                img.putpixel((x, y), hex_rgb(c))
    return img


def overlay(img, rows, pal):
    """Paint extra ASCII detail on top of an existing icon (rows are full 16-wide)."""
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch != '.':
                img.putpixel((x, y), hex_rgb(pal.get(ch, OUT)))
    return img
