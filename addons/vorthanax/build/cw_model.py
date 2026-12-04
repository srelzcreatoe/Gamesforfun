"""CINDERWAKE, THE REEF LEVIATHAN - the boss of the Tidewake Sea.
Rebuilt from the user's own Cinderwake add-on (a blue, four-legged ocean leviathan that sleeps as a
reef and hears harbour bells) at Vorthanax's size: a heavy quadruped kaiju with deep-navy scales,
a ridge of white reef-rock vent stacks down its spine that glow cyan as it charges its atomic
"Cinder Lance", a broad catfish-crocodile head with barbels, a glowing throat sac and gill slits,
and a long finned tail. Procedural Bedrock geometry.

Bedrock model space: front = -Z, up = +Y, entity's left = +X. Units = pixels.
Limbs are authored hanging straight down / straight back from their joints; the rest pose comes
from bone rest rotations so animations stay clean joint rotations.
Rotation conventions: +x pitches the front of a bone DOWN (an up-pointing column tips forward,
a backward-pointing bone's end goes UP); +y turns the front toward the entity's right;
+z drops the entity's left side."""
from geo import Model
from hydra_model import spike

STACKS = [  # name, parent, z (centre), base y, width, height  - spine order head -> tail
    ('stack0', 'chest', -48, 82, 10, 18),
    ('stack1', 'chest', -34, 82, 12, 26),
    ('stack2', 'torso', -17, 77, 14, 33),
    ('stack3', 'torso', 0, 77, 12, 28),
    ('stack4', 'torso', 16, 77, 11, 24),
    ('stack5', 'torso', 31, 77, 10, 18),
    ('stack6', 'hips', 47, 77, 8, 13),
]
TAIL = [  # length, width, height, rest pitch (+ lifts the end)
    (22, 34, 30, -9), (22, 28, 25, -5), (20, 23, 20, 1), (20, 18, 16, 4), (18, 13, 12, 6), (16, 9, 9, 6)]
LEGS = {  # tag: (x, shoulder y, z, parent, front?)   (shoulder y already includes the body drop DY)
    'fl': (29, 62, -44, 'chest', True), 'fr': (-29, 62, -44, 'chest', True),
    'hl': (27, 58, 47, 'hips', False), 'hr': (-27, 58, 47, 'hips', False)}
DY = -8          # the whole body above the legs sits this much lower than authored (a heavier, lower stance)
KNEE = 29
SPLAY = 9        # degrees the upper limbs angle out from the body (the shins come back to vertical)


def stack(M, name, parent, z, base, w, h, k):
    """a tiered reef-rock chimney with a glowing vent; bone pivot at its base"""
    lean = -6 - (k % 3) * 2
    b = M.bone(name, parent, (0, base, z), (lean, 0, (k % 2 - 0.5) * 4))
    h1, h2 = round(h * 0.45), round(h * 0.3)
    h3 = h - h1 - h2
    j = 1 if k % 2 else -1
    b.box((-w / 2, base - 2, z - w / 2), (w, h1 + 2, w), 'stack', grad=('y', base - 2, base + h))
    w2 = w - 3
    b.box((-w2 / 2 + j * 0.5, base + h1, z - w2 / 2), (w2, h2, w2), 'stack', grad=('y', base - 2, base + h))
    w3 = max(4, w - 6)
    b.box((-w3 / 2 - j * 0.5, base + h1 + h2, z - w3 / 2 + j * 0.5), (w3, h3, w3), 'stack', grad=('y', base - 2, base + h))
    # lip ring and the vent mouth
    b.box((-(w3 + 2) / 2 - j * 0.5, base + h - 2, z - (w3 + 2) / 2 + j * 0.5), (w3 + 2, 2, w3 + 2), 'stack_rim')
    vw = max(2, w3 - 2)
    b.box((-vw / 2 - j * 0.5, base + h, z - vw / 2 + j * 0.5), (vw, 1, vw), 'vent', uvkey=f'vent_{vw}')
    # barnacle / coral clusters at the foot of the stack
    b.box((w / 2 - 1, base - 1, z - 2 + j), (3, 3, 4), 'coral' if k % 2 else 'moss')
    b.box((-w / 2 - 2, base - 1, z - 1 - j), (3, 2, 3), 'moss' if k % 2 else 'coral')
    b.locators[f'{name}_top'] = [-j * 0.5, base + h + 1, z + j * 0.5]
    return b


def build():
    M = Model('geometry.vorthanax.cinderwake')
    M.bone('root', None, (0, 60, 0))
    # ------------------------------------------------------------ torso, shoulders, hips
    t = M.bone('torso', 'root', (0, 62, 4))
    t.box((-25, 38, -30), (50, 40, 70), 'hide')                       # the barrel
    t.box((-20, 36, -26), (40, 2, 62), 'belly')                       # belly scutes
    t.box((-23, 76, -26), (46, 3, 60), 'plate')                       # dorsal armour bed
    for sx in (1, -1):
        t.box((sx * 25 - (1 if sx > 0 else 0), 44, -26), (1, 3, 62), 'scute', uvkey='flank_line')   # pale flank line
        for k in range(3):                                                                         # glowing gill slits
            t.box((sx * 25 - (1 if sx > 0 else 0) + sx * 0.5, 56 + k * 4, -26 + k * 2), (1, 2, 12), 'gill', uvkey='gill')
        for zz in (-12, 8, 26):                                                                    # flank barnacle plates
            t.box((sx * 25 - (2 if sx > 0 else 1), 64, zz), (3, 6, 7), 'plate')
    t.locators['core'] = [0, 58, 0]
    ch = M.bone('chest', 'torso', (0, 66, -28))
    ch.box((-28, 40, -56), (56, 44, 30), 'hide')                      # shoulders
    ch.box((-22, 38, -54), (44, 2, 26), 'belly')
    ch.box((-26, 82, -54), (52, 3, 26), 'plate')
    for sx in (1, -1):                                                # shoulder armour
        ch.box((sx * 28 - (3 if sx > 0 else 0), 66, -54), (3, 14, 24), 'plate')
        spike(ch, (sx * 24, 84, -42), 4, 7, 5, lean=-24, mat='stack', side_lean=40 * sx)
    ch.locators['chest'] = [0, 60, -56]
    hp = M.bone('hips', 'torso', (0, 62, 40))
    hp.box((-24, 42, 36), (48, 36, 22), 'hide')
    hp.box((-19, 40, 38), (38, 2, 18), 'belly')
    hp.box((-22, 77, 36), (44, 3, 20), 'plate')
    for sx in (1, -1):
        hp.box((sx * 24 - (3 if sx > 0 else 0), 58, 38), (3, 12, 18), 'plate')
    for k, s in enumerate(STACKS):
        stack(M, *s, k)
    # small dorsal scales between the stacks
    for z in (-41, -26, -9, 8, 24, 39):
        par = 'chest' if z < -28 else ('hips' if z > 36 else 'torso')
        y = 85 if par == 'chest' else 79
        M.bones[par].box((-3, y, z - 2), (6, 2, 4), 'plate')

    # ------------------------------------------------------------ neck, throat sac, head, jaw
    n0 = M.bone('neck0', 'chest', (0, 70, -54), (-12, 0, 0))
    n0.box((-15, 56, -74), (30, 28, 22), 'hide')
    n0.box((-12, 54, -72), (24, 2, 18), 'belly')
    n0.box((-8, 84, -72), (16, 2, 18), 'plate')
    n1 = M.bone('neck1', 'neck0', (0, 70, -72), (-2, 0, 0))
    n1.box((-13, 58, -92), (26, 24, 22), 'hide')
    n1.box((-10, 56, -90), (20, 2, 18), 'belly')
    n1.box((-7, 82, -90), (14, 2, 18), 'plate')
    n2 = M.bone('neck2', 'neck1', (0, 70, -90), (5, 0, 0))
    n2.box((-11, 60, -108), (22, 21, 20), 'hide')
    n2.box((-6, 81, -106), (12, 2, 16), 'plate')
    for nb, z0, y0 in ((n0, -66, 84), (n1, -84, 82), (n2, -101, 81)):       # neck crest fins
        nb.box((-1, y0 + 2, z0), (2, 5, 8), 'frill', uvkey='crest_fin')
    sac = M.bone('sac', 'neck2', (0, 60, -100))
    sac.box((-8, 50, -110), (16, 10, 20), 'sac')
    sac.locators['throat'] = [0, 54, -100]
    hd = M.bone('head', 'neck2', (0, 70, -106), (8, 0, 0))
    hd.box((-16, 63, -134), (32, 19, 30), 'skull')                    # cranium
    hd.box((-17, 79, -130), (34, 4, 15), 'plate')                     # squared brow
    hd.box((-13, 63, -156), (26, 12, 22), 'snout')                    # muzzle
    hd.box((-11, 75, -154), (22, 2, 18), 'plate')                     # muzzle plate
    hd.box((-12, 62, -154), (24, 1, 44), 'mouth', uvkey='palate')     # glowing palate
    for sx in (1, -1):
        hd.box((sx * 6 - 2, 73, -157), (4, 2, 1), 'nostril', uvkey='nostril')
        hd.box((sx * 16 - (1 if sx > 0 else 0) + sx * 0.4, 72, -130), (1, 3, 5), 'eye', uvkey='eye')
        # heavy brow ridge angled down over the eye: a permanent scowl
        hd.box((sx * 16 - (3 if sx > 0 else 1), 75, -136), (4, 3, 12), 'plate', rot=(-14, 0, 0), pivot=(sx * 16, 76, -124))
        # swept-back reef horns from the back of the skull
        spike(hd, (sx * 11, 80, -110), 5, 16, 6, lean=-62, mat='stack', side_lean=-22 * sx)
        spike(hd, (sx * 15, 76, -112), 3, 9, 4, lean=-70, mat='stack', side_lean=-40 * sx)
        # cheek frills fanning back from the jaw hinge
        hd.box((sx * 16 - (2 if sx > 0 else 0), 64, -112), (2, 14, 8), 'frill', rot=(0, -18 * sx, 0),
               pivot=(sx * 16, 70, -108), uvkey='cheek_frill')
        for k, z in enumerate((-152, -146, -140, -134, -128, -122)):                                # upper teeth
            hh = 4 if k in (0, 3) else 3
            hd.box((sx * 11.5 - 1, 62 - hh, z), (2, hh, 2), 'teeth', uvkey='fang' if hh == 4 else 'tooth')
    for k in range(3):                                                # reef crest knobs on the skull
        x = (k - 1) * 8
        hd.box((x - 2.5, 81, -124 + abs(k - 1) * 4), (5, 4, 6), 'stack', grad=('y', 81, 88))
        hd.box((x - 1.5, 85, -123 + abs(k - 1) * 4), (3, 3, 4), 'stack', grad=('y', 81, 88))
    hd.locators['mouth'] = [0, 59, -160]
    hd.locators['aim'] = [0, 59, -220]          # straight ahead of the mouth: the beam's direction
    hd.locators['eye'] = [0, 74, -128]
    jw = M.bone('jaw', 'head', (0, 62, -108), (2, 0, 0))
    jw.box((-14, 54, -156), (28, 7, 48), 'jaw')
    jw.box((-11, 61, -152), (22, 1, 40), 'mouth', uvkey='tongue_bed')
    jw.box((-12, 53, -150), (24, 1, 38), 'belly')
    for sx in (1, -1):
        for k, z in enumerate((-150, -143, -136, -129, -122)):
            hh = 4 if k in (0, 3) else 3
            jw.box((sx * 8.5 - 1, 61, z), (2, hh, 2), 'teeth', uvkey='fang' if hh == 4 else 'tooth')
    # barbels: a long pair from the chin and a short pair from the cheeks
    for sx, s in ((1, 'l'), (-1, 'r')):
        b1 = M.bone(f'barbel_{s}1', 'jaw', (sx * 12, 56, -148), (48, 0, -14 * sx))
        b1.box((sx * 12 - 1, 43, -149), (2, 13, 2), 'barbel', grad=('y', 56, 43))
        b2 = M.bone(f'barbel_{s}2', 'head', (sx * 16, 66, -120), (62, 0, -34 * sx))
        b2.box((sx * 16 - 1, 55, -121), (2, 11, 2), 'barbel', grad=('y', 66, 55))

    # ------------------------------------------------------------ legs
    for tag, (x, sy_, z, par, front) in LEGS.items():
        sx = 1 if x > 0 else -1
        uw = 22 if front else 24
        ud = 22 if front else 26
        lean = -6 if front else 10                     # front upper arm angles forward, thigh angles back
        up = M.bone(f'leg_{tag}', par, (x, sy_, z), (lean, 0, -SPLAY * sx))
        up.box((x - uw / 2, KNEE - 2, z - ud / 2), (uw, sy_ - KNEE + 6, ud), 'hide')
        up.box((x - uw / 2 + 2, KNEE - 2, z - ud / 2 - 1), (uw - 4, 9, 1), 'plate')            # knee/elbow guard
        up.box((x + sx * (uw / 2) - (2 if sx > 0 else 0), sy_ - 20, z - 7), (2, 16, 14), 'plate')  # outer armour
        if front:   # heavy shoulder muscle over the arm
            up.box((x - uw / 2 - 1, sy_ - 8, z - ud / 2 - 1), (uw + 2, 12, ud + 2), 'hide')
        else:
            up.box((x - uw / 2 - 1, sy_ - 14, z - ud / 2 - 1), (uw + 2, 16, ud + 2), 'hide')
        sh = M.bone(f'shin_{tag}', f'leg_{tag}', (x, KNEE, z), (8 - lean if front else -lean - 6, 0, SPLAY * sx))
        sw = 17 if front else 18
        sh.box((x - sw / 2, 8, z - sw / 2), (sw, KNEE - 6, sw), 'hide')
        sh.box((x - sw / 2 + 1, 9, z - sw / 2 - 1), (sw - 2, KNEE - 10, 1), 'scute', uvkey=f'shin_scute_{tag[0]}')
        ft = M.bone(f'foot_{tag}', f'shin_{tag}', (x, 9, z), (-8 if front else 6, 0, 0))
        ft.box((x - 12, 0, z - 15), (24, 9, 26), 'hide')
        ft.box((x - 11, -0.5, z - 14), (22, 1, 24), 'pad', uvkey=f'pad_{tag[0]}')
        ft.box((x - 11, 2, z - 17), (22, 2, 3), 'web', uvkey='toe_web')
        for k in (-1, 0, 1):
            ft.box((x + k * 7.5 - 2, 0, z - 21), (4, 5, 7), 'claw', grad=('z', z - 14, z - 21))
        ft.box((x - sx * 12 - (0 if sx > 0 else -1) - 1, 0, z - 8), (2, 4, 5), 'claw', grad=('x', x, x - sx * 14))  # dew claw
        ft.locators[f'foot_{tag}'] = [x, 0, z - 2]

    # ------------------------------------------------------------ tail + paddle fin
    y, z = 62, 56
    parent = 'hips'
    for i, (L, w, h, rot) in enumerate(TAIL):
        b = M.bone(f'tail{i}', parent, (0, y, z), (rot, 0, 0))
        back = 0 if i == 0 else 1
        b.box((-w / 2, y - h / 2, z - back), (w, h, L + back + 1), 'hide')
        b.box((-w / 2 + 2, y - h / 2 - 1, z), (w - 4, 1, L), 'belly')
        if i < 2:
            b.box((-w / 2 + 3, y + h / 2, z + 2), (w - 6, 2, L - 4), 'plate')
            b.box((-3, y + h / 2 + 1, z + L / 2 - 4), (6, 7 - i * 2, 6), 'stack', grad=('y', y + h / 2, y + h / 2 + 8))
        else:
            b.box((-1, y + h / 2, z + 1), (2, 4 + (i - 2) * 2, L - 2), 'frill', uvkey=f'tail_fin_{i}')
        parent = f'tail{i}'
        z += L
    tip = M.bone('fluke', parent, (0, y, z), (4, 0, 0))
    tip.box((-3, y - 4, z - 1), (6, 8, 10), 'hide')
    tip.box((-1, y + 3, z - 2), (2, 16, 16), 'frill', uvkey='fluke_up')
    tip.box((-1, y - 11, z), (2, 8, 12), 'frill', uvkey='fluke_down')
    tip.locators['tail_tip'] = [0, y, z + 10]
    drop(M, DY)
    return M


def drop(M, dy):
    """move the body (everything but the leg chains, which are authored at their final height) down by dy"""
    for n in M.order:
        if n.startswith(('leg_', 'shin_', 'foot_')):
            continue
        b = M.bones[n]
        b.pivot[1] += dy
        for c in b.cubes:
            c.origin[1] += dy
            if c.pivot:
                c.pivot[1] += dy
            if c.grad and c.grad[0] == 'y':
                c.grad = ('y', c.grad[1] + dy, c.grad[2] + dy)
        for k, v in b.locators.items():
            b.locators[k] = [v[0], v[1] + dy, v[2]]


if __name__ == '__main__':
    m = build()
    print(len(m.order), 'bones', sum(1 for _ in m.cubes()), 'cubes')
    print(m.pack())
