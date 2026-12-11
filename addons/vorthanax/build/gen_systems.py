"""Shared gameplay systems: the Vorthanax Codex item (icon, recipe, lang), the test-kit function, the boss icons
for the locator bar, two menu icons, and systems_data.js - the data the codex and the kit read at runtime
(every recipe of the pack written out, item names, the add-on's gear, the bosses' health), all taken from the
files the earlier slices have just written. Runs LAST in gen_pack.SLICES so it sees every item and recipe.

The scripts themselves live in pack_src/scripts: portals.js, codex.js, kit.js, waypoints.js, realm_time.js,
arena_guard.js, realm_spawns.js.

build(BP, RP) -> {'lang', 'sounds', 'item_textures', 'terrain_textures'}"""
import glob, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
from gen_world import W

NS = 'vorthanax'

# ------------------------------------------------------------------------------------------------ pixel art
# 16 x 16 maps: '.' clear, every other character a colour of the map's palette. Maps given as 8-character
# halves are mirrored into full rows (faces stay symmetric).
CODEX_ICON = {
    'rows': ["................",
             "..kkkkkkkkkkk...",
             "..kdhhhhhhhhkk..",
             "..kdgccccccgkpk.",
             "..kdcccggccckpk.",
             "..kdccgeegccksk.",
             "..kdcgewmegckpk.",
             "..kdcgemmegckpk.",
             "..kdccgeegcckpk.",
             "..kdcccggcccksk.",
             "..kdcccccccckpk.",
             "..kdcccccccckpk.",
             "..kdgddddddgkpk.",
             "..kkkkkkkkkkkpk.",
             "...kppppppppssk.",
             "....kkkkkkkkkkk."],
    'pal': {'k': (34, 16, 40), 'd': (70, 30, 86), 'c': (112, 50, 142), 'h': (156, 88, 188), 'p': (238, 230, 212),
            's': (196, 184, 164), 'g': (230, 184, 72), 'e': (110, 232, 255), 'w': (255, 255, 255), 'm': (214, 80, 226)},
}
HEADS = {
    # Vorthanax: void-purple hydra head, swept-back horns, magenta eyes
    'vorthanax': {
        'half': ["........", ".h......", ".hH.....", "..hH....", "..khHkkk", "..kpplll", ".kpplppp", "hkpppppp",
                 "hkkkkppp", ".kpeekpp", ".kpwekpp", "..kpdddd", "..kddkdd", "...kwdwd", "....kkkk", "........"],
        'pal': {'k': (24, 10, 32), 'd': (62, 24, 96), 'p': (112, 46, 172), 'l': (180, 116, 240), 'e': (255, 92, 226),
                'w': (255, 236, 255), 'H': (132, 112, 152), 'h': (70, 56, 84)}},
    # Pyrathrax, the Caldera Hydra: its boxy red-brown head from the front - two obsidian horns, the brow plate's
    # ember rim, white-hot eyes and a magma-lit row of teeth (colours from py_paint)
    'pyrathrax': {
        'half': [".h......", ".Hh.....", "..Hh....", "..kHh...", ".kkkkkkk", ".kgygggg", "kplllllp", "kpdddpdd",
                 "kpdewdpp", "kppddppp", "kpppplll", "kmmmmmmm", "ktmttmtt", "kdpppppp", ".kdddddd", "..kkkkkk"],
        'pal': {'k': (20, 10, 8), 'H': (42, 37, 48), 'h': (81, 71, 90), 'd': (52, 30, 22), 'p': (86, 50, 37),
                'l': (112, 70, 52), 'g': (236, 102, 18), 'y': (255, 194, 82), 'e': (255, 232, 154),
                'w': (255, 251, 230), 'm': (204, 66, 10), 't': (218, 204, 168)}},
    # Gorgauth: a block of basalt with lava seams, burning eyes and a glowing maw
    'gorgauth': {
        'half': ["........", "..kkkkkk", ".kRrRRRR", ".kRRRrRR", "kRRRRRLR", "kRRRRRRL", "kRkkkRRR", "kRkYYkRR",
                 "kRRkkRRR", "kRRRRRLL", "kRLRRRRR", "kRRkOOOO", ".kRkOOOO", ".kRRkkkk", "..kkkkkk", "........"],
        'pal': {'k': (20, 14, 12), 'R': (80, 70, 66), 'r': (116, 104, 98), 'L': (255, 122, 32), 'Y': (255, 222, 84),
                'O': (255, 92, 22)}},
    # Cinderwake: a teal sea-serpent head with coral fins and pale glowing eyes
    'cinderwake': {
        'half': ["........", ".......k", "......kT", ".kk..kTt", ".kFk.kTT", "..kFkTTT", "..kFTTTT", "..kTTeeT",
                 "..kTTewT", "..kTTTTT", "...kTTcc", "...kTcwc", "....kTcc", ".....kkk", "........", "........"],
        'pal': {'k': (8, 30, 40), 'T': (40, 172, 192), 't': (124, 232, 238), 'F': (255, 122, 98), 'e': (90, 240, 255),
                'w': (255, 255, 255), 'c': (14, 62, 74)}},
    # Skarnox: a charcoal tyrant's head crowned with fission crystals, green eyes and glowing fissures
    'skarnox': {
        'half': ["..g....g", "..G...kG", "..kG.kSG", "...kkSSS", "..kSSSSS", ".kSSSSSS", ".kSkkSSS", ".kSkEESS",
                 ".kSSkkSS", ".kSSSSSS", ".kSFSSSS", "..kSSFFF", "..kSkwkw", "...kSSSS", "....kkkk", "........"],
        'pal': {'k': (12, 20, 14), 'S': (56, 68, 60), 'g': (196, 255, 148), 'G': (124, 232, 60), 'E': (184, 255, 84),
                'F': (124, 232, 60), 'w': (232, 240, 212)}},
}
UI_ICONS = {
    'portal': {
        'rows': ["................", "..kkkkkkkkkkkk..", "..kvvvvvvvvvvk..", "..kvppppppppvk..", "..kvpllpppppvk..",
                 "..kvplwlppppvk..", "..kvpplppplpvk..", "..kvppppplwlvk..", "..kvpppppplpvk..", "..kvpplpppppvk..",
                 "..kvplwlppppvk..", "..kvpplpppppvk..", "..kvppppppppvk..", "..kvvvvvvvvvvk..", "..kkkkkkkkkkkk..",
                 "................"],
        'pal': {'k': (16, 8, 24), 'v': (70, 60, 96), 'p': (122, 52, 200), 'l': (200, 140, 255), 'w': (255, 244, 255)}},
    'kit': {
        'rows': ["................", "................", "..kkkkkkkkkkkk..", "..kllllllllllk..", "..kppppppppppk..",
                 "..kppppggppppk..", "..kddddggddddk..", "..kkkkkggkkkkk..", "..kppppggppppk..", "..kppppppppppk..",
                 "..kppppppppppk..", "..kppppppppppk..", "..kddddddddddk..", "..kkkkkkkkkkkk..", "................",
                 "................"],
        'pal': {'k': (16, 8, 24), 'l': (200, 140, 255), 'p': (150, 70, 200), 'd': (100, 40, 140), 'g': (226, 176, 64)}},
}


def _rows(spec):
    rows = spec.get('rows') or [h + h[::-1] for h in spec['half']]
    assert len(rows) == 16 and all(len(r) == 16 for r in rows), rows
    return rows


def draw(spec):
    img = Image.new('RGBA', (16, 16), (0, 0, 0, 0))
    px = img.load()
    for y, row in enumerate(_rows(spec)):
        for x, ch in enumerate(row):
            if ch != '.':
                px[x, y] = spec['pal'][ch] + (255,)
    return img


# ------------------------------------------------------------------------------------------------ data
VANILLA_NAMES = {'ender_eye': 'Eye of Ender', 'redstone_block': 'Block of Redstone', 'netherite_ingot': 'Netherite Ingot',
                 'heart_of_the_sea': 'Heart of the Sea', 'goat_horn': 'Goat Horn'}


def _lang():
    """the lang entries gen_pack has gathered so far (its own table plus every earlier slice's)"""
    out = {}
    for m in list(sys.modules.values()):
        if m is not None and hasattr(m, 'SLICES') and hasattr(m, 'EXTRA_LANG') and hasattr(m, 'LANG'):
            out.update(m.LANG)
            out.update(m.EXTRA_LANG)
    return out


def name_of(ident, lang):
    for k in (f'item.{ident}.name', f'tile.{ident}.name'):
        if k in lang:
            return lang[k]
    n = ident.split(':')[1]
    return VANILLA_NAMES.get(n) or ' '.join(w.capitalize() for w in n.split('_'))


def _item(v):
    return v.get('item') if isinstance(v, dict) else v


def recipes(BP):
    out = {}
    for f in sorted(glob.glob(f'{BP}/recipes/*.json')):
        r = json.load(open(f))
        kind = next(k for k in r if k.startswith('minecraft:recipe'))
        b = r[kind]
        res = b['result'] if isinstance(b['result'], dict) else b['result'][0]
        e = {'n': res.get('count', 1)}
        if kind == 'minecraft:recipe_shapeless':
            e['t'] = 'shapeless'
            e['i'] = [[_item(i), i.get('count', 1) if isinstance(i, dict) else 1] for i in b['ingredients']]
        else:
            e['t'] = 'shaped'
            e['p'] = b['pattern']
            e['k'] = {k: _item(v) for k, v in b['key'].items()}
        out.setdefault(res['item'], []).append(e)
    return out


SLOT_ORDER = {'armor_head': 0, 'armor_torso': 1, 'armor_legs': 2, 'armor_feet': 3}


def gear(BP):
    """the add-on's weapons and armor (items with damage or a wearable slot)"""
    out, dmg = [], {}
    for f in sorted(glob.glob(f'{BP}/items/*.json')):
        it = json.load(open(f))['minecraft:item']
        c = it.get('components', {})
        ident = it['description']['identifier']
        if not ident.startswith(f'{NS}:') or not ('minecraft:damage' in c or 'minecraft:wearable' in c):
            continue
        slot = (c.get('minecraft:enchantable') or {}).get('slot') or (c.get('minecraft:wearable') or {}).get('slot', '')
        slot = slot.replace('slot.armor.head', 'armor_head').replace('slot.armor.chest', 'armor_torso') \
            .replace('slot.armor.legs', 'armor_legs').replace('slot.armor.feet', 'armor_feet')
        out.append({'id': ident, 'slot': slot or 'sword'})
        d = c.get('minecraft:damage')
        if d is not None:
            dmg[ident] = d.get('value') if isinstance(d, dict) else d
    out.sort(key=lambda g: (SLOT_ORDER.get(g['slot'], 9), 0))
    return out, dmg


def boss_hp(BP):
    out = {}
    for f in sorted(glob.glob(f'{BP}/entities/*.json')):
        e = json.load(open(f))['minecraft:entity']
        ident = e['description']['identifier']
        h = e.get('components', {}).get('minecraft:health')
        if h and h.get('max', 0) >= 1000 and not re.search(r'(_part|hitbox|corpse)$', ident):
            out[ident] = h.get('max')
    return out


def systems_data(BP, codex_name):
    lang = _lang()
    lang[f'item.{NS}:realm_codex.name'] = codex_name
    R = recipes(BP)
    G, dmg = gear(BP)
    ids = set(R)
    for rs in R.values():
        for e in rs:
            ids |= set(e.get('k', {}).values()) | {i for i, _ in e.get('i', [])}
    ids |= {g['id'] for g in G}
    names = {i: name_of(i, lang) for i in sorted(ids)}
    return ("// generated by gen_systems.py from the built pack: every recipe, item names, the add-on's gear, boss health\n"
            f"export const NAMES = {json.dumps(names, ensure_ascii=False)};\n"
            f"export const RECIPES = {json.dumps(R)};\n"
            f"export const KIT_GEAR = {json.dumps(G)};\n"
            f"export const GEAR_DAMAGE = {json.dumps(dmg)};\n"
            f"export const BOSS_HP = {json.dumps(boss_hp(BP))};\n")


# ------------------------------------------------------------------------------------------------ build
def build(BP, RP):
    codex_name = '§dVorthanax Codex'
    # the codex item, its icon and recipe
    W(f'{BP}/items/{NS}_realm_codex.json', {"format_version": "1.21.100", "minecraft:item": {
        "description": {"identifier": f"{NS}:realm_codex", "menu_category": {"category": "items"}},
        "components": {
            "minecraft:icon": {"textures": {"default": f"{NS}_realm_codex"}},
            "minecraft:display_name": {"value": f"item.{NS}:realm_codex.name"},
            "minecraft:max_stack_size": 1,
            "minecraft:rarity": "rare"}}})
    W(f'{BP}/recipes/{NS}_realm_codex.json', {"format_version": "1.20.10", "minecraft:recipe_shapeless": {
        "description": {"identifier": f"{NS}:realm_codex"}, "tags": ["crafting_table"],
        "ingredients": [{"item": "minecraft:book"}, {"item": "minecraft:ender_pearl"}],
        "unlock": [{"item": "minecraft:book"}],
        "result": {"item": f"{NS}:realm_codex", "count": 1}}})
    os.makedirs(f'{RP}/textures/items', exist_ok=True)
    draw(CODEX_ICON).save(f'{RP}/textures/items/{NS}_realm_codex.png')
    # boss heads for the locator bar (16 x 16) and the menu icons (drawn at 16, saved at 32 like the pet menu's)
    ui = f'{RP}/textures/ui/{NS}'
    os.makedirs(ui, exist_ok=True)
    for n, spec in HEADS.items():
        draw(spec).save(f'{ui}/wp_{n}.png')
    for n, spec in UI_ICONS.items():
        draw(spec).resize((32, 32), Image.NEAREST).save(f'{ui}/icon_{n}.png')
    # /function vorthanax/kit
    W(f'{BP}/functions/{NS}/kit.mcfunction',
      "# Vorthanax test kit: shulker boxes of max-enchanted gear for whoever runs this (see kit.js)\n"
      f"scriptevent {NS}:kit\n")
    # the data the codex and the kit read
    W(f'{BP}/scripts/systems_data.js', systems_data(BP, codex_name))
    return {
        'lang': {f'item.{NS}:realm_codex.name': codex_name},
        'sounds': {},
        'item_textures': {f'{NS}_realm_codex': f'textures/items/{NS}_realm_codex'},
        'terrain_textures': {},
    }
