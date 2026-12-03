"""Quick single-model compile + preview: python3 test_model.py minotaur"""
import importlib
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(__file__))
from modelkit import dump  # noqa: E402

name = sys.argv[1]
mod = importlib.import_module(f'creatures.{name}')
m = mod.model()
geo, img = m.compile()
out = os.environ.get('OUT', '/tmp/mc_preview')
rp = os.path.join(out, 'rp')
os.makedirs(os.path.join(rp, 'models/entity'), exist_ok=True)
os.makedirs(os.path.join(rp, 'textures/entity'), exist_ok=True)
os.makedirs(os.path.join(rp, 'entity'), exist_ok=True)
os.makedirs(os.path.join(rp, 'animations'), exist_ok=True)
dump(geo, os.path.join(rp, 'models/entity', f'{name}.geo.json'))
img.save(os.path.join(rp, 'textures/entity', f'{name}.png'))
anims = mod.animations() if hasattr(mod, 'animations') else {}
dump({'format_version': '1.8.0', 'animations': anims}, os.path.join(rp, 'animations', f'{name}.json'))
dump({'format_version': '1.10.0', 'minecraft:client_entity': {'description': {
    'identifier': f'mythic:{name}', 'geometry': {'default': m.identifier},
    'textures': {'default': f'textures/entity/{name}'},
    'animations': {k.split('.')[-1]: k for k in anims}}}}, os.path.join(rp, 'entity', f'{name}.json'))
print('texture', m.tex_w, 'x', m.tex_h, 'cubes', len(m._all_cubes()))
img.resize((img.width * 4, img.height * 4), 0).save(os.path.join(out, f'{name}_tex.png'))
subprocess.run(['node', os.path.join(os.path.dirname(__file__), 'preview/render.mjs'), rp, out, name], check=False)
