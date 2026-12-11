"""THE WITHER LORD - geometry (geo.py conventions: px units, front = -Z, the Lord's left = +X).

An original design: a hovering soul-fire monarch of charred black bone and blackened, gold-trimmed armour.
No legs - a heavy armoured robe of tassets ends in a burning soul-fire wisp that keeps it floating a block off
the floor. Three skulls: the crowned skull-helm in the middle (a tall five-spired crown, cyan eye fire, a hinged
jaw) and two lesser ram-horned skulls carried on arched bone necks that rise from behind its pauldrons. Its
breastplate is cut open over the ribs to show the soul-fire heart (the weak spot). Long armoured arms with clawed
gauntlets; the right hand grips a tall black-bone scepter whose gilded cage holds a soul orb. Behind it: a fan of
bone spires (the mantle) and a two-piece rigid violet cape.

Rigid, vanilla-style: plain boxes, a few rotated ones for the mantle spires; every moving part is its own bone.
build() -> Model (unpacked); PARTS / ANCHORS for the hitboxes and effect points (see gen_witherlord.py)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import Model

SCALE = 3.0          # 1 px = 3/16 block: about 11 blocks from the wisp to the crown


def build():
    M = Model('geometry.vorthanax.witherlord')
    root = M.bone('root', None, (0, 0, 0))
    hover = M.bone('hover', 'root', (0, 0, 0))

    # ---------------------------------------------------------------- the robe of tassets, and the wisp below it
    pel = M.bone('pelvis', 'hover', (0, 22, 0))
    pel.box((-8, 20, -5), (16, 4, 10), 'iron')                           # war belt
    pel.box((-2, 20, -6), (4, 4, 1), 'gild')                             # its buckle
    pel.box((-7, 7, -4), (14, 13, 8), 'ash', grad=('y', 20, 7))        # the dark under-robe
    pel.box((2, 8, -6), (6, 12, 2), 'iron')                              # front tassets (left / right)
    pel.box((-8, 8, -6), (6, 12, 2), 'iron')
    pel.box((-2, 4, -5), (4, 16, 1), 'cloth')                            # the violet tabard hanging between them
    pel.box((7, 9, -4), (3, 11, 8), 'iron')                              # side tassets, flaring out
    pel.box((-10, 9, -4), (3, 11, 8), 'iron')
    pel.box((-7, 7, 4), (14, 13, 1), 'ash')                              # back of the robe
    pel.box((2, 7, -6.5), (6, 1, 3), 'gild')                             # gilded hems
    pel.box((-8, 7, -6.5), (6, 1, 3), 'gild')
    pel.box((7, 8, -4.5), (3, 1, 9), 'gild')
    pel.box((-10, 8, -4.5), (3, 1, 9), 'gild')
    wisp = M.bone('wisp', 'pelvis', (0, 7, 0))
    wisp.box((-4, 2, -3), (8, 5, 6), 'soul', grad=('y', 7, 1))
    wisp.box((-2, -1, -1.5), (4, 3, 3), 'soul', grad=('y', 2, -2))

    # ---------------------------------------------------------------- the torso
    ch = M.bone('chest', 'pelvis', (0, 24, 0))
    ch.box((-6, 24, -4), (12, 7, 8), 'blackbone')                        # the exposed ribs of the abdomen
    ch.box((-10, 31, -6), (20, 13, 12), 'iron')                          # breastplate
    ch.box((-4, 33, -7), (8, 8, 1), 'void')                              # the rib window ...
    ch.box((-3, 34, -7.5), (6, 6, 1), 'soul')                            # ... and the soul-fire heart in it
    for y in (34, 36.5, 39):                                             # bone bars across the window
        ch.box((-4, y, -8), (8, 1, 1), 'blackbone')
    ch.box((-1, 33, -8), (2, 8, 1), 'blackbone')                         # the sternum
    ch.box((-8, 42.5, -2), (16, 2, 8), 'gild')                           # gorget (sides and back)
    ch.box((-10, 30, -6.5), (20, 1, 13), 'gild')                         # lower rim of the breastplate
    ch.box((-1, 26, 4), (2, 18, 3), 'blackbone')                         # spine ridge
    for i, y in enumerate((28, 33, 38)):
        ch.box((-0.5, y, 7), (1, 2, 1 + (i % 2)), 'bone')                # its spikes
    # runes cut into the breastplate (soul-lit)
    ch.box((-9, 34, -6.5), (3, 1, 1), 'rune')
    ch.box((6, 34, -6.5), (3, 1, 1), 'rune')
    ch.box((-8.5, 37, -6.5), (2, 3, 1), 'rune')
    ch.box((6.5, 37, -6.5), (2, 3, 1), 'rune')
    # pauldrons (on the torso, so a raised arm never shears into them) with bone spikes and gilded rims
    for s in (1, -1):
        x0 = 10 if s > 0 else -18
        ch.box((x0, 38, -6), (8, 8, 12), 'iron')
        ch.box((x0 - (0 if s > 0 else 0), 37, -6.5), (8, 1, 13), 'gild')
        ch.box((x0 + 1, 46, -5), (6, 2, 10), 'iron')                    # a second, smaller tier on top
        ch.box((x0 + 1, 45.5, -5.5), (6, 1, 11), 'gild')

    # ---------------------------------------------------------------- the crowned skull-helm
    nk = M.bone('neck', 'chest', (0, 45, 2))
    nk.box((-2, 44, 0), (4, 5, 4), 'blackbone')
    hd = M.bone('head', 'neck', (0, 49, 0))
    hd.box((-5, 49, -6), (10, 9, 10), 'bone')                            # the skull
    hd.box((-5.5, 50, 4), (11, 7, 1), 'iron')                            # the helm's back plate
    hd.box((-4, 52, -6.5), (3, 3, 1), 'void')                            # eye sockets
    hd.box((1, 52, -6.5), (3, 3, 1), 'void')
    hd.box((-3.5, 53, -6.8), (2, 1, 1), 'eye')
    hd.box((1.5, 53, -6.8), (2, 1, 1), 'eye')
    hd.box((-1, 50, -6.5), (2, 2, 1), 'void')                            # nasal cavity
    hd.box((-5.5, 57, -6.5), (11, 2, 11), 'gild')                        # the crown's band ...
    hd.box((-1, 59, -6.5), (2, 7, 2), 'gild', grad=('y', 59, 66))       # ... and its five spires
    hd.box((-4.5, 59, -6.5), (2, 5, 2), 'gild', grad=('y', 59, 64))
    hd.box((2.5, 59, -6.5), (2, 5, 2), 'gild', grad=('y', 59, 64))
    hd.box((-5.5, 59, -2), (2, 3, 2), 'gild')
    hd.box((3.5, 59, -2), (2, 3, 2), 'gild')
    hd.box((-0.5, 60, -7), (1, 2, 1), 'soul')                            # the crown jewel
    hd.locators['mouth'] = (0, 48, -6)
    hd.locators['crown'] = (0, 66, -5.5)
    hd.locators['eyes'] = (0, 53.5, -7)
    jaw = M.bone('jaw', 'head', (0, 47, 0))
    jaw.box((-4, 47, -6), (8, 2, 6), 'bone')
    jaw.box((-3.5, 49, -6), (7, 1, 1), 'bone')                           # its teeth

    # ---------------------------------------------------------------- the two lesser skulls on their arched necks
    for s, sd in ((1, 'l'), (-1, 'r')):
        sn = M.bone(f'sneck_{sd}', 'chest', (9 * s, 43, 6.5))
        for (x, y, z, w, h, d) in ((8, 43, 5, 3, 4, 3), (9.5, 46.5, 5.5, 3, 4, 3), (11, 50, 5, 3, 5, 3)):
            sn.box((x if s > 0 else -x - w, y, z), (w, h, d), 'blackbone')
        sh = M.bone(f'shead_{sd}', f'sneck_{sd}', (13 * s, 55, 4))
        sh.box((10 if s > 0 else -16, 54, -3), (6, 5, 7), 'bone')
        sh.box((10.5 if s > 0 else -12.5, 56, -3.5), (2, 1, 1), 'eye')
        sh.box((13.5 if s > 0 else -15.5, 56, -3.5), (2, 1, 1), 'eye')
        sh.box((16 if s > 0 else -18, 56, -1), (2, 3, 4), 'horn', grad=('z', 3, -1))        # the ram horn ...
        sh.box((16 if s > 0 else -18, 54, -3), (2, 2, 2), 'horn')                          # ... curling forward
        sh.box((12 if s > 0 else -14, 59, -1), (2, 2, 3), 'iron')                          # a small iron circlet
        sh.locators[f'mouth_{sd}'] = (13 * s, 53, -3)
        sj = M.bone(f'sjaw_{sd}', f'shead_{sd}', (13 * s, 54, 2))
        sj.box((11 if s > 0 else -15, 52, -3), (4, 2, 5), 'bone')

    # ---------------------------------------------------------------- arms
    for s, sd in ((1, 'l'), (-1, 'r')):
        ua = M.bone(f'arm_{sd}', 'chest', (14 * s, 38, 0))
        ua.box((12 if s > 0 else -17, 26, -2.5), (5, 12, 5), 'blackbone')
        ua.box((11.5 if s > 0 else -17.5, 31, -3), (6, 3, 6), 'iron')                      # a vambrace ring
        fa = M.bone(f'forearm_{sd}', f'arm_{sd}', (14.5 * s, 26, 0))
        fa.box((12 if s > 0 else -18, 15, -3), (6, 11, 6), 'iron')                         # gauntlet
        fa.box((11.5 if s > 0 else -18.5, 24, -3.5), (7, 2, 7), 'gild')                    # its cuff
        fa.box((17 if s > 0 else -19, 18, -1), (2, 5, 2), 'bone')                          # an elbow spur
        hn = M.bone(f'hand_{sd}', f'forearm_{sd}', (15 * s, 15, 0))
        hn.box((12.5 if s > 0 else -17.5, 11, -2.5), (5, 4, 5), 'blackbone')               # palm
        if s > 0:
            for i, x in enumerate((12.5, 14.5, 16.5)):                                      # open claws
                hn.box((x, 7, -2.5 + i * 0.0), (1, 4, 1), 'bone', grad=('y', 11, 7))
            hn.box((12.5, 9, 1.5), (1, 2, 1), 'bone')                                       # thumb
            hn.locators['palm'] = (15, 9, -1)
        else:
            hn.box((-17.5, 11, -4.5), (5, 3, 2), 'blackbone')                               # the fingers round the shaft
            sc = M.bone('scepter', 'hand_r', (-15, 13, -5.5))
            sc.box((-16, 10, -6.5), (2, 16, 2), 'blackbone')                                # shaft
            sc.box((-16.5, 16, -7), (3, 1, 3), 'gild')                                      # grip rings
            sc.box((-16.5, 19, -7), (3, 1, 3), 'gild')
            sc.box((-15.5, 8, -6), (1, 2, 1), 'gild')                                       # the butt spike
            sc.box((-17, 26, -7.5), (4, 1, 4), 'gild')                                      # the cage ...
            for (cx, cz) in ((-17, -7.5), (-14, -7.5), (-17, -4.5), (-14, -4.5)):
                sc.box((cx, 27, cz), (1, 5, 1), 'gild')
            sc.box((-17, 32, -7.5), (4, 1, 4), 'gild')
            sc.box((-16, 27.5, -6.5), (2, 4, 2), 'soul')                                    # ... and its soul orb
            sc.box((-15.5, 33, -6), (1, 3, 1), 'gild', grad=('y', 33, 36))                 # finial
            sc.locators['orb'] = (-15, 29.5, -5.5)
            sc.locators['tip'] = (-15, 8, -5.5)

    # ---------------------------------------------------------------- the mantle of bone spires and the cape
    mt = M.bone('mantle', 'chest', (0, 42, 10))
    mt.box((-1, 42, 9), (2, 18, 2), 'blackbone', grad=('y', 42, 60))
    for s in (1, -1):
        mt.box((1.5 * s - 1, 42, 9), (2, 15, 2), 'blackbone', rot=(0, 0, 22 * s), pivot=(1.5 * s, 42, 10),
               grad=('y', 42, 57))
        mt.box((3.5 * s - 1, 41, 9), (2, 12, 2), 'blackbone', rot=(0, 0, 46 * s), pivot=(3.5 * s, 41, 10),
               grad=('y', 41, 53))
        mt.box((5 * s - 1, 40, 9), (2, 9, 2), 'blackbone', rot=(0, 0, 70 * s), pivot=(5 * s, 40, 10),
               grad=('y', 40, 49))
    c1 = M.bone('cape1', 'chest', (0, 44, 7))
    c1.box((-7, 30, 7), (14, 14, 1), 'cloth')
    c1.box((-7, 43, 6.5), (14, 1, 2), 'gild')                                               # the clasp bar
    c2 = M.bone('cape2', 'cape1', (0, 30, 7.5))
    c2.box((-7, 15, 7), (14, 15, 1), 'cloth')
    c2.box((-7, 14, 7), (4, 1, 1), 'cloth')                                                  # tattered hem
    c2.box((-3, 13, 7), (5, 2, 1), 'cloth')
    c2.box((3, 14, 7), (4, 1, 1), 'cloth')

    # ---------------------------------------------------------------- effect points
    ch.locators['heart'] = (0, 37, -8)
    ch.locators['core'] = (0, 36, 0)
    pel.locators['base'] = (0, 4, 0)
    wisp.locators['wisp'] = (0, 1, 0)
    return M


# hitboxes: (name, bone, point px, (w, h) blocks, damage multiplier)
PARTS = [
    ('head', 'head', (0, 54, -1), (2.2, 2.2), 1.0),
    ('heart', 'chest', (0, 37, -6), (1.4, 1.4), 2.0),          # the soul-fire heart: double damage
    ('chest', 'chest', (0, 37, 1), (3.4, 2.6), 0.6),            # the breastplate shrugs off blows
    ('pauldron_l', 'chest', (14, 42, 0), (1.8, 1.6), 0.4),
    ('pauldron_r', 'chest', (-14, 42, 0), (1.8, 1.6), 0.4),
    ('shead_l', 'shead_l', (13, 56.5, 0.5), (1.4, 1.2), 1.2),
    ('shead_r', 'shead_r', (-13, 56.5, 0.5), (1.4, 1.2), 1.2),
    ('arm_l', 'forearm_l', (15, 20, 0), (1.2, 2.2), 0.8),
    ('arm_r', 'forearm_r', (-15, 20, 0), (1.2, 2.2), 0.8),
    ('robe', 'pelvis', (0, 14, 0), (3.2, 2.6), 0.8),
    ('orb', 'scepter', (-15, 29.5, -5.5), (1.0, 1.0), 1.5),
]
# effect anchors: (name, bone, locator)
ANCHORS = [
    ('mouth', 'head', 'mouth'), ('crown', 'head', 'crown'), ('eyes', 'head', 'eyes'),
    ('mouth_l', 'shead_l', 'mouth_l'), ('mouth_r', 'shead_r', 'mouth_r'),
    ('heart', 'chest', 'heart'), ('core', 'chest', 'core'), ('palm', 'hand_l', 'palm'),
    ('orb', 'scepter', 'orb'), ('tip', 'scepter', 'tip'), ('base', 'pelvis', 'base'), ('wisp', 'wisp', 'wisp'),
]

if __name__ == '__main__':
    M = build()
    w, h = M.pack()
    n = sum(1 for _ in M.cubes())
    print('bones', len(M.order), 'cubes', n, 'texture', w, h)
