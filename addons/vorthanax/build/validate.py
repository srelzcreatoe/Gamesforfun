"""Validate every pack JSON against the Blockception Bedrock JSON schemas, then
run cross-reference checks (bones, animations, textures, particles, sounds...)."""
import json, os, re, sys, glob
import paths as P
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT7
import jsonschema

SCH = P.SCHEMAS
PREFIX = 'https://raw.githubusercontent.com/Blockception/Minecraft-bedrock-json-schemas/main/'
OUT = P.OUT
BP, RP = f'{OUT}/Vorthanax_BP', f'{OUT}/Vorthanax_RP'


def load_local(uri):
    path = uri
    if uri.startswith(PREFIX):
        path = os.path.join(SCH, uri[len(PREFIX):])
    elif uri.startswith('file://'):
        path = uri[7:]
    path = path.split('#')[0]
    with open(path) as f:
        return json.load(f)


def retrieve(uri):
    return Resource.from_contents(load_local(uri), default_specification=DRAFT7)


registry = Registry(retrieve=retrieve)

MAP = [
    (f'{BP}/manifest.json', 'general/manifest.json'),
    (f'{RP}/manifest.json', 'general/manifest.json'),
    (f'{BP}/entities/*.json', 'behavior/entities/entities.json'),
    (f'{BP}/items/*.json', 'behavior/items/items.json'),
    (f'{BP}/recipes/*.json', 'behavior/recipes/recipes.json'),
    (f'{RP}/entity/*.json', 'resource/entity/entity.json'),
    (f'{RP}/animations/*.json', 'resource/animations/actor_animation.json'),
    (f'{RP}/animation_controllers/*.json', 'resource/animation_controllers/animation_controller.json'),
    (f'{RP}/render_controllers/*.json', 'resource/render_controllers/render_controllers.json'),
    (f'{RP}/attachables/*.json', 'resource/attachables/attachables.json'),
    (f'{RP}/models/entity/*.json', 'resource/models/entity/model_entity.json'),
    (f'{RP}/particles/*.json', 'resource/particles/particles.json'),
    (f'{RP}/sounds/sound_definitions.json', 'resource/sounds/sound_definitions.json'),
    (f'{RP}/textures/item_texture.json', 'resource/textures/item_texture.json'),
    (f'{RP}/textures/terrain_texture.json', 'resource/textures/terrain_texture.json'),
    (f'{RP}/textures/flipbook_textures.json', 'resource/textures/flipbook_textures.json'),
    (f'{RP}/blocks.json', 'resource/blocks.json'),
    (f'{RP}/biomes/*.json', 'resource/biomes/biomes.json'),
    (f'{RP}/fogs/*.json', 'resource/fog/fog.json'),
    (f'{RP}/ui/*.json', 'resource/ui/ui.json'),
    (f'{BP}/blocks/*.json', 'behavior/blocks/blocks.json'),
    (f'{BP}/dimensions/*.json', 'behavior/dimensions/dimensions.json'),
    (f'{BP}/loot_tables/**/*.json', 'behavior/loot_tables/loot_tables.json'),
]


def schema_check():
    bad = 0
    n = 0
    for pat, sch in MAP:
        schema = load_local(os.path.join(SCH, sch))
        uri = PREFIX + sch
        v = jsonschema.validators.validator_for(schema)(schema, registry=registry.with_resource(uri, Resource.from_contents(schema, default_specification=DRAFT7)))
        v = jsonschema.Draft7Validator({"$ref": uri}, registry=registry)
        for f in sorted(glob.glob(pat, recursive=True)):
            n += 1
            data = json.load(open(f))
            errs = sorted(v.iter_errors(data), key=lambda e: list(e.path))
            if errs:
                bad += 1
                print(f'SCHEMA x {os.path.relpath(f, OUT)}')
                for e in errs[:6]:
                    print('     ', '/'.join(map(str, e.absolute_path))[:120], '->', e.message[:220])
    print(f'schema: {n} files checked, {bad} with issues')
    return bad


def xref():
    problems = []
    geo = {}
    for f in glob.glob(f'{RP}/models/entity/*.json'):
        for g in json.load(open(f))['minecraft:geometry']:
            geo[g['description']['identifier']] = {b['name'] for b in g['bones']}
            locs = set()
            for b in g['bones']:
                locs |= set(b.get('locators', {}).keys())
            geo[g['description']['identifier'] + '#loc'] = locs
    anims = {}
    for f in glob.glob(f'{RP}/animations/*.json'):
        anims.update(json.load(open(f))['animations'])
    ctrls = {}
    for f in glob.glob(f'{RP}/animation_controllers/*.json'):
        ctrls.update(json.load(open(f))['animation_controllers'])
    rcs = {}
    for f in glob.glob(f'{RP}/render_controllers/*.json'):
        rcs.update(json.load(open(f))['render_controllers'])
    parts = {}
    for f in glob.glob(f'{RP}/particles/*.json'):
        d = json.load(open(f))['particle_effect']
        parts[d['description']['identifier']] = d
        tex = d['description']['basic_render_parameters']['texture']
        if not os.path.exists(f'{RP}/{tex}.png'):
            problems.append(f'particle texture missing {tex}')
    sounds = json.load(open(f'{RP}/sounds/sound_definitions.json'))['sound_definitions']
    for f in glob.glob(f'{RP}/entity/*.json'):
        d = json.load(open(f))['minecraft:client_entity']['description']
        ident = d['identifier']
        for k, t in d.get('textures', {}).items():
            if not os.path.exists(f'{RP}/{t}.png'):
                problems.append(f'{ident}: texture missing {t}')
        g = d['geometry']['default']
        if g not in geo:
            problems.append(f'{ident}: geometry missing {g}')
            continue
        bones = geo[g]
        locs = geo[g + '#loc']
        for short, full in d.get('animations', {}).items():
            if full.startswith('animation.'):
                if full not in anims and not full.startswith('animation.armor'):
                    problems.append(f'{ident}: animation missing {full}')
                    continue
                for b in anims.get(full, {}).get('bones', {}):
                    if b not in bones:
                        problems.append(f'{ident}: {full} animates missing bone {b}')
                for t, pe in anims.get(full, {}).get('particle_effects', {}).items():
                    for p in (pe if isinstance(pe, list) else [pe]):
                        if p['effect'] not in d.get('particle_effects', {}):
                            problems.append(f'{ident}: {full} uses undeclared particle {p["effect"]}')
                        if 'locator' in p and p['locator'] not in locs:
                            problems.append(f'{ident}: locator missing {p["locator"]}')
                for t, se in anims.get(full, {}).get('sound_effects', {}).items():
                    if se['effect'] not in d.get('sound_effects', {}):
                        problems.append(f'{ident}: {full} uses undeclared sound {se["effect"]}')
            elif full.startswith('controller.'):
                if full not in ctrls:
                    problems.append(f'{ident}: controller missing {full}')
                    continue
                for sn, st in ctrls[full]['states'].items():
                    for a in st.get('animations', []):
                        a = a if isinstance(a, str) else list(a)[0]
                        if a not in d['animations']:
                            problems.append(f'{ident}: controller state {sn} uses unknown anim {a}')
                    for tr in st.get('transitions', []):
                        for k in tr:
                            if k not in ctrls[full]['states']:
                                problems.append(f'{ident}: transition to unknown state {k}')
        for a in d.get('scripts', {}).get('animate', []):
            a = a if isinstance(a, str) else list(a)[0]
            if a not in d.get('animations', {}):
                problems.append(f'{ident}: animate unknown {a}')
        for rc in d.get('render_controllers', []):
            rc = rc if isinstance(rc, str) else list(rc)[0]
            if rc not in rcs:
                problems.append(f'{ident}: render controller missing {rc}')
            else:
                txt = json.dumps(rcs[rc])
                for m in re.findall(r'Texture\.([a-z0-9_]+)', txt):
                    if m not in d['textures']:
                        problems.append(f'{ident}: RC uses Texture.{m} not declared')
        for k, p in d.get('particle_effects', {}).items():
            if p not in parts:
                problems.append(f'{ident}: particle {p} not defined')
        for k, s in d.get('sound_effects', {}).items():
            if s not in sounds:
                problems.append(f'{ident}: sound {s} not defined')
    # behavior entity <-> client entity
    bp_ids = {json.load(open(f))['minecraft:entity']['description']['identifier'] for f in glob.glob(f'{BP}/entities/*.json')}
    rp_ids = {json.load(open(f))['minecraft:client_entity']['description']['identifier'] for f in glob.glob(f'{RP}/entity/*.json')}
    if bp_ids != rp_ids:
        problems.append(f'entity id mismatch {bp_ids ^ rp_ids}')
    # items: icons + attachables
    itex = json.load(open(f'{RP}/textures/item_texture.json'))['texture_data']
    for f in glob.glob(f'{BP}/items/*.json'):
        it = json.load(open(f))['minecraft:item']
        icon = it['components']['minecraft:icon']['textures']['default']
        if icon not in itex:
            problems.append(f'item icon {icon} missing from item_texture.json')
        elif not os.path.exists(f"{RP}/{itex[icon]['textures']}.png"):
            problems.append(f'item icon png missing {icon}')
    for f in glob.glob(f'{RP}/attachables/*.json'):
        d = json.load(open(f))['minecraft:attachable']['description']
        if d['geometry']['default'] not in geo:
            problems.append(f'attachable geometry missing {d["geometry"]["default"]}')
        if not os.path.exists(f"{RP}/{d['textures']['default']}.png"):
            problems.append('attachable texture missing')
    known_items = {json.load(open(f))['minecraft:item']['description']['identifier'] for f in glob.glob(f'{BP}/items/*.json')}
    # ---- blocks: textures, geometry, loot
    ttex = json.load(open(f'{RP}/textures/terrain_texture.json'))['texture_data']
    for k, v in ttex.items():
        t = v['textures'] if isinstance(v['textures'], str) else v['textures'][0]
        if not os.path.exists(f'{RP}/{t}.png'):
            problems.append(f'terrain texture png missing {t}')
    block_geo = set()
    for f in glob.glob(f'{RP}/models/blocks/*.json'):
        for g in json.load(open(f))['minecraft:geometry']:
            block_geo.add(g['description']['identifier'])
    block_ids = set()
    for f in glob.glob(f'{BP}/blocks/*.json'):
        b = json.load(open(f))['minecraft:block']
        block_ids.add(b['description']['identifier'])
        comps = [b['components']] + [p['components'] for p in b.get('permutations', [])]
        for c in comps:
            for face, mi in c.get('minecraft:material_instances', {}).items():
                if mi['texture'] not in ttex:
                    problems.append(f"{b['description']['identifier']}: texture {mi['texture']} not in terrain_texture")
            g = c.get('minecraft:geometry')
            g = g if isinstance(g, str) or g is None else g.get('identifier')
            if g and not g.startswith('minecraft:') and g not in block_geo:
                problems.append(f"{b['description']['identifier']}: geometry {g} missing")
            lt = c.get('minecraft:loot')
            if lt and not os.path.exists(f'{BP}/{lt}'):
                problems.append(f"{b['description']['identifier']}: loot table {lt} missing")
    known_items |= block_ids
    for f in glob.glob(f'{BP}/recipes/*.json'):
        r = json.load(open(f))
        body = list(v for k, v in r.items() if k.startswith('minecraft:recipe'))[0]
        txt = json.dumps({k: v for k, v in body.items() if k != 'description'})
        for m in re.findall(r'"(vorthanax:[a-z_]+)"', txt):
            if m not in known_items:
                problems.append(f'recipe {os.path.basename(f)} refs unknown item {m}')
    for f in glob.glob(f'{BP}/loot_tables/**/*.json', recursive=True):
        for m in re.findall(r'"name": "(vorthanax:[a-z_]+)"', open(f).read()):
            if m not in known_items:
                problems.append(f'loot table {os.path.basename(f)} drops unknown {m}')
    blocks_json = json.load(open(f'{RP}/blocks.json'))
    for b in block_ids:
        if b not in blocks_json:
            problems.append(f'blocks.json has no entry for {b}')
    # ---- structures only use blocks that exist
    import nbt
    for f in glob.glob(f'{BP}/structures/**/*.mcstructure', recursive=True):
        d = nbt.loads(open(f, 'rb').read())
        for e in d['structure']['palette']['default']['block_palette']:
            n = e['name']
            if n.startswith('vorthanax:') and n not in block_ids:
                problems.append(f'{os.path.basename(f)} uses unknown block {n}')
    # ---- realms fit inside their dimension height
    dims = {json.load(open(f))['minecraft:dimension']['description']['identifier']: json.load(open(f))['minecraft:dimension']['components']
            for f in glob.glob(f'{BP}/dimensions/*.json')}
    for ident, c in dims.items():
        h = c['minecraft:dimension_height']
        if h['min_y'] % 16 or h['height_range'] % 16:
            problems.append(f'{ident}: dimension height must be a multiple of 16')
    sizes = {}
    for df in glob.glob(f'{BP}/scripts/realm*_data.js'):   # realm_data.js (Rift + Abyss), realm2_data.js (Tidewake + Glowscar)
        for m in re.finditer(r'STRUCTS\d* = (\{.*?\});', open(df).read()):
            sizes.update(json.loads(m.group(1)))
    lib = open(f'{BP}/scripts/lib.js').read()
    for m in re.finditer(r'struct: "([a-z_0-9]+)", origin: \{ x: (-?\d+), y: (-?\d+), z: (-?\d+) \}', lib):
        name, y = m.group(1), int(m.group(3))
        if name not in sizes:
            problems.append(f'SITES uses unknown structure {name}')
        elif y + sizes[name][1] > 256 or y < 0:
            problems.append(f'site {name} leaves the dimension (y {y}..{y + sizes[name][1]})')
    for name, sz in sizes.items():
        if sz[0] > 64 or sz[2] > 64:
            problems.append(f'structure {name} wider than 64 blocks')
    # ---- every script: particle / entity / item / block ids and sound events
    known_any = set(parts) | bp_ids | known_items | block_ids | set(dims)
    for ef in glob.glob(f'{BP}/entities/*.json'):   # entity events the scripts trigger
        ent = json.load(open(ef))['minecraft:entity']
        known_any |= set(ent.get('events', {})) | set(ent['description'].get('properties', {}))
    for jf in glob.glob(f'{BP}/scripts/*.js'):
        js = open(jf).read()
        base = os.path.basename(jf)
        ids = set(re.findall(r'`\$\{NS\}:([a-z_]+)`', js))
        for expr in re.findall(r'`\$\{NS\}:\$\{([^}]*)\}`', js):
            ids |= set(re.findall(r'"([a-z_]+)"', expr))
        for m in re.findall(r'`\$\{NS\}:\$\{[^}]*\}(_[a-z_]+)`', js):
            pass
        for blk in re.findall(r'fx: \{([^}]*)\}', js, re.S):
            ids |= set(re.findall(r'"([a-z_]+)"', blk))
        for blk in re.findall(r'ambient: "([a-z_]+)"', js):
            ids.add(blk)
        ids |= set(m for m in re.findall(r'"vorthanax:([a-z_]+)"', js))
        ids -= set(re.findall(r'scriptevent vorthanax:([a-z_]+)', js))   # /scriptevent message ids, not content ids
        for m in ids:
            if m.startswith(('make_', 'size_', 'tsize_')) or m in ('mode', 'action', 'phase', 'variant', 'growth', 'crack',
                                                                  'vorthanax', 'pyrathrax', 'gorgauth'):
                continue
            if f'vorthanax:{m}' not in known_any and not m.endswith('_'):
                problems.append(f'{base} uses unknown id vorthanax:{m}')
        for m in set(re.findall(r'"(vorthanax\.[a-z_.]+)"', js)):
            if m not in sounds:
                problems.append(f'{base} uses unknown sound {m}')
    # functions: every /scriptevent they send has a script listening for it
    alljs = '\n'.join(open(f).read() for f in glob.glob(f'{BP}/scripts/*.js'))
    for f in glob.glob(f'{BP}/functions/**/*.mcfunction', recursive=True):
        for m in re.findall(r'^\s*scriptevent (vorthanax:[a-z_]+)', open(f).read(), re.M):
            if f'"{m}"' not in alljs and '`${NS}:' + m.split(':')[1] + '`' not in alljs:
                problems.append(f'{os.path.basename(f)} sends {m} but no script listens for it')
    # the realm key rifts use "<fx>_small"
    for fx in ('rift_small', 'ember_rift_small', 'vortex', 'ember_vortex'):
        if f'vorthanax:{fx}' not in parts:
            problems.append(f'particle vorthanax:{fx} missing')
    # custom sound files exist
    for ev_name, ev_d in sounds.items():
        for snd in ev_d.get('sounds', []):
            n = snd['name'] if isinstance(snd, dict) else snd
            if n.startswith('sounds/vorthanax/') and not os.path.exists(f'{RP}/{n}.ogg'):
                problems.append(f'{ev_name}: sound file {n}.ogg missing')
    # HUD overlay textures
    hud = open(f'{RP}/ui/hud_screen.json').read()
    for th in re.findall(r'"\$vtx_theme": "([a-z]+)"', hud):
        for part in ('aura', 'rage', 'fill', 'back', 'frame'):
            if not os.path.exists(f'{RP}/textures/ui/vorthanax/bossbar_{part}_{th}.png'):
                problems.append(f'boss bar texture missing {part}_{th}')
    js = open(f'{BP}/scripts/main.js').read()
    ev = json.load(open(f'{BP}/entities/vorthanax_ender_hydra.json'))['minecraft:entity']['events']
    for m in set(re.findall(r'`\$\{NS\}:(make_[a-z_]+)`', js)):
        if f'vorthanax:{m}' not in ev:
            problems.append(f'script triggers unknown event {m}')
    hev = json.load(open(f'{BP}/entities/vorthanax_hitbox.json'))['minecraft:entity']['events']
    pose = open(f'{BP}/scripts/pose_data.js').read()
    sets = json.loads(re.search(r'export const PART_SETS = (\{.*?\});\n', pose).group(1))
    for key, pj in sets.items():
        for p in pj:
            if f'vorthanax:size_{p["cls"]}' not in hev:
                problems.append(f'hitbox size event missing for class {p["cls"]} ({key})')
    # sound files exist in vanilla
    van = json.load(open(P.VANILLA + '/resource_pack/sounds/sound_definitions.json')) if False else None
    print('xref problems:', len(problems))
    for p in problems:
        print('  -', p)
    return len(problems)


def anim_check():
    """the client refuses catmullrom on keyframes that hold Molang ("Precomputed cubic interpolation requires
    keyframes have constant data"): any channel with a string value must be all-linear"""
    bad = []
    for f in sorted(glob.glob(f'{RP}/animations/*.json')):
        for an, a in json.load(open(f)).get('animations', {}).items():
            for bone, chans in (a.get('bones') or {}).items():
                for ch, kfs in chans.items():
                    if not isinstance(kfs, dict):
                        continue
                    vals = [v for v in kfs.values()]
                    flat = []
                    cat = False
                    for v in vals:
                        if isinstance(v, dict):
                            cat |= v.get('lerp_mode') == 'catmullrom'
                            for k in ('pre', 'post'):
                                x = v.get(k)
                                flat += x if isinstance(x, list) else [x]
                        else:
                            flat += v if isinstance(v, list) else [v]
                    if cat and any(isinstance(x, str) for x in flat):
                        bad.append(f'{os.path.basename(f)} {an} {bone}.{ch}')
    print('catmullrom-with-molang channels:', len(bad))
    for b in bad[:20]:
        print('  -', b)
    return len(bad)


if __name__ == '__main__':
    a = schema_check()
    b = xref()
    c = anim_check()
    sys.exit(1 if (a or b or c) else 0)
