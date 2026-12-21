"""HD 32x32 item icons added in 2.3 (same vector-then-downscale style as icons_hd.py).

All original artwork.
"""
import math

from PIL import Image, ImageChops, ImageDraw, ImageFilter

from icons_hd import S, layer, mask, gradient, fill, glow, finish, rgba, spider_emblem


def poly_mask(pts):
    m = mask()
    ImageDraw.Draw(m).polygon(pts, fill=255)
    return m


def sparkle(img, cx, cy, r, color):
    m = mask()
    d = ImageDraw.Draw(m)
    d.polygon([(cx, cy - r), (cx + r * 0.22, cy - r * 0.22), (cx + r, cy), (cx + r * 0.22, cy + r * 0.22),
               (cx, cy + r), (cx - r * 0.22, cy + r * 0.22), (cx - r, cy), (cx - r * 0.22, cy - r * 0.22)], fill=255)
    out = glow(img, m, color, radius=6, strength=1.2)
    fill(out, m, (255, 255, 255, 255))
    return out


# ------------------------------------------------------------------ Echo Fragment
def echo_fragment():
    """A faceted crystal with side shards inside a tilted golden ring, glowing cyan."""
    img = layer()
    cx = 128
    top, mid_y, bot = 22, 120, 236
    hw = 54
    body = poly_mask([(cx, top), (cx + hw, mid_y - 40), (cx + hw * 0.8, mid_y + 40), (cx, bot), (cx - hw * 0.8, mid_y + 40),
                      (cx - hw, mid_y - 40)])
    # back half of the ring
    ring_back = mask()
    ImageDraw.Draw(ring_back).arc([22, 96, 234, 168], 180, 360, fill=255, width=12)
    img = glow(img, ring_back, rgba('#ffb83d'), radius=8, strength=1.0)
    fill(img, ring_back, gradient(rgba('#fff0a8'), rgba('#c47a10'), angle=0))
    # side shards
    for sx, sy, s, ang in ((-1, 150, 0.55, -20), (1, 160, 0.45, 22)):
        x0 = cx + sx * 66
        pts = [(x0, sy - 70 * s), (x0 + 22 * s, sy - 10 * s), (x0, sy + 60 * s), (x0 - 22 * s, sy - 10 * s)]
        m = poly_mask(pts)
        img = glow(img, m, rgba('#58c8ff'), radius=10, strength=1.0)
        fill(img, m, gradient(rgba('#c4f4ff'), rgba('#2a5cd8'), angle=90))
    # the core crystal: glow, then four facets
    img = glow(img, body, rgba('#3cc8ff'), radius=22, strength=1.5)
    facets = [
        ([(cx, top), (cx - hw, mid_y - 40), (cx - hw * 0.8, mid_y + 40), (cx, bot)], ('#d8fbff', '#3f8cf0')),
        ([(cx, top), (cx + hw, mid_y - 40), (cx + hw * 0.8, mid_y + 40), (cx, bot)], ('#7fdcff', '#1a3fb8')),
        ([(cx, top), (cx - hw * 0.35, mid_y - 30), (cx, mid_y + 10), (cx + hw * 0.35, mid_y - 30)], ('#ffffff', '#9ae6ff')),
        ([(cx, mid_y + 10), (cx - hw * 0.5, mid_y + 50), (cx, bot), (cx + hw * 0.5, mid_y + 50)], ('#5ab8ff', '#2236a8')),
    ]
    for pts, (a, b) in facets:
        fill(img, poly_mask(pts), gradient(rgba(a), rgba(b), angle=90))
    # facet edges + golden veins
    lines = layer()
    dl = ImageDraw.Draw(lines)
    for pts, _ in facets:
        dl.line(pts + [pts[0]], fill=rgba('#e8fdff', 150), width=3)
    dl.line([(cx - 26, 80), (cx - 8, 112), (cx - 20, 150), (cx - 4, 190)], fill=rgba('#ffe48a', 220), width=5, joint='curve')
    img.alpha_composite(Image.composite(lines, layer(), body))
    # front half of the ring
    ring_front = mask()
    ImageDraw.Draw(ring_front).arc([22, 96, 234, 168], 0, 180, fill=255, width=14)
    img = glow(img, ring_front, rgba('#ffb83d'), radius=8, strength=1.2)
    fill(img, ring_front, gradient(rgba('#fff4c0'), rgba('#d4880f'), angle=0))
    img = sparkle(img, 70, 60, 26, rgba('#9ff0ff'))
    img = sparkle(img, 196, 206, 20, rgba('#ffe48a'))
    return finish(img)


# ------------------------------------------------------------------ Suit Token
def suit_token():
    """A gold coin with a spider emblem and a red enamel centre."""
    img = layer()
    coin = mask()
    ImageDraw.Draw(coin).ellipse([24, 24, 232, 232], fill=255)
    img = glow(img, coin, rgba('#ffcc40'), radius=10, strength=0.8)
    fill(img, coin, gradient(rgba('#fff2a0'), rgba('#a86a08'), angle=60))
    inner = mask()
    ImageDraw.Draw(inner).ellipse([52, 52, 204, 204], fill=255)
    fill(img, inner, gradient(rgba('#e8343c'), rgba('#6a0a10'), angle=60))
    ring = mask()
    ImageDraw.Draw(ring).ellipse([52, 52, 204, 204], outline=255, width=8)
    fill(img, ring, gradient(rgba('#fff8c8'), rgba('#c48a18'), angle=60))
    em = mask()
    spider_emblem(ImageDraw.Draw(em), 128, 126, 46, 255)
    fill(img, em, gradient(rgba('#fff4b0'), rgba('#d09a20'), angle=90))
    # rim notches
    notch = mask()
    dn = ImageDraw.Draw(notch)
    for k in range(24):
        a = k * 2 * math.pi / 24
        dn.line([(128 + math.cos(a) * 96, 128 + math.sin(a) * 96), (128 + math.cos(a) * 104, 128 + math.sin(a) * 104)],
                fill=255, width=5)
    fill(img, notch, rgba('#8a5406', 200))
    shine = mask()
    ImageDraw.Draw(shine).arc([40, 40, 216, 216], 200, 260, fill=255, width=10)
    fill(img, shine, rgba('#ffffff', 190))
    return finish(img)


# ------------------------------------------------------------------ Echo Cure
def cure_kit():
    """An auto-injector full of glowing gold serum, with a cyan cap."""
    img = layer()
    body = mask()
    d = ImageDraw.Draw(body)
    d.rounded_rectangle([96, 40, 160, 210], radius=22, fill=255)
    tube = body.rotate(-35, resample=Image.BICUBIC, center=(128, 128))
    img = glow(img, tube, rgba('#ffd04a'), radius=14, strength=1.0)
    fill(img, tube, gradient(rgba('#f2f4f8'), rgba('#7d8794'), angle=0))
    serum = mask()
    ImageDraw.Draw(serum).rounded_rectangle([108, 70, 148, 178], radius=14, fill=255)
    serum = serum.rotate(-35, resample=Image.BICUBIC, center=(128, 128))
    img = glow(img, serum, rgba('#ffe060'), radius=8, strength=1.4)
    fill(img, serum, gradient(rgba('#fff7b0'), rgba('#e09a10'), angle=90))
    cap = mask()
    ImageDraw.Draw(cap).rounded_rectangle([100, 22, 156, 56], radius=10, fill=255)
    cap = cap.rotate(-35, resample=Image.BICUBIC, center=(128, 128))
    fill(img, cap, gradient(rgba('#8ff2ff'), rgba('#1a7ab8'), angle=90))
    needle = mask()
    ImageDraw.Draw(needle).rectangle([124, 210, 132, 246], fill=255)
    needle = needle.rotate(-35, resample=Image.BICUBIC, center=(128, 128))
    fill(img, needle, rgba('#d8dde4'))
    img = sparkle(img, 70, 190, 22, rgba('#ffe48a'))
    return finish(img)


# ------------------------------------------------------------------ Electro Core
def electro_core():
    """A glass capacitor with a crackling blue arc inside."""
    img = layer()
    glass = mask()
    ImageDraw.Draw(glass).rounded_rectangle([70, 46, 186, 210], radius=30, fill=255)
    img = glow(img, glass, rgba('#40c8ff'), radius=18, strength=1.3)
    fill(img, glass, gradient(rgba('#1a3a7a'), rgba('#081430'), angle=90))
    for y0 in (30, 196):
        cap = mask()
        ImageDraw.Draw(cap).rounded_rectangle([60, y0, 196, y0 + 30], radius=8, fill=255)
        fill(img, cap, gradient(rgba('#c8ced8'), rgba('#4a5260'), angle=90))
    arc = mask()
    da = ImageDraw.Draw(arc)
    pts = [(128, 60), (110, 96), (146, 120), (104, 150), (140, 176), (124, 200)]
    da.line(pts, fill=255, width=10, joint='curve')
    da.line([(146, 120), (172, 136)], fill=255, width=6)
    da.line([(104, 150), (84, 166)], fill=255, width=6)
    img = glow(img, arc, rgba('#5ad8ff'), radius=10, strength=1.8)
    fill(img, arc, rgba('#f0fcff'))
    shine = mask()
    ImageDraw.Draw(shine).rounded_rectangle([82, 64, 96, 190], radius=6, fill=255)
    fill(img, shine, rgba('#ffffff', 70))
    return finish(img)


# ------------------------------------------------------------------ Goblin Tech
def goblin_tech():
    """A pumpkin-shaped grenade in green and gold with a glowing orange slit."""
    img = layer()
    ball = mask()
    ImageDraw.Draw(ball).ellipse([40, 56, 216, 228], fill=255)
    img = glow(img, ball, rgba('#7cff4a'), radius=10, strength=0.7)
    fill(img, ball, gradient(rgba('#c48a28'), rgba('#5a3a08'), angle=60))
    ribs = mask()
    dr = ImageDraw.Draw(ribs)
    for x0 in (64, 96, 128, 160, 192):
        dr.arc([x0 - 70, 56, x0 + 70 - 64 + 64, 228], 250, 290, fill=255, width=6)
    for k in range(-2, 3):
        dr.line([(128 + k * 30, 64), (128 + k * 42, 220)], fill=255, width=5)
    fill(img, ImageChops.multiply(ribs, ball), rgba('#3a2404', 170))
    face = mask()
    df = ImageDraw.Draw(face)
    df.polygon([(80, 120), (118, 134), (84, 146)], fill=255)
    df.polygon([(176, 120), (138, 134), (172, 146)], fill=255)
    df.polygon([(78, 168), (100, 188), (128, 176), (156, 188), (178, 168), (156, 206), (128, 194), (100, 206)], fill=255)
    img = glow(img, face, rgba('#ff8a1a'), radius=10, strength=1.6)
    fill(img, face, gradient(rgba('#fff0a0'), rgba('#ff6a00'), angle=90))
    stem = mask()
    ImageDraw.Draw(stem).rounded_rectangle([112, 28, 144, 70], radius=6, fill=255)
    fill(img, stem, gradient(rgba('#5ad040'), rgba('#1e5a10'), angle=0))
    return finish(img)


# ------------------------------------------------------------------ Old Backpack
def backpack():
    """A worn red and blue backpack with a spider patch: one of the collectibles hidden around the world."""
    img = layer()
    body = mask()
    ImageDraw.Draw(body).rounded_rectangle([54, 50, 202, 232], radius=36, fill=255)
    img = glow(img, body, rgba('#ff4040'), radius=8, strength=0.5)
    fill(img, body, gradient(rgba('#e8343c'), rgba('#7a0c12'), angle=70))
    pocket = mask()
    ImageDraw.Draw(pocket).rounded_rectangle([82, 136, 174, 220], radius=20, fill=255)
    fill(img, pocket, gradient(rgba('#3a68e0'), rgba('#12266e'), angle=70))
    flap = mask()
    ImageDraw.Draw(flap).rounded_rectangle([64, 50, 192, 110], radius=30, fill=255)
    fill(img, flap, gradient(rgba('#f04a50'), rgba('#9a141a'), angle=90))
    straps = mask()
    ds = ImageDraw.Draw(straps)
    ds.rounded_rectangle([96, 26, 160, 56], radius=14, outline=255, width=12)
    ds.rectangle([90, 104, 102, 140], fill=255)
    ds.rectangle([154, 104, 166, 140], fill=255)
    fill(img, straps, rgba('#2a2a30'))
    em = mask()
    spider_emblem(ImageDraw.Draw(em), 128, 176, 26, 255)
    fill(img, em, rgba('#f2f2f6'))
    seams = mask()
    ImageDraw.Draw(seams).rounded_rectangle([60, 56, 196, 226], radius=32, outline=255, width=4)
    fill(img, seams, rgba('#ffd0c8', 110))
    return finish(img)


ICONS = {
    'echo_fragment': echo_fragment,
    'suit_token': suit_token,
    'cure_kit': cure_kit,
    'electro_core': electro_core,
    'goblin_tech': goblin_tech,
    'backpack': backpack,
}
