#!/usr/bin/env python3
"""The Rift's grey sky (1.8.0), all original.

The Rift is a void world, and the game draws a void world's sky in the ocean's blue: no mist colours it, and no biome
can be put there (the stable API has no way to). 1.7.1 shut the realm in a box of grey blocks; this takes its place.
Each player in the Rift has a dome of its own round them, wherever they go: a great inside-out cube, 96 blocks out on
every side. That is past the Rift's mist (80 blocks), so all of it is drawn in the mist's own dark grey. The sun, the
moon, the stars and the blue are behind it, and the realm in front of it fades into it. It has no blocks and nothing
to reach: it moves with you.

The dome's entity rides 40 blocks over its player's head (out of reach of hands, so it is never in the way of a click),
its cube drawn 40 blocks lower, round the player. A player sees only their own (q.distance_from_camera): another
player's would stand in the mist as a wall.

  BP entities/rift_dome.json                     observer:rift_dome: nothing hits it, nothing moves it
  RP entity/rift_dome.entity.json                drawn two-sided (entity_alphatest), its own only
  RP models/entity/rift_dome.geo.json            the cube
  RP render_controllers/rift_dome.render_controllers.json
  RP textures/entity/rift_dome.png               grey to darker grey overhead (only seen if the mist is off)

scripts/rift/atmosphere.js puts one round each player in the Rift, every tick.
Usage: python3 tools/rift_dome.py
"""
import json
import os

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BP = os.path.join(ROOT, "packs", "TheObserver_BP")
RP = os.path.join(ROOT, "packs", "TheObserver_RP")

RADIUS = 96          # blocks from the player to each face (the mist ends at 80)
LIFT = 40            # the entity rides this far over the player (scripts/rift/atmosphere.js DOME_LIFT)
MIST = (0x3A, 0x3D, 0x44)
ZENITH = (0x2A, 0x2C, 0x31)


def write(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(obj, f, indent=2)
        f.write("\n")


def texture():
    """48 x 16: the sides (grey at the horizon, darker up high), the top (darkest), the bottom (the mist)."""
    img = Image.new("RGBA", (48, 16))
    px = img.load()
    for y in range(16):
        k = y / 15
        side = tuple(round(ZENITH[i] + (MIST[i] - ZENITH[i]) * k) for i in range(3))
        for x in range(16):
            px[x, y] = side + (255,)
            px[16 + x, y] = ZENITH + (255,)
            px[32 + x, y] = MIST + (255,)
    p = os.path.join(RP, "textures", "entity", "rift_dome.png")
    os.makedirs(os.path.dirname(p), exist_ok=True)
    img.save(p)


def geometry():
    r = RADIUS * 16
    side = {"uv": [0, 0], "uv_size": [16, 16]}
    cube = {"origin": [-r, -r - LIFT * 16, -r], "size": [2 * r, 2 * r, 2 * r],
            "uv": {"north": side, "south": side, "east": side, "west": side,
                   "up": {"uv": [16, 0], "uv_size": [16, 16]}, "down": {"uv": [32, 0], "uv_size": [16, 16]}}}
    write(os.path.join(RP, "models", "entity", "rift_dome.geo.json"), {
        "format_version": "1.12.0",
        "minecraft:geometry": [{
            "description": {"identifier": "geometry.observer.rift_dome", "texture_width": 48, "texture_height": 16,
                            # (the box it is drawn in when the camera can see it: all of it, the camera inside)
                            "visible_bounds_width": 2 * RADIUS + 16, "visible_bounds_height": 2 * RADIUS + 2 * LIFT + 32,
                            "visible_bounds_offset": [0, -LIFT, 0]},
            "bones": [{"name": "dome", "pivot": [0, 0, 0], "cubes": [cube]}]}]})


def client():
    write(os.path.join(RP, "entity", "rift_dome.entity.json"), {
        "format_version": "1.10.0",
        "minecraft:client_entity": {"description": {
            "identifier": "observer:rift_dome",
            # (two-sided: it is seen from inside)
            "materials": {"default": "entity_alphatest"},
            "textures": {"default": "textures/entity/rift_dome"},
            "geometry": {"default": "geometry.observer.rift_dome"},
            "render_controllers": ["controller.render.observer.rift_dome"],
            "enable_attachables": False}}})
    write(os.path.join(RP, "render_controllers", "rift_dome.render_controllers.json"), {
        "format_version": "1.8.0",
        "render_controllers": {"controller.render.observer.rift_dome": {
            "geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"],
            # its own player's only: theirs rides LIFT blocks over the camera (third person: a few more), anyone else's
            # further off
            "part_visibility": [{"dome": f"q.distance_from_camera < {LIFT + 8}"}],
            "ignore_lighting": True}}})


def server():
    write(os.path.join(BP, "entities", "rift_dome.json"), {
        "format_version": "1.21.90",
        "minecraft:entity": {
            "description": {"identifier": "observer:rift_dome", "is_spawnable": False, "is_summonable": True},
            "components": {
                "minecraft:type_family": {"family": ["observer_rift_dome", "inanimate"]},
                "minecraft:collision_box": {"width": 0.01, "height": 0.01},
                "minecraft:physics": {"has_gravity": False, "has_collision": False},
                "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
                "minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": "no"}]},
                "minecraft:knockback_resistance": {"value": 1.0},
                "minecraft:fire_immune": {},
                "minecraft:conditional_bandwidth_optimization": {}}}})


def main():
    texture()
    geometry()
    client()
    server()
    print("rift dome: written")


if __name__ == "__main__":
    main()
