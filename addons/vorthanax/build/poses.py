import sys, os, numpy as np
from PIL import Image
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import view, hydra_model, paint, anims
from geo import bone_matrices
from molang import pose_from_anims
from render import Renderer, model_mesh, world_matrix

M = hydra_model.build(); M.pack()
phase = 1
tex = paint.paint_model(M, (phase,))
A = anims.build_all()
R = Renderer(640, 360)
R.load_texture(0, tex[phase]); R.load_texture(1, view.checker()); R.add_static(view.ground_data())
env = view.studio_env(); env.update(sun=(-0.4, 0.8, -0.5), sun_col=(1.3, 1.25, 1.2), amb_top=(0.6, 0.58, 0.68), amb_bot=(0.3, 0.28, 0.34))

def shot(names_times, eye, tgt, y=0.0, lt=0.0):
    pose = pose_from_anims([(A['base'], lt)] + [(A[n], t) for n, t in names_times], {'Q': {'life_time': lt}})
    dyn = model_mesh(M, bone_matrices(M, pose), world_matrix((0, y, 0), 0, view.SCALE))
    return Image.fromarray(R.render(eye, tgt, dyn, env, fov=55))

spec = sys.argv[1:] or ['fly:0', 'fly:0.35', 'hover:0.3', 'ground:0', 'dive:0', 'ground:0+roar:1.6']
ims = []
for sp in spec:
    parts = [p.split(':') for p in sp.split('+')]
    nt = [(n, float(t)) for n, t in parts]
    air = any(n in ('fly', 'hover', 'dive') for n, _ in nt)
    y = 8 if air else 0
    cam = sys.argv[0]
    cams = {'q': ((-30, 14 + y * 0.6, -28), (0, 6 + y, 0)), 's': ((-48, 7 + y, 2), (0, 6 + y, 2)), 'b': ((26, 22 + y, 36), (0, 7 + y, 0))}
    ck = os.environ.get('CAM', 'q')
    ims.append(shot(nt, *cams[ck], y=y))
cols = 3
rows = (len(ims) + cols - 1) // cols
sheet = Image.new('RGB', (640 * cols, 360 * rows))
for i, im in enumerate(ims):
    sheet.paste(im, ((i % cols) * 640, (i // cols) * 360))
sheet.save('/tmp/poses.png')
print('ok')
