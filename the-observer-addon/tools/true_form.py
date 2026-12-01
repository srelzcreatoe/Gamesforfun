#!/usr/bin/env python3
"""The Observer's true form (1.8.0), all original: what it is in the Rift.

It is the same body (the user's model and texture, untouched), worn differently: a quarter as tall again; across its
face a grin torn from cheek to cheek, full of thin teeth, and blood running from its eyes down to its jaw; spines
broken out of its back; two horns; claws grown from every finger; its eyes burning red. And over it all, its name on a
bar across the top of your screen, the sky darkening while it is near.

The extra parts are an overlay: a second geometry with the same bones (so every animation moves them with it) and
only the new cubes, drawn with its own small texture, seen only while observer:true_form is on.

  BP entities/the_observer.json             property observer:true_form; component group observer:true_form (scale
                                            1.25, a boss bar); events observer:true_on / observer:true_off
  RP models/entity/the_observer_true.geo.json
  RP textures/entity/observer/the_observer_true.png        the overlay's texture
  RP textures/entity/observer/the_observer_eyes_true.png   its eyes, red
  RP entity/the_observer.entity.json         the overlay's geometry, texture and render controller; the red eyes
  RP render_controllers/the_observer.render_controllers.json
  RP sounds/sound_definitions.json            its voice and the Rift's music (tools/synth_true_form.py renders them)
  RP texts/en_US.lang                         their names on the Sound Test
  RP particles/rift_blood_rain.json           the Rift's rain, red (rift/nightmare.js)

scripts/observer/body.js puts it on whenever the Observer stands in the Rift.
Usage: python3 tools/true_form.py
"""
import copy
import json
import math
import os
import random

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BP = os.path.join(ROOT, "packs", "TheObserver_BP")
RP = os.path.join(ROOT, "packs", "TheObserver_RP")
GEO = os.path.join(RP, "models", "entity", "the_observer.geo.json")
TEX_W, TEX_H = 128, 64
rng = random.Random(1800)

# the face decal: a plane just in front of its face (the front-most part of the head is at z -4.28)
FACE = {"x0": -3.1, "x1": 3.1, "y0": 52.4, "y1": 57.2, "z": -4.36}
FACE_UV = (0, 0, 64, 50)          # where it is in the texture (u, v, w, h)
SPINE_UV = (64, 0, 8, 8)
TIP_UV = (72, 0, 4, 4)
CLAW_UV = (76, 0, 4, 4)
CLAW_TIP_UV = (80, 0, 4, 4)


def write(path, obj, indent=2):
    with open(path, "w") as f:
        json.dump(obj, f, indent=indent)
        f.write("\n")


# ----------------------------------------------------------------------------- texture

def face(img):
    """The torn grin and the bleeding eyes, symmetric (so it reads the same whichever way the face is mapped)."""
    u0, v0, w, h = FACE_UV
    d = ImageDraw.Draw(img)
    px = img.load()
    ux = lambda x: u0 + (x - FACE["x0"]) / (FACE["x1"] - FACE["x0"]) * w        # model x -> texture u
    vy = lambda y: v0 + (FACE["y1"] - y) / (FACE["y1"] - FACE["y0"]) * h        # model y -> texture v
    blood, blood_dark, blood_hi = (120, 6, 12, 255), (70, 2, 8, 255), (170, 20, 24, 255)
    # tears: from under each eye (x +-2.05, y 56.8) down to the jaw, in uneven runs, with drops
    for ex in (-2.05, 2.05):
        cu = ux(ex)
        for k, off in enumerate((-1.2, 0.0, 1.1)):
            top = vy(56.45) + abs(off) * 0.8
            length = h * (0.55 + 0.4 * rng.random()) - top
            x = cu + off
            for v in range(int(top), int(min(h - 1, top + length))):
                x += rng.choice((0, 0, 0, 0.35, -0.35))
                wdt = 1 if k != 1 else 2
                for dx in range(wdt):
                    px[int(x) + dx, v] = blood if (v + dx) % 5 else blood_dark
                if k == 1:
                    px[int(x), v] = blood_hi if v % 7 == 0 else px[int(x), v]
            # a drop at the end
            end = int(min(h - 2, top + length))
            d.ellipse([x - 1, end - 1, x + 1.2, end + 1.6], fill=blood_dark)
    # the grin: a crescent from cheek to cheek, its corners torn up toward the eyes
    top_curve = lambda t: vy(55.0) - 9.5 * (abs(t) ** 2.2)                    # t in -1..1 across the mouth
    bot_curve = lambda t: vy(53.35) - 4.0 * (abs(t) ** 1.6)
    left, right = ux(-2.95), ux(2.95)
    mouth = []
    for i in range(41):
        t = -1 + 2 * i / 40
        mouth.append((left + (right - left) * (t + 1) / 2, top_curve(t)))
    for i in range(40, -1, -1):
        t = -1 + 2 * i / 40
        mouth.append((left + (right - left) * (t + 1) / 2, bot_curve(t)))
    d.polygon(mouth, fill=(8, 2, 4, 255))
    # gums: a red lip line round it, ragged
    for (x, y) in mouth:
        for _ in range(2):
            px[int(min(u0 + w - 1, max(u0, x + rng.uniform(-0.6, 0.6)))), int(min(v0 + h - 1, max(v0, y + rng.uniform(-0.6, 0.6))))] = blood
    # teeth: thin and many, top row hanging down, bottom row standing up
    for row, curve, sgn in (("top", top_curve, 1), ("bottom", bot_curve, -1)):
        n = 22
        for i in range(n):
            t = -0.94 + 1.88 * (i + 0.5) / n
            x = left + (right - left) * (t + 1) / 2
            y = curve(t)
            ln = 3.2 + 2.2 * (1 - abs(t)) + rng.uniform(-0.6, 0.6)
            for k in range(int(ln)):
                yy = int(y + sgn * (k + 1))
                col = (226, 218, 196, 255) if k < ln - 1.5 else (196, 186, 160, 255)
                if 0 <= yy - v0 < h:
                    px[int(x), yy] = col
            if i % 3 == 0:
                px[int(x) + 1, int(y + sgn)] = (200, 190, 170, 255)
    # the tears through the mouth's corners: it is torn, not drawn
    for ex in (-2.95, 2.95):
        cu = ux(ex)
        for k in range(10):
            px[int(cu + (-1 if ex < 0 else 1) * rng.uniform(0, 1.5)), int(top_curve(1.0) - k * 0.6)] = blood_dark


def flesh(img, box, base, var, vein=None):
    u0, v0, w, h = box
    px = img.load()
    for y in range(v0, v0 + h):
        for x in range(u0, u0 + w):
            dv = rng.randint(-var, var)
            px[x, y] = (max(0, min(255, base[0] + dv)), max(0, min(255, base[1] + dv // 2)), max(0, min(255, base[2] + dv // 2)), 255)
            if vein and rng.random() < 0.12:
                px[x, y] = vein


def texture():
    img = Image.new("RGBA", (TEX_W, TEX_H), (0, 0, 0, 0))
    face(img)
    flesh(img, SPINE_UV, (24, 18, 20), 8, vein=(90, 8, 14, 255))
    flesh(img, TIP_UV, (200, 190, 168), 10)
    flesh(img, CLAW_UV, (20, 18, 20), 6)
    flesh(img, CLAW_TIP_UV, (170, 160, 140), 10)
    img.save(os.path.join(RP, "textures", "entity", "observer", "the_observer_true.png"))
    eyes = Image.open(os.path.join(RP, "textures", "entity", "observer", "the_observer_eyes.png")).convert("RGBA")
    px = eyes.load()
    for y in range(eyes.size[1]):
        for x in range(eyes.size[0]):
            r, g, b, a = px[x, y]
            if a:
                px[x, y] = (235, 24, 20, a)
    eyes.save(os.path.join(RP, "textures", "entity", "observer", "the_observer_eyes_true.png"))


# ----------------------------------------------------------------------------- geometry

def uvbox(box):
    u, v, w, h = box
    f = {"uv": [u, v], "uv_size": [w, h]}
    return {k: dict(f) for k in ("north", "south", "east", "west", "up", "down")}


def cube(origin, size, box, pivot=None, rotation=None):
    c = {"origin": [round(o, 4) for o in origin], "size": [round(s, 4) for s in size], "uv": uvbox(box)}
    if pivot is not None:
        c["pivot"] = [round(p, 4) for p in pivot]
        c["rotation"] = rotation
    return c


def geometry():
    base = [g for g in json.load(open(GEO))["minecraft:geometry"] if g["description"]["identifier"] == "geometry.observer.the_observer"][0]
    bones = []
    for b in base["bones"]:
        nb = {k: copy.deepcopy(v) for k, v in b.items() if k in ("name", "parent", "pivot", "rotation", "mirror")}
        nb["cubes"] = []
        bones.append(nb)
    by = {b["name"]: b for b in bones}
    # the face: one plane, facing front
    f = FACE
    plane = {"origin": [f["x0"], f["y0"], f["z"]], "size": [round(f["x1"] - f["x0"], 4), round(f["y1"] - f["y0"], 4), 0],
             "uv": {"north": {"uv": list(FACE_UV[:2]), "uv_size": list(FACE_UV[2:])}, "south": {"uv": list(FACE_UV[:2]), "uv_size": list(FACE_UV[2:])}}}
    by["head"]["cubes"].append(plane)
    # horns: from the top of its head, back and out
    for sx in (-1, 1):
        x = 2.5 * sx
        by["head"]["cubes"].append(cube([x - 0.45, 63.8, -0.5], [0.9, 5.5, 0.9], SPINE_UV, [x, 63.8, 0], [-28, 0, -16 * sx]))
        by["head"]["cubes"].append(cube([x - 0.25, 69.1, -0.3], [0.5, 2.4, 0.5], TIP_UV, [x, 63.8, 0], [-28, 0, -16 * sx]))
    # spines broken out of its back: shoulder blades and spine, pointing back and up
    for (x, y, ln, up, out) in ((2.3, 50.5, 9.0, 38, 18), (-2.3, 50.5, 9.0, 38, -18), (1.4, 45.5, 7.0, 30, 10), (-1.4, 45.5, 7.0, 30, -10),
                                (0.0, 40.5, 5.5, 24, 0)):
        by["torso"]["cubes"].append(cube([x - 0.4, y - 0.4, 3.6], [0.8, 0.8, ln], SPINE_UV, [x, y, 3.6], [up, out, 0]))
        by["torso"]["cubes"].append(cube([x - 0.22, y - 0.22, 3.6 + ln], [0.44, 0.44, 2.2], TIP_UV, [x, y, 3.6], [up, out, 0]))
    # claws from every finger
    for b in base["bones"]:
        n = b["name"]
        if not (n.endswith("_tip") and ("finger" in n or "thumb" in n)):
            continue
        c0 = b["cubes"][0]
        ox, oy, oz = c0["origin"]
        sx, sy, sz = c0["size"]
        cx, cz = ox + sx / 2, oz + 0.4
        ln = 2.2 if "thumb" in n else 3.0
        by[n]["cubes"].append(cube([cx - 0.2, oy - ln, cz - 0.3], [0.4, ln, 0.6], CLAW_UV))
        by[n]["cubes"].append(cube([cx - 0.11, oy - ln - 1.3, cz - 0.15], [0.22, 1.3, 0.3], CLAW_TIP_UV))
    desc = dict(base["description"], identifier="geometry.observer.the_observer_true", texture_width=TEX_W, texture_height=TEX_H)
    write(os.path.join(RP, "models", "entity", "the_observer_true.geo.json"),
          {"format_version": json.load(open(GEO))["format_version"], "minecraft:geometry": [{"description": desc, "bones": bones}]}, indent=1)


# ----------------------------------------------------------------------------- definitions

def client():
    p = os.path.join(RP, "entity", "the_observer.entity.json")
    d = json.load(open(p))
    desc = d["minecraft:client_entity"]["description"]
    desc["textures"]["true_form"] = "textures/entity/observer/the_observer_true"
    desc["textures"]["eyes_true"] = "textures/entity/observer/the_observer_eyes_true"
    desc["geometry"]["true_form"] = "geometry.observer.the_observer_true"
    rc = desc["render_controllers"]
    if "controller.render.observer.true_form" not in rc:
        rc.insert(1, "controller.render.observer.true_form")
    write(p, d)
    p = os.path.join(RP, "render_controllers", "the_observer.render_controllers.json")
    d = json.load(open(p))
    r = d["render_controllers"]
    r["controller.render.observer.true_form"] = {
        "geometry": "Geometry.true_form", "materials": [{"*": "Material.default"}], "textures": ["Texture.true_form"],
        "part_visibility": [{"*": "q.property('observer:true_form') && q.property('observer:state') != 'hidden'"}]}
    eyes = r["controller.render.observer.eyes"]
    eyes["arrays"] = {"textures": {"Array.eyes": ["Texture.eyes", "Texture.eyes_true"]}}
    eyes["textures"] = ["Array.eyes[q.property('observer:true_form') ? 1 : 0]"]
    write(p, d)


def server():
    p = os.path.join(BP, "entities", "the_observer.json")
    d = json.load(open(p))
    e = d["minecraft:entity"]
    e["description"]["properties"]["observer:true_form"] = {"type": "bool", "default": False, "client_sync": True}
    e["component_groups"]["observer:true_form"] = {
        "minecraft:scale": {"value": 1.25},
        "minecraft:boss": {"hud_range": 48, "name": "§4§lT H E   O B S E R V E R", "should_darken_sky": True}}
    e["events"]["observer:true_on"] = {"add": {"component_groups": ["observer:true_form"]}}
    e["events"]["observer:true_off"] = {"remove": {"component_groups": ["observer:true_form"]}}
    write(p, d)


SOUND_DEFS = {
    "observer.true.laugh": {"category": "hostile", "max_distance": 48, "sounds": [{"name": f"sounds/observer/true/laugh_{i}", "volume": 1.0} for i in (1, 2, 3)]},
    "observer.true.breath": {"category": "hostile", "max_distance": 16, "sounds": [{"name": "sounds/observer/true/breath", "volume": 1.0}]},
    "observer.true.roar": {"category": "hostile", "max_distance": 64, "sounds": [{"name": "sounds/observer/true/roar", "volume": 1.0}]},
    "observer.true.whisper": {"category": "hostile", "max_distance": 12, "sounds": [{"name": f"sounds/observer/true/whisper_{i}", "volume": 1.0} for i in (1, 2)]},
    "observer.true.jumpscare": {"category": "hostile", "max_distance": 24, "sounds": [{"name": "sounds/observer/true/jumpscare", "volume": 1.0}]},
    "observer.true.blink": {"category": "hostile", "max_distance": 32, "sounds": [{"name": "sounds/observer/true/blink", "volume": 1.0}]},
    "observer.music.rift": {"category": "music", "sounds": [{"name": "sounds/observer/music/rift", "stream": True, "volume": 0.85}]},
    "observer.music.true_chase": {"category": "music", "sounds": [{"name": "sounds/observer/music/true_chase", "stream": True, "volume": 0.8}]},
}
NAMES = {
    "observer.sounds.c.true_form": "The Observer: its true form",
    "observer.sounds.tf.m.rift": "The Rift",
    "observer.sounds.tf.m.true_chase": "It comes (true form)",
    "observer.sounds.tf.s.laugh": "Its laugh",
    "observer.sounds.tf.s.breath": "Its breath",
    "observer.sounds.tf.s.roar": "Its roar",
    "observer.sounds.tf.s.whisper": "Its whisper",
    "observer.sounds.tf.s.jumpscare": "In your face",
    "observer.sounds.tf.s.blink": "Its blink-step",
}


def sounds():
    p = os.path.join(RP, "sounds", "sound_definitions.json")
    d = json.load(open(p))
    d["sound_definitions"].update(SOUND_DEFS)
    write(p, d)
    p = os.path.join(RP, "texts", "en_US.lang")
    lines = [ln for ln in open(p).read().splitlines() if ln.split("=", 1)[0] not in NAMES]
    at = max(i for i, ln in enumerate(lines) if ln.startswith("observer.sounds.")) + 1
    lines[at:at] = [f"{k}={v}" for k, v in NAMES.items()]
    with open(p, "w") as f:
        f.write("\n".join(lines) + "\n")


def blood_rain():
    """The Rift's rain, now and then, red (rift/nightmare.js): the rain's own particle, tinted."""
    d = json.load(open(os.path.join(RP, "particles", "rift_rain.json")))
    d["particle_effect"]["description"]["identifier"] = "observer:rift_blood_rain"
    d["particle_effect"]["components"]["minecraft:particle_appearance_tinting"] = {"color": [0.5, 0.03, 0.05, 0.7]}
    write(os.path.join(RP, "particles", "rift_blood_rain.json"), d)


def main():
    texture()
    geometry()
    client()
    server()
    sounds()
    blood_rain()
    print("true form: written")


if __name__ == "__main__":
    main()
