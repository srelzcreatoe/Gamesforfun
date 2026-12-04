"""GORGAUTH, THE CINDER COLOSSUS - an original kaiju titan of the Ember Abyss.
A hunched basalt colossus that walks on its knuckles: gorilla mass, ankylosaur armour,
an armoured club tail, a crown of obsidian horns, magma seams and a molten core
caged behind the ribs of its chest. Procedural Bedrock geometry.

Bedrock model space: front = -Z, up = +Y, entity's left = +X. Units = pixels.
Every limb is authored hanging straight down / straight back from its joint and the
rest pose comes from bone rest rotations, so animations stay clean joint rotations.
Rotation conventions (checked numerically): +x pitches the front of a bone DOWN and swings a
hanging limb BACK; +y turns the front toward the entity's right; +z drops the entity's left side."""
from geo import Model
from hydra_model import spike

TAIL_N = 4


def build():
    M = Model('geometry.vorthanax.titan')
    root = M.bone('root', None, (0, 46, 14))
    # ------------------------------------------------------------ pelvis
    pel = M.bone('pelvis', 'root', (0, 46, 14))
    pel.box((-17, 34, 2), (34, 24, 26), 'basalt')
    pel.box((-15, 32, 4), (30, 2, 22), 'belly')
    # hip armour: three rows of osteoderm plates
    for k, z in enumerate((4, 12, 20)):
        pel.box((-15 + k, 58, z), (30 - 2 * k, 3, 7), 'plate')
    for sx in (1, -1):
        spike(pel, (sx * 13, 60, 14), 4, 6, 5, lean=-20, mat='spike', side_lean=16 * sx)

    # ------------------------------------------------------------ legs (short, pillar-like)
    for sx, s in ((1, 'l'), (-1, 'r')):
        hx = sx * 14
        th = M.bone(f'thigh_{s}', 'pelvis', (hx, 44, 16), (-14, 0, 0))
        th.box((hx - 8, 20, 8), (16, 26, 16), 'basalt')
        th.box((hx + sx * 7 - (0 if sx > 0 else 2), 26, 10), (2, 16, 12), 'plate')                    # outer thigh plate
        sh = M.bone(f'shin_{s}', f'thigh_{s}', (hx, 22, 16), (24, 0, 0))
        sh.box((hx - 6.5, 4, 10), (13, 20, 12), 'basalt')
        sh.box((hx - 5.5, 12, 8.5), (11, 9, 2), 'plate')                                             # knee cap
        ft = M.bone(f'foot_{s}', f'shin_{s}', (hx, 4, 16), (-10, 0, 0))
        ft.box((hx - 8, -1, 4), (16, 6, 17), 'knuckle')
        for k in (-1, 0, 1):                                                                           # toe claws
            ft.box((hx + k * 5 - 1.5, -1, 1), (3, 3, 4), 'claw', grad=('z', 5, 1))

    # ------------------------------------------------------------ tail + club
    widths = [(26, 21), (21, 17), (16, 14), (12, 11)]
    lens = [15, 14, 13, 12]
    rots = [-16, -4, 4, 6]
    y, z = 50, 28
    parent = 'pelvis'
    for i in range(TAIL_N):
        w, h = widths[i]
        L = lens[i]
        b = M.bone(f'tail{i}', parent, (0, y, z), (rots[i], 0, 0))
        back = 0 if i == 0 else 1
        b.box((-w / 2, y - h / 2, z - back), (w, h, L + back + 1), 'basalt')
        b.box((-w / 2 + 2, y - h / 2 - 0.6, z), (w - 4, 1, L), 'belly')
        b.box((-w / 2 + 1, y + h / 2, z + 1), (w - 2, 2, L - 2), 'plate')
        for sx in (1, -1):
            spike(b, (sx * (w / 2 - 1), y + h / 2 + 1, z + L / 2), 3 if i < 2 else 2, 6 - i, 4, lean=-24,
                  mat='spike', side_lean=40 * sx)
        parent = f'tail{i}'
        z += L
    club = M.bone('club', parent, (0, y, z), (4, 0, 0))
    club.box((-7, y - 6, z - 1), (14, 12, 5), 'basalt')
    club.box((-15, y - 10, z + 3), (30, 20, 22), 'club')
    club.box((-12, y - 8, z + 25), (24, 16, 3), 'club')
    club.box((-12, y + 10, z + 5), (24, 2, 18), 'plate')
    club.box((-12, y - 11, z + 5), (24, 1, 18), 'knuckle')
    for sx in (1, -1):
        for zz, hh in ((z + 8, 11), (z + 18, 10)):
            spike(club, (sx * 15, y, zz), 5, hh, 6, lean=0, mat='spike', side_lean=90 * sx)
        spike(club, (sx * 7, y + 12, z + 14), 5, 9, 6, lean=-16, mat='spike', side_lean=24 * sx)
    spike(club, (0, y, z + 28), 5, 8, 5, lean=-90, mat='spike')
    club.locators['club'] = [0, y, z + 14]

    # ------------------------------------------------------------ torso: belly + the giant chest
    tor = M.bone('torso', 'pelvis', (0, 52, 8), (-4, 0, 0))
    tor.box((-20, 38, -16), (40, 30, 21), 'basalt')                  # belly / waist
    tor.box((-16, 36, -14), (32, 2, 17), 'belly')
    for k, zz in enumerate((-14, -6, 2)):
        tor.box((-17 + k, 68, zz), (34 - 2 * k, 3, 7), 'plate')
    for sx in (1, -1):
        spike(tor, (sx * 18, 66, -4), 4, 7, 6, lean=-14, mat='spike', side_lean=30 * sx)

    ch = M.bone('chest', 'torso', (0, 60, -12), (-6, 0, 0))
    ch.box((-27, 44, -42), (54, 40, 30), 'basalt')                   # the chest barrel
    ch.box((-30, 70, -38), (60, 14, 22), 'basalt')                   # shoulder yoke
    ch.box((-22, 42, -40), (44, 2, 26), 'belly')
    # hunched back: rows of ankylosaur osteoderms with a ridge of thick spikes
    for k, zz in enumerate((-40, -32, -24, -16)):
        ch.box((-26 + 2 * (k % 2), 84, zz), (52 - 4 * (k % 2), 4, 8), 'plate')
    for zz, hh in ((-36, 12), (-27, 14), (-18, 11)):
        spike(ch, (0, 88, zz), 6, hh, 6, lean=-34, mat='spike')
        for sx in (1, -1):
            spike(ch, (sx * 15, 88, zz + 2), 4, hh - 5, 5, lean=-28, mat='spike', side_lean=24 * sx)
    # the caged core: a molten heart behind four basalt ribs
    ch.box((-11, 50, -42.6), (22, 24, 1), 'core')
    for k in range(4):
        ch.box((-13, 52 + k * 6, -44), (26, 2, 2), 'rib')
    ch.box((-14, 48, -44), (2, 28, 2), 'rib')
    ch.box((12, 48, -44), (2, 28, 2), 'rib')
    ch.locators['core'] = [0, 62, -44]

    # ------------------------------------------------------------ neck + head (hangs low, in front)
    nk = M.bone('neck', 'chest', (0, 66, -40), (6, 0, 0))
    nk.box((-12, 54, -52), (24, 22, 14), 'basalt')
    nk.box((-10, 76, -50), (20, 3, 10), 'plate')
    hd = M.bone('head', 'neck', (0, 64, -50), (4, 0, 0))
    hd.box((-14, 56, -74), (28, 20, 22), 'skull')                    # cranium
    hd.box((-15, 70, -77), (30, 6, 8), 'brow')                       # heavy brow
    hd.box((-12, 56, -86), (24, 10, 12), 'snout')                    # upper jaw / muzzle
    hd.box((-9, 66, -84), (18, 4, 10), 'brow')                       # muzzle plate
    hd.box((-11, 52, -62), (22, 4, 8), 'basalt')                     # throat under the skull rear
    for sx in (1, -1):                                               # nostril pits
        hd.box((sx * 5 - 2, 64, -86.6), (4, 2, 1), 'nostril', uvkey='t_nostril')
    # eyes: deep-set, glowing, under the brow
    for sx in (1, -1):
        hd.box((sx * 9 - 2.5, 67, -77.6), (5, 2, 1), 'eye', uvkey='t_eye')
    # upper fangs
    for k, zz in enumerate((-85, -81, -77, -73, -69)):
        for sx in (1, -1):
            hh = 4 if k in (0, 2) else 3
            hd.box((sx * 10.5 - 1, 56 - hh, zz), (2, hh, 2), 'teeth', uvkey='t_fang' if hh == 4 else 't_tooth')
    # crown of obsidian horns: brow horns, swept side horns, two great rear horns
    for sx in (1, -1):
        spike(hd, (sx * 11, 76, -72), 4, 10, 4, lean=-6, mat='horn', side_lean=24 * sx)    # brow horns
        spike(hd, (sx * 14, 68, -64), 5, 18, 5, lean=-4, mat='horn', side_lean=76 * sx)   # swept side horns
        spike(hd, (sx * 9, 76, -62), 7, 26, 7, lean=-8, mat='horn', side_lean=46 * sx)    # the two great horns
        spike(hd, (sx * 4, 76, -66), 3, 10, 3, lean=-8, mat='horn', side_lean=10 * sx)
    spike(hd, (0, 76, -62), 5, 14, 5, lean=-16, mat='horn')
    hd.locators['mouth'] = [0, 52, -88]
    hd.locators['eye'] = [0, 68, -80]
    # lower jaw: hinged at the back of the skull, opens into a magma maw
    jw = M.bone('jaw', 'head', (0, 56, -60))
    jw.box((-12, 46, -86), (24, 10, 26), 'jaw')
    jw.box((-10, 44, -82), (20, 2, 20), 'belly')
    jw.box((-7, 54.6, -80), (14, 1, 16), 'tongue')
    for k, zz in enumerate((-84, -80, -76, -72, -68)):
        for sx in (1, -1):
            hh = 4 if k in (0, 3) else 3
            jw.box((sx * 10 - 1, 56, zz), (2, hh, 2), 'teeth', uvkey='t_fang' if hh == 4 else 't_tooth')
    for sx in (1, -1):
        spike(jw, (sx * 11, 47, -66), 3, 5, 4, lean=-150, mat='horn', side_lean=-20 * sx)

    # ------------------------------------------------------------ arms (long, knuckle-walking)
    for sx, s in ((1, 'l'), (-1, 'r')):
        ax = sx * 31
        ua = M.bone(f'arm_{s}', 'chest', (ax, 76, -28), (-6, 0, -3 * sx))
        ua.box((ax - 8, 37, -36), (16, 43, 16), 'basalt')
        ua.box((ax - 11, 70, -40), (22, 14, 24), 'plate')            # pauldron
        ua.box((ax - 10, 66, -38), (20, 4, 20), 'plate')
        spike(ua, (ax + sx * 6, 84, -28), 5, 9, 6, lean=-10, mat='spike', side_lean=30 * sx)
        spike(ua, (ax + sx * 10, 76, -34), 4, 7, 5, lean=-20, mat='spike', side_lean=70 * sx)
        fa = M.bone(f'forearm_{s}', f'arm_{s}', (ax, 39, -28), (0, 0, 0))
        fa.box((ax - 7, 7, -35), (14, 34, 14), 'basalt')
        fa.box((ax - 7.5, 17, -36.5), (15, 20, 2), 'plate')          # bracer (front)
        fa.box((ax + sx * 7 - (0 if sx > 0 else 2), 15, -34), (2, 22, 12), 'plate')   # bracer (outer)
        spike(fa, (ax + sx * 8, 29, -28), 3, 6, 4, lean=0, mat='spike', side_lean=80 * sx)
        fi = M.bone(f'fist_{s}', f'forearm_{s}', (ax, 9, -28), (6, 0, 0))
        fi.box((ax - 9, -5, -38), (18, 15, 18), 'basalt')
        fi.box((ax - 9.5, -5, -39), (19, 7, 4), 'knuckle')            # calloused knuckles
        fi.box((ax - 9, -5.5, -36), (18, 2, 14), 'knuckle')           # knuckle pads (bottom)
        fi.box((ax - sx * 9 - (2 if sx > 0 else 0), -1, -36), (2, 8, 10), 'basalt')   # thumb
        fi.locators[f'fist_{s}'] = [ax, -5, -30]
        if s == 'r':
            # the boulder it tears out of the ground (shown only while the vorthanax:rock property is on)
            bd = M.bone('boulder', 'fist_r', (ax, -6, -40))
            bd.box((ax - 10, -16, -52), (20, 17, 18), 'rock')
            bd.box((ax - 7, 1, -49), (14, 3, 12), 'rock')
            bd.box((ax - 12, -12, -48), (2, 10, 10), 'rock')
            bd.box((ax + 10, -13, -47), (2, 9, 9), 'rock')
            bd.locators['boulder'] = [ax, -8, -43]
    for s, sx in (('l', 1), ('r', -1)):
        M.bones[f'foot_{s}'].locators[f'foot_{s}'] = [sx * 14, -1, 10]
    return M


if __name__ == '__main__':
    m = build()
    print(len(m.order), 'bones', sum(1 for _ in m.cubes()), 'cubes')
    print(m.pack())
