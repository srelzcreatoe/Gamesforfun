"""High-detail 32x32 item icons for the ability items, the Spider-Phone and the Web Shooters.

Drawn as vector shapes at 8x size with gradients, rim light and glow, then scaled down with
high-quality filtering and given a crisp dark outline so they read well in the hotbar.
All original artwork.
"""
import math

from PIL import Image, ImageChops, ImageDraw, ImageFilter

S = 256          # working size
OUT = 32         # final icon size


def rgba(h, a=255):
    h = h.lstrip('#')
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def layer():
    return Image.new('RGBA', (S, S), (0, 0, 0, 0))


def mask():
    return Image.new('L', (S, S), 0)


def gradient(c0, c1, angle=90, radial=False, center=(0.5, 0.5), radius=0.7):
    """Full-size gradient image (linear at `angle` degrees, or radial)."""
    g = Image.new('RGBA', (S, S))
    px = g.load()
    a = math.radians(angle)
    dx, dy = math.cos(a), math.sin(a)
    for y in range(S):
        for x in range(S):
            if radial:
                t = math.hypot(x / S - center[0], y / S - center[1]) / radius
            else:
                t = ((x / S - 0.5) * dx + (y / S - 0.5) * dy) + 0.5
            t = min(1.0, max(0.0, t))
            px[x, y] = tuple(int(c0[i] + (c1[i] - c0[i]) * t) for i in range(4))
    return g


def fill(base, m, paint):
    """Paint `paint` (color tuple or image) into `base` through mask `m`."""
    if isinstance(paint, tuple):
        paint = Image.new('RGBA', (S, S), paint)
    base.alpha_composite(Image.composite(paint, Image.new('RGBA', (S, S), (0, 0, 0, 0)), m))


def glow(base, m, color, radius=14, strength=1.0):
    g = Image.new('RGBA', (S, S), color)
    a = m.filter(ImageFilter.GaussianBlur(radius))
    if strength != 1.0:
        a = a.point(lambda v: min(255, int(v * strength)))
    g.putalpha(a)
    out = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    out.alpha_composite(g)
    out.alpha_composite(base)
    return out


def finish(img, outline=(14, 12, 20, 255), size=None):
    """Scale down and add a 1px outline around the opaque shape."""
    OUT = size or globals()['OUT']
    small = img.resize((OUT, OUT), Image.LANCZOS)
    a = small.getchannel('A').point(lambda v: 255 if v > 60 else 0)
    grown = a.filter(ImageFilter.MaxFilter(3))
    ring = ImageChops.subtract(grown, a)
    out = Image.new('RGBA', (OUT, OUT), (0, 0, 0, 0))
    o = Image.new('RGBA', (OUT, OUT), outline)
    out.paste(o, (0, 0), ring)
    # keep glows (low alpha) soft, the shape crisp
    out.alpha_composite(small)
    return out


def web_splat(d, cx, cy, r, color, width=6, rings=2, spokes=8, start=0.0):
    pts = []
    for k in range(spokes):
        a = start + k * 2 * math.pi / spokes
        pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
        d.line([(cx, cy), pts[-1]], fill=color, width=width)
    for ring in range(1, rings + 1):
        rr = r * ring / (rings + 0.6)
        ring_pts = []
        for k in range(spokes):
            a = start + k * 2 * math.pi / spokes
            ring_pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))
        for k in range(spokes):
            p0, p1 = ring_pts[k], ring_pts[(k + 1) % spokes]
            mx, my = (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2
            # sag toward the centre like a real web
            mx += (cx - mx) * 0.18
            my += (cy - my) * 0.18
            d.line([p0, (mx, my), p1], fill=color, width=max(2, width - 2), joint='curve')


def spider_emblem(d, cx, cy, s, color):
    """An original stylised spider: teardrop body and eight sweeping legs."""
    d.ellipse([cx - 0.22 * s, cy - 0.62 * s, cx + 0.22 * s, cy - 0.18 * s], fill=color)  # head
    d.polygon([(cx - 0.34 * s, cy - 0.2 * s), (cx + 0.34 * s, cy - 0.2 * s), (cx, cy + 0.9 * s)], fill=color)
    for side in (-1, 1):
        for k, (ax, ay, bx, by) in enumerate([(0.3, -0.35, 1.0, -0.95), (0.32, -0.2, 1.1, -0.25),
                                              (0.3, -0.05, 1.05, 0.35), (0.24, 0.1, 0.8, 0.95)]):
            p0 = (cx + side * ax * s, cy + ay * s)
            p1 = (cx + side * (ax + bx) * 0.55 * s, cy + (ay + by) * 0.45 * s - 0.12 * s)
            p2 = (cx + side * bx * s, cy + by * s)
            d.line([p0, p1, p2], fill=color, width=max(3, int(s * 0.11)), joint='curve')


# ---------------------------------------------------------------------------- icons
def organic_webs():
    img = layer()
    # forearm in suit colours, coming in from the lower left
    arm = mask()
    d = ImageDraw.Draw(arm)
    d.line([(30, 236), (118, 130)], fill=255, width=78)
    d.ellipse([84, 92, 162, 170], fill=255)
    fill(img, arm, gradient(rgba('#ff4a4a'), rgba('#8a0c12'), angle=35))
    # blue cuff
    cuff = mask()
    ImageDraw.Draw(cuff).line([(18, 250), (52, 210)], fill=255, width=80)
    cuff = ImageChops.multiply(cuff, arm)
    fill(img, cuff, gradient(rgba('#3a74ff'), rgba('#0d2470'), angle=35))
    # raised web lines on the glove
    lines = layer()
    dl = ImageDraw.Draw(lines)
    for k in range(-3, 4):
        dl.line([(60 + k * 22, 250), (150 + k * 22, 100)], fill=rgba('#3c0306', 200), width=4)
    for k in range(4):
        dl.arc([40 - k * 30, 90 - k * 30, 220 + k * 30, 270 + k * 30], 200, 320, fill=rgba('#3c0306', 200), width=4)
    img.alpha_composite(Image.composite(lines, layer(), arm))
    # rim light
    rim = ImageChops.subtract(arm, arm.filter(ImageFilter.GaussianBlur(6)).point(lambda v: 255 if v > 200 else 0))
    fill(img, ImageChops.multiply(rim, gradient((255, 255, 255, 255), (0, 0, 0, 255), angle=-60).getchannel('R')),
         rgba('#ffd2c8', 200))
    # the web: from the wrist up to a splat in the corner
    web = mask()
    dw = ImageDraw.Draw(web)
    dw.line([(140, 116), (176, 80), (204, 54)], fill=255, width=14, joint='curve')
    web_splat(dw, 206, 50, 44, 255, width=7, rings=2, spokes=9, start=0.3)
    img = glow(img, web, rgba('#9fe6ff'), radius=12, strength=1.6)
    fill(img, web, gradient(rgba('#ffffff'), rgba('#d6f4ff'), angle=45))
    # organic spinneret glow at the wrist
    sp = mask()
    ImageDraw.Draw(sp).ellipse([124, 104, 156, 136], fill=255)
    img = glow(img, sp, rgba('#ff7ad9'), radius=10, strength=1.4)
    fill(img, sp, gradient(rgba('#ffffff'), rgba('#ff9ad8'), radial=True, center=(0.55, 0.47), radius=0.07))
    return finish(img)


def web_gadgets():
    img = layer()
    # web burst behind
    web = mask()
    web_splat(ImageDraw.Draw(web), 128, 128, 120, 255, width=8, rings=3, spokes=10, start=0.15)
    img = glow(img, web, rgba('#c8f0ff'), radius=10, strength=1.2)
    fill(img, web, rgba('#f4fbff'))
    # the bomb: gunmetal sphere
    ball = mask()
    ImageDraw.Draw(ball).ellipse([58, 58, 198, 198], fill=255)
    fill(img, ball, gradient(rgba('#c9d3e0'), rgba('#1b2230'), radial=True, center=(0.4, 0.36), radius=0.42))
    # panel seams and prongs
    seams = layer()
    ds = ImageDraw.Draw(seams)
    ds.arc([58, 58, 198, 198], 0, 360, fill=rgba('#0b0e14'), width=6)
    ds.line([(66, 128), (190, 128)], fill=rgba('#0b0e14', 220), width=5)
    ds.arc([92, 60, 164, 196], 90, 270, fill=rgba('#0b0e14', 200), width=4)
    ds.arc([92, 60, 164, 196], 270, 90, fill=rgba('#0b0e14', 200), width=4)
    for a in (45, 135, 225, 315):
        r = math.radians(a)
        p0 = (128 + math.cos(r) * 66, 128 + math.sin(r) * 66)
        p1 = (128 + math.cos(r) * 86, 128 + math.sin(r) * 86)
        ds.line([p0, p1], fill=rgba('#8e98a8'), width=12)
        ds.ellipse([p1[0] - 8, p1[1] - 8, p1[0] + 8, p1[1] + 8], fill=rgba('#d8232b'))
    img.alpha_composite(seams)
    # glowing red core
    core = mask()
    ImageDraw.Draw(core).ellipse([104, 104, 152, 152], fill=255)
    img = glow(img, core, rgba('#ff2a2a'), radius=12, strength=1.8)
    fill(img, core, gradient(rgba('#fff1f1'), rgba('#d8141e'), radial=True, center=(0.48, 0.48), radius=0.1))
    # specular highlight
    hl = mask()
    ImageDraw.Draw(hl).ellipse([82, 74, 118, 100], fill=170)
    fill(img, hl.filter(ImageFilter.GaussianBlur(3)), rgba('#ffffff'))
    return finish(img)


def symbiote_powers():
    img = layer()
    body = mask()
    d = ImageDraw.Draw(body)
    # tendrils lashing out, tapering
    for a, ln, bend in [(-150, 110, 0.5), (-100, 118, -0.4), (-40, 116, 0.45), (15, 104, -0.5), (70, 110, 0.4),
                        (120, 106, -0.45), (170, 98, 0.5)]:
        r = math.radians(a)
        pts = []
        for k in range(14):
            t = k / 13
            ang = r + math.sin(t * math.pi * 1.3) * bend
            pts.append((128 + math.cos(ang) * ln * t, 128 + math.sin(ang) * ln * t))
        for k in range(13):
            w = int(30 * (1 - k / 13) + 4)
            d.line([pts[k], pts[k + 1]], fill=255, width=w)
            d.ellipse([pts[k + 1][0] - w / 2, pts[k + 1][1] - w / 2, pts[k + 1][0] + w / 2, pts[k + 1][1] + w / 2], fill=255)
    d.ellipse([64, 64, 192, 192], fill=255)
    # purple-blue aura
    img = glow(img, body, rgba('#6a2cff'), radius=7, strength=0.9)
    fill(img, body, gradient(rgba('#2c2c3e'), rgba('#020205'), radial=True, center=(0.42, 0.38), radius=0.5))
    # wet sheen
    sheen = mask()
    ds = ImageDraw.Draw(sheen)
    ds.arc([78, 74, 170, 166], 200, 280, fill=200, width=8)
    ds.ellipse([96, 88, 112, 100], fill=230)
    fill(img, sheen.filter(ImageFilter.GaussianBlur(2)), rgba('#c8d2ff'))
    # white spider emblem
    em = mask()
    spider_emblem(ImageDraw.Draw(em), 128, 128, 52, 255)
    fill(img, em, gradient(rgba('#ffffff'), rgba('#c9cfe0'), angle=90))
    return finish(img, outline=(4, 2, 10, 255))


def spider_phone():
    img = layer()
    shape = mask()
    ImageDraw.Draw(shape).rounded_rectangle([70, 20, 186, 236], radius=22, fill=255)
    shape = shape.rotate(-10, resample=Image.BICUBIC, center=(128, 128))
    fill(img, shape, gradient(rgba('#c0c8d6'), rgba('#3a4250'), angle=20))
    screen = mask()
    ImageDraw.Draw(screen).rounded_rectangle([80, 36, 176, 220], radius=12, fill=255)
    screen = screen.rotate(-10, resample=Image.BICUBIC, center=(128, 128))
    fill(img, screen, gradient(rgba('#ff3a3a'), rgba('#320308'), angle=100))
    # web pattern + emblem on the screen
    deco = mask()
    dd = ImageDraw.Draw(deco)
    web_splat(dd, 128, 120, 62, 120, width=3, rings=3, spokes=8, start=0.4)
    spider_emblem(dd, 128, 122, 30, 255)
    deco = deco.rotate(-10, resample=Image.BICUBIC, center=(128, 128))
    deco = ImageChops.multiply(deco, screen)
    fill(img, deco, rgba('#ffffff'))
    # glare
    glare = mask()
    ImageDraw.Draw(glare).polygon([(70, 20), (130, 20), (70, 140)], fill=70)
    glare = ImageChops.multiply(glare, screen.rotate(0))
    fill(img, glare, rgba('#ffffff'))
    # camera dot
    cam = mask()
    ImageDraw.Draw(cam).ellipse([118, 24, 130, 34], fill=255)
    fill(img, cam.rotate(-10, resample=Image.BICUBIC, center=(128, 128)), rgba('#0b0e14'))
    return finish(img)


def web_shooter():
    img = layer()
    # web strand out to the upper right
    web = mask()
    dw = ImageDraw.Draw(web)
    dw.line([(150, 96), (196, 56), (222, 36)], fill=255, width=9, joint='curve')
    web_splat(dw, 222, 34, 30, 255, width=5, rings=1, spokes=7, start=0.2)
    img = glow(img, web, rgba('#bff0ff'), radius=9, strength=1.3)
    fill(img, web, rgba('#ffffff'))
    # wrist band (seen at an angle)
    band = mask()
    db = ImageDraw.Draw(band)
    db.ellipse([28, 104, 214, 214], fill=255)
    db.ellipse([58, 124, 184, 196], fill=0)
    fill(img, band, gradient(rgba('#eef2f8'), rgba('#4a5262'), angle=80))
    back = mask()
    ImageDraw.Draw(back).arc([58, 124, 184, 196], 180, 360, fill=255, width=10)
    fill(img, back, rgba('#20242e'))
    # housing on top of the wrist
    house = mask()
    ImageDraw.Draw(house).rounded_rectangle([82, 84, 170, 140], radius=14, fill=255)
    fill(img, house, gradient(rgba('#d8dee8'), rgba('#5a6272'), angle=90))
    pad = mask()
    ImageDraw.Draw(pad).rounded_rectangle([96, 94, 140, 126], radius=8, fill=255)
    img = glow(img, pad, rgba('#ff2a2a'), radius=8, strength=1.0)
    fill(img, pad, gradient(rgba('#ff5a5a'), rgba('#9a0a12'), angle=90))
    noz = mask()
    ImageDraw.Draw(noz).rounded_rectangle([146, 92, 166, 112], radius=5, fill=255)
    fill(img, noz, rgba('#2a2f3a'))
    led = mask()
    ImageDraw.Draw(led).ellipse([150, 120, 162, 132], fill=255)
    img = glow(img, led, rgba('#6ad7ff'), radius=6, strength=1.6)
    fill(img, led, rgba('#bff4ff'))
    return finish(img)


# ---------------------------------------------------------------------------- ability badges (64x64)
BADGE = 64


def badge(ring_hi, ring_lo, inner_hi='#2a2436', inner_lo='#07060c'):
    """Round ability badge: metallic coloured ring, dark glassy disc. Returns (image, inner mask)."""
    img = layer()
    outer = mask()
    ImageDraw.Draw(outer).ellipse([6, 6, 250, 250], fill=255)
    fill(img, outer, gradient(rgba(ring_hi), rgba(ring_lo), angle=70))
    # bevel highlight on the ring
    hl = mask()
    ImageDraw.Draw(hl).arc([14, 14, 242, 242], 200, 300, fill=180, width=8)
    fill(img, hl.filter(ImageFilter.GaussianBlur(3)), rgba('#ffffff', 200))
    inner = mask()
    ImageDraw.Draw(inner).ellipse([30, 30, 226, 226], fill=255)
    fill(img, inner, gradient(rgba(inner_hi), rgba(inner_lo), radial=True, center=(0.42, 0.36), radius=0.62))
    # inner rim shadow
    rim = mask()
    ImageDraw.Draw(rim).ellipse([30, 30, 226, 226], outline=255, width=6)
    fill(img, rim.filter(ImageFilter.GaussianBlur(2)), rgba('#000000', 200))
    return img, inner


def gloss(img, inner):
    g = mask()
    ImageDraw.Draw(g).ellipse([52, 40, 204, 132], fill=60)
    g = ImageChops.multiply(g.filter(ImageFilter.GaussianBlur(10)), inner)
    fill(img, g, rgba('#ffffff'))
    return img


def ab_swing(organic=False):
    ring = ('#ff8be0', '#7a1466') if organic else ('#7fd4ff', '#0d3d8a')
    img, inner = badge(*ring)
    glyph = layer()
    # anchor splat top-left, web arc down to a swinging spider emblem bottom-right
    web = mask()
    dw = ImageDraw.Draw(web)
    web_splat(dw, 70, 70, 26, 255, width=5, rings=1, spokes=7, start=0.3)
    dw.line([(70, 70), (120, 130), (166, 168)], fill=255, width=9, joint='curve')
    # motion arc
    dw.arc([40, 60, 220, 240], 20, 75, fill=150, width=6)
    dw.arc([30, 50, 230, 250], 25, 70, fill=90, width=4)
    glyph = glow(glyph, web, rgba('#ffd2f4' if organic else '#bff0ff'), radius=8, strength=1.4)
    fill(glyph, web, rgba('#ffffff'))
    em = mask()
    spider_emblem(ImageDraw.Draw(em), 170, 170, 34, 255)
    glyph = glow(glyph, em, rgba('#ff2a2a'), radius=6, strength=1.2)
    fill(glyph, em, gradient(rgba('#ff4a4a'), rgba('#a00c12'), angle=90))
    img.alpha_composite(Image.composite(glyph, layer(), inner))
    return finish(gloss(img, inner), size=BADGE)


def ab_webs(organic=False):
    ring = ('#ffb3f0', '#8a1a78') if organic else ('#ffffff', '#6a7488')
    img, inner = badge(*ring)
    glyph = layer()
    # a web ball flying left-to-right with speed lines
    sl = mask()
    ds = ImageDraw.Draw(sl)
    for k, (y, ln) in enumerate([(104, 80), (128, 96), (152, 76)]):
        ds.line([(150 - ln, y), (138, y)], fill=200 - k * 30, width=8)
    fill(glyph, sl, rgba('#d8f4ff'))
    ball = mask()
    db = ImageDraw.Draw(ball)
    web_splat(db, 166, 128, 46, 255, width=7, rings=2, spokes=9, start=0.2)
    glyph = glow(glyph, ball, rgba('#ff9ae6' if organic else '#bff0ff'), radius=10, strength=1.5)
    fill(glyph, ball, rgba('#ffffff'))
    img.alpha_composite(Image.composite(glyph, layer(), inner))
    return finish(gloss(img, inner), size=BADGE)


def ab_strike():
    img, inner = badge('#ff6a5a', '#7a0a10')
    glyph = layer()
    # impact burst
    burst = mask()
    pts = []
    for k in range(16):
        r = 92 if k % 2 == 0 else 48
        a = k * math.pi / 8 + 0.2
        pts.append((150 + math.cos(a) * r, 112 + math.sin(a) * r))
    ImageDraw.Draw(burst).polygon(pts, fill=255)
    fill(glyph, burst, gradient(rgba('#ffe36a'), rgba('#ff7a1a'), radial=True, center=(0.58, 0.44), radius=0.35))
    # gloved fist punching up-right
    fist = mask()
    df = ImageDraw.Draw(fist)
    df.line([(60, 220), (110, 166)], fill=255, width=58)
    df.rounded_rectangle([88, 92, 176, 176], radius=22, fill=255)
    fist = fist.rotate(18, resample=Image.BICUBIC, center=(128, 140))
    fill(glyph, fist, gradient(rgba('#ff4040'), rgba('#7a060c'), angle=60))
    kn = mask()
    dk = ImageDraw.Draw(kn)
    for k in range(3):
        dk.line([(104 + k * 22, 102), (104 + k * 22, 128)], fill=255, width=5)
    kn = ImageChops.multiply(kn.rotate(18, resample=Image.BICUBIC, center=(128, 140)), fist)
    fill(glyph, kn, rgba('#3c0306', 220))
    cuff = mask()
    ImageDraw.Draw(cuff).line([(52, 232), (78, 204)], fill=255, width=60)
    cuff = ImageChops.multiply(cuff.rotate(18, resample=Image.BICUBIC, center=(128, 140)), fist)
    fill(glyph, cuff, gradient(rgba('#3a74ff'), rgba('#0d2470'), angle=60))
    img.alpha_composite(Image.composite(glyph, layer(), inner))
    return finish(gloss(img, inner), size=BADGE)


def ab_gadgets():
    img, inner = badge('#ffe26a', '#8a5a06')
    glyph = layer()
    web = mask()
    web_splat(ImageDraw.Draw(web), 128, 128, 92, 255, width=6, rings=2, spokes=10, start=0.15)
    glyph = glow(glyph, web, rgba('#c8f0ff'), radius=8, strength=1.2)
    fill(glyph, web, rgba('#f4fbff'))
    bomb = mask()
    ImageDraw.Draw(bomb).ellipse([90, 90, 166, 166], fill=255)
    fill(glyph, bomb, gradient(rgba('#8a94a8'), rgba('#1a1e28'), radial=True, center=(0.44, 0.42), radius=0.18))
    core = mask()
    ImageDraw.Draw(core).ellipse([114, 114, 142, 142], fill=255)
    glyph = glow(glyph, core, rgba('#ff2a2a'), radius=8, strength=1.6)
    fill(glyph, core, gradient(rgba('#ffd0d0'), rgba('#ff2020'), radial=True, center=(0.5, 0.5), radius=0.06))
    img.alpha_composite(Image.composite(glyph, layer(), inner))
    return finish(gloss(img, inner), size=BADGE)


def ab_sense():
    img, inner = badge('#ffb84a', '#8a3a06', '#3a1408', '#0a0302')
    glyph = layer()
    # tingle: wavy lines radiating from a head silhouette
    waves = mask()
    dw = ImageDraw.Draw(waves)
    for k in range(9):
        a = -math.pi + k * math.pi / 8
        pts = []
        for j in range(9):
            t = j / 8
            r = 58 + t * 52
            off = math.sin(t * math.pi * 3) * 0.09
            pts.append((128 + math.cos(a + off) * r, 140 + math.sin(a + off) * r))
        dw.line(pts, fill=255, width=7, joint='curve')
    glyph = glow(glyph, waves, rgba('#ffde6a'), radius=8, strength=1.4)
    fill(glyph, waves, rgba('#fff2b0'))
    head = mask()
    dh = ImageDraw.Draw(head)
    dh.ellipse([86, 84, 170, 184], fill=255)
    dh.rectangle([96, 160, 160, 210], fill=255)
    fill(glyph, head, gradient(rgba('#ff4a4a'), rgba('#7a0a10'), angle=90))
    eyes = mask()
    de = ImageDraw.Draw(eyes)
    de.polygon([(96, 122), (122, 128), (118, 146), (100, 140)], fill=255)
    de.polygon([(160, 122), (134, 128), (138, 146), (156, 140)], fill=255)
    fill(glyph, eyes, rgba('#f4f8ff'))
    img.alpha_composite(Image.composite(glyph, layer(), inner))
    return finish(gloss(img, inner), size=BADGE)


def ab_symbiote():
    img, inner = badge('#9a6aff', '#20063a', '#16121e', '#000000')
    glyph = Image.open(_tmp_symbiote()).convert('RGBA') if False else symbiote_art()
    img.alpha_composite(Image.composite(glyph, layer(), inner))
    return finish(gloss(img, inner), size=BADGE)


def symbiote_art():
    img = layer()
    body = mask()
    d = ImageDraw.Draw(body)
    for a, ln, bend in [(-150, 100, 0.5), (-100, 104, -0.4), (-40, 102, 0.45), (15, 96, -0.5), (70, 100, 0.4),
                        (120, 96, -0.45), (170, 90, 0.5)]:
        r = math.radians(a)
        pts = []
        for k in range(14):
            t = k / 13
            ang = r + math.sin(t * math.pi * 1.3) * bend
            pts.append((128 + math.cos(ang) * ln * t, 128 + math.sin(ang) * ln * t))
        for k in range(13):
            w = int(24 * (1 - k / 13) + 4)
            d.line([pts[k], pts[k + 1]], fill=255, width=w)
    d.ellipse([78, 78, 178, 178], fill=255)
    img = glow(img, body, rgba('#7a3cff'), radius=7, strength=1.0)
    fill(img, body, gradient(rgba('#34344a'), rgba('#020205'), radial=True, center=(0.42, 0.38), radius=0.4))
    em = mask()
    spider_emblem(ImageDraw.Draw(em), 128, 128, 42, 255)
    fill(img, em, gradient(rgba('#ffffff'), rgba('#c9cfe0'), angle=90))
    return img


def spider_wheel():
    img, inner = badge('#ff5a4a', '#5a0408', '#2a0a10', '#060104')
    glyph = layer()
    # the wheel: eight segments around a hub, like a gear
    wheel = mask()
    dw = ImageDraw.Draw(wheel)
    for k in range(8):
        a0 = k * 45 - 90 + 4
        dw.pieslice([46, 46, 210, 210], a0, a0 + 37, fill=255)
    dw.ellipse([86, 86, 170, 170], fill=0)
    seg = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    fill(seg, wheel, gradient(rgba('#ff6a6a'), rgba('#8a0c14'), angle=80))
    # highlight the top segment like a selection
    sel = mask()
    ImageDraw.Draw(sel).pieslice([46, 46, 210, 210], -90 - 18.5 + 4, -90 + 18.5, fill=255)
    sel = ImageChops.multiply(sel, wheel)
    glyph.alpha_composite(seg)
    glyph = glow(glyph, sel, rgba('#ffe06a'), radius=8, strength=1.3)
    fill(glyph, sel, gradient(rgba('#fff2a0'), rgba('#ffb020'), angle=90))
    hub = mask()
    ImageDraw.Draw(hub).ellipse([96, 96, 160, 160], fill=255)
    fill(glyph, hub, gradient(rgba('#f0f2f8'), rgba('#7a8294'), angle=80))
    em = mask()
    spider_emblem(ImageDraw.Draw(em), 128, 126, 20, 255)
    fill(glyph, em, rgba('#b00c14'))
    img.alpha_composite(Image.composite(glyph, layer(), inner))
    return finish(gloss(img, inner), size=BADGE)


def ab_power():
    """Suit Power: a gold ring around a bursting red spider emblem."""
    img, inner = badge('#ffe27a', '#8a5a06', '#2a0a0e', '#070103')
    glyph = layer()
    rays = mask()
    dr = ImageDraw.Draw(rays)
    for k in range(12):
        a = k * math.pi / 6
        w = 0.09 if k % 2 else 0.14
        r0, r1 = 46, 104 if k % 2 else 112
        dr.polygon([(128 + math.cos(a - w) * r0, 128 + math.sin(a - w) * r0),
                    (128 + math.cos(a) * r1, 128 + math.sin(a) * r1),
                    (128 + math.cos(a + w) * r0, 128 + math.sin(a + w) * r0)], fill=255)
    glyph = glow(glyph, rays, rgba('#ffcc40'), radius=10, strength=1.3)
    fill(glyph, rays, gradient(rgba('#fff6c0'), rgba('#ffb020'), radial=True, center=(0.5, 0.5), radius=0.5))
    em = mask()
    spider_emblem(ImageDraw.Draw(em), 128, 128, 50, 255)
    glyph = glow(glyph, em, rgba('#ff2020'), radius=8, strength=1.4)
    fill(glyph, em, gradient(rgba('#ff5a50'), rgba('#9a0810'), angle=90))
    img.alpha_composite(Image.composite(glyph, layer(), inner))
    return finish(gloss(img, inner), size=BADGE)


def abilities_hide():
    """Ability toggle while the abilities are out: a glowing red X over a faint spider."""
    img, inner = badge('#ff6a5a', '#6a0a0e', '#241018', '#060104')
    glyph = layer()
    em = mask()
    spider_emblem(ImageDraw.Draw(em), 128, 128, 46, 70)
    fill(glyph, em, rgba('#ff4a4a'))
    x = mask()
    dx = ImageDraw.Draw(x)
    dx.line([(78, 78), (178, 178)], fill=255, width=34)
    dx.line([(178, 78), (78, 178)], fill=255, width=34)
    for cx, cy in ((78, 78), (178, 178), (178, 78), (78, 178)):
        dx.ellipse([cx - 17, cy - 17, cx + 17, cy + 17], fill=255)
    glyph = glow(glyph, x, rgba('#ff2020'), radius=10, strength=1.5)
    fill(glyph, x, gradient(rgba('#ffffff'), rgba('#ffb4b0'), angle=90))
    img.alpha_composite(Image.composite(glyph, layer(), inner))
    return finish(gloss(img, inner), size=BADGE)


def abilities_show():
    """Ability toggle while the abilities are put away: a spider with ability badges fanning out."""
    img, inner = badge('#ffe27a', '#8a5a06', '#2a0a10', '#060104')
    glyph = layer()
    dots = mask()
    dd = ImageDraw.Draw(dots)
    for k in range(5):
        a = math.radians(-160 + k * 35)
        cx, cy = 128 + math.cos(a) * 70, 150 + math.sin(a) * 70
        dd.ellipse([cx - 15, cy - 15, cx + 15, cy + 15], fill=255)
    glyph = glow(glyph, dots, rgba('#60e0ff'), radius=8, strength=1.3)
    fill(glyph, dots, gradient(rgba('#e8fcff'), rgba('#3cb8f0'), angle=90))
    em = mask()
    spider_emblem(ImageDraw.Draw(em), 128, 150, 40, 255)
    glyph = glow(glyph, em, rgba('#ff2020'), radius=8, strength=1.3)
    fill(glyph, em, gradient(rgba('#ff5a50'), rgba('#9a0810'), angle=90))
    img.alpha_composite(Image.composite(glyph, layer(), inner))
    return finish(gloss(img, inner), size=BADGE)


ICONS = {
    'web_shooter': web_shooter,
    'ab_power': ab_power,
    'ab_swing': ab_swing,
    'ab_swing_organic': lambda: ab_swing(True),
    'ab_webs': ab_webs,
    'ab_webs_organic': lambda: ab_webs(True),
    'ab_strike': ab_strike,
    'ab_gadgets': ab_gadgets,
    'ab_sense': ab_sense,
    'ab_symbiote': ab_symbiote,
    'spider_wheel': spider_wheel,
    'abilities_hide': abilities_hide,
    'abilities_show': abilities_show,
}
