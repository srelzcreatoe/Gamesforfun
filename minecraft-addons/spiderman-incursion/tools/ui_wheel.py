"""Textures for the radial Spider Wheel menu (original artwork)."""
import math

from PIL import Image, ImageDraw, ImageFilter

S = 512


def _web(d, cx, cy, r, color, width, spokes=12, rings=5):
    for k in range(spokes):
        a = k * 2 * math.pi / spokes
        d.line([(cx, cy), (cx + math.cos(a) * r, cy + math.sin(a) * r)], fill=color, width=width)
    for ring in range(1, rings + 1):
        rr = r * ring / rings
        pts = []
        for k in range(spokes + 1):
            a = k * 2 * math.pi / spokes
            pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))
        for k in range(spokes):
            p0, p1 = pts[k], pts[k + 1]
            mx, my = (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2
            mx += (cx - mx) * 0.08
            my += (cy - my) * 0.08
            d.line([p0, (mx, my), p1], fill=color, width=width)


def wheel_bg():
    """Big dark disc with a red rim and a faint web, 256x256."""
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse([8, 8, S - 8, S - 8], fill=(120, 8, 16, 255))
    d.ellipse([22, 22, S - 22, S - 22], fill=(20, 12, 24, 235))
    web = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    _web(ImageDraw.Draw(web), S / 2, S / 2, S / 2 - 30, (255, 255, 255, 34), 3)
    img.alpha_composite(web)
    # inner hub ring
    d.ellipse([S / 2 - 118, S / 2 - 92, S / 2 + 118, S / 2 + 92], outline=(200, 30, 40, 200), width=6)
    d.ellipse([S / 2 - 112, S / 2 - 86, S / 2 + 112, S / 2 + 86], fill=(8, 6, 12, 220))
    rim = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(rim).arc([14, 14, S - 14, S - 14], 200, 320, fill=(255, 140, 140, 150), width=8)
    img.alpha_composite(rim.filter(ImageFilter.GaussianBlur(3)))
    return img.resize((256, 256), Image.LANCZOS)


def wheel_button(state):
    """Round button for the wheel, 64x64."""
    n = 256
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    rim, fill_hi, fill_lo = {
        'default': ((170, 20, 30, 255), (52, 40, 64), (14, 10, 20)),
        'hover': ((255, 200, 60, 255), (110, 30, 40), (40, 8, 14)),
        'pressed': ((120, 10, 20, 255), (24, 16, 30), (8, 4, 10)),
    }[state]
    d.ellipse([6, 6, n - 6, n - 6], fill=rim)
    inner = Image.new('L', (n, n), 0)
    ImageDraw.Draw(inner).ellipse([22, 22, n - 22, n - 22], fill=255)
    grad = Image.new('RGBA', (n, n))
    px = grad.load()
    for y in range(n):
        for x in range(n):
            t = min(1.0, math.hypot(x / n - 0.42, y / n - 0.35) / 0.6)
            px[x, y] = tuple(int(fill_hi[i] + (fill_lo[i] - fill_hi[i]) * t) for i in range(3)) + (240,)
    img.paste(grad, (0, 0), inner)
    gl = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    ImageDraw.Draw(gl).arc([26, 26, n - 26, n - 26], 200, 300, fill=(255, 255, 255, 90), width=10)
    img.alpha_composite(gl.filter(ImageFilter.GaussianBlur(4)))
    return img.resize((64, 64), Image.LANCZOS)
