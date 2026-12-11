"""THE WITHER LORD ARMOUR - four vanilla-style armour pieces forged from the Lord's Dread Plates, on the same
humanoid rig as the Hydra armour (gen_gear._humanoid: root > waist > body > head / arms, root > legs):

  witherlord_helmet      the Crown-Helm: a closed black helm with soul-lit eye slits and a gold band, five short
                         crown spires on top (bone wl_crown)
  witherlord_chestplate  the Dread Cuirass: black plate with a bone rib-cage breastplate round a soul core, layered
                         pauldrons with a low bone spike each (bones wl_spike_l / wl_spike_r) and a short tattered
                         violet half-cape below the shoulder blades (bone wl_cape)
  witherlord_leggings    the Greaves: a gilded belt, thigh plates and bone knee cops (on the leg bones)
  witherlord_boots       the Sabatons: plated boots with gold cuffs and pointed toe caps

The shells sit on the vanilla armour layers (inflate 1.0 / 0.5) like any armour; only the protruding bones
(wl_*) are clip-tested, against every other piece of this set and of the Hydra set worn in any mix, together
with the Hydra helmet's maw / horns and the Hydra wings against this set (clip_check, run by wl_clipcheck.py).

Textures: one 128-wide atlas painted with wl_paint (opaque) plus a glow copy whose soul fire is emissive."""
import itertools, math, os
import numpy as np
from PIL import Image
from geo import Model, bone_matrices, cube_local_corners, cube_matrix, face_texel_points, FACES
import wl_paint

NS = 'vorthanax'
PIECES = ['helmet', 'chestplate', 'leggings', 'boots']
ITEM = {k: f'witherlord_{k}' for k in PIECES}
PROTRUDE = {'helmet': ['wl_crown'], 'chestplate': ['wl_spike_l', 'wl_spike_r', 'wl_cape'], 'leggings': [], 'boots': []}


def _humanoid(M):
    M.bone('root', None, (0, 0, 0))
    M.bone('waist', 'root', (0, 12, 0))
    M.bone('body', 'waist', (0, 24, 0))


def models():
    out = {}
    # ------------------------------------------------------------ the Crown-Helm
    H = Model(f'geometry.{NS}.wl_helmet')
    _humanoid(H)
    hd = H.bone('head', 'body', (0, 24, 0))
    hd.box((-4, 24, -4), (8, 8, 8), 'iron', inflate=1.0)                       # the helm
    hd.box((-4, 24.5, -4.6), (8, 6, 1), 'iron', inflate=0.6, uvkey='wh_face')  # faceplate
    hd.box((-3, 28, -5.25), (2, 1, 0), 'eye', uvkey='wh_eyeR')                 # eye slits (soul fire)
    hd.box((1, 28, -5.25), (2, 1, 0), 'eye', uvkey='wh_eyeL')
    hd.box((-0.5, 24.2, -5.3), (1, 3, 1), 'gild')                              # nasal / breath slit bar
    hd.box((-4, 30.5, -4), (8, 2, 8), 'gild', inflate=1.25)                    # the crown band
    hd.box((-1, 31, -5.45), (2, 1, 0), 'soul', uvkey='wh_gem')                 # band jewel
    for sx in (1, -1):
        hd.box((sx * 5.2 - (1 if sx > 0 else 0), 25, -3), (1, 4, 5), 'bone')   # bone cheek guards
    cr = H.bone('wl_crown', 'head', (0, 33, 0))
    for x, h, z in ((-0.5, 4, -4.6), (-3.2, 3, -4.6), (2.2, 3, -4.6), (-4.6, 2, -1.5), (3.6, 2, -1.5)):
        cr.box((x, 33.6, z), (1, h, 1), 'gild', grad=('y', 33.6, 33.6 + h))
    cr.box((-0.5, 37.6, -4.6), (1, 1, 1), 'soul', uvkey='wh_tip')
    out['helmet'] = H
    # ------------------------------------------------------------ the Dread Cuirass
    C = Model(f'geometry.{NS}.wl_chestplate')
    _humanoid(C)
    b = C.bones['body']
    b.box((-4, 12, -2), (8, 12, 4), 'iron', inflate=1.01)
    b.box((-3, 14, -3.35), (6, 9, 1), 'blackbone', inflate=0.05)               # breastplate
    for y in (16, 18, 20):
        b.box((-3, y, -3.7), (6, 1, 1), 'bone', uvkey='wc_rib')                # the rib cage
    b.box((-0.5, 15, -3.85), (1, 7, 1), 'bone')                                # sternum
    b.box((-1, 18.5, -4.0), (2, 2, 1), 'soul', uvkey='wc_core')                # the soul core
    b.box((-4, 12.4, -2), (8, 1, 4), 'gild', inflate=1.12)                     # gilded hem
    b.box((-3.5, 14, 2.6), (7, 9, 1), 'blackbone', inflate=0.05)               # backplate
    # the mantle's tail: a tattered half-cape from the small of the back (x -2.5..2.5, so the arms swing past it;
    # its top stays under y 19, the plane the back of any helmet sweeps through when the wearer looks straight up)
    cp = C.bone('wl_cape', 'body', (0, 18.6, 3.5))
    cp.box((-2.5, 12.6, 3.3), (5, 6, 1), 'cloth', grad=('y', 18.6, 12.6))
    cp.box((-2.5, 17.6, 3.1), (5, 1, 1), 'gild', uvkey='wc_clasp')
    for nm, sx, sd in (('rightArm', -1, 'r'), ('leftArm', 1, 'l')):
        a = C.bone(nm, 'body', (sx * 5, 22, 0))
        a.box((sx * 6 - 2, 12, -2), (4, 12, 4), 'iron', inflate=1.0)
        a.box((sx * 6 - 2.5, 21, -3), (5, 3, 6), 'iron', inflate=0.6, uvkey='wc_paul')     # pauldron
        a.box((sx * 6 - 2.5, 19.6, -3), (5, 1, 6), 'gild', inflate=0.65, uvkey='wc_paul2')  # lower lame
        a.box((sx * 6 - 2, 13, -2), (4, 2, 4), 'gild', inflate=1.12, uvkey='wc_cuff')       # vambrace cuff
        s = C.bone(f'wl_spike_{sd}', nm, (sx * 7.6, 23.4, 0))      # splays out over the shoulder (+z: up-left leans out)
        s.box((sx * 7.6 - 0.5, 23.4, -0.5), (1, 3, 1), 'bone', rot=(0, 0, 70 * sx), pivot=(sx * 7.6, 23.4, 0),
              grad=('y', 23.4, 26.4))
    out['chestplate'] = C
    # ------------------------------------------------------------ the Greaves
    L = Model(f'geometry.{NS}.wl_leggings')
    _humanoid(L)
    b = L.bones['body']
    b.box((-4, 12, -2), (8, 3, 4), 'iron', inflate=0.55)
    b.box((-4, 12.5, -2), (8, 1, 4), 'gild', inflate=0.68)                     # the belt
    b.box((-1, 12.2, -2.95), (2, 2, 1), 'soul', uvkey='wl_buckle')
    for nm, sx in (('rightLeg', -1), ('leftLeg', 1)):
        lg = L.bone(nm, 'root', (sx * 1.9, 12, 0))
        lg.box((sx * 1.9 - 2, 0, -2), (4, 12, 4), 'iron', inflate=0.5)
        lg.box((sx * 1.9 - 2, 8, -2.75), (4, 3, 1), 'blackbone', inflate=0.1, uvkey='wl_thigh')   # thigh plate
        lg.box((sx * 1.9 - 1.5, 5, -2.85), (3, 2, 1), 'bone', uvkey='wl_knee')                    # knee cop
        lg.box((sx * 1.9 - 1.5, 7.2, -2.95), (3, 0, 1), 'gild', uvkey='wl_kneeband')
    out['leggings'] = L
    # ------------------------------------------------------------ the Sabatons
    B = Model(f'geometry.{NS}.wl_boots')
    _humanoid(B)
    for nm, sx in (('rightLeg', -1), ('leftLeg', 1)):
        lg = B.bone(nm, 'root', (sx * 1.9, 12, 0))
        lg.box((sx * 1.9 - 2, 0, -2), (4, 5, 4), 'iron', inflate=1.0)
        lg.box((sx * 1.9 - 2, 4, -2), (4, 1, 4), 'gild', inflate=1.12, uvkey='wb_cuff')
        lg.box((sx * 1.9 - 1.5, -1, -3.8), (3, 2, 1), 'iron', uvkey='wb_toe')            # pointed toe cap
        lg.box((sx * 1.9 - 0.5, -1, -4.6), (1, 1, 1), 'gild', uvkey='wb_tip')
        lg.box((sx * 1.9 - 1.5, 2, -3.05), (3, 1, 0), 'soul', uvkey='wb_rune')
    out['boots'] = B
    return out


# ================================================================================================ textures
def textures(M):
    """pack the four models into one 128-wide atlas -> (opaque, glow) images (glow: soul fire emissive)"""
    big = Model('tmp')
    pairs = []
    for k, m in M.items():
        for nme in m.order:
            bb = m.bones[nme]
            nb = big.bone(f'{k}.{nme}', None, bb.pivot, bb.rot)
            for c in bb.cubes:
                c2 = nb.box(c.origin, c.size, c.mat, rot=c.rot, pivot=c.pivot, inflate=c.inflate,
                            uvkey=(k + str(c.uvkey)) if c.uvkey else None, grad=c.grad, tag=c.tag)
                pairs.append((c, c2))
    big.pack(width=128, pad=1)
    for c, c2 in pairs:
        c.uv = c2.uv
    for m in M.values():
        m.tex_w, m.tex_h = big.tex_w, big.tex_h
    glow = wl_paint.paint(big, stage=1, glow=60.0)
    a = np.asarray(glow).copy()
    opaque = a.copy()
    opaque[..., 3] = np.where(a[..., 3] > 0, 255, 0)
    # every face of a cube is filled; empty atlas space stays transparent
    return Image.fromarray(opaque, 'RGBA'), Image.fromarray(a, 'RGBA')


# ================================================================================================ pack files
def attachables():
    out = {}
    setup = {'helmet': "variable.helmet_layer_visible = 0.0;", 'chestplate': "variable.chest_layer_visible = 0.0;",
             'leggings': "variable.leg_layer_visible = 0.0;", 'boots': "variable.boot_layer_visible = 0.0;"}
    for k in PIECES:
        d = {"identifier": f"{NS}:{ITEM[k]}",
             "materials": {"default": "armor", "enchanted": "armor_enchanted", "glow": "entity_emissive_alpha"},
             "textures": {"default": f"textures/models/armor/{NS}_witherlord",
                          "glow": f"textures/models/armor/{NS}_witherlord_glow",
                          "enchanted": "textures/misc/enchanted_actor_glint"},
             "geometry": {"default": f"geometry.{NS}.wl_{k}"},
             "scripts": {"parent_setup": setup[k]},
             "render_controllers": [f"controller.render.{NS}.wl_armor"]}
        out[ITEM[k]] = {"format_version": "1.10.0", "minecraft:attachable": {"description": d}}
    return out


def render_controllers():
    # the soul fire always burns (emissive); an enchanted piece shows the glint over the plain texture instead
    return {"format_version": "1.8.0", "render_controllers": {
        f"controller.render.{NS}.wl_armor": {
            "geometry": "Geometry.default",
            "materials": [{"*": "variable.is_enchanted ? Material.enchanted : Material.glow"}],
            "textures": ["variable.is_enchanted ? Texture.default : Texture.glow", "Texture.enchanted"]}}}


ARMOR = [  # piece, slot, protection, durability, enchant slot, creative group
    ('helmet', "slot.armor.head", 6, 1036, "armor_head", "minecraft:itemGroup.name.helmet"),
    ('chestplate', "slot.armor.chest", 16, 1508, "armor_torso", "minecraft:itemGroup.name.chestplate"),
    ('leggings', "slot.armor.legs", 12, 1414, "armor_legs", "minecraft:itemGroup.name.leggings"),
    ('boots', "slot.armor.feet", 6, 1226, "armor_feet", "minecraft:itemGroup.name.boots"),
]
NAMES = {'helmet': "§3Wither Lord Crown-Helm", 'chestplate': "§3Wither Lord Cuirass",
         'leggings': "§3Wither Lord Greaves", 'boots': "§3Wither Lord Sabatons"}


def items():
    out = {}
    for k, slot, prot, dur, ench, grp in ARMOR:
        name = ITEM[k]
        out[name] = {"format_version": "1.21.100", "minecraft:item": {
            "description": {"identifier": f"{NS}:{name}", "menu_category": {"category": "equipment", "group": grp}},
            "components": {
                "minecraft:icon": {"textures": {"default": f"{NS}_{name}"}},
                "minecraft:display_name": {"value": f"item.{NS}:{name}.name"},
                "minecraft:max_stack_size": 1,
                "minecraft:wearable": {"slot": slot, "protection": prot},
                "minecraft:durability": {"max_durability": dur},
                "minecraft:enchantable": {"slot": ench, "value": 20},
                "minecraft:repairable": {"repair_items": [
                    {"items": [f"{NS}:dread_plate"], "repair_amount": "query.max_durability * 0.25"}]},
                "minecraft:fire_resistant": {"value": True},
                "minecraft:rarity": "epic",
                "minecraft:tags": {"tags": ["minecraft:is_armor"]},
            }}}
    return out


def recipes():
    R = {}
    P, E = f'{NS}:dread_plate', f'{NS}:soul_ember'

    def shaped(k, pat):
        R[ITEM[k]] = {"format_version": "1.20.10", "minecraft:recipe_shaped": {
            "description": {"identifier": f"{NS}:gear_{ITEM[k]}"}, "tags": ["crafting_table"], "pattern": pat,
            "key": {'P': {"item": P}, 'E': {"item": E}}, "unlock": [{"item": P}], "result": {"item": f"{NS}:{ITEM[k]}"}}}
    shaped('helmet', ["PEP", "P P"])
    shaped('chestplate', ["P P", "PEP", "PPP"])
    shaped('leggings', ["PEP", "P P", "P P"])
    shaped('boots', ["P P", "PEP"])
    return R


def write(RP):
    """geometry, atlas, attachables and render controller -> RP; returns the models"""
    M = models()
    opaque, glow = textures(M)
    os.makedirs(f'{RP}/textures/models/armor', exist_ok=True)
    opaque.save(f'{RP}/textures/models/armor/{NS}_witherlord.png')
    glow.save(f'{RP}/textures/models/armor/{NS}_witherlord_glow.png')
    import json
    geos = [m.to_json(vis_w=3, vis_h=3, vis_off=(0, 1.5, 0))['minecraft:geometry'][0] for m in M.values()]

    def W(path, obj):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w') as f:
            json.dump(obj, f, indent=2)
    W(f'{RP}/models/entity/{NS}_wl_armor.geo.json', {"format_version": "1.12.0", "minecraft:geometry": geos})
    W(f'{RP}/render_controllers/{NS}_wl_armor.render_controllers.json', render_controllers())
    for k, v in attachables().items():
        W(f'{RP}/attachables/{NS}_{k}.json', v)
    return M


# ================================================================================================ clip check
def _sample(c, step=0.5):
    lo, hi = cube_local_corners(c)
    axes = [np.linspace(lo[i], hi[i], max(2, int(math.ceil((hi[i] - lo[i]) / step)) + 1)) for i in range(3)]
    pts = []
    for i in range(3):
        for v in (lo[i], hi[i]):
            g = [axes[j] if j != i else np.array([v]) for j in range(3)]
            pts.append(np.stack(np.meshgrid(*g, indexing='ij'), -1).reshape(-1, 3))
    P = np.concatenate(pts)
    return (np.c_[P, np.ones(len(P))] @ cube_matrix(c).T)[:, :3]


def _points(model, mats, bones):
    out = []
    for n in bones:
        if n not in model.bones:
            continue
        for c in model.bones[n].cubes:
            P = _sample(c)
            out.append((np.c_[P, np.ones(len(P))] @ mats[n].T)[:, :3])
    return np.concatenate(out) if out else np.zeros((0, 3))


def _inside(model, mats, pts, only=None, eps=0.1):
    where = set()
    hits = 0
    if not len(pts):
        return 0, where
    for n in model.order:
        if only is not None and n not in only:
            continue
        for c in model.bones[n].cubes:
            lo, hi = cube_local_corners(c)
            q = (np.c_[pts, np.ones(len(pts))] @ np.linalg.inv(mats[n] @ cube_matrix(c)).T)[:, :3]
            k = int(np.all((q > lo + eps) & (q < hi - eps), axis=1).sum())
            if k:
                hits += k
                where.add(f'{n}:{c.mat}')
    return hits, where


# a piece's own protrusions against its own moving parts (the cape against the swinging arms, the spikes
# against the body and cape)
SELF = {'chestplate': {'wl_cape': ['rightArm', 'leftArm'], 'wl_spike_l': ['body', 'wl_cape'],
                       'wl_spike_r': ['body', 'wl_cape']}}


def _hits(worn, prot, mine_of, pose):
    h, where = 0, set()
    mats = {k: bone_matrices(m, pose) for k, m in worn.items()}
    for src in PIECES:
        for dst in PIECES:
            if dst != src:
                # (a helmet's shell overlaps the shoulder tops like any vanilla helmet: only its own protruding
                # parts - this set's crown, the Hydra maw and horns - count as targets, as in gear_check.py)
                pts = _points(worn[src], mats[src], prot[src])
                k, w = _inside(worn[dst], mats[dst], pts, only=prot[dst] if dst == 'helmet' else None)
                h += k
                where |= {f'{src}>{dst}.{x}' for x in w}
            elif mine_of[src]:
                for bone, targets in SELF.get(src, {}).items():
                    pts = _points(worn[src], mats[src], [bone])
                    k, w = _inside(worn[src], mats[src], pts, only=targets)
                    h += k
                    where |= {f'{bone}>{x}' for x in w}
    return h, where


def clip_check(check=None, report=None):
    """every mix of the two sets (each slot Wither Lord or Hydra, at least one Wither Lord piece) over the head /
    arm / leg sweep of gear_check.py: the protruding parts of each worn piece (this set's crown, spikes and
    cape; the Hydra maw, horns and wings) must stay out of every other worn piece. Required clean, as for the
    Hydra helmet: looking level or up at any turn and arm swing, and straight ahead down to 50 deg; the Hydra
    maw crossing a shoulder while looking down to the side is the Hydra helmet's own known limit (reported)."""
    import gen_gear as G
    import gear_check as GC
    mine = models()
    hydra = G.armor_models()
    H_PROT = {'helmet': GC.HELMET_PARTS, 'chestplate': GC.WING_BONES, 'leggings': [], 'boots': []}
    bad = total = known = 0
    for combo in itertools.product((0, 1), repeat=4):
        if not any(combo):
            continue
        worn = {k: (mine[k] if c else hydra[k]) for k, c in zip(PIECES, combo)}
        prot = {k: (PROTRUDE[k] if c else H_PROT[k]) for k, c in zip(PIECES, combo)}
        mine_of = dict(zip(PIECES, combo))
        tag = '+'.join(('W' if c else 'H') + k[0] for k, c in zip(PIECES, combo))
        for pitch in range(-90, 91, 15):
            for yaw in (-60, -30, 0, 30, 60):
                for sw in (-50, 0, 50):
                    must = pitch <= 0 or (yaw == 0 and pitch <= 50)
                    if pitch > 50 and not must:
                        continue
                    pose = {'head': {'rot': (pitch, yaw, 0)}, 'leftArm': {'rot': (sw, 0, 0)},
                            'rightArm': {'rot': (-sw, 0, 0)}, 'leftLeg': {'rot': (-sw, 0, 0)},
                            'rightLeg': {'rot': (sw, 0, 0)}}
                    pose.update(G.maw_pose(pitch))
                    for s_ in 'lr':
                        pose.update(G.wing_pose('folded', side=s_))
                    h, where = _hits(worn, prot, mine_of, pose)
                    if not must:
                        if h and not combo[0]:
                            known += 1          # the Hydra helmet's muzzle over a shoulder: its own limit
                        elif h:
                            bad += 1
                            print(f'armor {tag} pitch={pitch} yaw={yaw} swing={sw}: {h} pts {sorted(where)[:6]}')
                        continue
                    total += 1
                    if h:
                        bad += 1
                        print(f'armor {tag} pitch={pitch} yaw={yaw} swing={sw}: {h} pts {sorted(where)[:6]}')
        # the Hydra wings in flight with this set's other pieces
        if not combo[1]:
            for k in G.FLY_POSES:
                period = 360.0 / G.FLY_POSES[k]['freq']
                for t in np.linspace(0, period, 6, endpoint=False):
                    for look, yaw in ((-60, 0), (-20, 45), (0, -60), (30, 0), (50, 0)):
                        pose = {'head': {'rot': (look, yaw, 0)}, 'leftArm': {'rot': (0, 0, -3)},
                                'rightArm': {'rot': (-18, 0, 3)}, 'leftLeg': {'rot': (12, 0, -4)},
                                'rightLeg': {'rot': (16, 0, 4)}}
                        pose.update(G.maw_pose(look))
                        for s_ in 'lr':
                            pose.update(G.wing_pose(k, t, s_))
                        h, where = _hits(worn, prot, mine_of, pose)
                        total += 1
                        if h:
                            bad += 1
                            print(f'armor {tag} flight {k} t={t:.2f} look=({look},{yaw}): {h} pts {sorted(where)[:6]}')
    print(f'Wither Lord armour: {bad} of {total} required poses with intersections (15 mixes with the Hydra set)'
          + (f'; {known} Hydra-helmet side-down poses (its known limit)' if known else ''))
    return bad


if __name__ == '__main__':
    import sys
    sys.exit(1 if clip_check() else 0)
