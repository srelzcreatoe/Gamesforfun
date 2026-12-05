"""The two realms: custom blocks, JSON dimensions, sky/fog looks, and procedurally built
floating-island structures (.mcstructure) that the script scatters through each realm.

Sky colours: custom biomes still sit behind the 'Custom Biomes' experiment, so each realm
uses a vanilla legacy biome that modern world generation never places (pre-1.13 /
pre-1.18 leftovers) and the resource pack restyles that biome's client look. This keeps
the add-on working with no experimental toggles while giving each realm its own sky."""
import json, math, os, random, shutil
import numpy as np
from PIL import Image
import paths as P
import nbt

NS = 'vorthanax'
RIFT = f'{NS}:shattered_rift'
ABYSS = f'{NS}:ember_abyss'
RIFT_BIOME = 'minecraft:desert_hills'       # dry: no rain or snow ever falls in the realm
ABYSS_BIOME = 'minecraft:desert_mutated'    # dry as well
TEX_SRC = os.path.join(P.ROOT, 'assets_src', 'textures')

# sky / fog palettes (the realms' identity)
RIFT_SKY = '#8E62D9'      # violet zenith (End + Aether)
RIFT_FOG = '#E7A0D8'      # rose-gold horizon haze (Nether warmth)
ABYSS_SKY = '#5A1208'     # smouldering crimson
ABYSS_FOG = '#B8431A'     # ember-orange ash haze


def W(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        if isinstance(obj, (bytes, bytearray)):
            pass
        if isinstance(obj, str):
            f.write(obj)
        else:
            json.dump(obj, f, indent=2)


# ===================================================================== BLOCKS
# name: (textures, seconds_to_destroy, blast_res, sound, map colour, extras)
def _b(tex, hard, blast, sound, color, **kw):
    d = dict(tex=tex, hard=hard, blast=blast, sound=sound, color=color)
    d.update(kw)
    return d


BLOCKS = {
    # --- the Shattered Rift
    'rift_turf': _b({'*': 'rift_turf_side', 'up': 'rift_turf_top', 'down': 'rift_soil'}, 0.9, 1, 'grass', '#A898E0',
                    loot='rift_soil', cat='nature'),
    'rift_soil': _b('rift_soil', 0.75, 1, 'gravel', '#5B4466', cat='nature'),
    'voidstone': _b('voidstone', 3.0, 9, 'stone', '#3A3150', cat='nature'),
    'voidstone_bricks': _b('voidstone_bricks', 3.0, 9, 'stone', '#3A3150', cat='construction'),
    'polished_voidstone': _b('polished_voidstone', 3.0, 9, 'stone', '#463B60', cat='construction'),
    'chiseled_voidstone': _b('chiseled_voidstone', 3.0, 9, 'stone', '#463B60', cat='construction', light=3),
    'rift_cloud': _b('rift_cloud', 0.2, 0.5, 'cloth', '#F6DDF0', render='blend', light=4, dampen=0, cat='nature',
                     loot='none', friction=0.6),
    'storm_cloud': _b('storm_cloud', 0.2, 0.5, 'cloth', '#5E3C88', render='blend', light=6, dampen=0, cat='nature',
                      loot='none'),
    'ember_crystal_ore': _b('ember_crystal_ore', 3.5, 9, 'stone', '#B0402A', light=7, loot='ember_crystal_ore',
                            cat='nature'),
    'rift_crystal_block': _b('rift_crystal_block', 1.5, 6, 'amethyst_block', '#B670FF', light=12, render='opaque',
                             loot='rift_crystal_block', cat='nature'),
    'riftwood_log': _b({'*': 'riftwood_log', 'up': 'riftwood_log_top', 'down': 'riftwood_log_top'}, 2.0, 2, 'wood',
                       '#4A2A4E', flammable=True, cat='nature'),
    'riftwood_planks': _b('riftwood_planks', 2.0, 3, 'wood', '#6A4A70', flammable=True, cat='construction'),
    'riftwood_leaves': _b('riftwood_leaves', 0.3, 0.3, 'grass', '#D85CC0', render='alpha_test', dampen=1, light=2,
                          loot='riftwood_leaves', flammable=True, cat='nature'),
    'rift_portal': _b('rift_portal', -1, 3600000, 'glass', '#9030E0', render='blend', light=11, dampen=0,
                      portal=True, loot='none', cat='none'),
    # --- the Ember Abyss
    'cinder_stone': _b('cinder_stone', 2.5, 8, 'stone', '#2A2426', cat='nature'),
    'cinder_bricks': _b('cinder_bricks', 3.0, 9, 'stone', '#2A2426', cat='construction'),
    'molten_crust': _b('molten_crust', 2.5, 8, 'stone', '#C2410C', light=10, cat='nature'),
    'magma_vent': _b('magma_vent', 2.5, 8, 'stone', '#E0561A', light=13, cat='nature'),
    'ember_soil': _b('ember_soil', 0.75, 1, 'gravel', '#4A1E18', cat='nature'),
    'ember_turf': _b({'*': 'ember_turf_side', 'up': 'ember_turf_top', 'down': 'ember_soil'}, 0.9, 1, 'nylium',
                     '#8A2A1E', loot='ember_soil', cat='nature'),
    'ash_cloud': _b('ash_cloud', 0.2, 0.5, 'cloth', '#6E5452', render='blend', light=2, dampen=0, loot='none',
                    cat='nature'),
    'ember_crystal_block': _b('ember_crystal_block', 1.5, 6, 'amethyst_block', '#FF7A2A', light=12,
                              loot='ember_crystal_block', cat='nature'),
    'cinder_portal': _b('cinder_portal', -1, 3600000, 'glass', '#E04010', render='blend', light=11, dampen=0,
                        portal=True, loot='none', cat='none'),
    # --- the Tidewake Sea
    'reef_stone': _b('reef_stone', 1.8, 6, 'stone', '#5E7E7C', cat='nature'),
    'reef_bricks': _b('reef_bricks', 2.2, 6, 'stone', '#54767A', cat='construction'),
    'reef_stone_glow': _b('reef_stone_glow', 1.8, 6, 'stone', '#54AADE', light=12, loot='reef_stone', cat='nature'),
    'tide_portal': _b('tide_portal', -1, 3600000, 'glass', '#32DECE', render='blend', light=11, dampen=0,
                      portal=True, loot='none', cat='none'),
    # --- the Glowscar Wastes
    'ashen_soil': _b('ashen_soil', 0.7, 1, 'gravel', '#6E6A5E', cat='nature'),
    'scarstone': _b('scarstone', 2.5, 8, 'stone', '#3C4640', cat='nature'),
    'scarstone_bricks': _b('scarstone_bricks', 3.0, 9, 'stone', '#3C4640', cat='construction'),
    'cracked_scarstone_bricks': _b('cracked_scarstone_bricks', 3.0, 9, 'stone', '#3C4640', cat='construction'),
    'fission_crystal': _b('fission_crystal', 1.5, 6, 'amethyst_block', '#8CF03C', light=13, render='opaque',
                          loot='fission_crystal', cat='nature'),
    'rust_plating': _b('rust_plating', 3.0, 10, 'metal', '#7A4A2E', cat='construction'),
    'glow_sludge': _b('glow_sludge', 1.2, 2, 'slime', '#5CC02A', light=9, sludge=True, loot='none', cat='nature'),
    'glowscar_portal': _b('glowscar_portal', -1, 3600000, 'glass', '#7CE83C', render='blend', light=11, dampen=0,
                          portal=True, loot='none', cat='none'),
}
FLIPBOOKS = {'rift_portal': 16, 'cinder_portal': 16, 'tide_portal': 16, 'glowscar_portal': 16, 'glow_sludge': 16}
BLOCK_NAMES = {
    'rift_turf': 'Rift Turf', 'rift_soil': 'Rift Soil', 'voidstone': 'Voidstone', 'voidstone_bricks': 'Voidstone Bricks',
    'polished_voidstone': 'Polished Voidstone', 'chiseled_voidstone': 'Chiseled Voidstone', 'rift_cloud': 'Rift Cloud',
    'storm_cloud': 'Storm Cloud', 'ember_crystal_ore': 'Ember Crystal Ore', 'rift_crystal_block': 'Rift Crystal',
    'riftwood_log': 'Riftwood Log', 'riftwood_planks': 'Riftwood Planks', 'riftwood_leaves': 'Riftwood Leaves',
    'rift_portal': 'Rift Gateway', 'cinder_stone': 'Cinder Stone', 'cinder_bricks': 'Cinder Bricks',
    'molten_crust': 'Molten Crust', 'magma_vent': 'Magma Vent', 'ember_soil': 'Scorched Soil',
    'ember_turf': 'Ashen Turf', 'ash_cloud': 'Ash Cloud', 'ember_crystal_block': 'Ember Crystal Cluster',
    'cinder_portal': 'Cinder Gateway', 'hydra_egg': 'Hydra Egg',
    'reef_stone': 'Reef Stone', 'reef_bricks': 'Reef Bricks', 'reef_stone_glow': 'Glowing Reef Stone',
    'tide_portal': 'Tide Gateway', 'ashen_soil': 'Ashen Soil', 'scarstone': 'Scarstone',
    'scarstone_bricks': 'Scarstone Bricks', 'cracked_scarstone_bricks': 'Cracked Scarstone Bricks',
    'fission_crystal': 'Fission Crystal', 'rust_plating': 'Rust Plating', 'glow_sludge': 'Glow Sludge',
    'glowscar_portal': 'Glowscar Gateway',
}


def block_json(name, d):
    tex = d['tex'] if isinstance(d['tex'], dict) else {'*': d['tex']}
    render = d.get('render', 'opaque')
    mi = {}
    for face, t in tex.items():
        mi[face] = {"texture": f"{NS}_{t}", "render_method": render}
        if render == 'blend':
            mi[face]["ambient_occlusion"] = False
    comps = {
        "minecraft:geometry": "minecraft:geometry.full_block",
        "minecraft:material_instances": mi,
        "minecraft:map_color": d['color'],
    }
    if d['hard'] >= 0:
        comps["minecraft:destructible_by_mining"] = {"seconds_to_destroy": d['hard']}
    else:
        comps["minecraft:destructible_by_mining"] = False
    comps["minecraft:destructible_by_explosion"] = {"explosion_resistance": d['blast']}
    if 'light' in d:
        comps["minecraft:light_emission"] = d['light']
    if 'dampen' in d:
        comps["minecraft:light_dampening"] = d['dampen']
    if d.get('portal'):
        comps["minecraft:collision_box"] = False
        comps["minecraft:selection_box"] = {"origin": [-8, 0, -8], "size": [16, 16, 16]}
    if d.get('sludge'):
        # you sink a little into it (the script makes it burn)
        comps["minecraft:collision_box"] = {"origin": [-8, 0, -8], "size": [16, 11, 16]}
    if d.get('friction'):
        comps["minecraft:friction"] = d['friction']
    if d.get('flammable'):
        comps["minecraft:flammable"] = {"catch_chance_modifier": 5, "destroy_chance_modifier": 20}
    loot = d.get('loot')
    if loot == 'none':
        comps["minecraft:loot"] = f"loot_tables/{NS}/empty.json"
    elif loot:
        comps["minecraft:loot"] = f"loot_tables/{NS}/blocks/{loot}.json"
    desc = {"identifier": f"{NS}:{name}"}
    if d.get('cat', 'none') != 'none':
        desc["menu_category"] = {"category": d['cat']}
    else:
        desc["menu_category"] = {"category": "none", "is_hidden_in_commands": False}
    return {"format_version": "1.21.100", "minecraft:block": {"description": desc, "components": comps}}


def egg_block_json(name='hydra_egg'):
    """name: hydra_egg (Vorthanax's egg) or cinder_egg (Pyrathrax's). Both hatch through the same script component."""
    perms = []
    for k in range(1, 4):
        perms.append({"condition": f"q.block_state('{NS}:crack') == {k}",
                      "components": {"minecraft:material_instances": {
                          "*": {"texture": f"{NS}_{name}_crack{k}", "render_method": "alpha_test"}}}})
    return {"format_version": "1.21.100", "minecraft:block": {
        "description": {"identifier": f"{NS}:{name}", "menu_category": {"category": "nature"},
                        "states": {f"{NS}:crack": [0, 1, 2, 3]}},
        "components": {
            "minecraft:geometry": f"geometry.{NS}.hydra_egg",
            "minecraft:material_instances": {"*": {"texture": f"{NS}_{name}", "render_method": "alpha_test"}},
            "minecraft:collision_box": {"origin": [-5, 0, -5], "size": [10, 13, 10]},
            "minecraft:selection_box": {"origin": [-5, 0, -5], "size": [10, 13, 10]},
            "minecraft:destructible_by_mining": {"seconds_to_destroy": 1.0},
            "minecraft:destructible_by_explosion": {"explosion_resistance": 1200},
            "minecraft:light_emission": 5,
            "minecraft:light_dampening": 0,
            "minecraft:map_color": "#1A0F22" if name == 'hydra_egg' else "#3A1408",
            "minecraft:loot": f"loot_tables/{NS}/blocks/{name}.json",
            "minecraft:tick": {"interval_range": [300, 420], "looping": True},
            f"{NS}:hydra_egg": {},
        },
        "permutations": perms}}


def egg_geo():
    """a small egg: stacked boxes, per-face uvs into the 16x16 shell texture"""
    boxes = [((-3, 0, -3), (6, 1, 6)), ((-4, 1, -4), (8, 2, 8)), ((-5, 3, -5), (10, 5, 10)), ((-4, 8, -4), (8, 3, 8)),
             ((-3, 11, -3), (6, 1, 6)), ((-2, 12, -2), (4, 1, 4))]
    cubes = []
    for (ox, oy, oz), (sx, sy, sz) in boxes:
        def f(w, h, u=0, v=0):
            return {"uv": [u, v], "uv_size": [min(16, w), min(16, h)]}
        cubes.append({"origin": [ox, oy, oz], "size": [sx, sy, sz], "uv": {
            "north": f(sx, sy, 0, 16 - oy - sy), "south": f(sx, sy, 3, 16 - oy - sy),
            "east": f(sz, sy, 5, 16 - oy - sy), "west": f(sz, sy, 2, 16 - oy - sy),
            "up": f(sx, sz, 3, 3), "down": f(sx, sz, 3, 3)}})
    return {"format_version": "1.12.0", "minecraft:geometry": [{
        "description": {"identifier": f"geometry.{NS}.hydra_egg", "texture_width": 16, "texture_height": 16,
                        "visible_bounds_width": 2, "visible_bounds_height": 2, "visible_bounds_offset": [0, 0.5, 0]},
        "bones": [{"name": "egg", "pivot": [0, 0, 0], "cubes": cubes}]}]}


def loot_tables():
    L = {}

    def one(item, lo=1, hi=1, extra=None):
        e = {"type": "item", "name": item, "weight": 1}
        if lo != 1 or hi != 1:
            e["functions"] = [{"function": "set_count", "count": {"min": lo, "max": hi}}]
        pools = [{"rolls": 1, "entries": [e]}]
        if extra:
            pools.append(extra)
        return {"pools": pools}
    L['blocks/rift_soil'] = one(f'{NS}:rift_soil')
    L['blocks/ember_soil'] = one(f'{NS}:ember_soil')
    L['blocks/ember_crystal_ore'] = one(f'{NS}:ember_crystal', 1, 3)
    L['blocks/rift_crystal_block'] = one(f'{NS}:rift_shard', 2, 4)
    L['blocks/ember_crystal_block'] = one(f'{NS}:ember_crystal', 2, 4)
    L['blocks/hydra_egg'] = one(f'{NS}:hydra_egg')
    L['blocks/cinder_egg'] = one(f'{NS}:cinder_egg')
    L['blocks/riftwood_leaves'] = {"pools": [{"rolls": 1, "entries": [
        {"type": "item", "name": f"{NS}:riftfruit", "weight": 1}, {"type": "empty", "weight": 7}]}]}
    L['blocks/reef_stone'] = one(f'{NS}:reef_stone')
    L['blocks/fission_crystal'] = one(f'{NS}:fission_crystal')
    L['empty'] = {"pools": []}
    return L


def terrain_textures():
    data = {}
    names = set()
    for d in BLOCKS.values():
        t = d['tex']
        names.update(t.values() if isinstance(t, dict) else [t])
    names.update(['hydra_egg', 'hydra_egg_crack1', 'hydra_egg_crack2', 'hydra_egg_crack3'])
    names.update(['cinder_egg', 'cinder_egg_crack1', 'cinder_egg_crack2', 'cinder_egg_crack3'])
    for n in sorted(names):
        data[f'{NS}_{n}'] = {"textures": f"textures/blocks/{NS}/{n}"}
    return {"resource_pack_name": NS, "texture_name": "atlas.terrain", "padding": 8, "num_mip_levels": 4,
            "texture_data": data}, sorted(names)


def flipbooks():
    return [{"flipbook_texture": f"textures/blocks/{NS}/{n}", "atlas_tile": f"{NS}_{n}", "ticks_per_frame": 2}
            for n in FLIPBOOKS]


def blocks_json():
    out = {"format_version": [1, 1, 0]}
    for n, d in BLOCKS.items():
        out[f"{NS}:{n}"] = {"sound": d['sound']}
    out[f"{NS}:hydra_egg"] = {"sound": "stone"}
    out[f"{NS}:cinder_egg"] = {"sound": "stone"}
    return out


def _placeholder(name):
    """used only if the texture artist output is missing (keeps builds working)"""
    rng = np.random.RandomState(abs(hash(name)) % 2 ** 31)
    base = np.array([60, 48, 80])
    img = (base + rng.randint(-14, 14, (16, 16, 1))).clip(0, 255).astype(np.uint8)
    a = np.full((16, 16, 1), 255, np.uint8)
    return Image.fromarray(np.concatenate([img, a], 2), 'RGBA')


def _ember_recolor(im):
    """Vorthanax's violet egg -> Pyrathrax's smouldering one (hue swap, keeps the pixel art)"""
    a = np.asarray(im.convert('RGBA')).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    lum = 0.3 * r + 0.59 * g + 0.11 * b
    glow = np.clip((b - g) / 255.0 * 2.2, 0, 1)            # the violet crack glow
    out = a.copy()
    out[..., 0] = np.clip(lum * 1.25 + glow * 200, 0, 255)
    out[..., 1] = np.clip(lum * 0.62 + glow * 110, 0, 255)
    out[..., 2] = np.clip(lum * 0.42 + glow * 20, 0, 255)
    return Image.fromarray(out.round().astype(np.uint8), 'RGBA')


def copy_block_textures(rp, names):
    dst = f'{rp}/textures/blocks/{NS}'
    os.makedirs(dst, exist_ok=True)
    missing = []
    for n in names:
        if n.startswith('cinder_egg'):
            src = os.path.join(TEX_SRC, 'blocks', n.replace('cinder_egg', 'hydra_egg') + '.png')
            if os.path.exists(src):
                _ember_recolor(Image.open(src)).save(f'{dst}/{n}.png')
                continue
        src = os.path.join(TEX_SRC, 'blocks', n + '.png')
        if os.path.exists(src):
            shutil.copy(src, f'{dst}/{n}.png')
        else:
            missing.append(n)
            im = _placeholder(n)
            if n in FLIPBOOKS:
                im = im.resize((16, 16 * FLIPBOOKS[n]), Image.NEAREST)
            im.save(f'{dst}/{n}.png')
    return missing


# ===================================================================== DIMENSIONS + LOOKS
def dimension_json(ident, biome, cloud_h, min_y=0, height=256):
    return {"format_version": "1.26.50", "minecraft:dimension": {
        "description": {"identifier": ident},
        "components": {
            "minecraft:generation": {"generator_type": "void"},
            "minecraft:dimension_height": {"min_y": min_y, "height_range": height},
            "minecraft:default_biome": {"biome": biome},
            "minecraft:clouds": {"height": cloud_h}}}}


def client_biome(biome, sky, fog_id, water, music=None, atmos='minecraft:default_atmospherics',
                 lighting='minecraft:default_lighting', grading='minecraft:default_color_grading'):
    comps = {
        "minecraft:sky_color": {"sky_color": sky},
        "minecraft:fog_appearance": {"fog_identifier": fog_id},
        "minecraft:water_appearance": {"surface_color": water},
        "minecraft:atmosphere_identifier": {"atmosphere_identifier": atmos},
        "minecraft:color_grading_identifier": {"color_grading_identifier": grading},
        "minecraft:lighting_identifier": {"lighting_identifier": lighting},
        "minecraft:water_identifier": {"water_identifier": "minecraft:default_water"},
        "minecraft:ambient_sounds": {"underwater_addition": {"asset": "ambient.underwater.additions", "chance": 0.01},
                                     "underwater_loop": "ambient.underwater.loop"},
    }
    if music:
        comps["minecraft:biome_music"] = {"music_definition": music}
    return {"format_version": "1.21.120", "minecraft:client_biome": {
        "description": {"identifier": biome}, "components": comps}}


def fog_json(ident, color, start, end, wcolor):
    return {"format_version": "1.16.100", "minecraft:fog_settings": {
        "description": {"identifier": ident},
        "distance": {
            "air": {"fog_start": start, "fog_end": end, "fog_color": color, "render_distance_type": "render"},
            "weather": {"fog_start": start * 0.7, "fog_end": end, "fog_color": color, "render_distance_type": "render"},
            "water": {"fog_start": 0.0, "fog_end": 15.0, "fog_color": wcolor, "render_distance_type": "fixed"}}}}


# ===================================================================== STRUCTURES
class Grid:
    def __init__(self, size):
        self.size = size
        self.b = {}

    def set(self, x, y, z, name, force=True):
        sx, sy, sz = self.size
        if 0 <= x < sx and 0 <= y < sy and 0 <= z < sz:
            if force or (x, y, z) not in self.b:
                self.b[(x, y, z)] = name

    def get(self, x, y, z):
        return self.b.get((x, y, z))

    def bytes(self, states=None, void=False):
        return nbt.mcstructure({k: (v if ':' in v else f'{NS}:{v}') for k, v in self.b.items()}, self.size, states, void=void)


def _noise2(seed, x, z, s):
    """smooth value noise in [-1, 1]"""
    def h(ix, iz):
        n = (ix * 374761393 + iz * 668265263 + seed * 1442695040888963407) & 0xFFFFFFFF
        n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
        return ((n ^ (n >> 16)) & 0xFFFF) / 32767.5 - 1.0
    fx, fz = x / s, z / s
    ix, iz = math.floor(fx), math.floor(fz)
    tx, tz = fx - ix, fz - iz
    tx, tz = tx * tx * (3 - 2 * tx), tz * tz * (3 - 2 * tz)
    a, b, c, d = h(ix, iz), h(ix + 1, iz), h(ix, iz + 1), h(ix + 1, iz + 1)
    return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * tz


def fbm(seed, x, z, s, o=3):
    v, amp, tot = 0.0, 1.0, 0.0
    for i in range(o):
        v += _noise2(seed + i * 31, x, z, s / (2 ** i)) * amp
        tot += amp
        amp *= 0.5
    return v / tot


THEMES = {
    'rift': dict(top='rift_turf', soil='rift_soil', stone='voidstone', ore='ember_crystal_ore', crystal='rift_crystal_block',
                 log='riftwood_log', leaves='riftwood_leaves', brick='voidstone_bricks', fancy='chiseled_voidstone',
                 polished='polished_voidstone', cloud='rift_cloud', cloud2='storm_cloud'),
    'abyss': dict(top='ember_turf', soil='ember_soil', stone='cinder_stone', ore='molten_crust', crystal='ember_crystal_block',
                  log=None, leaves=None, brick='cinder_bricks', fancy='magma_vent', polished='cinder_bricks',
                  cloud='ash_cloud', cloud2='ash_cloud'),
}


def island(G, cx, cz, top_y, R, depth, seed, th, trees=0, crystals=0, ore=0.04, ruins=False, flat=False):
    """inverted-mountain floating island with layered soil, ore, crystals, trees and ruins"""
    rnd = random.Random(seed)
    sx, sy, sz = G.size
    tops = {}
    for x in range(sx):
        for z in range(sz):
            dx, dz = x - cx, z - cz
            d = math.hypot(dx, dz)
            r = R * (1 + 0.28 * fbm(seed, x, z, 14))
            if d > r:
                continue
            k = 1 - d / r
            bump = 0 if flat else int(round(fbm(seed + 7, x, z, 9) * 2.2 + k * 2.0))
            ty = top_y + bump
            bot = top_y - int(depth * (k ** 0.75) * (0.65 + 0.45 * (fbm(seed + 13, x, z, 6) + 1) / 2)) - 1
            tops[(x, z)] = ty
            for y in range(max(0, bot), ty + 1):
                if y == ty:
                    b = th['top']
                elif y >= ty - 2 - int(k * 2):
                    b = th['soil']
                else:
                    b = th['stone']
                    if rnd.random() < ore and y < ty - 3:
                        b = th['ore']
                G.set(x, y, z, b)
    # hanging crystals / ore drips under the island
    for _ in range(int(R * 0.6)):
        x, z = cx + rnd.randint(-R // 2, R // 2), cz + rnd.randint(-R // 2, R // 2)
        ys = [y for y in range(sy) if G.get(x, y, z)]
        if not ys:
            continue
        y0 = min(ys)
        for k in range(rnd.randint(1, 4)):
            G.set(x, y0 - 1 - k, z, th['crystal'] if rnd.random() < 0.6 else th['stone'])
    # crystal spires on top
    for _ in range(crystals):
        for _try in range(10):
            x, z = cx + rnd.randint(-R + 3, R - 3), cz + rnd.randint(-R + 3, R - 3)
            if (x, z) in tops:
                break
        else:
            continue
        y = tops[(x, z)] + 1
        hgt = rnd.randint(2, 5)
        lx, lz = rnd.choice([(0, 0), (1, 0), (0, 1), (-1, 0), (0, -1)])
        for k in range(hgt):
            off = k // 2
            G.set(x + lx * off, y + k, z + lz * off, th['crystal'])
        for ddx, ddz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            if rnd.random() < 0.5:
                G.set(x + ddx, y, z + ddz, th['crystal'], force=False)
    # trees
    for _ in range(trees if th['log'] else 0):
        for _try in range(12):
            x, z = cx + rnd.randint(-R + 4, R - 4), cz + rnd.randint(-R + 4, R - 4)
            if (x, z) in tops and G.get(x, tops[(x, z)] + 1, z) is None:
                break
        else:
            continue
        tree(G, x, tops[(x, z)] + 1, z, rnd, th)
    if ruins:
        for _ in range(rnd.randint(2, 4)):
            for _try in range(10):
                x, z = cx + rnd.randint(-R + 3, R - 3), cz + rnd.randint(-R + 3, R - 3)
                if (x, z) in tops:
                    break
            else:
                continue
            y = tops[(x, z)] + 1
            hgt = rnd.randint(2, 6)
            for k in range(hgt):
                G.set(x, y + k, z, th['brick'] if rnd.random() > 0.15 else th['fancy'])
            if hgt > 4:
                G.set(x, y + hgt, z, th['crystal'])
    return tops


def tree(G, x, y, z, rnd, th):
    h = rnd.randint(5, 8)
    lean = rnd.choice([(0, 0), (1, 0), (0, 1), (-1, 0), (0, -1)])
    px, pz = x, z
    for k in range(h):
        if k == h // 2 and lean != (0, 0):
            px += lean[0]
            pz += lean[1]
        G.set(px, y + k, pz, th['log'])
    top = y + h
    for dx in range(-3, 4):
        for dy in range(-2, 3):
            for dz in range(-3, 4):
                d = (dx * dx) / 9 + (dy * dy) / 4.5 + (dz * dz) / 9
                if d < 1.0 and rnd.random() < 0.92 - d * 0.25:
                    G.set(px + dx, top + dy, pz + dz, th['leaves'], force=False)
    # drooping vines of leaves (Aether-y willow look)
    for _ in range(5):
        dx, dz = rnd.randint(-3, 3), rnd.randint(-3, 3)
        for k in range(rnd.randint(1, 3)):
            G.set(px + dx, top - 2 - k, pz + dz, th['leaves'], force=False)


def cloud(G, cx, cy, cz, R, seed, th, flat=0.45):
    rnd = random.Random(seed)
    sx, sy, sz = G.size
    for x in range(max(0, cx - R - 2), min(sx, cx + R + 3)):
        for z in range(max(0, cz - R - 2), min(sz, cz + R + 3)):
            for y in range(max(0, cy - 5), min(sy, cy + 5)):
                dx, dy, dz = x - cx, (y - cy) / flat, z - cz
                n = fbm(seed, x * 1.3 + y * 7, z * 1.3, 5)
                if math.sqrt(dx * dx + dy * dy + dz * dz) < R * (0.8 + 0.35 * n):
                    G.set(x, y, z, th['cloud2'] if rnd.random() < 0.08 else th['cloud'], force=False)


def gateway(G, x0, y0, z0, frame, portal, axis='x', w=3, h=4):
    """vertical portal frame (portal plane spans x or z)"""
    for i in range(-1, w + 1):
        for j in range(-1, h + 1):
            edge = i in (-1, w) or j in (-1, h)
            b = frame if edge else portal
            if axis == 'x':
                G.set(x0 + i, y0 + j, z0, b)
            else:
                G.set(x0, y0 + j, z0 + i, b)


# ===================================================================== THE THRONE OF VORTHANAX
# A 128 x 128 arena split into four 64 x 64 x 64 tiles (rift_throne_nw/ne/sw/se). Floor blocks at
# world y 90 (feet 91), centre (0, 260). The script reads THRONE (written to scripts/vx_data.js) for
# the pillar crowns (void crystals rise there in stage II), the braziers (void-fire flames) and the
# portal anchors.
THRONE_ORIGIN = (-64, 52, 196)          # world corner of the combined 128 x 64 x 128 grid
THRONE_TILE = 64
THRONE_H = 64
THRONE_FLOOR = 38                        # local floor row: 52 + 38 = world 90
THRONE_R = 48                            # fighting floor radius (blocks)
mc = lambda n: 'minecraft:' + n
OBSIDIAN, CRYING, PURPUR, END_STONE, END_BRICKS = (mc('obsidian'), mc('crying_obsidian'), mc('purpur_block'),
                                                   mc('end_stone'), mc('end_bricks'))
AMETHYST, PEARL, MAGENTA_GLASS, PURPLE_GLASS = (mc('amethyst_block'), mc('pearlescent_froglight[pillar_axis=y]'),
                                                mc('magenta_stained_glass'), mc('purple_stained_glass'))
BLACKSTONE, PBB = mc('blackstone'), mc('polished_blackstone_bricks')
THRONE = {}


def build_throne(th):
    """returns {tile name: Grid} and fills THRONE (world coordinates) for the script"""
    N = THRONE_TILE * 2
    c = N / 2                                  # grid centre (between blocks 63 and 64)
    F = THRONE_FLOOR
    ox, oy, oz = THRONE_ORIGIN
    big = Grid((N, THRONE_H, N))
    rnd = random.Random(260)
    stone, brick, fancy, polished, crystal = th['stone'], th['brick'], th['fancy'], th['polished'], th['crystal']

    def world(x, y, z):
        return [x + ox, y + oy, z + oz]

    # ---------------------------------------------------------------- the floating rock (inverted mountain)
    for x in range(N):
        for z in range(N):
            d = math.hypot(x - c + 0.5, z - c + 0.5)
            if d >= THRONE_R + 3.5:
                continue
            depth = int(30 * max(0.0, 1 - d / (THRONE_R + 4)) ** 0.55 + 3 + 3 * (fbm(5, x, z, 7) + 1))
            for y in range(max(0, F - depth), F):
                n = fbm(11, x * 1.3 + y * 0.7, z * 1.3 - y * 0.5, 9)
                b = stone
                if n > 0.42:
                    b = END_STONE
                elif n < -0.5:
                    b = OBSIDIAN if rnd.random() > 0.15 else CRYING
                elif rnd.random() < 0.02:
                    b = th['ore']
                big.set(x, y, z, b)
    # ---------------------------------------------------------------- the floor: rings, spokes, a sigil
    for x in range(N):
        for z in range(N):
            dx, dz = x - c + 0.5, z - c + 0.5
            d = math.hypot(dx, dz)
            if d >= THRONE_R + 3.5:
                continue
            ang = math.degrees(math.atan2(dz, dx)) % 360
            off = abs((ang + 22.5) % 45 - 22.5)            # degrees to the nearest of the 8 spokes
            on_spoke = d > 8 and d * math.radians(off) < 1.2
            ring = int(d / 6)
            if d < 3.2:
                b = fancy
            elif d < 7.5:
                b = CRYING if (abs(dx) < 1 or abs(dz) < 1) else (PURPUR if int(d * 2) % 3 else fancy)
            elif d % 6 < 0.95:
                b = OBSIDIAN
            elif on_spoke:
                b = PURPUR if ring % 2 else END_BRICKS
            else:
                b = polished if ring % 2 else brick
                if fbm(21, x, z, 5) > 0.58:            # worn patches: old end stone shows through
                    b = END_STONE if rnd.random() < 0.6 else stone
            if on_spoke and abs(d % 6 - 3) < 0.6:
                b = CRYING                              # glowing studs where spokes cross the rings
            if d >= THRONE_R:
                b = OBSIDIAN if d < THRONE_R + 1.5 else brick
            big.set(x, F, z, b)
    # the rim: a lip with merlons every few blocks (keeps you on the floor, frames the void)
    for x in range(N):
        for z in range(N):
            d = math.hypot(x - c + 0.5, z - c + 0.5)
            if THRONE_R + 1.5 <= d < THRONE_R + 3.5:
                ang = math.degrees(math.atan2(z - c + 0.5, x - c + 0.5)) % 360
                big.set(x, F + 1, z, brick)
                if int(ang / 4) % 3 == 0:
                    big.set(x, F + 2, z, OBSIDIAN)
                    if int(ang / 4) % 9 == 0:
                        big.set(x, F + 3, z, MAGENTA_GLASS)
    # ---------------------------------------------------------------- the altar (summoning point) at the centre
    for (x, z) in ((c - 1, c - 1), (c, c), (c - 1, c), (c, c - 1)):
        big.set(int(x), F + 1, int(z), crystal)
    for sx in (-4, 3):
        for sz in (-4, 3):
            x, z = int(c + sx), int(c + sz)
            big.set(x, F + 1, z, OBSIDIAN)
            big.set(x, F + 2, z, PURPUR)
            big.set(x, F + 3, z, PEARL)
    # ---------------------------------------------------------------- eight great pillars with void crystal crowns
    pillars = []
    for i in range(8):
        a = (i + 0.5) / 8 * math.tau
        px, pz = int(round(c + math.cos(a) * 39)), int(round(c + math.sin(a) * 39))
        broken = i in (2, 6)
        hgt = (11 + rnd.randint(0, 3)) if broken else (19 + (i % 2) * 4)
        top = F + hgt
        for y in range(F + 1, top + 1):
            k = y - F
            r = 2 if k < hgt - 3 else 1                # 5 x 5 shaft, 3 x 3 neck
            for x in range(px - r, px + r + 1):
                for z in range(pz - r, pz + r + 1):
                    corner = abs(x - px) == r and abs(z - pz) == r
                    if broken and k > hgt - 4 and rnd.random() < 0.35:
                        continue                          # shattered top
                    if k % 6 == 0:
                        b = CRYING if not corner else OBSIDIAN
                    elif corner:
                        b = OBSIDIAN
                    elif r == 1:
                        b = PURPUR
                    else:
                        b = PBB if (k // 6) % 2 else OBSIDIAN
                    big.set(x, y, z, b)
            if k == 1:                                     # plinth
                for x in range(px - 3, px + 4):
                    for z in range(pz - 3, pz + 4):
                        if abs(x - px) == 3 or abs(z - pz) == 3:
                            big.set(x, F + 1, z, END_BRICKS if (x + z) % 2 else PURPUR)
        if broken:
            for _ in range(14):                            # rubble around the fallen pillar
                rx, rz = px + rnd.randint(-6, 6), pz + rnd.randint(-6, 6)
                if math.hypot(rx - c, rz - c) < THRONE_R - 1:
                    big.set(rx, F + 1, rz, rnd.choice((OBSIDIAN, PBB, END_BRICKS, PURPUR)))
        else:
            # the crown: amethyst cradle + a void crystal spire (the boss's crystals rise here)
            for (x, z) in ((px - 1, pz), (px + 1, pz), (px, pz - 1), (px, pz + 1)):
                big.set(x, top + 1, z, AMETHYST)
            big.set(px, top + 1, pz, crystal)
            pillars.append([px + ox, top + 1 + oy, pz + oz])
    # ---------------------------------------------------------------- braziers ring the floor (void fire burns on top)
    braziers = []
    for i in range(16):
        a = i / 16 * math.tau
        bx, bz = int(round(c + math.cos(a) * 45)), int(round(c + math.sin(a) * 45))
        if abs(bx - c) < 9 and bz < c:
            continue                                       # (the Throne stands there)
        for x in range(bx - 1, bx + 2):
            for z in range(bz - 1, bz + 2):
                big.set(x, F + 1, z, OBSIDIAN)
                if abs(x - bx) + abs(z - bz) == 1:
                    big.set(x, F + 2, z, CRYING)
        big.set(bx, F + 2, bz, PEARL)
        braziers.append([bx + ox + 0.5, F + 3 + oy, bz + oz + 0.5])
    for (x, z) in ((c - 4, c - 4), (c + 3, c - 4), (c - 4, c + 3), (c + 3, c + 3)):
        braziers.append([int(x) + ox + 0.5, F + 4 + oy, int(z) + oz + 0.5])
    # ---------------------------------------------------------------- the Throne itself, at the north edge
    tx, tz = int(c), int(c - 43)
    for x in range(tx - 6, tx + 7):
        for z in range(tz - 4, tz + 3):
            for y in range(F + 1, F + 3):                 # dais
                if y == F + 2 and (abs(x - tx) > 5 or z > tz + 1):
                    continue
                big.set(x, y, z, END_BRICKS if (x + z + y) % 3 else PURPUR)
    for x in range(tx - 5, tx + 6):                       # the great back slab
        for y in range(F + 3, F + 18):
            k = y - F - 3
            w = 5 if k < 10 else 5 - (k - 9)
            if abs(x - tx) > w:
                continue
            edge = abs(x - tx) == w
            big.set(x, y, tz - 3, CRYING if edge else (OBSIDIAN if (y % 4) else PURPUR))
            big.set(x, y, tz - 4, OBSIDIAN)
    for x in range(tx - 2, tx + 3):                       # seat
        for z in range(tz - 2, tz + 1):
            big.set(x, F + 3, z, PURPUR)
    for sx in (-4, 4):                                    # armrests
        for z in range(tz - 2, tz + 2):
            big.set(tx + sx, F + 3, z, OBSIDIAN)
            big.set(tx + sx, F + 4, z, OBSIDIAN)
        big.set(tx + sx, F + 5, tz + 1, PEARL)
    for k, y in enumerate(range(F + 18, F + 24)):          # crystal crown over the throne
        big.set(tx, y, tz - 3, crystal)
        if k < 3:
            big.set(tx - 2 + k // 2, y - 1, tz - 3, AMETHYST)
            big.set(tx + 2 - k // 2, y - 1, tz - 3, AMETHYST)
    # ---------------------------------------------------------------- ruined colonnades on the rim + floating shards
    for i in range(8):
        a = i / 8 * math.tau + 0.2
        rx, rz = c + math.cos(a) * (THRONE_R + 1), c + math.sin(a) * (THRONE_R + 1)
        if abs(int(rx) - tx) < 9 and rz < c:                # not behind the throne
            continue
        hgt = 3 + rnd.randint(0, 6)
        for j in (-2, 2):
            x = int(rx - math.sin(a) * j)
            z = int(rz + math.cos(a) * j)
            for y in range(F + 2, F + 2 + hgt - abs(j) // 2):
                big.set(x, y, z, PURPUR if y % 3 else END_BRICKS)
        if hgt > 6:                                         # a fallen lintel
            for j in range(-2, 3):
                big.set(int(rx - math.sin(a) * j), F + 2 + hgt - 1, int(rz + math.cos(a) * j), END_BRICKS)
    for i in range(4):                                      # four bastions jut out over the void
        a = (i + 0.5) / 4 * math.tau
        bx, bz = c + math.cos(a) * 56, c + math.sin(a) * 56
        for x in range(int(bx) - 8, int(bx) + 9):
            for z in range(int(bz) - 8, int(bz) + 9):
                dd = math.hypot(x - bx, z - bz)
                if dd >= 6.5 or not (0 <= x < N and 0 <= z < N):
                    continue
                for y in range(F - int(9 * (1 - dd / 6.5) ** 0.7) - 2, F):
                    big.set(x, y, z, stone if (x + y + z) % 5 else END_STONE)
                big.set(x, F, z, END_BRICKS if dd < 4.5 else OBSIDIAN)
                if 5.4 <= dd:
                    big.set(x, F + 1, z, brick)
        for j in range(-1, 2):                              # open the rim towards the bastion
            for y in (F + 1, F + 2, F + 3):
                big.b.pop((int(c + math.cos(a) * (THRONE_R + 2) - math.sin(a) * j),
                           y, int(c + math.sin(a) * (THRONE_R + 2) + math.cos(a) * j)), None)
        sx_, sz_ = int(bx), int(bz)                         # an obsidian spire crowned with crystal
        for y in range(F + 1, F + 15):
            r = 1 if y < F + 10 else 0
            for x in range(sx_ - r, sx_ + r + 1):
                for z in range(sz_ - r, sz_ + r + 1):
                    big.set(x, y, z, CRYING if (y - F) % 5 == 0 else OBSIDIAN)
        for k in range(4):
            big.set(sx_, F + 15 + k, sz_, crystal if k != 1 else AMETHYST)
        for (dx_, dz_) in ((3, 0), (-3, 0), (0, 3), (0, -3)):
            big.set(sx_ + dx_, F + 1, sz_ + dz_, OBSIDIAN)
            big.set(sx_ + dx_, F + 2, sz_ + dz_, PEARL)
            braziers.append([sx_ + dx_ + ox + 0.5, F + 3 + oy, sz_ + dz_ + oz + 0.5])
    for _ in range(10):                                     # void-crystal shards adrift above the rim
        a = rnd.random() * math.tau
        r = rnd.uniform(THRONE_R - 6, THRONE_R + 8)
        x0, z0 = int(c + math.cos(a) * r), int(c + math.sin(a) * r)
        y0 = F + rnd.randint(16, 23)
        for k in range(rnd.randint(2, 4)):
            big.set(x0, y0 + k, z0, crystal if k % 2 == 0 else AMETHYST)
        big.set(x0, y0 - 1, z0, AMETHYST)
    # hanging crystals under the rock
    for _ in range(70):
        x, z = rnd.randint(14, N - 15), rnd.randint(14, N - 15)
        ys = [y for y in range(F + 1) if big.get(x, y, z)]
        if ys:
            for k in range(rnd.randint(1, 6)):
                big.set(x, min(ys) - 1 - k, z, crystal if k % 3 else AMETHYST)
    # ---------------------------------------------------------------- split into four tiles
    tiles = {}
    for name, (ix, iz) in (('nw', (0, 0)), ('ne', (1, 0)), ('sw', (0, 1)), ('se', (1, 1))):
        G = Grid((THRONE_TILE, THRONE_H, THRONE_TILE))
        for (x, y, z), b in big.b.items():
            if ix * THRONE_TILE <= x < (ix + 1) * THRONE_TILE and iz * THRONE_TILE <= z < (iz + 1) * THRONE_TILE:
                G.b[(x - ix * THRONE_TILE, y, z - iz * THRONE_TILE)] = b
        tiles[f'rift_throne_{name}'] = G
    THRONE.clear()
    THRONE.update(center=[ox + int(c), oy + F, oz + int(c)], floor_y=oy + F, radius=THRONE_R,
                  pillars=pillars, braziers=braziers,
                  tiles={k: [ox + ix * THRONE_TILE, oy, oz + iz * THRONE_TILE]
                         for k, (ix, iz) in (('rift_throne_nw', (0, 0)), ('rift_throne_ne', (1, 0)),
                                             ('rift_throne_sw', (0, 1)), ('rift_throne_se', (1, 1)))})
    return tiles, big


def build_rift_structures():
    th = THEMES['rift']
    S = {}
    # arrival isle with the return gateway
    G = Grid((48, 40, 48))
    tops = island(G, 24, 24, 24, 19, 20, 101, th, trees=4, crystals=5, ore=0.03, flat=False)
    for x in range(19, 30):
        for z in range(19, 30):
            if 20 <= x <= 28 and 20 <= z <= 28:
                G.set(x, 24, z, th['polished'] if (x + z) % 2 else th['brick'])
            for y in range(25, 40):          # clear terrain + trees off the plaza so the gateway stands free
                G.b.pop((x, y, z), None)
    gateway(G, 23, 25, 24, th['fancy'], 'rift_portal', 'x')
    for (x, z) in ((20, 20), (28, 20), (20, 28), (28, 28)):
        G.set(x, 25, z, th['brick'])
        G.set(x, 26, z, th['crystal'])
    S['rift_arrival'] = G
    # the Throne of Vorthanax - the boss arena, four tiles (see build_throne)
    S.update(build_throne(th)[0])
    # scattered isles of several sizes
    for i, (R, depth, trees, cr) in enumerate([(9, 10, 1, 2), (13, 14, 2, 3), (17, 18, 3, 4), (21, 22, 4, 6), (11, 12, 0, 6)]):
        size = (R * 2 + 10, depth + 22, R * 2 + 10)
        G = Grid(size)
        island(G, size[0] // 2, size[2] // 2, depth + 6, R, depth, 200 + i, th, trees=trees, crystals=cr,
               ore=0.05, ruins=(i % 2 == 1))
        S[f'rift_isle_{i}'] = G
    # clouds (walkable, see-through)
    for i, R in enumerate((7, 10, 13)):
        size = (R * 2 + 8, 10, R * 2 + 8)
        G = Grid(size)
        cloud(G, size[0] // 2, 5, size[2] // 2, R, 300 + i, th)
        if i == 2:
            cloud(G, size[0] // 2 + R // 2, 6, size[2] // 2 - R // 3, R // 2, 310, th)
        S[f'rift_cloud_{i}'] = G
    return S


def build_abyss_structures():
    th = THEMES['abyss']
    S = {}
    G = Grid((44, 36, 44))
    island(G, 22, 22, 22, 17, 18, 401, th, crystals=4, ore=0.08)
    for x in range(18, 27):
        for z in range(18, 27):
            G.set(x, 22, z, th['brick'])
            for y in range(23, 32):
                G.b.pop((x, y, z), None)
    gateway(G, 21, 23, 22, th['fancy'], 'cinder_portal', 'x')
    S['abyss_arrival'] = G
    # the Caldera - Pyrathrax arena
    G = Grid((64, 44, 64))
    c = 32
    rnd = random.Random(77)
    for x in range(64):
        for z in range(64):
            d = math.hypot(x - c + 0.5, z - c + 0.5)
            if d < 31:
                rim = max(0, d - 22)
                ty = 24 + int(rim * 0.9 + (fbm(3, x, z, 5) + 1) * (1.5 if d > 22 else 0.3))
                for y in range(24 - int(14 * (1 - d / 31) ** 0.6) - 2, ty + 1):
                    b = th['stone']
                    if y == ty:
                        b = th['top'] if d > 22 else (th['ore'] if (fbm(8, x, z, 4) > 0.25) else th['brick'])
                    G.set(x, y, z, b)
                if d < 22 and rnd.random() < 0.012:
                    G.set(x, ty, z, th['fancy'])
    for i in range(8):
        a = i / 8 * math.tau
        px, pz = int(c + math.cos(a) * 27), int(c + math.sin(a) * 27)
        hgt = rnd.randint(6, 12)
        for y in range(28, 28 + hgt):
            G.set(px, y, pz, th['stone'])
            if y % 3 == 0:
                G.set(px + 1, y, pz, th['stone'])
        G.set(px, 28 + hgt, pz, th['crystal'])
    S['abyss_caldera'] = G
    # the Colossus Pit - flat basalt plateau where the titan rises
    G = Grid((64, 40, 64))
    island(G, 32, 32, 22, 29, 18, 455, th, crystals=6, ore=0.1, flat=True)
    for x in range(64):
        for z in range(64):
            d = math.hypot(x - 32, z - 32)
            if d < 7:
                for y in range(18, 23):
                    G.set(x, y, z, th['ore'] if d < 5 else th['brick'])
            if 7 <= d < 8:
                G.set(x, 23, z, th['brick'])
    S['abyss_colossus_pit'] = G
    for i, (R, depth) in enumerate([(10, 10), (14, 14), (19, 18), (12, 20)]):
        size = (R * 2 + 10, depth + 22, R * 2 + 10)
        G = Grid(size)
        island(G, size[0] // 2, size[2] // 2, depth + 6, R, depth, 500 + i, th, crystals=3 + i, ore=0.09, ruins=True)
        S[f'abyss_isle_{i}'] = G
    for i, R in enumerate((8, 12)):
        size = (R * 2 + 8, 10, R * 2 + 8)
        G = Grid(size)
        cloud(G, size[0] // 2, 5, size[2] // 2, R, 600 + i, th, flat=0.35)
        S[f'abyss_cloud_{i}'] = G
    return S


def structure_index(S):
    """sizes for the script (placement offsets)"""
    return {k: list(v.size) for k, v in S.items()}


def recipes():
    R = {}

    def shaped(name, pat, key, result, count=1, tag="crafting_table"):
        R[name] = {"format_version": "1.20.10", "minecraft:recipe_shaped": {
            "description": {"identifier": f"{NS}:{name}"}, "tags": [tag], "pattern": pat,
            "key": {k: {"item": v} for k, v in key.items()},
            "unlock": [{"item": list(key.values())[0]}],
            "result": {"item": result, "count": count}}}

    def shapeless(name, ing, result, count=1):
        R[name] = {"format_version": "1.20.10", "minecraft:recipe_shapeless": {
            "description": {"identifier": f"{NS}:{name}"}, "tags": ["crafting_table"],
            "unlock": [{"item": ing[0]}],
            "ingredients": [{"item": i} for i in ing], "result": {"item": result, "count": count}}}
    shapeless('riftwood_planks', [f'{NS}:riftwood_log'], f'{NS}:riftwood_planks', 4)
    shaped('voidstone_bricks', ['VV', 'VV'], {'V': f'{NS}:voidstone'}, f'{NS}:voidstone_bricks', 4)
    shaped('polished_voidstone', ['VV', 'VV'], {'V': f'{NS}:voidstone_bricks'}, f'{NS}:polished_voidstone', 4)
    shaped('chiseled_voidstone', ['V', 'S'], {'V': f'{NS}:voidstone_bricks', 'S': f'{NS}:rift_shard'}, f'{NS}:chiseled_voidstone', 1)
    shaped('cinder_bricks', ['CC', 'CC'], {'C': f'{NS}:cinder_stone'}, f'{NS}:cinder_bricks', 4)
    shaped('rift_crystal_block', ['SS', 'SS'], {'S': f'{NS}:rift_shard'}, f'{NS}:rift_crystal_block', 1)
    shaped('rift_cloud', ['SFS'], {'S': 'minecraft:white_wool', 'F': 'minecraft:phantom_membrane'}, f'{NS}:rift_cloud', 6)
    return R
