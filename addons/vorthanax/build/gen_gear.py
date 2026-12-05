"""HYDRA GEAR: the Hydra armor set v2 (2x netherite, fire resistance, night glow, wings that
spread for the script-driven creative-style flight) and six craftable hydra weapons with 3D held models
(weapon_models.py).

build(BP, RP) writes every gear file into the packs and returns the shared entries
(lang, sounds, item textures) for gen_pack to merge."""
import json, math, os, shutil
import numpy as np
from PIL import Image
import paths as P
import paint
from geo import Model, face_texel_points, FACES
import weapon_models

NS = 'vorthanax'
ICON_SRC = os.path.join(P.ROOT, 'assets_src', 'textures', 'items')
PTEX = f'textures/particle/{NS}_particles'


def W(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(obj, f, indent=2)


# ===================================================================== ARMOR GEOMETRY
# Player skeleton (Bedrock, px): front = -Z, entity's left = +X.
#   head/body pivot (0,24,0), arms (+-5,22,0), legs (+-1.9,12,0), waist (0,12,0)
# Wing layout (rest = spread flat to the sides, membrane hanging under the spar).
WING_Z = 6.0           # wing plane, 3 px behind the chestplate's back face (z = 3.0)
WING_ROOT = (1.5, 17.5)      # mid-back: clear of the head even when looking straight up
ARM_LEN, TIP_LEN = 10, 8
ARM_MEM = [1, 2, 4, 5, 6]        # membrane depth per 2px strip along the arm (shallow near the body)
TIP_MEM = [7, 6, 4, 2]
# Helmet: horn lean (deg, negative X tips the top backward), and the muzzle lift that keeps the
# snout out of the chest: maw.rot.x = -clamp(pitch - MAW_START, 0, MAW_RANGE) * MAW_K (pitch > 0 = looking down)
HORN_LEAN, HORN_TIP_LEAN, HORN_SPLAY = -34.0, -22.0, 8.0
HEAD_Y0 = 28.5          # the dragon head's cranium sits on a neck ring (y 23..HEAD_Y0)
MAW_START, MAW_RANGE, MAW_K = 12.0, 78.0, 0.85


def maw_pose(pitch):
    """pose of the muzzle bone for a head pitch (mirrors animation.vorthanax.gear_helmet_maw)"""
    return {'vtx_maw': {'rot': (-min(max(pitch - MAW_START, 0.0), MAW_RANGE) * MAW_K, 0, 0)}}


def _bx(b, x0, x1, y, z, size_yz, mat, **kw):
    """box spanning x0..x1 (either order)"""
    lo = min(x0, x1)
    return b.box((lo, y, z), (abs(x1 - x0), size_yz[0], size_yz[1]), mat, **kw)


def _humanoid(M, legs=True, arms=True):
    M.bone('root', None, (0, 0, 0))
    M.bone('waist', 'root', (0, 12, 0))
    M.bone('body', 'waist', (0, 24, 0))


def build_wings(M, parent='body'):
    for sx, sd in ((1, 'l'), (-1, 'r')):
        rx, ry = WING_ROOT
        rx *= sx
        w = M.bone(f'vtx_wing_{sd}', parent, (rx, ry, WING_Z))
        # leading spar (2 px tall), knuckle at the root
        _bx(w, rx, rx + sx * ARM_LEN, ry - 1, WING_Z - 0.5, (2, 1), 'spar', grad=('y', ry - 1, ry + 1))
        w.box((rx - 0.5, ry - 1, WING_Z - 1), (1, 2, 2), 'plate_dark')
        mem = M.bone(f'vtx_wing_{sd}_mem', f'vtx_wing_{sd}', (rx, ry - 1, WING_Z))
        for i, h in enumerate(ARM_MEM):
            x0 = rx + sx * 2 * i
            _bx(mem, x0, x0 + sx * 2, ry - 1 - h, WING_Z, (h, 0), 'membrane', tag=f'arm{i}')
        ex = rx + sx * ARM_LEN
        t = M.bone(f'vtx_wing_{sd}_tip', f'vtx_wing_{sd}', (ex, ry, WING_Z))
        _bx(t, ex, ex + sx * TIP_LEN, ry - 0.5, WING_Z - 0.5, (1, 1), 'spar', grad=('y', ry - 1, ry + 1))
        # elbow claw (points up) and a hook at the tip
        t.box((ex - 0.5, ry, WING_Z - 0.5), (1, 2, 1), 'horn', grad=('y', ry, ry + 2))
        t.box((ex + sx * TIP_LEN - (1 if sx > 0 else 0), ry - 2, WING_Z - 0.5), (1, 2, 1), 'claw',
              grad=('y', ry, ry - 2))
        tm = M.bone(f'vtx_wing_{sd}_tipmem', f'vtx_wing_{sd}_tip', (ex, ry - 0.5, WING_Z))
        for i, h in enumerate(TIP_MEM):
            x0 = ex + sx * 2 * i
            _bx(tm, x0, x0 + sx * 2, ry - 0.5 - h, WING_Z, (h, 0), 'membrane', tag=f'tip{i}')


def armor_models():
    out = {}
    # ---------------------------------------------------------------- helmet: the Hydra Dragon Head
    # An Ender-Dragon-style head worn over the player's: a cranium box, a long upper snout and jaw as
    # deep as the cranium (dragon-head proportions), nostril bumps, glowing eyes and two long purple
    # horns swept back. The snout + jaw sit on their own bone (vtx_maw) that tilts up as the wearer
    # looks down, so the muzzle never sinks into the chestplate (see gear_check.py).
    H = Model(f'geometry.{NS}.gear_helmet')
    _humanoid(H)
    hd = H.bone('head', 'body', (0, 24, 0))
    # the neck ring lifts the dragon head so its long muzzle clears the shoulder armor (and swinging
    # arms) when the wearer turns their head; the ring itself overlaps the shoulders like any helmet
    y0 = HEAD_Y0                                                                      # cranium bottom
    hd.box((-4.3, 23, -4.3), (8.6, y0 - 23, 8.6), 'plate_dark')                       # neck (narrower than the head)
    hd.box((-5, y0, -5), (10, 8, 10), 'plate')                                        # cranium
    hd.box((-4, y0 + 5.5, -5.05), (3, 1, 0), 'eye', uvkey='h_eyeR')                   # ender eyes
    hd.box((1, y0 + 5.5, -5.05), (3, 1, 0), 'eye', uvkey='h_eyeL')
    hd.box((-4, y0 + 6.5, -5.6), (3, 1, 1), 'plate_dark')                            # brow ridges
    hd.box((1, y0 + 6.5, -5.6), (3, 1, 1), 'plate_dark')
    hd.box((-5.05, y0 + 1.5, -4), (0, 1, 7), 'trim')                                  # jaw-line veins (glow at night)
    hd.box((5.05, y0 + 1.5, -4), (0, 1, 7), 'trim')
    for yy in (24.6, 26.6):                                                           # glowing neck rings
        hd.box((-4.4, yy, -4.4), (8.8, 0.6, 8.8), 'trim')
    mw = H.bone('vtx_maw', 'head', (0, y0 + 3, -5))
    mw.box((-4, y0 + 2.1, -14), (8, 3, 9.5), 'plate')                                 # upper snout
    mw.box((-4, y0 + 0.1, -14), (8, 2, 9.5), 'plate_dark')                            # lower jaw
    mw.box((-3.6, y0 + 1.9, -14.4), (7.2, 0.4, 0.4), 'trim')                          # glowing lip seam
    for sx in (1, -1):
        mw.box((sx * 2.5 - 0.5, y0 + 5.1, -13.5), (1, 1, 2), 'plate_dark')             # nostrils
        nm = 'L' if sx > 0 else 'R'
        top = y0 + 8
        hb = H.bone('vtx_horn' + nm, 'head', (sx * 3, top, 1), (HORN_LEAN, 0, sx * HORN_SPLAY))
        hb.box((sx * 3 - 1, top - 0.5, 0), (2, 6.5, 2), 'horn_purple', grad=('y', top - 0.5, top + 11))
        ht = H.bone('vtx_hornt' + nm, 'vtx_horn' + nm, (sx * 3, top + 6, 1), (HORN_TIP_LEAN, 0, 0))
        ht.box((sx * 3 - 1, top + 6, 0), (2, 3, 2), 'horn_purple', grad=('y', top - 0.5, top + 11))
        ht.box((sx * 3 - 0.5, top + 9, 0.5), (1, 2, 1), 'horn_purple', grad=('y', top - 0.5, top + 11))
    out['helmet'] = H
    # ---------------------------------------------------------------- chestplate: the Hydra Wingplate
    C = Model(f'geometry.{NS}.gear_chestplate')
    _humanoid(C)
    b = C.bones['body']
    b.box((-4, 12, -2), (8, 12, 4), 'plate', inflate=1.01)
    b.box((-3, 13, -3.3), (6, 9, 1), 'plate_dark', inflate=0.1)                      # breastplate
    b.box((-1.5, 18, -3.65), (3, 3, 1), 'gem')                                        # the ender core
    b.box((-3.5, 15.5, -3.5), (7, 1, 1), 'trim', inflate=0.02)                        # rib veins
    b.box((-3.5, 21.5, -3.5), (7, 1, 1), 'trim', inflate=0.02)
    b.box((-3.5, 14.5, 1.5), (7, 5, 3), 'plate_dark')                                 # wing mount (z 1.5..4.5)
    b.box((-0.5, 13, 2.9), (1, 5, 1), 'trim', inflate=0.05)                           # spine vein
    for i, y in enumerate((16.5, 14)):                                                # lower dorsal spines
        b.box((-0.5, y, 3), (1, 2, 1), 'horn', rot=(-30, 0, 0), pivot=(0, y, 3), grad=('z', 3, 5))
    for nm, sx in (('rightArm', -1), ('leftArm', 1)):
        a = C.bone(nm, 'body', (sx * 5, 22, 0))
        a.box((sx * 6 - 2, 12, -2), (4, 12, 4), 'plate', inflate=1.0)
        a.box((sx * 6 - 2.5, 21, -3), (5, 3, 6), 'plate_dark', inflate=0.6)          # pauldron
        a.box((sx * 6 - 2.5, 20.4, -3), (5, 1, 6), 'trim', inflate=0.62)             # pauldron vein
        a.box((sx * 6 - 2, 13, -2), (4, 1, 4), 'red', inflate=1.15)                   # cuff
        for zz in (-1.5, 1.5):   # shoulder spikes splay outward, low, so the helmet's muzzle passes over them
            a.box((sx * 7.5 - 0.5, 23.2, zz - 0.5), (1, 3, 1), 'horn', rot=(0, 0, -72 * sx), pivot=(sx * 7.5, 23.2, zz),
                  grad=('y', 23.2, 26.2))
    build_wings(C)
    out['chestplate'] = C
    # ---------------------------------------------------------------- leggings: the Hydra Tassets
    L = Model(f'geometry.{NS}.gear_leggings')
    _humanoid(L)
    b = L.bones['body']
    b.box((-4, 12, -2), (8, 3, 4), 'plate', inflate=0.55)
    b.box((-4, 12, -2), (8, 1, 4), 'red', inflate=0.65)
    b.box((-1, 12.5, -2.9), (2, 2, 1), 'gem')
    for nm, sx in (('rightLeg', -1), ('leftLeg', 1)):
        lg = L.bone(nm, 'root', (sx * 1.9, 12, 0))
        lg.box((sx * 1.9 - 2, 0, -2), (4, 12, 4), 'plate', inflate=0.5)
        lg.box((sx * 1.9 - 1.5, 5, -2.8), (3, 3, 1), 'plate_dark', inflate=0.1)       # knee guard
        lg.box((sx * 1.9 - 1.5, 9, -2.65), (3, 1, 0), 'trim')                         # thigh vein
        lg.box((sx * 1.9 - 0.5, 6, -3.6), (1, 2, 1), 'horn', rot=(30, 0, 0), pivot=(sx * 1.9, 6, -3.2), grad=('y', 6, 8))
    out['leggings'] = L
    # ---------------------------------------------------------------- boots: the Hydra Talons
    B = Model(f'geometry.{NS}.gear_boots')
    _humanoid(B)
    for nm, sx in (('rightLeg', -1), ('leftLeg', 1)):
        lg = B.bone(nm, 'root', (sx * 1.9, 12, 0))
        lg.box((sx * 1.9 - 2, 0, -2), (4, 5, 4), 'plate', inflate=1.0)
        lg.box((sx * 1.9 - 2, 4, -2), (4, 1, 4), 'red', inflate=1.1)
        lg.box((sx * 1.9 - 1.5, 2, -3.2), (3, 1, 0), 'trim')
        for dx in (-1.3, 0, 1.3):
            lg.box((sx * 1.9 + dx - 0.5, -1, -4.4), (1, 1, 2), 'claw', grad=('z', -2.5, -4.5))
        lg.box((sx * 1.9 - 0.5, 2, 2.6), (1, 2, 1), 'horn', rot=(-40, 0, 0), pivot=(sx * 1.9, 2, 3), grad=('y', 2, 4))
    out['boots'] = B
    return out


# ===================================================================== ARMOR TEXTURE (day + night glow)
PAL = paint.PAL
VEIN = paint.hexs('#3b0f63', '#5b1d8a', '#7d2fb8', '#a24bdf', '#c779f5', '#e7b8ff')
MEM = paint.hexs('#2e0408', '#45060d', '#5c0a14', '#740f1b', '#8d1622', '#a51f2b', '#c22c36')
HOTVEIN = paint.hexs('#ff5a2a', '#ff8a3c', '#ffc070')
VIOLET = paint.hexs('#24093b', '#350f57', '#4a1678', '#621f99', '#7c2bbb', '#9a3ed8', '#b65bef', '#d084ff', '#e8b6ff')


def paint_gear_face(mat, P3, n, fw, fh, cube, seed):
    """returns rgb, day alpha, night alpha (alpha < 255 = emissive in the night texture)"""
    a = np.full((fh, fw), 255.0)
    night = np.full((fh, fw), 255.0)
    up = n[1] > 0.6
    jj, ii = np.mgrid[0:fh, 0:fw]
    if mat == 'plate':
        rgb = paint.shingles(fw, fh, seed, PAL['scale'], base=3 if not up else 2, cw=3, ch=2)
        # faint ender sheen: a violet highlight on the crown of a few shingles
        sheen = (paint.rnd2(ii + seed, jj * 3, seed + 9) > 0.93)
        rgb[sheen] = VEIN[1]
        night[sheen] = 170
        return rgb, a, night
    if mat == 'plate_dark':
        return paint.plates(fw, fh, seed, PAL['plate'], pw=4, ph=3, base=2), a, night
    if mat == 'trim':
        g = 2 + ((ii + jj) % 3 == 0) + (jj == 0)
        rgb = paint.shade(VEIN, g + np.round(paint.rnd2(ii, jj, seed) - 0.5))
        night[:] = 70
        return rgb, a, night
    if mat == 'gem':
        rgb = np.broadcast_to(paint.C(200, 110, 255), (fh, fw, 3)).copy()
        rgb[(jj == 0) | (ii == 0)] = paint.C(250, 214, 255)
        if fw > 2 and fh > 2:
            rgb[fh // 2, fw // 2] = paint.C(255, 255, 255)
        night[:] = 0
        a[:] = 255
        return rgb, a, night
    if mat == 'eye':   # Ender-Dragon eye: magenta with a pale pink glint toward the snout
        rgb = np.broadcast_to(paint.C(204, 0, 250), (fh, fw, 3)).copy()
        rgb[:, ::2] = paint.C(170, 0, 214)
        inner = 0 if cube.uvkey == 'h_eyeL' else fw - 1   # the glint sits on the inner (snout) side
        rgb[:, inner] = paint.C(255, 168, 255)
        night[:] = 0
        return rgb, a, night
    if mat == 'teeth':
        rgb = paint.shade(PAL['teeth'], 4 - jj * 1.2 / max(fh - 1, 1) - (ii % 2))
        return rgb, a, night
    if mat == 'horn_purple':
        gi = paint.grad_index(cube, P3, len(VIOLET))
        gi = gi + np.round(paint.rnd2(ii, jj, seed + 2) - 0.5) * 0.5 - (ii == 0) * 0.6
        rgb = paint.shade(VIOLET, gi)
        tip = gi > len(VIOLET) - 2.2
        night[tip] = 80
        night[gi > len(VIOLET) - 3.2] = np.minimum(night[gi > len(VIOLET) - 3.2], 170)
        return rgb, a, night
    if mat in ('horn', 'claw'):
        pal = PAL['horn'] if mat == 'horn' else PAL['claw']
        gi = paint.grad_index(cube, P3, len(pal))
        gi = gi + np.round(paint.rnd2(ii, jj, seed + 2) - 0.5) * 0.6
        rgb = paint.shade(pal, gi)
        if mat == 'horn':
            tip = gi > len(pal) - 1.8
            rgb[tip] = VEIN[4]
            night[tip] = 90
        return rgb, a, night
    if mat == 'spar':
        rgb = paint.shade(PAL['scale'], 3 + (jj == 0) * 2 - (jj == fh - 1) + np.round(paint.rnd2(ii, jj, seed) - 0.5))
        knuckle = (ii % 4 == 0)
        rgb[knuckle] = PAL['horn'][4]
        return rgb, a, night
    if mat == 'red':
        return paint.shingles(fw, fh, seed, MEM, base=3, cw=3, ch=2), a, night
    if mat == 'membrane':
        # pixel veins radiating from the spar (top) + a glowing trailing edge at night
        tag = cube.tag or 'arm0'
        k = int(tag[-1])
        lean = (1 if tag.startswith('tip') else 0.5) * (1 if cube.origin[0] >= 0 else -1)
        depth = jj / max(fh - 1, 1)
        idx = 4 - depth * 2.4 + np.round(paint.rnd2(ii + 7 * k, jj, seed) - 0.5) * 0.7
        rgb = paint.shade(MEM, idx)
        vein = ((ii + np.round(jj * lean * 0.5)).astype(int) % 2 == 0) & (jj % 3 == 1)
        vein |= (ii == 0) & (k % 2 == 0)
        rgb[vein] = MEM[1]
        edge = jj == fh - 1
        rgb[edge] = paint.shade(MEM, np.full(edge.shape, 6.0))[edge]
        hot = vein & (paint.rnd2(ii, jj + 3 * k, seed + 1) > 0.45)
        night[hot] = 120
        night[edge] = 60
        rgb[hot] = np.minimum(255, rgb[hot] * 0.6 + HOTVEIN[0] * 0.4)
        return rgb, a, night
    raise ValueError(mat)


def armor_textures(models):
    """pack all four armor models into one atlas; returns (day, night) RGBA images"""
    big = Model('tmp')
    seen = []
    for k, m in models.items():
        for nme in m.order:
            bb = m.bones[nme]
            nb = big.bone(f'{k}.{nme}', None, bb.pivot, bb.rot)
            for c in bb.cubes:
                c2 = nb.box(c.origin, c.size, c.mat, rot=c.rot, pivot=c.pivot, inflate=c.inflate,
                            uvkey=(k + str(c.uvkey)) if c.uvkey else None, grad=c.grad, tag=c.tag)
                seen.append((c, c2))
    big.pack(width=128, pad=1)
    for c, c2 in seen:
        c.uv = c2.uv
    for m in models.values():
        m.tex_w, m.tex_h = big.tex_w, big.tex_h
    Wd, Hd = big.tex_w, big.tex_h
    day = np.zeros((Hd, Wd, 4))
    nig = np.zeros((Hd, Wd, 4))
    done = set()
    for c in big.cubes():
        key = c.uvkey if c.uvkey is not None else id(c)
        if key in done:
            continue
        done.add(key)
        seed = (hash((round(c.origin[0], 1), round(c.origin[1], 1), round(c.origin[2], 1), c.mat)) & 0xFFFF)
        for fname in FACES:
            r = face_texel_points(c, fname)
            if r is None:
                continue
            (fx, fy, fw, fh), P3, n3, s, t = r
            rgb, a, night = paint_gear_face(c.mat, P3, n3, fw, fh, c, seed + hash(fname) % 97)
            fx, fy = int(fx), int(fy)
            day[fy:fy + fh, fx:fx + fw, :3] = np.clip(rgb, 0, 255)
            day[fy:fy + fh, fx:fx + fw, 3] = 255
            nig[fy:fy + fh, fx:fx + fw, :3] = np.clip(rgb, 0, 255)
            nig[fy:fy + fh, fx:fx + fw, 3] = np.clip(night, 0, 255)
    return (Image.fromarray(day.round().astype(np.uint8), 'RGBA'),
            Image.fromarray(nig.round().astype(np.uint8), 'RGBA'))


# ===================================================================== WING / FLIGHT ANIMATIONS
# Folded: spars hang down the back inside the spine corridor (|x| < 3, z >= 5) with the membranes
# collapsed onto the spars; the tip folds back up. In flight four looping poses are blended by the
# chestplate's animation controller from the wearer's speed (weights set in the attachable's
# pre_animation, see FLY_WEIGHTS): a steady hover beat, a quick deep beat while rising, wings swept back
# while flying fast, and wings held up in a shallow V while sinking.
FOLD = {'arm_rz': 97.0, 'arm_ry': -6.0, 'tip_rz': -179.0, 'mem': 0.16, 'size': 0.55}
# per pose (left wing; the right mirrors y/z rotation): arm sweep ry (more negative = swept back), arm raise
# rz0 (negative = up), flap amplitude / frequency (deg of q.life_time per second), the sweep that rides on
# the beat (back on the upstroke, forward on the downstroke), and the wing tip's own sweep / raise / flap
# amplitude and lag behind the arm (degrees of phase)
FLY_POSES = {
    'hover': dict(ry=-32.0, rz0=-8.0, amp=20.0, freq=640.0, sw=8.0, tip_ry=18.0, tip_rz0=6.0, tip_amp=14.0, lag=50.0),
    'rise': dict(ry=-30.0, rz0=-12.0, amp=26.0, freq=1080.0, sw=10.0, tip_ry=14.0, tip_rz0=8.0, tip_amp=20.0, lag=60.0),
    'dash': dict(ry=-68.0, rz0=4.0, amp=4.0, freq=1400.0, sw=0.0, tip_ry=34.0, tip_rz0=8.0, tip_amp=3.0, lag=30.0),
    'sink': dict(ry=-36.0, rz0=-22.0, amp=5.0, freq=900.0, sw=2.0, tip_ry=20.0, tip_rz0=-6.0, tip_amp=4.0, lag=30.0),
}
# blend weights (Molang, set every frame): rising above 2 m/s, sinking below -3 m/s, faster than 12 m/s
FLY_WEIGHTS = [
    "v.vtx_wr = math.clamp((q.vertical_speed - 2.0) / 5.0, 0.0, 1.0);",
    "v.vtx_ws = math.clamp((-q.vertical_speed - 3.0) / 5.0, 0.0, 1.0);",
    "v.vtx_wd = math.clamp((q.ground_speed - 12.0) / 6.0, 0.0, 1.0) * (1.0 - v.vtx_wr) * (1.0 - v.vtx_ws);",
    "v.vtx_wh = math.max(0.0, 1.0 - v.vtx_wr - v.vtx_ws - v.vtx_wd);",
]
FLY_WEIGHT_VARS = {'hover': 'v.vtx_wh', 'rise': 'v.vtx_wr', 'dash': 'v.vtx_wd', 'sink': 'v.vtx_ws'}


def fly_weights(vs, gs):
    """the FLY_WEIGHTS for a vertical / ground speed in m/s (previews, checks)"""
    cl = lambda v: min(max(v, 0.0), 1.0)
    wr, ws = cl((vs - 2.0) / 5.0), cl((-vs - 3.0) / 5.0)
    wd = cl((gs - 12.0) / 6.0) * (1 - wr) * (1 - ws)
    return {'hover': max(0.0, 1 - wr - ws - wd), 'rise': wr, 'dash': wd, 'sink': ws}


def _fly_angles(k, t):
    """(arm ry, arm rz, tip ry, tip rz) of the left wing for pose k at time t (seconds)"""
    q = FLY_POSES[k]
    a = math.radians(t * q['freq'])
    return (q['ry'] + math.sin(a) * q['sw'], q['rz0'] + math.sin(a) * q['amp'],
            q['tip_ry'], q['tip_rz0'] + math.sin(a - math.radians(q['lag'])) * q['tip_amp'])


def wing_pose(state, t=0.0, side='l', weights=None):
    """bone pose dict for previews / clip checks (mirrors the JSON animations). state: 'folded', one of
    FLY_POSES, or 'fly' with a weights dict (see fly_weights); 'spread' is the hover beat."""
    s = 1 if side == 'l' else -1
    if state == 'folded':
        return {f'vtx_wing_{side}': {'rot': (0, FOLD['arm_ry'] * s, FOLD['arm_rz'] * s), 'scale': FOLD['size']},
                f'vtx_wing_{side}_tip': {'rot': (0, 0, FOLD['tip_rz'] * s)},
                f'vtx_wing_{side}_mem': {'scale': (1, FOLD['mem'], 1)},
                f'vtx_wing_{side}_tipmem': {'scale': (1, FOLD['mem'], 1)}}
    if state == 'spread':
        state = 'hover'
    w = weights if state == 'fly' else {state: 1.0}
    ang = np.zeros(4)
    for k, wk in w.items():
        if wk:
            ang += wk * np.array(_fly_angles(k, t))
    ary, arz, tr_y, tr_z = ang
    return {f'vtx_wing_{side}': {'rot': (0, ary * s, arz * s)},
            f'vtx_wing_{side}_tip': {'rot': (0, tr_y * s, tr_z * s)}}


def gear_animations():
    A = {}
    bones_f = {}
    for side, s in (('l', 1), ('r', -1)):
        bones_f[f'vtx_wing_{side}'] = {"rotation": [0, FOLD['arm_ry'] * s, FOLD['arm_rz'] * s], "scale": FOLD['size']}
        bones_f[f'vtx_wing_{side}_tip'] = {"rotation": [0, 0, FOLD['tip_rz'] * s]}
        bones_f[f'vtx_wing_{side}_mem'] = {"scale": [1, FOLD['mem'], 1]}
        bones_f[f'vtx_wing_{side}_tipmem'] = {"scale": [1, FOLD['mem'], 1]}
    A[f'animation.{NS}.gear_wings_folded'] = {"loop": True, "bones": bones_f}
    for k, q in FLY_POSES.items():
        bones = {}
        ph = f"q.life_time * {q['freq']}"
        for side, s in (('l', 1), ('r', -1)):
            sg = '' if s > 0 else '-'
            bones[f'vtx_wing_{side}'] = {"rotation": [
                0, f"{sg}({q['ry']} + math.sin({ph}) * {q['sw']})",f"{sg}({q['rz0']} + math.sin({ph}) * {q['amp']})"]}
            bones[f'vtx_wing_{side}_tip'] = {"rotation": [
                0, q['tip_ry'] * s, f"{sg}({q['tip_rz0']} + math.sin({ph} - {q['lag']}) * {q['tip_amp']})"]}
        A[f'animation.{NS}.gear_wings_{k}'] = {"loop": True, "bones": bones}
    # the wearer's flight pose (played by script with player.playAnimation): upright like creative flight,
    # legs trailing a little, a lean into the wind that grows with speed (third person only; the lean pivots
    # at the waist, 12 px up, so the feet swing back instead of the head pitching forward), and most of the
    # walking arm swing taken out (swung back, an arm would meet the wings' downstroke)
    tp = "(v.is_first_person ? 0.0 : 1.0)"
    lean = "math.clamp(q.ground_speed * 1.4, 0.0, 24.0)"
    A[f'animation.{NS}.gear_fly'] = {
        "loop": True,
        "bones": {
            "root": {"rotation": [f"{tp} * {lean}", 0, 0],
                     "position": [0, f"{tp} * 12.0 * (1.0 - math.cos({lean}))", f"{tp} * 12.0 * math.sin({lean})"]},
            "leftArm": {"rotation": [f"{tp} * variable.tcos0 * -0.8", 0, 0]},
            "rightArm": {"rotation": [f"{tp} * variable.tcos0 * 0.8", 0, 0]},
            "leftLeg": {"rotation": [f"{tp} * (8.0 + math.sin(q.life_time * 300.0) * 4.0)", 0, f"{tp} * -4.0"]},
            "rightLeg": {"rotation": [f"{tp} * (12.0 - math.sin(q.life_time * 300.0) * 4.0)", 0, f"{tp} * 4.0"]},
        }}
    A[f'animation.{NS}.gear_helmet_maw'] = {"loop": True, "bones": {"vtx_maw": {"rotation": [
        f"-math.clamp(q.target_x_rotation - {MAW_START}, 0.0, {MAW_RANGE}) * {MAW_K}", 0, 0]}}}
    A[f"animation.{NS}.gear_fly_end"] = {"loop": False, "animation_length": 0.05, "bones": {"root": {"rotation": [0, 0, 0]}}}
    return {"format_version": "1.8.0", "animations": A}


# airborne (not swimming or riding) and one of: the take-off beat (gear.js pushes the flier up at
# 13.6 m/s, faster than any plain jump), a long fall, or flying fast. The wings then stay open until
# the wearer touches the ground, water or a mount.
WING_AIR_Q = "!q.is_on_ground && !q.is_in_water && !q.is_riding"
WING_OPEN_Q = f"{WING_AIR_Q} && (q.vertical_speed > 10.5 || q.vertical_speed < -18.0 || q.ground_speed > 12.0)"


def gear_controllers():
    return {"format_version": "1.10.0", "animation_controllers": {
        f"controller.animation.{NS}.gear_wings": {
            "initial_state": "folded",
            "states": {
                "folded": {"animations": ["folded"], "transitions": [{"fly": WING_OPEN_Q}],
                           "blend_transition": 0.3},
                "fly": {"animations": [{k: FLY_WEIGHT_VARS[k]} for k in FLY_POSES],
                        "transitions": [{"folded": f"!({WING_AIR_Q})"}],
                        "blend_transition": 0.3},
            }}}}


def gear_render_controllers():
    return {"format_version": "1.8.0", "render_controllers": {
        f"controller.render.{NS}.gear_armor": {
            "geometry": "Geometry.default",
            "materials": [{"*": "v.vtx_night ? Material.glow : (variable.is_enchanted ? Material.enchanted : Material.default)"}],
            "textures": ["v.vtx_night ? Texture.glow : Texture.default", "Texture.enchanted"],
        }}}


NIGHT_Q = "v.vtx_night = math.abs(q.time_of_day - 0.5) > 0.27;"


def attachables():
    out = {}
    pieces = {"hydra_helmet": ("helmet", "variable.helmet_layer_visible = 0.0;"),
              "hydra_chestplate": ("chestplate", "variable.chest_layer_visible = 0.0;"),
              "hydra_leggings": ("leggings", "variable.leg_layer_visible = 0.0;"),
              "hydra_boots": ("boots", "variable.boot_layer_visible = 0.0;")}
    for item, (geo, setup) in pieces.items():
        d = {"identifier": f"{NS}:{item}",
             "materials": {"default": "armor", "enchanted": "armor_enchanted", "glow": "entity_emissive_alpha"},
             "textures": {"default": f"textures/models/armor/{NS}_gear_hydra",
                          "glow": f"textures/models/armor/{NS}_gear_hydra_glow",
                          "enchanted": "textures/misc/enchanted_actor_glint"},
             "geometry": {"default": f"geometry.{NS}.gear_{geo}"},
             "scripts": {"parent_setup": setup, "pre_animation": [NIGHT_Q]},
             "render_controllers": [f"controller.render.{NS}.gear_armor"]}
        if geo == 'helmet':
            d["animations"] = {"maw": f"animation.{NS}.gear_helmet_maw"}
            d["scripts"]["animate"] = ["maw"]
        if geo == 'chestplate':
            d["animations"] = {"wings": f"controller.animation.{NS}.gear_wings",
                               "folded": f"animation.{NS}.gear_wings_folded"}
            d["animations"].update({k: f"animation.{NS}.gear_wings_{k}" for k in FLY_POSES})
            d["scripts"]["pre_animation"] = [NIGHT_Q] + FLY_WEIGHTS
            d["scripts"]["animate"] = ["wings"]
        out[item] = {"format_version": "1.10.0", "minecraft:attachable": {"description": d}}
    return out


# ===================================================================== ITEMS
ARMOR = [  # name, slot, protection (2x netherite), durability (2x netherite), enchant slot, creative group
    ("hydra_helmet", "slot.armor.head", 6, 814, "armor_head", "minecraft:itemGroup.name.helmet"),
    ("hydra_chestplate", "slot.armor.chest", 16, 1184, "armor_torso", "minecraft:itemGroup.name.chestplate"),
    ("hydra_leggings", "slot.armor.legs", 12, 1110, "armor_legs", "minecraft:itemGroup.name.leggings"),
    ("hydra_boots", "slot.armor.feet", 6, 962, "armor_feet", "minecraft:itemGroup.name.boots"),
]
WEAPONS = {  # name: (damage, durability, enchant slot, cooldown s, touch button, tags, group, repair item)
    "fang_greatsword": (13, 2600, "sword", 4.0, "Tri-Fang Rend", ["minecraft:is_sword"], "minecraft:itemGroup.name.sword",
                        f"{NS}:hydra_scale"),
    "abyssal_maul": (15, 2600, "sword", 6.0, "Rift Quake", [], "minecraft:itemGroup.name.sword", f"{NS}:hydra_scale"),
    "trimaw_staff": (7, 1800, "sword", 2.5, "Tri-Maw Lightning", [], "minecraft:itemGroup.name.sword", f"{NS}:rift_shard"),
    "riftspear": (12, 2200, "sword", 3.0, "Rift Step", [], "minecraft:itemGroup.name.sword", f"{NS}:rift_shard"),
    "voidreaver_scythe": (11, 2400, "sword", 5.0, "Reaper's Whirl", ["minecraft:is_sword"], "minecraft:itemGroup.name.sword",
                          f"{NS}:ember_scale"),
    "molten_greataxe": (16, 3600, "axe", 6.0, "Eruption Cleave", ["minecraft:is_axe"], "minecraft:itemGroup.name.axe",
                        f"{NS}:ember_crystal"),
}

LANG = {
    "hydra_helmet": "§5Hydra Dragon Head",
    "hydra_chestplate": "§5Hydra Wingplate",
    "hydra_leggings": "§5Hydra Tassets",
    "hydra_boots": "§5Hydra Talons",
    "fang_greatsword": "§5Hydra Fang Greatsword",
    "abyssal_maul": "§5Abyssal Maul",
    "trimaw_staff": "§dTri-Maw Staff",
    "riftspear": "§dRiftspear",
    "voidreaver_scythe": "§5Voidreaver Scythe",
    "molten_greataxe": "§6Molten Greataxe",
}


def items():
    out = {}

    def item(name, comps, cat="equipment", group=None):
        desc = {"identifier": f"{NS}:{name}", "menu_category": {"category": cat}}
        if group:
            desc["menu_category"]["group"] = group
        base = {"minecraft:icon": {"textures": {"default": f"{NS}_{name}"}},
                "minecraft:display_name": {"value": f"item.{NS}:{name}.name"},
                "minecraft:max_stack_size": 1}
        base.update(comps)
        out[name] = {"format_version": "1.21.100", "minecraft:item": {"description": desc, "components": base}}

    for name, slot, prot, dur, ench, grp in ARMOR:
        item(name, {
            "minecraft:wearable": {"slot": slot, "protection": prot},
            "minecraft:durability": {"max_durability": dur},
            "minecraft:enchantable": {"slot": ench, "value": 18},
            "minecraft:repairable": {"repair_items": [
                {"items": [f"{NS}:hydra_scale"], "repair_amount": "query.max_durability * 0.25"}]},
            "minecraft:fire_resistant": {"value": True},
            "minecraft:rarity": "epic",
            "minecraft:tags": {"tags": ["minecraft:is_armor"]},
        }, group=grp)
    for name, (dmg, dur, ench, cd, button, tags, grp, repair) in WEAPONS.items():
        comps = {
            "minecraft:hand_equipped": True,
            "minecraft:damage": {"value": dmg},
            "minecraft:durability": {"max_durability": dur, "damage_chance": {"min": 60, "max": 100}},
            "minecraft:enchantable": {"slot": ench, "value": 15},
            "minecraft:repairable": {"repair_items": [
                {"items": [repair], "repair_amount": "query.max_durability * 0.25"}]},
            "minecraft:cooldown": {"category": f"{NS}_{name}", "duration": cd},
            "minecraft:can_destroy_in_creative": False,
            "minecraft:interact_button": button,
            "minecraft:fire_resistant": {"value": True},
            "minecraft:rarity": "epic",
        }
        if tags:
            comps["minecraft:tags"] = {"tags": tags}
        item(name, comps, group=grp)
    return out


def recipes():
    R = {}
    S, N, H, RS = f'{NS}:hydra_scale', 'minecraft:netherite_ingot', f'{NS}:void_heart', f'{NS}:rift_shard'
    ES, EC, TC = f'{NS}:ember_scale', f'{NS}:ember_crystal', f'{NS}:titan_core'
    B, ST = 'minecraft:blaze_rod', 'minecraft:stick'

    def shaped(name, pat, key):
        R[name] = {"format_version": "1.20.10", "minecraft:recipe_shaped": {
            "description": {"identifier": f"{NS}:gear_{name}"}, "tags": ["crafting_table"], "pattern": pat,
            "key": {k: {"item": v} for k, v in key.items()},
            "unlock": [{"item": key[sorted(key)[0]] if 'S' not in key else key['S']}],
            "result": {"item": f"{NS}:{name}"}}}
    shaped("hydra_helmet", ["SNS", "S S"], {'S': S, 'N': N})
    shaped("hydra_chestplate", ["SHS", "SNS", "SSS"], {'S': S, 'N': N, 'H': H})
    shaped("hydra_leggings", ["SNS", "S S", "S S"], {'S': S, 'N': N})
    shaped("hydra_boots", ["S S", "SNS"], {'S': S, 'N': N})
    shaped("fang_greatsword", [" SS", "RNS", "BR "], {'S': S, 'R': RS, 'N': N, 'B': B})
    shaped("abyssal_maul", ["SHS", "SNS", " B "], {'S': S, 'H': H, 'N': N, 'B': B})
    shaped("trimaw_staff", ["RHR", "SBS", " B "], {'R': RS, 'H': H, 'S': S, 'B': B})
    shaped("riftspear", ["  R", "SNS", "B  "], {'R': RS, 'S': S, 'N': N, 'B': B})
    shaped("voidreaver_scythe", ["EES", " HB", " B "], {'E': ES, 'S': S, 'H': H, 'B': B})
    shaped("molten_greataxe", ["CTC", "CN ", " B "], {'C': EC, 'T': TC, 'N': N, 'B': B})
    return R


# ===================================================================== PARTICLES
AGE = "v.particle_age / v.particle_lifetime"


def _uv(cell, frames=None, fps=10):
    pos = {'glow': (0, 0), 'ring': (32, 0), 'star': (64, 0), 'smoke': (96, 0), 'flame': (0, 32), 'bar': (0, 64),
           'pixel': (32, 64)}[cell]
    if frames:
        return {"texture_width": 128, "texture_height": 128,
                "flipbook": {"base_UV": list(pos), "size_UV": [32, 32], "step_UV": [32, 0], "frames_per_second": fps,
                             "max_frame": frames, "stretch_to_lifetime": True}}
    return {"texture_width": 128, "texture_height": 128, "uv": list(pos), "uv_size": [32, 32]}


def _grad(*stops):
    return {"color": {"gradient": {f"{t:.2f}": c for t, c in stops}, "interpolant": AGE}}


def particles():
    P = {}
    VIOLET = _grad((0, "#FFFFFFFF"), (0.25, "#FFE6B8FF"), (0.6, "#E0A050F0"), (1, "#00500A90"))
    EMBER = _grad((0, "#FFFFFFF0"), (0.25, "#FFFFD070"), (0.6, "#F0FF7A2A"), (1, "#00801000"))

    def segment(life, grad):
        # one stretched streak between two points: v.dir (unit), v.len, v.width set from script
        return {
            "minecraft:emitter_rate_instant": {"num_particles": 1},
            "minecraft:emitter_lifetime_once": {"active_time": 0.05},
            "minecraft:emitter_shape_point": {},
            "minecraft:particle_lifetime_expression": {"max_lifetime": life},
            "minecraft:particle_appearance_billboard": {
                "size": ["v.len * 0.5 + v.width * 0.25", f"v.width * 0.5 * (1.0 - 0.6 * {AGE})"],
                "facing_camera_mode": "lookat_direction",
                "direction": {"mode": "custom", "custom_direction": ["v.dir.x", "v.dir.y", "v.dir.z"]},
                "uv": _uv('glow')},
            "minecraft:particle_appearance_tinting": grad,
        }

    def burst(n, life, speed, s0, s1, grad, cell='star', frames=None, radius=0.3, accel=(0, 0, 0), drag=1.5,
              direction='outwards', spin=True):
        c = {
            "minecraft:emitter_rate_instant": {"num_particles": n},
            "minecraft:emitter_lifetime_once": {"active_time": 0.05},
            "minecraft:emitter_shape_sphere": {"radius": radius, "direction": direction},
            "minecraft:particle_lifetime_expression": {"max_lifetime": life},
            "minecraft:particle_initial_speed": speed,
            "minecraft:particle_motion_dynamic": {"linear_acceleration": list(accel), "linear_drag_coefficient": drag},
            "minecraft:particle_appearance_billboard": {
                "size": [f"{s0} + ({s1} - {s0}) * {AGE}", f"{s0} + ({s1} - {s0}) * {AGE}"],
                "facing_camera_mode": "rotate_xyz", "uv": _uv(cell, frames)},
            "minecraft:particle_appearance_tinting": grad,
        }
        if spin:
            c["minecraft:particle_initial_spin"] = {"rotation": "math.random(0, 360)", "rotation_rate": "math.random(-90, 90)"}
        return c

    def ring(s0, s1, life, grad, spin=0):
        c = {
            "minecraft:emitter_rate_instant": {"num_particles": 1},
            "minecraft:emitter_lifetime_once": {"active_time": 0.05},
            "minecraft:emitter_shape_point": {},
            "minecraft:particle_lifetime_expression": {"max_lifetime": life},
            "minecraft:particle_appearance_billboard": {
                "size": [f"{s0} + ({s1} - {s0}) * {AGE}", f"{s0} + ({s1} - {s0}) * {AGE}"],
                "facing_camera_mode": "emitter_transform_xz", "uv": _uv('ring')},
            "minecraft:particle_appearance_tinting": grad,
        }
        if spin:
            c["minecraft:particle_initial_spin"] = {"rotation": 0, "rotation_rate": spin}
        return c

    P['gear_arc'] = segment(0.28, VIOLET)
    P['gear_arc_fire'] = segment(0.3, EMBER)
    P['gear_bolt'] = segment(0.22, _grad((0, "#FFFFFFFF"), (0.4, "#FFF0C8FF"), (1, "#00C070FF")))
    P['gear_spark'] = burst(8, "math.random(0.3, 0.6)", "math.random(2, 5)", 0.28, 0.05, VIOLET, 'star', None, 0.3,
                            (0, -2, 0), 1.2)
    P['gear_ember'] = burst(6, "math.random(0.5, 0.9)", "math.random(1, 3)", 0.45, 0.1, EMBER, 'flame', 4, 0.6,
                            (0, 2.5, 0), 1.5, spin=False)
    P['gear_eruption'] = burst(14, "math.random(0.5, 0.9)", "math.random(5, 10)", 0.9, 2.2, EMBER, 'flame', 4, 0.8,
                               (0, 6, 0), 2.5, direction=[0, 1, 0], spin=False)
    P['gear_puff'] = burst(10, "math.random(0.5, 0.9)", "math.random(1.5, 4)", 0.8, 2.0,
                           _grad((0, "#C0B9A6C8"), (1, "#00504858")), 'smoke', None, 0.6, (0, 0.6, 0), 2.5)
    P['gear_ring'] = ring(1.0, 15.0, 0.6, _grad((0, "#FFFFFFFF"), (0.3, "#FFC879F5"), (1, "#007D2FB8")))
    P['gear_ring_fire'] = ring(1.0, 13.0, 0.55, _grad((0, "#FFFFF0C0"), (0.3, "#FFFF8A3C"), (1, "#00C2410C")))
    P['gear_whirl'] = ring(2.0, 11.0, 0.35, _grad((0, "#FFF0C8FF"), (0.4, "#FFA24BDF"), (1, "#005B1D8A")), spin=720)
    P['gear_trail'] = burst(3, "math.random(0.4, 0.7)", "math.random(0.1, 0.5)", 0.7, 0.1, VIOLET, 'smoke', None, 0.4,
                            (0, 0.3, 0), 1.0)
    P['gear_wind'] = burst(2, 0.35, "math.random(0.2, 0.6)", 0.12, 0.04,
                           _grad((0, "#C0FFFFFF"), (1, "#00E6D8FF")), 'pixel', None, 1.1, (0, 0, 0), 0.5, spin=False)
    out = {}
    for k, comps in P.items():
        mat = 'particles_blend' if k in ('gear_puff', 'gear_trail') else 'particles_add'
        if k == 'gear_puff':
            mat = 'particles_alpha'
        out[k] = {"format_version": "1.10.0", "particle_effect": {
            "description": {"identifier": f"{NS}:{k}", "basic_render_parameters": {"material": mat, "texture": PTEX}},
            "components": comps}}
    return out


# ===================================================================== BUILD
def build(BP, RP):
    models = armor_models()
    day, night = armor_textures(models)
    os.makedirs(f'{RP}/textures/models/armor', exist_ok=True)
    day.save(f'{RP}/textures/models/armor/{NS}_gear_hydra.png')
    night.save(f'{RP}/textures/models/armor/{NS}_gear_hydra_glow.png')
    geos = [m.to_json(vis_w=3, vis_h=3, vis_off=(0, 1.5, 0))['minecraft:geometry'][0] for m in models.values()]
    W(f'{RP}/models/entity/{NS}_gear_armor.geo.json', {"format_version": "1.12.0", "minecraft:geometry": geos})
    W(f'{RP}/animations/{NS}_gear.animation.json', gear_animations())
    W(f'{RP}/animation_controllers/{NS}_gear.animation_controllers.json', gear_controllers())
    W(f'{RP}/render_controllers/{NS}_gear.render_controllers.json', gear_render_controllers())
    for k, v in attachables().items():
        W(f'{RP}/attachables/{NS}_{k}.json', v)
    weapon_models.write(RP, list(WEAPONS))      # 3D held models (attachables) for the six weapons
    for k, v in particles().items():
        W(f'{RP}/particles/{NS}_{k}.json', v)
    item_textures = {}
    os.makedirs(f'{RP}/textures/items', exist_ok=True)
    for name in list(LANG):
        src = os.path.join(ICON_SRC, f'{name}.png')
        dst = f'{RP}/textures/items/{NS}_{name}.png'
        if os.path.exists(src):
            shutil.copy(src, dst)
        else:  # keep builds working if an icon is missing
            Image.new('RGBA', (16, 16), (60, 30, 90, 255)).save(dst)
        item_textures[f'{NS}_{name}'] = f'textures/items/{NS}_{name}'
    for k, v in items().items():
        W(f'{BP}/items/{NS}_{k}.json', v)
    for k, v in recipes().items():
        W(f'{BP}/recipes/{NS}_gear_{k}.json', v)
    lang = {f"item.{NS}:{k}.name": v for k, v in LANG.items()}
    return {'lang': lang, 'sounds': {}, 'item_textures': item_textures, 'terrain_textures': {}}


if __name__ == '__main__':
    import tempfile
    d = tempfile.mkdtemp()
    r = build(f'{d}/BP', f'{d}/RP')
    for root, dirs, files in os.walk(d):
        for f in files:
            print(os.path.relpath(os.path.join(root, f), d))
    print(json.dumps(r, indent=1)[:600])
