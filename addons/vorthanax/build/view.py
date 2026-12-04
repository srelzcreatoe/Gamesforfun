import sys, math, numpy as np
from PIL import Image
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import hydra_model, paint
from geo import bone_matrices
from render import Renderer, model_mesh, world_matrix

SCALE = 3.0 / 16


def studio_env():
    return dict(sun=(0.5, 0.9, 0.35), sun_col=(1.05, 0.98, 0.92), amb_top=(0.42, 0.40, 0.50),
                amb_bot=(0.18, 0.16, 0.22), fog_col=(0.2, 0.2, 0.25), fog_near=200, fog_far=400,
                sky_top=(0.16, 0.17, 0.24), sky_hor=(0.36, 0.36, 0.44), sky_bot=(0.2, 0.2, 0.24),
                rim=(0.18, 0.12, 0.26), shadow_radius=40, vignette=0.3)


def ground_data(size=60, y=0.0):
    s = size
    P = np.array([[[-s, y, -s], [s, y, -s], [s, y, s], [-s, y, s]]], float)
    UV = np.array([[[0, 0], [s, 0], [s, s], [0, s]]], float)
    N = np.array([[0, 1, 0]], float)
    idx = [0, 1, 2, 0, 2, 3]
    pos = P[:, idx, :].reshape(-1, 3)
    uv = UV[:, idx, :].reshape(-1, 2)
    nrm = np.repeat(N, 6, axis=0)
    return np.hstack([pos, nrm, uv, np.full((6, 1), 1.0)]).astype('f4')


def checker():
    a = np.zeros((32, 32, 4), np.uint8)
    a[..., 3] = 255
    a[..., :3] = 70
    a[:16, :16, :3] = 84
    a[16:, 16:, :3] = 84
    return Image.fromarray(a)


if __name__ == '__main__':
    phase = int(sys.argv[1]) if len(sys.argv) > 1 else 1
    M = hydra_model.build()
    M.pack()
    tex = paint.paint_model(M, phases=(phase,))
    tex[phase].save(f'/tmp/tex_p{phase}.png')
    R = Renderer(960, 540)
    R.load_texture(0, tex[phase])
    R.load_texture(1, checker())
    R.textures[1].repeat_x = True
    R.add_static(ground_data())
    mats = bone_matrices(M, {})
    W = world_matrix((0, 0, 0), 0, SCALE)
    dyn = model_mesh(M, mats, W)
    views = {
        'front34': ((-26, 16, -30), (0, 7, -2)),
        'side': ((-46, 9, 0), (0, 7, 0)),
        'top': ((0, 48, 6), (0, 4, 1)),
        'back34': ((28, 18, 34), (0, 7, 0)),
        'front': ((0, 9, -42), (0, 8, 0)),
        'headclose': ((-7, 13, -21), (0, 11.5, -14)),
    }
    imgs = []
    for k, (e, t) in views.items():
        img = R.render(e, t, dyn, studio_env(), fov=50 if k != 'headclose' else 40)
        imgs.append(Image.fromarray(img)); Image.fromarray(img).save(f"/tmp/v_{k}.png")
    W2, H2 = imgs[0].size
    sheet = Image.new('RGB', (W2 * 2, H2 * 3))
    for i, im in enumerate(imgs):
        sheet.paste(im, ((i % 2) * W2, (i // 2) * H2))
    sheet = sheet.resize((W2, int(H2 * 1.5)))
    sheet.save(f'/tmp/view_p{phase}.png')
    print('ok')
