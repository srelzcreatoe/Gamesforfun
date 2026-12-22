"""Static checks for the resource pack (the dedicated server only validates the behavior pack).

Verifies that every geometry, texture, animation, render controller, particle texture, sound file
and item icon referenced anywhere actually exists, that animated bones exist in the models that
use them, and that Molang expressions have balanced brackets.
"""
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP = os.path.join(ROOT, 'packs', 'RP')
BP = os.path.join(ROOT, 'packs', 'BP')
errors = []
warnings = []


def load(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def tex_exists(rel):
    if rel.startswith('textures/misc/') or rel.startswith('textures/ui/'):
        return True  # vanilla
    return any(os.path.exists(os.path.join(RP, rel + ext)) for ext in ('.png', '.tga'))


# --- parse everything
for path in glob.glob(os.path.join(ROOT, 'packs', '**', '*.json'), recursive=True):
    try:
        load(path)
    except Exception as e:  # noqa: BLE001
        errors.append(f'JSON parse {os.path.relpath(path, ROOT)}: {e}')

geos = {}
for path in glob.glob(os.path.join(RP, 'models', '**', '*.json'), recursive=True):
    for g in load(path)['minecraft:geometry']:
        geos[g['description']['identifier']] = {b['name'].lower() for b in g['bones']}

anims = {}
for path in glob.glob(os.path.join(RP, 'animations', '*.json')):
    anims.update(load(path)['animations'])

rcs = {}
for path in glob.glob(os.path.join(RP, 'render_controllers', '*.json')):
    rcs.update(load(path)['render_controllers'])
VANILLA_RC = {'controller.render.armor'}


def molang_ok(expr):
    if not isinstance(expr, str):
        return True
    depth = 0
    for ch in expr:
        depth += ch == '('
        depth -= ch == ')'
        if depth < 0:
            return False
    return depth == 0 and expr.count("'") % 2 == 0


def walk_molang(obj, where):
    if isinstance(obj, dict):
        for k, v in obj.items():
            walk_molang(v, f'{where}.{k}')
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            walk_molang(v, f'{where}[{i}]')
    elif isinstance(obj, str) and not molang_ok(obj):
        errors.append(f'Unbalanced Molang at {where}: {obj}')


for name, a in anims.items():
    walk_molang(a, name)

# --- client entities
bp_entities = {load(p)['minecraft:entity']['description']['identifier'] for p in glob.glob(os.path.join(BP, 'entities', '*.json'))}
# entity properties (script reads/writes them with getProperty/setProperty)
bp_props = set()
for _p in glob.glob(os.path.join(BP, 'entities', '*.json')):
    bp_props.update(load(_p)['minecraft:entity']['description'].get('properties', {}).keys())
rp_entities = set()
for path in glob.glob(os.path.join(RP, 'entity', '*.json')):
    d = load(path)['minecraft:client_entity']['description']
    ident = d['identifier']
    rp_entities.add(ident)
    for k, g in d.get('geometry', {}).items():
        if g not in geos:
            errors.append(f'{ident}: missing geometry {g}')
    for k, t in d.get('textures', {}).items():
        if not tex_exists(t):
            errors.append(f'{ident}: missing texture {t}')
    for rc in d.get('render_controllers', []):
        rc_name = rc if isinstance(rc, str) else list(rc.keys())[0]
        if rc_name not in rcs and rc_name not in VANILLA_RC:
            errors.append(f'{ident}: missing render controller {rc_name}')
    bones = set().union(*(geos.get(g, set()) for g in d.get('geometry', {}).values()))
    for short, full in d.get('animations', {}).items():
        if full.startswith('controller.'):
            continue
        if full not in anims:
            errors.append(f'{ident}: missing animation {full}')
            continue
        for bone in anims[full].get('bones', {}):
            if bone.lower() not in bones:
                errors.append(f'{ident}: animation {full} targets bone "{bone}" not in model')
    for entry in d.get('scripts', {}).get('animate', []):
        key = entry if isinstance(entry, str) else list(entry.keys())[0]
        if key not in d.get('animations', {}):
            errors.append(f'{ident}: animate references unknown short name {key}')
    walk_molang(d.get('scripts', {}), ident)
for ident in bp_entities - rp_entities:
    errors.append(f'{ident}: behavior entity has no client entity')
for ident in rp_entities - bp_entities:
    errors.append(f'{ident}: client entity has no behavior entity')

# --- player animations played from scripts must target player bones
PLAYER_BONES = {'body', 'head', 'rightarm', 'leftarm', 'rightleg', 'leftleg', 'waist', 'root'}
for name, a in anims.items():
    if name.startswith('animation.spidey.player.'):
        for bone in a.get('bones', {}):
            if bone.lower() not in PLAYER_BONES:
                errors.append(f'{name}: bone {bone} is not a player bone')
scripts = open(os.path.join(ROOT, 'packs', 'BP', 'scripts', 'main.js'), encoding='utf-8').read()
src = '\n'.join(open(p, encoding='utf-8').read() for p in sorted(glob.glob(os.path.join(ROOT, 'src', '*.ts'))))
for used in set(re.findall(r"animation\.spidey\.[a-z_.]*[a-z_]", scripts)):
    if used.endswith('.player'):
        continue  # template prefix: names are checked below
    if used not in anims:
        errors.append(f'script plays unknown animation {used}')
# every pose / act name the scripts can play (direct calls and the name tables they pick from)
ANIM_CTX = re.compile(r"\b(?:pose|repose|act)\(|RELEASES|GROUND =|AIR =|pick\(\[")
played = set()
for line in src.splitlines():
    if not ANIM_CTX.search(line):
        continue
    for w in re.findall(r"'([a-z_]+)'", line):
        if len(w) >= 3:
            played.add(w)
for w in sorted(played):
    if f'animation.spidey.player.{w}' not in anims:
        errors.append(f'script plays unknown player animation "{w}"')

# --- every animation needs at least one bone (Bedrock rejects the whole file otherwise)
for name, a in anims.items():
    if not a.get('bones') and not a.get('particle_effects') and not a.get('sound_effects'):
        errors.append(f'{name}: empty animation (no bones)')

# --- attachables
VANILLA_MATERIALS = {'armor', 'armor_enchanted', 'armor_leather', 'entity_alphatest', 'entity_alphatest_glint', 'entity',
                     'entity_emissive', 'entity_emissive_alpha', 'entity_alphablend'}
for path in glob.glob(os.path.join(RP, 'attachables', '*.json')):
    d = load(path)['minecraft:attachable']['description']
    ident = d['identifier']
    for g in d['geometry'].values():
        if g not in geos:
            errors.append(f'{ident}: missing geometry {g}')
    for t in d['textures'].values():
        if not tex_exists(t):
            errors.append(f'{ident}: missing texture {t}')
    for m in d.get('materials', {}).values():
        if m not in VANILLA_MATERIALS:
            errors.append(f'{ident}: unknown material {m}')
    for rc in d.get('render_controllers', []):
        rc_name = rc if isinstance(rc, str) else list(rc.keys())[0]
        if rc_name not in rcs and rc_name not in VANILLA_RC:
            errors.append(f'{ident}: missing render controller {rc_name}')
    bones = set().union(*(geos.get(g, set()) for g in d['geometry'].values()))
    for short, full in d.get('animations', {}).items():
        if full not in anims:
            errors.append(f'{ident}: missing animation {full}')
            continue
        for bone in anims[full].get('bones', {}):
            if bone.lower() not in bones:
                errors.append(f'{ident}: animation {full} targets bone "{bone}" not in model')
    for entry in d.get('scripts', {}).get('animate', []):
        key = entry if isinstance(entry, str) else list(entry.keys())[0]
        if key not in d.get('animations', {}):
            errors.append(f'{ident}: animate references unknown short name {key}')
    walk_molang(d.get('scripts', {}), ident)

# --- lang files: one key=value per line (a stray line break breaks the whole file)
for path in glob.glob(os.path.join(ROOT, 'packs', '*', 'texts', '*.lang')):
    for n, line in enumerate(open(path, encoding='utf-8').read().split('\n'), 1):
        t = line.strip()
        if t and not t.startswith('##') and '=' not in t:
            errors.append(f'{os.path.relpath(path, ROOT)} line {n}: not key=value: {t[:60]}')

# --- functions
if not os.path.exists(os.path.join(BP, 'functions', 'spidey', 'complete_all.mcfunction')):
    errors.append('missing function spidey/complete_all')

# --- every spidey: id in the scripts must be something real
bp_items = {load(p)['minecraft:item']['description']['identifier'] for p in glob.glob(os.path.join(BP, 'items', '*.json'))}
families = set()
for p in glob.glob(os.path.join(BP, 'entities', '*.json')):
    fam = load(p)['minecraft:entity'].get('components', {}).get('minecraft:type_family', {}).get('family', [])
    families.update(fam)
KEYS = {'spidey:data', 'spidey:hench', 'spidey:world', 'spidey:bomb', 'spidey:cine', 'spidey:bell', 'spidey:bell_dim', 'spidey:crash', 'spidey:expire', 'spidey:to', 'spidey:battleworld', 'spidey:echo',
        'spidey:stun', 'spidey:anim', 'spidey:shield', 'spidey:incursion_fog', 'spidey:home'}

# --- items & icons
item_tex = load(os.path.join(RP, 'textures', 'item_texture.json'))['texture_data']
for key, v in item_tex.items():
    if not tex_exists(v['textures']):
        errors.append(f'item_texture {key}: missing {v["textures"]}')
for path in glob.glob(os.path.join(BP, 'items', '*.json')):
    d = load(path)['minecraft:item']
    ic = d['components'].get('minecraft:icon')
    key = ic if isinstance(ic, str) else (ic or {}).get('textures', {}).get('default')
    if key not in item_tex:
        errors.append(f'{d["description"]["identifier"]}: icon {key} not in item_texture.json')

# --- particles, sounds, UI textures
for path in glob.glob(os.path.join(RP, 'particles', '*.json')):
    d = load(path)['particle_effect']
    t = d['description']['basic_render_parameters']['texture']
    if not tex_exists(t):
        errors.append(f'particle {d["description"]["identifier"]}: missing texture {t}')
    walk_molang(d['components'], d['description']['identifier'])
particle_ids = {load(p)['particle_effect']['description']['identifier'] for p in glob.glob(os.path.join(RP, 'particles', '*.json'))}
for used in set(re.findall(r"'(spidey:[a-z_]+)'", scripts)):
    pass
for used in set(re.findall(r"particle\([^,]+,\s*['\"](spidey:[a-z_]+)['\"]", scripts)) | set(re.findall(r"line\([^,]+,\s*['\"](spidey:[a-z_]+)['\"]", scripts)):
    if used not in particle_ids:
        errors.append(f'script spawns unknown particle {used}')
for p in re.findall(r"['\"](spidey:web_dot(?:_dark)?)['\"]", scripts):
    if p not in particle_ids:
        errors.append(f'unknown particle {p}')
sounds = load(os.path.join(RP, 'sounds', 'sound_definitions.json'))['sound_definitions']
for name, d in sounds.items():
    for s in d['sounds']:
        if not os.path.exists(os.path.join(RP, s['name'] + '.ogg')):
            errors.append(f'sound {name}: missing file {s["name"]}.ogg')
for used in set(re.findall(r"\b(?:sound|psound)\([^;]*?['\"](spidey\.[a-z_.]*[a-z_])['\"]", src)):
    if used not in sounds:
        errors.append(f'script plays unknown sound {used}')
for used in set(re.findall(r"playMusic\(['\"](spidey\.[a-z_.]+)['\"]", src)):
    if used not in sounds:
        errors.append(f'script plays unknown music {used}')
m = re.search(r"export type Track = ([^;]+);", src)
for t in re.findall(r"'([a-z_]+)'", m.group(1) if m else ''):
    if f'spidey.music.{t}' not in sounds:
        errors.append(f'music track spidey.music.{t} has no sound definition')
bp_events = {n for q in glob.glob(os.path.join(BP, 'entities', '*.json')) for n in load(q)['minecraft:entity'].get('events', {})}
for used in set(re.findall(r"['\"](spidey:[a-z_]+)['\"]", src)):
    if used in KEYS or used in bp_items or used in bp_entities or used in particle_ids or used in bp_props or used in bp_events:
        continue
    errors.append(f'script uses unknown id {used}')
for fam in set(re.findall(r"families: \[([^\]]+)\]", src)):
    for f in re.findall(r"'([a-z_]+)'", fam):
        if f not in families and f not in ('monster', 'inanimate'):
            errors.append(f'script queries unknown family {f}')
ui = json.dumps(load(os.path.join(RP, 'ui', 'server_form.json')))
for t in set(re.findall(r'"(textures/[a-z_/]+)"', ui)):
    if not tex_exists(t):
        errors.append(f'UI texture missing: {t}')
# JSON UI structure. The game rejects collection_name on anything but stack panels and grids, and
# collection_index on anything but buttons and toggles (both silently fall back to index 0).
ui_doc = load(os.path.join(RP, 'ui', 'server_form.json'))
VANILLA_TYPES = {'common.button': 'button', 'common.close_button': 'button', 'common.scrolling_panel': 'panel',
                 'common_dialogs.main_panel_no_buttons': 'panel', 'common.empty_panel': 'panel'}


def ui_type(name, body, seen=()):
    if isinstance(body, dict) and body.get('type'):
        return body['type']
    if '@' in name:
        base = name.split('@', 1)[1]
        if base in VANILLA_TYPES:
            return VANILLA_TYPES[base]
        if base.startswith('server_form.'):
            short = base.split('.', 1)[1]
            for k, v in ui_doc.items():
                if (k == short or k.startswith(short + '@')) and k not in seen:
                    return ui_type(k, v, seen + (k,))
    return None


def walk_ui(name, body, path):
    if not isinstance(body, dict):
        return
    t = ui_type(name, body)
    if 'collection_name' in body and t not in ('stack_panel', 'grid'):
        errors.append(f'UI {path}: collection_name on a {t} (only stack_panel/grid)')
    if 'collection_index' in body and t not in ('button', 'toggle'):
        errors.append(f'UI {path}: collection_index on a {t} (only button/toggle)')
    for c in body.get('controls', []):
        for k, v in c.items():
            walk_ui(k, v, f'{path}/{k}')


for k, v in ui_doc.items():
    if k != 'namespace':
        walk_ui(k, v, k)
msc = ui_doc.get('main_screen_content', {})
if msc.get('size') != ['100%', '100%']:
    errors.append('UI: main_screen_content must be full-screen, or the menus sized in % collapse to 0x0')
for t in set(re.findall(r"['\"](textures/spidey/[a-z_/]*[a-z_])['\"]", scripts)):
    if not tex_exists(t):
        errors.append(f'script references missing texture {t}')
for t in set(re.findall(r"ICON \+ '([a-z_]+)'", open(os.path.join(ROOT, 'src', 'ui.ts')).read())):
    if not tex_exists('textures/spidey/ui/icons/' + t):
        errors.append(f'menu icon missing: {t}')

print(f'geometries {len(geos)}, animations {len(anims)}, client entities {len(rp_entities)}, items {len(item_tex)}, '
      f'particles {len(particle_ids)}, sounds {len(sounds)}')
for w in warnings:
    print('WARN', w)
for e in errors:
    print('ERROR', e)
print('OK' if not errors else f'{len(errors)} error(s)')
sys.exit(1 if errors else 0)
