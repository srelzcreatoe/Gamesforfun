"""The creatures of the Tidewake Sea and the Glowscar Wastes: rigid block models, box-UV textures and
rigid animations (linear keyframes and sine-driven loops, no smoothing), one module for the pack builder,
the clip check and the preview renders.

Tidewake Sea                          Glowscar Wastes
  reef_clacker   coral-crusted crab     glowmaw_stalker  irradiated crystal-backed hound
  lantern_eel    lure-lit eel (water)   sludge_bloater   gas-bladder sludge toad
  tide_sentinel  prismarine guardian    scrap_walker     salvage walker with a rivet gun
  gale_ray       flying manta           fission_mite     crystal tick (comes in swarms)

Models face -z (Bedrock front); 16 px = 1 block; the origin is the feet. Each model's 'act' animations are
picked by the entity property vorthanax:act (1 attack, 2 special, 3 second special)."""
import math, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import Model, face_uv_rect

NS = 'vorthanax'
ORDER = ['reef_clacker', 'lantern_eel', 'tide_sentinel', 'gale_ray',
         'glowmaw_stalker', 'sludge_bloater', 'scrap_walker', 'fission_mite']
REALM = {n: ('tide' if i < 4 else 'scar') for i, n in enumerate(ORDER)}


def _mirror(bone, origin, size, mat, **kw):
    """the cube and its mirror across x = 0, in one bone"""
    bone.box(origin, size, mat, **kw)
    bone.box((-origin[0] - size[0], origin[1], origin[2]), size, mat, **kw)


# ===================================================================== TIDEWAKE
def reef_clacker():
    M = Model(f'geometry.{NS}.reef_clacker')
    M.bone('root', None, (0, 0, 0))
    b = M.bone('body', 'root', (0, 6, 0))
    b.box((-8, 4, -6), (16, 6, 12), 'shell')
    b.box((-7, 10, -5), (14, 2, 10), 'shell_top')
    b.box((-6, 3, -5), (12, 1, 10), 'belly')
    b.box((-3, 5, -7), (6, 3, 1), 'mouth')
    b.box((-5, 12, -2), (3, 3, 3), 'coral_pink')
    b.box((2, 12, 0), (2, 4, 2), 'coral_orange')
    b.box((-1, 12, 2), (2, 2, 2), 'coral_pink')
    b.box((3, 12, -4), (2, 1, 2), 'barnacle')
    b.box((-6, 12, 3), (2, 1, 2), 'barnacle')
    b.locators['top'] = (0, 13, 0)
    e = M.bone('eyes', 'body', (0, 10, -5))
    _mirror(e, (2, 10, -6), (1, 3, 1), 'shell_top')
    _mirror(e, (1.5, 13, -6.5), (2, 2, 2), 'eye')
    # the big crusher (left) and the small picker (right)
    c = M.bone('claw_l', 'body', (7, 7, -5))
    c.box((6, 6, -11), (3, 3, 6), 'shell')
    p = M.bone('pincer_l', 'claw_l', (7.5, 7.5, -11))
    p.box((5, 5, -17), (6, 5, 6), 'claw')
    p.box((6, 8, -21), (4, 2, 4), 'claw_tip')
    p.locators['snap'] = (8, 7, -20)
    j = M.bone('jaw_l', 'pincer_l', (8, 6, -16))
    j.box((6, 5, -21), (4, 2, 4), 'claw_tip')
    c = M.bone('claw_r', 'body', (-7, 7, -5))
    c.box((-9, 6, -10), (3, 3, 5), 'shell')
    p = M.bone('pincer_r', 'claw_r', (-7.5, 7.5, -10))
    p.box((-10, 6, -14), (5, 4, 4), 'claw')
    p.box((-9.5, 8, -17), (3, 2, 3), 'claw_tip')
    j = M.bone('jaw_r', 'pincer_r', (-8, 7, -14))
    j.box((-9.5, 6, -17), (3, 2, 3), 'claw_tip')
    for s, side in ((1, 'l'), (-1, 'r')):
        for i, z in enumerate((-3, 1, 5)):
            L = M.bone(f'leg_{side}{i}', 'body', (8 * s, 6, z))
            if s > 0:
                L.box((8, 5, z - 1), (5, 2, 2), 'shell')
                L.box((11, 0, z - 1), (2, 5, 2), 'leg')
            else:
                L.box((-13, 5, z - 1), (5, 2, 2), 'shell')
                L.box((-13, 0, z - 1), (2, 5, 2), 'leg')
    return M


def lantern_eel():
    M = Model(f'geometry.{NS}.lantern_eel')
    M.bone('root', None, (0, 0, 0))
    s1 = M.bone('seg1', 'root', (0, 5, -7))
    s1.box((-2.5, 2.5, -7), (5, 5, 9), 'eel')
    s1.box((-0.5, 7.5, -6), (1, 2, 8), 'fin')
    h = M.bone('head', 'seg1', (0, 5, -7))
    h.box((-3, 2, -16), (6, 6, 9), 'eel')
    h.box((-2, 2, -19), (4, 4, 3), 'eel')
    _mirror(h, (2.5, 6, -14), (1, 1, 2), 'eye')
    h.locators['mouth'] = (0, 3, -19)
    j = M.bone('jaw', 'head', (0, 3, -9))
    j.box((-2.5, 0, -18), (5, 2, 9), 'eel_belly')
    j.box((-2, 2, -18), (4, 1, 1), 'tooth')
    lu = M.bone('lure', 'head', (0, 8, -12))
    lu.box((-0.5, 8, -13), (1, 5, 1), 'eel_dark')
    lu.box((-0.5, 12, -18), (1, 1, 5), 'eel_dark')
    lp = M.bone('lamp', 'lure', (0, 12, -18.5))
    lp.box((-1.5, 9, -20), (3, 3, 3), 'lamp')
    lp.locators['lamp'] = (0, 10.5, -18.5)
    s2 = M.bone('seg2', 'seg1', (0, 5, 2))
    s2.box((-2, 3, 2), (4, 4, 9), 'eel')
    s2.box((-0.5, 7, 3), (1, 2, 8), 'fin')
    s3 = M.bone('seg3', 'seg2', (0, 5, 11))
    s3.box((-1.5, 3.5, 11), (3, 3, 9), 'eel')
    s3.box((-0.5, 6.5, 12), (1, 2, 7), 'fin')
    t = M.bone('tail', 'seg3', (0, 5, 20))
    t.box((-1, 4, 20), (2, 2, 6), 'eel')
    t.box((-0.5, 1, 22), (1, 8, 7), 'fin')
    return M


def tide_sentinel():
    M = Model(f'geometry.{NS}.tide_sentinel')
    M.bone('root', None, (0, 0, 0))
    w = M.bone('waist', 'root', (0, 14, 0))
    w.box((-6, 12, -3), (12, 4, 6), 'prism_dark')
    t = M.bone('torso', 'waist', (0, 16, 0))
    t.box((-8, 16, -5), (16, 14, 10), 'prism')
    t.box((-3, 20, -6), (6, 6, 1), 'core')
    t.box((-6, 26, 5), (12, 3, 2), 'coral')
    t.box((-5, 17, 5), (10, 8, 1), 'prism_dark')
    t.locators['core'] = (0, 23, -6.5)
    h = M.bone('head', 'torso', (0, 30, 0))
    h.box((-4, 30, -4), (8, 7, 8), 'prism')
    h.box((-1, 37, -3), (2, 3, 7), 'coral')
    h.box((-3, 33, -5), (6, 1, 1), 'core')
    for s, side in ((1, 'l'), (-1, 'r')):
        a = M.bone(f'arm_{side}', 'torso', (10 * s, 28, 0))
        x0 = 8 if s > 0 else -14
        a.box((x0, 26, -4), (6, 5, 8), 'coral')
        a.box((9 if s > 0 else -13, 17, -2.5), (4, 9, 5), 'prism_dark')
        f = M.bone(f'fore_{side}', f'arm_{side}', (11 * s, 17, 0))
        f.box((9 if s > 0 else -14, 12, -3), (5, 5, 6), 'prism')
        f.box((8 if s > 0 else -15, 4, -4), (7, 8, 8), 'fist')
        f.locators[f'fist_{side}'] = (11.5 * s, 5, 0)
        L = M.bone(f'leg_{side}', 'waist', (3.5 * s, 12, 0))
        L.box((1 if s > 0 else -6, 2, -3), (5, 10, 6), 'prism_dark')
        L.box((0.5 if s > 0 else -6.5, 0, -4), (6, 2, 8), 'prism')
    return M


def gale_ray():
    M = Model(f'geometry.{NS}.gale_ray')
    M.bone('root', None, (0, 0, 0))
    b = M.bone('body', 'root', (0, 8, 0))
    b.box((-5, 7, -9), (10, 3, 18), 'ray')
    _mirror(b, (2, 7, -12), (3, 2, 3), 'ray')
    _mirror(b, (4.5, 8, -8), (1, 1, 2), 'eye')
    b.box((-3, 6, -6), (6, 1, 9), 'ray_belly')
    b.locators['belly'] = (0, 6, 0)
    for s, side in ((1, 'l'), (-1, 'r')):
        w = M.bone(f'wing_{side}', 'body', (5 * s, 8.5, 0))
        w.box((5 if s > 0 else -15, 8, -7), (10, 1, 13), 'ray')
        w2 = M.bone(f'wing_{side}2', f'wing_{side}', (15 * s, 8.5, 0))
        w2.box((15 if s > 0 else -24, 8, -5), (9, 1, 9), 'ray')
        w2.locators[f'tip_{side}'] = (23 * s, 8.5, 0)
    t = M.bone('tail', 'body', (0, 8.5, 9))
    t.box((-0.5, 8, 9), (1, 1, 14), 'ray_dark')
    tt = M.bone('tail_tip', 'tail', (0, 8.5, 23))
    tt.box((-1, 7.5, 23), (2, 2, 4), 'barb')
    return M


# ===================================================================== GLOWSCAR
def glowmaw_stalker():
    M = Model(f'geometry.{NS}.glowmaw_stalker')
    M.bone('root', None, (0, 0, 0))
    b = M.bone('body', 'root', (0, 12, 0))
    b.box((-4, 9, -8), (8, 6, 15), 'hide')
    b.box((-3, 8, -6), (6, 1, 10), 'hide_dark')
    b.box((-1, 15, -6), (2, 4, 2), 'crystal')
    b.box((-1, 15, -2), (2, 5, 2), 'crystal')
    b.box((-1, 15, 2), (2, 3, 2), 'crystal')
    b.box((1.5, 15, -4), (1, 2, 1), 'crystal')
    b.box((-2.5, 15, 0), (1, 2, 1), 'crystal')
    n = M.bone('neck', 'body', (0, 13, -8))
    n.box((-2.5, 10, -13), (5, 6, 6), 'hide')
    n.box((-1, 16, -12), (2, 3, 2), 'crystal')
    h = M.bone('head', 'neck', (0, 14, -12))
    h.box((-3.5, 12, -20), (7, 5, 8), 'hide')
    h.box((-4, 16, -19), (8, 1, 3), 'hide_dark')
    _mirror(h, (2.6, 14, -18), (1, 1, 2), 'eye')
    h.box((-3, 11, -20), (6, 1, 1), 'tooth')
    j = M.bone('jaw', 'head', (0, 11, -14.5))
    j.box((-3, 10, -20.5), (6, 2, 6), 'hide_dark')
    j.box((-2.5, 11.5, -19.5), (5, 1, 4), 'maw')
    j.locators['mouth'] = (0, 12, -20)
    for s, side in ((1, 'l'), (-1, 'r')):
        for fr, z0 in (('f', -7), ('b', 3)):
            nm = f'leg_{fr}{side}'
            L = M.bone(nm, 'body', (3.5 * s, 10, z0 + 1.5))
            x0 = 2.5 if s > 0 else -5.5
            L.box((x0, 4, z0), (3, 7, 3), 'hide')
            S = M.bone(f'shin_{fr}{side}', nm, (3.5 * s, 4.5, z0 + 1.5))
            S.box((x0, 0.5, z0), (3, 4, 3), 'hide_dark')
            S.box((x0, 0, z0 - 1), (3, 1, 1), 'claw')
    t = M.bone('tail', 'body', (0, 13, 7))
    t.box((-1.5, 11.5, 7), (3, 3, 8), 'hide')
    t2 = M.bone('tail2', 'tail', (0, 13, 15))
    t2.box((-1, 12, 15), (2, 2, 7), 'hide_dark')
    t2.box((-1, 14, 18), (2, 3, 2), 'crystal')
    return M


def sludge_bloater():
    M = Model(f'geometry.{NS}.sludge_bloater')
    M.bone('root', None, (0, 0, 0))
    b = M.bone('body', 'root', (0, 8, 0))
    b.box((-7, 5, -7), (14, 10, 14), 'sludge')
    b.box((-5, 9, -8), (10, 1, 1), 'sludge_dark')
    _mirror(b, (3, 12, -8), (2, 2, 1), 'eye')
    b.box((4, 15, -5), (3, 1, 3), 'pustule')
    b.box((-6, 15, -6), (2, 1, 2), 'pustule')
    b.box((-6, 8, 7), (3, 3, 1), 'pustule')
    b.box((6.5, 7, -2), (1, 2, 2), 'pustule')
    j = M.bone('jaw', 'body', (0, 7, -5))
    j.box((-3.5, 5, -8), (7, 3, 3), 'sludge_dark')
    j.box((-3, 8, -8), (6, 1, 1), 'tooth')
    j.locators['mouth'] = (0, 7, -8)
    s = M.bone('sac', 'body', (0, 15, 3))
    s.box((-5, 15, -1), (10, 7, 8), 'sac')
    s.box((-4, 22, 0), (8, 1, 6), 'sac')
    s.box((-1, 23, 2), (2, 2, 2), 'pipe')
    s.locators['valve'] = (0, 25, 3)
    for sx, side in ((1, 'l'), (-1, 'r')):
        for fr, z0 in (('f', -6), ('b', 2)):
            L = M.bone(f'leg_{fr}{side}', 'body', (5.5 * sx, 5, z0 + 2))
            L.box((3.5 if sx > 0 else -7.5, 0, z0), (4, 5, 4), 'sludge_dark')
    return M


def scrap_walker():
    M = Model(f'geometry.{NS}.scrap_walker')
    M.bone('root', None, (0, 0, 0))
    hp = M.bone('hips', 'root', (0, 20, 0))
    hp.box((-5, 18, -3), (10, 4, 6), 'metal_dark')
    c = M.bone('cabin', 'hips', (0, 22, 0))
    c.box((-7, 22, -6), (14, 10, 12), 'metal')
    c.box((-3, 26, -8), (6, 5, 2), 'metal_dark')
    c.box((-2, 27, -9), (4, 3, 1), 'lens')
    c.box((-5, 23, 6), (10, 7, 3), 'tank')
    c.box((3, 32, 2), (2, 5, 2), 'pipe')
    c.box((-6, 32, 1), (2, 3, 2), 'pipe')
    c.box((-5, 32, -4), (1, 6, 1), 'metal_dark')
    c.locators['lens'] = (0, 28.5, -9.5)
    c.locators['stack'] = (4, 37, 3)
    a = M.bone('arm_l', 'cabin', (9, 30, 0))
    a.box((7, 27, -3), (4, 5, 6), 'metal_dark')
    a.box((8, 18, -2), (3, 9, 4), 'pipe')
    k = M.bone('claw', 'arm_l', (9.5, 18, 0))
    k.box((7.5, 14, -3), (5, 4, 6), 'metal')
    k.box((7.5, 10, -2), (2, 4, 4), 'claw_tip')
    k.box((10.5, 10, -2), (2, 4, 4), 'claw_tip')
    g = M.bone('arm_r', 'cabin', (-9, 30, 0))
    g.box((-11, 27, -3), (4, 5, 6), 'metal_dark')
    gun = M.bone('gun', 'arm_r', (-11, 27, 0))
    gun.box((-13.5, 24, -5), (5, 6, 6), 'metal_dark')
    gun.box((-12.5, 25.5, -15), (3, 3, 10), 'barrel')
    gun.locators['muzzle'] = (-11, 27, -15.5)
    for s, side in ((1, 'l'), (-1, 'r')):
        T = M.bone(f'thigh_{side}', 'hips', (4 * s, 20, 0))
        T.box((2.5 if s > 0 else -5.5, 13, -2), (3, 8, 4), 'metal_dark')
        S = M.bone(f'shin_{side}', f'thigh_{side}', (4 * s, 14, 0))
        S.box((3 if s > 0 else -5, 4, 0), (2, 10, 3), 'pipe')
        F = M.bone(f'foot_{side}', f'shin_{side}', (4 * s, 4, 1.5))
        F.box((1.5 if s > 0 else -6.5, 0, -5), (5, 2, 8), 'metal')
        F.box((3 if s > 0 else -5, 2, 0), (2, 2, 3), 'metal_dark')
    return M


def fission_mite():
    M = Model(f'geometry.{NS}.fission_mite')
    M.bone('root', None, (0, 0, 0))
    b = M.bone('body', 'root', (0, 3, 0))
    b.box((-3, 2, -4), (6, 3, 9), 'mite_shell')
    b.box((-2, 5, -2), (1, 3, 1), 'crystal')
    b.box((1, 5, 0), (1, 4, 1), 'crystal')
    b.box((-1, 5, 2), (2, 2, 2), 'crystal')
    b.box((1, 5, -3), (1, 2, 1), 'crystal')
    b.locators['core'] = (0, 6, 0)
    h = M.bone('head', 'body', (0, 3.5, -4))
    h.box((-2, 2, -7), (4, 3, 3), 'mite_shell')
    _mirror(h, (0.5, 4, -8), (1, 1, 1), 'eye')
    for s, side in ((1, 'l'), (-1, 'r')):
        m = M.bone(f'mand_{side}', 'head', (1 * s, 3, -7))
        m.box((0.5 if s > 0 else -1.5, 2, -10), (1, 1, 3), 'claw_tip')
        for i, z in enumerate((-3, 0, 3)):
            L = M.bone(f'leg_{side}{i}', 'body', (3 * s, 3, z))
            L.box((3 if s > 0 else -6, 2, z), (3, 1, 1), 'mite_shell')
            L.box((5 if s > 0 else -6, 0, z), (1, 3, 1), 'leg')
    return M


BUILDERS = {'reef_clacker': reef_clacker, 'lantern_eel': lantern_eel, 'tide_sentinel': tide_sentinel,
            'gale_ray': gale_ray, 'glowmaw_stalker': glowmaw_stalker, 'sludge_bloater': sludge_bloater,
            'scrap_walker': scrap_walker, 'fission_mite': fission_mite}


def build(name):
    M = BUILDERS[name]()
    M.pack(width=128)
    return M


# ===================================================================== TEXTURES
# material: (rgb, pattern, glow) - glow: None (lit like the world) or the alpha the emissive texels get
# (0 = fully self-lit under entity_emissive_alpha)
PAL = {
    'reef_clacker': {
        'shell': ((58, 118, 138), 'plates', None), 'shell_top': ((82, 148, 158), 'plates', None),
        'belly': ((214, 196, 160), 'plain', None), 'mouth': ((150, 70, 60), 'bands', None),
        'claw': ((196, 78, 60), 'plates', None), 'claw_tip': ((238, 214, 186), 'plain', None),
        'coral_pink': ((236, 104, 150), 'coral', None), 'coral_orange': ((246, 146, 58), 'coral', None),
        'barnacle': ((206, 204, 192), 'speck', None), 'eye': ((26, 24, 30), 'eye', None), 'leg': ((44, 90, 108), 'plain', None)},
    'lantern_eel': {
        'eel': ((40, 62, 84), 'eel', None), 'eel_belly': ((146, 168, 160), 'plain', None),
        'eel_dark': ((24, 34, 48), 'plain', None), 'fin': ((58, 112, 140), 'fin', None),
        'tooth': ((236, 232, 210), 'plain', None), 'eye': ((130, 255, 236), 'glow', 0),
        'lamp': ((255, 236, 140), 'lamp', 0)},
    'tide_sentinel': {
        'prism': ((92, 162, 150), 'prism', None), 'prism_dark': ((54, 104, 100), 'prism', None),
        'core': ((206, 255, 244), 'lamp', 0), 'coral': ((206, 82, 148), 'coral', None),
        'fist': ((70, 134, 126), 'plates', None)},
    'gale_ray': {
        'ray': ((40, 92, 124), 'ray', None), 'ray_belly': ((224, 234, 236), 'plain', None),
        'ray_dark': ((28, 48, 68), 'plain', None), 'barb': ((120, 240, 255), 'glow', 0),
        'eye': ((255, 252, 200), 'glow', 0)},
    'glowmaw_stalker': {
        'hide': ((74, 66, 58), 'mottle', None), 'hide_dark': ((46, 41, 37), 'mottle', None),
        'crystal': ((124, 255, 92), 'crystal', 40), 'maw': ((176, 255, 84), 'glow', 0),
        'tooth': ((222, 216, 190), 'plain', None), 'eye': ((206, 255, 104), 'glow', 0), 'claw': ((30, 30, 28), 'plain', None)},
    'sludge_bloater': {
        'sludge': ((70, 82, 40), 'bubbles', None), 'sludge_dark': ((46, 54, 30), 'mottle', None),
        'sac': ((156, 184, 92), 'sac', None), 'pustule': ((214, 255, 92), 'glow', 90), 'pipe': ((122, 80, 50), 'rust', None),
        'eye': ((255, 232, 84), 'glow', 0), 'tooth': ((200, 196, 150), 'plain', None)},
    'scrap_walker': {
        'metal': ((122, 112, 96), 'panel', None), 'metal_dark': ((72, 66, 60), 'panel', None),
        'pipe': ((110, 72, 48), 'rust', None), 'lens': ((255, 192, 84), 'lamp', 0), 'barrel': ((52, 52, 58), 'plain', None),
        'tank': ((196, 160, 40), 'hazard', None), 'claw_tip': ((162, 162, 158), 'plain', None)},
    'fission_mite': {
        'mite_shell': ((58, 70, 54), 'plates', None), 'crystal': ((140, 255, 120), 'crystal', 30),
        'eye': ((190, 255, 110), 'glow', 0), 'claw_tip': ((204, 194, 150), 'plain', None), 'leg': ((40, 46, 38), 'plain', None)},
}


def _h(*a):
    """a stable hash in 0..1 for texel noise"""
    v = 0
    for x in a:
        v = (v * 1103515245 + int(x) * 2654435761 + 12345) & 0xFFFFFFFF
    v ^= v >> 13
    v = (v * 1274126177) & 0xFFFFFFFF
    return (v & 0xFFFF) / 65535.0


def _face(rgb, pat, fw, fh, fname, seed):
    """one face: (fh, fw, 3) colour in 0..255 and an emissive weight (fh, fw) in 0..1"""
    base = np.array(rgb, float)
    jj, ii = np.mgrid[0:fh, 0:fw]
    noise = np.vectorize(lambda a, b: _h(a, b, seed))(ii, jj) if fw * fh else np.zeros((fh, fw))
    f = 1.0 + (noise - 0.5) * 0.16
    glow = np.zeros((fh, fw))
    col = np.ones((fh, fw, 3)) * base
    if pat == 'plates':
        f = f * np.where((jj % 4 == 0) & (fname not in ('up', 'down')), 0.82, 1.0)
        f = f * np.where((ii + (jj // 4) * 2) % 5 == 0, 0.9, 1.0)
    elif pat == 'bands':
        f = f * np.where(jj % 2 == 0, 0.8, 1.05)
    elif pat == 'coral':
        f = f * np.where(noise > 0.72, 1.25, np.where(noise < 0.2, 0.75, 1.0))
    elif pat == 'speck':
        f = f * np.where(noise > 0.6, 0.72, 1.06)
    elif pat == 'eye':
        col[:] = base
        if fw >= 2 and fh >= 2:
            col[0, -1] = (230, 230, 220)
    elif pat == 'eel':
        if fname in ('east', 'west'):
            spots = ((ii % 3 == 1) & (jj == fh // 2)) | ((ii % 4 == 0) & (jj == fh // 2 + 1))
            col[spots] = (110, 250, 236)
            glow[spots] = 1.0
        if fname == 'down':
            col[:] = (146, 168, 160)
    elif pat == 'fin':
        f = f * np.where(ii % 2 == 0, 1.12, 0.92)
    elif pat == 'lamp':
        cy, cx = (fh - 1) / 2, (fw - 1) / 2
        r = np.sqrt(((ii - cx) / max(1, fw / 2)) ** 2 + ((jj - cy) / max(1, fh / 2)) ** 2)
        f = 1.0 + np.clip(0.4 - r * 0.4, 0, 0.4)
        glow[:] = 1.0
    elif pat == 'prism':
        f = f * np.where(((ii // 2 + jj // 2) % 3) == 0, 1.12, 1.0) * np.where(noise > 0.85, 0.85, 1.0)
        f = f * np.where((ii == 0) | (jj == 0) | (ii == fw - 1) | (jj == fh - 1), 0.85, 1.0)
    elif pat == 'ray':
        if fname == 'down':
            col[:] = (226, 234, 236)
        else:
            sp = noise > 0.86
            col[sp] = (196, 228, 236)
    elif pat == 'mottle':
        f = f * np.where(noise > 0.7, 1.18, np.where(noise < 0.25, 0.8, 1.0))
        if fname == 'down':
            f = f * 0.8
    elif pat == 'crystal':
        bfac = {'up': 1.2, 'north': 1.0, 'south': 0.95, 'east': 0.85, 'west': 0.9, 'down': 0.7}[fname]
        f = np.full((fh, fw), bfac) * (1.0 + (noise - 0.5) * 0.2)
        f[:, 0] *= 1.25
        glow[:] = 1.0
    elif pat == 'glow':
        glow[:] = 1.0
    elif pat == 'bubbles':
        bub = noise > 0.9
        col[bub] = (170, 220, 80)
        glow[bub] = 0.35
        f = f * np.where(noise < 0.18, 0.82, 1.0)
    elif pat == 'sac':
        f = 1.0 + (noise - 0.5) * 0.25
        vein = (np.abs(((ii + jj * 0.6 + seed) % 7) - 3.5) < 0.6) & (noise > 0.35)
        col[vein] = (196, 255, 96)
        glow[vein] = 0.6
        f = f * np.where((jj == 0) & (fname not in ('up', 'down')), 1.15, 1.0)
    elif pat == 'rust':
        r = noise > 0.55
        col[r] = (150, 84, 44)
        f = f * np.where(noise < 0.15, 0.7, 1.0)
    elif pat == 'panel':
        line = ((ii % 6) == 5) | ((jj % 5) == 4)
        f = f * np.where(line, 0.78, 1.0)
        rivet = ((ii % 6) == 1) & ((jj % 5) == 1)
        f = f * np.where(rivet, 1.3, 1.0)
        rust = noise > 0.8
        col[rust] = (146, 86, 50)
    elif pat == 'hazard':
        stripe = ((ii + jj) // 2) % 2 == 0
        col[stripe] = (34, 32, 30)
    col = col * f[..., None]
    if fname not in ('up', 'down') and fh > 2 and fw > 2 and pat not in ('glow', 'lamp', 'crystal', 'eye'):
        col[0] *= 1.08                      # a lit top edge, a darker bottom edge (vanilla shading)
        col[-1] *= 0.86
    return np.clip(col, 0, 255), glow


def paint(name, M):
    """the texture for model M (packed) of creature `name`: RGBA, alpha < 255 is self-lit"""
    pal = PAL[name]
    W, H = M.tex_w, M.tex_h
    rgb = np.zeros((H, W, 3))
    a = np.zeros((H, W), np.uint8)
    for k, c in enumerate(M.cubes()):
        rgbc, pat, gl = pal[c.mat]
        w, h, d = c.size
        u, v = c.uv
        for fname in ('up', 'down', 'east', 'west', 'north', 'south'):
            x, y, fw, fh = face_uv_rect(fname, u, v, w, h, d)
            x, y, fw, fh = int(x), int(y), int(fw), int(fh)
            if fw <= 0 or fh <= 0:
                continue
            col, glow = _face(rgbc, pat, fw, fh, fname, k * 7 + len(fname))
            rgb[y:y + fh, x:x + fw] = col
            if gl is None:
                al = np.where(glow > 0, (255 - glow * 200), 255)
            else:
                al = np.where(glow > 0, gl, 255)
            a[y:y + fh, x:x + fw] = np.clip(al, 0, 255).astype(np.uint8)
    img = np.dstack([rgb.astype(np.uint8), a])
    return Image.fromarray(img, 'RGBA')


# ===================================================================== ANIMATIONS
def kf(**bones):
    """bones: name=dict(rotation={t: [x, y, z]}, position=..., scale=...) -> Bedrock bones block (linear)"""
    out = {}
    for b, chans in bones.items():
        out[b] = {}
        for ch, keys in chans.items():
            if isinstance(keys, dict):
                out[b][ch] = {f'{t:.2f}': v for t, v in sorted(keys.items())}
            else:
                out[b][ch] = keys
    return out


def anim(length, bones, loop=False, **extra):
    a = {'animation_length': length, 'bones': bones}
    if loop:
        a['loop'] = True
    a.update(extra)
    return a


S = 'math.sin'
C = 'math.cos'


def anims_reef_clacker():
    legs = {}
    for side, sg in (('l', 1), ('r', -1)):
        for i in range(3):
            ph = 0 if (i % 2 == 0) == (side == 'l') else 180
            legs[f'leg_{side}{i}'] = {'rotation': [0, f"{S}(q.anim_time * 720 + {ph}) * 10",
                                                  f"math.max(0, {S}(q.anim_time * 720 + {ph} + 90)) * {14 * sg}"]}
    A = {
        'idle': anim(2.0, kf(
            body={'position': [0, f"{S}(q.anim_time * 180) * 0.3", 0]},
            eyes={'rotation': [0, 0, f"{S}(q.anim_time * 360) * 6"]},
            jaw_l={'rotation': [f"math.max(0, {S}(q.anim_time * 360)) * 18", 0, 0]},
            jaw_r={'rotation': [f"math.max(0, {S}(q.anim_time * 360 + 140)) * 14", 0, 0]}), loop=True),
        'move': anim(0.5, kf(
            body={'rotation': [0, 0, f"{S}(q.anim_time * 720) * 3"]},
            claw_l={'rotation': [f"{S}(q.anim_time * 720) * 4", 0, 0]},
            claw_r={'rotation': [f"{S}(q.anim_time * 720 + 180) * 4", 0, 0]}, **legs), loop=True),
        'attack': anim(0.5, kf(
            claw_l={'rotation': {0: [0, 0, 0], 0.12: [-28, 8, 0], 0.22: [12, -4, 0], 0.5: [0, 0, 0]}},
            jaw_l={'rotation': {0: [0, 0, 0], 0.12: [30, 0, 0], 0.2: [0, 0, 0], 0.5: [0, 0, 0]}},
            body={'rotation': {0: [0, 0, 0], 0.18: [6, 0, 0], 0.5: [0, 0, 0]}})),
        # shelled up: low, claws folded over the face, eyes drawn in (held while the guard lasts)
        'guard': anim(0.5, kf(
            body={'position': {0: [0, 0, 0], 0.2: [0, -1.5, 0], 0.5: [0, -1.5, 0]}},
            claw_l={'rotation': {0: [0, 0, 0], 0.2: [10, 24, 0], 0.5: [10, 24, 0]}},
            claw_r={'rotation': {0: [0, 0, 0], 0.2: [10, -24, 0], 0.5: [10, -24, 0]}},
            eyes={'position': {0: [0, 0, 0], 0.2: [0, -2, 0], 0.5: [0, -2, 0]}},
            **{f'leg_{s}{i}': {'rotation': {0: [0, 0, 0], 0.2: [0, 0, 16 * (1 if s == 'l' else -1)],
                                            0.5: [0, 0, 16 * (1 if s == 'l' else -1)]}}
               for s in 'lr' for i in range(3)}), hold=True),
    }
    return A


def anims_lantern_eel():
    def wave(spd, amp_scale=1.0):
        return {
            'seg1': {'rotation': [0, f"{S}(q.anim_time * {spd}) * {8 * amp_scale}", 0]},
            'seg2': {'rotation': [0, f"{S}(q.anim_time * {spd} - 70) * {14 * amp_scale}", 0]},
            'seg3': {'rotation': [0, f"{S}(q.anim_time * {spd} - 140) * {18 * amp_scale}", 0]},
            'tail': {'rotation': [0, f"{S}(q.anim_time * {spd} - 210) * {22 * amp_scale}", 0]},
            'head': {'rotation': [0, f"{S}(q.anim_time * {spd}) * {-6 * amp_scale}", 0]},
            'lure': {'rotation': [f"{S}(q.anim_time * {spd} * 0.5) * 6", 0, 0]},
            'lamp': {'rotation': [f"{S}(q.anim_time * {spd} * 0.5 - 60) * -10", 0, 0]},
        }
    A = {
        'idle': anim(2.0, kf(**wave(180, 0.6)), loop=True),
        'move': anim(1.0, kf(**wave(360)), loop=True),
        'attack': anim(0.45, kf(
            head={'position': {0: [0, 0, 0], 0.12: [0, 0, -3], 0.3: [0, 0, 0]}},
            jaw={'rotation': {0: [0, 0, 0], 0.1: [28, 0, 0], 0.22: [0, 0, 0]}},
            seg1={'rotation': {0: [0, 0, 0], 0.12: [-6, 0, 0], 0.45: [0, 0, 0]}})),
        # the lure charges, then the whole body discharges
        'zap': anim(1.4, kf(
            lamp={'scale': {0: [1, 1, 1], 0.9: [1.6, 1.6, 1.6], 1.0: [1.9, 1.9, 1.9], 1.1: [1, 1, 1]}},
            lure={'rotation': {0: [0, 0, 0], 0.9: [-22, 0, 0], 1.1: [6, 0, 0], 1.4: [0, 0, 0]}},
            jaw={'rotation': {0: [0, 0, 0], 0.9: [20, 0, 0], 1.1: [0, 0, 0]}},
            seg2={'rotation': {0: [0, 0, 0], 0.9: [0, 18, 0], 1.0: [0, -10, 0], 1.4: [0, 0, 0]}},
            seg3={'rotation': {0: [0, 0, 0], 0.9: [0, 22, 0], 1.0: [0, -14, 0], 1.4: [0, 0, 0]}},
            tail={'rotation': {0: [0, 0, 0], 0.9: [0, 24, 0], 1.0: [0, -18, 0], 1.4: [0, 0, 0]}})),
    }
    return A


def anims_tide_sentinel():
    A = {
        'idle': anim(3.0, kf(
            torso={'rotation': [f"{S}(q.anim_time * 120) * 1.5", 0, 0]},
            head={'rotation': [0, f"{S}(q.anim_time * 120) * 8", 0]},
            arm_l={'rotation': [f"{S}(q.anim_time * 120) * 3", 0, 0]},
            arm_r={'rotation': [f"{S}(q.anim_time * 120 + 60) * 3", 0, 0]}), loop=True),
        'move': anim(1.4, kf(
            leg_l={'rotation': [f"{S}(q.anim_time * 257) * 22", 0, 0]},
            leg_r={'rotation': [f"{S}(q.anim_time * 257 + 180) * 22", 0, 0]},
            arm_l={'rotation': [f"{S}(q.anim_time * 257 + 180) * 16", 0, 0]},
            arm_r={'rotation': [f"{S}(q.anim_time * 257) * 16", 0, 0]},
            waist={'position': [0, f"math.abs({C}(q.anim_time * 257)) * -0.8", 0],
                   'rotation': [0, f"{S}(q.anim_time * 257) * 4", 0]}), loop=True),
        'attack': anim(0.7, kf(
            arm_r={'rotation': {0: [0, 0, 0], 0.2: [-110, -10, 0], 0.38: [-20, 0, 0], 0.7: [0, 0, 0]}},
            fore_r={'rotation': {0: [0, 0, 0], 0.2: [-20, 0, 0], 0.38: [0, 0, 0]}},
            torso={'rotation': {0: [0, 0, 0], 0.2: [0, 18, 0], 0.38: [8, -12, 0], 0.7: [0, 0, 0]}})),
        # both fists up over the head, then down into the ground: a tidal shock ring
        'slam': anim(1.6, kf(
            arm_l={'rotation': {0: [0, 0, 0], 0.7: [-165, 0, -8], 0.95: [-60, 0, 0], 1.25: [-60, 0, 0], 1.6: [0, 0, 0]}},
            arm_r={'rotation': {0: [0, 0, 0], 0.7: [-165, 0, 8], 0.95: [-60, 0, 0], 1.25: [-60, 0, 0], 1.6: [0, 0, 0]}},
            fore_l={'rotation': {0: [0, 0, 0], 0.7: [-25, 0, 0], 0.95: [-30, 0, 0], 1.6: [0, 0, 0]}},
            fore_r={'rotation': {0: [0, 0, 0], 0.7: [-25, 0, 0], 0.95: [-30, 0, 0], 1.6: [0, 0, 0]}},
            torso={'rotation': {0: [0, 0, 0], 0.7: [-12, 0, 0], 0.95: [26, 0, 0], 1.25: [26, 0, 0], 1.6: [0, 0, 0]}},
            waist={'position': {0: [0, 0, 0], 0.7: [0, 0.5, 0], 0.95: [0, -1.5, 0], 1.25: [0, -1.5, 0], 1.6: [0, 0, 0]}},
            leg_l={'rotation': {0: [0, 0, 0], 0.95: [-14, 0, 0], 1.25: [-14, 0, 0], 1.6: [0, 0, 0]}},
            leg_r={'rotation': {0: [0, 0, 0], 0.95: [-14, 0, 0], 1.25: [-14, 0, 0], 1.6: [0, 0, 0]}},
            head={'rotation': {0: [0, 0, 0], 0.7: [-10, 0, 0], 0.95: [-18, 0, 0], 1.6: [0, 0, 0]}})),
    }
    return A


def anims_gale_ray():
    def flap(spd, amp, body_amp=1.0):
        return {
            'wing_l': {'rotation': [0, 0, f"{S}(q.anim_time * {spd}) * {amp}"]},
            'wing_l2': {'rotation': [0, 0, f"{S}(q.anim_time * {spd} - 50) * {amp * 0.7}"]},
            'wing_r': {'rotation': [0, 0, f"{S}(q.anim_time * {spd}) * {-amp}"]},
            'wing_r2': {'rotation': [0, 0, f"{S}(q.anim_time * {spd} - 50) * {-amp * 0.7}"]},
            'body': {'position': [0, f"{S}(q.anim_time * {spd} + 90) * {body_amp}", 0]},
            'tail': {'rotation': [f"{S}(q.anim_time * {spd} - 90) * 6", f"{S}(q.anim_time * {spd} * 0.5) * 10", 0]},
            'tail_tip': {'rotation': [0, f"{S}(q.anim_time * {spd} * 0.5 - 60) * 16", 0]},
        }
    A = {
        'idle': anim(2.0, kf(**flap(180, 14, 0.6)), loop=True),
        'move': anim(1.2, kf(**flap(300, 26, 1.0)), loop=True),
        'attack': anim(0.5, kf(
            tail={'rotation': {0: [0, 0, 0], 0.15: [-30, 0, 0], 0.3: [40, 0, 0], 0.5: [0, 0, 0]}},
            body={'rotation': {0: [0, 0, 0], 0.15: [-10, 0, 0], 0.3: [8, 0, 0], 0.5: [0, 0, 0]}})),
        # wings swept back, nose down: the dive
        'dive': anim(1.2, kf(
            body={'rotation': {0: [0, 0, 0], 0.25: [28, 0, 0], 0.9: [28, 0, 0], 1.2: [0, 0, 0]}},
            wing_l={'rotation': {0: [0, 0, 0], 0.25: [0, -30, 10], 0.9: [0, -30, 10], 1.2: [0, 0, 0]}},
            wing_r={'rotation': {0: [0, 0, 0], 0.25: [0, 30, -10], 0.9: [0, 30, -10], 1.2: [0, 0, 0]}},
            wing_l2={'rotation': {0: [0, 0, 0], 0.25: [0, -20, 6], 0.9: [0, -20, 6], 1.2: [0, 0, 0]}},
            wing_r2={'rotation': {0: [0, 0, 0], 0.25: [0, 20, -6], 0.9: [0, 20, -6], 1.2: [0, 0, 0]}},
            tail={'rotation': {0: [0, 0, 0], 0.25: [-18, 0, 0], 0.9: [-18, 0, 0], 1.2: [0, 0, 0]}})),
    }
    return A


def _quad_legs(spd, amp, knee):
    """trot: diagonal pairs together"""
    d = {}
    for nm, ph in (('fl', 0), ('br', 0), ('fr', 180), ('bl', 180)):
        d[f'leg_{nm}'] = {'rotation': [f"{S}(q.anim_time * {spd} + {ph}) * {amp}", 0, 0]}
        d[f'shin_{nm}'] = {'rotation': [f"math.max(0, {S}(q.anim_time * {spd} + {ph} + 90)) * {-knee}", 0, 0]}
    return d


def anims_glowmaw_stalker():
    A = {
        'idle': anim(2.4, kf(
            body={'position': [0, f"{S}(q.anim_time * 150) * 0.25", 0]},
            neck={'rotation': [f"{S}(q.anim_time * 150) * 4", 0, 0]},
            head={'rotation': [0, f"{S}(q.anim_time * 75) * 10", 0]},
            jaw={'rotation': [f"math.max(0, {S}(q.anim_time * 150)) * 6", 0, 0]},
            tail={'rotation': [-8, f"{S}(q.anim_time * 150) * 14", 0]},
            tail2={'rotation': [0, f"{S}(q.anim_time * 150 - 60) * 16", 0]}), loop=True),
        'move': anim(0.6, kf(
            body={'position': [0, f"math.abs({S}(q.anim_time * 600)) * 0.6", 0],
                  'rotation': [f"{S}(q.anim_time * 600) * 2", 0, 0]},
            neck={'rotation': [f"{S}(q.anim_time * 600 + 90) * 4", 0, 0]},
            tail={'rotation': [-4, f"{S}(q.anim_time * 600) * 10", 0]},
            tail2={'rotation': [0, f"{S}(q.anim_time * 600 - 60) * 12", 0]},
            **_quad_legs(600, 18, 22)), loop=True),
        'attack': anim(0.45, kf(
            neck={'rotation': {0: [0, 0, 0], 0.12: [-10, 0, 0], 0.22: [9, 0, 0], 0.45: [0, 0, 0]}},
            jaw={'rotation': {0: [0, 0, 0], 0.12: [34, 0, 0], 0.22: [0, 0, 0]}},
            head={'rotation': {0: [0, 0, 0], 0.12: [-8, 0, 0], 0.22: [8, 0, 0], 0.45: [0, 0, 0]}})),
        # crouch, spring, fly with the legs stretched, land
        'pounce': anim(1.0, kf(
            body={'position': {0: [0, 0, 0], 0.3: [0, -2, 0], 0.45: [0, 0.5, 0], 0.8: [0, 0.5, 0], 1.0: [0, 0, 0]},
                  'rotation': {0: [0, 0, 0], 0.3: [6, 0, 0], 0.45: [-14, 0, 0], 0.8: [8, 0, 0], 1.0: [0, 0, 0]}},
            leg_fl={'rotation': {0: [0, 0, 0], 0.3: [16, 0, 0], 0.45: [-40, 0, 0], 0.8: [-30, 0, 0], 1.0: [0, 0, 0]}},
            leg_fr={'rotation': {0: [0, 0, 0], 0.3: [16, 0, 0], 0.45: [-40, 0, 0], 0.8: [-30, 0, 0], 1.0: [0, 0, 0]}},
            leg_bl={'rotation': {0: [0, 0, 0], 0.3: [-12, 0, 0], 0.45: [40, 0, 0], 0.8: [26, 0, 0], 1.0: [0, 0, 0]}},
            leg_br={'rotation': {0: [0, 0, 0], 0.3: [-12, 0, 0], 0.45: [40, 0, 0], 0.8: [26, 0, 0], 1.0: [0, 0, 0]}},
            shin_fl={'rotation': {0: [0, 0, 0], 0.3: [-30, 0, 0], 0.45: [0, 0, 0], 1.0: [0, 0, 0]}},
            shin_fr={'rotation': {0: [0, 0, 0], 0.3: [-30, 0, 0], 0.45: [0, 0, 0], 1.0: [0, 0, 0]}},
            neck={'rotation': {0: [0, 0, 0], 0.3: [10, 0, 0], 0.45: [-12, 0, 0], 1.0: [0, 0, 0]}},
            jaw={'rotation': {0: [0, 0, 0], 0.4: [0, 0, 0], 0.5: [30, 0, 0], 0.85: [30, 0, 0], 0.95: [0, 0, 0]}},
            tail={'rotation': {0: [0, 0, 0], 0.45: [16, 0, 0], 1.0: [0, 0, 0]}})),
    }
    return A


def anims_sludge_bloater():
    legs = {}
    for nm, ph in (('fl', 0), ('br', 0), ('fr', 180), ('bl', 180)):
        legs[f'leg_{nm}'] = {'rotation': [f"{S}(q.anim_time * 450 + {ph}) * 16", 0, 0]}
    A = {
        'idle': anim(2.0, kf(
            body={'scale': [f"1 + {S}(q.anim_time * 180) * 0.02", f"1 - {S}(q.anim_time * 180) * 0.02",
                            f"1 + {S}(q.anim_time * 180) * 0.02"]},
            sac={'scale': f"1 + {S}(q.anim_time * 360) * 0.04"},
            jaw={'rotation': [f"math.max(0, {S}(q.anim_time * 180)) * 8", 0, 0]}), loop=True),
        'move': anim(0.8, kf(
            body={'rotation': [0, 0, f"{S}(q.anim_time * 450) * 6"], 'position': [0, f"math.abs({S}(q.anim_time * 450)) * 0.6", 0]},
            sac={'rotation': [0, 0, f"{S}(q.anim_time * 450 - 60) * -5"]}, **legs), loop=True),
        'attack': anim(0.5, kf(
            jaw={'rotation': {0: [0, 0, 0], 0.12: [36, 0, 0], 0.26: [0, 0, 0]}},
            body={'rotation': {0: [0, 0, 0], 0.14: [10, 0, 0], 0.5: [0, 0, 0]},
                  'position': {0: [0, 0, 0], 0.14: [0, 0, -1.5], 0.5: [0, 0, 0]}})),
        # the gas sac swells (the warning) ...
        'inflate': anim(1.6, kf(
            sac={'scale': {0: [1, 1, 1], 1.2: [1.5, 1.6, 1.5], 1.6: [1.62, 1.72, 1.62]}},
            body={'scale': {0: [1, 1, 1], 1.6: [1.12, 1.08, 1.12]}},
            jaw={'rotation': {0: [0, 0, 0], 1.6: [12, 0, 0]}}), hold=True),
        # ... then vents in one burst
        'burst': anim(0.8, kf(
            sac={'scale': {0: [1.62, 1.72, 1.62], 0.12: [0.82, 0.78, 0.82], 0.5: [1, 1, 1]}},
            body={'scale': {0: [1.12, 1.08, 1.12], 0.12: [0.94, 0.9, 0.94], 0.5: [1, 1, 1]},
                  'position': {0: [0, 0, 0], 0.12: [0, -1, 0], 0.5: [0, 0, 0]}},
            jaw={'rotation': {0: [12, 0, 0], 0.1: [40, 0, 0], 0.5: [0, 0, 0]}})),
    }
    return A


def anims_scrap_walker():
    A = {
        'idle': anim(3.0, kf(
            cabin={'rotation': [0, f"{S}(q.anim_time * 120) * 10", 0]},
            hips={'position': [0, f"{S}(q.anim_time * 240) * 0.2", 0]},
            gun={'rotation': [f"{S}(q.anim_time * 120) * 4", 0, 0]},
            claw={'rotation': [f"{S}(q.anim_time * 240) * 6", 0, 0]}), loop=True),
        'move': anim(1.0, kf(
            thigh_l={'rotation': [f"{S}(q.anim_time * 360) * 24", 0, 0]},
            thigh_r={'rotation': [f"{S}(q.anim_time * 360 + 180) * 24", 0, 0]},
            shin_l={'rotation': [f"math.max(0, {S}(q.anim_time * 360 + 90)) * 26", 0, 0]},
            shin_r={'rotation': [f"math.max(0, {S}(q.anim_time * 360 + 270)) * 26", 0, 0]},
            foot_l={'rotation': [f"{S}(q.anim_time * 360) * -10", 0, 0]},
            foot_r={'rotation': [f"{S}(q.anim_time * 360 + 180) * -10", 0, 0]},
            hips={'position': [0, f"math.abs({S}(q.anim_time * 360)) * 0.8", 0]},
            cabin={'rotation': [f"{S}(q.anim_time * 720) * 2", f"{S}(q.anim_time * 360) * 4", 0]},
            arm_l={'rotation': [f"{S}(q.anim_time * 360 + 180) * 10", 0, 0]}), loop=True),
        'attack': anim(0.6, kf(
            arm_l={'rotation': {0: [0, 0, 0], 0.18: [-70, 0, 20], 0.32: [-10, 0, -10], 0.6: [0, 0, 0]}},
            claw={'rotation': {0: [0, 0, 0], 0.18: [-30, 0, 0], 0.32: [10, 0, 0], 0.6: [0, 0, 0]}},
            cabin={'rotation': {0: [0, 0, 0], 0.18: [0, -18, 0], 0.32: [0, 14, 0], 0.6: [0, 0, 0]}})),
        # the searchlight locks on, the gun comes up, three rivets go out
        'volley': anim(1.6, kf(
            arm_r={'rotation': {0: [0, 0, 0], 0.5: [-14, 0, 0], 1.4: [-14, 0, 0], 1.6: [0, 0, 0]}},
            gun={'position': {0: [0, 0, 0], 0.8: [0, 0, 0], 0.84: [0, 0, 1.6], 0.95: [0, 0, 0], 1.0: [0, 0, 0],
                              1.04: [0, 0, 1.6], 1.15: [0, 0, 0], 1.2: [0, 0, 0], 1.24: [0, 0, 1.6], 1.35: [0, 0, 0]}},
            cabin={'rotation': {0: [0, 0, 0], 0.5: [-4, 0, 0], 1.4: [-4, 0, 0], 1.6: [0, 0, 0]}},
            hips={'position': {0: [0, 0, 0], 0.5: [0, -1, 0], 1.4: [0, -1, 0], 1.6: [0, 0, 0]}},
            shin_l={'rotation': {0: [0, 0, 0], 0.5: [10, 0, 0], 1.4: [10, 0, 0], 1.6: [0, 0, 0]}},
            shin_r={'rotation': {0: [0, 0, 0], 0.5: [10, 0, 0], 1.4: [10, 0, 0], 1.6: [0, 0, 0]}},
            thigh_l={'rotation': {0: [0, 0, 0], 0.5: [-8, 0, 0], 1.4: [-8, 0, 0], 1.6: [0, 0, 0]}},
            thigh_r={'rotation': {0: [0, 0, 0], 0.5: [-8, 0, 0], 1.4: [-8, 0, 0], 1.6: [0, 0, 0]}})),
    }
    return A


def anims_fission_mite():
    legs = {}
    for side, sg in (('l', 1), ('r', -1)):
        for i in range(3):
            ph = 0 if (i % 2 == 0) == (side == 'l') else 180
            legs[f'leg_{side}{i}'] = {'rotation': [0, f"{S}(q.anim_time * 1440 + {ph}) * 14",
                                                  f"math.max(0, {S}(q.anim_time * 1440 + {ph} + 90)) * {16 * sg}"]}
    A = {
        'idle': anim(1.0, kf(
            mand_l={'rotation': [0, f"{S}(q.anim_time * 720) * -8", 0]},
            mand_r={'rotation': [0, f"{S}(q.anim_time * 720) * 8", 0]},
            head={'rotation': [0, f"{S}(q.anim_time * 360) * 6", 0]}), loop=True),
        'move': anim(0.25, kf(
            body={'position': [0, f"math.abs({S}(q.anim_time * 1440)) * 0.25", 0]},
            mand_l={'rotation': [0, f"{S}(q.anim_time * 1440) * -8", 0]},
            mand_r={'rotation': [0, f"{S}(q.anim_time * 1440) * 8", 0]}, **legs), loop=True),
        'attack': anim(0.3, kf(
            head={'rotation': {0: [0, 0, 0], 0.1: [-16, 0, 0], 0.2: [10, 0, 0], 0.3: [0, 0, 0]}},
            mand_l={'rotation': {0: [0, 0, 0], 0.1: [0, 10, 0], 0.2: [0, -8, 0], 0.3: [0, 0, 0]}},
            mand_r={'rotation': {0: [0, 0, 0], 0.1: [0, -10, 0], 0.2: [0, 8, 0], 0.3: [0, 0, 0]}})),
    }
    return A


ANIMS = {'reef_clacker': anims_reef_clacker, 'lantern_eel': anims_lantern_eel, 'tide_sentinel': anims_tide_sentinel,
         'gale_ray': anims_gale_ray, 'glowmaw_stalker': anims_glowmaw_stalker, 'sludge_bloater': anims_sludge_bloater,
         'scrap_walker': anims_scrap_walker, 'fission_mite': anims_fission_mite}
# vorthanax:act value -> animation (0 = none); the action animation plays over idle / move
ACTS = {
    'reef_clacker': {1: 'attack', 2: 'guard'},
    'lantern_eel': {1: 'attack', 2: 'zap'},
    'tide_sentinel': {1: 'attack', 2: 'slam'},
    'gale_ray': {1: 'attack', 2: 'dive'},
    'glowmaw_stalker': {1: 'attack', 2: 'pounce'},
    'sludge_bloater': {1: 'attack', 2: 'inflate', 3: 'burst'},
    'scrap_walker': {1: 'attack', 2: 'volley'},
    'fission_mite': {1: 'attack'},
}
# swimmers and fliers loop 'move' all the time
ALWAYS_MOVING = {'lantern_eel', 'gale_ray'}
# the in-game scale of each model (render scale; the hit box is set in the behavior file)
SCALE = {'reef_clacker': 1.0, 'lantern_eel': 1.0, 'tide_sentinel': 1.0, 'gale_ray': 1.0,
         'glowmaw_stalker': 1.0, 'sludge_bloater': 1.0, 'scrap_walker': 1.0, 'fission_mite': 1.0}


def anims(name):
    A = ANIMS[name]()
    for k, a in A.items():
        a.pop('hold', None)
    return A


def held(name):
    """action animations that hold their last frame while the act lasts"""
    return {k for k, a in ANIMS[name]().items() if a.get('hold')}


# how each creature gets about (the clip check tests the walkers against the ground)
STATS_KIND = {'reef_clacker': 'walk', 'lantern_eel': 'swim', 'tide_sentinel': 'walk', 'gale_ray': 'fly',
              'glowmaw_stalker': 'walk', 'sludge_bloater': 'walk', 'scrap_walker': 'walk', 'fission_mite': 'walk'}


if __name__ == '__main__':
    for n in ORDER:
        M = build(n)
        print(n, len(list(M.cubes())), 'cubes', M.tex_w, 'x', M.tex_h, list(anims(n)))

