"""Zip the packs into installable files: .mcaddon (both packs) and one .mcpack each."""
import os
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, 'dist')
PACKS = {'BP': 'SpiderMan_Incursion_BP', 'RP': 'SpiderMan_Incursion_RP'}


def add_dir(z, src, prefix):
    for dirpath, _, files in os.walk(src):
        for f in sorted(files):
            full = os.path.join(dirpath, f)
            rel = os.path.relpath(full, src)
            z.write(full, os.path.join(prefix, rel) if prefix else rel)


def main():
    os.makedirs(DIST, exist_ok=True)
    addon = os.path.join(DIST, 'SpiderMan_Incursion.mcaddon')
    with zipfile.ZipFile(addon, 'w', zipfile.ZIP_DEFLATED) as z:
        for key, name in PACKS.items():
            add_dir(z, os.path.join(ROOT, 'packs', key), name)
    for key, name in PACKS.items():
        with zipfile.ZipFile(os.path.join(DIST, name + '.mcpack'), 'w', zipfile.ZIP_DEFLATED) as z:
            add_dir(z, os.path.join(ROOT, 'packs', key), '')
    for f in sorted(os.listdir(DIST)):
        print(f, os.path.getsize(os.path.join(DIST, f)) // 1024, 'KB')


if __name__ == '__main__':
    main()
