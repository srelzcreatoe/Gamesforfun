"""Preview renders for the Hydra armor v2 + craftable weapons -> preview/dev/gear_*.png
   python3 gear_previews.py [dn fg wp hs hw]   (day/night, folded/flying, weapons, helmet, held weapons)"""
import math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

BUILD = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BUILD)
import paths as PTH
import scene
import gen_gear as G
import weapon_models as WM
from geo import bone_matrices, model_quads
from render import Renderer, model_mesh

OUT = os.path.join(PTH.PREVIEW, 'dev')
os.makedirs(OUT, exist_ok=True)
ICONS = os.path.join(PTH.ROOT, 'assets_src', 'textures', 'items')


def font(path, size, weight=None):
    f = ImageFont.truetype(path, size)
    if weight:
        try:
            f.set_variation_by_axes([weight])
        except Exception:
            pass
    return f


FT, FS, FP = PTH.FONT_TITLE, PTH.FONT_SUB, PTH.FONT_PIXEL

DAY = dict(sun=(0.55, 0.85, 0.40), sun_col=(1.25, 1.17, 1.02), amb_top=(0.62, 0.70, 0.86), amb_bot=(0.34, 0.31, 0.29),
           fog_col=(0.70, 0.82, 0.97), fog_near=40, fog_far=140, sky_top=(0.28, 0.50, 0.92), sky_hor=(0.74, 0.86, 0.99),
           sky_bot=(0.50, 0.60, 0.72), stars=0.0, rim=(0.22, 0.22, 0.28), shadow_radius=7, vignette=0.28,
           grade=(1.0, 1.0, 1.0), glow_gain=1.0, sun_disc=(1.5, 1.4, 1.2), clouds=0.45, cloud_col=(1.0, 1.0, 1.0))
NIGHT = dict(sun=(-0.45, 0.70, 0.45), sun_col=(0.30, 0.32, 0.50), amb_top=(0.15, 0.16, 0.27), amb_bot=(0.05, 0.05, 0.09),
             fog_col=(0.03, 0.04, 0.09), fog_near=30, fog_far=120, sky_top=(0.01, 0.01, 0.04), sky_hor=(0.07, 0.06, 0.16),
             sky_bot=(0.02, 0.02, 0.05), stars=1.0, rim=(0.38, 0.24, 0.60), shadow_radius=7, vignette=0.55,
             grade=(1.0, 1.0, 1.06), glow_gain=0.85, sun_disc=(0.85, 0.85, 0.95), clouds=0.15, cloud_col=(0.12, 0.12, 0.2))


def platform(R=9):
    blocks = {}
    for x in range(-R, R + 1):
        for z in range(-R, R + 1):
            blocks[(x, -1, z)] = 'grass'
            blocks[(x, -2, z)] = 'dirt'
    return blocks


def make_renderer(W, H, ground=True):
    R = Renderer(W, H)
    if ground:
        atlas, idx = scene.block_atlas()
        R.load_texture(1, atlas)
        R.add_static(scene.voxel_mesh(platform(), idx, scene.tex_of))
    return R


MAN, MTEX = scene.mannequin()
AM = G.armor_models()
DAY_TEX, NIGHT_TEX = G.armor_textures(AM)


def facing(man):
    """unit forward vector of the mannequin in its local three space (head 'north' face normal)"""
    P, UV, N, META = model_quads(man, bone_matrices(man, {}))
    for (c, f), n in zip(META, N):
        if c.mat == 'skin_head' and f == 'north':
            return n / np.linalg.norm(n)
    raise RuntimeError('no face')


FWD = facing(MAN)   # local forward (three space, scale 1 px)


def rot_y(deg):
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def rot_axis(axis, deg):
    axis = np.asarray(axis, float)
    axis = axis / np.linalg.norm(axis)
    a = math.radians(deg)
    K = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    return np.eye(3) + math.sin(a) * K + (1 - math.cos(a)) * K @ K


def world(pos, yaw, pitch_fwd=0.0, pivot_px=(0, 12, 0), scale=1 / 16):
    """yaw about +Y; pitch_fwd tips the model forward (head toward its facing) about the pivot."""
    side = np.cross((0, 1, 0), FWD)
    # choose the sign that moves the head toward FWD
    Rp = rot_axis(side, pitch_fwd)
    head = Rp @ np.array([0, 28.0, 0]) - np.array([0, 28.0, 0])
    if pitch_fwd and np.dot(head, FWD) < 0:
        Rp = rot_axis(side, -pitch_fwd)
    M = np.eye(4)
    Rm = rot_y(yaw) @ Rp
    M[:3, :3] = Rm * scale
    pv = np.array(pivot_px, float)
    M[:3, 3] = np.asarray(pos, float) - Rm @ pv * scale + pv * scale
    return M


def player(pos, yaw, pose, pitch=0.0, armor=True, wings='folded', t=0.0):
    pose = dict(pose)
    for s in 'lr':
        pose.update(G.wing_pose(wings, t, s))
    Wm = world(pos, yaw, pitch)
    out = [model_mesh(MAN, bone_matrices(MAN, pose), Wm, 2)]
    if armor:
        for nm, m in AM.items():
            out.append(model_mesh(m, bone_matrices(m, pose), Wm, 0))
    return out


def yaw_facing(target_dir):
    """yaw so the model's FWD points along target_dir (xz)"""
    a0 = math.atan2(FWD[0], FWD[2])
    a1 = math.atan2(target_dir[0], target_dir[2])
    return math.degrees(a1 - a0)


def label(d, xy, text, size=44, fill=(255, 255, 255), sub=None):
    x, y = xy
    d.text((x + 2, y + 3), text, font=font(FT, size), fill=(0, 0, 0, 160))
    d.text((x, y), text, font=font(FT, size), fill=fill)
    if sub:
        for i, s in enumerate(sub if isinstance(sub, list) else [sub]):
            d.text((x + 2, y + size + 10 + i * 26 + 1), s, font=font(FS, 19, 600), fill=(0, 0, 0, 170))
            d.text((x, y + size + 10 + i * 26), s, font=font(FS, 19, 600), fill=(240, 236, 250))


WALK = {'rightArm': {'rot': [-24, 0, 0]}, 'leftArm': {'rot': [20, 0, -5]}, 'rightLeg': {'rot': [18, 0, 0]},
        'leftLeg': {'rot': [-18, 0, 0]}, 'head': {'rot': [-4, 10, 0]}}
IDLE = {'rightArm': {'rot': [8, 0, 5]}, 'leftArm': {'rot': [-8, 0, -5]}, 'head': {'rot': [6, -14, 0]}}


# ------------------------------------------------------------------ 1. day vs night
def day_night():
    W, H = 640, 720
    R = make_renderer(W, H)
    R.load_texture(2, MTEX)
    halves = []
    cam_dir = np.array([0.0, 0.0, 1.0])  # camera sits at +z looking toward -z
    for env, tex in ((DAY, DAY_TEX), (NIGHT, NIGHT_TEX)):
        R.load_texture(0, tex)
        e = dict(env)
        if env is NIGHT:
            e.update(plight=(0.0, 1.4, 1.2), plight_col=(0.55, 0.25, 0.75), plight_rad=4.0)
        data = []
        data += player((-0.62, 0, 0), yaw_facing(cam_dir) - 28, WALK)          # front 3/4
        data += player((0.66, 0, -0.2), yaw_facing(-cam_dir) + 32, IDLE)     # back 3/4 (folded wings)
        img = R.render((0.0, 1.2, 6.3), (0.02, 0.98, 0.0), np.vstack(data), e, fov=36, t=0.4)
        halves.append(Image.fromarray(img))
    card = Image.new('RGB', (W * 2, H))
    card.paste(halves[0], (0, 0))
    card.paste(halves[1], (W, 0))
    card = card.convert('RGBA')
    d = ImageDraw.Draw(card)
    d.line([(W, 0), (W, H)], fill=(255, 255, 255, 200), width=3)
    label(d, (30, 24), 'DAY', 52, (255, 250, 230), 'Hydra Armor v2 - plate, scales and folded wings')
    label(d, (W + 30, 24), 'NIGHT', 52, (225, 175, 255), 'trim, eye gems, horn tips and wing veins glow')
    stats = ['Dragon Head 6  /  Wingplate 16  /  Tassets 12  /  Talons 6 armor  (2x netherite)',
             'Durability 814 / 1184 / 1110 / 962  -  enchantable, repair with Hydra Scales',
             'Full set: Fire Resistance + Resistance II, wing flight (double-tap Jump)']
    d.rectangle([0, H - 100, W * 2, H], fill=(8, 4, 14, 175))
    for i, s in enumerate(stats):
        d.text((30, H - 92 + i * 29), s, font=font(FS, 20, 600), fill=(236, 228, 250))
    p = os.path.join(OUT, 'gear_armor_day_night.png')
    card.convert('RGB').save(p)
    return p


# ------------------------------------------------------------------ 2. folded vs spread (flying)
# flying forward: the body leans into the wind (gear_fly), head up to look ahead, legs trailing
FLY = {'head': {'rot': [-20, 0, 0]}, 'leftArm': {'rot': [6, 0, -6]}, 'rightArm': {'rot': [6, 0, 6]},
       'leftLeg': {'rot': [8, 0, -4]}, 'rightLeg': {'rot': [12, 0, 4]}}


def wind(parts, origin, fwd, n=26, seed=3):
    """thin wind streaks trailing behind the flier"""
    rng = np.random.default_rng(seed)
    for _ in range(n):
        off = (rng.random(3) - 0.5) * np.array([3.0, 1.6, 1.0])
        if abs(off[0]) < 0.35 and abs(off[1]) < 0.35:
            off[0] += 0.6 * np.sign(off[0] or 1)
        p0 = np.asarray(origin) + off - fwd * (0.4 + rng.random() * 1.6)
        L = 0.6 + rng.random() * 0.9
        for k in range(30):
            a = (1 - k / 30) * 0.5
            parts.p.append(dict(pos=p0 - fwd * L * k / 30, vel=np.zeros(3), age=0.0, life=1.0, s0=0.016, s1=0.016,
                                c0=np.array([0.88, 0.80, 1.0, a]), c1=np.array([0.88, 0.80, 1.0, a]), kind=0,
                                grav=0.0, drag=0.0, rot=0.0))


def fold_glide():
    W, H = 640, 720
    halves = []
    # left: standing back view, folded (day)
    R = make_renderer(W, H)
    R.load_texture(2, MTEX)
    R.load_texture(0, DAY_TEX)
    data = player((0, 0, 0), yaw_facing((0.35, 0, -1)), IDLE)
    img = R.render((0.9, 1.75, 3.95), (0.0, 1.25, 0.0), np.vstack(data), DAY, fov=38, t=0.4)
    halves.append(Image.fromarray(img))
    # right: flying forward, wings spread mid-beat (night, glowing)
    R2 = make_renderer(W, H, ground=False)
    R2.load_texture(2, MTEX)
    R2.load_texture(0, NIGHT_TEX)
    fwd = np.array([0.0, 0.0, -1.0])
    fwd /= np.linalg.norm(fwd)
    pos = (0.0, 6.0, 0.0)
    data = player(pos, yaw_facing(fwd), FLY, pitch=20, wings='hover', t=0.35)
    e = dict(NIGHT)
    e.update(shadow_center=pos, plight=(0.0, 7.2, 0.8), plight_col=(0.5, 0.22, 0.7), plight_rad=4.0, clouds=0.35,
             cloud_col=(0.16, 0.14, 0.26))
    parts = scene.Particles()
    wind(parts, (0, 7.0, 0.6), fwd)
    img = R2.render((2.6, 8.4, 5.4), (0.0, 7.0, 0.0), np.vstack(data), e, particles=parts.array(), fov=40, t=0.4)
    halves.append(Image.fromarray(img))
    card = Image.new('RGB', (W * 2, H))
    card.paste(halves[0], (0, 0))
    card.paste(halves[1], (W, 0))
    card = card.convert('RGBA')
    d = ImageDraw.Draw(card)
    d.line([(W, 0), (W, H)], fill=(255, 255, 255, 200), width=3)
    label(d, (30, 24), 'WINGS FOLDED', 48, (255, 250, 230), 'tucked down the spine, clear of arms and head')
    label(d, (W + 30, 24), 'WINGS SPREAD', 48, (225, 175, 255), ['double-tap Jump to fly, hold Jump to rise,',
                                                               'Sneak to sink, double-tap again to land'])
    p = os.path.join(OUT, 'gear_wings_folded_vs_flying.png')
    card.convert('RGB').save(p)
    return p


# ------------------------------------------------------------------ 3. weapons sheet
WEAP = [
    ('fang_greatsword', 'Hydra Fang Greatsword', 'Tri-Fang Rend', 'Three rending slashes in a wide arc',
     ['SS', 'RNS', 'BR'], (190, 120, 255)),
    ('abyssal_maul', 'Abyssal Maul', 'Rift Quake', 'Slams the ground and hurls foes skyward',
     [], (150, 110, 255)),
    ('trimaw_staff', 'Tri-Maw Staff', 'Tri-Maw Lightning', 'Three bolts of rift lightning that chain',
     [], (255, 140, 240)),
    ('riftspear', 'Riftspear', 'Rift Step', 'Blink forward, piercing everything in the path',
     [], (255, 140, 240)),
    ('voidreaver_scythe', 'Voidreaver Scythe', "Reaper's Whirl", 'Spinning reap that steals life',
     [], (190, 120, 255)),
    ('molten_greataxe', 'Molten Greataxe', 'Eruption Cleave', 'Burning cleave that splits the earth',
     [], (255, 170, 70)),
]


def icon(name, size):
    im = Image.open(os.path.join(ICONS, name + '.png')).convert('RGBA')
    return im.resize((size, size), Image.NEAREST)


def weapons_sheet():
    W, H = 1280, 800
    bg = np.zeros((H, W, 3), float)
    yy = np.linspace(0, 1, H)[:, None]
    bg[:] = (np.array([18, 8, 30]) * (1 - yy) + np.array([6, 3, 12]) * yy)[:, None, :]
    card = Image.fromarray(bg.astype(np.uint8)).convert('RGBA')
    d = ImageDraw.Draw(card)
    d.text((40, 22), 'HYDRA ARSENAL', font=font(FT, 60), fill=(235, 200, 255))
    d.text((44, 98), 'six craftable weapons - press Use (right-click / tap-hold on touch) to unleash the special ability',
           font=font(FS, 20, 600), fill=(215, 205, 235))
    rec = G.recipes()
    names = {'minecraft:netherite_ingot': 'netherite_ingot', 'minecraft:blaze_rod': 'blaze_rod',
             'minecraft:stick': 'stick'}
    vanilla_col = {'netherite_ingot': (70, 60, 66), 'blaze_rod': (240, 180, 40), 'stick': (140, 100, 50)}
    cw, ch = 388, 290
    for i, (nm, title, ab, desc, _, col) in enumerate(WEAP):
        x = 40 + (i % 3) * (cw + 18)
        y = 140 + (i // 3) * (ch + 18)
        d.rounded_rectangle([x, y, x + cw, y + ch], 14, fill=(26, 16, 40, 255), outline=col + (255,), width=2)
        # glow behind the icon
        glow = Image.new('RGBA', (180, 180), (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow)
        gd.ellipse([30, 30, 150, 150], fill=col + (120,))
        glow = glow.filter(ImageFilter.GaussianBlur(22))
        card.alpha_composite(glow, (x + 2, y + 18))
        card.alpha_composite(icon(nm, 128), (x + 28, y + 44))
        dmg, dur, _, cd, abn, *_ = G.WEAPONS[nm]
        tx = x + 178
        d.text((tx, y + 16), title, font=font(FS, 21 if len(title) < 18 else 17, 800), fill=(255, 255, 255))
        d.text((tx, y + 50), f'{dmg} attack damage', font=font(FS, 17, 600), fill=(220, 214, 236))
        d.text((tx, y + 72), f'{dur} durability', font=font(FS, 17, 600), fill=(220, 214, 236))
        d.text((tx, y + 94), f'{cd:g}s ability cooldown', font=font(FS, 17, 600), fill=(220, 214, 236))
        d.text((tx, y + 124), ab, font=font(FS, 19, 800), fill=col)
        # wrap the description
        words, line, ly = desc.split(), '', y + 150
        f = font(FS, 16, 500)
        for wd in words:
            if d.textlength(line + ' ' + wd, font=f) > cw - 186:
                d.text((tx, ly), line.strip(), font=f, fill=(205, 198, 222))
                ly += 20
                line = ''
            line += ' ' + wd
        d.text((tx, ly), line.strip(), font=f, fill=(205, 198, 222))
        # recipe mini grid
        r = rec[nm]['minecraft:recipe_shaped']
        gx, gy = x + 24, y + 186
        d.text((gx, y + 266 - 92 - 4), '', font=f)
        for rr, row in enumerate(r['pattern']):
            for cc in range(3):
                chv = row[cc] if cc < len(row) else ' '
                sx, sy = gx + cc * 30, gy + rr * 30
                d.rectangle([sx, sy, sx + 28, sy + 28], fill=(48, 40, 58, 255), outline=(110, 100, 124, 255))
                if chv == ' ':
                    continue
                it = r['key'][chv]['item']
                short = it.split(':')[1]
                p = os.path.join(ICONS, short + '.png')
                if os.path.exists(p):
                    card.alpha_composite(icon(short, 24), (sx + 3, sy + 3))
                else:
                    vc = vanilla_col.get(short, (200, 200, 200))
                    if short == 'blaze_rod' or short == 'stick':
                        d.line([(sx + 7, sy + 22), (sx + 21, sy + 6)], fill=vc + (255,), width=4)
                    else:
                        d.rectangle([sx + 6, sy + 9, sx + 22, sy + 19], fill=vc + (255,), outline=(30, 26, 30, 255))
        d.text((gx + 98, gy + 36), '>', font=font(FS, 22, 800), fill=(220, 210, 240))
        card.alpha_composite(icon(nm, 32), (gx + 120, gy + 30))
        keys = sorted({r['key'][k]['item'].split(':')[1].replace('_', ' ') for k in r['key']})
        f2 = font(FS, 13, 600)
        d.text((gx + 166, gy + 6), 'recipe:', font=f2, fill=(170, 160, 190))
        for k, s in enumerate(keys):
            d.text((gx + 166, gy + 22 + k * 15), s, font=f2, fill=(190, 182, 210))
    d.text((40, H - 50), 'Abilities never hurt you, your pets or other players. All six are enchantable.',
           font=font(FS, 16, 600), fill=(200, 190, 220))
    d.text((40, H - 28), 'Anvil repair:  Greatsword / Maul - Hydra Scale    Staff / Spear - Rift Shard    '
           'Scythe - Ember Scale    Greataxe - Ember Crystal', font=font(FS, 16, 600), fill=(200, 190, 220))
    p = os.path.join(OUT, 'gear_weapons.png')
    card.convert('RGB').save(p)
    return p


# ------------------------------------------------------------------ 4. the Hydra Dragon Head helmet
def helmet_sheet():
    """close-ups of the dragon-head helmet: 3/4 front, profile, night glow, and looking down (muzzle lift)"""
    W, H = 640, 560
    R = make_renderer(W, H)
    R.load_texture(2, MTEX)
    cam_dir = np.array([0.0, 0.0, 1.0])
    shots = [  # title, env, texture, yaw offset, head pitch, eye, target
        ('3/4 FRONT', DAY, DAY_TEX, -38, 0, (1.2, 2.35, 3.6), (0.0, 1.66, 0.0)),
        ('PROFILE', DAY, DAY_TEX, -90, 0, (0.0, 2.45, 3.9), (0.0, 1.62, 0.0)),
        ('NIGHT', NIGHT, NIGHT_TEX, -26, -8, (0.9, 2.25, 3.4), (0.0, 1.7, 0.0)),
        ('LOOKING DOWN', DAY, DAY_TEX, -90, 70, (0.0, 2.2, 4.0), (0.0, 1.35, 0.0)),
    ]
    tiles = []
    for title, env, tex, yo, pitch, eye, tgt in shots:
        R.load_texture(0, tex)
        e = dict(env)
        if env is NIGHT:
            e.update(plight=(0.3, 1.9, 1.2), plight_col=(0.45, 0.22, 0.65), plight_rad=3.0)
        pose = {'head': {'rot': [pitch, 0, 0]}, 'rightArm': {'rot': [6, 0, 4]}, 'leftArm': {'rot': [-6, 0, -4]}}
        pose.update(G.maw_pose(pitch))
        data = player((0, 0, 0), yaw_facing(cam_dir) + yo, pose)
        im = Image.fromarray(R.render(eye, tgt, np.vstack(data), e, fov=34, t=0.4)).convert('RGBA')
        label(ImageDraw.Draw(im), (22, 16), title, 40, (225, 175, 255) if env is NIGHT else (255, 250, 230))
        tiles.append(im)
    card = Image.new('RGBA', (W * 2, H * 2))
    for i, im in enumerate(tiles):
        card.paste(im, ((i % 2) * W, (i // 2) * H))
    d = ImageDraw.Draw(card)
    d.rectangle([0, H * 2 - 64, W * 2, H * 2], fill=(8, 4, 14, 190))
    d.text((24, H * 2 - 52), 'Hydra Dragon Head: long Ender-Dragon muzzle, ender eyes, purple horns, glowing neck. '
           'The muzzle tilts up as you look down.', font=font(FS, 18, 600),
           fill=(236, 228, 250))
    p = os.path.join(OUT, 'gear_helmet.png')
    card.convert('RGB').save(p)
    return p


# ------------------------------------------------------------------ 5. weapons in hand (first + third person)
SCALE = 0.9375 / 16          # player model px -> blocks
VANILLA_TRIDENT = dict(      # vanilla geometry.trident (pivot 0 24 0) + its wield animations, as a reference
    cubes=[((-0.5, -3, -0.5), (1, 31, 1)), ((-1.5, 22, -0.5), (3, 2, 1)), ((-2.5, 23, -0.5), (1, 4, 1)),
           ((1.5, 23, -0.5), (1, 4, 1))],
    tp=((1.5, -2.5, -10.5), (97.0, -1.5, -49.0)), fp=((-7.0, -3.0, -2.0), (152.0, -9.0, 25.0)))


def _trident_rig():
    R = WM.rig_model()
    b = R.bones['weapon']
    off = np.array(WM.RIGHT_ITEM) - np.array((0, 24, 0))
    for o, s in VANILLA_TRIDENT['cubes']:
        b.box(tuple(np.array(o) + off), s, 'w')
    R.pack(width=64, pad=1)
    img = np.zeros((R.tex_h, R.tex_w, 4), np.uint8)
    img[..., :3] = (84, 150, 138)
    img[..., 3] = 255
    return R, Image.fromarray(img)


def _held_tile(R, name, mode, W, H, rig, tex):
    """one view: 'fp' from the eye with only the right arm, 'tp' a 3/4 front-right view of the player"""
    R.load_texture(3, tex)
    if name == 'trident':
        pos, rot = VANILLA_TRIDENT[mode]
        p = {k: dict(v) for k, v in (WM.TP_POSE if mode == 'tp' else WM.FP_POSE).items()}
        p['weapon'] = {'pos': pos, 'rot': rot}
    else:
        p = WM.pose(name, mode)
    Wm = np.diag([SCALE, SCALE, SCALE, 1.0])
    man_pose = {k: v for k, v in p.items() if k in MAN.bones}
    hidden = ('head', 'body', 'leftArm', 'rightLeg', 'leftLeg') if mode == 'fp' else ()
    data = [model_mesh(MAN, bone_matrices(MAN, man_pose), Wm, 2, hidden),
            model_mesh(rig, bone_matrices(rig, p), Wm, 3)]
    if mode == 'fp':
        eye = WM.EYE * SCALE
        img = R.render(tuple(eye), tuple(eye + (0, 0, 1)), np.vstack(data), DAY, fov=70, t=0.4)
    else:
        img = R.render((3.9, 1.8, -1.8), (0.0, 1.45, -0.55), np.vstack(data), DAY, fov=52, t=0.4)
    im = Image.fromarray(img).convert('RGBA')
    if mode == 'fp':   # crosshair
        d = ImageDraw.Draw(im)
        cx, cy = W // 2, H // 2
        d.line([(cx - 9, cy), (cx + 9, cy)], fill=(255, 255, 255, 220), width=2)
        d.line([(cx, cy - 9), (cx, cy + 9)], fill=(255, 255, 255, 220), width=2)
    return im


def held_weapons():
    """every weapon in hand, first person (left) and third person (right), with the vanilla trident for scale"""
    import gen_weapons2 as G2
    titles = {**{k: v[2:] for k, v in G.LANG.items()}, **{k: v[2:] for k, v in G2.LANG.items()}, 'trident': 'Vanilla Trident (reference)'}
    TW, TH, LB = 480, 270, 34
    names = WM.NAMES + ['trident']
    cols = 3
    rows = (len(names) + cols - 1) // cols
    card = Image.new('RGBA', (cols * 2 * TW + (cols - 1) * 12, rows * (TH + LB) + 70), (14, 10, 22, 255))
    d = ImageDraw.Draw(card)
    d.text((20, 14), 'WEAPONS IN HAND', font=font(FT, 40), fill=(235, 200, 255))
    d.text((360, 28), 'first person (with crosshair)  |  third person, rest pose', font=font(FS, 20, 600), fill=(210, 200, 230))
    R = make_renderer(TW, TH)
    R.load_texture(2, MTEX)
    for i, name in enumerate(names):
        if name == 'trident':
            rig, tex = _trident_rig()
        else:
            rig = WM.rigged(name)
            tex = WM.build(name)[1]
        x = (i % cols) * (2 * TW + 12)
        y = 70 + (i // cols) * (TH + LB)
        d.text((x + 8, y + 4), titles.get(name, name), font=font(FS, 20, 800), fill=(255, 255, 255))
        for k, mode in enumerate(('fp', 'tp')):
            card.paste(_held_tile(R, name, mode, TW, TH, rig, tex), (x + k * TW, y + LB))
    p = os.path.join(OUT, 'held_weapons.png')
    card.convert('RGB').save(p)
    return p


if __name__ == '__main__':
    which = sys.argv[1:] or ['dn', 'fg', 'wp', 'hs', 'hw']
    for k, fn in (('dn', day_night), ('fg', fold_glide), ('wp', weapons_sheet), ('hs', helmet_sheet),
                  ('hw', held_weapons)):
        if k in which:
            print(fn())
