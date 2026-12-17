"""Textures for the web rope / tendril / zap line, the Spider-Drone and the Web Shield (original art)."""
import math
import random

from PIL import Image, ImageDraw


def line_tex(kind):
    """64x32, uniform along the rope (it is stretched along its length)."""
    base, hi, lo = {
        'web': ((236, 240, 246), (255, 255, 255), (176, 186, 198)),
        'dark': ((30, 30, 38), (120, 120, 140), (8, 8, 12)),
        'tendril': ((16, 12, 22), (96, 70, 140), (2, 2, 4)),
        'zap': ((150, 240, 255), (255, 255, 255), (60, 160, 255)),
    }[kind]
    img = Image.new('RGBA', (64, 32), base + (255,))
    px = img.load()
    rnd = random.Random(kind)
    for y in range(32):
        for x in range(64):
            t = (math.sin(x * 0.9 + rnd.random() * 0.3) + 1) / 2
            c = tuple(int(lo[i] + (hi[i] - lo[i]) * (0.35 + 0.65 * t)) for i in range(3))
            if kind == 'tendril' and (x + y) % 7 == 0:
                c = (140, 110, 200)
            px[x, y] = c + (255,)
    return img


def drone_tex():
    img = Image.new('RGBA', (32, 32), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 25, 10], fill=(190, 24, 34, 255))          # abdomen
    d.rectangle([7, 0, 12, 6], fill=(220, 40, 50, 255))           # abdomen top
    d.line([(9, 0), (9, 6)], fill=(20, 20, 26, 255))              # spider stripe
    d.line([(7, 3), (12, 3)], fill=(20, 20, 26, 255))
    d.rectangle([0, 11, 15, 16], fill=(40, 40, 52, 255))          # head
    d.rectangle([16, 11, 27, 14], fill=(70, 200, 255, 255))       # thruster glow
    d.rectangle([26, 0, 29, 2], fill=(200, 200, 210, 255))        # antenna
    d.rectangle([24, 4, 31, 5], fill=(255, 255, 255, 255))        # eyes
    d.rectangle([0, 20, 11, 21], fill=(60, 64, 80, 255))          # legs
    return img


def shield_tex():
    img = Image.new('RGBA', (32, 32), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    col = (225, 245, 255, 255)
    cx, cy = 16, 30
    for k in range(7):
        a = math.pi + k * math.pi / 6
        d.line([(cx, cy), (cx + math.cos(a) * 34, cy + math.sin(a) * 34)], fill=col, width=1)
    for r in (8, 15, 22, 29):
        pts = [(cx + math.cos(math.pi + k * math.pi / 12) * r, cy + math.sin(math.pi + k * math.pi / 12) * r)
               for k in range(13)]
        d.line(pts, fill=col, width=1)
    d.rectangle([0, 0, 31, 31], outline=(170, 225, 255, 255))
    return img


TEXTURES = {
    'web_line_web': lambda: line_tex('web'),
    'web_line_dark': lambda: line_tex('dark'),
    'web_line_tendril': lambda: line_tex('tendril'),
    'web_line_zap': lambda: line_tex('zap'),
    'spider_drone': drone_tex,
    'web_shield': shield_tex,
}
