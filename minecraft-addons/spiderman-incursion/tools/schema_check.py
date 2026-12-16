"""Validate every pack JSON file against the community Bedrock JSON schemas
(github.com/Blockception/Minecraft-bedrock-json-schemas).

usage: python3 tools/schema_check.py <path-to-schemas-checkout>

The schemas reference each other by raw.githubusercontent URLs; those are
resolved to the local checkout so no network access is needed.
"""
import json
import os
import re
import sys

from jsonschema import Draft7Validator
from jsonschema.exceptions import best_match
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT7

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = 'https://raw.githubusercontent.com/Blockception/Minecraft-bedrock-json-schemas/main/'

# pack folder -> schema file (relative to the schema checkout)
RP_MAP = {
    'animations': 'resource/animations/actor_animation.json',
    'animation_controllers': 'resource/animation_controllers/animation_controller.json',
    'attachables': 'resource/attachables/attachables.json',
    'entity': 'resource/entity/entity.json',
    'models/entity': 'resource/models/entity/model_entity.json',
    'particles': 'resource/particles/particles.json',
    'render_controllers': 'resource/render_controllers/render_controllers.json',
    'fogs': 'resource/fog/fog.json',
}
RP_FILES = {
    'sounds/sound_definitions.json': 'resource/sounds/sound_definitions.json',
    'textures/item_texture.json': 'resource/textures/item_texture.json',
    'texts/languages.json': 'language/languages.json',
    'manifest.json': 'general/manifest.json',
}
BP_MAP = {
    'entities': 'behavior/entities/entities.json',
    'items': 'behavior/items/items.json',
    'recipes': 'behavior/recipes/recipes.json',
    'loot_tables': 'behavior/loot_tables/loot_tables.json',
    'spawn_rules': 'behavior/spawn_rules/spawn_rules.json',
}
BP_FILES = {'manifest.json': 'general/manifest.json'}


def strip_comments(t):
    return re.sub(r'^\s*//.*$', '', t, flags=re.M)


def main(schema_root):
    cache = {}

    def retrieve(uri):
        if not uri.startswith(URL):
            raise KeyError(uri)
        path = os.path.join(schema_root, uri[len(URL):].split('#')[0])
        if path not in cache:
            with open(path, encoding='utf-8') as f:
                cache[path] = Resource.from_contents(json.load(f), default_specification=DRAFT7)
        return cache[path]

    registry = Registry(retrieve=retrieve)
    problems = 0
    checked = 0

    def check(file, schema_rel):
        nonlocal problems, checked
        with open(file, encoding='utf-8') as f:
            data = json.loads(strip_comments(f.read()))
        schema = retrieve(URL + schema_rel).contents
        v = Draft7Validator(schema, registry=registry)
        errs = sorted(v.iter_errors(data), key=lambda e: list(e.path))
        checked += 1
        for e in errs[:8]:
            # oneOf/anyOf failures: report the most relevant sub-error instead
            while e.context:
                e = best_match(e.context)
            problems += 1
            where = '/'.join(str(p) for p in e.absolute_path)
            print(f'  {os.path.relpath(file, ROOT)}: {where}: {e.message[:300]}')

    for pack, dmap, fmap in (('RP', RP_MAP, RP_FILES), ('BP', BP_MAP, BP_FILES)):
        base = os.path.join(ROOT, 'packs', pack)
        for d, schema in dmap.items():
            full = os.path.join(base, d)
            for dirpath, _, files in os.walk(full):
                for fn in sorted(files):
                    if fn.endswith('.json'):
                        check(os.path.join(dirpath, fn), schema)
        for fn, schema in fmap.items():
            p = os.path.join(base, fn)
            if os.path.exists(p):
                check(p, schema)
    print(f'schema check: {checked} files, {problems} problems')
    return problems


if __name__ == '__main__':
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(2)
    sys.exit(1 if main(sys.argv[1]) else 0)
