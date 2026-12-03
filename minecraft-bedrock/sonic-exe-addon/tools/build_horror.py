#!/usr/bin/env python3
"""Models, textures, animations and particles for the v3.2 nightmares.

  bone_spike      a jagged bone spike that erupts out of the ground (Lord X's slam)
  sky_face(_x)    his face, filling the sky, grinning; the jaw slowly drops open (Sonic.OMT)
  remains         what's left of you after they kill you
  ring            the ring item icon (rings protect you from their hits)
  particles       gore_burst, blood_rain, static
"""
import json
import math
import os
import random

from PIL import Image

from modelkit import Model, write_geo, save, lerp, clamp, in_ellipse

HERE = os.path.dirname(os.path.abspath(__file__))
RP = os.path.join(os.path.dirname(HERE), "packs", "SonicEXE_RP")
TEX = os.path.join(RP, "textures")
GEO = os.path.join(RP, "models", "entity")
LT = "query.life_time"
AT = "query.anim_time"
CLEAR = (0, 0, 0, 0)


def rgba(c, a=255):
    return (clamp(c[0]), clamp(c[1]), clamp(c[2]), clamp(a))


def noisy(r, c, amt=0.08, a=255):
    f = 1 + r.uniform(-amt, amt)
    return rgba((c[0] * f, c[1] * f, c[2] * f), a)


# ================================================================ bone spike
def bone_spike():
    M = Model("geometry.sonicexe_bone_spike", 64, 64, scale=2, seed=3, bounds=(2, 4, (0, 1.2, 0)))
    root = M.bone("root", None, [0, 0, 0])
    sp = M.bone("spike", root, [0, 0, 0])
    M.cube(sp, [-3, 0, -3], [6, 9, 6], "bone", tag="b0")
    M.cube(sp, [-2, 8, -2], [4, 11, 4], "bone", rotation=[6, 0, -5], pivot=[0, 8, 0], tag="b1")
    M.cube(sp, [-1.5, 18, -1.5], [3, 10, 3], "bone", rotation=[-8, 0, 7], pivot=[0, 18, 0], tag="b2")
    M.cube(sp, [-0.5, 27, -0.5], [1, 9, 1], "tip", rotation=[4, 0, -9], pivot=[0, 27, 0], tag="tip")
    M.cube(sp, [2, 10, -1], [4, 2, 2], "bone", rotation=[0, 0, 35], pivot=[2, 11, 0], tag="spur")
    M.cube(sp, [-6, 15, 0], [4, 2, 2], "bone", rotation=[0, 0, -40], pivot=[-2, 16, 1], tag="spur")
    M.cube(sp, [-1, 21, 1], [2, 2, 4], "bone", rotation=[-40, 0, 0], pivot=[0, 22, 1], tag="spur")
    M.pack()
    r = random.Random(4)
    for c in M.cubes:
        for face in ("right", "front", "left", "back", "top", "bottom"):
            def fn(px, py, fw, fh, c=c):
                t = py / max(1, fh - 1)
                col = lerp((232, 224, 204), (176, 160, 136), t * 0.6)
                if c.mat == "tip" or (c.tag == "b2" and py < fh * 0.4):
                    col = lerp((150, 8, 12), (90, 0, 4), r.random())
                elif r.random() < 0.08:
                    col = (120, 10, 14)
                elif px == 0 and r.random() < 0.5:
                    col = (150, 136, 112)
                return noisy(r, col, 0.06)
            M.paint(c, face, fn)
    save(M.img, os.path.join(TEX, "entity", "bone_spike.png"))
    write_geo(os.path.join(GEO, "sonicexe_bone_spike.geo.json"), [M.geometry()])
    grow = f"(({AT} < 0.12) ? ({AT} / 0.12 * 1.25) : (({AT} < 0.24) ? (1.25 - ({AT} - 0.12) / 0.12 * 0.25) : (({AT} > 1.3) ? math.max(0.0, 1.0 - ({AT} - 1.3) * 3.0) : 1.0)))"
    return {"animation.sonicexe.spike.erupt": {"loop": False, "animation_length": 3.0, "bones": {
        "spike": {"scale": [1.0, grow, 1.0],
                  "rotation": [f"math.sin({AT} * 1800.0) * math.max(0.0, 0.3 - {AT}) * 30.0", 0.0, f"math.cos({AT} * 1500.0) * math.max(0.0, 0.3 - {AT}) * 30.0"]},
    }}}


# ================================================================ the face in the sky
def sky_face(fur, fur_d, pupil, ident, tex_name):
    M = Model(ident, 256, 192, scale=2, seed=8, bounds=(40, 40, (0, 0, 0)))
    root = M.bone("root", None, [0, 0, 0])
    face = M.bone("face", root, [0, 0, 0])
    M.cube(face, [-32, -32, 0], [64, 64, 0], "head", tag="head")
    M.cube(face, [-20, -24, 1.5], [40, 20, 0], "throat", tag="throat")
    pupils = M.bone("pupils", face, [0, 3, -0.4])
    M.cube(pupils, [-14, 0, -0.4], [28, 6, 0], "pupils", tag="pupils")
    jaw = M.bone("jaw", face, [0, -12, -0.6])
    M.cube(jaw, [-24, -30, -0.6], [48, 18, 0], "jaw", tag="jaw")
    M.pack()
    r = random.Random(12)
    TAN = (214, 160, 112)
    BLOOD = (120, 4, 8)

    def grin(x, y):
        """The huge toothless crescent: corners climb the cheeks (Sonic.OMT)."""
        if abs(x) >= 23.5:
            return False
        upper = -7.0 + 0.010 * x * x
        lower = -21.0 + 0.028 * x * x
        return lower < y < upper

    def socket(x, y):
        for sx in (-1, 1):
            c, s_ = math.cos(math.radians(16 * sx)), math.sin(math.radians(16 * sx))
            dx, dy = x - 9 * sx, y - 7
            rx, ry = dx * c - dy * s_, dx * s_ + dy * c
            if (rx / 8.2) ** 2 + (ry / 10.5) ** 2 <= 1:
                return True
        return abs(x) < 3.2 and 1 < y < 15

    def head(u, v):
        x, y = u * 32, v * 32
        th = math.atan2(y, x)
        spikes = 3.5 * abs(math.sin(th * 5)) if y > -6 else 0
        inside = in_ellipse(x, y, 0, 2, 27 + spikes, 28 + spikes)
        ear = any(abs(x - ex) < 7 - (y - 18) * 0.5 and 18 < y < 32 for ex in (-17, 17))
        if not (inside or ear):
            return CLEAR
        rim = not in_ellipse(x, y, 0, 2, 24, 25)
        col = fur_d if (rim or r.random() < 0.15) else fur
        if ear and abs(x - (-17 if x < 0 else 17)) < 3.5 - (y - 18) * 0.25 and y < 27:
            col = TAN
        if socket(x, y):
            return rgba((0, 0, 0))
        if -30 <= y <= -12 and in_ellipse(x, y, 0, -11, 22, 14):
            return CLEAR  # the jaw plane covers this; when it drops you see down his throat
        if any(abs(x - tx) < 1.0 for tx in (-7, 7)) and -5.5 < y < 0 and not grin(x, y):  # blood tears
            return noisy(r, BLOOD)
        if in_ellipse(x, y, 0, -11, 22, 14):
            if in_ellipse(x, y, 0, -2, 3, 2):
                return rgba((10, 10, 12))
            if grin(x, y):
                return rgba((0, 0, 0))
            if any(abs(x - tx) < 1.0 for tx in (-21, 21)) and -16 < y < -5:  # dripping from the corners
                return noisy(r, BLOOD)
            return noisy(r, TAN, 0.06)
        return noisy(r, col, 0.07)

    def throat(u, v):
        d = math.hypot(u, v * 1.3)
        return rgba(lerp((150, 0, 0), (10, 0, 0), min(1, d)), 255) if d < 1.2 else CLEAR

    def pupils_fn(u, v):
        for cx in (-0.5, 0.5):  # x = +-7 on the head
            if math.hypot((u - cx) * 14, v * 3) < 1.0:
                return rgba(pupil, 200)
        return CLEAR

    def jaw_fn(u, v):
        x, y = u * 24, v * 9 - 21  # the jaw covers y -30..-12 of the head
        if not in_ellipse(x, y, 0, -11, 22, 14):
            return CLEAR
        if grin(x, y):
            return rgba((0, 0, 0))
        if any(abs(x - tx) < 1.0 for tx in (-21, 21)) and y > -16:
            return noisy(r, BLOOD)
        return noisy(r, TAN, 0.06)

    for c in M.cubes:
        fn = {"head": head, "throat": throat, "pupils": pupils_fn, "jaw": jaw_fn}[c.mat]
        for face_name in ("front", "back"):
            def f(px, py, fw, fh, fn=fn):
                col = fn((px + 0.5) / fw * 2 - 1, 1 - (py + 0.5) / fh * 2)
                return col if col and col[3] > 6 else CLEAR
            M.paint(c, face_name, f)
    save(M.img, os.path.join(TEX, "entity", tex_name + ".png"))
    write_geo(os.path.join(GEO, ident.split(".")[1] + ".geo.json"), [M.geometry()])


def sky_face_anims():
    return {"animation.sonicexe.sky_face.stare": {"loop": True, "animation_length": 60, "bones": {
        "face": {"rotation": ["query.target_x_rotation", "query.target_y_rotation", 0.0],
                 "scale": f"math.min(6.0, {AT} * 3.0) * (1.0 + math.sin({LT} * 40.0) * 0.02)",
                 "position": [f"(math.mod({LT}, 2.7) < 0.12) ? math.random(-3.0, 3.0) : 0.0", 0.0, 0.0]},
        "pupils": {"position": [f"math.sin({LT} * 23.0) * 1.0", f"math.cos({LT} * 31.0) * 0.6", 0.0],
                   "scale": f"0.8 + math.sin({LT} * 300.0) * 0.25"},
        # the grin slowly comes apart
        "jaw": {"position": [0.0, f"-math.min(1.0, math.max(0.0, {AT} - 3.0) * 0.25) * 12.0 + math.sin({LT} * 900.0) * 0.4", 0.0]},
    }}}


# ================================================================ your remains
def remains():
    M = Model("geometry.sonicexe_remains", 128, 128, scale=2, seed=13, bounds=(3, 2, (0, 0.3, 0)))
    root = M.bone("root", None, [0, 0, 0])
    M.cube(root, [-20, 0.05, -20], [40, 0, 40], "pool", tag="pool")
    body = M.bone("body", root, [0, 2, 0])
    M.cube(body, [-4, 0, -6], [8, 4, 12], "shirt", tag="torso")
    head = M.bone("head", body, [0, 3, -6], [0, 25, 70])
    M.cube(head, [-4, 0, -14], [8, 8, 8], "skin", tag="head")
    for name, org, rot in (("arm_r", [-10, 0, -7], [0, 30, 0]), ("arm_l", [4, 0, -5], [0, -60, 0])):
        b = M.bone(name, body, [org[0] + 2, 2, org[2]], rot)
        M.cube(b, org, [4, 4, 12], "arm", tag="arm")
    for name, org, rot in (("leg_r", [-4, 0, 6], [0, 12, 0]), ("leg_l", [0, 0, 6], [0, -30, 0])):
        b = M.bone(name, body, [org[0] + 2, 2, org[2]], rot)
        M.cube(b, org, [4, 4, 12], "pants", tag="leg")
    for k, (x, z) in enumerate(((-2, 3), (2, 6), (6, 8), (-6, 9))):
        M.cube(root, [x, 0, z], [2, 1, 3], "gut", rotation=[0, 30 * k, 0], pivot=[x + 1, 0, z + 1], tag="gut")
    M.pack()
    r = random.Random(14)
    cols = {"shirt": (60, 150, 160), "skin": (190, 140, 110), "arm": (190, 140, 110), "pants": (60, 60, 150)}
    for c in M.cubes:
        if c.mat == "pool":
            def pool(px, py, fw, fh):
                u, v = (px + 0.5) / fw * 2 - 1, (py + 0.5) / fh * 2 - 1
                rr = math.hypot(u, v)
                edge = 0.75 + 0.2 * math.sin(math.atan2(v, u) * 5 + 1)
                if rr > edge:
                    return CLEAR
                return noisy(r, lerp((90, 0, 6), (50, 0, 2), r.random()), 0.05, 235)
            M.paint(c, "top", pool)
            M.paint(c, "bottom", lambda *a: CLEAR)
            continue
        if c.mat == "gut":
            for face in ("right", "front", "left", "back", "top", "bottom"):
                M.paint(c, face, lambda px, py, fw, fh: noisy(r, (170, 60, 70), 0.12))
            continue
        base = cols[c.mat]
        for face in ("right", "front", "left", "back", "top", "bottom"):
            def fn(px, py, fw, fh, base=base, face=face, c=c):
                if c.tag == "torso" and face == "top":
                    # torn open: ribs over the cavity
                    u = (px + 0.5) / fw
                    v = (py + 0.5) / fh
                    if 0.15 < u < 0.85 and 0.15 < v < 0.85:
                        if int(v * 10) % 2 == 0 and abs(u - 0.5) > 0.06:
                            return noisy(r, (226, 216, 196), 0.05)
                        return noisy(r, (70, 0, 6), 0.2)
                if c.tag == "head" and face == "top" and py < 4:
                    return noisy(r, (70, 46, 26))  # hair
                if r.random() < 0.3:
                    return noisy(r, (110, 4, 10), 0.15)
                return noisy(r, base, 0.08)
            M.paint(c, face, fn)
    save(M.img, os.path.join(TEX, "entity", "remains.png"))
    write_geo(os.path.join(GEO, "sonicexe_remains.geo.json"), [M.geometry()])
    return {"animation.sonicexe.remains.twitch": {"loop": True, "bones": {
        "arm_l": {"rotation": [0.0, 0.0, f"(math.mod({LT}, 5.3) < 0.25) ? math.sin({LT} * 3000.0) * 8.0 : 0.0"]},
        "head": {"rotation": [0.0, 0.0, f"(math.mod({LT} + 2.0, 7.1) < 0.2) ? math.sin({LT} * 2600.0) * 5.0 : 0.0"]},
    }}}


# ================================================================ ring icon
def ring_icon():
    img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    for y in range(16):
        for x in range(16):
            d = math.hypot((x + 0.5 - 8) / 1.0, (y + 0.5 - 8) / 1.0)
            if 4.2 <= d <= 7.0:
                t = (d - 4.2) / 2.8
                col = lerp((255, 248, 150), (200, 140, 20), abs(t - 0.35) * 1.6)
                if x + y < 11 and 0.2 < t < 0.6:
                    col = (255, 255, 230)  # shine
                if d > 6.4:
                    col = (120, 70, 10)
                img.putpixel((x, y), rgba(col))
    save(img, os.path.join(TEX, "items", "ring.png"))


# ================================================================ particles
def particles():
    def write(ident, comps, material="particles_alpha", texture="textures/particle/sonicexe_glow"):
        with open(os.path.join(RP, "particles", ident.split(":")[1] + ".json"), "w") as f:
            json.dump({"format_version": "1.10.0", "particle_effect": {
                "description": {"identifier": ident, "basic_render_parameters": {"material": material, "texture": texture}},
                "components": comps}}, f, indent=1)
    uv = {"texture_width": 32, "texture_height": 32, "uv": [0, 0], "uv_size": [32, 32]}
    write("sonicexe:gore_burst", {
        "minecraft:emitter_rate_instant": {"num_particles": 26},
        "minecraft:emitter_lifetime_once": {"active_time": 0.1},
        "minecraft:emitter_shape_sphere": {"radius": 0.3, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(0.5, 1.4)"},
        "minecraft:particle_initial_speed": "math.random(2.0, 6.0)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -14.0, 0], "linear_drag_coefficient": 0.8},
        "minecraft:particle_motion_collision": {"coefficient_of_restitution": 0.0, "collision_radius": 0.06, "expire_on_contact": True},
        "minecraft:particle_appearance_billboard": {"size": ["0.05 + variable.particle_random_1 * 0.1", "0.05 + variable.particle_random_1 * 0.1"],
                                                    "facing_camera_mode": "lookat_xyz", "uv": uv},
        "minecraft:particle_appearance_tinting": {"color": ["0.35 + variable.particle_random_2 * 0.3", 0.0, 0.02, 1.0]},
    })
    write("sonicexe:blood_rain", {
        "minecraft:emitter_rate_instant": {"num_particles": 40},
        "minecraft:emitter_lifetime_once": {"active_time": 0.1},
        "minecraft:emitter_shape_box": {"half_dimensions": [9.0, 1.0, 9.0], "direction": [0, -1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 1.2},
        "minecraft:particle_initial_speed": 14.0,
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -10.0, 0]},
        "minecraft:particle_motion_collision": {"coefficient_of_restitution": 0.0, "collision_radius": 0.05, "expire_on_contact": True},
        "minecraft:particle_appearance_billboard": {"size": [0.025, 0.28], "facing_camera_mode": "lookat_y", "uv": uv},
        "minecraft:particle_appearance_tinting": {"color": [0.5, 0.0, 0.02, 0.9]},
    })
    write("sonicexe:static", {
        "minecraft:emitter_rate_instant": {"num_particles": 40},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_box": {"half_dimensions": [0.7, 0.45, 0.7], "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.12},
        "minecraft:particle_initial_speed": 0.0,
        "minecraft:particle_appearance_billboard": {"size": ["0.02 + variable.particle_random_1 * 0.05", "0.02 + variable.particle_random_1 * 0.05"],
                                                    "facing_camera_mode": "lookat_xyz",
                                                    "uv": {"texture_width": 32, "texture_height": 32, "uv": [15, 15], "uv_size": [2, 2]}},
        "minecraft:particle_appearance_tinting": {"color": ["variable.particle_random_2", "variable.particle_random_2", "variable.particle_random_2", 1.0]},
    })


def main():
    anims = {}
    anims.update(bone_spike())
    sky_face((34, 46, 168), (18, 25, 105), (255, 52, 40), "geometry.sonicexe_sky_face", "sky_face")
    sky_face((82, 36, 142), (50, 20, 92), (255, 255, 255), "geometry.sonicexe_sky_face_x", "sky_face_x")
    anims.update(sky_face_anims())
    anims.update(remains())
    ring_icon()
    particles()
    with open(os.path.join(RP, "animations", "sonicexe_horror.animation.json"), "w") as f:
        json.dump({"format_version": "1.8.0", "animations": anims}, f, indent=1)
    print("horror assets written")


if __name__ == "__main__":
    main()
