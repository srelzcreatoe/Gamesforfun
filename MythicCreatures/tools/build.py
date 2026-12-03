#!/usr/bin/env python3
"""Builds the Mythic Creatures behaviour + resource packs and the .mcaddon.

usage: python3 tools/build.py            (from MythicCreatures/)
"""
import importlib
import json
import os
import shutil
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

import common as C  # noqa: E402
from modelkit import dump  # noqa: E402

VERSION = [1, 0, 0]
MIN_ENGINE = [1, 21, 90]
SCRIPT_API = '2.0.0'
BP_UUID = '559ba467-b01b-4748-9438-33a4ae6f71b3'
BP_DATA_UUID = 'd706cc82-1e83-42fc-a25b-eb1ca183cd90'
BP_SCRIPT_UUID = '4b57905e-5bed-4c26-9937-915f454e2121'
RP_UUID = '1f00833a-f28c-4e3c-ad6f-078bd535083a'
RP_DATA_UUID = 'edb6b3cd-42af-4f1e-8e30-6163d0639bcb'

CREATURES = [
    'minotaur', 'basilisk', 'fallen_king', 'royal_guard', 'kraken', 'cyclops',
    'griffin', 'phoenix', 'wendigo', 'centaur', 'unicorn', 'projectiles',
]

BP = os.path.join(ROOT, 'packs', 'MythicCreatures_BP')
RP = os.path.join(ROOT, 'packs', 'MythicCreatures_RP')


def write_text(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', newline='\n') as f:
        f.write(text)


def manifests():
    desc = ('§6Mythic Creatures§r - Minotaur, Basilisk, Fallen King, Kraken, Cyclops, Griffin, '
            'Phoenix, Wendigo, Centaur & Unicorn with scripted boss AI. No experiments needed.')
    dump({
        'format_version': 2,
        'header': {
            'name': 'Mythic Creatures (Behavior)', 'description': desc,
            'uuid': BP_UUID, 'version': VERSION, 'min_engine_version': MIN_ENGINE,
        },
        'modules': [
            {'type': 'data', 'uuid': BP_DATA_UUID, 'version': VERSION},
            {'type': 'script', 'language': 'javascript', 'uuid': BP_SCRIPT_UUID, 'version': VERSION,
             'entry': 'scripts/main.js'},
        ],
        'dependencies': [
            {'uuid': RP_UUID, 'version': VERSION},
            {'module_name': '@minecraft/server', 'version': SCRIPT_API},
        ],
        'metadata': {'authors': ['Mythic Creatures'], 'product_type': 'addon'},
    }, os.path.join(BP, 'manifest.json'))
    dump({
        'format_version': 2,
        'header': {
            'name': 'Mythic Creatures (Resources)', 'description': desc,
            'uuid': RP_UUID, 'version': VERSION, 'min_engine_version': MIN_ENGINE,
        },
        'modules': [{'type': 'resources', 'uuid': RP_DATA_UUID, 'version': VERSION}],
        'dependencies': [{'uuid': BP_UUID, 'version': VERSION}],
        'metadata': {'authors': ['Mythic Creatures'], 'product_type': 'addon'},
    }, os.path.join(RP, 'manifest.json'))


def main():
    for d in (BP, RP):
        if os.path.isdir(d):
            shutil.rmtree(d)
    manifests()
    lang = ['## Mythic Creatures', 'pack.name=Mythic Creatures', 'pack.description=Mythical creatures and bosses', '']
    sounds = {'entity_sounds': {'entities': {}}}
    poses = {}
    anims_all = {}
    for name in CREATURES:
        mod = importlib.import_module(f'creatures.{name}')
        entries = mod.ENTITIES if hasattr(mod, 'ENTITIES') else [mod]
        for e in entries:
            build_entity(e, lang, sounds, poses, anims_all)
    dump(C.RENDER_CONTROLLERS, os.path.join(RP, 'render_controllers', 'mythic.render_controllers.json'))
    # empty one-shot animation the scripts play to cut off looping script animations
    dump({'format_version': '1.8.0', 'animations': {
        'animation.mythic.reset': {'animation_length': 0.05, 'bones': {}}}},
        os.path.join(RP, 'animations', 'common.animation.json'))

    import items
    items.build(BP, RP, lang)

    dump(sounds, os.path.join(RP, 'sounds.json'))
    write_text(os.path.join(RP, 'texts', 'en_US.lang'), '\n'.join(lang) + '\n')
    dump(['en_US'], os.path.join(RP, 'texts', 'languages.json'))
    write_text(os.path.join(BP, 'texts', 'en_US.lang'),
               'pack.name=Mythic Creatures\npack.description=Mythical creatures and bosses\n')
    dump(['en_US'], os.path.join(BP, 'texts', 'languages.json'))
    dump(poses, os.path.join(HERE, 'preview', 'poses.json'))

    # scripts
    src = os.path.join(ROOT, 'src', 'scripts')
    shutil.copytree(src, os.path.join(BP, 'scripts'))
    # pack icons
    for d in (BP, RP):
        icon = os.path.join(ROOT, 'docs', 'pack_icon.png')
        if os.path.exists(icon):
            shutil.copy(icon, os.path.join(d, 'pack_icon.png'))
    package()
    print('built', BP, RP)


def build_entity(e, lang, sounds, poses, anims_all):
    name = e.NAME
    if hasattr(e, 'model'):
        m = e.model()
        geo, img = m.compile()
        os.makedirs(os.path.join(RP, 'textures', 'entity', 'mythic'), exist_ok=True)
        dump(geo, os.path.join(RP, 'models', 'entity', f'{name}.geo.json'))
        img.save(os.path.join(RP, 'textures', 'entity', 'mythic', f'{name}.png'))
        for suffix, vm in (e.variants() if hasattr(e, 'variants') else []):
            vgeo, vimg = vm.compile(m.tex_w, m.tex_h)
            assert vgeo == geo, f'{name}: variant geometry differs'
            vimg.save(os.path.join(RP, 'textures', 'entity', 'mythic', f'{name}_{suffix}.png'))
    if hasattr(e, 'animations'):
        a = e.animations()
        anims_all.update(a)
        dump({'format_version': '1.8.0', 'animations': a}, os.path.join(RP, 'animations', f'{name}.animation.json'))
    if hasattr(e, 'controllers'):
        dump({'format_version': '1.10.0', 'animation_controllers': e.controllers()},
             os.path.join(RP, 'animation_controllers', f'{name}.animation_controllers.json'))
    if hasattr(e, 'client'):
        dump(e.client(), os.path.join(RP, 'entity', f'{name}.entity.json'))
    if hasattr(e, 'behavior'):
        dump(e.behavior(), os.path.join(BP, 'entities', f'{name}.json'))
    if hasattr(e, 'spawn_rules'):
        dump(e.spawn_rules(), os.path.join(BP, 'spawn_rules', f'{name}.json'))
    if hasattr(e, 'loot'):
        for lname, table in e.loot().items():
            dump(table, os.path.join(BP, 'loot_tables', 'entities', 'mythic', f'{lname}.json'))
    if hasattr(e, 'SOUNDS'):
        sounds['entity_sounds']['entities'][C.ident(name)] = e.SOUNDS
    if hasattr(e, 'LANG'):
        lang.append(f'entity.{C.ident(name)}.name={e.LANG["name"]}')
        if getattr(e, 'EGG', True):
            lang.append(f'item.spawn_egg.entity.{C.ident(name)}.name=Spawn {e.LANG["name"]}')
    if hasattr(e, 'POSES'):
        poses[name] = e.POSES


def package():
    dist = os.path.join(ROOT, 'dist')
    os.makedirs(dist, exist_ok=True)

    def add_dir(z, d, prefix):
        for base, _, files in os.walk(d):
            for f in sorted(files):
                full = os.path.join(base, f)
                rel = os.path.relpath(full, d)
                z.write(full, os.path.join(prefix, rel).replace(os.sep, '/'))

    with zipfile.ZipFile(os.path.join(dist, 'MythicCreatures.mcaddon'), 'w', zipfile.ZIP_DEFLATED) as z:
        add_dir(z, BP, 'MythicCreatures_BP')
        add_dir(z, RP, 'MythicCreatures_RP')
    for d, n in ((BP, 'MythicCreatures_BP.mcpack'), (RP, 'MythicCreatures_RP.mcpack')):
        with zipfile.ZipFile(os.path.join(dist, n), 'w', zipfile.ZIP_DEFLATED) as z:
            add_dir(z, d, '')


if __name__ == '__main__':
    only = sys.argv[1:]
    if only:
        CREATURES[:] = [c for c in CREATURES if c in only]
    main()
