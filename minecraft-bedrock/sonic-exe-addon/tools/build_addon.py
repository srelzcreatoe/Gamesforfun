#!/usr/bin/env python3
"""Validate the packs and bundle them into dist/SonicEXE.mcaddon.

Usage:  python3 tools/build_addon.py [--regen]
  --regen   re-run tools/build_model.py first (model, texture, item icon)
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
    return errors


def main():
    if "--regen" in sys.argv:
        subprocess.check_call([sys.executable, os.path.join(HERE, "build_model.py")])
    if validate():
        sys.exit("validation failed")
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
