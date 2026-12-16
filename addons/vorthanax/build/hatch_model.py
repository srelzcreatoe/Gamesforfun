"""BOSS HATCHLINGS - the pups that hatch from the eggs Pyrathrax, Gorgauth, Cinderwake, Skarnox and the Wither
Lord leave behind. Each is a chibi, vanilla-style rigid box model of its parent: a big head on a stubby body, the
parent's silhouette features kept and simplified, painted with the parent's own painter (the cube
materials are the parent's material names) so the scales, plates and glow read the same.

  pyrathrax  - six stubby legs under a stepped basalt shell with a gilded rim, a smoking crater crown,
               a collar with three short necks: the centre head with swept-back horns, the left with a
               nose horn, the right with a frill.
  gorgauth   - a knuckle-walking basalt brute: huge forearms, a shoulder hump of armour plates, a low
               heavy head with a crown of purple obsidian horns, a molten core behind chest ribs, a club tail.
  cinderwake - a long, low four-legged sea pup: navy scales, a row of white reef-rock vent stacks down
               its spine (glowing cyan), a broad flat catfish-croc head with barbels and a glowing throat
               sac, a finned tail.
  skarnox    - an upright little tyrant leaning forward: charcoal hide, a heavy brow, a tusked underbite,
               short three-clawed arms, digitigrade legs and a thick club tail, with green fission
               crystals bursting from the shoulders, back and tail (each cluster its own bone, so the
               charge glow climbs tail to head).
  witherlord - a floating little soul-fire monarch: a big crowned bone skull (five gilded spires, cyan eye
               fire, a hinged jaw) flanked by two small ram-horned skulls on stubby bone necks, a gold-trimmed
               breastplate with the soul-fire heart behind its ribs, a short robe of tassets over a violet
               tabard, a soul-fire wisp instead of legs, stubby gauntleted arms (the right one holding a tiny
               scepter with a caged soul orb), a fan of four bone spires behind the shoulders and a short cape.
               It never touches the ground ('base' lifts the 'hover' bone 1.5 px; the bone tips it forward to fly).

Bedrock model space: front = -Z, up = +Y, entity's left = +X, units = pixels, the soles on y 0 (the Wither Lord's
pup floats above it).
Rotation conventions (geo.py): +x pitches the front of a bone DOWN (a hanging limb swings BACK, a
backward-pointing bone's end goes UP); +y turns the front toward the entity's right; +z drops the
entity's left side (an up-pointing column on the left leans further out).

Every pet has a 'saddle' bone (shown only when fully grown) whose locator 'seat' is where the rider sits,
and a 'mouth' locator its ability fires from."""
import math
from geo import Model

SIDES = (('l', 1), ('r', -1))


def _shard(b, x, y, z, w, h, mat='crystal', rot=None):
    """a crystal shard: two tiers, the upper one narrower (vanilla amethyst-cluster look)"""
    piv = (x, y, z)
    h1 = max(1, round(h * 0.6))
    b.box((x - w / 2, y, z - w / 2), (w, h1, w), mat, rot=rot, pivot=piv)
    w2 = max(1, w - 1)
    b.box((x - w2 / 2, y + h1, z - w2 / 2), (w2, max(1, h - h1), w2), mat, rot=rot, pivot=piv)


# ===================================================================== PYRATHRAX PUP
def pyrathrax():
    M = Model('geometry.vorthanax.pet_pyrathrax')
    M.bone('root', None, (0, 7, 0))
    b = M.bone('body', 'root', (0, 7, 0))
    b.box((-6.5, 3.5, -8.5), (13, 6, 17), 'hide')
    b.box((-5.5, 3, -7.5), (11, 1, 15), 'belly')
    b.box((-8, 8.5, -9), (16, 2, 18), 'rim')                 # gilded rim band
    b.box((-7, 10.5, -7.5), (14, 3, 15), 'shell')            # stepped blackstone tiers
    b.box((-5.5, 13.5, -6), (11, 2, 12), 'shell')
    b.box((-4, 15.5, -1), (8, 1, 6), 'shell')                # the crown's footing (back half of the top)
    # the crater crown: a ring of basalt columns around a glowing vent, two chimneys behind it
    b.box((-3, 16.5, -0.5), (6, 2, 1), 'basalt')
    b.box((-3, 16.5, 3.5), (6, 2, 1), 'basalt')
    b.box((-3, 16.5, 0.5), (1, 2, 3), 'basalt')
    b.box((2, 16.5, 0.5), (1, 2, 3), 'basalt')
    b.box((-3, 18.5, -0.5), (1, 1, 1), 'basalt')
    b.box((2, 18.5, 3.5), (1, 1, 1), 'basalt')
    b.box((-2, 16.5, 0.5), (4, 1, 3), 'vent')
    b.box((-3.5, 15.5, 5), (2, 3, 2), 'basalt')
    b.box((1.5, 15.5, 5), (2, 4, 2), 'basalt')
    b.box((-5, 6, -10.5), (10, 6, 2), 'plate')                # the collar the necks rise from
    for s, sx in SIDES:                                       # magma veins down the shell flanks
        b.box((sx * 7 - (1 if sx > 0 else 0), 11, -4), (1, 1, 7), 'vein')
        b.box((sx * 5.5 - (1 if sx > 0 else 0), 13.8, -3), (1, 1, 5), 'vein')
    b.locators['chimney'] = [2.5, 19.5, 6]
    b.locators['crown'] = [0, 17.5, 2]
    # tail: short and spiked
    t = M.bone('tail', 'body', (0, 6.5, 8.5), (-8, 0, 0))
    t.box((-2, 4.5, 8), (4, 3, 6), 'hide')
    t.box((-0.5, 7.5, 9), (1, 1, 2), 'horn')
    t.box((-0.5, 7.5, 12), (1, 1, 1), 'horn')
    # six stubby pillar legs (front, middle, hind)
    for s, sx in SIDES:
        for i, z in enumerate((-6, 0, 6)):
            L = M.bone(f'leg_{s}{i}', 'body', (sx * 6, 5, z))
            L.box((sx * 6 - 2, 0.5, z - 1.5), (4, 5, 3), 'hide')
            L.box((sx * 6 - 2, 0, z - 1.5), (4, 1, 3), 'pad')
            L.box((sx * 6 - 1.5, 0, z - 2), (3, 1, 1), 'claw')
    # three necks on the collar, fanned like the parent's: the centre one tallest
    NECKS = {'c': ((0, 9.5, -9.5), 10, (8, 0, 0), 4), 'l': ((5, 9, -9.5), 6, (8, 0, 40), 4),
             'r': ((-5, 9, -9.5), 6, (8, 0, -40), 4)}
    for h, ((px, py, pz), ln, rot, w) in NECKS.items():
        n = M.bone(f'neck_{h}', 'body', (px, py, pz), rot)
        n.box((px - w / 2, py, pz - w / 2), (w, ln, w), 'hide')
        n.box((px - w / 2 + 0.5, py + 1, pz - w / 2 - 0.5), (w - 1, ln - 2, 1), 'belly')    # throat scutes
        n.box((px - 0.5, py + 1, pz + w / 2), (1, ln - 2, 1), 'vein')                       # a magma seam up the nape
        hy = py + ln
        big = h == 'c'
        hw, hh, hl = (7, 6, 7) if big else (6, 5, 6)
        hd = M.bone(f'head_{h}', f'neck_{h}', (px, hy, pz), (-rot[0], 0, -rot[2]))
        hd.box((px - hw / 2, hy - 1.5, pz - hl + 1), (hw, hh, hl), 'skull')
        sw = hw - 2
        hd.box((px - sw / 2, hy - 1.5, pz - hl - 1), (sw, hh - 2, 3), 'snout')
        hd.box((px - sw / 2 + 0.5, hy - 2, pz - hl - 0.5), (sw - 1, 1, hl), 'mouth')
        for s, sx in SIDES:
            hd.box((px + sx * (hw / 2) - (0 if sx > 0 else 1), hy + hh - 4, pz - hl + 3), (1, 1, 2), 'eye')
            hd.box((px + sx * (sw / 2 - 1) - 0.5, hy - 2.5, pz - hl - 0.5), (1, 1, 1), 'teeth')
            hd.box((px + sx * 1 - 0.5, hy + hh - 4.5, pz - hl - 1.6), (1, 1, 1), 'nostril')
        if h == 'c':          # great swept-back horns
            for s, sx in SIDES:
                hd.box((px + sx * 2 - 1, hy + hh - 2.5, pz - 2), (2, 2, 6), 'horn', rot=(28, sx * -12, 0),
                       pivot=(px + sx * 2, hy + hh - 1.5, pz - 1))
        elif h == 'l':        # a rhino nose horn and two brow nubs
            hd.box((px - 0.5, hy + hh - 4, pz - hl - 1), (1, 3, 1), 'horn', rot=(-15, 0, 0), pivot=(px, hy + hh - 4, pz - hl - 0.5))
            hd.box((px - 2.5, hy + hh - 1.5, pz - hl + 3), (1, 2, 1), 'horn')
            hd.box((px + 1.5, hy + hh - 1.5, pz - hl + 3), (1, 2, 1), 'horn')
        else:                 # a fan of frill spikes
            for k, ang in enumerate((-30, 0, 30)):
                hd.box((px - 0.5, hy + hh - 1.5, pz - 0.5), (1, 3, 1), 'horn', rot=(-30, 0, ang), pivot=(px, hy + hh - 1.5, pz))
        jw = M.bone(f'jaw_{h}', f'head_{h}', (px, hy - 1.5, pz - 3))
        jw.box((px - sw / 2, hy - 3.5, pz - hl - 1), (sw, 2, hl - 2), 'jaw')
        for s, sx in SIDES:
            jw.box((px + sx * (sw / 2 - 1) - 0.5, hy - 2, pz - hl - 0.5), (1, 1, 1), 'teeth')
        hd.locators[f'mouth_{h}'] = [px, hy - 2.5, pz - hl - 2]
    # the saddle: on the front half of the top tier, before the crown
    sd = M.bone('saddle', 'body', (0, 15.5, -4))
    sd.box((-4.5, 15.5, -6), (9, 1, 5), 'saddle')
    sd.box((-4, 16.5, -2), (8, 1, 1), 'saddle')
    sd.box((-1, 16.5, -6), (2, 2, 1), 'gild')
    sd.box((-6, 14, -4.5), (12, 1, 2), 'strap')
    sd.locators['seat'] = [0, 16.5, -3.5]
    M.bones['head_c'].locators['mouth'] = M.bones['head_c'].locators['mouth_c']
    return M


# ===================================================================== GORGAUTH PUP
def gorgauth():
    M = Model('geometry.vorthanax.pet_gorgauth')
    M.bone('root', None, (0, 8, 4.5))
    b = M.bone('body', 'root', (0, 8, 4.5))                    # pivots on the hips (it rears up to pound)
    b.box((-7, 7, -7), (14, 9, 9), 'basalt')                  # chest and shoulder mass
    b.box((-6.5, 16, -6.5), (13, 2, 8), 'plate')               # the hump of armour plates
    b.box((-5, 18, -5.5), (10, 1, 5), 'plate')
    b.box((-5, 6, 1), (10, 6, 7), 'basalt')                    # hips
    b.box((-4.5, 12, 2), (9, 1, 5), 'plate')
    b.box((-5.5, 6.5, -6.5), (11, 1, 7), 'belly')
    b.box((-3, 8.5, -7.5), (6, 5, 1), 'core')                  # the molten core caged by ribs
    for y in (9, 11, 13):
        b.box((-3.5, y, -8), (7, 1, 1), 'rib')
    for s, sx in SIDES:
        b.box((sx * 3 - 0.5, 19, -4.5), (1, 2, 1), 'spike')
        b.box((sx * 2.5 - 0.5, 13, 3.5), (1, 1, 1), 'spike')
    b.box((-0.5, 19, -2.5), (1, 2, 1), 'spike')
    b.locators['core'] = [0, 11, -8]
    # head: low and heavy, slung forward between the shoulders, a long toothy jaw
    hd = M.bone('head', 'body', (0, 12.5, -7))
    hd.box((-5, 10.5, -15), (10, 6, 9), 'skull')
    hd.box((-5.5, 15, -15.5), (11, 2, 3), 'brow')
    hd.box((-4, 10.5, -20), (8, 4, 5), 'snout')
    for s, sx in SIDES:
        hd.box((sx * 4 - (0 if sx > 0 else 1), 13.5, -15.3), (1, 1, 1), 'eye')
        hd.box((sx * 1.5 - 0.5, 13.5, -20.4), (1, 1, 1), 'nostril')
        for z in (-19.5, -17):
            hd.box((sx * 3 - 0.5, 9.5, z), (1, 1, 1), 'teeth')
    # the obsidian horns (purple): two great ones swept up and back, two small ones behind
    for s, sx in SIDES:
        hd.box((sx * 3 - 1, 16, -12.5), (2, 6, 2), 'horn', rot=(-28, 0, sx * 14), pivot=(sx * 3, 16, -11.5))
        hd.box((sx * 1.5 - 0.5, 16.5, -8.5), (1, 3, 1), 'horn', rot=(-45, 0, sx * 10), pivot=(sx * 1.5, 16.5, -8))
    hd.locators['mouth'] = [0, 9.5, -21]
    jw = M.bone('jaw', 'head', (0, 10.5, -9.5))
    jw.box((-4, 8, -19.5), (8, 2.5, 10), 'jaw')
    jw.box((-3, 10, -18.5), (6, 1, 9), 'tongue')
    for s, sx in SIDES:
        for z in (-19, -16.5):
            jw.box((sx * 3 - 0.5, 10.5, z), (1, 1, 1), 'teeth')
    # arms: gorilla forearms on knuckles
    for s, sx in SIDES:
        ax = sx * 10.5
        a = M.bone(f'arm_{s}', 'body', (ax, 14, -3.5))
        a.box((ax - 2.5, 7, -6), (5, 8, 5), 'basalt')
        a.box((ax - 3, 12, -6.5), (6, 3, 6), 'plate')    # shoulder pauldron
        f = M.bone(f'fore_{s}', f'arm_{s}', (ax, 7.5, -3.5))
        f.box((ax - 3, 1.5, -6.5), (6, 7, 6), 'basalt')
        f.box((ax - 3.5, 4.5, -7), (7, 2, 7), 'plate')
        f.box((ax - 3, 0, -7), (6, 2, 3), 'knuckle')
        f.box((ax - 3, 0, -4), (6, 1.5, 3), 'basalt')
        f.locators[f'fist_{s}'] = [ax, 0, -5.5]
    # short pillar legs
    for s, sx in SIDES:
        L = M.bone(f'leg_{s}', 'body', (sx * 4.5, 8, 4.5))
        L.box((sx * 4.5 - 2.5, 1, 2), (5, 7, 5), 'basalt')
        L.box((sx * 4.5 - 3, 0, 1), (6, 2, 6), 'basalt')
        L.box((sx * 4.5 - 2.5, 0, 0.5), (5, 1, 1), 'claw')
    # club tail
    t0 = M.bone('tail0', 'body', (0, 9.5, 7.5), (-6, 0, 0))
    t0.box((-2, 7.5, 7), (4, 4, 6), 'basalt')
    t0.box((-1.5, 11.5, 8), (3, 1, 4), 'plate')
    t1 = M.bone('tail1', 'tail0', (0, 9.5, 13))
    t1.box((-1.5, 8, 12.5), (3, 3, 5), 'basalt')
    t1.box((-3, 7, 16.5), (6, 5, 5), 'club')
    for s, sx in SIDES:
        t1.box((sx * 3.5 - 0.5, 9, 18), (1, 1, 2), 'spike')
    t1.box((-0.5, 12, 18), (1, 1, 2), 'spike')
    # the saddle: on the hump
    sd = M.bone('saddle', 'body', (0, 19, -2))
    sd.box((-4.5, 19, -5), (9, 1, 6), 'saddle')
    sd.box((-4, 20, 0), (8, 1, 1), 'saddle')
    sd.box((-1, 20, -5.5), (2, 2, 1), 'gild')
    sd.box((-7, 16.5, -3), (14, 1, 2), 'strap')
    sd.locators['seat'] = [0, 20, -2]
    return M


# ===================================================================== CINDERWAKE PUP
def cinderwake():
    M = Model('geometry.vorthanax.pet_cinderwake')
    M.bone('root', None, (0, 6, 0))
    b = M.bone('body', 'root', (0, 6, 0))
    b.box((-5.5, 3, -8), (11, 7, 16), 'hide')
    b.box((-4.5, 2.5, -7), (9, 1, 14), 'belly')
    for s, sx in SIDES:                                      # gill slits behind the neck
        b.box((sx * 5.5 - (1 if sx > 0 else 0), 5, -6.5), (1, 3, 2), 'gill')
    # the reef stacks: white rock columns down the spine behind the saddle, cyan vents on top
    STACKS = [(1.5, 3, 5), (4.5, 3, 4), (7, 2, 3)]
    for i, (z, w, h) in enumerate(STACKS):
        b.box((-w / 2, 10, z - w / 2), (w, h, w), 'stack')
        b.box((-w / 2 + 0.5, 10 + h, z - w / 2 + 0.5), (max(1, w - 1), 1, max(1, w - 1)), 'vent')
        b.locators[f'vent{i}'] = [0, 11 + h, z]
    # a short neck rising forward to a broad croc head
    nk = M.bone('neck', 'body', (0, 7.5, -8), (-36, 0, 0))
    nk.box((-3, 4.5, -15), (6, 6, 8), 'hide')
    nk.box((-2.5, 4, -14), (5, 1, 6), 'belly')
    nk.box((-0.5, 10.5, -14), (1, 1, 6), 'frill')
    hd = M.bone('head', 'neck', (0, 7.5, -15), (36, 0, 0))
    hd.box((-4, 5.5, -21), (8, 5, 7), 'skull')
    hd.box((-3, 5.5, -27), (6, 3, 6), 'snout')
    hd.box((-2.5, 5, -26.5), (5, 1, 12), 'mouth')
    for s, sx in SIDES:
        hd.box((sx * 3 - 0.5, 10.5, -19), (1, 1, 2), 'eye')
        hd.box((sx * 1.5 - 0.5, 7.5, -27.4), (1, 1, 1), 'nostril')
        for z in (-26.5, -24, -21.5):
            hd.box((sx * 2.5 - 0.5, 4.5, z), (1, 1, 1), 'teeth')
        hd.box((sx * 3.5 - 0.5, 4.5, -25), (1, 1, 4), 'barbel', rot=(-25, sx * -20, 0), pivot=(sx * 3.5, 5, -25))
    hd.locators['mouth'] = [0, 5, -28]
    jw = M.bone('jaw', 'head', (0, 5.5, -17.5))
    jw.box((-3, 3.5, -26.5), (6, 2, 9), 'jaw')
    jw.box((-2.5, 2.5, -20), (5, 1, 4), 'sac')                 # the glowing throat sac
    for s, sx in SIDES:
        for z in (-26, -23.5):
            jw.box((sx * 2.5 - 0.5, 5.5, z), (1, 1, 1), 'teeth')
    # four stubby flipper legs
    for s, sx in SIDES:
        for f, z in (('f', -4.5), ('h', 4.5)):
            L = M.bone(f'leg_{f}{s}', 'body', (sx * 5, 4.5, z))
            L.box((sx * 6 - 1.5, 1, z - 1.5), (3, 4, 3), 'hide')
            x0 = sx * 5.5 if sx > 0 else sx * 5.5 - 5
            L.box((x0, 0, z - 2.5), (5, 1, 4), 'web')
            L.box((sx * 6 - 1.5, 0, z - 3), (3, 1, 1), 'claw')
    # the long finned tail
    t0 = M.bone('tail0', 'body', (0, 6.5, 8))
    t0.box((-3.5, 3.5, 7.5), (7, 5, 7), 'hide')
    t0.box((-0.5, 8.5, 8.5), (1, 2, 5), 'frill')
    t1 = M.bone('tail1', 'tail0', (0, 6, 14.5))
    t1.box((-2.5, 4, 14), (5, 4, 6), 'hide')
    t1.box((-0.5, 8, 14.5), (1, 2, 5), 'frill')
    t2 = M.bone('tail2', 'tail1', (0, 6, 20))
    t2.box((-1.5, 4.5, 19.5), (3, 3, 5), 'hide')
    t2.box((-0.5, 7.5, 20), (1, 3, 5), 'frill')
    t2.box((-4, 5, 23.5), (8, 1, 4), 'frill')                  # the fluke
    # the saddle: on the shoulders, in front of the stacks
    sd = M.bone('saddle', 'body', (0, 10, -3))
    sd.box((-4, 10, -6), (8, 1, 6), 'saddle')
    sd.box((-3.5, 11, -1), (7, 1, 1), 'saddle')
    sd.box((-1, 11, -6.5), (2, 2, 1), 'gild')
    sd.box((-6, 7.5, -4), (12, 1, 2), 'strap')
    sd.locators['seat'] = [0, 11, -3]
    return M


# ===================================================================== SKARNOX PUP
CRYSTALS = [  # name, parent bone, base, main height, lean (x), side lean (z)  - tail -> shoulders (the charge order)
    ('cr_tail2', 'tail2', (0, 11, 19.5), 3, -40, 0),
    ('cr_tail1', 'tail1', (0, 11.5, 14), 4, -40, 0),
    ('cr_tail0', 'tail0', (0, 12, 8.5), 4, -42, 0),
    ('cr_back', 'torso', (0, 15, 5.5), 4, -70, 0),
    ('cr_sh_l', 'torso', (5, 19, 3.5), 4, -30, 50),
    ('cr_sh_r', 'torso', (-5, 19, 3.5), 4, -30, -50),
]


def skarnox():
    M = Model('geometry.vorthanax.pet_skarnox')
    M.bone('root', None, (0, 9.5, 2))
    p = M.bone('pelvis', 'root', (0, 9.5, 2))
    p.box((-4.5, 7, -1), (9, 6, 7), 'hide')
    p.box((-3.5, 6.5, 0), (7, 1, 5), 'belly')
    # torso, leaning forward
    t = M.bone('torso', 'pelvis', (0, 12.5, 2), (24, 0, 0))
    t.box((-5.5, 12, -2.5), (11, 9, 8), 'hide')
    t.box((-4, 12.5, -3), (8, 8, 1), 'belly')
    t.box((-3.5, 13, 5.5), (7, 3, 1), 'plate')                 # spine armour under the saddle
    for (fx, fy), L, ang in (((-1, 18), 3, 20), ((1.5, 16), 3, -25), ((-1.5, 14.5), 2, 35)):
        t.box((fx - 0.5, fy - L / 2, -3.5), (1, L, 1), 'fissure', rot=(0, 0, ang), pivot=(fx, fy, -3.5))
    # the neck ruff: plates around the top of the chest
    for k, a in enumerate((-70, -35, 0, 35, 70)):
        ax = math.radians(a)
        px, pz = math.sin(ax) * 5.2, 1 + math.cos(ax) * -4.4
        t.box((px - 1.5, 19.5, pz - 0.5), (3, 3, 1), 'plate', rot=(-35 * math.cos(ax), a, 0), pivot=(px, 19.5, pz))
    # the head: big, with a heavy brow and a tusked underbite
    hd = M.bone('head', 'torso', (0, 21, 0), (-30, 0, 0))
    hd.box((-5, 20, -7.5), (10, 7, 8), 'skull')
    hd.box((-4, 20, -11.5), (8, 5, 4), 'snout')
    hd.box((-3.5, 19.5, -11), (7, 1, 9), 'mouth')
    for s, sx in SIDES:
        hd.box((sx * 2.75 - 2.5, 26, -8), (5, 2, 4), 'brow', rot=(-10, 0, -8 * sx), pivot=(sx * 2.75, 27, -6))
        hd.box((sx * 4.5 - (0 if sx > 0 else 1), 24, -7), (1, 1, 2), 'eye')
        hd.box((sx * 1.5 - 0.5, 23.5, -11.9), (1, 1, 1), 'nostril')
        hd.box((sx * 2.5 - 0.5, 19, -11), (1, 1, 1), 'teeth')
        hd.box((sx * 3.5 - 1.5, 26.5, -4), (3, 1, 4), 'plate', rot=(15, 0, -12 * sx), pivot=(sx * 3.5, 27, -2))
    hd.locators['mouth'] = [0, 19, -12.5]
    jw = M.bone('jaw', 'head', (0, 20, -5))
    jw.box((-4.5, 17.5, -12), (9, 2.5, 7), 'jaw')
    for s, sx in SIDES:
        jw.box((sx * 3.5 - 0.5, 20, -11.5), (1, 2, 1), 'tusk')
    # short three-clawed arms held forward
    for s, sx in SIDES:
        ax = sx * 7
        a = M.bone(f'arm_{s}', 'torso', (ax, 18, -0.5), (-25, 0, -10 * sx))
        a.box((ax - 1.5, 14, -2), (3, 4, 3), 'hide')
        for k in (-1, 0, 1):
            a.box((ax + k - 0.5, 13, -1.5), (1, 1, 1), 'claw')
    # digitigrade legs
    for s, sx in SIDES:
        lx = sx * 5.5
        th = M.bone(f'thigh_{s}', 'pelvis', (lx, 10, 2.5))
        th.box((lx - 2.5, 4.5, 0), (5, 6, 5), 'hide')
        sh = M.bone(f'shin_{s}', f'thigh_{s}', (lx, 5, 3.5))
        sh.box((lx - 1.5, 1.5, 3), (3, 4, 3), 'hide')
        ft = M.bone(f'foot_{s}', f'shin_{s}', (lx, 1.5, 4.5))
        ft.box((lx - 2, 0, -1.5), (4, 2, 7), 'hide')
        ft.box((lx - 2, 0, -2.5), (4, 1, 1), 'claw')
        ft.box((lx - 1.5, 0, -0.5), (3, 0.5, 5), 'pad')
    # the heavy tail with a crystal club
    t0 = M.bone('tail0', 'pelvis', (0, 10, 5.5), (-6, 0, 0))
    t0.box((-2.5, 7.5, 5), (5, 5, 6), 'hide')
    t1 = M.bone('tail1', 'tail0', (0, 10, 11))
    t1.box((-2, 8, 10.5), (4, 4, 6), 'hide')
    t2 = M.bone('tail2', 'tail1', (0, 10, 16.5))
    t2.box((-1.5, 8.5, 16), (3, 3, 4), 'hide')
    t2.box((-2.5, 8, 19.5), (5, 4, 4), 'club')
    for name, parent, (x, y, z), h, lean, side in CRYSTALS:
        c = M.bone(name, parent, (x, y, z))
        c.box((x - 1.5, y - 1, z - 1.5), (3, 1, 3), 'crust')
        _shard(c, x, y - 0.5, z, 2, h, 'crystal', rot=(lean, 0, side))
        for k, (dx, dz, hh, sl) in enumerate(((1, 1, h - 1, 25), (-1, 1, h - 2, -25))):
            if hh >= 2:
                _shard(c, x + dx * 0.8, y - 0.5, z + dz * 0.6, 1, hh, 'crystal', rot=(lean + 10, 0, side + sl))
        c.locators[f'{name}_top'] = [x, y + h * 0.6, z + h * 0.5]
    # the saddle: on the shoulders behind the head, between the shoulder crystals
    sd = M.bone('saddle', 'torso', (0, 21, 4.5))
    sd.box((-3.5, 21, 3), (7, 1, 4), 'saddle')
    sd.box((-3, 22, 6), (6, 1, 1), 'saddle')
    sd.box((-1, 22, 2.5), (2, 1, 1), 'gild')
    sd.locators['seat'] = [0, 22, 4.5]
    return M


# ===================================================================== WITHER LORD PUP
def witherlord():
    """the parent's materials (wl_paint): bone, blackbone, iron, gild, cloth, ash, horn, void, soul, eye, rune
    (box sizes are whole pixels - geo.Cube rounds them - origins may sit on half pixels)"""
    M = Model('geometry.vorthanax.pet_witherlord')
    M.bone('root', None, (0, 0, 0))
    M.bone('hover', 'root', (0, 12, 0))                       # bobs it in the air; tips it forward to fly
    p = M.bone('pelvis', 'hover', (0, 12, 0))
    p.box((-5.5, 11, -3.5), (11, 2, 7), 'iron')                 # war belt
    p.box((-1.5, 11, -4.5), (3, 2, 1), 'gild')                  # its buckle
    p.box((-4.5, 5, -3), (9, 6, 6), 'ash', grad=('y', 11, 5))   # the dark under-robe
    p.box((-4.5, 5, 3), (9, 6, 1), 'ash')                       # its back
    for s, sx in SIDES:
        x0 = 1 if sx > 0 else -5
        p.box((x0, 5, -4), (4, 6, 1), 'iron')                   # front tassets
        p.box((x0, 4.5, -4.5), (4, 1, 2), 'gild')               # gilded hems
        xs = 4.5 if sx > 0 else -6.5
        p.box((xs, 6, -2.5), (2, 5, 5), 'iron')                 # side tassets
        p.box((xs, 5.5, -3), (2, 1, 6), 'gild')
    p.box((-1, 4, -4), (2, 7, 1), 'cloth')                      # the violet tabard hanging between them
    w = M.bone('wisp', 'pelvis', (0, 5, 0))                     # soul fire instead of legs
    w.box((-3, 2.5, -2.5), (6, 4, 5), 'soul', grad=('y', 6.5, 2.5))
    w.box((-2, 1, -1.5), (4, 2, 3), 'soul', grad=('y', 3, 1))
    w.box((-1, 0, -0.5), (2, 1, 1), 'soul', grad=('y', 1, 0))   # its flickering tip ('base' lifts the pup 1.5 px)
    w.locators['wisp'] = [0, 0.5, 0]
    cp = M.bone('cape', 'pelvis', (0, 12.5, 4))                 # a short violet train from the belt
    cp.box((-4.5, 5.5, 3.5), (9, 7, 1), 'cloth')
    cp.box((-5, 12, 3.5), (10, 1, 1), 'gild')                   # its clasp bar
    # the torso: bare ribs at the waist, a gold-trimmed breastplate cut open over the soul-fire heart
    c = M.bone('chest', 'pelvis', (0, 13, 0))
    c.box((-3, 13, -2), (6, 2, 4), 'blackbone')
    c.box((-5.5, 15, -3.5), (11, 6, 7), 'iron')
    c.box((-6, 14.5, -4), (12, 1, 8), 'gild')                   # lower rim
    c.box((-2, 16, -4), (4, 4, 1), 'void')                      # the rib window ...
    c.box((-1.5, 16.5, -4.25), (3, 3, 1), 'soul')               # ... the heart in it
    c.box((-0.5, 16, -4.6), (1, 4, 1), 'blackbone')             # the sternum across it
    c.box((-4, 20.5, -2), (8, 1, 6), 'gild')                    # gorget
    for s, sx in SIDES:
        c.box((2.5 if sx > 0 else -4.5, 18, -3.8), (2, 1, 1), 'rune')
        x0 = 5.5 if sx > 0 else -9.5
        c.box((x0, 18, -3.5), (4, 4, 7), 'iron')                # pauldrons ...
        c.box((x0, 17.5, -4), (4, 1, 8), 'gild')                # ... gilded rims ...
        c.box((x0 + 0.5, 22, -3), (3, 1, 6), 'iron')            # ... and a smaller tier on top
    c.locators['heart'] = [0, 18, -4.6]
    # the crowned skull: big (a baby's head), its crown's band and five spires gilded
    n = M.bone('neck', 'chest', (0, 21, 0))
    n.box((-1.5, 21, -1.5), (3, 3, 3), 'blackbone')
    hd = M.bone('head', 'neck', (0, 24, 0))
    hd.box((-5, 24, -5.5), (10, 8, 9), 'bone')
    hd.box((-5.5, 25, 3.5), (11, 6, 1), 'iron')                 # the helm's back plate
    for s, sx in SIDES:
        hd.box((0.5 if sx > 0 else -3.5, 27, -6), (3, 3, 1), 'void')       # eye sockets
        hd.box((1 if sx > 0 else -3, 28, -6.3), (2, 1, 1), 'eye')          # and their soul fire
    hd.box((-0.5, 25, -6), (1, 2, 1), 'void')                   # nasal cavity
    hd.box((-5.5, 31, -6), (11, 2, 10), 'gild')                 # the crown's band ...
    hd.box((-1, 33, -6), (2, 4, 2), 'gild', grad=('y', 33, 37))     # ... and its five spires
    hd.box((-4.5, 33, -6), (2, 3, 2), 'gild', grad=('y', 33, 36))
    hd.box((2.5, 33, -6), (2, 3, 2), 'gild', grad=('y', 33, 36))
    hd.box((-5.5, 33, -2), (2, 2, 2), 'gild')
    hd.box((3.5, 33, -2), (2, 2, 2), 'gild')
    hd.box((-0.5, 33.5, -6.5), (1, 1, 1), 'soul')               # the crown jewel
    hd.locators['mouth'] = [0, 23.5, -5.5]
    hd.locators['crown'] = [0, 37, -5]
    jw = M.bone('jaw', 'head', (0, 24, -2.5))                   # hinged at its back, under the skull
    jw.box((-3.5, 22.5, -5.5), (7, 2, 3), 'bone')
    jw.box((-3, 24.5, -5.5), (6, 1, 1), 'bone')                 # its teeth
    # the two lesser skulls: ram horns, little iron circlets, on stubby bone necks behind the pauldrons
    for s, sx in SIDES:
        x0 = 7.5 if sx > 0 else -11.5
        sn = M.bone(f'sneck_{s}', 'chest', (8.5 * sx, 22, 2.5))
        sn.box((7.5 if sx > 0 else -9.5, 21, 1.5), (2, 3, 2), 'blackbone')
        sn.box((8.5 if sx > 0 else -10.5, 23, 1.5), (2, 3, 2), 'blackbone')
        sh = M.bone(f'shead_{s}', f'sneck_{s}', (9.5 * sx, 25, 1))
        sh.box((x0, 25, -1.5), (4, 4, 5), 'bone')
        sh.box((x0 + 0.5, 27, -2), (1, 1, 1), 'eye')
        sh.box((x0 + 2.5, 27, -2), (1, 1, 1), 'eye')
        hx = 11.5 if sx > 0 else -13.5
        sh.box((hx, 26, 0), (2, 3, 3), 'horn', grad=('z', 3, 0))  # the ram horn ...
        sh.box((hx, 25, -1.5), (2, 2, 2), 'horn')               # ... curling forward
        sh.box((x0 + 1, 29, 0), (2, 1, 2), 'iron')              # a little circlet
        sh.locators[f'mouth_{s}'] = [9.5 * sx, 25, -1.5]
        sj = M.bone(f'sjaw_{s}', f'shead_{s}', (9.5 * sx, 25, 0.5))
        sj.box((x0 + 0.5, 24, -1.5), (3, 1, 2), 'bone')
    # stubby arms: bone upper arms, gilded-cuff gauntlets; the right hand grips a tiny scepter
    for s, sx in SIDES:
        a = M.bone(f'arm_{s}', 'chest', (8 * sx, 19, 0))
        a.box((6.5 if sx > 0 else -9.5, 14, -1.5), (3, 5, 3), 'blackbone')
        f = M.bone(f'forearm_{s}', f'arm_{s}', (8.5 * sx, 14, 0))
        f.box((6.5 if sx > 0 else -10.5, 10, -2), (4, 4, 4), 'iron')
        f.box((6 if sx > 0 else -11, 13.5, -2.5), (5, 1, 5), 'gild')
        h = M.bone(f'hand_{s}', f'forearm_{s}', (8.5 * sx, 10, 0))
        h.box((7 if sx > 0 else -10, 8, -1.5), (3, 2, 3), 'blackbone')
        if sx > 0:
            h.box((7, 7, -1.5), (1, 1, 1), 'bone')              # little claws
            h.box((9, 7, -1.5), (1, 1, 1), 'bone')
            h.locators['palm'] = [8.5, 7.5, -1]
        else:
            h.box((-10, 8, -5.5), (3, 2, 2), 'blackbone')       # the fingers round the shaft
            sc = M.bone('scepter', 'hand_r', (-8.25, 9, -5))
            sc.box((-8.75, 3.5, -5.5), (1, 10, 1), 'blackbone')  # shaft
            sc.box((-8.75, 2.5, -5.5), (1, 1, 1), 'gild')        # butt spike
            sc.box((-9.75, 13.5, -6.5), (3, 1, 3), 'gild')       # the cage ...
            sc.box((-9.75, 14.5, -6.5), (1, 2, 1), 'gild')
            sc.box((-7.75, 14.5, -4.5), (1, 2, 1), 'gild')
            sc.box((-9.25, 14.5, -6), (2, 2, 2), 'soul')         # ... its soul orb
            sc.box((-9.75, 16.5, -6.5), (3, 1, 3), 'gild')
            sc.box((-8.75, 17.5, -5.5), (1, 2, 1), 'gild', grad=('y', 17.5, 19.5))   # finial
            sc.locators['orb'] = [-8.25, 15.5, -5]
    # the mantle: four bone spires fanned out behind the shoulders (an open throne-back round the saddle)
    mt = M.bone('mantle', 'chest', (0, 20, 7))
    for s, sx in SIDES:
        for x, hgt, ang in ((4, 7, 22), (6.5, 5, 52)):
            mt.box((sx * x - 1, 20, 6), (2, hgt, 2), 'blackbone', rot=(-8, 0, ang * sx), pivot=(sx * x, 20, 7),
                   grad=('y', 20, 20 + hgt))
    # the saddle: a seat ledge on the upper back, between the spires
    sd = M.bone('saddle', 'chest', (0, 21, 5.5))
    sd.box((-3, 16.5, 3.5), (6, 4, 1), 'strap')                 # a pad down the back
    sd.box((-3, 20.5, 3.5), (6, 1, 4), 'saddle')                # the seat
    sd.box((-3, 21.5, 6.5), (6, 1, 1), 'saddle')                # its cantle
    sd.locators['seat'] = [0, 21.5, 5.5]
    return M


# render scale (model px -> blocks are /16): base + growth * k; a hatchling is about knee high, an adult a
# horse-sized mount (Gorgauth's pup the bulkiest, Cinderwake's the longest)
SCALE = {'pyrathrax': (0.5, 1.15), 'gorgauth': (0.5, 1.1), 'cinderwake': (0.5, 1.1), 'skarnox': (0.55, 1.05),
         'witherlord': (0.45, 0.9)}

BUILDERS = {'pyrathrax': pyrathrax, 'gorgauth': gorgauth, 'cinderwake': cinderwake, 'skarnox': skarnox,
            'witherlord': witherlord}


def build(key):
    M = BUILDERS[key]()
    M.pack(width=128)
    return M
