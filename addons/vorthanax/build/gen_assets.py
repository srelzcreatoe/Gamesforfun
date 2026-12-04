"""Secondary assets: void crystal model, hitbox model, Hydra armor models,
particle atlas, item icons."""
import math, numpy as np
from PIL import Image
from geo import Model
import paint

# ------------------------------------------------------------------ crystal
def crystal_model():
    M = Model('geometry.vorthanax.void_crystal')
    root = M.bone('root', None, (0, 0, 0))
    root.box((-7, 0, -7), (14, 3, 14), 'obsidian')
    root.box((-5, 3, -5), (10, 4, 10), 'obsidian')
    for a in range(4):
        r = math.radians(a * 90 + 45)
        x, z = math.cos(r) * 6.5, math.sin(r) * 6.5
        root.box((x - 1, 3, z - 1), (2, 7, 2), 'bone', rot=(0, a * 90 + 45, 0), pivot=(x, 3, z), grad=('y', 3, 10))
    spin = M.bone('spin', 'root', (0, 30, 0))
    spin.box((-5, 25, -5), (10, 10, 10), 'crystal', rot=(45, 0, 45), pivot=(0, 30, 0))
    spin.box((-7, 23, -7), (14, 14, 14), 'red', rot=(0, 45, 0), pivot=(0, 30, 0), inflate=-0.0)
    core = M.bone('core', 'spin', (0, 30, 0))
    core.box((-3, 27, -3), (6, 6, 6), 'core')
    return M


def crystal_textures(M):
    M.pack(width=256, pad=2)
    t = paint.paint_model(M, phases=(3,))[3]
    return t


# ------------------------------------------------------------------ hitbox (renders nothing)
def hitbox_geo():
    return {"format_version": "1.12.0", "minecraft:geometry": [{
        "description": {"identifier": "geometry.vorthanax.hitbox", "texture_width": 16, "texture_height": 16,
                        "visible_bounds_width": 1, "visible_bounds_height": 1, "visible_bounds_offset": [0, 0.5, 0]},
        "bones": [{"name": "root", "pivot": [0, 0, 0]}]}]}


# ------------------------------------------------------------------ armor
def armor_models():
    """four geometries sharing one texture atlas; bone names match the player skeleton"""
    out = {}
    # helmet ---------------------------------------------------------
    H = Model('geometry.vorthanax.hydra_helmet')
    H.bone('waist', None, (0, 12, 0))
    H.bone('body', 'waist', (0, 24, 0))
    hd = H.bone('head', 'body', (0, 24, 0))
    hd.box((-4, 24, -4), (8, 8, 8), 'scale', inflate=1.0)
    hd.box((-4.5, 31.5, -4.5), (9, 1, 9), 'scale_back', inflate=0.3)
    hd.box((-3, 24.5, -6.4), (6, 3, 2), 'scale', inflate=0.2)                  # snout guard
    hd.box((-4.6, 27.6, -5.25), (9, 1, 1), 'red', inflate=0.05)                 # brow band
    hd.box((-3.5, 28.6, -5.3), (2, 1, 0), 'gem', uvkey='h_eye')
    hd.box((1.5, 28.6, -5.3), (2, 1, 0), 'gem', uvkey='h_eye')
    for sx in (1, -1):
        hb = H.bone('helm_horn' + ('L' if sx > 0 else 'R'), 'head', (sx * 4, 31, -1), (-35, -25 * sx, 0))
        hb.box((sx * 4 - 1, 30, -1), (2, 2, 7), 'horn', grad=('z', -1, 12))
        ht = H.bone('helm_hornt' + ('L' if sx > 0 else 'R'), 'helm_horn' + ('L' if sx > 0 else 'R'), (sx * 4, 31, 5.5),
                    (-20, 0, 0))
        ht.box((sx * 4 - 0.5, 30.5, 5), (1, 1, 6), 'horn', grad=('z', -1, 12))
    for i, z in enumerate((-3, 0, 3)):
        hd.box((-0.5, 33, z - 1), (1, 2 + (i == 1), 2), 'bone', rot=(-25, 0, 0), pivot=(0, 33, z), grad=('y', 33, 36))
    out['helmet'] = H
    # chestplate -----------------------------------------------------
    C = Model('geometry.vorthanax.hydra_chestplate')
    C.bone('waist', None, (0, 12, 0))
    b = C.bone('body', 'waist', (0, 24, 0))
    b.box((-4, 12, -2), (8, 12, 4), 'scale', inflate=1.01)
    b.box((-3, 13, -3.3), (6, 9, 1), 'belly', inflate=0.1)
    b.box((-1.5, 18, -3.6), (3, 3, 1), 'gem', inflate=0.0)
    for i, y in enumerate((21, 17.5, 14)):
        b.box((-0.5, y, 3), (1, 3, 2), 'bone', rot=(-30, 0, 0), pivot=(0, y, 3), grad=('z', 3, 6))
    for sx in (1, -1):
        wn = C.bone('back_wing' + ('L' if sx > 0 else 'R'), 'body', (sx * 1.5, 22, 3.8), (0, -10 * sx, -28 * sx))
        wn.box((sx * 1.5 if sx > 0 else -7.5, 22, 3.8), (6, 1, 1), 'scale')
        wn.box((sx * 1.5 if sx > 0 else -7.5, 23, 3.9), (6, 6, 0), 'red')
    for nm, sx in (('rightArm', -1), ('leftArm', 1)):
        a = C.bone(nm, 'body', (sx * 5, 22, 0))
        a.box((sx * 6 - 2, 12, -2), (4, 12, 4), 'scale', inflate=1.0)
        a.box((sx * 6 - 2.5, 21, -3), (5, 3, 6), 'scale_back', inflate=0.6)   # pauldron
        a.box((sx * 6 - 2.5, 20.4, -3), (5, 1, 6), 'red', inflate=0.6)
        for k, zz in enumerate((-1.5, 1.5)):
            a.box((sx * 7 - 0.5, 24.5, zz - 0.5), (1, 3, 1), 'bone', rot=(0, 0, -20 * sx), pivot=(sx * 7, 24.5, zz),
                  grad=('y', 24.5, 27.5))
    out['chestplate'] = C
    # leggings -------------------------------------------------------
    L = Model('geometry.vorthanax.hydra_leggings')
    L.bone('waist', None, (0, 12, 0))
    b = L.bone('body', 'waist', (0, 24, 0))
    b.box((-4, 12, -2), (8, 3, 4), 'scale', inflate=0.55)
    b.box((-1, 12.5, -2.9), (2, 2, 1), 'gem')
    b.box((-4, 12, -2), (8, 1, 4), 'red', inflate=0.65)
    for nm, sx in (('rightLeg', -1), ('leftLeg', 1)):
        lg = L.bone(nm, 'body', (sx * 1.9, 12, 0))
        lg.box((sx * 1.9 - 2, 0, -2), (4, 12, 4), 'scale', inflate=0.5)
        lg.box((sx * 1.9 - 1.5, 5, -2.8), (3, 3, 1), 'scale_back', inflate=0.1)
        lg.box((sx * 1.9 - 0.5, 6, -3.6), (1, 2, 1), 'bone', rot=(30, 0, 0), pivot=(sx * 1.9, 6, -3.2), grad=('y', 6, 8))
    out['leggings'] = L
    # boots ----------------------------------------------------------
    B = Model('geometry.vorthanax.hydra_boots')
    B.bone('waist', None, (0, 12, 0))
    B.bone('body', 'waist', (0, 24, 0))
    for nm, sx in (('rightLeg', -1), ('leftLeg', 1)):
        lg = B.bone(nm, 'body', (sx * 1.9, 12, 0))
        lg.box((sx * 1.9 - 2, 0, -2), (4, 5, 4), 'scale', inflate=1.0)
        lg.box((sx * 1.9 - 2, 4, -2), (4, 1, 4), 'red', inflate=1.1)
        for k, dx in enumerate((-1.3, 0, 1.3)):
            lg.box((sx * 1.9 + dx - 0.5, -1, -4.4), (1, 1, 2), 'claw', grad=('z', -2.5, -4.5))
        lg.box((sx * 1.9 - 0.5, 2, 2.6), (1, 2, 1), 'bone', rot=(-40, 0, 0), pivot=(sx * 1.9, 2, 3), grad=('y', 2, 4))
    out['boots'] = B
    return out


def armor_texture(models):
    """pack all four armor models into one 128x128 atlas"""
    from geo import Model as _M
    big = _M('tmp')
    seen = []
    for k, m in models.items():
        for n in m.order:
            bb = m.bones[n]
            nb = big.bone(f'{k}.{n}', None, bb.pivot, bb.rot)
            for c in bb.cubes:
                c2 = nb.box(c.origin, c.size, c.mat, rot=c.rot, pivot=c.pivot, inflate=c.inflate,
                            uvkey=(k + str(c.uvkey)) if c.uvkey else None, grad=c.grad)
                seen.append((c, c2))
    big.pack(width=128, pad=1)
    for c, c2 in seen:
        c.uv = c2.uv
    for m in models.values():
        m.tex_w, m.tex_h = big.tex_w, big.tex_h
    img = paint.paint_model(big, phases=(1,))[1]
    a = np.array(img)
    used = a[..., 3] > 0
    a[used, 3] = 255  # armor material: fully opaque where painted
    return Image.fromarray(a)


# ------------------------------------------------------------------ particle atlas (128x128)
def particle_atlas():
    S = 128
    img = np.zeros((S, S, 4), np.float32)
    yy, xx = np.mgrid[0:32, 0:32]
    r = np.sqrt((xx - 15.5) ** 2 + (yy - 15.5) ** 2) / 16.0
    # 0: soft glow
    g = np.clip(1 - r, 0, 1) ** 1.6
    img[0:32, 0:32, :3] = 1.0
    img[0:32, 0:32, 3] = g
    # 1: ring
    ring = np.clip(1 - np.abs(r - 0.8) / 0.14, 0, 1) ** 1.5 + 0.25 * np.clip(1 - np.abs(r - 0.55) / 0.08, 0, 1)
    img[0:32, 32:64, :3] = 1.0
    img[0:32, 32:64, 3] = np.clip(ring, 0, 1)
    # 2: star spark
    ax = np.abs(xx - 15.5) / 16, np.abs(yy - 15.5) / 16
    star = np.clip(1 - (ax[0] * ax[1]) * 22 - r * 0.9, 0, 1) ** 2
    img[0:32, 64:96, :3] = 1.0
    img[0:32, 64:96, 3] = star
    # 3: smoke puff (noisy blob)
    rng = np.random.default_rng(3)
    n = np.zeros((32, 32))
    for o in range(4):
        k = 2 ** (o + 2)
        z = rng.random((k, k))
        n += np.array(Image.fromarray((z * 255).astype(np.uint8)).resize((32, 32), Image.BICUBIC)) / 255.0 / (o + 1)
    n /= n.max()
    puff = np.clip(1 - r * 1.15, 0, 1) * (0.55 + 0.45 * n)
    img[0:32, 96:128, :3] = 1.0
    img[0:32, 96:128, 3] = np.clip(puff * 1.4, 0, 1)
    # row 2: 4 flame frames (pixel-art flame tongues)
    for f in range(4):
        fr = np.zeros((32, 32))
        ph = f * 1.3
        for y in range(32):
            t = y / 31.0
            w = (0.15 + 0.75 * math.sin(math.pi * min(1, t * 1.15)) ** 0.8) * 13
            cx = 15.5 + math.sin(t * 7 + ph) * 3 * (1 - t)
            for x in range(32):
                d = abs(x - cx) / max(w, 1e-3)
                if d < 1:
                    fr[31 - y, x] = (1 - d) ** 0.7 * (0.6 + 0.4 * (1 - t))
        fr = np.clip(fr * (0.7 + 0.5 * n), 0, 1)
        img[32:64, f * 32:(f + 1) * 32, :3] = 1.0
        img[32:64, f * 32:(f + 1) * 32, 3] = fr
    # row 3: beam segment (soft vertical bar) + pixel square + crack bolt
    bx = np.abs(xx - 15.5) / 16
    img[64:96, 0:32, :3] = 1.0
    img[64:96, 0:32, 3] = np.clip(1 - bx * 1.6, 0, 1) ** 1.2
    img[64:96, 32:64, :3] = 1.0
    img[64:96, 32:64, 3] = ((np.abs(xx - 15.5) < 12) & (np.abs(yy - 15.5) < 12)).astype(float)
    # beam strip lying along u (for stretched beam / lightning segments): hot core, soft edges
    by = np.abs(yy - 15.5) / 16
    strip = np.clip(1 - by * 1.25, 0, 1) ** 1.6 + 0.6 * np.clip(1 - by * 5, 0, 1)
    img[64:96, 64:96, :3] = 1.0
    img[64:96, 64:96, 3] = np.clip(strip, 0, 1)
    # ash / ember flake (pixel-art blob)
    flake = np.zeros((32, 32))
    for (fx, fy, fw, fh) in ((10, 12, 12, 8), (13, 9, 7, 14), (8, 15, 4, 3), (21, 13, 4, 4)):
        flake[fy:fy + fh, fx:fx + fw] = 1.0
    img[64:96, 96:128, :3] = 1.0
    img[64:96, 96:128, 3] = flake
    # mote: small four-point pixel sparkle
    mote = np.zeros((32, 32))
    mote[14:18, 6:26] = 0.55
    mote[6:26, 14:18] = 0.55
    mote[12:20, 12:20] = 1.0
    img[96:128, 0:32, :3] = 1.0
    img[96:128, 0:32, 3] = mote
    out = (np.clip(img, 0, 1) * 255).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


# ------------------------------------------------------------------ item icons (16x16 pixel art)
PAL = {
    '#': (10, 6, 14), 'a': (26, 16, 36), 'b': (48, 28, 66), 'd': (70, 44, 92), 'r': (226, 38, 50), 'R': (150, 16, 28),
    'c': (205, 125, 255), 'C': (250, 215, 255), 'h': (128, 122, 138), 'g': (190, 186, 180), 'k': (36, 32, 44),
    'p': (176, 80, 240), 'w': (240, 236, 228), 's': (60, 56, 70),
}
ICONS = {
    'abyssal_egg': [
        "................",
        "......####......",
        ".....#bddb#.....",
        "....#bdCdbb#....",
        "....#bdcbrb#....",
        "...#abbbbrbb#...",
        "...#abbbrbcb#...",
        "...#abbbrrbb#...",
        "..#aabbbbbrba#..",
        "..#abcbbbbrrb#..",
        "..#abbbbbbbrb#..",
        "..#aabbbrrbba#..",
        "...#aabbbbbaa#..",
        "....#aaabbaa#...",
        ".....#######....",
        "................"],
    'hydra_scale': [
        "................",
        ".......##.......",
        "......#hk#......",
        ".....#hhkk#.....",
        "....#hhkkkk#....",
        "....#hkkkkk#....",
        "...#hkkkkkkk#...",
        "...#kkkkkkkR#...",
        "...#kkkkkkRR#...",
        "...#kkkkkRRr#...",
        "....#kkkRRr#....",
        "....#kkRRrr#....",
        ".....#kRrr#.....",
        "......#rr#......",
        ".......##.......",
        "................"],
    'hydra_helmet': [
        "................",
        "..g..........g..",
        "..hg........gh..",
        "...h########h...",
        "..#kkkhhkkkkk#..",
        ".#kkhkkkkkkkkk#.",
        ".#khkkkkkkkkkk#.",
        ".#kkRRRRRRRRkk#.",
        ".#kR#cc##cc#Rk#.",
        ".#kk#......#kk#.",
        ".#kk#......#kk#.",
        ".#Rk#......#kR#.",
        "..##........##..",
        "................",
        "................",
        "................"],
    'hydra_chestplate': [
        "................",
        "..###......###..",
        ".#hkk#....#kkh#.",
        ".#kRk######kRk#.",
        ".#kkkkhhkkkkkk#.",
        "..##kkhkkkkk##..",
        "...#kkwwwwkk#...",
        "...#kkwccwkk#...",
        "...#kkwccwkk#...",
        "...#kkwwwwkk#...",
        "...#kkkkkkkk#...",
        "...#kRRRRRRk#...",
        "...#kkkkkkkk#...",
        "...##########...",
        "................",
        "................"],
    'hydra_leggings': [
        "................",
        "...##########...",
        "...#RRRccRRR#...",
        "...#kkkkkkkk#...",
        "...#kkh##kkk#...",
        "...#khk##hkk#...",
        "...#kkk##kkk#...",
        "...#sgk##sgk#...",
        "...#kkk##kkk#...",
        "...#kkk##kkk#...",
        "...#kkk##kkk#...",
        "...#RRk##kRR#...",
        "...####..####...",
        "................",
        "................",
        "................"],
    'hydra_boots': [
        "................",
        "................",
        "................",
        "................",
        "...####..####...",
        "...#hk#..#hk#...",
        "...#kk#..#kk#...",
        "...#RR#..#RR#...",
        "...#kk#..#kk#...",
        "..#kkk#..#kkk#..",
        ".#kkkk#..#kkkk#.",
        ".#gkgk#..#gkgk#.",
        ".g#g##....g#g#..",
        "................",
        "................",
        "................"],
}


def icon(name):
    rows = ICONS[name]
    a = np.zeros((16, 16, 4), np.uint8)
    for y, row in enumerate(rows):
        for x, ch in enumerate(row[:16]):
            if ch == '.':
                continue
            a[y, x, :3] = PAL[ch]
            a[y, x, 3] = 255
    return Image.fromarray(a, 'RGBA')
