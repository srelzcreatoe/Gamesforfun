"""Shared pack generator for the script-driven KAIJU bosses (Cinderwake, Skarnox).
A Kaiju spec describes one boss; write(spec, BP, RP) emits:
  RP: geometry (+ optional glow-overlay geometry), stage textures, animations, controllers,
      render controllers, client entities (boss, corpse, hitbox part), particles
  BP: boss / part / corpse entities, the baked pose table  scripts/<key>_pose_data.js
and returns {'lang', 'sounds'} for the main builder to merge.

Hitboxes: every body part is its own invisible entity (<key>_part) with a size-class component
group; the script teleports them every tick from the baked pose table (same animations the client
plays) and forwards their damage to the boss times the part's multiplier.

Glow overlay: a second geometry holding only the glowing cubes (inflated slightly), each in a leaf
bone 'g_<bone>' that follows the real bone, drawn emissive and unlit by its own render controller
while the int property <ns>:charge > 0. Leaf bones are switched on one by one as charge rises,
so the glow can travel along the body (e.g. the reef vents lighting tail to head)."""
import json, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import Model, bone_matrices, to3, face_texel_points, FACES
from molang import pose_from_anims

NS = 'vorthanax'


def W(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        if isinstance(obj, str):
            f.write(obj)
        else:
            json.dump(obj, f, indent=2)


class Kaiju:
    """plain attribute bag; see gen_cinderwake.py for a filled-in example"""
    key = ''                  # entity id suffix: vorthanax:<key>, <key>_part, <key>_corpse
    js_name = ''              # exported const in <key>_pose_data.js
    scale = 2.5
    max_hp = 3000
    collision = (3.0, 6.0)
    families = ['vorthanax', 'kaiju', 'boss', 'mob']
    egg = ('#0f1838', '#4ad2f2')
    parts = []                # (name, bone, point px, (w, h) blocks, mult)
    anchors = []              # (name, bone, locator name)
    glow = None               # {'leaves': [(leaf, bone, mats, molang visibility)], 'paint': fn(model, cube, face) -> rgba}
    vis = (72, 44, (0, 14, 0))
    extra_props = {}
    anim_fx = {}              # anim name -> {'sound_effects': {...}, 'particle_effects': {...}}
    client_particles = {}     # short name -> particle id (for anim_fx)
    client_sounds = {}        # short name -> sound event
    lang = {}
    sounds = {}
    particles = {}            # file stem -> particle json
    walk_avg = {'idle': (4.0, 4), 'walk': (2.4, 6)}   # mode name -> (length, samples) for averaged poses
    corpse_fade = False       # opt-in: the corpse gets the <ns>:charge property (default 8) and swaps to the
                              # 'dead' texture (tex['dead']) once the script drops it to 0 (its glow going out)
    corpse_still = False      # opt-in: the corpse plays only its death animation, not the always-on 'base'
                              # breathing and swaying (so a body lying on its side keeps still)


# ----------------------------------------------------------------- glow overlay geometry
def glow_model(spec, M):
    G = Model(M.identifier + '_glow')
    for n in M.order:
        b = M.bones[n]
        G.bone(n, b.parent, b.pivot, b.rot)
    for leaf, bone, mats, _ in spec.glow['leaves']:
        g = G.bone(leaf, bone, M.bones[bone].pivot)
        for c in M.bones[bone].cubes:
            if c.mat in mats:
                g.box(c.origin, c.size, c.mat, rot=c.rot, pivot=c.pivot, inflate=spec.glow.get('inflate', 0.2),
                      uvkey=c.uvkey, grad=c.grad)
    G.pack(width=spec.glow.get('tex_w', 256))
    return G


def paint_glow_model(spec, G):
    img = np.zeros((G.tex_h, G.tex_w, 4))
    done = set()
    for c in G.cubes():
        key = c.uvkey if c.uvkey is not None else id(c)
        if key in done:
            continue
        done.add(key)
        for fname in FACES:
            r = face_texel_points(c, fname)
            if r is None:
                continue
            (fx, fy, fw, fh), P, n3, s, t = r
            rgba = spec.glow['paint'](c, fname, P, n3, fw, fh)
            fx, fy = int(fx), int(fy)
            img[fy:fy + fh, fx:fx + fw] = rgba
    return Image.fromarray(np.clip(img, 0, 255).round().astype(np.uint8), 'RGBA')


# ----------------------------------------------------------------- baked poses
def part_points(spec, M):
    pts = [(bone, p) for _, bone, p, _, _ in spec.parts]
    for _, bone, loc in spec.anchors:
        pts.append((bone, tuple(M.bones[bone].locators[loc])))
    return pts


def eval_points(spec, M, pose, pts):
    mats = bone_matrices(M, pose)
    s = spec.scale / 16.0
    out = []
    for bone, p in pts:
        q = mats[bone] @ np.r_[to3(p), 1.0]
        out.append([round(-q[0] * s, 2), round(q[1] * s, 2), round(-q[2] * s, 2)])   # x=left y=up z=forward
    return out


def size_classes(spec):
    return sorted({p[3] for p in spec.parts})


def pose_data(spec, M, A, modes, actions):
    pts = part_points(spec, M)

    def at(lst):
        return eval_points(spec, M, pose_from_anims([(A['base'], 0.0)] + lst, {'Q': {'life_time': 0.0}}), pts)

    poses = {}
    for mname, mid in modes.items():
        L, n = spec.walk_avg.get(mname, (A[mname].get('animation_length', 2.0), 4))
        acc = np.mean([np.array(at([(A[mname], t)])) for t in np.linspace(0, L, n, endpoint=False)], 0)
        poses[f'{mid}:0'] = [np.round(acc, 2).tolist()]
    for act, aid in actions.items():
        an = A[act]
        L = an['animation_length']
        frames = []
        t = 0.0
        while t <= L + 1e-6:
            frames.append(at([(A['idle'], t), (an, t)]))
            t += 0.1
        poses[f'0:{aid}'] = frames
    if spec.corpse_still:
        death = [eval_points(spec, M, pose_from_anims([(A['death'], t)], {'Q': {'life_time': 0.0}}), pts)
                 for t in np.arange(0, A['death']['animation_length'] + 0.01, 0.5)]
    else:
        death = [at([(A['idle'], 0.0), (A['death'], t)]) for t in np.arange(0, A['death']['animation_length'] + 0.01, 0.5)]
    lens = {nm: int(round(A[nm]['animation_length'] * 20)) for nm in actions}
    SC = size_classes(spec)
    parts_js = [{"name": n, "cls": SC.index(sz), "mult": m, "h": sz[1], "w": sz[0]} for n, _, _, sz, m in spec.parts]
    data = {"parts": parts_js, "anchors": [a[0] for a in spec.anchors], "modes": modes, "actions": actions,
            "ticks": lens, "poses": poses, "death": death}
    return (f"// generated by build/gen_kaiju.py - {spec.key} hitbox + effect anchors per pose "
            f"(blocks, x=left y=up z=forward)\nexport const {spec.js_name} = " +
            json.dumps(data, separators=(',', ':')) + ";\n")


# ----------------------------------------------------------------- resource pack
def anim_json(spec, A):
    out = {}
    for name, an in A.items():
        a = {k: v for k, v in an.items() if not k.startswith('_')}
        a.update(spec.anim_fx.get(name, {}))
        out[f'animation.{NS}.{spec.key}.{name}'] = a
    return {"format_version": "1.8.0", "animations": out}


def controllers(spec, modes, actions):
    k = spec.key
    st = {}
    for nm, v in modes.items():
        st[nm] = {"animations": [nm],
                  "transitions": [{o: f"q.property('{NS}:mode') == {ov}"} for o, ov in modes.items() if o != nm],
                  "blend_transition": 0.4}
    ast = {"none": {"transitions": [{nm: f"q.property('{NS}:action') == {v}"} for nm, v in actions.items()]}}
    for nm, v in actions.items():
        ast[nm] = {"animations": [nm], "transitions": [{"none": f"q.property('{NS}:action') != {v}"}],
                   "blend_transition": 0.3}
    return {"format_version": "1.10.0", "animation_controllers": {
        f"controller.animation.{NS}.{k}.locomotion": {"initial_state": "idle", "states": st},
        f"controller.animation.{NS}.{k}.action": {"initial_state": "none", "states": ast}}}


def render_controllers(spec):
    k = spec.key
    rc = {
        f"controller.render.{NS}.{k}": {
            "arrays": {"textures": {"Array.skins": ["Texture.p1", "Texture.p1", "Texture.p2", "Texture.p3"]}},
            "geometry": "Geometry.default",
            "materials": [{"*": "Material.default"}],
            "textures": [f"Array.skins[q.property('{NS}:phase')]"],
            "part_visibility": [{"*": "q.is_alive"}]},
        f"controller.render.{NS}.{k}_corpse": {
            "geometry": "Geometry.default",
            "materials": [{"*": "Material.default"}],
            "textures": ["Texture.default"]},
    }
    if spec.corpse_fade:
        rc[f"controller.render.{NS}.{k}_corpse_fade"] = {
            "arrays": {"textures": {"Array.skins": ["Texture.dead", "Texture.default"]}},
            "geometry": "Geometry.default",
            "materials": [{"*": "Material.default"}],
            "textures": [f"Array.skins[math.clamp(q.property('{NS}:charge'), 0, 1)]"]}
    if spec.glow:
        vis = [{"*": "true"}] + [{leaf: expr} for leaf, _, _, expr in spec.glow['leaves']]
        rc[f"controller.render.{NS}.{k}_glow"] = {
            "geometry": "Geometry.glow",
            "materials": [{"*": "Material.glow"}],
            "textures": ["Texture.glow"],
            "ignore_lighting": True,
            "part_visibility": vis}
    return {"format_version": "1.10.0", "render_controllers": rc}


def rp_entities(spec, A):
    k = spec.key
    anims = {n: f"animation.{NS}.{k}.{n}" for n in A}
    anims["locomotion"] = f"controller.animation.{NS}.{k}.locomotion"
    anims["action"] = f"controller.animation.{NS}.{k}.action"
    mats = {"default": "entity_emissive_alpha"}
    tex = {f"p{i}": f"textures/entity/{NS}/{k}_stage{i}" for i in (1, 2, 3)}
    geo = {"default": f"geometry.{NS}.{k}"}
    rcs = [f"controller.render.{NS}.{k}"]
    if spec.glow:
        mats["glow"] = "entity_emissive_alpha"
        tex["glow"] = f"textures/entity/{NS}/{k}_glow"
        geo["glow"] = f"geometry.{NS}.{k}_glow"
        rcs.append({f"controller.render.{NS}.{k}_glow": f"q.is_alive && q.property('{NS}:charge') > 0"})
    boss = {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": f"{NS}:{k}",
        "materials": mats, "textures": tex, "geometry": geo,
        "scripts": {"scale": str(spec.scale), "animate": ["base", "locomotion", "action"]},
        "animations": anims,
        "particle_effects": dict(spec.client_particles),
        "sound_effects": dict(spec.client_sounds),
        "render_controllers": rcs,
        "spawn_egg": {"base_color": spec.egg[0], "overlay_color": spec.egg[1]},
        "enable_attachables": False}}}
    corpse = {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": f"{NS}:{k}_corpse",
        "materials": {"default": "entity_emissive_alpha"},
        "textures": {"default": f"textures/entity/{NS}/{k}_stage3"},
        "geometry": {"default": f"geometry.{NS}.{k}"},
        "scripts": {"scale": str(spec.scale), "animate": ["base", "death"]},
        "animations": {"base": f"animation.{NS}.{k}.base", "death": f"animation.{NS}.{k}.death"},
        "particle_effects": dict(spec.client_particles),
        "render_controllers": [f"controller.render.{NS}.{k}_corpse"],
        "enable_attachables": False}}}
    if spec.corpse_still:
        d = corpse["minecraft:client_entity"]["description"]
        d["scripts"]["animate"] = ["death"]
        d["animations"] = {"death": f"animation.{NS}.{k}.death"}
    if spec.corpse_fade:
        d = corpse["minecraft:client_entity"]["description"]
        d["textures"]["dead"] = f"textures/entity/{NS}/{k}_dead"
        d["render_controllers"] = [f"controller.render.{NS}.{k}_corpse_fade"]
    part = {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": f"{NS}:{k}_part",
        "materials": {"default": "entity_alphatest"},
        "textures": {"default": f"textures/entity/{NS}/{k}_stage1"},
        "geometry": {"default": f"geometry.{NS}.kaiju_part"},
        "render_controllers": [f"controller.render.{NS}.{k}_corpse"],
        "enable_attachables": False}}}
    return {k: boss, f'{k}_corpse': corpse, f'{k}_part': part}


def part_geo():
    return {"format_version": "1.12.0", "minecraft:geometry": [{
        "description": {"identifier": f"geometry.{NS}.kaiju_part", "texture_width": 16, "texture_height": 16,
                        "visible_bounds_width": 1, "visible_bounds_height": 1, "visible_bounds_offset": [0, 0.5, 0]},
        "bones": [{"name": "root", "pivot": [0, 0, 0]}]}]}


# ----------------------------------------------------------------- behavior pack
def ds_triggers():
    trig = [{"on_damage": {"filters": {"any_of": [
        {"test": "is_family", "subject": "other", "value": "vorthanax"},
        {"test": "is_family", "subject": "other", "value": "vorthanax_part"}]}}, "deals_damage": "no"}]
    for c in ["fall", "fire", "fire_tick", "lava", "lightning", "drowning", "suffocation", "fly_into_wall", "magma",
              "freezing", "contact", "falling_block", "anvil", "stalactite", "stalagmite", "campfire", "soul_campfire",
              "temperature", "sonic_boom", "block_explosion"]:
        trig.append({"cause": c, "deals_damage": "no"})
    return trig


def bp_entities(spec):
    k = spec.key
    props = {f"{NS}:mode": {"type": "int", "range": [0, 3], "default": 0, "client_sync": True},
             f"{NS}:action": {"type": "int", "range": [0, 15], "default": 0, "client_sync": True},
             f"{NS}:phase": {"type": "int", "range": [0, 3], "default": 0, "client_sync": True}}
    props.update(spec.extra_props)
    boss = {"format_version": "1.21.100", "minecraft:entity": {
        "description": {"identifier": f"{NS}:{k}", "is_spawnable": True, "is_summonable": True, "properties": props},
        "component_groups": {
            f"{NS}:vulnerable": {"minecraft:damage_sensor": {"triggers": ds_triggers()}},
            f"{NS}:invulnerable": {"minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": "no"}]}},
        },
        "components": {
            "minecraft:type_family": {"family": list(spec.families)},
            "minecraft:health": {"value": spec.max_hp, "max": spec.max_hp},
            "minecraft:boss": {"hud_range": 128, "should_darken_sky": True},
            "minecraft:collision_box": {"width": spec.collision[0], "height": spec.collision[1]},
            "minecraft:physics": {"has_gravity": True, "has_collision": True},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:push_through": {"value": 1},
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:fire_immune": {},
            "minecraft:persistent": {},
            "minecraft:movement": {"value": 0.0},
            "minecraft:body_rotation_always_follows_head": {},
            "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_air": True,
                                     "breathes_water": True, "breathes_lava": True},
            "minecraft:conditional_bandwidth_optimization": {"default_values": {
                "max_optimized_distance": 192.0, "max_dropped_ticks": 1, "use_motion_prediction_hints": True}},
            "minecraft:tick_world": {"never_despawn": True, "radius": 3},
            "minecraft:experience_reward": {"on_death": "0"},
            "minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": "no"}]},
        },
        "events": {
            "minecraft:entity_spawned": {"add": {"component_groups": [f"{NS}:invulnerable"]}},
            f"{NS}:make_vulnerable": {"remove": {"component_groups": [f"{NS}:invulnerable"]},
                                      "add": {"component_groups": [f"{NS}:vulnerable"]}},
            f"{NS}:make_invulnerable": {"remove": {"component_groups": [f"{NS}:vulnerable"]},
                                        "add": {"component_groups": [f"{NS}:invulnerable"]}},
        }}}
    SC = size_classes(spec)
    groups = {f"{NS}:ks{i}": {"minecraft:collision_box": {"width": w, "height": h}} for i, (w, h) in enumerate(SC)}
    part = {"format_version": "1.21.100", "minecraft:entity": {
        "description": {"identifier": f"{NS}:{k}_part", "is_spawnable": False, "is_summonable": True},
        "component_groups": groups,
        "components": {
            "minecraft:type_family": {"family": ["vorthanax_part", "inanimate"]},
            "minecraft:health": {"value": 5000, "max": 5000},
            "minecraft:collision_box": {"width": 2.0, "height": 2.0},
            "minecraft:physics": {"has_gravity": False, "has_collision": False},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:fire_immune": {},
            "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_air": True,
                                     "breathes_water": True, "breathes_lava": True},
            "minecraft:damage_sensor": {"triggers": [
                {"on_damage": {"filters": {"any_of": [
                    {"test": "is_family", "subject": "other", "value": "vorthanax"},
                    {"test": "is_family", "subject": "other", "value": "vorthanax_part"}]}}, "deals_damage": "no"},
                {"cause": "entity_attack", "deals_damage": "yes"},
                {"cause": "projectile", "deals_damage": "yes"},
                {"cause": "magic", "deals_damage": "yes"},
                {"cause": "all", "deals_damage": "no"}]},
            "minecraft:conditional_bandwidth_optimization": {"default_values": {
                "max_optimized_distance": 160.0, "max_dropped_ticks": 0, "use_motion_prediction_hints": False}},
            "minecraft:experience_reward": {"on_death": "0"},
        },
        "events": {f"{NS}:ksize_{i}": {"add": {"component_groups": [f"{NS}:ks{i}"]}} for i in range(len(SC))}}}
    corpse = {"format_version": "1.21.100", "minecraft:entity": {
        "description": {"identifier": f"{NS}:{k}_corpse", "is_spawnable": False, "is_summonable": True},
        "components": {
            "minecraft:type_family": {"family": ["vorthanax_corpse", "inanimate"]},
            "minecraft:body_rotation_always_follows_head": {},
            "minecraft:health": {"value": 100, "max": 100},
            "minecraft:collision_box": {"width": 1.0, "height": 1.0},
            "minecraft:physics": {"has_gravity": False, "has_collision": False},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:fire_immune": {},
            "minecraft:persistent": {},
            "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_air": True,
                                     "breathes_water": True},
            "minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": "no"}]},
            "minecraft:experience_reward": {"on_death": "0"},
        }}}
    if spec.corpse_fade:
        corpse["minecraft:entity"]["description"]["properties"] = {
            f"{NS}:charge": {"type": "int", "range": [0, 8], "default": 8, "client_sync": True}}
    return {k: boss, f'{k}_part': part, f'{k}_corpse': corpse}


# ----------------------------------------------------------------- main
def write(spec, BP, RP, M, tex, A, modes, actions):
    k = spec.key
    W(f'{RP}/models/entity/{NS}_{k}.geo.json', M.to_json(vis_w=spec.vis[0], vis_h=spec.vis[1], vis_off=spec.vis[2]))
    W(f'{RP}/models/entity/{NS}_kaiju_part.geo.json', part_geo())
    os.makedirs(f'{RP}/textures/entity/{NS}', exist_ok=True)
    for ph, im in tex.items():
        im.save(f'{RP}/textures/entity/{NS}/{k}_dead.png' if ph == 'dead' else f'{RP}/textures/entity/{NS}/{k}_stage{ph}.png')
    if spec.glow:
        G = glow_model(spec, M)
        W(f'{RP}/models/entity/{NS}_{k}_glow.geo.json', G.to_json(vis_w=spec.vis[0], vis_h=spec.vis[1], vis_off=spec.vis[2]))
        paint_glow_model(spec, G).save(f'{RP}/textures/entity/{NS}/{k}_glow.png')
    W(f'{RP}/animations/{NS}_{k}.animation.json', anim_json(spec, A))
    W(f'{RP}/animation_controllers/{NS}_{k}.animation_controllers.json', controllers(spec, modes, actions))
    W(f'{RP}/render_controllers/{NS}_{k}.render_controllers.json', render_controllers(spec))
    for name, v in rp_entities(spec, A).items():
        W(f'{RP}/entity/{NS}_{name}.entity.json', v)
    for name, v in spec.particles.items():
        W(f'{RP}/particles/{NS}_{name}.json', v)
    for name, v in bp_entities(spec).items():
        W(f'{BP}/entities/{NS}_{name}.json', v)
    W(f'{BP}/scripts/{k}_pose_data.js', pose_data(spec, M, A, modes, actions))
    return {'lang': dict(spec.lang), 'sounds': dict(spec.sounds)}
