"""VORTHANAX - the Ender Hydra. Procedural Bedrock geometry.
Bedrock model space: front = -Z, up = +Y, entity's left = +X. Units = pixels.
Cubes are authored in the un-rotated bone layout; bone rest rotations bend the
necks / tail / wings into their natural pose."""
import math
from geo import Model

NECK_N = 7
NECK_L = 9
TAIL_N = 12
TAIL_L = 10


def spike(b, base, w, h, d, lean=-28, mat='bone', axis_up=True, side_lean=0.0):
    """A two-tier spike standing on `base` (bedrock coords, bottom-center)."""
    x, y, z = base
    piv = (x, y, z)
    b1h = max(1, round(h * 0.6))
    b.box((x - w / 2, y - 0.5, z - d / 2), (w, b1h + 0.5, d), mat, rot=(lean, 0, side_lean), pivot=piv,
          grad=('y', y - 0.5, y + h))
    w2 = max(1, w - 1 if w > 2 else w)
    d2 = max(1, round(d * 0.55))
    b.box((x - w2 / 2, y + b1h - 0.5, z - d2 / 2 + (0.5 if lean < 0 else -0.5)), (w2, h - b1h + 0.5, d2), mat,
          rot=(lean, 0, side_lean), pivot=piv, grad=('y', y - 0.5, y + h))


def crystal(b, base, h, lean=-20, side_lean=0.0, w=2):
    """a void-crystal shard breaking out of the hide: a square prism and a thinner glowing tip"""
    x, y, z = base
    piv = (x, y, z)
    h1 = max(2, round(h * 0.68))
    b.box((x - w / 2, y - 1, z - w / 2), (w, h1 + 1, w), 'crystal', rot=(lean, 0, side_lean), pivot=piv)
    b.box((x - 0.5, y + h1 - 0.5, z - 0.5), (1, h - h1 + 0.5, 1), 'crystal', rot=(lean, 0, side_lean), pivot=piv)


def build():
    M = Model('geometry.vorthanax')
    M.bone('root', None, (0, 44, 0))
    body = M.bone('body', 'root', (0, 44, 4))

    # ------------------------------------------------------------ torso
    body.box((-16, 30, -28), (32, 30, 32), 'scale')            # chest
    body.box((-13, 28, -31), (26, 24, 5), 'scale')             # pectoral bulge
    body.box((-10, 29, -32), (20, 20, 1), 'belly')             # chest plate (grey)
    body.box((-14, 32, 4), (28, 25, 20), 'scale')              # abdomen
    body.box((-15, 34, 22), (30, 22, 13), 'scale')             # hips
    body.box((-11, 28, -28), (22, 2, 32), 'belly')             # belly plates chest
    body.box((-10, 30, 4), (20, 2, 20), 'belly')               # belly plates abdomen
    body.box((-11, 32, 22), (22, 2, 11), 'belly')
    # shoulder humps where the wings root
    body.box((10, 50, -25), (9, 12, 16), 'scale')
    body.box((-19, 50, -25), (9, 12, 16), 'scale')
    # back ridge (raised darker armor plates)
    body.box((-7, 60, -26), (14, 2, 30), 'scale_back')
    body.box((-6, 57, 4), (12, 2, 30), 'scale_back')
    # dorsal spikes
    for z, h in [(-24, 14), (-16, 18), (-8, 20), (0, 18), (8, 16), (15, 14), (22, 12), (29, 11)]:
        y0 = 62 if z < 4 else 59
        spike(body, (0, y0, z), 5 if h > 15 else 4, h, 7, lean=-26)
    # side spikes rows
    for z in (-18, -9, 0, 9, 18):
        for sx in (1, -1):
            xx = 15.5 * sx if z < 4 else 13.5 * sx
            body.box((xx - 1.5 + 1.5 * sx, 46, z - 2), (3, 3, 4), 'bone',
                     rot=(0, 0, -25 * sx), pivot=(xx, 47.5, z), grad=('x', xx, xx + 3 * sx))
    # void crystals breaking through the haunches (Vorthanax is half Rift: the shards glow from stage I)
    for sx in (1, -1):
        for (cx, cy, cz, ch, lean, roll) in ((9, 56.5, 10, 8, -24, 20), (11.5, 55.5, 15, 6, -14, 34),
                                              (8, 56.5, 18, 5, -32, 12), (12, 52, 27, 5, -20, 40)):
            crystal(body, (cx * sx, cy, cz), ch, lean, -roll * sx)
    # chest glow core (phase 3 lights it up via texture)
    body.box((-4, 36, -32.5), (8, 8, 1), 'core')

    # ------------------------------------------------------------ necks + heads
    neck_cfg = {
        'c': dict(base=(0, 50, -30), widths=[15, 14, 13, 12, 12, 11, 10],
                  rots=[(-44, 0, 0), (-16, 0, 0), (-6, 0, 0), (4, 0, 0), (12, 0, 0), (15, 0, 0), (14, 0, 0)],
                  head_rot=(12, 0, 0), big=True),
        'l': dict(base=(12, 45, -28), widths=[14, 13, 12, 11, 11, 10, 9],
                  rots=[(-30, -50, 0), (-12, 5, 0), (-6, 5, 0), (4, 4, 0), (10, 4, 0), (12, 3, 0), (12, 3, 0)],
                  head_rot=(8, 2, 0), big=False),
        'r': dict(base=(-12, 45, -28), widths=[14, 13, 12, 11, 11, 10, 9],
                  rots=[(-30, 50, 0), (-12, -5, 0), (-6, -5, 0), (4, -4, 0), (10, -4, 0), (12, -3, 0), (12, -3, 0)],
                  head_rot=(8, -2, 0), big=False),
    }
    for side, cfg in neck_cfg.items():
        x, y, z = cfg['base']
        parent = 'body'
        for i in range(NECK_N):
            pz = z - i * NECK_L
            b = M.bone(f'neck_{side}{i}', parent, (x, y, pz), cfg['rots'][i])
            w = cfg['widths'][i]
            hgt = w
            back = 7 if i == 0 else 1
            b.box((x - w / 2, y - hgt / 2, pz - NECK_L - 1), (w, hgt, NECK_L + 1 + back), 'scale', tag=side)
            b.box((x - w / 2 + 1.5, y - hgt / 2 - 0.6, pz - NECK_L), (w - 3, 1, NECK_L), 'belly')
            sh = [8, 7, 7, 6, 6, 5, 4][i]
            spike(b, (x, y + hgt / 2, pz - NECK_L / 2), 2, sh, 4, lean=-34)
            if i in (1, 3):
                for sx in (1, -1):
                    xx = x + sx * w / 2
                    b.box((xx - 1.5, y - 1, pz - NECK_L / 2 - 1.5), (3, 2, 3), 'bone',
                          rot=(0, 18 * sx, 0), pivot=(xx, y, pz - NECK_L / 2), grad=('x', xx, xx + 2 * sx))
            parent = f'neck_{side}{i}'
        hp = (x, y, z - NECK_N * NECK_L)
        build_head(M, side, parent, hp, cfg['head_rot'], cfg['big'])

    # ------------------------------------------------------------ wings
    for sx, sd in ((1, 'l'), (-1, 'r')):
        build_wing(M, sx, sd)

    # ------------------------------------------------------------ legs
    for sx, sd in ((1, 'l'), (-1, 'r')):
        build_front_leg(M, sx, sd)
        build_hind_leg(M, sx, sd)

    # ------------------------------------------------------------ tail
    build_tail(M)
    return M


HEAD_DIMS = {
    # skull (w, h, l), upper jaw (w, h, l), lower jaw (w, h)   - Ender-Dragon proportions:
    # a long flat snout as long as the skull, a deep jaw hinged under the skull.
    'big': dict(sk=(18, 14, 14), sn=(14, 6, 22), jw=(13, 5)),
    'small': dict(sk=(16, 13, 13), sn=(13, 6, 20), jw=(12, 5)),
}


def head_box(M, s):
    """bounding info used by hitboxes / previews"""
    return M.bones[f'head_{s}'].info


def build_head(M, s, parent, P, rot, big, style=None):
    px, py, pz = P
    D = HEAD_DIMS['big' if big else 'small']
    hb = M.bone(f'head_{s}', parent, P, rot)
    SW, SH, SL = D['sk']
    NW, NH, NL = D['sn']
    JW, JH = D['jw']
    hw = SW / 2
    zf = pz - SL + 1                     # skull front face
    tip = zf - NL                        # snout tip
    y_bot = py - 8                       # skull + jaw bottom
    y_sn = py - 3                        # snout bottom = mouth line
    # ---------------------------------------------------------------- skull
    hb.box((px - hw, y_bot, zf), (SW, SH, SL), 'skull', tag=s)
    hb.box((px - hw + 2, y_bot + SH, zf + 2), (SW - 4, 1, SL - 4), 'scale_back')          # skull cap
    # brow ridges (angry, angled down to the front) above the eyes
    for sx in (1, -1):
        bx = px + sx * (hw - 3.5)
        hb.box((bx - 3.5, y_bot + SH - 3, zf - 1), (7, 3, 6), 'scale_back', rot=(14, 0, -12 * sx),
               pivot=(bx, y_bot + SH - 1.5, zf + 2))
    # ---------------------------------------------------------------- upper jaw / snout
    hb.box((px - NW / 2, y_sn, tip), (NW, NH, NL), 'snout', tag=s)
    hb.box((px - 2, y_sn + NH, tip + 3), (4, 1, NL - 3), 'scale_back')                       # snout ridge
    hb.box((px - 1, y_sn + NH + 1, tip + 6), (2, 1, NL - 7), 'scale_back')                   # ridge crest
    for sx in (1, -1):                                                                        # Ender-style nostril scales
        hb.box((px + sx * 3.5 - 1, y_sn + NH, tip + 1), (2, 2, 4), 'scale', uvkey='nostril_' + ('b' if big else 's'))
        hb.box((px + sx * 3.5 - 1, y_sn + NH - 0.5, tip - 0.2), (2, 1, 1), 'nostril', uvkey='nostril_hole')
    spike(hb, (px, y_sn + NH + 2, tip + 9), 2, 3, 3, lean=-30)
    spike(hb, (px, y_sn + NH + 2, tip + 15), 2, 4, 3, lean=-30)
    # upper teeth: an overbite of fangs along both edges of the snout
    zz = tip + 1
    i = 0
    while zz < zf - 1:
        for sx in (1, -1):
            fang = i == 0 or i == 3
            hh = 3 if fang else 2
            hb.box((px + sx * (NW / 2 - 1) - 0.5, y_sn - hh, zz), (1, hh, 1), 'teeth',
                   uvkey='fang' if fang else 'tooth')
        zz += 2.5 if i < 4 else 3
        i += 1
    # ---------------------------------------------------------------- eyes: exactly ONE pair per head.
    # Each eye is a single cube set into the skull's front-outer corner, so its glow wraps from the
    # front face onto the side face as one shape (the old front slit + side glint read as two eyes).
    for sx in (1, -1):
        ex0 = px + hw - 3.5 if sx > 0 else px - hw - 0.5          # 0.5 px proud of the side face
        hb.box((ex0, y_sn + NH + 1, zf - 0.5), (4, 2, 3.5), 'eye', uvkey='eye')   # 0.5 px proud of the front
    # ---------------------------------------------------------------- cheek fins / ear spikes
    for sx in (1, -1):
        cx = px + sx * hw
        # swept-back fin: three bony spines fanning out of the cheek
        for k, (yy, ln, ang) in enumerate(((y_bot + 8, 8, 10), (y_bot + 5, 10, 22), (y_bot + 2, 7, 34))):
            hb.box((cx - 1 + 1 * sx, yy - 1, zf + 4), (2, 2, ln), 'bone', rot=(-ang + 18, 24 * sx, 0),
                   pivot=(cx, yy, zf + 4), grad=('z', zf + 4, zf + 4 + ln))
        hb.box((cx - 0.5 + 0.5 * sx, y_bot + 2, zf + 5), (1, 7, 6), 'frill', rot=(0, 24 * sx, 0),
               pivot=(cx, y_bot + 5, zf + 5), grad=('z', zf + 5, zf + 11))
    # ---------------------------------------------------------------- horns
    style = style or {}
    for sx in (1, -1):
        hx = px + sx * (hw - 3.5)
        hn = f'horn_{s}{"L" if sx > 0 else "R"}'
        spread = style.get('horn_spread', 22 if big else 16)
        lift = style.get('horn_lift', 30 if big else 26)
        hbn = M.bone(hn, f'head_{s}', (hx, y_bot + SH - 3, pz - 2), (lift, spread * sx, 0))
        hw0 = 4 if big else 3
        hbn.box((hx - hw0 / 2, y_bot + SH - 3 - hw0 / 2, pz - 2), (hw0, hw0, 9 + 2 * big), 'horn',
                grad=('z', pz - 2, pz + 24))
        mid = M.bone(hn + 'm', hn, (hx, y_bot + SH - 3, pz + 6 + 2 * big), (14, 8 * sx, 0))
        tw = max(2, hw0 - 1)
        mid.box((hx - tw / 2, y_bot + SH - 3 - tw / 2, pz + 5 + 2 * big), (tw, tw, 8), 'horn', grad=('z', pz - 2, pz + 24))
        tipb = M.bone(hn + 't', hn + 'm', (hx, y_bot + SH - 3, pz + 12 + 2 * big), (16, 6 * sx, 0))
        tipb.box((hx - 0.5, y_bot + SH - 3.5, pz + 12 + 2 * big), (1, 1, 6), 'horn', grad=('z', pz - 2, pz + 24))
    if big:
        # the alpha head wears a crown: a tall centre horn + a pair of brow horns
        cb = M.bone(f'horn_{s}M', f'head_{s}', (px, y_bot + SH, pz - 5), (48, 0, 0))
        cb.box((px - 2, y_bot + SH - 2, pz - 5), (4, 4, 11), 'horn', grad=('z', pz - 5, pz + 17))
        ct = M.bone(f'horn_{s}Mt', f'horn_{s}M', (px, y_bot + SH, pz + 5), (14, 0, 0))
        ct.box((px - 1.5, y_bot + SH - 1.5, pz + 4), (3, 3, 8), 'horn', grad=('z', pz - 5, pz + 17))
        ct.box((px - 0.5, y_bot + SH - 0.5, pz + 11), (1, 1, 5), 'horn', grad=('z', pz - 5, pz + 17))
        for sx in (1, -1):
            bx = px + sx * 5
            hb.box((bx - 1, y_bot + SH - 1, zf + 2), (2, 5, 3), 'horn', rot=(-38, 0, -14 * sx),
                   pivot=(bx, y_bot + SH - 1, zf + 3), grad=('y', y_bot + SH - 1, y_bot + SH + 4))
    hb.locators[f'mouth_{s}'] = [px, y_sn - 1, tip - 1]
    # ---------------------------------------------------------------- lower jaw (hinged under the skull)
    jb = M.bone(f'jaw_{s}', f'head_{s}', (px, y_sn, zf + 3))
    JL = NL + 3
    jb.box((px - JW / 2, y_bot, tip + 1), (JW, JH, JL), 'jaw', tag=s)
    jb.box((px - JW / 2 + 1.5, y_bot - 1, tip + 3), (JW - 3, 1, JL - 6), 'belly')            # throat plate
    jb.box((px - 1.5, y_sn - 0.6, tip + 4), (3, 1, NL - 6), 'tongue')                         # tongue
    jb.box((px - 1.5, y_sn - 0.6, tip + 2), (1, 1, 2), 'tongue', uvkey='tongue_fork')
    jb.box((px + 0.5, y_sn - 0.6, tip + 2), (1, 1, 2), 'tongue', uvkey='tongue_fork')
    zz = tip + 2
    i = 0
    while zz < zf - 2:
        for sx in (1, -1):
            hh = 3 if i == 0 else 2
            jb.box((px + sx * (JW / 2 - 1.5) - 0.5, y_sn, zz), (1, hh, 1), 'teeth',
                   uvkey='fang' if i == 0 else 'tooth')
        zz += 3
        i += 1
    spike(jb, (px, y_bot, tip + 5), 2, 2, 3, lean=-155)                                        # chin spike
    for sx in (1, -1):
        jx = px + sx * JW / 2
        jb.box((jx - 1 + 0.5 * sx, y_bot, zf - 2), (2, 2, 6), 'bone', rot=(-20, 20 * sx, 0),
               pivot=(jx, y_bot + 1, zf - 2), grad=('z', zf - 2, zf + 4))
    hb.info = dict(center=(px, py - 1, (tip + pz) / 2), length=pz - tip, tip=tip, zf=zf)
    return hb


def membrane_strips(b, x0, x1, zfront_fn, zback_fn, y, step=3, sx=1):
    y = float(y)
    xs = list(range(int(x0), int(x1), step))
    for xa in xs:
        xb = min(xa + step, int(x1))
        if xb <= xa:
            continue
        xm = (xa + xb) / 2
        zf = round(zfront_fn(xm))
        zb = round(zback_fn(xm))
        if zb - zf < 1:
            continue
        ox = xa if sx > 0 else -xb
        b.box((ox, y, zf), (xb - xa, 0, zb - zf), 'membrane')


def build_wing(M, sx, sd):
    S = (17 * sx, 57, -18)
    w = M.bone(f'wing_{sd}', 'body', S, (0, 0, -8 * sx))
    X = lambda a: a * sx
    AL = 46                     # arm (humerus) length
    FL = 56                     # forearm length
    xw = 17 + AL                # wrist x
    w.box((X(15) if sx > 0 else X(xw + 1), 55, -20), (xw + 1 - 15, 5, 5), 'wingbone')
    w.box((X(15) if sx > 0 else X(29), 54, -21), (14, 7, 7), 'wingbone')      # shoulder muscle
    for xx in (30, 46):
        w.box((X(xx) - 1, 60, -19), (2, 3, 3), 'bone', rot=(-20, 0, 0), pivot=(X(xx), 60, -18),
              grad=('y', 60, 63))
    def edge(x):
        f = min(max((x - 13) / (xw - 13.0), 0), 1)
        # short root chord at the flank, deepest mid-wing, scalloped toward the wrist
        return 4 + 20 * math.sin(math.pi * f * 0.82) - 6 * math.sin(math.pi * min(f * 1.6, 1)) ** 2 * (f > 0.62)
    membrane_strips(w, 12, xw + 1, lambda x: -18, edge, 57.5, sx=sx)

    t = M.bone(f'wing_{sd}_tip', f'wing_{sd}', (X(xw), 57.5, -18), (0, -22 * sx, -4 * sx))
    t.box((X(xw) if sx > 0 else X(xw + FL), 56, -19.5), (FL, 3, 3), 'wingbone')
    t.box((X(xw) - 3, 54.5, -21), (6, 6, 6), 'wingbone')                     # wrist knuckle
    t.box((X(xw) - 1, 60, -23), (2, 6, 3), 'claw', rot=(-40, 0, 0), pivot=(X(xw), 60, -21),
          grad=('y', 60, 66))                                                 # wrist claw
    t.box((X(xw + FL) - 1, 56, -21), (2, 2, 5), 'claw', rot=(0, 25 * sx, 0), pivot=(X(xw + FL), 57, -18),
          grad=('z', -21, -16))
    fingers = [(-76, 50), (-52, 60), (-28, 62)]
    tips = []
    for ang, L in fingers:
        a = math.radians(-ang)
        tips.append((xw + L * math.cos(a), -18 + L * math.sin(a)))
        t.box((X(xw) if sx > 0 else X(xw + L), 57, -18.5), (L, 1, 1), 'wingbone',
              rot=(0, ang * sx, 0), pivot=(X(xw), 57.5, -18))
    tips_sorted = [(float(xw), edge(xw) - 0.5)] + sorted(tips, key=lambda p: p[0]) + [(float(xw + FL), -18.0)]

    def back(x):
        for (xa, za), (xb, zb) in zip(tips_sorted, tips_sorted[1:]):
            if xa <= x <= xb:
                f = (x - xa) / max(xb - xa, 1e-6)
                lin = za + (zb - za) * f
                scallop = 8.0 * math.sin(math.pi * f) if xb - xa > 8 else 0
                return lin - scallop
        return -18

    def frontf(x):
        if x <= xw + FL:
            return -18
        lx, lz = tips_sorted[-2]
        return -18 + (x - (xw + FL)) / max(lx - (xw + FL), 1e-6) * (lz + 18)

    xmax = max(p[0] for p in tips) + 0.5
    membrane_strips(t, xw, xmax, frontf, back, 57.5, sx=sx, step=3)


def build_front_leg(M, sx, sd):
    X = lambda a: a * sx
    up = M.bone(f'fleg_{sd}', 'body', (X(13), 40, -18), (-10, 0, 0))
    up.box((X(13) - 6, 20, -24), (12, 23, 12), 'scale')
    up.box((X(13) + 6 * sx - (1 if sx > 0 else 0), 26, -22), (1, 12, 8), 'scale_back')
    up.box((X(13) - 4, 21, -24.6), (8, 9, 1), 'belly')
    fo = M.bone(f'fleg_{sd}1', f'fleg_{sd}', (X(13), 22, -18), (20, 0, 0))
    fo.box((X(13) - 4.5, 4, -22.5), (9, 20, 9), 'scale')
    fo.box((X(13) - 1, 13, -14), (2, 4, 4), 'bone', rot=(-60, 0, 0), pivot=(X(13), 15, -13.5),
           grad=('y', 13, 17))
    ft = M.bone(f'fleg_{sd}2', f'fleg_{sd}1', (X(13), 5, -18), (-10, 0, 0))
    ft.box((X(13) - 5.5, -1, -26), (11, 7, 13), 'scale')
    for i, dx in enumerate((-4, 0, 4)):
        cl = M.bone(f'fclaw_{sd}{i}', f'fleg_{sd}2', (X(13) + dx, 1.5, -26), (0, -10 * dx / 4 * sx, 0))
        cl.box((X(13) + dx - 1.5, -1, -30), (3, 4, 4), 'claw', grad=('z', -26, -31))
        cl.box((X(13) + dx - 1, -1.5, -32.5), (2, 2, 3), 'claw', rot=(28, 0, 0),
               pivot=(X(13) + dx, -0.5, -30), grad=('z', -26, -34))


def build_hind_leg(M, sx, sd):
    X = lambda a: a * sx
    th = M.bone(f'hleg_{sd}', 'body', (X(14), 43, 27), (-16, 0, 0))
    th.box((X(14) - 7, 22, 19), (14, 25, 16), 'scale')
    th.box((X(14) + 7 * sx - (1 if sx > 0 else 0), 28, 22), (1, 13, 9), 'scale_back')
    sh = M.bone(f'hleg_{sd}1', f'hleg_{sd}', (X(14), 24, 28), (38, 0, 0))
    sh.box((X(14) - 4.5, 5, 23.5), (9, 21, 9), 'scale')
    sh.box((X(14) - 1, 20, 32), (2, 5, 3), 'bone', rot=(-35, 0, 0), pivot=(X(14), 21, 32),
           grad=('y', 20, 25))
    mt = M.bone(f'hleg_{sd}2', f'hleg_{sd}1', (X(14), 7, 28), (-48, 0, 0))
    mt.box((X(14) - 4, -5, 24), (8, 13, 8), 'scale')
    ft = M.bone(f'hleg_{sd}3', f'hleg_{sd}2', (X(14), -4, 28), (26, 0, 0))
    ft.box((X(14) - 5.5, -8, 18), (11, 7, 14), 'scale')
    for i, dx in enumerate((-4, 0, 4)):
        cl = M.bone(f'hclaw_{sd}{i}', f'hleg_{sd}3', (X(14) + dx, -5.5, 18), (0, -10 * dx / 4 * sx, 0))
        cl.box((X(14) + dx - 1.5, -8, 14), (3, 4, 4), 'claw', grad=('z', 18, 13))
        cl.box((X(14) + dx - 1, -8.5, 11.5), (2, 2, 3), 'claw', rot=(28, 0, 0),
               pivot=(X(14) + dx, -7.5, 14), grad=('z', 18, 10))
    ft.box((X(14) - 1, -7, 31.5), (2, 3, 4), 'claw', grad=('z', 31, 35))  # dew claw


def build_tail(M):
    widths = [16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5]
    rots = [-16, -7, -3, 0, 2, 4, 5, 6, 6, 5, 4, 3]
    x, y, z = 0, 46, 33
    parent = 'body'
    n = len(widths)
    for i in range(n):
        pz = z + i * TAIL_L
        b = M.bone(f'tail{i}', parent, (x, y, pz), (rots[i], 0, 0))
        w = widths[i]
        hgt = max(3, w - 1)
        back = 5 if i == 0 else 1
        b.box((x - w / 2, y - hgt / 2, pz - back), (w, hgt, TAIL_L + 1 + back), 'scale')
        if i < 7:
            b.box((x - w / 2 + 1.5, y - hgt / 2 - 0.6, pz), (w - 3, 1, TAIL_L), 'belly')
        sh = max(3, 11 - i)
        spike(b, (x, y + hgt / 2, pz + TAIL_L / 2), 4 if i < 4 else (3 if i < 8 else 2), sh,
              6 if i < 4 else 4, lean=-32)
        if i in (2, 4, 6):
            for sx in (1, -1):                                       # crystal shards along the tail
                crystal(b, (x + sx * (w / 2 - 2), y + hgt / 2 - 0.5, pz + TAIL_L / 2 + 2), 6 - i // 2, -30, -26 * sx)
        if i % 2 == 1 and i < 10:
            for sx in (1, -1):
                xx = x + sx * w / 2
                b.box((xx - 1.5 + 1.5 * sx, y - 1, pz + TAIL_L / 2 - 1.5), (3, 2, 3), 'bone',
                      rot=(0, -30 * sx, 0), pivot=(xx, y, pz + TAIL_L / 2), grad=('x', xx, xx + 3 * sx))
        parent = f'tail{i}'
    pz = z + n * TAIL_L
    bl = M.bone('tail_blade', parent, (x, y, pz), (4, 0, 0))
    bl.box((x - 2, y - 2, pz - 1), (4, 4, 15), 'horn', grad=('z', pz, pz + 18))
    bl.box((x - 0.5, y - 0.5, pz + 13), (1, 1, 5), 'horn', grad=('z', pz, pz + 18))
    for sx in (1, -1):
        bl.box((x - 1, y - 1, pz), (2, 2, 12), 'horn', rot=(0, 36 * sx, 0), pivot=(x, y, pz),
               grad=('z', pz, pz + 13))
    bl.box((x - 0.5, y, pz + 1), (1, 8, 9), 'horn', rot=(-24, 0, 0), pivot=(x, y, pz + 1),
           grad=('y', y, y + 9))


if __name__ == '__main__':
    m = build()
    print(len(m.order), 'bones', sum(1 for _ in m.cubes()), 'cubes')
    print(m.pack())
