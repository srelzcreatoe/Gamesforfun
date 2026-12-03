#!/usr/bin/env python3
"""Cross-check references between scripts, behavior pack and resource pack.

Catches typos the game would only report in its content log: missing sound
events, animations, geometries, textures, render controllers, fogs, particles,
entity identifiers and voice lines.
"""
import glob
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
BP = os.path.join(ROOT, "packs", "SonicEXE_BP")
RP = os.path.join(ROOT, "packs", "SonicEXE_RP")
errors = []


def load(p):
    with open(p) as f:
        return json.load(f)


def err(msg):
    errors.append(msg)


# ---------------------------------------------------------------- inventories
sounds = set(load(os.path.join(RP, "sounds", "sound_definitions.json"))["sound_definitions"])
VANILLA_SOUNDS = {"mob.warden.heartbeat", "ambient.weather.thunder", "random.fizz", "random.door_open", "random.door_close",
                  "ambient.weather.lightning.impact", "random.chestopen", "random.chestclosed", "random.fuse", "random.break",
                  "random.burp", "random.bow", "random.eat", "mob.cow.say", "mob.villager.idle", "mob.zombie.say", "mob.spider.step",
                  "dig.stone", "game.player.hurt", "random.levelup", "step.grass", "step.sand", "step.gravel", "step.wood", "step.snow", "step.stone",
                  "mob.ghast.moan", "mob.chicken.say", "mob.goat.ambient", "random.click", "mob.pig.say", "random.anvil_land", "mob.sheep.say"}
animations = set()
for p in glob.glob(os.path.join(RP, "animations", "*.json")):
    animations |= set(load(p)["animations"])
controllers = set()
for p in glob.glob(os.path.join(RP, "animation_controllers", "*.json")):
    controllers |= set(load(p)["animation_controllers"])
geometries = set()
for p in glob.glob(os.path.join(RP, "models", "**", "*.json"), recursive=True):
    for g in load(p)["minecraft:geometry"]:
        geometries.add(g["description"]["identifier"])
render_controllers = set()
for p in glob.glob(os.path.join(RP, "render_controllers", "*.json")):
    render_controllers |= set(load(p)["render_controllers"])
bp_entities = {load(p)["minecraft:entity"]["description"]["identifier"]: load(p) for p in glob.glob(os.path.join(BP, "entities", "*.json"))}
rp_entities = {load(p)["minecraft:client_entity"]["description"]["identifier"]: load(p) for p in glob.glob(os.path.join(RP, "entity", "*.json"))}
fogs = {load(p)["minecraft:fog_settings"]["description"]["identifier"] for p in glob.glob(os.path.join(RP, "fogs", "*.json"))}
particles = {load(p)["particle_effect"]["description"]["identifier"] for p in glob.glob(os.path.join(RP, "particles", "*.json"))}
items = {load(p)["minecraft:item"]["description"]["identifier"]: load(p) for p in glob.glob(os.path.join(BP, "items", "*.json"))}
blocks = {load(p)["minecraft:block"]["description"]["identifier"]: load(p) for p in glob.glob(os.path.join(BP, "blocks", "*.json"))}
item_tex = load(os.path.join(RP, "textures", "item_texture.json"))["texture_data"]
terrain_tex = load(os.path.join(RP, "textures", "terrain_texture.json"))["texture_data"]


def tex_exists(path):
    return any(os.path.exists(os.path.join(RP, path + ext)) for ext in (".png", ".tga"))


# ---------------------------------------------------------------- client entities
for ident, data in rp_entities.items():
    d = data["minecraft:client_entity"]["description"]
    if ident not in bp_entities:
        err(f"client entity {ident} has no behavior entity")
    for k, v in d.get("animations", {}).items():
        if v not in animations and v not in controllers:
            err(f"{ident}: animation {k} -> {v} missing")
    for entry in d.get("scripts", {}).get("animate", []):
        name = entry if isinstance(entry, str) else next(iter(entry))
        if name not in d.get("animations", {}):
            err(f"{ident}: animate uses undeclared '{name}'")
    for g in d["geometry"].values():
        if g not in geometries:
            err(f"{ident}: geometry {g} missing")
    for t in d["textures"].values():
        if not tex_exists(t):
            err(f"{ident}: texture {t} missing")
    for rc in d["render_controllers"]:
        if rc not in render_controllers:
            err(f"{ident}: render controller {rc} missing")
for ident in bp_entities:
    if ident not in rp_entities:
        err(f"behavior entity {ident} has no client entity")

# ---------------------------------------------------------------- controllers -> animations
for p in glob.glob(os.path.join(RP, "animation_controllers", "*.json")):
    for cname, c in load(p)["animation_controllers"].items():
        for sname, s in c["states"].items():
            for a in s.get("animations", []):
                a = a if isinstance(a, str) else next(iter(a))
                owner = [e for e, data in rp_entities.items() if a in data["minecraft:client_entity"]["description"].get("animations", {})]
                if not owner:
                    err(f"{cname}.{sname}: animation short name '{a}' not declared by any entity")

# ---------------------------------------------------------------- items / blocks
for ident, data in items.items():
    icon = data["minecraft:item"]["components"].get("minecraft:icon", {}).get("texture")
    if icon and icon not in item_tex:
        err(f"item {ident}: icon {icon} not in item_texture.json")
    placer = data["minecraft:item"]["components"].get("minecraft:entity_placer", {}).get("entity")
    if placer and placer not in bp_entities:
        err(f"item {ident}: places unknown entity {placer}")
for k, v in {**item_tex, **terrain_tex}.items():
    if not tex_exists(v["textures"]):
        err(f"texture atlas entry {k} -> {v['textures']} missing")
for ident, data in blocks.items():
    c = data["minecraft:block"]["components"]
    if c["minecraft:geometry"] not in geometries:
        err(f"block {ident}: geometry missing")
    for mi in c["minecraft:material_instances"].values():
        if mi["texture"] not in terrain_tex:
            err(f"block {ident}: texture {mi['texture']} not in terrain_texture.json")

# ---------------------------------------------------------------- sounds.json entity events
for ent, d in load(os.path.join(RP, "sounds.json"))["entity_sounds"]["entities"].items():
    for ev, s in d["events"].items():
        sid = s if isinstance(s, str) else s["sound"]
        if sid not in sounds:
            err(f"sounds.json {ent}.{ev}: {sid} missing")
for key, d in load(os.path.join(RP, "sounds", "sound_definitions.json"))["sound_definitions"].items():
    for s in d["sounds"]:
        if not os.path.exists(os.path.join(RP, s["name"] + ".ogg")):
            err(f"sound {key}: file {s['name']}.ogg missing")

# ---------------------------------------------------------------- scripts
js = "\n".join(open(p).read() for p in glob.glob(os.path.join(BP, "scripts", "*.js")))
voice_keys = {k.split("sonicexe.voice.")[1] for k in sounds if k.startswith("sonicexe.voice.")}
for sid in set(re.findall(r'"(sonicexe\.[a-z_.]+)"', js)):
    if sid not in sounds:
        err(f"script plays unknown sound {sid}")
for sid in set(re.findall(r'"((?:mob|ambient|random)\.[a-z_.]+)"', js)):
    if sid not in VANILLA_SOUNDS:
        err(f"script plays unverified vanilla sound {sid}")
used_voices = set(re.findall(r'voice\(\w+, "([a-z_]+)"', js))
used_voices |= set(re.findall(r'exeSays\([^;]*?, "([a-z_]+)"\)', js))
# xSays / W.say / WHO.x.say / xLine(player, "text", "key") and ["text", "key"] pairs
used_voices |= set(re.findall(r'(?:Says|\.say|xLine)\([^;]*?, "([a-z_0-9]+)"\)', js))
used_voices |= set(re.findall(r'\["[^"\]]+", "(x_[a-z_0-9]+)"\]', js))
for arr in re.findall(r'voice\(\w+, pick\(\[([^\]]*)\]\)', js):
    used_voices |= set(re.findall(r'"([a-z_]+)"', arr))
m = re.search(r"WHISPER_VOICES = \[([^\]]*)\]", js)
used_voices |= set(re.findall(r'"([a-z_]+)"', m.group(1))) if m else set()
m = re.search(r"QUESTION_VOICE = \{(.*?)\};", js, re.S)
used_voices |= set(re.findall(r': "([a-z_]+)"', m.group(1))) if m else set()
m = re.search(r"sonicexe\.voice\.\$\{pick\(\[([^\]]*)\]\)", js)
used_voices |= set(re.findall(r'"([a-z_]+)"', m.group(1))) if m else set()
for v in sorted(used_voices - voice_keys):
    err(f"script uses missing voice line '{v}'")
for ent in set(re.findall(r'"(sonicexe:[a-z_]+)"', js)):
    known = set(bp_entities) | set(items) | set(blocks) | particles | fogs
    known |= {"sonicexe:state", "sonicexe:action", "sonicexe:screen", "sonicexe:exit", "sonicexe:spared", "sonicexe:config",
              "sonicexe:world", "sonicexe:p", "sonicexe:insert_cartridge", "sonicexe:reset", "sonicexe:wheel", "sonicexe:event",
              "sonicexe:dread", "sonicexe:shrine", "sonicexe:zone", "sonicexe:move", "sonicexe:disguise", "sonicexe:warps"}
    known |= {e for d in bp_entities.values() for e in d["minecraft:entity"].get("events", {})}
    # every entity property, and the dimensions the script registers at startup
    known |= {k for d in bp_entities.values() for k in d["minecraft:entity"]["description"].get("properties", {})}
    known |= set(re.findall(r'dim: "(sonicexe:[a-z_]+)"', js))
    if ent not in known:
        err(f"script references unknown id {ent}")
for fog in set(re.findall(r"fog @s push (sonicexe:[a-z_]+)", js)):
    if fog not in fogs:
        err(f"script pushes unknown fog {fog}")
for pid in set(re.findall(r'"(sonicexe:[a-z_]+)"', js)) & {p for p in re.findall(r'particle\([^)]*"(sonicexe:[a-z_]+)"', js)}:
    if pid not in particles:
        err(f"script spawns unknown particle {pid}")

if errors:
    print("\n".join(errors))
    sys.exit(f"{len(errors)} reference problems")
print(f"references OK: {len(sounds)} sounds, {len(animations)} animations, {len(geometries)} geometries, "
      f"{len(bp_entities)} entities, {len(items)} items, {len(blocks)} blocks, {len(voice_keys)} voice lines")
