"""Preview stills of GORGAUTH: hero shot, scale comparison with Pyrathrax and a player, animation contact sheet.
python3 titan_previews.py [out_dir]   (default preview/dev)"""
import sys, os, math, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont
import paths as P
import hydra_model, paint, anims as hydra_anims
from geo import bone_matrices
from molang import pose_from_anims
from render import model_mesh, world_matrix
import titan_look
from titan_look import TitanWorld, S

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(P.PREVIEW, 'dev')
HYDRA_S = 3.0 * 1.2 / 16          # Pyrathrax (ember hydra) render scale


def font(size, title=False):
    try:
        return ImageFont.truetype(P.FONT_TITLE if title else P.FONT_SUB, size)
    except Exception:
        return ImageFont.load_default()


def label(im, text, xy, size=22, fill=(255, 226, 190), title=False, anchor='la'):
    d = ImageDraw.Draw(im)
    f = font(size, title)
    x, y = xy
    for dx, dy in ((-2, 0), (2, 0), (0, -2), (0, 2), (2, 2)):
        d.text((x + dx, y + dy), text, font=f, fill=(12, 6, 4), anchor=anchor)
    d.text((x, y), text, font=f, fill=fill, anchor=anchor)


def titan_mesh(w, lst, pos=(0, 0, 0), yaw=0, lt=1.0, rock=False):
    mats = bone_matrices(w.M, w.pose(lst, lt))
    return model_mesh(w.M, mats, world_matrix(np.array(pos, float), yaw, S), 0, hidden=() if rock else ('boulder',))


def hero(path):
    w = TitanWorld(1600, 900, phase=2)
    dyn = titan_mesh(w, [('idle', 0.0), ('breath', 1.0)], lt=1.0)
    img = w.R.render((-26, 7.5, -31), (2.0, 11.0, -6), dyn, w.env, fov=56, t=1.0)   # the model faces -Z
    im = Image.fromarray(img)
    label(im, 'GORGAUTH', (70, 660), 96, (255, 170, 60), title=True)
    label(im, 'THE CINDER COLOSSUS  -  TITAN OF THE EMBER ABYSS', (76, 790), 34, (255, 226, 190), title=True)
    im.save(path)


def scale(path):
    w = TitanWorld(1600, 760, phase=1)
    # Pyrathrax beside it (its own model, ember palette, emissive slot 3)
    HM = hydra_model.build(); HM.pack()
    htex = paint.paint_model(HM, phases=(1,), palette='ember')[1]
    w.R.load_texture(3, htex)
    HA = hydra_anims.build_all()
    hpose = pose_from_anims([(HA['base'], 1.0), (HA['ground'], 0.0)], {'Q': {'life_time': 1.0}})
    hmesh = model_mesh(HM, bone_matrices(HM, hpose), world_matrix(np.array([30.0, 0, 6.0]), 90, HYDRA_S), 3)
    tmesh = titan_mesh(w, [('idle', 0.0)], pos=(-10, 0, 0), yaw=-90)
    # a player for scale: 0.6 x 1.8 blocks, made of a few cubes
    sw = Image.new('RGBA', (3, 1))
    for i, c in enumerate(((52, 70, 150), (60, 170, 175), (205, 150, 112))):
        sw.putpixel((i, 0), c + (255,))
    w.R.load_texture(2, sw)
    pl = player_mesh((10.0, 0.0, -14.0))
    img = w.R.render((8, 11, -78), (8, 11.5, 0), np.vstack([tmesh, hmesh, pl]), w.env, fov=40, t=1.0)
    im = Image.fromarray(img)
    # (the camera looks down +Z, so world +X is on the left of the frame)
    label(im, 'Pyrathrax (Cinder Hydra)', (60, 60), 30, (255, 200, 140), title=True)
    label(im, 'Gorgauth  ~23 blocks tall, ~45 long', (1540, 60), 34, (255, 180, 90), title=True, anchor='ra')
    label(im, 'player (1.8)', (766, 560), 18, anchor='ma')
    im.save(path)


def player_mesh(pos):
    """a little player-shaped stack of boxes (legs, body, head) coloured from the 3-texel swatch in slot 2"""
    cubes = [((-0.3, 0.0, -0.15), (0.6, 0.75, 0.3), 0), ((-0.3, 0.75, -0.15), (0.6, 0.75, 0.3), 1),
             ((-0.25, 1.5, -0.25), (0.5, 0.5, 0.5), 2)]
    out = []
    for (o, s, col) in cubes:
        x0, y0, z0 = np.array(o) + pos
        x1, y1, z1 = x0 + s[0], y0 + s[1], z0 + s[2]
        faces = [((x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (0, 0, -1)),
                 ((x1, y0, z1), (x0, y0, z1), (x0, y1, z1), (x1, y1, z1), (0, 0, 1)),
                 ((x0, y0, z1), (x0, y0, z0), (x0, y1, z0), (x0, y1, z1), (-1, 0, 0)),
                 ((x1, y0, z0), (x1, y0, z1), (x1, y1, z1), (x1, y1, z0), (1, 0, 0)),
                 ((x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1), (0, 1, 0))]
        for a, b, c, d, n in faces:
            for tri in ((a, b, c), (a, c, d)):
                for p in tri:
                    out.append([*p, *n, (col + 0.5) / 3.0, 0.5, 2.0])
    return np.array(out, 'f4')


def contact(path):
    W, H = 560, 380
    w = TitanWorld(W, H, phase=1)
    shots = [
        ('idle', [('idle', 1.0)], 1, (-34, 12, -36), (0, 10, -2), False),
        ('walk (knuckle-walk)', [('walk', 0.6)], 1, (-42, 10, -8), (0, 9, -2), False),
        ('roar', [('idle', 0), ('roar', 1.4)], 1, (-20, 9, -34), (0, 13, -6), False),
        ('ground pound - impact', [('idle', 0), ('ground_pound', 1.05)], 1, (-30, 9, -34), (0, 8, -6), False),
        ('magma breath', [('idle', 0), ('breath', 1.0)], 2, (-28, 10, -32), (0, 10, -8), False),
        ('boulder throw - wind up', [('idle', 0), ('boulder_throw', 1.0)], 1, (-36, 14, -18), (0, 12, -2), True),
        ('tail club sweep', [('idle', 0), ('tail_sweep', 0.7)], 1, (30, 12, 34), (0, 6, 10), False),
        ('eruption (stage II+)', [('idle', 0), ('eruption', 1.0)], 2, (-30, 10, -32), (0, 11, -6), False),
        ('rise from the pit', [('idle', 0), ('rise', 1.6)], 1, (-26, 10, -34), (0, 9, -6), False),
        ('death - collapsed', [('idle', 0), ('death', 9.0)], 3, (-34, 10, -30), (0, 5, -4), False),
        ('stage I', [('idle', 1.0)], 1, (-10, 15, -34), (0, 13, -10), False),
        ('stage III - core critical', [('idle', 1.0)], 3, (-10, 15, -34), (0, 13, -10), False),
    ]
    imgs = []
    for name, lst, ph, eye, tgt, rock in shots:
        w.set_phase(ph)
        pos = (0, -14 if name.startswith('rise') else 0, 0)
        dyn = titan_mesh(w, lst, pos=pos, rock=rock)
        im = Image.fromarray(w.R.render(eye, tgt, dyn, w.env, fov=55, t=1.0))
        label(im, name, (14, 12), 20)
        imgs.append(im)
    cols = 4
    rows = (len(imgs) + cols - 1) // cols
    sheet = Image.new('RGB', (W * cols, H * rows))
    for i, im in enumerate(imgs):
        sheet.paste(im, ((i % cols) * W, (i // cols) * H))
    sheet.save(path)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    hero(f'{OUT}/titan_hero.png')
    scale(f'{OUT}/titan_scale.png')
    contact(f'{OUT}/titan_anims.png')
    print('wrote', OUT)
