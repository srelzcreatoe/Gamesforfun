"""HD (4x) props for the Doomsday and Secret Wars sagas.

    siphon        Doom's siphon pylon: a cage of dark iron around a green beam of stolen reality
    world_heart   the World Heart: a cracked golden star turning inside three tilted rings
    loom          the alien loom that weaves suits: an arch of black glass around a drop of living thread

Run:  python3 tools/props_hd.py
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from art import mix, noise2  # noqa: E402
from bosses_hd import frac  # noqa: E402
from geo import bone, cube  # noqa: E402
from villains import C, g, Gear, Painter, write  # noqa: E402

IRON, IRON_LT, IRON_DK = C('#3d464d'), C('#8a979f'), C('#1b2126')
GREEN, GREEN_LT = C('#2cff7e'), C('#e4fff0')
GOLD, GOLD_LT, GOLD_DK = C('#d9a438'), C('#fff0b8'), C('#8a6420')


def plate(base=IRON, lt=IRON_LT, dk=IRON_DK, lit=GREEN, every=5):
    def fn(face, p, s):
        x, y, z = p
        a = x if face in ('front', 'back', 'top', 'bottom') else z
        if abs(a) < 0.35 and face not in ('top', 'bottom') and int(y * 2) % every < every - 2:
            return g(lit)
        if min(y % 4, 4 - y % 4) < 0.25:
            return dk
        return mix(base, lt, 0.25 * noise2(int(a * 3) + 40, int(y * 3) + 40, 6))
    return fn


def siphon():
    gr = Gear()
    gr.bones.append(bone('root', [0, 0, 0]))
    gr.add('base', 'root', [0, 0, 0], [([-8, 0, -8], [16, 2, 16], plate()), ([-6, 2, -6], [12, 2, 12], plate())])
    # four claws leaning in over the beam
    legs = []
    for k in range(4):
        r = {'rot': [0, k * 90 + 45, 0], 'piv': [0, 0, 0]}
        ex = dict(r)
        if legs:
            ex['uv'] = legs[0]
        uv = gr.add(f'claw{k}', 'root', [0, 2, 0], [([-1.5, 2, -9], [3, 14, 3], plate(), {**({'uv': legs[0]} if legs else {})})], rotation=[0, k * 90 + 45, 0])
        up = gr.add(f'claw{k}b', f'claw{k}', [0, 16, -7.5], [([-1, 15, -9], [2, 14, 2], plate(every=4), {**({'uv': legs[1]} if legs else {})})], rotation=[24, 0, 0])
        tip = gr.add(f'claw{k}c', f'claw{k}b', [0, 28, -8], [([-0.5, 28, -8.5], [1, 6, 1], lambda f, p, s: g(mix(GREEN, GREEN_LT, p[1] / 6)), {**({'uv': legs[2]} if legs else {})})], rotation=[20, 0, 0])
        legs = legs or [uv[0], up[0], tip[0]]
    beam = lambda face, p, s: g(mix(GREEN_LT, GREEN, min(1, abs(p[0] if face in ('front', 'back') else p[2]) / 1.4 + 0.2 * noise2(int(p[1] * 2), 3, 9))))
    gr.add('beam', 'root', [0, 4, 0], [([-1.5, 4, -1.5], [3, 28, 3], beam)])
    ring = lambda face, p, s: g(GREEN) if face in ('front', 'back') and abs(p[1] - s[1] / 2) < 0.4 else IRON_LT
    for j, (y, rr) in enumerate(((10, 6), (18, 5), (25, 4))):
        w = 2 * rr * math.tan(math.pi / 8)
        frac(gr, f'ring{j}', 'root', [0, y, 0], [([-w / 2, y - 0.75, -rr - 0.5], [w, 1.5, 1], ring, {'rot': [0, k * 45, 0], 'piv': [0, y, 0]}) for k in range(8)])
    return gr, (3, 4, (0, 1.4, 0))


def world_heart():
    gr = Gear()
    gr.bones.append(bone('root', [0, 0, 0]))
    core = lambda face, p, s: g(mix(GOLD_LT, C('#ff9a3a'), 0.7 * noise2(int(p[0] * 2) + 20, int(p[1] * 2 + p[2] * 2) + 20, 4))) \
        if abs(math.sin(p[0] * 1.1 + p[1] * 0.9 + p[2])) > 0.2 else C('#6a2a10')
    gr.add('heart', 'root', [0, 12, 0], [
        ([-4, 8, -4], [8, 8, 8], core), ([-3.5, 8.5, -3.5], [7, 7, 7], core, {'rot': [45, 0, 45], 'piv': [0, 12, 0]}),
        ([-3.5, 8.5, -3.5], [7, 7, 7], core, {'rot': [45, 45, 0], 'piv': [0, 12, 0]}),
    ])
    band = lambda face, p, s: g(GOLD_LT) if abs(p[1] - s[1] / 2) < 0.3 and int(p[0] * 2) % 3 else GOLD
    for j, (rr, tilt) in enumerate(((9, [0, 0, 24]), (11, [62, 0, 0]), (13, [30, 0, -50]))):
        w = 2 * rr * math.tan(math.pi / 12)
        frac(gr, f'ring{j}', 'root', [0, 12, 0], [([-w / 2, 11.4, -rr - 0.5], [w, 1.2, 1], band, {'rot': [0, k * 30, 0], 'piv': [0, 12, 0]}) for k in range(12)], rotation=tilt)
    return gr, (3, 3, (0, 0.8, 0))


def loom():
    glass, glass_lt, thread = C('#0d0f1c'), C('#3a4270'), C('#b48cff')
    arch = lambda face, p, s: g(thread) if abs(math.sin(p[1] * 0.9 + (p[0] + p[2]) * 0.7)) < 0.10 else mix(glass, glass_lt, 0.5 * max(0, math.sin(p[1] * 0.7 + p[0])) ** 3)
    gr = Gear()
    gr.bones.append(bone('root', [0, 0, 0]))
    gr.add('base', 'root', [0, 0, 0], [([-9, 0, -5], [18, 2, 10], arch), ([-7, 2, -3], [14, 1, 6], arch)])
    frac(gr, 'archR', 'root', [-8, 2, 0], [
        ([-9.5, 2, -1.5], [3, 12, 3], arch), ([-9, 13, -1], [2, 9, 2], arch, {'rot': [0, 0, -22], 'piv': [-8, 13.5, 0]}),
        ([-5.4, 20.6, -0.8], [1.6, 7, 1.6], arch, {'rot': [0, 0, -58], 'piv': [-4.7, 21.4, 0]}),
    ])
    from bosses_hd import mirrored
    mirrored(gr, 'archL', 'root', [8, 2, 0])
    drop = lambda face, p, s: C('#050509') if abs(math.sin(p[0] * 1.3 + p[1] * 1.1 + p[2])) > 0.12 else C('#8a95d8')
    gr.add('drop', 'root', [0, 13, 0], [([-3, 10, -3], [6, 6, 6], drop), ([-2.5, 10.5, -2.5], [5, 5, 5], drop, {'rot': [45, 0, 45], 'piv': [0, 13, 0]}),
                                        ([-2.5, 10.5, -2.5], [5, 5, 5], drop, {'rot': [45, 45, 0], 'piv': [0, 13, 0]})])
    line = lambda face, p, s: g(thread)
    frac(gr, 'threads', 'root', [0, 13, 0], [([-0.15, 13, -0.15], [0.3, 11, 0.3], line, {'rot': [0, 0, k * 40 - 80], 'piv': [0, 13, 0]}) for k in range(5)])
    return gr, (3, 3, (0, 0.8, 0))


def build():
    for name, fn in (('siphon', siphon), ('world_heart', world_heart), ('loom', loom)):
        gr, vb = fn()
        pt = Painter()
        for uv, size, col in gr.paints:
            pt.box(uv, size, col, 77)
        write(name, gr.bones, pt.finish(True), vb)
    print('props ok')


if __name__ == '__main__':
    build()
