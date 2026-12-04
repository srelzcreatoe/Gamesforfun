"""Pack icon: Vorthanax's three heads roaring under the Rift sky.   python3 make_icon.py"""
import os, sys, numpy as np
from PIL import Image, ImageDraw, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P
import realm_shots as RS


def main(out, S=512):
    sh = RS.Shot(S, S, 'void')
    pos = (0.0, 0.0, 0.0)
    dyn, mouths = sh.hydra(pos, 0.0, [('hover', 0.3, 1.0), ('tri_beam', 0.5, 1.0)], 1.0, 3.0 / 16, 2)
    mc = np.mean([mouths[s] for s in 'lcr'], axis=0)
    fwd = mc - np.array(pos)
    fwd[1] = 0
    fwd /= np.linalg.norm(fwd)
    eye = mc + fwd * 20 + np.array([0, 0.5, 0])
    env = RS.env_rift()
    env.update(fog_near=400, fog_far=900, vignette=0.55, rift_amt=0.7)
    env['rift_dir'] = tuple(-fwd * 0.55 + np.array([0.35, 1.0, 0]))
    img = sh.R.render(tuple(eye), tuple(mc + np.array([0, 2.5, 0])), dyn, env, fov=60, t=1.0)
    im = Image.fromarray(img).convert('RGBA')
    # rounded-corner frame like the vanilla pack icons
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, S - 1, S - 1), radius=48, fill=255)
    out_im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    out_im.paste(im, (0, 0), mask)
    out_im.resize((256, 256), Image.LANCZOS).save(out)
    return out


if __name__ == '__main__':
    print(main(os.path.join(P.PREVIEW, 'pack_icon.png')))
