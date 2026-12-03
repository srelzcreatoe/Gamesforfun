#!/usr/bin/env python3
"""Validate the packs and bundle them into dist/SonicEXE.mcaddon.

Usage:  python3 tools/build_addon.py [--regen] [--audio]
  --regen   re-run the art/definition generators (models, textures, props,
            animations, entity/item/block JSON)
  --audio   also re-synthesize every sound (needs espeak-ng + mbrola-us2,
            ffmpeg, numpy, scipy)
"""
import json
import os
import subprocess
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PACKS = os.path.join(ROOT, "packs")
DIST = os.path.join(ROOT, "dist")
OUT = os.path.join(DIST, "SonicEXE.mcaddon")
PACK_DIRS = ["SonicEXE_BP", "SonicEXE_RP"]


def run(script):
    subprocess.check_call([sys.executable, os.path.join(HERE, script)], cwd=HERE)


def validate():
    errors = 0
    for pack in PACK_DIRS:
        for dirpath, _, files in os.walk(os.path.join(PACKS, pack)):
            for name in files:
                if name.endswith(".json"):
                    path = os.path.join(dirpath, name)
                    try:
                        with open(path, encoding="utf-8") as f:
                            json.load(f)
                    except ValueError as e:
                        print(f"invalid JSON: {os.path.relpath(path, ROOT)}: {e}")
                        errors += 1
    bp = json.load(open(os.path.join(PACKS, "SonicEXE_BP", "manifest.json")))
    rp = json.load(open(os.path.join(PACKS, "SonicEXE_RP", "manifest.json")))
    bp_deps = {d.get("uuid") for d in bp["dependencies"]}
    rp_deps = {d.get("uuid") for d in rp["dependencies"]}
    if rp["header"]["uuid"] not in bp_deps or bp["header"]["uuid"] not in rp_deps:
        print("manifest dependency UUIDs do not match")
        errors += 1
    for f in os.listdir(os.path.join(PACKS, "SonicEXE_BP", "scripts")):
        if f.endswith(".js"):
            r = subprocess.run(["node", "--check", os.path.join(PACKS, "SonicEXE_BP", "scripts", f)], capture_output=True, text=True)
            if r.returncode:
                print(r.stderr)
                errors += 1
    return errors


def main():
    if "--regen" in sys.argv:
        for script in ("build_model.py", "build_xoniezer.py", "build_props.py", "build_xrealm.py", "build_portals.py", "build_horror.py", "build_anims.py", "build_defs.py"):
            run(script)
    if "--audio" in sys.argv:
        run("build_audio.py")
        run("build_audio_extra.py")
    if validate():
        sys.exit("validation failed")
    run("check_refs.py")
    os.makedirs(DIST, exist_ok=True)
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
        for pack in PACK_DIRS:
            base = os.path.join(PACKS, pack)
            for dirpath, _, files in sorted(os.walk(base)):
                for name in sorted(files):
                    full = os.path.join(dirpath, name)
                    arc = os.path.join(pack, os.path.relpath(full, base)).replace(os.sep, "/")
                    z.write(full, arc)
    print(f"wrote {os.path.relpath(OUT, ROOT)} ({os.path.getsize(OUT) // 1024} KiB)")


if __name__ == "__main__":
    main()
