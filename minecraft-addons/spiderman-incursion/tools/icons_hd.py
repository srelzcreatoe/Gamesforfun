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


def finish(img, outline=(14, 12, 20, 255)):
    """Scale down and add a 1px outline around the opaque shape."""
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


ICONS = {
    'organic_webs': organic_webs,
    'web_gadgets': web_gadgets,
    'symbiote_powers': symbiote_powers,
    'spider_phone': spider_phone,
    'web_shooter': web_shooter,
}
