#!/usr/bin/env python3
"""Merge the user's Weeping Mire biome add-on (v1.2.6) into The Observer's packs.

The Weeping Mire is the Observer's home biome. Source: source_assets/supplied_weeping_mire/
Weeping_Mire_v1.2.6.mcaddon (made by the user; checksum in SHA256SUMS.txt). Everything is copied as is
under its own `wmire:` namespace, except:

  * the Mire's own "watcher" mob (entity, spawn rule, client entity, model, animation, render controller,
    texture, names): in the merged add-on the Observer is the thing that watches you in the Mire
  * scripts/main.js: ported by hand into packs/TheObserver_BP/scripts/mire/mire.js (wind, falling leaves,
    torn pages), where the watcher's appearances call the Observer instead
  * manifests, pack icons and the BP pack name/description

Files with the same name in both packs are merged: RP blocks.json, textures/terrain_texture.json,
texts/en_US.lang. The RP manifest gets the "pbr" capability the Mire's textures and lighting need.

One file is tuned (1.0.8; bigger in 1.5.1), so the Mire generates near the player: the biome's replace_biomes rule
(see tune_biome). Everything else in the biome is unchanged, and the player is never started inside it
(scripts/mire/mire.js moves a first spawn in the Mire just outside it).
Re-running is safe: it rewrites the merged files from the archive.

Usage: python3 tools/merge_weeping_mire.py           merge
       python3 tools/merge_weeping_mire.py --check   verify every copied file is byte-identical to the archive
"""
import json
import os
import shutil
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "source_assets", "supplied_weeping_mire", "Weeping_Mire_v1.2.6.mcaddon")
BP = os.path.join(ROOT, "packs", "TheObserver_BP")
RP = os.path.join(ROOT, "packs", "TheObserver_RP")

SKIP = {
    "Weeping Mire BP/entities/watcher.json", "Weeping Mire BP/spawn_rules/watcher.json",
    "Weeping Mire BP/scripts/main.js", "Weeping Mire BP/manifest.json", "Weeping Mire BP/pack_icon.png",
    "Weeping Mire BP/texts/en_US.lang", "Weeping Mire BP/texts/languages.json",
    "Weeping Mire RP/entity/watcher.entity.json", "Weeping Mire RP/models/entity/watcher.geo.json",
    "Weeping Mire RP/animations/watcher.animation.json", "Weeping Mire RP/render_controllers/watcher.render_controllers.json",
    "Weeping Mire RP/textures/entity/wmire/watcher.png", "Weeping Mire RP/textures/entity/wmire/watcher.texture_set.json",
    "Weeping Mire RP/textures/entity/wmire/watcher_mer.png",
    "Weeping Mire RP/manifest.json", "Weeping Mire RP/pack_icon.png", "Weeping Mire RP/texts/languages.json",
}
BIOME = "Weeping Mire BP/biomes/weeping_mire.biome.json"
# the Mire also takes over these (the original replaces plains, forests, swamps and rivers): meadows, the pale
# garden, cherry groves, savannas and jungles, so wherever a world starts it is not far away; and (1.5.1) the rest of
# the jungles, the hilly forests, the savanna plateaus and the deserts, so a Mire is not cut short at every border.
# Not the taigas: they keep their own shadows (observer/illusions.js), and taking them made no difference to the distances
MORE_TARGETS = ["minecraft:pale_garden", "minecraft:cherry_grove", "minecraft:jungle_edge", "minecraft:jungle",
                "minecraft:jungle_mutated", "minecraft:jungle_edge_mutated", "minecraft:jungle_hills", "minecraft:bamboo_jungle",
                "minecraft:bamboo_jungle_hills", "minecraft:desert", "minecraft:desert_hills", "minecraft:desert_mutated"]
# (1.6.0) ...and leaves the oak woods to the Goatwalker's Stellar Taiga and the savannas to the Shaftbreaker's Hollows
# (tools/merge_dwellers.py), so that each of the three keeps land of its own and they do not run into one another
LEAVE = ["minecraft:forest", "minecraft:flower_forest"]
# (and it keeps the birch and dark forests: the Stellar Taiga leaves those to it)
MORE_TARGETS += ["minecraft:birch_forest_hills", "minecraft:birch_forest_hills_mutated"]


def tune_biome(data):
    """Near the player, and big (1.5.1): 55 % of each target biome instead of 25 %, in large unbroken stretches (half
    the original noise frequency), over more kinds of land. 1.0.8 had brought it near (amount 0.4, frequency 2.0:
    45-595 blocks from 0,0 over 8 seeds, but in patches of ~60,000-100,000 square blocks in 8-11 pieces); 1.5.1
    measured over a 960-block square on four seeds: the biggest stretch 130,000-300,000 square blocks, in 5-14 pieces
    (most single samples at a border), still 45-101 blocks from 0,0 (docs/TEST_REPORT.md).
    1.8.0: big, but not everywhere — at 0.55 it was nearly a quarter of the land within 960 blocks of spawn, in some
    twenty pieces; now 0.5 of its targets at a lower frequency (0.3): fewer stretches, each of them wider (on that seed
    twelve pieces, the biggest 690,000 square blocks). The cut is steep: 0.47 at 0.3, and 0.45 at 0.25, put the nearest
    Mire 1,400-1,900 blocks from spawn on the test seeds — too far for its home.)"""
    rule = data["minecraft:biome"]["components"]["minecraft:replace_biomes"]["replacements"][0]
    rule["amount"] = 0.5
    rule["noise_frequency_scale"] = 0.3
    rule["targets"] = [t for t in rule["targets"] if t not in LEAVE] + [t for t in MORE_TARGETS if t not in rule["targets"]]
    return data


MERGE = {"Weeping Mire RP/blocks.json", "Weeping Mire RP/textures/terrain_texture.json", "Weeping Mire RP/texts/en_US.lang"}
LANG_DROP = ("entity.wmire:watcher", "item.spawn_egg.entity.wmire:watcher", "pack.name", "pack.description")


def check():
    """Every file the merge copies must be in the packs, byte for byte (the biome: as tuned by tune_biome)."""
    bad, n = [], 0
    with zipfile.ZipFile(SRC) as z:
        for rel in sorted(z.namelist()):
            if rel.endswith("/") or rel in SKIP or rel in MERGE:
                continue
            side, sub = rel.split("/", 1)
            dest = os.path.join(BP if side.endswith("BP") else RP, sub)
            n += 1
            if not os.path.exists(dest):
                bad.append(sub)
            elif rel == BIOME:
                if json.load(open(dest)) != tune_biome(json.loads(z.read(rel))):
                    bad.append(sub)
            elif open(dest, "rb").read() != z.read(rel):
                bad.append(sub)
    print(f"{n} Weeping Mire files checked, {len(bad)} differ" + "".join(f"\n  {b}" for b in bad))
    return 1 if bad else 0


def main():
    if "--check" in sys.argv[1:]:
        sys.exit(check())
    tmp = tempfile.mkdtemp(prefix="wmire_")
    try:
        with zipfile.ZipFile(SRC) as z:
            for n in z.namelist():
                if n.startswith("/") or ".." in n.split("/"):
                    sys.exit(f"unsafe path in archive: {n}")
            z.extractall(tmp)
        copied = 0
        for d, _, fs in os.walk(tmp):
            for f in sorted(fs):
                full = os.path.join(d, f)
                rel = os.path.relpath(full, tmp).replace(os.sep, "/")
                if rel in SKIP or rel in MERGE:
                    continue
                side, sub = rel.split("/", 1)
                dest_root = BP if side.endswith("BP") else RP
                dest = os.path.join(dest_root, sub)
                os.makedirs(os.path.dirname(dest), exist_ok=True)
                if rel == BIOME:
                    json.dump(tune_biome(json.load(open(full))), open(dest, "w"), indent=2)
                    open(dest, "a").write("\n")
                else:
                    shutil.copyfile(full, dest)
                copied += 1
        # RP blocks.json and the terrain atlas: add the Mire's entries to ours
        for rel, key in (("blocks.json", None), ("textures/terrain_texture.json", "texture_data")):
            ours_p = os.path.join(RP, rel)
            ours = json.load(open(ours_p))
            theirs = json.load(open(os.path.join(tmp, "Weeping Mire RP", rel)))
            if key:
                ours[key].update(theirs[key])
            else:
                ours.update({k: v for k, v in theirs.items() if k != "format_version"})
            json.dump(ours, open(ours_p, "w"), indent=2)
            open(ours_p, "a").write("\n")
        # names: the Mire's block names (not the watcher's, not its pack name)
        lang_p = os.path.join(RP, "texts", "en_US.lang")
        lang = open(lang_p).read()
        marker = "## ---------------------------------------------------------------- Weeping Mire (merged)"
        if marker in lang:
            lang = lang[:lang.index(marker)].rstrip("\n") + "\n"
        theirs = [l for l in open(os.path.join(tmp, "Weeping Mire RP", "texts", "en_US.lang")).read().splitlines()
                  if l.strip() and not l.startswith(LANG_DROP)]
        lang += "\n" + marker + "\n" + "\n".join(theirs) + "\n"
        open(lang_p, "w").write(lang)
        # the Mire's textures and lighting use physically based rendering
        # (a text edit, so the manifest keeps its hand formatting)
        man_p = os.path.join(RP, "manifest.json")
        man_s = open(man_p).read()
        if "pbr" not in json.loads(man_s).get("capabilities", []):
            assert '"capabilities"' not in man_s, "merge capabilities by hand"
            i = man_s.rstrip().rindex("}")
            man_s = man_s[:i].rstrip() + ',\n  "capabilities": ["pbr"]\n}\n'
            json.loads(man_s)
            open(man_p, "w").write(man_s)
        print(f"merged Weeping Mire: {copied} files copied; blocks.json, terrain_texture.json, en_US.lang merged")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
