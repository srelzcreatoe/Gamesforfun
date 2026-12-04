"""Quick look: renders a contact sheet of the model from several angles (dev tool)."""
import sys, os, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
import stills


def sheet(out, shots, phase=1, W=640, H=400, kind='end', cols=3):
    w = stills.World(W, H, kind)
    w.set_phase(phase)
    gy = w.ground(0, 0)
    pos = np.array([0.0, gy, 0.0])
    imgs = []
    for anim, eye, tgt, yaw in shots:
        dyn, mats = w.hydra_mesh_w(pos, yaw, anim, 1.0)
        img = w.R.render(tuple(np.array(eye) + [0, gy, 0]), tuple(np.array(tgt) + [0, gy, 0]), dyn, w.env, fov=50, t=1.0)
        imgs.append(Image.fromarray(img))
    rows = (len(imgs) + cols - 1) // cols
    S = Image.new('RGB', (W * cols, H * rows))
    for i, im in enumerate(imgs):
        S.paste(im, ((i % cols) * W, (i // cols) * H))
    S.save(out)


if __name__ == '__main__':
    out = sys.argv[1]
    ph = int(sys.argv[2]) if len(sys.argv) > 2 else 1
    roar = [('ground', 0.0, 1), ('roar', 1.6, 1)]
    idle = [('ground', 0.0, 1)]
    shots = [
        (idle, (0, 9, -42), (0, 11, 0), 0),
        (roar, (-30, 7, -36), (0, 12, 0), 0),
        (idle, (-44, 10, 0), (0, 10, 0), 0),
        (roar, (-6, 15, -24), (0, 15, -10), 0),
        (roar, (8, 13, -21), (6, 15, -9), 0),
        (idle, (24, 26, 30), (0, 10, 0), 0),
    ]
    sheet(out, shots, ph)
