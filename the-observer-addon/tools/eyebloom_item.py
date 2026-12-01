#!/usr/bin/env python3
"""The Eyebloom you can carry (1.8.0), all original.

Break an eyebloom (the whole plant comes down) and its flower leaves an Eyebloom behind: an eye on a cut stem, still
looking about. Plant it (put it down on earth, grass or moss, with three blocks of room above: it goes down as a stalk)
and the whole plant stands up again, three blocks tall, anywhere — at home too, where it goes on watching you.

  BP items/eyebloom.json                    observer:eyebloom
  RP textures/items/observer/eyebloom.png   its icon
  RP textures/item_texture.json             observer_eyebloom
  RP texts/en_US.lang                       its name
  BP loot_tables/wmire/eyebloom.json        the flower: always an Eyebloom (and, as before, a spider eye half the time)
  BP blocks/eyebloom_stalk.json             the ground a stalk will stand on: the Rift's, the Goatwalker's and the
                                            Hollows' earth and moss too

scripts/mire/eyebloom.js plants it and keeps a list of where (so the ones planted at home are watched too).
Usage: python3 tools/eyebloom_item.py
"""
import json
import os

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BP = os.path.join(ROOT, "packs", "TheObserver_BP")
RP = os.path.join(ROOT, "packs", "TheObserver_RP")
ID = "observer:eyebloom"
ICON = "observer_eyebloom"
GROUND = ["wmire:mire_moss", "wmire:mire_soil", "wmire:mire_silt", "wmire:bone_root", "minecraft:grass_block", "minecraft:dirt",
          "minecraft:coarse_dirt", "minecraft:podzol", "minecraft:mud", "minecraft:moss_block", "minecraft:mycelium",
          "minecraft:dirt_with_roots", "minecraft:farmland", "observer:rift_moss", "goatwalker:stellar_grass",
          "goatwalker:stellar_dirt", "goatwalker:stellar_soil", "goatwalker:ashen_podzol", "shaftbreaker:hollow_soil",
          "shaftbreaker:bloodmoss", "wmire:eyebloom_stalk"]


def icon():
    """16 x 16: a stem cut slant at the foot, a drooping leaf, and at the top the eye in its ring of dark petals."""
    img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    px = img.load()
    stem, stem_dark, leaf, vein = (38, 52, 34, 255), (22, 30, 20, 255), (46, 66, 40, 255), (120, 22, 26, 255)
    for y in range(9, 16):
        px[7, y] = stem
        px[8, y] = stem_dark
    px[8, 15] = (0, 0, 0, 0)
    for x, y in ((9, 11), (10, 11), (11, 12), (12, 13), (10, 12)):
        px[x, y] = leaf
    px[11, 12] = vein
    for x, y in ((6, 12), (5, 12), (4, 13)):
        px[x, y] = leaf
    # the petals: a ring round the eye, dark crimson to black
    petal, petal_dark = (70, 14, 22, 255), (30, 6, 10, 255)
    cx, cy = 7.5, 5.0
    for y in range(0, 11):
        for x in range(1, 15):
            d = ((x - cx) ** 2 + ((y - cy) * 1.15) ** 2) ** 0.5
            if 3.2 <= d <= 5.6:
                px[x, y] = petal if (x + y) % 3 else petal_dark
    # the eye: white, a red iris, a black pupil, a glint
    for y in range(2, 9):
        for x in range(3, 13):
            d = ((x - cx) ** 2 + ((y - cy) * 1.55) ** 2) ** 0.5
            if d <= 3.6:
                px[x, y] = (226, 220, 206, 255) if d > 2.2 else (150, 18, 24, 255)
    for x, y in ((7, 5), (8, 5), (7, 4), (8, 4)):
        px[x, y] = (8, 4, 6, 255)
    px[6, 4] = (255, 250, 240, 255)
    for x, y in ((6, 7), (9, 7), (5, 3)):                    # its veins
        px[x, y] = (190, 70, 70, 255)
    p = os.path.join(RP, "textures", "items", "observer", "eyebloom.png")
    os.makedirs(os.path.dirname(p), exist_ok=True)
    img.save(p)


def item():
    with open(os.path.join(BP, "items", "eyebloom.json"), "w") as f:
        json.dump({"format_version": "1.21.90", "minecraft:item": {
            "description": {"identifier": ID, "menu_category": {"category": "nature"}},
            # (it is put down as the game puts a block down, a stalk, on earth, grass or moss only; the script grows
            # the rest of the plant from it)
            "components": {"minecraft:display_name": {"value": f"item.{ID}.name"}, "minecraft:icon": ICON,
                           "minecraft:max_stack_size": 16,
                           "minecraft:block_placer": {"block": "wmire:eyebloom_stalk", "use_on": [g for g in GROUND if g != "wmire:eyebloom_stalk"],
                                                      "replace_block_item": False}}}}, f, indent=2)
        f.write("\n")


def register():
    p = os.path.join(RP, "textures", "item_texture.json")
    d = json.load(open(p))
    d["texture_data"][ICON] = {"textures": ["textures/items/observer/eyebloom"]}
    with open(p, "w") as f:
        json.dump(d, f, indent=2)
        f.write("\n")
    p = os.path.join(RP, "texts", "en_US.lang")
    lines = open(p).read().splitlines()
    key = f"item.{ID}.name="
    lines = [ln for ln in lines if not ln.startswith(key)]
    at = next(i for i, ln in enumerate(lines) if ln.startswith("item.observer:chalk.name=")) + 1
    lines.insert(at, key + "Eyebloom")
    with open(p, "w") as f:
        f.write("\n".join(lines) + "\n")


def loot():
    with open(os.path.join(BP, "loot_tables", "wmire", "eyebloom.json"), "w") as f:
        json.dump({"pools": [
            {"rolls": 1, "entries": [{"type": "item", "name": ID, "weight": 1}]},
            {"rolls": 1, "entries": [{"type": "item", "name": "minecraft:spider_eye", "weight": 1}, {"type": "empty", "weight": 1}]}]},
            f, indent=2)
        f.write("\n")


def ground():
    p = os.path.join(BP, "blocks", "eyebloom_stalk.json")
    d = json.load(open(p))
    d["minecraft:block"]["components"]["minecraft:placement_filter"] = {"conditions": [{"allowed_faces": ["up"], "block_filter": GROUND}]}
    with open(p, "w") as f:
        json.dump(d, f, indent=2)
        f.write("\n")


def main():
    icon()
    item()
    register()
    loot()
    ground()
    print("eyebloom item: written")


if __name__ == "__main__":
    main()
