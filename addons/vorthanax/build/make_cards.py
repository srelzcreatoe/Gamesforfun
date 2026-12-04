"""Extra preview pictures: 3-stage comparison, hit-zone map, armor + recipes card."""
import sys, math, numpy as np
import paths as P
from PIL import Image, ImageDraw, ImageFont, ImageFilter
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import stills, scene, gen_assets, gen_pack, paint
from geo import bone_matrices, to3
from render import Renderer, model_mesh, world_matrix, look_at, perspective

OUT = P.PREVIEW
FT = stills.FONT_T
FS = stills.FONT_S


def font(path, size, weight=None):
    f = ImageFont.truetype(path, size)
    if weight:
        try:
            f.set_variation_by_axes([weight])
        except Exception:
            pass
    return f


def stages_card():
    w = stills.World(640, 720, 'over')
    gy = w.ground(0, 0)
    pos = np.array([0.0, gy, 0.0])
    env = dict(w.env)
    env.update(sky_top=(0.10, 0.06, 0.20), sky_hor=(0.55, 0.30, 0.42), fog_far=320)
    panels = []
    for ph, name, sub in ((1, 'STAGE I', 'THE AWAKENING'), (2, 'STAGE II', 'THE VOID AWAKENS'), (3, 'STAGE III', 'APOCALYPSE')):
        w.set_phase(ph)
        dyn, m = w.hydra_mesh_w(pos, 180 + 22, [('ground', 0, 1), ('roar', 0.7, 1)], 1.3)
        img = w.R.render((16, gy + 10, 54), (0, gy + 15, 6), dyn, env, fov=56, t=1.0)
        img = stills.overlay(img, name, sub, y=0.9, size=70)
        panels.append(Image.fromarray(img))
    card = Image.new('RGB', (1920, 720))
    for i, p in enumerate(panels):
        card.paste(p, (i * 640, 0))
    d = ImageDraw.Draw(card)
    for i in (1, 2):
        d.line([(i * 640, 0), (i * 640, 720)], fill=(10, 6, 14), width=4)
    card.save(f'{OUT}/vorthanax_3_stages.png')


def project(vp, p, W, H):
    q = vp @ np.r_[p, 1.0]
    if q[3] <= 0.1:
        return None
    q = q[:3] / q[3]
    return ((q[0] * 0.5 + 0.5) * W, (1 - (q[1] * 0.5 + 0.5)) * H)


def hitbox_card():
    W, H = 1280, 720
    w = stills.World(W, H, 'over')
    gy = w.ground(0, 0)
    pos = np.array([0.0, gy, 0.0])
    env = dict(w.env)
    env.update(sky_top=(0.08, 0.06, 0.16), sky_hor=(0.30, 0.20, 0.34), sun_col=(1.1, 1.0, 1.0))
    yaw = 180 + 35
    dyn, mats = w.hydra_mesh_w(pos, yaw, [('ground', 0, 1)], 0.0)
    eye, tgt, fov = (27, gy + 8, 30), (0, gy + 10, 3), 56
    img = w.R.render(eye, tgt, dyn, env, fov=fov, t=1.0)
    vp = perspective(fov, W / H, 0.3, 900) @ look_at(eye, tgt)
    pts = gen_pack.part_points(w.M)
    im = Image.fromarray(img).convert('RGBA')
    lay = Image.new('RGBA', im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    cols = {0: (255, 70, 70), 1: (255, 170, 60), 2: (120, 220, 255), 3: (120, 220, 255), 4: (140, 255, 140),
            5: (140, 255, 140), 6: (255, 110, 220), 7: (255, 240, 120)}
    for (name, bone, p, cls, mult), (bn, pp) in zip(gen_pack.PARTS, pts):
        c = w.anchor(mats, pos, yaw, bn, pp)
        bw, bh = gen_pack.SIZE_CLASSES[cls]
        lo = c - np.array([bw / 2, bh / 2, bw / 2])
        hi = c + np.array([bw / 2, bh / 2, bw / 2])
        corners = [np.array([x, y, z]) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]
        P2 = [project(vp, q, W, H) for q in corners]
        col = cols[cls]
        for a in range(8):
            for b in range(a + 1, 8):
                if bin(a ^ b).count('1') == 1 and P2[a] and P2[b]:
                    d.line([P2[a], P2[b]], fill=col + (235,), width=2)
    im = Image.alpha_composite(im, lay)
    d = ImageDraw.Draw(im)
    oy = 438
    d.rectangle([20, 20 + oy, 470, 262 + oy], fill=(8, 4, 12, 200))
    d.text((36, 30 + oy), 'HIT ZONES (22 hitboxes follow the body)', font=font(FS, 22, 700), fill=(240, 230, 255))
    legend = [((255, 70, 70), 'Heads  x1.5 damage (weak point)'), ((255, 170, 60), 'Necks  x1.15'),
              ((120, 220, 255), 'Chest / hips  x1.0'), ((140, 255, 140), 'Tail  x0.9'),
              ((255, 110, 220), 'Wings  x0.75'), ((255, 240, 120), 'Legs  x0.85')]
    for i, (c, t) in enumerate(legend):
        y = 70 + i * 30 + oy
        d.rectangle([36, y + 4, 56, y + 20], outline=c, width=3)
        d.text((68, y), t, font=font(FS, 20, 600), fill=(235, 225, 240))
    im.convert('RGB').save(f'{OUT}/vorthanax_hit_zones.png')


def armor_card():
    W, H = 1280, 720
    R = Renderer(W, H)
    man, mtex = scene.mannequin()
    AM = gen_assets.armor_models()
    atex = gen_assets.armor_texture(AM)
    R.load_texture(2, mtex)
    R.load_texture(1, atex)
    env = dict(sun=(0.4, 0.8, 0.6), sun_col=(1.1, 1.0, 1.05), amb_top=(0.55, 0.5, 0.62), amb_bot=(0.25, 0.2, 0.3),
               fog_col=(0, 0, 0), fog_near=500, fog_far=900, sky_top=(0.05, 0.02, 0.09), sky_hor=(0.30, 0.12, 0.36),
               sky_bot=(0.05, 0.02, 0.08), rim=(0.7, 0.3, 0.9), shadow_radius=4, vignette=0.55, glow_gain=1.0)
    data = []
    for (x, yaw, pose) in ((-0.85, 200, {'rightArm': {'rot': [-25, 0, 0]}, 'leftArm': {'rot': [20, 0, -6]},
                                         'rightLeg': {'rot': [18, 0, 0]}, 'leftLeg': {'rot': [-18, 0, 0]},
                                         'head': {'rot': [-6, 12, 0]}}),
                           (0.85, 20, {'rightArm': {'rot': [15, 0, 6]}, 'leftArm': {'rot': [-15, 0, 0]},
                                      'head': {'rot': [0, -10, 0]}})):
        Wm = world_matrix((x, 0, 0), yaw, 1 / 16)
        data.append(model_mesh(man, bone_matrices(man, pose), Wm, 2))
        for nm, m in AM.items():
            data.append(model_mesh(m, bone_matrices(m, pose), Wm, 1))
    dyn = np.vstack(data)
    img = R.render((0.05, 1.15, 6.4), (0.05, 0.95, 0.0), dyn, env, fov=36, t=0.5)
    card = Image.fromarray(img).convert('RGBA')
    d = ImageDraw.Draw(card)
    d.text((40, 30), 'HYDRA ARMOR SET', font=font(FT, 64), fill=(235, 200, 255))
    d.text((44, 112), 'crafted from Hydra Scales (dropped by Vorthanax) + Netherite', font=font(FS, 20, 600),
           fill=(220, 210, 230))
    stats = ['Crown  4 armor  620 dur.', 'Wingplate  9 armor  880 dur.', 'Tassets  7 armor  820 dur.',
             'Talons  4 armor  700 dur.', '', 'FULL SET BONUS:', 'Fire Resistance', 'Resistance I', 'Night Vision',
             'Dragon Glide (sneak while falling)', '15% less Hydra damage']
    for i, s in enumerate(stats):
        d.text((44, 160 + i * 30), s, font=font(FS, 21, 700 if s.endswith(':') else 500),
               fill=(255, 150, 200) if s.endswith(':') else (230, 222, 240))
    # recipes column
    x0 = 880
    d.text((x0, 30), 'RECIPES', font=font(FT, 48), fill=(235, 200, 255))
    icons = {n: gen_assets.icon(n).resize((48, 48), Image.NEAREST) for n in gen_assets.ICONS}

    def slot(x, y, content):
        d.rectangle([x, y, x + 54, y + 54], fill=(40, 34, 48, 255), outline=(120, 110, 130, 255), width=2)
        if content is None:
            return
        if content in icons:
            card.alpha_composite(icons[content], (int(x + 3), int(y + 3)))
        else:
            f = font(FS, 11, 700)
            words = content.split()
            for k, wd in enumerate(words):
                tw = d.textlength(wd, font=f)
                d.text((x + 27 - tw / 2, y + 12 + k * 14), wd, font=f, fill=(250, 230, 160))

    def grid(x, y, rows, key, result, label):
        for r, row in enumerate(rows):
            for c in range(3):
                ch = row[c] if c < len(row) else ' '
                slot(x + c * 58, y + r * 58, key.get(ch))
        d.text((x + 182, y + 58 * len(rows) / 2 - 16), '>', font=font(FS, 30, 700), fill=(230, 220, 240))
        slot(x + 212, y + 58 * len(rows) / 2 - 27, result)
        d.text((x, y - 24), label, font=font(FS, 17, 700), fill=(210, 190, 240))
    grid(x0, 110, ['DNB'], {'D': 'Dragon Egg', 'N': 'Nether Star', 'B': 'Blaze Rod'}, 'abyssal_egg',
         'Abyssal Hydra Egg (summons the boss)')
    key = {'S': 'hydra_scale', 'N': 'Netherite Ingot'}
    grid(x0, 230, ['SNS', 'S S'], key, 'hydra_helmet', 'Hydra Crown')
    grid(x0, 380, ['S S', 'SNS', 'SSS'], key, 'hydra_chestplate', 'Hydra Wingplate')
    d.text((x0, 590), 'Tassets: SNS / S S / S S', font=font(FS, 18, 600), fill=(230, 222, 240))
    d.text((x0, 616), 'Talons:   S S / SNS', font=font(FS, 18, 600), fill=(230, 222, 240))
    d.text((x0, 650), 'Repair any piece with Hydra Scales.', font=font(FS, 16, 500), fill=(200, 190, 210))
    card.convert('RGB').save(f'{OUT}/vorthanax_armor_and_recipes.png')


if __name__ == '__main__':
    which = sys.argv[1:] or ['stages', 'hit', 'armor']
    if 'stages' in which:
        stages_card()
    if 'hit' in which:
        hitbox_card()
    if 'armor' in which:
        armor_card()
    print('done')
