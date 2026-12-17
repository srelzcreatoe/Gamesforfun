"""Menu textures in a console-game style: dark teal glass panels, thin cyan lines, tiles that light
up cyan when selected. Original artwork. Every panel is a nine-slice so borders stay crisp."""
import math

from PIL import Image, ImageDraw, ImageFilter

CYAN = (46, 222, 232)
CYAN_DIM = (40, 120, 130)
DARK = (9, 20, 26)
RED = (214, 28, 44)


def _grad(w, h, top, bottom, alpha=255):
    img = Image.new('RGBA', (w, h))
    px = img.load()
    for y in range(h):
        t = y / max(1, h - 1)
        c = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3))
        for x in range(w):
            px[x, y] = c + (alpha,)
    return img


def panel():
    """Main window, 64x64, nine-slice 8."""
    img = _grad(64, 64, (14, 32, 40), (6, 14, 19), 238)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 63, 63], outline=CYAN_DIM + (255,))
    # corner brackets
    for (x, y, sx, sy) in [(1, 1, 1, 1), (62, 1, -1, 1), (1, 62, 1, -1), (62, 62, -1, -1)]:
        d.line([(x, y), (x + 6 * sx, y)], fill=CYAN + (255,))
        d.line([(x, y), (x, y + 6 * sy)], fill=CYAN + (255,))
    return img


def header():
    """Top bar, 64x24, nine-slice [4, 4, 4, 4]: near-black strip with a cyan underline."""
    img = _grad(64, 24, (4, 10, 13), (10, 24, 30), 250)
    d = ImageDraw.Draw(img)
    d.line([(0, 22), (63, 22)], fill=CYAN + (255,))
    d.line([(0, 23), (63, 23)], fill=(20, 90, 100, 255))
    return img


def tab():
    """Active tab under the title, 32x16, nine-slice 3: cyan bar at the bottom."""
    img = Image.new('RGBA', (32, 16), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 31, 15], fill=(18, 60, 70, 170))
    d.rectangle([0, 13, 31, 15], fill=CYAN + (255,))
    return img


def tile(state):
    """List tile, 32x32, nine-slice 4."""
    img = Image.new('RGBA', (32, 32), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if state == 'default':
        d.rectangle([0, 0, 31, 31], fill=(17, 36, 44, 235), outline=(52, 92, 102, 255))
        d.line([(1, 1), (30, 1)], fill=(70, 120, 130, 160))
    elif state == 'hover':
        d.rectangle([0, 0, 31, 31], fill=(22, 74, 86, 245), outline=CYAN + (255,))
        d.rectangle([1, 1, 30, 30], outline=(120, 240, 248, 120))
        d.rectangle([0, 0, 2, 31], fill=CYAN + (255,))
    elif state == 'pressed':
        d.rectangle([0, 0, 31, 31], fill=CYAN + (255,), outline=(220, 255, 255, 255))
    elif state == 'locked':
        d.rectangle([0, 0, 31, 31], fill=(12, 20, 24, 220), outline=(40, 52, 58, 255))
    return img


def card():
    """Info card, 64x64, nine-slice [6, 18, 6, 6]: dark body, cyan title band on top."""
    img = _grad(64, 64, (10, 24, 30), (6, 13, 17), 245)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 63, 15], fill=(28, 150, 160, 255))
    d.rectangle([0, 0, 63, 1], fill=(160, 250, 255, 255))
    d.rectangle([0, 0, 63, 63], outline=CYAN_DIM + (255,))
    d.line([(0, 16), (63, 16)], fill=CYAN + (255,))
    return img


def glow():
    """Soft light behind the character preview, 128x128 (stretched, no nine-slice)."""
    n = 256
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    px = img.load()
    for y in range(n):
        for x in range(n):
            dx, dy = (x - n / 2) / (n / 2), (y - n * 0.55) / (n / 2)
            r = math.sqrt(dx * dx * 1.6 + dy * dy)
            a = max(0.0, 1 - r) ** 1.8
            c = (int(30 + 180 * a), int(70 + 60 * a), int(90 + 40 * a))
            px[x, y] = c + (int(150 * a),)
    return img.resize((128, 128), Image.LANCZOS)


def floor():
    """Glowing ring the character stands on, 128x32."""
    img = Image.new('RGBA', (512, 128), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse([20, 30, 492, 110], outline=CYAN + (230,), width=6)
    d.ellipse([90, 48, 422, 92], outline=(150, 245, 250, 150), width=3)
    soft = img.filter(ImageFilter.GaussianBlur(6))
    soft.alpha_composite(img)
    return soft.resize((128, 32), Image.LANCZOS)


def badge():
    """Small square badge for the level number, 32x32, nine-slice 4."""
    img = Image.new('RGBA', (32, 32), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 31, 31], fill=RED + (240,), outline=(255, 120, 130, 255))
    return img


NINESLICE = {
    'ps_panel': (8, (64, 64)),
    'ps_header': ([4, 4, 4, 4], (64, 24)),
    'ps_tab': (3, (32, 16)),
    'ps_tile': (4, (32, 32)),
    'ps_tile_hover': (4, (32, 32)),
    'ps_tile_pressed': (4, (32, 32)),
    'ps_tile_locked': (4, (32, 32)),
    'ps_card': ([6, 18, 6, 6], (64, 64)),
    'ps_badge': (4, (32, 32)),
}


def textures():
    return {
        'ps_panel': panel(),
        'ps_header': header(),
        'ps_tab': tab(),
        'ps_tile': tile('default'),
        'ps_tile_hover': tile('hover'),
        'ps_tile_pressed': tile('pressed'),
        'ps_tile_locked': tile('locked'),
        'ps_card': card(),
        'ps_glow': glow(),
        'ps_floor': floor(),
        'ps_badge': badge(),
    }
